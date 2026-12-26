import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { MetricGrid, Stat } from '@/components/metric-grid';
import { PlatformChips } from '@/components/platform-chips';
import { PostCard } from '@/components/post-card';
import { QueryView, ScreenScroll, TabScreen, usePullToRefresh } from '@/components/screen';
import { Badge, Button, Card, Chips, EmptyState, Icon, Notice, SectionHeader, Txt } from '@/components/ui';
import { getCampaignInsights, syncCampaigns } from '@/lib/api';
import type { AdAccount, Campaign, Platform } from '@/lib/contracts';
import { dayIn } from '@/lib/contracts/zoned-time';
import { formatMoney, formatNumber } from '@/lib/format';
import { adAccounts, campaignsFor, contentWith, metricsSummary } from '@/lib/queries';
import { space, useTheme } from '@/lib/theme';
import { useTimeZone } from '@/lib/use-time-zone';
import { useMetaConnect } from '@/lib/use-meta-connect';

const RECENT_POSTS = 10;
const MONTH_MS = 30 * 24 * 60 * 60_000;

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
  const [platform, setPlatform] = useState<Platform>('facebook');
  const summary = useQuery(metricsSummary);
  const published = useQuery(contentWith('published', RECENT_POSTS));
  const refreshControl = usePullToRefresh(() =>
    Promise.all([
      client.invalidateQueries({ queryKey: metricsSummary.queryKey }),
      published.refetch(),
    ])
  );

  return (
    <ScreenScroll refreshControl={refreshControl}>
      <QueryView query={summary}>
        {(totals) =>
          totals.length === 0 && published.data?.data.length === 0 ? (
            <EmptyState
              icon="stats-chart-outline"
              title="No numbers yet"
              text="Publish a post and its performance will show up here."
            />
          ) : (
            <>
              <PlatformChips
                platforms={['facebook', 'instagram']}
                value={platform}
                onChange={setPlatform}
              />
              <MetricGrid platform={platform} readings={totals} />
            </>
          )
        }
      </QueryView>
      {published.data?.data.length ? <SectionHeader title="Recent posts" /> : null}
      {published.data?.data.map((item) => (
        <PostCard key={item.id} content={item} />
      ))}
    </ScreenScroll>
  );
}

function AdInsights() {
  const query = useQuery(adAccounts);
  const connect = useMetaConnect();
  const refreshControl = usePullToRefresh(query.refetch);
  return (
    <ScreenScroll refreshControl={refreshControl}>
      <QueryView query={query}>
        {(all) => {
          const connected = all.filter((account) => account.status === 'connected');
          const expired = all.filter((account) => account.status !== 'connected');
          return connected.length === 0 ? (
            <EmptyState
              icon="megaphone-outline"
              title={expired.length > 0 ? 'Ad account access has expired' : 'No ad account connected'}
              text={
                expired.length > 0
                  ? `Connect again to keep following ${expired.map((item) => item.accountName).join(', ')}.`
                  : 'Connect a Meta ad account to follow your campaigns.'
              }
            >
              {connect.error ? <Notice tone="danger" text={connect.error.message} /> : null}
              <Button
                title="Connect ad account"
                loading={connect.isPending}
                onPress={() => connect.mutate({ purpose: 'ads' })}
              />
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
  const { format } = useTimeZone();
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
              From {format(campaign.startTime, 'date')}
              {campaign.endTime ? ` to ${format(campaign.endTime, 'date')}` : ''}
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
  const { zone } = useTimeZone();
  const [now] = useState(() => Date.now());
  const start = dayIn(zone, new Date(now - MONTH_MS));
  const stop = dayIn(zone, new Date(now));
  const query = useQuery({
    queryKey: ['campaign-insights', id, start, stop],
    queryFn: () => getCampaignInsights(id, start, stop),
    staleTime: 5 * 60_000,
  });
  return (
    <QueryView query={query}>
      {(data) => {
        // Null means Meta did not report the number, which is not the same as zero.
        const show = (value: number | null) => (value === null ? null : formatNumber(value));
        const stats = [
          {
            label: 'Spend',
            value: data.spend === null ? null : formatMoney(data.spend, data.currency),
          },
          { label: 'Reach', value: show(data.reach) },
          { label: 'Impressions', value: show(data.impressions) },
          { label: 'Clicks', value: show(data.clicks) },
        ];
        return (
          <View style={{ gap: space.sm }}>
            <Txt variant="caption" color={t.muted}>
              Last 30 days
            </Txt>
            <View style={styles.grid}>
              {stats.map(({ label, value }) => (
                <Stat key={label} label={label} value={value} />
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
