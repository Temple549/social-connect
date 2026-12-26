import mongoose, { ClientSession, Types } from 'mongoose';
import { log } from '../config/logger';
import { Content } from '../models/Content';
import { canHaveInstagramCopy, checkPost, isPublishable, type VideoFacts } from '../contracts';
import { IInstagramCopy, IMedia, Media } from '../models/Media';
import { imageDimensions } from '../utils/image-dimensions';
import { matchesDeclaredMediaType } from '../utils/media-validation';
import { deleteMediaAsset, uploadMediaBuffer } from './cloudinary.service';
import { NotFoundError, ValidationError } from '../errors';
import { assertEditable } from './publishing/state';

export interface CreateMediaInput {
  contentId: Types.ObjectId;
  workspaceId: Types.ObjectId;
  uploadedBy: Types.ObjectId;
  type: 'image' | 'video';
  url: string;
  publicId: string;
  fileName: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
  video?: VideoFacts;
}

export interface MediaResult {
  id: Types.ObjectId;
  content: Types.ObjectId;
  workspace: Types.ObjectId;
  uploadedBy: Types.ObjectId;
  type: 'image' | 'video';
  url: string;
  publicId: string;
  fileName: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
  video?: VideoFacts;
  instagram?: IInstagramCopy;
  createdAt: Date;
  updatedAt: Date;
}

function toResult(media: IMedia & { _id: Types.ObjectId }): MediaResult {
  return {
    id: media._id,
    content: media.content,
    workspace: media.workspace,
    uploadedBy: media.uploadedBy,
    type: media.type,
    url: media.url,
    publicId: media.publicId,
    fileName: media.fileName,
    mimeType: media.mimeType,
    size: media.size,
    width: media.width,
    height: media.height,
    video: media.video,
    instagram: media.instagram,
    createdAt: media.createdAt,
    updatedAt: media.updatedAt,
  };
}

/**
 * Make sure a post may be changed, for the rest of this transaction. Scheduling writes to
 * the same document, so when both happen at once MongoDB lets one finish first and repeats
 * the other, which then sees the result.
 */
async function holdEditable(
  contentId: Types.ObjectId,
  workspaceId: Types.ObjectId,
  session: ClientSession
): Promise<void> {
  const content = await Content.findOneAndUpdate(
    { _id: contentId, workspace: workspaceId },
    { $inc: { __v: 1 } },
    { session, returnDocument: 'after' }
  ).lean();
  if (!content) {
    throw new NotFoundError('Content not found or does not belong to this workspace.', 'Content');
  }
  assertEditable(content.status);
}

const mediaNotFound = () => new NotFoundError('Media not found for this content and workspace.', 'Media');

/** Every Cloudinary file of a media item. */
export const filesOf = ({ publicId, type, instagram }: Pick<IMedia, 'publicId' | 'type' | 'instagram'>) => [
  { publicId, type },
  ...(instagram ? [{ publicId: instagram.publicId, type: 'image' as const }] : []),
];

/** Delete files the post no longer uses. One left behind only costs storage, so it is logged. */
async function discardFiles(contentId: Types.ObjectId, files: ReturnType<typeof filesOf>): Promise<void> {
  await Promise.all(
    files.map(({ publicId, type }) =>
      deleteMediaAsset(publicId, type).catch((error: unknown) => {
        log.error('A removed file was left behind in Cloudinary', {
          contentId: contentId.toString(),
          mediaPublicId: publicId,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      })
    )
  );
}

export interface MediaReference {
  contentId: Types.ObjectId;
  mediaId: Types.ObjectId;
  workspaceId: Types.ObjectId;
}
const filterOf = ({ contentId, mediaId, workspaceId }: MediaReference) => ({
  _id: mediaId,
  content: contentId,
  workspace: workspaceId,
});

export async function deleteMedia(
  contentId: Types.ObjectId,
  mediaId: Types.ObjectId,
  workspaceId: Types.ObjectId
): Promise<void> {
  const filter = filterOf({ contentId, mediaId, workspaceId });
  let removed: IMedia | null = null;
  await mongoose.connection.transaction(async (session) => {
    if (!(await Media.exists(filter).session(session))) throw mediaNotFound();
    await holdEditable(contentId, workspaceId, session);
    removed = await Media.findOneAndDelete(filter, { session }).lean<IMedia>();
  });
  if (removed) await discardFiles(contentId, filesOf(removed));
}

/**
 * Store a JPEG made for Instagram beside the original. The browser made it, so it is
 * measured and judged here again before anything is stored.
 */
export async function saveInstagramCopy(
  reference: MediaReference,
  file: { buffer: Buffer; fileName: string }
): Promise<MediaResult> {
  const { contentId, workspaceId } = reference;
  const filter = filterOf(reference);
  const original = await Media.findOne(filter).lean<IMedia>();
  if (!original) throw mediaNotFound();
  if (!canHaveInstagramCopy(original)) {
    throw new ValidationError('An Instagram copy can be made only of a JPEG or PNG image.');
  }

  const size = matchesDeclaredMediaType(file.buffer, 'image/jpeg')
    ? imageDimensions(file.buffer, 'image/jpeg')
    : null;
  if (!size) throw new ValidationError('The Instagram copy must be a complete JPEG image.');
  const issues = checkPost('instagram', {
    caption: null,
    media: [{ type: 'image', mimeType: 'image/jpeg', size: file.buffer.length, ...size }],
  });
  if (!isPublishable(issues)) {
    throw new ValidationError('This copy does not fit Instagram.', { issues });
  }

  const uploaded = await uploadMediaBuffer({ ...file, mimeType: 'image/jpeg' });
  const copy: IInstagramCopy = {
    url: uploaded.secureUrl,
    publicId: uploaded.publicId,
    size: file.buffer.length,
    ...size,
  };
  let previous: IMedia | null = null;
  try {
    await mongoose.connection.transaction(async (session) => {
      await holdEditable(contentId, workspaceId, session);
      previous = await Media.findOneAndUpdate(filter, { $set: { instagram: copy } }, { session }).lean<IMedia>();
      if (!previous) throw mediaNotFound();
    });
  } catch (error) {
    await discardFiles(contentId, [{ publicId: copy.publicId, type: 'image' }]);
    throw error;
  }
  return replaceCopy(contentId, previous!, copy);
}

/** Go back to using the original for Instagram. */
export async function removeInstagramCopy(reference: MediaReference): Promise<MediaResult> {
  let previous: IMedia | null = null;
  await mongoose.connection.transaction(async (session) => {
    const filter = { ...filterOf(reference), instagram: { $exists: true } };
    if (!(await Media.exists(filter).session(session))) {
      throw new NotFoundError('This image has no Instagram copy.', 'Media');
    }
    await holdEditable(reference.contentId, reference.workspaceId, session);
    previous = await Media.findOneAndUpdate(filter, { $unset: { instagram: 1 } }, { session }).lean<IMedia>();
  });
  return replaceCopy(reference.contentId, previous!, undefined);
}

/** After the change is stored: delete the file of the copy that was there before. */
async function replaceCopy(
  contentId: Types.ObjectId,
  previous: IMedia,
  instagram: IInstagramCopy | undefined
): Promise<MediaResult> {
  if (previous.instagram) {
    await discardFiles(contentId, [{ publicId: previous.instagram.publicId, type: 'image' }]);
  }
  return toResult({ ...(previous as IMedia & { _id: Types.ObjectId }), instagram });
}

export async function findMedia(reference: MediaReference): Promise<MediaResult> {
  const media = await Media.findOne(filterOf(reference)).lean<IMedia & { _id: Types.ObjectId }>();
  if (!media) throw mediaNotFound();
  return toResult(media);
}

export async function getMediaByContent(
  contentId: Types.ObjectId,
  workspaceId: Types.ObjectId
): Promise<MediaResult[]> {
  const content = await Content.findOne({
    _id: contentId,
    workspace: workspaceId,
  });

  if (!content) {
    throw new NotFoundError('Content not found or does not belong to this workspace.', 'Content');
  }

  const mediaDocuments = await Media.find({
    content: contentId,
    workspace: workspaceId,
  }).sort({ createdAt: -1 });

  return mediaDocuments.map((media) => toResult(media));
}

/**
 * Create a Media document linked to Content.
 * 
 * Security: Verifies that the Content belongs to the authenticated workspace
 * before allowing the Media to be created.
 * 
 * @throws Error if Content not found or doesn't belong to workspace
 */
export async function createMedia(
  input: CreateMediaInput,
  /** Runs in the same transaction. If it fails, nothing is stored. */
  also?: (mediaId: Types.ObjectId, session: ClientSession) => Promise<void>
): Promise<MediaResult> {
  let media: MediaResult | undefined;
  await mongoose.connection.transaction(async (session) => {
    await holdEditable(input.contentId, input.workspaceId, session);
    const [created] = await Media.create(
      [
        {
          workspace: input.workspaceId,
          content: input.contentId,
          uploadedBy: input.uploadedBy,
          type: input.type,
          url: input.url,
          publicId: input.publicId,
          fileName: input.fileName,
          mimeType: input.mimeType,
          size: input.size,
          width: input.width,
          height: input.height,
          video: input.video,
        },
      ],
      { session }
    );
    await also?.(created._id, session);
    media = toResult(created);
  });
  return media!;
}
