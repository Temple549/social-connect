import { useMutation, useQueryClient } from '@tanstack/react-query';
import { updateWorkspace } from './api';
import { workspace as workspaceQuery } from './queries';
import { useSession } from './session';

export function useSaveTimeZone() {
  const client = useQueryClient();
  const { saveWorkspace } = useSession();
  return useMutation({
    mutationFn: updateWorkspace,
    onSuccess: async (saved) => {
      client.setQueryData(workspaceQuery.queryKey, saved);
      await saveWorkspace(saved);
    },
  });
}
