import { StyleSheet, View } from 'react-native';
import { formatNumber } from '@/lib/format';
import { totalsByLabel } from '@/lib/metrics';
import { space, useTheme } from '@/lib/theme';
import type { Metric } from '@/lib/types';
import { Card, Txt } from './ui';

export function Stat({ label, value }: { label: string; value: string }) {
  const t = useTheme();
  return (
    <Card style={styles.stat}>
      <Txt variant="caption" color={t.muted}>
        {label}
      </Txt>
      <Txt variant="title" style={{ fontSize: 24, lineHeight: 30 }}>
        {value}
      </Txt>
    </Card>
  );
}

export function MetricGrid({ metrics, empty }: { metrics: Metric[]; empty: string }) {
  const t = useTheme();
  const totals = totalsByLabel(metrics);
  if (totals.length === 0) return <Txt color={t.muted}>{empty}</Txt>;
  return (
    <View style={styles.grid}>
      {totals.map((total) => (
        <Stat key={total.label} label={total.label} value={formatNumber(total.value)} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: { flexGrow: 1, flexBasis: '45%' },
});
