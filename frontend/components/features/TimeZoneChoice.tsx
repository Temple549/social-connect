'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Button } from '@/components/ui/Button';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { Modal } from '@/components/ui/Modal';
import { updateWorkspace } from '@/lib/api/workspace';
import { saveWorkspace } from '@/lib/auth/session';
import { useTimeZone, WORKSPACE_KEY } from '@/lib/hooks/useTimeZone';
import { allZones, formatInZone } from '@/lib/time-zone';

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
            Whichever you choose is used for every time in Social Connect, on every device.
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
          <label className="block text-sm font-medium text-gray-700">
            Time zone
            <select
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-300 bg-white px-3 py-2 focus:border-transparent focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              {allZones(zone).map((option) => (
                <option key={option} value={option}>
                  {option.replace(/_/g, ' ')}
                </option>
              ))}
            </select>
          </label>
          <p className="text-sm text-gray-600">It is now {formatInZone(selected, new Date(), 'dayTime')} there.</p>
          <p className="text-sm text-gray-600">
            Scheduled posts still go out at the same real moment. Only the clock time shown for them changes.
          </p>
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
