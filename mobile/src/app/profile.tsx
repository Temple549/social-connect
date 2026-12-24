import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { StyleSheet, View } from 'react-native';
import { QueryView, ScreenScroll, usePullToRefresh } from '@/components/screen';
import { Badge, Button, Card, Icon, Notice, SectionHeader, Txt, type IconName } from '@/components/ui';
import { disconnectAccount, disconnectAdAccount } from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { platformName } from '@/lib/format';
import { accounts, adAccounts } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import type { ConnectionStatus } from '@/lib/types';
import { useMetaConnect } from '@/lib/use-meta-connect';

export default function Profile() {
  const t = useTheme();
  const client = useQueryClient();
  const { profile, signOut } = useSession();
  const social = useQuery(accounts);
  const ads = useQuery(adAccounts);
  const connect = useMetaConnect();
  const refresh = () =>
    Promise.all([
      client.invalidateQueries({ queryKey: accounts.queryKey }),
      client.invalidateQueries({ queryKey: adAccounts.queryKey }),
    ]);
  const refreshControl = usePullToRefresh(refresh);
  const disconnect = useMutation({
    mutationFn: ({ kind, id }: { kind: 'social' | 'ads'; id: string }) =>
      kind === 'social' ? disconnectAccount(id) : disconnectAdAccount(id),
    onSettled: refresh,
  });

  if (!profile) return null;
  const { user, workspace } = profile;
  const error = connect.error ?? disconnect.error;

  const askToDisconnect = (kind: 'social' | 'ads', id: string, name: string) =>
    confirm(
      `Disconnect ${name}?`,
      kind === 'social'
        ? "You won't be able to publish to it, or see its comments, until you connect it again."
        : "You won't see its campaigns until you connect it again.",
      'Disconnect',
      () => disconnect.mutate({ kind, id })
    );

  return (
    <ScreenScroll refreshControl={refreshControl}>
      <Card>
        <Txt variant="heading">{`${user.firstName} ${user.lastName}`}</Txt>
        <Txt color={t.muted}>{user.email}</Txt>
        <Txt color={t.muted}>{workspace.name}</Txt>
      </Card>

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
                onDisconnect={() => askToDisconnect('social', item.id, item.accountName)}
              />
            ))}
            {items.length === 0 ? <Txt color={t.muted}>No accounts connected yet.</Txt> : null}
          </>
        )}
      </QueryView>
      {ads.data?.map((item) => (
        <Connection
          key={item.id}
          icon="megaphone-outline"
          name={item.accountName}
          kind="Ad account"
          status={item.status}
          onDisconnect={() => askToDisconnect('ads', item.id, item.accountName)}
        />
      ))}
      <Button
        title={social.data?.length ? 'Add or reconnect accounts' : 'Connect accounts'}
        icon="link-outline"
        loading={connect.isPending}
        onPress={() => connect.mutate()}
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

function Connection({
  icon,
  name,
  kind,
  status,
  onDisconnect,
}: {
  icon: IconName;
  name: string;
  kind: string;
  status: ConnectionStatus;
  onDisconnect: () => void;
}) {
  const t = useTheme();
  const connected = status === 'connected';
  return (
    <Card style={{ gap: space.xs }}>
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
      <Button
        title="Disconnect"
        variant="plain"
        onPress={onDisconnect}
        style={{ alignSelf: 'flex-end', paddingHorizontal: space.sm }}
      />
    </Card>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
});
