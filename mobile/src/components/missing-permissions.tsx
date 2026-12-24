import { View } from 'react-native';
import { describePermission } from '@/lib/permissions';
import { radius, space, useTheme } from '@/lib/theme';
import { Txt } from './ui';

export function MissingPermissions({ permissions }: { permissions: string[] }) {
  const t = useTheme();
  if (permissions.length === 0) return null;
  return (
    <View
      style={{ backgroundColor: t.warningBg, borderRadius: radius.md, padding: space.md, gap: 4 }}
    >
      <Txt variant="caption" color={t.warning} style={{ fontWeight: '700' }}>
        Some permissions were not granted:
      </Txt>
      {permissions.map((permission) => (
        <Txt key={permission} variant="caption" color={t.warning}>
          {`\u2022 ${describePermission(permission)}`}
        </Txt>
      ))}
    </View>
  );
}
