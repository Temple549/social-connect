import { View } from 'react-native';
import type { PostIssue } from '@/lib/contracts';
import { useTheme } from '@/lib/theme';
import { Txt } from './ui';

/** What stops a post, and what is only worth knowing. The words carry the meaning, not the colour. */
export function PostIssues({ issues }: { issues: PostIssue[] }) {
  const t = useTheme();
  if (issues.length === 0) return null;
  return (
    <View style={{ gap: 4 }}>
      {issues.map(({ platform, code, severity, message }) => (
        <Txt
          key={`${platform}-${code}`}
          variant="caption"
          color={severity === 'stop' ? t.danger : t.warning}
          style={{ fontSize: 14 }}
        >
          <Txt
            variant="caption"
            color={severity === 'stop' ? t.danger : t.warning}
            style={{ fontSize: 14, fontWeight: '700' }}
          >
            {severity === 'stop' ? 'Fix this: ' : 'Note: '}
          </Txt>
          {message}
        </Txt>
      ))}
    </View>
  );
}
