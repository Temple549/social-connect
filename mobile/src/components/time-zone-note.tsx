import { router } from 'expo-router';
import { Pressable, View } from 'react-native';
import { space, useTheme } from '@/lib/theme';
import { useSaveWorkspace } from '@/lib/use-save-workspace';
import { useTimeZone } from '@/lib/use-time-zone';
import { APP_NAME } from '@/lib/contracts';
import { Button, Card, Notice, Txt } from './ui';

/** Names the zone in use, and asks once for a workspace that has none. */
export function TimeZoneNote() {
  const t = useTheme();
  const { zone, name, isChosen, isKnown } = useTimeZone();
  const save = useSaveWorkspace();
  const choose = () => router.push('/time-zone');
  if (!isKnown) return null;

  if (isChosen) {
    return (
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', columnGap: space.sm }}>
        <Txt variant="caption" color={t.muted}>{`All times in ${name}`}</Txt>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Change time zone"
          onPress={choose}
          hitSlop={8}
          style={{ minHeight: 32, justifyContent: 'center' }}
        >
          <Txt variant="caption" color={t.accent} style={{ fontWeight: '700' }}>
            Change
          </Txt>
        </Pressable>
      </View>
    );
  }

  return (
    <Card style={{ gap: space.md }}>
      <Txt>
        {`Your workspace has no time zone yet. This phone is set to ${name}. Whichever you choose is used for every time in ${APP_NAME}, on every device.`}
      </Txt>
      {save.error ? <Notice tone="danger" text={save.error.message} /> : null}
      <Button title={`Use ${name}`} loading={save.isPending} onPress={() => save.mutate({ timeZone: zone })} />
      <Button title="Choose another" variant="plain" disabled={save.isPending} onPress={choose} />
    </Card>
  );
}
