import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateWorkspace } from './api';
import { workspace as workspaceQuery } from './queries';
import { useSession } from './session';

export function useSaveWorkspace() {
  const client = useQueryClient();
  const { saveProfile } = useSession();
  return useMutation({
    mutationFn: updateWorkspace,
    onSuccess: async (saved) => {
      client.setQueryData(workspaceQuery.queryKey, saved);
      await saveProfile({ workspace: saved });
    },
  });
}
