import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { QueryView, ScreenScroll } from '@/components/screen';
import { Button, EmptyState, Icon, Notice, SectionHeader, Txt } from '@/components/ui';
import { discoverAccounts, selectAccount, selectAdAccount } from '@/lib/api';
import { accounts, adAccounts } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { radius, space, useTheme } from '@/lib/theme';
import type { DiscoveredAccounts } from '@/lib/types';

function finish() {
  router.dismissTo('/');
}

export default function ChooseAccounts() {
  const { code, state, error } = useLocalSearchParams<{
    code?: string;
    state?: string;
    error?: string;
  }>();
  const ready = Boolean(code && state) && !error;
  // The code works once. Keying by state means a second copy of this screen reuses the result.
  const query = useQuery({
    queryKey: ['meta-connection', state],
    queryFn: () => discoverAccounts(code ?? '', state ?? ''),
    enabled: ready,
    staleTime: Infinity,
    retry: false,
  });

  return (
    <ScreenScroll>
      {!ready || query.isError ? (
        <EmptyState
          icon="link-outline"
          title="Accounts not connected"
          text="The sign-in with Meta wasn't completed. You can try again from your profile."
        >
          <Button title="Close" variant="secondary" onPress={finish} />
        </EmptyState>
      ) : (
        <QueryView query={query}>{(found) => <Selection found={found} />}</QueryView>
      )}
    </ScreenScroll>
  );
}

function Selection({ found }: { found: DiscoveredAccounts }) {
  const t = useTheme();
  const client = useQueryClient();
  const { finishOnboarding } = useSession();
  const instagramPages = found.pages.filter((page) => page.instagramAccount);
  // Someone with a single option almost always wants it.
  const [facebook, setFacebook] = useState(
    found.pages.length === 1 ? found.pages[0].pageId : null
  );
  const [instagram, setInstagram] = useState(
    instagramPages.length === 1 ? instagramPages[0].pageId : null
  );
  const [ads, setAds] = useState<string | null>(null);

  const connect = useMutation({
    mutationFn: async () => {
      if (facebook) await selectAccount(found.connectionId, facebook, 'facebook');
      if (instagram) await selectAccount(found.connectionId, instagram, 'instagram');
      if (ads) await selectAdAccount(found.connectionId, ads);
    },
    onSuccess: () => {
      finishOnboarding();
      finish();
    },
    onSettled: () =>
      Promise.all([
        client.invalidateQueries({ queryKey: accounts.queryKey }),
        client.invalidateQueries({ queryKey: adAccounts.queryKey }),
      ]),
  });

  if (found.pages.length === 0 && found.adAccounts.length === 0) {
    return (
      <EmptyState
        icon="flag-outline"
        title="No Facebook Pages found"
        text="You need to manage a Facebook Page. For Instagram, link a professional account to that Page."
      >
        <Button title="Close" variant="secondary" onPress={finish} />
      </EmptyState>
    );
  }

  return (
    <View style={{ gap: space.lg }}>
      <Txt color={t.muted}>Pick the accounts you want to use with Social Connect.</Txt>
      <Group
        title="Facebook Page"
        options={found.pages.map((page) => ({ value: page.pageId, label: page.pageName }))}
        value={facebook}
        onChange={setFacebook}
      />
      <Group
        title="Instagram"
        options={instagramPages.map((page) => ({
          value: page.pageId,
          label: `@${page.instagramAccount?.username}`,
        }))}
        value={instagram}
        onChange={setInstagram}
      />
      <Group
        title="Ad account (optional)"
        options={found.adAccounts.map((item) => ({ value: item.id, label: item.name }))}
        value={ads}
        onChange={setAds}
      />
      {connect.error ? <Notice tone="danger" text={connect.error.message} /> : null}
      <Button
        title="Connect"
        disabled={!facebook && !instagram && !ads}
        loading={connect.isPending}
        onPress={() => connect.mutate()}
      />
      <Button title="Cancel" variant="plain" onPress={finish} />
    </View>
  );
}

function Group({
  title,
  options,
  value,
  onChange,
}: {
  title: string;
  options: { value: string; label: string }[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const t = useTheme();
  if (options.length === 0) return null;
  return (
    <View style={{ gap: space.sm }}>
      <SectionHeader title={title} />
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={option.value}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: selected }}
            aria-checked={selected}
            accessibilityLabel={option.label}
            onPress={() => onChange(selected ? null : option.value)}
            style={[
              styles.option,
              { backgroundColor: t.surface, borderColor: selected ? t.primary : t.border },
            ]}
          >
            <Txt variant="label" style={{ flex: 1 }}>
              {option.label}
            </Txt>
            <Icon
              name={selected ? 'checkmark-circle' : 'ellipse-outline'}
              color={selected ? t.accent : t.muted}
            />
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    minHeight: 56,
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
  },
});
