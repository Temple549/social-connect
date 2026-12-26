import { useEvent } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native';
import { radius, space, useTheme } from '@/lib/theme';
import { Icon, Txt } from './ui';

interface VideoPlayerProps {
  uri: string;
  label: string;
  style?: StyleProp<ViewStyle>;
}

/**
 * A video to watch before publishing. One that is not on this phone can be 100 MB, so it is loaded
 * only when someone wants to see it.
 */
export function VideoPlayer(props: VideoPlayerProps) {
  const t = useTheme();
  const isRemote = /^https?:/.test(props.uri);
  const [isWanted, setIsWanted] = useState(false);
  if (!isRemote || isWanted) return <Player {...props} autoPlay={isWanted} />;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Play: ${props.label}`}
      onPress={() => setIsWanted(true)}
      style={[styles.frame, styles.message, { backgroundColor: t.sunken }, props.style]}
    >
      <Icon name="play-circle-outline" size={56} color={t.accent} />
      <Txt color={t.muted}>Tap to load and play the video</Txt>
    </Pressable>
  );
}

/** Not every phone plays every kind that can be published. */
function Player({ uri, label, style, autoPlay }: VideoPlayerProps & { autoPlay: boolean }) {
  const t = useTheme();
  const player = useVideoPlayer(uri);
  // Once it is on the screen: before that, browsers have nothing to play.
  useEffect(() => {
    if (autoPlay) player.play();
  }, [autoPlay, player]);

  const { status } = useEvent(player, 'statusChange', { status: player.status });

  if (status === 'error') {
    return (
      <View style={[styles.frame, styles.message, { backgroundColor: t.sunken }, style]}>
        <Icon name="videocam-outline" size={32} color={t.muted} />
        <Txt color={t.muted} style={{ textAlign: 'center' }}>
          This video cannot be shown here. It can be published all the same.
        </Txt>
      </View>
    );
  }
  return (
    <VideoView
      player={player}
      accessibilityLabel={label}
      nativeControls
      contentFit="contain"
      style={[styles.frame, styles.picture, style]}
    />
  );
}

const styles = StyleSheet.create({
  frame: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg, overflow: 'hidden' },
  picture: { backgroundColor: '#000000' },
  message: { alignItems: 'center', justifyContent: 'center', gap: space.sm, padding: space.lg },
});
