import { StyleSheet, View } from 'react-native';
import { POST_METRICS, type Platform } from '@/lib/contracts';
import { formatNumber } from '@/lib/format';
import { space, useTheme } from '@/lib/theme';
import { Card, Txt } from './ui';

/** Why a number can be missing, in Meta's terms. Same wording as the web app. */
const MISSING_DATA_REASON: Record<Platform, string> = {
  facebook:
    'Facebook reports post insights only for Pages with at least 100 likes, and updates them about once a day.',
  instagram: 'Instagram can take up to 48 hours to report insights.',
};

export function Stat({ label, value }: { label: string; value: string | null }) {
  const t = useTheme();
  return (
    <Card style={styles.stat}>
      <Txt variant="caption" color={t.muted}>
        {label}
      </Txt>
      {value === null ? (
        <Txt color={t.muted}>Not available</Txt>
      ) : (
        <Txt
          variant="title"
          numberOfLines={1}
          adjustsFontSizeToFit
          style={{ fontSize: 22, lineHeight: 30 }}
        >
          {value}
        </Txt>
      )}
    </Card>
  );
}

/** Every metric for a platform. A number Meta did not report is shown as missing, not zero. */
export function MetricGrid({
  platform,
  readings,
}: {
  platform: Platform;
  readings: { platform: Platform; name: string; value: number }[];
}) {
  const t = useTheme();
  const metrics = POST_METRICS[platform].map(({ name, label }) => ({
    label,
    value: readings.find((item) => item.platform === platform && item.name === name)?.value,
  }));
  return (
    <View style={{ gap: space.sm }}>
      <View style={styles.grid}>
        {metrics.map(({ label, value }) => (
          <Stat key={label} label={label} value={value === undefined ? null : formatNumber(value)} />
        ))}
      </View>
      {metrics.some(({ value }) => value === undefined) ? (
        <Txt variant="caption" color={t.muted}>
          {MISSING_DATA_REASON[platform]}
        </Txt>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: space.sm },
  stat: { flexGrow: 1, flexBasis: '45%' },
});
