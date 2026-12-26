/** Most jobs scanned when filtering a queue by workspace. */
export const WORKSPACE_JOB_SCAN_LIMIT = 1000;

/**
 * Whether job data belongs to a workspace.
 * Dead-letter jobs carry the workspace inside the original job's data.
 */
export function belongsToWorkspace(data: unknown, workspaceId: string): boolean {
  const jobData = data as
    | { workspaceId?: unknown; originalJobData?: { workspaceId?: unknown } }
    | undefined;
  const owner = jobData?.workspaceId ?? jobData?.originalJobData?.workspaceId;
  return typeof owner === 'string' && owner === workspaceId;
}
