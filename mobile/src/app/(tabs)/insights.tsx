import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { format, subDays } from 'date-fns';
import { router } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MetricGrid, Stat } from '@/components/metric-grid';
import { PostCard } from '@/components/post-card';
import { QueryView, ScreenScroll, TabScreen, usePullToRefresh } from '@/components/screen';
import { Badge, Button, Card, Chips, EmptyState, Icon, Notice, SectionHeader, Txt } from '@/components/ui';
import { getCampaignInsights, listPublications, syncCampaigns } from '@/lib/api';
import { formatNumber } from '@/lib/format';
import { adAccounts, campaignsFor, contentList, metrics } from '@/lib/queries';
import { space, useTheme } from '@/lib/theme';
import type { AdAccount, Campaign, Metric, Platform } from '@/lib/types';
import { fetchPostInsights } from '@/lib/use-post-insights';

type Scope = 'all' | Platform;

/** Each post costs a request to the platform, so a refresh covers only recent ones. */
const SYNC_LIMIT = 10;

export default function Insights() {
  const [tab, setTab] = useState<'posts' | 'ads'>('posts');
  return (
    <TabScreen title="Insights">
      <View style={{ paddingHorizontal: space.lg, paddingBottom: space.sm }}>
        <Chips
          options={[
            { value: 'posts', label: 'Posts' },
            { value: 'ads', label: 'Ads' },
          ]}
          value={tab}
          onChange={setTab}
        />
      </View>
      {tab === 'posts' ? <PostInsights /> : <AdInsights />}
    </TabScreen>
  );
}

function PostInsights() {
  const client = useQueryClient();
  const [scope, setScope] = useState<Scope>('all');
  const stored = useQuery(metrics);
  const content = useQuery(contentList);
  const published = (content.data ?? []).filter((item) => item.status === 'published');

  const sync = useMutation({
    mutationFn: async () => {
      const results = await Promise.allSettled(
        published.slice(0, SYNC_LIMIT).map(async (item) => {
          const live = (await listPublications(item.id)).filter(
            (publication) => publication.status === 'published'
          );
          return fetchPostInsights(
            item.id,
            live.map((publication) => publication.platform)
          );
        })
      );
      await client.invalidateQueries({ queryKey: metrics.queryKey });
      if (results.some((result) => result.status === 'rejected')) {
        throw new Error("Some posts couldn't be updated. Showing the last numbers we have.");
      }
    },
  });
  const refreshControl = usePullToRefresh(() => sync.mutateAsync());

  return (
    <ScreenScroll refreshControl={refreshControl}>
      {sync.error ? <Notice tone="warning" text={sync.error.message} /> : null}
      <QueryView query={stored}>
        {(all) =>
          all.length === 0 && published.length === 0 ? (
            <EmptyState
              icon="stats-chart-outline"
              title="No numbers yet"
              text="Publish a post and its performance will show up here."
            />
          ) : (
            <>
              <Chips
                options={[
                  { value: 'all', label: 'All' },
                  { value: 'facebook', label: 'Facebook' },
                  { value: 'instagram', label: 'Instagram' },
                ]}
                value={scope}
                onChange={setScope}
              />
              <MetricGrid metrics={inScope(all, scope)} empty="Nothing here yet." />
              <Button
                title="Update numbers"
                icon="refresh"
                variant="secondary"
                loading={sync.isPending}
                onPress={() => sync.mutate()}
              />
              {published.length > 0 ? <SectionHeader title="Published posts" /> : null}
              {published.map((item) => (
                <PostCard key={item.id} content={item} />
              ))}
            </>
          )
        }
      </QueryView>
    </ScreenScroll>
  );
}

function inScope(all: Metric[], scope: Scope): Metric[] {
  return scope === 'all' ? all : all.filter((item) => item.platform === scope);
}

function AdInsights() {
  const query = useQuery(adAccounts);
  const refreshControl = usePullToRefresh(query.refetch);
  return (
    <ScreenScroll refreshControl={refreshControl}>
      <QueryView query={query}>
        {(all) => {
          const connected = all.filter((account) => account.status === 'connected');
          return connected.length === 0 ? (
            <EmptyState
              icon="megaphone-outline"
              title="No ad account connected"
              text="Connect a Meta ad account to follow your campaigns."
            >
              <Button title="Connect accounts" onPress={() => router.push('/profile')} />
            </EmptyState>
          ) : (
            connected.map((account) => <AdAccountCampaigns key={account.id} account={account} />)
          );
        }}
      </QueryView>
    </ScreenScroll>
  );
}

function AdAccountCampaigns({ account }: { account: AdAccount }) {
  const t = useTheme();
  const query = useQuery(campaignsFor(account.id));
  const sync = useMutation({
    mutationFn: () => syncCampaigns(account.id),
    onSuccess: () => query.refetch(),
  });
  return (
    <View style={{ gap: space.sm }}>
      <SectionHeader title={account.accountName} />
      {sync.error ? <Notice tone="danger" text={sync.error.message} /> : null}
      <QueryView query={query}>
        {(items) => (
          <>
            {items.length === 0 ? <Txt color={t.muted}>No campaigns loaded yet.</Txt> : null}
            {items.map((item) => (
              <CampaignCard key={item.id} campaign={item} />
            ))}
          </>
        )}
      </QueryView>
      <Button
        title="Update campaigns"
        icon="refresh"
        variant="secondary"
        loading={sync.isPending}
        onPress={() => sync.mutate()}
      />
    </View>
  );
}

function CampaignCard({ campaign }: { campaign: Campaign }) {
  const t = useTheme();
  const [open, setOpen] = useState(false);
  const active = campaign.status.toUpperCase() === 'ACTIVE';
  const status = campaign.status.charAt(0).toUpperCase() + campaign.status.slice(1).toLowerCase();
  return (
    <View style={{ gap: space.sm }}>
      <Card
        label={`${campaign.name}, ${status}. ${open ? 'Hide' : 'Show'} results`}
        onPress={() => setOpen(!open)}
        style={styles.row}
      >
        <View style={{ flex: 1 }}>
          <Txt variant="label" numberOfLines={2}>
            {campaign.name}
          </Txt>
          {campaign.startTime ? (
            <Txt variant="caption" color={t.muted}>
              From {format(new Date(campaign.startTime), 'd MMM yyyy')}
              {campaign.endTime ? ` to ${format(new Date(campaign.endTime), 'd MMM yyyy')}` : ''}
            </Txt>
          ) : null}
        </View>
        <Badge text={status} tone={active ? 'success' : 'neutral'} />
        <Icon name={open ? 'chevron-up' : 'chevron-down'} size={18} color={t.muted} />
      </Card>
      {open ? <CampaignResults id={campaign.id} /> : null}
    </View>
  );
}

function CampaignResults({ id }: { id: string }) {
  const t = useTheme();
  const today = new Date();
  const start = format(subDays(today, 30), 'yyyy-MM-dd');
  const stop = format(today, 'yyyy-MM-dd');
  const query = useQuery({
    queryKey: ['campaign-insights', id, start, stop],
    queryFn: () => getCampaignInsights(id, start, stop),
    staleTime: 5 * 60_000,
  });
  return (
    <QueryView query={query}>
      {(data) => {
        // The API sends no currency, so spend is labelled rather than given a symbol.
        const stats = [
          { label: 'Spend (account currency)', value: data.spend?.toFixed(2) },
          { label: 'Reach', value: data.reach },
          { label: 'Impressions', value: data.impressions },
          { label: 'Clicks', value: data.clicks },
        ].filter((stat) => stat.value !== undefined);
        return (
          <View style={{ gap: space.sm }}>
            <Txt variant="caption" color={t.muted}>
              {stats.length > 0 ? 'Last 30 days' : 'No results in the last 30 days.'}
            </Txt>
            <View style={styles.grid}>
              {stats.map(({ label, value }) => (
                <Stat
                  key={label}
                  label={label}
                  value={typeof value === 'number' ? formatNumber(value) : String(value)}
                />
              ))}
            </View>
          </View>
        );
      }}
    </QueryView>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: space.md },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
});
