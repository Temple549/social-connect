import mongoose, { ClientSession, Types } from 'mongoose';
import { log } from '../config/logger';
import { Content } from '../models/Content';
import { IMedia, Media } from '../models/Media';
import { deleteMediaAsset } from './cloudinary.service';
import { NotFoundError } from '../errors';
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

export async function deleteMedia(
  contentId: Types.ObjectId,
  mediaId: Types.ObjectId,
  workspaceId: Types.ObjectId
): Promise<void> {
  let removed: Pick<IMedia, 'publicId' | 'type'> | null = null;
  await mongoose.connection.transaction(async (session) => {
    const filter = { _id: mediaId, content: contentId, workspace: workspaceId };
    if (!(await Media.exists(filter).session(session))) {
      throw new NotFoundError('Media not found for this content and workspace.', 'Media');
    }
    await holdEditable(contentId, workspaceId, session);
    removed = await Media.findOneAndDelete(filter, { session }).lean();
  });

  // The post no longer has this image. A file left behind only costs storage.
  const { publicId, type } = removed!;
  try {
    await deleteMediaAsset(publicId, type);
  } catch (error) {
    log.error('A removed file was left behind in Cloudinary', {
      contentId: contentId.toString(),
      mediaPublicId: publicId,
      error: error instanceof Error ? error.message : 'Unknown error',
    });
  }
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
export async function createMedia(input: CreateMediaInput): Promise<MediaResult> {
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
        },
      ],
      { session }
    );
    media = toResult(created);
  });
  return media!;
}
