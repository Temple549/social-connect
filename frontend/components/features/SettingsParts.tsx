'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useId, useState, type FormEvent, type ReactNode } from 'react';
import { Button } from '@/components/ui/Button';
import { Input } from '@/components/ui/Input';
import { changePassword, resendVerification, signOutOthers, updateAccount } from '@/lib/api/account';
import { APIError, messageOf } from '@/lib/api/client';
import { updateWorkspace } from '@/lib/api/workspace';
import { saveWorkspace } from '@/lib/auth/session';
import { newPasswordSchema } from '@/lib/contracts';
import { useTimeZone, WORKSPACE_KEY } from '@/lib/hooks/useTimeZone';
import type { Account, User, Workspace } from '@/types/api';
import { TimeZoneField } from './TimeZoneField';

export const ACCOUNT_KEY = ['account'];

export function SettingsPart({ title, children }: { title: string; children: ReactNode }) {
  const id = useId();
  return (
    <section aria-labelledby={id} className="rounded-lg border border-gray-200 bg-white p-6 shadow-sm">
      <h2 id={id} className="text-base font-semibold text-gray-900">{title}</h2>
      <div className="mt-4 space-y-4">{children}</div>
    </section>
  );
}

const fieldsOf = (error: unknown): Record<string, string> => (error instanceof APIError ? error.fields : {});

interface ResultProps {
  error?: unknown;
  done?: string | false;
  /** Fields that show their own errors. */
  fields?: string[];
}

/** What came of pressing a button, said next to it. */
function Result({ error, done, fields = [] }: ResultProps) {
  const problems = Object.entries(fieldsOf(error));
  const [other] = problems.filter(([name]) => !fields.includes(name));
  if (error && (other || problems.length === 0)) {
    return <p role="alert" className="text-sm text-red-700">{other ? other[1] : messageOf(error)}</p>;
  }
  return <p role="status" className="text-sm text-green-700">{!error && done}</p>;
}

export function NameForm({ user }: { user: User }) {
  const queryClient = useQueryClient();
  /** What was typed and not saved yet. */
  const [draft, setDraft] = useState<Partial<Pick<User, 'firstName' | 'lastName'>>>({});
  const firstName = draft.firstName ?? user.firstName;
  const lastName = draft.lastName ?? user.lastName;
  const isChanged = firstName.trim() !== user.firstName || lastName.trim() !== user.lastName;

  const save = useMutation({
    mutationFn: updateAccount,
    onSuccess: () => {
      setDraft({});
      return queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY });
    },
  });
  const type = (change: typeof draft) => {
    save.reset();
    setDraft((before) => ({ ...before, ...change }));
  };
  const errors = fieldsOf(save.error);

  return (
    <SettingsPart title="Your name">
      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate({ firstName, lastName });
        }}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="First name"
            autoComplete="given-name"
            value={firstName}
            onChange={(event) => type({ firstName: event.target.value })}
            error={errors.firstName}
          />
          <Input
            label="Last name"
            autoComplete="family-name"
            value={lastName}
            onChange={(event) => type({ lastName: event.target.value })}
            error={errors.lastName}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={!isChanged || save.isPending} isLoading={save.isPending}>
            Save name
          </Button>
          <Result error={save.error} done={save.isSuccess && 'Saved'} fields={['firstName', 'lastName']} />
        </div>
      </form>
    </SettingsPart>
  );
}

export function WorkspaceForm({ workspace }: { workspace: Workspace }) {
  const queryClient = useQueryClient();
  const { zone, isChosen, isKnown } = useTimeZone();
  const [draft, setDraft] = useState<{ name?: string; timeZone?: string }>({});
  const name = draft.name ?? workspace.name;
  const timeZone = draft.timeZone ?? zone;
  const change = {
    ...(name.trim() === workspace.name ? {} : { name }),
    // A workspace without a zone takes the one of this device, if the user saves it
    ...(isKnown && (!isChosen || timeZone !== zone) ? { timeZone } : {}),
  };

  const save = useMutation({
    mutationFn: updateWorkspace,
    onSuccess: (saved) => {
      saveWorkspace(saved);
      queryClient.setQueryData(WORKSPACE_KEY, saved);
      setDraft({});
    },
  });
  const type = (typed: typeof draft) => {
    save.reset();
    setDraft((before) => ({ ...before, ...typed }));
  };

  return (
    <SettingsPart title="Workspace">
      <form
        noValidate
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          save.mutate(change);
        }}
      >
        <Input
          label="Workspace name"
          autoComplete="organization"
          value={name}
          onChange={(event) => type({ name: event.target.value })}
          error={fieldsOf(save.error).name}
        />
        <TimeZoneField value={timeZone} onChange={(chosen) => type({ timeZone: chosen })} />
        <div className="flex flex-wrap items-center gap-3">
          <Button
            type="submit"
            size="sm"
            disabled={Object.keys(change).length === 0 || save.isPending}
            isLoading={save.isPending}
          >
            Save workspace
          </Button>
          <Result error={save.error} done={save.isSuccess && 'Saved'} fields={['name']} />
        </div>
      </form>
    </SettingsPart>
  );
}

export function EmailState({ account: { user, emailVerified } }: { account: Account }) {
  const queryClient = useQueryClient();
  const send = useMutation({
    mutationFn: resendVerification,
    // It may have been confirmed meanwhile
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY }),
  });
  return (
    <SettingsPart title="Email">
      <p className="break-words text-sm text-gray-900">
        {user.email} ·{' '}
        <span className={emailVerified ? 'text-green-700' : 'text-yellow-800'}>
          {emailVerified ? 'Confirmed' : 'Not confirmed yet'}
        </span>
      </p>
      {!emailVerified && (
        <div className="flex flex-wrap items-center gap-3">
          <Button size="sm" variant="secondary" onClick={() => send.mutate()} disabled={send.isPending} isLoading={send.isPending}>
            Send the link again
          </Button>
          <Result error={send.error} done={send.isSuccess && 'Sent. The link works for 24 hours.'} />
        </div>
      )}
      <p className="text-sm text-gray-600">You sign in with this address. It cannot be changed yet.</p>
    </SettingsPart>
  );
}

const EMPTY = { currentPassword: '', newPassword: '', repeated: '' };

export function PasswordForm({ email }: { email: string }) {
  const queryClient = useQueryClient();
  const [typed, setTyped] = useState(EMPTY);
  const [problems, setProblems] = useState<Partial<typeof EMPTY>>({});

  const save = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      setTyped(EMPTY);
      return queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY });
    },
  });
  const type = (change: Partial<typeof EMPTY>) => {
    save.reset();
    setProblems({});
    setTyped((before) => ({ ...before, ...change }));
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const { currentPassword, newPassword, repeated } = typed;
    const found: typeof problems = {};
    if (!currentPassword) found.currentPassword = 'Your current password is required.';
    const unsuitable = newPasswordSchema.safeParse(newPassword).error?.issues[0].message;
    if (unsuitable) found.newPassword = unsuitable;
    else if (newPassword !== repeated) found.repeated = 'The two new passwords are not the same.';
    setProblems(found);
    if (Object.keys(found).length === 0) save.mutate({ currentPassword, newPassword });
  };

  const errors = { ...fieldsOf(save.error), ...problems };
  // Without an answer nobody knows whether it was changed
  const isUnknown = !!save.error && !(save.error instanceof APIError);

  return (
    <SettingsPart title="Password">
      <p className="text-sm text-gray-600">You stay signed in here. All other browsers and devices are signed out.</p>
      <form noValidate className="space-y-4" onSubmit={submit}>
        {/* Tells password managers whose password this is */}
        <input type="text" name="username" autoComplete="username" value={email} readOnly hidden />
        <Input
          label="Current password"
          type="password"
          autoComplete="current-password"
          value={typed.currentPassword}
          onChange={(event) => type({ currentPassword: event.target.value })}
          error={errors.currentPassword}
        />
        <div className="grid gap-4 sm:grid-cols-2">
          <Input
            label="New password"
            type="password"
            autoComplete="new-password"
            value={typed.newPassword}
            onChange={(event) => type({ newPassword: event.target.value })}
            error={errors.newPassword}
          />
          <Input
            label="New password again"
            type="password"
            autoComplete="new-password"
            value={typed.repeated}
            onChange={(event) => type({ repeated: event.target.value })}
            error={errors.repeated}
          />
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" size="sm" disabled={save.isPending} isLoading={save.isPending}>
            Change password
          </Button>
          {isUnknown ? (
            <p role="alert" className="text-sm text-red-700">
              The connection was lost, so your password may or may not be changed. Sign in with the new one to find out; if it
              does not work, the old one still does.
            </p>
          ) : (
            <Result
              error={save.error}
              done={save.isSuccess && 'Your password is changed.'}
              fields={['currentPassword', 'newPassword']}
            />
          )}
        </div>
      </form>
    </SettingsPart>
  );
}

export function OtherLogins({ count }: { count: number }) {
  const queryClient = useQueryClient();
  const end = useMutation({
    mutationFn: signOutOthers,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ACCOUNT_KEY }),
  });
  const logins = count === 1 ? '1 other browser or device' : `${count} other browsers or devices`;
  return (
    <SettingsPart title="Other devices">
      <p className="text-sm text-gray-900">
        {count === 0 ? 'You are signed in only here.' : `You are signed in on ${logins}.`}
      </p>
      <div className="flex flex-wrap items-center gap-3">
        {count > 0 && (
          <Button
            size="sm"
            variant="secondary"
            disabled={end.isPending}
            isLoading={end.isPending}
            onClick={() => {
              if (window.confirm(`Sign out on ${logins}?`)) end.mutate();
            }}
          >
            {count === 1 ? 'Sign it out' : 'Sign them out'}
          </Button>
        )}
        <Result
          error={end.error}
          done={end.isSuccess && 'Signed out. A page that is open there can work for up to 10 more minutes.'}
        />
      </div>
    </SettingsPart>
  );
}
