'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { Modal } from '@/components/ui/Modal';
import { updateWorkspace } from '@/lib/api/workspace';
import { saveWorkspace } from '@/lib/auth/session';
import { useTimeZone, WORKSPACE_KEY } from '@/lib/hooks/useTimeZone';
import { TimeZoneField } from './TimeZoneField';
import { APP_NAME } from '@/lib/contracts/brand';

/** Names the zone in use, asks once for a workspace that has none, and lets the user change it. */
export function TimeZoneChoice() {
  const queryClient = useQueryClient();
  const { zone, name, isChosen, isKnown } = useTimeZone();
  const [isOpen, setIsOpen] = useState(false);
  const [selected, setSelected] = useState(zone);

  const save = useMutation({
    mutationFn: (timeZone: string) => updateWorkspace({ timeZone }),
    onSuccess: (workspace) => {
      saveWorkspace(workspace);
      queryClient.setQueryData(WORKSPACE_KEY, workspace);
      setIsOpen(false);
    },
  });
  const open = () => {
    save.reset();
    setSelected(zone);
    setIsOpen(true);
  };

  if (!isKnown) return null;

  return (
    <>
      {isChosen ? (
        <p className="text-sm text-gray-600">
          All times in {name} ·{' '}
          <button type="button" onClick={open} className="font-medium text-blue-600 hover:text-blue-700">
            Change time zone
          </button>
        </p>
      ) : (
        <div className="rounded-lg border border-blue-200 bg-blue-50 p-4 text-sm text-gray-900">
          <p>
            Your workspace has no time zone yet. This device is set to <strong className="font-medium">{name}</strong>.
            Whichever you choose is used for every time in {APP_NAME}, on every device.
          </p>
          <div className="mt-3 flex flex-wrap gap-3">
            <Button size="sm" onClick={() => save.mutate(zone)} isLoading={save.isPending && !isOpen}>
              Use {name}
            </Button>
            <Button size="sm" variant="secondary" onClick={open}>
              Choose another
            </Button>
          </div>
          {save.error && !isOpen && <p role="alert" className="mt-3 text-red-700">{save.error.message}</p>}
        </div>
      )}

      <Modal isOpen={isOpen} onClose={() => setIsOpen(false)} title="Time zone of your workspace">
        <form
          onSubmit={(event) => {
            event.preventDefault();
            save.mutate(selected);
          }}
          className="space-y-4"
        >
          <TimeZoneField value={selected} onChange={setSelected} />
          {save.error && <ErrorMessage message={save.error.message} />}
          <div className="flex gap-3">
            <Button type="button" variant="secondary" onClick={() => setIsOpen(false)} className="flex-1">
              Cancel
            </Button>
            <Button type="submit" isLoading={save.isPending} className="flex-1">
              Save
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
