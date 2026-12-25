'use client';

import { useQuery } from '@tanstack/react-query';
import {
  ACCOUNT_KEY,
  EmailState,
  NameForm,
  OtherLogins,
  PasswordForm,
  SettingsPart,
  WorkspaceForm,
} from '@/components/features/SettingsParts';
import { ThemeChoice } from '@/components/features/ThemeChoice';
import { ErrorMessage } from '@/components/ui/ErrorMessage';
import { getAccount } from '@/lib/api/account';
import { messageOf } from '@/lib/api/client';
import { useSignedIn } from '@/lib/hooks/useSignedIn';

// Dashboard pages require authentication and cannot be statically generated
export const dynamic = 'force-dynamic';

export default function SettingsPage() {
  const { user, workspace } = useSignedIn();
  const account = useQuery({
    queryKey: ACCOUNT_KEY,
    queryFn: getAccount,
    refetchOnMount: 'always',
    refetchOnWindowFocus: 'always',
  });
  // Signing out; the page is about to leave
  if (!user || !workspace) return null;

  return (
    <div className="max-w-2xl space-y-6">
      <h1 className="text-2xl font-bold text-gray-900">Settings</h1>
      <NameForm user={user} />
      <WorkspaceForm workspace={workspace} />
      <SettingsPart title="Appearance">
        <ThemeChoice />
      </SettingsPart>
      {account.error && (
        <div role="alert">
          <ErrorMessage
            title={account.data ? 'Your email and devices may be out of date' : 'Your email and devices could not be loaded'}
            message={messageOf(account.error)}
            onRetry={() => account.refetch()}
          />
        </div>
      )}
      {account.isPending && <SettingsPart title="Email"><p role="status" className="text-sm text-gray-600">Loading…</p></SettingsPart>}
      {account.data && <EmailState account={account.data} />}
      <PasswordForm email={user.email} />
      {account.data && <OtherLogins count={account.data.otherLogins} />}
    </div>
  );
}
