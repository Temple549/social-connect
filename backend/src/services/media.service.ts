import { Types } from 'mongoose';
import { Content } from '../models/Content';
import { Media } from '../models/Media';
import { deleteMediaAsset } from './cloudinary.service';
import { NotFoundError, ExternalServiceError } from '../errors';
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
  createdAt: Date;
  updatedAt: Date;
}

export async function deleteMedia(
  contentId: Types.ObjectId,
  mediaId: Types.ObjectId,
  workspaceId: Types.ObjectId
): Promise<void> {
  const media = await Media.findOne({
    _id: mediaId,
    content: contentId,
    workspace: workspaceId,
  });

  if (!media) {
    throw new NotFoundError('Media not found for this content and workspace.', 'Media');
  }

  const content = await Content.findOne({ _id: contentId, workspace: workspaceId });
  if (content) assertEditable(content.status);

  await deleteMediaAsset(media.publicId, media.type);

  try {
    const deleteResult = await Media.deleteOne({
      _id: mediaId,
      content: contentId,
      workspace: workspaceId,
    });

    if (deleteResult.deletedCount !== 1) {
      throw new ExternalServiceError('Media document was not deleted from MongoDB.');
    }
  } catch (error) {
    throw new ExternalServiceError(
      'Cloudinary asset was deleted, but the Media document could not be deleted from MongoDB.'
    );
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

  return mediaDocuments.map((media) => {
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
      createdAt: media.createdAt,
      updatedAt: media.updatedAt,
    };
  });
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
  // Verify the Content exists and belongs to the workspace
  const content = await Content.findOne({
    _id: input.contentId,
    workspace: input.workspaceId,
  });

  if (!content) {
    throw new NotFoundError('Content not found or does not belong to this workspace.', 'Content');
  }
  assertEditable(content.status);

  // Create the Media document
  const media = await Media.create({
    workspace: input.workspaceId,
    content: input.contentId,
    uploadedBy: input.uploadedBy,
    type: input.type,
    url: input.url,
    publicId: input.publicId,
    fileName: input.fileName,
    mimeType: input.mimeType,
    size: input.size,
  });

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
    createdAt: media.createdAt,
    updatedAt: media.updatedAt,
  };
}
