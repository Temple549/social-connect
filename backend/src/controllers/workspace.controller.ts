import { NextFunction, Request, Response } from 'express';
import { endpoints, UpdateWorkspaceInput } from '../contracts';
import { getWorkspace, updateWorkspace } from '../services/workspace.service';
import { respond } from '../utils/respond';
import { toWorkspace } from '../utils/serializers';

export async function getWorkspaceController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    respond(res, endpoints.getWorkspace, { data: toWorkspace(await getWorkspace(req.workspaceId!)) });
  } catch (error) {
    next(error);
  }
}

export async function updateWorkspaceController(req: Request, res: Response, next: NextFunction): Promise<void> {
  try {
    const workspace = await updateWorkspace(req.workspaceId!, req.body as UpdateWorkspaceInput);
    respond(res, endpoints.updateWorkspace, { data: toWorkspace(workspace) });
  } catch (error) {
    next(error);
  }
}
