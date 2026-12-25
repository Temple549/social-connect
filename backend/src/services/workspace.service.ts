import type { UpdateWorkspaceInput } from '../contracts';
import { NotFoundError } from '../errors';
import { IWorkspace, Workspace } from '../models/Workspace';
import type { Types } from 'mongoose';

export type StoredWorkspace = IWorkspace & { _id: Types.ObjectId };

const notFound = () => new NotFoundError('No workspace found for this account.', 'Workspace');

export async function getWorkspace(workspaceId: string): Promise<StoredWorkspace> {
  const workspace = await Workspace.findById(workspaceId).lean<StoredWorkspace>();
  if (!workspace) throw notFound();
  return workspace;
}

/** Changes only what was sent. Scheduled posts are stored as moments, so another zone moves none of them. */
export async function updateWorkspace(workspaceId: string, input: UpdateWorkspaceInput): Promise<StoredWorkspace> {
  const workspace = await Workspace.findByIdAndUpdate(
    workspaceId,
    { $set: input },
    { returnDocument: 'after', runValidators: true }
  ).lean<StoredWorkspace>();
  if (!workspace) throw notFound();
  return workspace;
}
