import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { MissingPermissions } from '@/components/missing-permissions';
import { QueryView, ScreenScroll } from '@/components/screen';
import { Button, EmptyState, Icon, Notice, SectionHeader, Txt } from '@/components/ui';
import { completeMetaConnect, selectAccount, selectAdAccount } from '@/lib/api';
import { APP_NAME, type MetaDiscovery } from '@/lib/contracts';
import { invalidateAccounts } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { radius, space, useTheme } from '@/lib/theme';

const CANCELLED = 'You cancelled the Facebook request, so nothing was connected.';
const FAILED = "Facebook didn't complete the request, so nothing was connected. Please try again.";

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
    queryFn: () => completeMetaConnect(code ?? '', state ?? ''),
    enabled: ready,
    staleTime: Infinity,
    retry: false,
  });

  return (
    <ScreenScroll>
      {!ready || query.isError ? (
        <EmptyState
          icon="link-outline"
          title="Not connected"
          text={query.error?.message ?? (error === 'denied' ? CANCELLED : FAILED)}
        >
          <Button title="Close" variant="secondary" onPress={finish} />
        </EmptyState>
      ) : (
        <QueryView query={query}>{(found) => <Selection found={found} />}</QueryView>
      )}
    </ScreenScroll>
  );
}

interface Step {
  key: string;
  name: string;
  connect: () => Promise<unknown>;
}

function Selection({ found }: { found: MetaDiscovery }) {
  const t = useTheme();
  const client = useQueryClient();
  const { finishOnboarding } = useSession();
  const { connectionId, pages, adAccounts } = found;
  const instagramPages = pages.filter((page) => page.instagramAccount);
  // Someone with a single option almost always wants it.
  const [facebook, setFacebook] = useState(pages.length === 1 ? pages[0].pageId : null);
  const [instagram, setInstagram] = useState(
    instagramPages.length === 1 ? instagramPages[0].pageId : null
  );
  const [ads, setAds] = useState(adAccounts.length === 1 ? adAccounts[0].id : null);
  /** Choices already saved, so trying again repeats only what failed. */
  const [saved, setSaved] = useState<string[]>([]);

  const connect = useMutation({
    mutationFn: async () => {
      const steps: Step[] = [];
      if (facebook) {
        steps.push({
          key: `facebook:${facebook}`,
          name: 'Facebook',
          connect: () => selectAccount(connectionId, facebook, 'facebook'),
        });
      }
      if (instagram) {
        steps.push({
          key: `instagram:${instagram}`,
          name: 'Instagram',
          connect: () => selectAccount(connectionId, instagram, 'instagram'),
        });
      }
      if (ads) {
        steps.push({
          key: `ads:${ads}`,
          name: 'Ad account',
          connect: () => selectAdAccount(connectionId, ads),
        });
      }

      // Each account is saved on its own, so one failure does not undo the others.
      const failures: string[] = [];
      for (const step of steps.filter(({ key }) => !saved.includes(key))) {
        try {
          await step.connect();
          setSaved((current) => [...current, step.key]);
        } catch (reason) {
          const message = reason instanceof Error ? reason.message : 'Please try again.';
          failures.push(`${step.name} was not connected. ${message}`);
        }
      }
      if (failures.length > 0) throw new Error(failures.join(' '));
    },
    onSuccess: () => {
      finishOnboarding();
      finish();
    },
    onSettled: () => invalidateAccounts(client),
  });

  if (pages.length === 0 && adAccounts.length === 0) {
    return (
      <View style={{ gap: space.md }}>
        <MissingPermissions permissions={found.missingPermissions} />
        <EmptyState
          icon="flag-outline"
          title="Nothing to connect was found"
          text="You need a role on a Facebook Page, and you must select that Page when Facebook asks which ones to share."
        >
          <Button title="Close" variant="secondary" onPress={finish} />
        </EmptyState>
      </View>
    );
  }

  return (
    <View style={{ gap: space.lg }}>
      <Txt color={t.muted}>{`Choose which accounts ${APP_NAME} may use.`}</Txt>
      <MissingPermissions permissions={found.missingPermissions} />
      <Group
        title="Facebook Page"
        options={pages.map((page) => ({
          value: page.pageId,
          label: page.pageName,
          note: page.canPublish ? undefined : 'Your role does not allow publishing',
        }))}
        value={facebook}
        onChange={setFacebook}
      />
      <Group
        title="Instagram"
        options={instagramPages.map(({ pageId, pageName, instagramAccount }) => ({
          value: pageId,
          label: instagramAccount?.username
            ? `@${instagramAccount.username}`
            : (instagramAccount?.name ?? 'Instagram account'),
          note: `Through ${pageName}`,
        }))}
        value={instagram}
        onChange={setInstagram}
      />
      {pages.length > 0 && instagramPages.length === 0 ? (
        <Txt color={t.muted}>
          No Instagram account found. It must be a Business or Creator account linked to one of
          these Pages.
        </Txt>
      ) : null}
      <Group
        title="Ad account"
        options={adAccounts.map((item) => ({ value: item.id, label: item.name }))}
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
  options: { value: string; label: string; note?: string }[];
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
            accessibilityLabel={[option.label, option.note].filter(Boolean).join('. ')}
            onPress={() => onChange(selected ? null : option.value)}
            style={[
              styles.option,
              { backgroundColor: t.surface, borderColor: selected ? t.primary : t.border },
            ]}
          >
            <View style={{ flex: 1 }}>
              <Txt variant="label">{option.label}</Txt>
              {option.note ? (
                <Txt variant="caption" color={t.muted}>
                  {option.note}
                </Txt>
              ) : null}
            </View>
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
    minHeight: 60,
    borderWidth: 1.5,
    borderRadius: radius.md,
    paddingHorizontal: space.lg,
    paddingVertical: space.sm,
  },
});
