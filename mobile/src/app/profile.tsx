import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router } from 'expo-router';
import type { PropsWithChildren } from 'react';
import { StyleSheet, View } from 'react-native';
import { MissingPermissions } from '@/components/missing-permissions';
import { QueryView, ScreenScroll, usePullToRefresh } from '@/components/screen';
import { Badge, Button, Card, Icon, Notice, SectionHeader, Txt, type IconName } from '@/components/ui';
import { disconnectAccount, disconnectAdAccount, verifyAccount } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import type { SocialAccount } from '@/lib/contracts';
import { platformName } from '@/lib/format';
import { accounts, adAccounts, invalidateAccounts } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import { useTimeZone } from '@/lib/use-time-zone';
import { useMetaConnect } from '@/lib/use-meta-connect';

type AccountAction = { kind: 'verify' | 'disconnect' | 'disconnect-ads'; id: string };

const ACTIONS: Record<AccountAction['kind'], (id: string) => Promise<unknown>> = {
  verify: verifyAccount,
  disconnect: disconnectAccount,
  'disconnect-ads': disconnectAdAccount,
};

export default function Profile() {
  const t = useTheme();
  const client = useQueryClient();
  const { profile, signOut } = useSession();
  const social = useQuery(accounts);
  const ads = useQuery(adAccounts);
  const connect = useMetaConnect();
  const refreshControl = usePullToRefresh(() => invalidateAccounts(client));
  const action = useMutation({
    mutationFn: ({ kind, id }: AccountAction) => ACTIONS[kind](id),
    onSettled: () => invalidateAccounts(client),
  });

  if (!profile) return null;
  const { user, workspace } = profile;
  const error = connect.error ?? action.error;
  const isBusy = connect.isPending || action.isPending;

  const askToDisconnect = (kind: AccountAction['kind'], id: string, name: string) =>
    confirm(
      `Disconnect ${name}?`,
      kind === 'disconnect'
        ? "You won't be able to publish to it, or see its comments, until you connect it again."
        : "You won't see its campaigns until you connect it again.",
      'Disconnect',
      () => action.mutate({ kind, id })
    );

  return (
    <ScreenScroll refreshControl={refreshControl}>
      <Card>
        <Txt variant="heading">{`${user.firstName} ${user.lastName}`}</Txt>
        <Txt color={t.muted}>{user.email}</Txt>
        <Txt color={t.muted}>{workspace.name}</Txt>
      </Card>
      <Button
        title="Settings"
        icon="settings-outline"
        variant="secondary"
        onPress={() => router.push('/settings')}
      />

      {error ? <Notice tone="danger" text={error.message} /> : null}

      <SectionHeader title="Connected accounts" />
      <QueryView query={social}>
        {(items) => (
          <>
            {items.map((item) => (
              <Connection
                key={item.id}
                icon={item.platform === 'facebook' ? 'logo-facebook' : 'logo-instagram'}
                name={item.accountName}
                kind={platformName[item.platform]}
                status={item.status}
              >
                <SocialDetails account={item} />
                <View style={styles.actions}>
                  {item.status !== 'connected' ? (
                    <Button
                      title="Reconnect"
                      disabled={isBusy}
                      onPress={() => connect.mutate({})}
                      style={styles.action}
                    />
                  ) : item.missingPermissions.length > 0 ? (
                    <Button
                      title="Grant permissions"
                      disabled={isBusy}
                      onPress={() => connect.mutate({ rerequest: true })}
                      style={styles.action}
                    />
                  ) : (
                    <Button
                      title="Check connection"
                      variant="secondary"
                      disabled={isBusy}
                      loading={action.isPending && action.variables.id === item.id}
                      onPress={() => action.mutate({ kind: 'verify', id: item.id })}
                      style={styles.action}
                    />
                  )}
                  <Button
                    title="Disconnect"
                    variant="plain"
                    disabled={isBusy}
                    onPress={() => askToDisconnect('disconnect', item.id, item.accountName)}
                    style={styles.action}
                  />
                </View>
              </Connection>
            ))}
            {items.length === 0 ? (
              <Txt color={t.muted}>
                Connect a Facebook Page, or an Instagram Business or Creator account linked to one.
              </Txt>
            ) : null}
          </>
        )}
      </QueryView>
      <Button
        title={social.data?.length ? 'Add another account' : 'Connect Facebook or Instagram'}
        icon="link-outline"
        variant={social.data?.length ? 'secondary' : 'primary'}
        disabled={isBusy}
        onPress={() => connect.mutate({})}
      />

      <SectionHeader title="Ad accounts" />
      {ads.data?.map((item) => (
        <Connection
          key={item.id}
          icon="megaphone-outline"
          name={item.accountName}
          kind="Ad account"
          status={item.status}
        >
          <View style={styles.actions}>
            {item.status !== 'connected' ? (
              <Button
                title="Connect again"
                disabled={isBusy}
                onPress={() => connect.mutate({ purpose: 'ads' })}
                style={styles.action}
              />
            ) : null}
            <Button
              title="Disconnect"
              variant="plain"
              disabled={isBusy}
              onPress={() => askToDisconnect('disconnect-ads', item.id, item.accountName)}
              style={styles.action}
            />
          </View>
        </Connection>
      ))}
      <Button
        title={ads.data?.length ? 'Add another ad account' : 'Connect ad account'}
        icon="megaphone-outline"
        variant="secondary"
        disabled={isBusy}
        onPress={() => connect.mutate({ purpose: 'ads' })}
      />

      <Button
        title="Sign out"
        variant="danger"
        onPress={() =>
          confirm('Sign out?', 'Scheduled posts will still go out.', 'Sign out', signOut)
        }
        style={{ marginTop: space.lg }}
      />
    </ScreenScroll>
  );
}

const CAPABILITIES = { publish: 'Publish', comments: 'Comments', insights: 'Insights' } as const;

function SocialDetails({ account }: { account: SocialAccount }) {
  const { format, when } = useTimeZone();
  const t = useTheme();
  if (account.status !== 'connected') {
    return (
      <Txt variant="caption" color={t.muted}>
        Facebook no longer accepts this connection. Reconnect to keep using it.
      </Txt>
    );
  }
  const { capabilities, missingPermissions, dataAccessExpiresAt, lastCheckedAt } = account;
  const lacksPageRole = capabilities?.publish === false && missingPermissions.length === 0;
  return (
    <>
      {capabilities ? (
        <View style={styles.capabilities}>
          {(Object.keys(CAPABILITIES) as (keyof typeof CAPABILITIES)[]).map((name) => (
            <Badge
              key={name}
              text={`${CAPABILITIES[name]}: ${capabilities[name] ? 'allowed' : 'not allowed'}`}
              tone={capabilities[name] ? 'success' : 'neutral'}
            />
          ))}
        </View>
      ) : (
        <Txt variant="caption" color={t.muted}>
          Check this connection to see what it is allowed to do.
        </Txt>
      )}
      <MissingPermissions permissions={missingPermissions} />
      {lacksPageRole ? (
        <Txt variant="caption" color={t.warning}>
          Your role on this Page does not allow publishing. Ask a Page admin for content access.
        </Txt>
      ) : null}
      {dataAccessExpiresAt ? (
        <Txt variant="caption" color={t.muted}>
          {`Reconnect by ${format(dataAccessExpiresAt, 'date')} to keep data access.`}
        </Txt>
      ) : null}
      {lastCheckedAt ? (
        <Txt variant="caption" color={t.muted}>
          {`Last checked: ${when(lastCheckedAt)}`}
        </Txt>
      ) : null}
    </>
  );
}

function Connection({
  icon,
  name,
  kind,
  status,
  children,
}: PropsWithChildren<{ icon: IconName; name: string; kind: string; status: SocialAccount['status'] }>) {
  const t = useTheme();
  const connected = status === 'connected';
  return (
    <Card style={{ gap: space.sm }}>
      <View style={styles.row}>
        <Icon name={icon} size={26} />
        <View style={{ flex: 1 }}>
          <Txt variant="label" numberOfLines={1}>
            {name}
          </Txt>
          <Txt variant="caption" color={t.muted}>
            {kind}
          </Txt>
        </View>
        <Badge
          text={connected ? 'Connected' : status === 'expired' ? 'Expired' : 'Needs reconnecting'}
          tone={connected ? 'success' : 'warning'}
        />
      </View>
      {children}
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  capabilities: { flexDirection: 'row', flexWrap: 'wrap', gap: space.xs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  action: { flexGrow: 1, paddingHorizontal: space.sm },
});
