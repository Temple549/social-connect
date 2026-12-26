import Slider from '@react-native-community/slider';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useRef, useState, type ComponentRef } from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { QueryView, ScreenScroll } from '@/components/screen';
import { Button, Chips, EmptyState, IconButton, Notice, SectionHeader, Txt } from '@/components/ui';
import { saveInstagramCopy } from '@/lib/api';
import { canHaveInstagramCopy, type Media } from '@/lib/contracts';
import {
  planFit,
  shapesFor,
  suggestedChoice,
  type FitChoice,
  type FitShape,
  type Size,
} from '@/lib/contracts/instagram-fit';
import { makeCopy } from '@/lib/make-copy';
import { contentDetail, mediaFor } from '@/lib/queries';
import { space, useTheme } from '@/lib/theme';

const SHAPES: Record<FitShape, string> = {
  original: 'Keep its shape',
  upright: 'Upright (4:5)',
  square: 'Square (1:1)',
  wide: 'Wide (1.91:1)',
};

/** Makes a JPEG copy of a photo for Instagram. The original is not touched. */
export default function FitScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const t = useTheme();
  const media = useQuery(mediaFor(id));
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={styles.header}>
        <IconButton name="close" label="Close" onPress={() => router.back()} />
        <Txt variant="label">Fit for Instagram</Txt>
        <View style={{ width: 44 }} />
      </View>
      <ScreenScroll>
        <QueryView query={media}>
          {([photo]) =>
            photo && canHaveInstagramCopy(photo) ? (
              <MeasuredPhoto contentId={id} photo={photo} />
            ) : (
              <EmptyState icon="image-outline" title="There's no photo to fit" />
            )
          }
        </QueryView>
      </ScreenScroll>
    </SafeAreaView>
  );
}

/** Photos saved before sizes were recorded are measured here. */
function MeasuredPhoto({ contentId, photo }: { contentId: string; photo: Media }) {
  const known = photo.width && photo.height ? { width: photo.width, height: photo.height } : null;
  const query = useQuery({
    queryKey: ['photo-size', photo.url],
    queryFn: async (): Promise<Size> => known ?? (await Image.getSize(photo.url)),
    initialData: known ?? undefined,
    staleTime: Infinity,
    retry: false,
  });
  return (
    <QueryView query={query}>
      {(size) => <FitForm contentId={contentId} photo={photo} size={size} />}
    </QueryView>
  );
}

function FitForm({ contentId, photo, size }: { contentId: string; photo: Media; size: Size }) {
  const t = useTheme();
  const client = useQueryClient();
  const window = useWindowDimensions();
  const preview = useRef<ComponentRef<typeof View>>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);
  const [choice, setChoice] = useState<FitChoice>(() => suggestedChoice(size));
  const change = (changes: Partial<FitChoice>) => setChoice({ ...choice, ...changes });

  const plan = planFit(size, choice);
  const canBeCut = planFit(size, { ...choice, mode: 'crop' }).slides !== null;
  const lost = Math.round(plan.lost * 100);
  const summary =
    choice.mode === 'whole' && canBeCut
      ? 'The whole photo is shown, with white beside it.'
      : lost > 0
        ? `${lost}% of the photo is cut off.`
        : 'Nothing is cut off.';

  const save = useMutation({
    mutationFn: async () => {
      const uri = await makeCopy({ url: photo.url, mimeType: photo.mimeType, plan, preview });
      return saveInstagramCopy(contentId, photo.id, uri);
    },
    onSuccess: (saved) => {
      client.setQueryData(mediaFor(contentId).queryKey, (list) =>
        list?.map((item) => (item.id === saved.id ? saved : item))
      );
      router.back();
    },
    // The post may have been scheduled somewhere else.
    onError: () => client.invalidateQueries({ queryKey: contentDetail(contentId).queryKey }),
  });

  // The preview is the plan, drawn at a scale that fits the screen.
  const maxWidth = Math.min(window.width, 640) - space.lg * 2;
  const scale = Math.min(maxWidth / plan.width, (window.height * 0.45) / plan.height);
  const zoom = (plan.target.width / plan.source.width) * scale;

  return (
    <View style={{ gap: space.lg }}>
      <Txt color={t.muted}>
        Instagram gets this copy. Your original stays as it is, and Facebook uses it.
      </Txt>

      <View style={{ alignItems: 'center', gap: space.sm }}>
        <View style={{ borderWidth: 1, borderColor: t.border }}>
          <View
            ref={preview}
            collapsable={false}
            accessible
            accessibilityRole="image"
            accessibilityLabel={`Instagram copy, ${SHAPES[choice.shape]}`}
            style={{
              width: plan.width * scale,
              height: plan.height * scale,
              overflow: 'hidden',
              // White on purpose, also in dark mode: this is what Instagram will show.
              backgroundColor: '#FFFFFF',
            }}
          >
            <Image
              source={{ uri: photo.url }}
              onLoad={() => setLoaded(true)}
              onError={() => setLoadFailed(true)}
              resizeMode="stretch"
              fadeDuration={0}
              style={{
                position: 'absolute',
                left: plan.target.x * scale - plan.source.x * zoom,
                top: plan.target.y * scale - plan.source.y * zoom,
                width: size.width * zoom,
                height: size.height * zoom,
              }}
            />
          </View>
        </View>
        <Txt variant="caption" color={t.muted} accessibilityLiveRegion="polite">
          {summary}
        </Txt>
      </View>

      {plan.slides ? (
        <View style={{ gap: space.xs }}>
          <Txt variant="label">
            {plan.slides === 'vertical' ? 'Move up or down' : 'Move left or right'}
          </Txt>
          <Slider
            accessibilityLabel={
              plan.slides === 'vertical' ? 'Move up or down' : 'Move left or right'
            }
            style={{ height: 44 }}
            minimumValue={0}
            maximumValue={1}
            step={0.01}
            value={choice.position}
            onValueChange={(position) => change({ position })}
            minimumTrackTintColor={t.primary}
            maximumTrackTintColor={t.muted}
            thumbTintColor={t.primary}
          />
        </View>
      ) : null}

      <View style={{ gap: space.sm }}>
        <SectionHeader title="Shape" />
        <Chips
          options={shapesFor(size).map((shape) => ({ value: shape, label: SHAPES[shape] }))}
          value={choice.shape}
          onChange={(shape) => change({ shape })}
        />
      </View>
      {canBeCut ? (
        <View style={{ gap: space.sm }}>
          <SectionHeader title="Photo" />
          <Chips
            options={[
              { value: 'crop', label: 'Crop to fill' },
              { value: 'whole', label: 'Show the whole photo' },
            ]}
            value={choice.mode}
            onChange={(mode) => change({ mode })}
          />
        </View>
      ) : null}

      {loadFailed ? <Notice tone="danger" text="The photo could not be opened." /> : null}
      {save.error ? <Notice tone="danger" text={save.error.message} /> : null}
      <Button
        title="Save copy"
        loading={save.isPending}
        disabled={!loaded || loadFailed}
        onPress={() => save.mutate()}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.sm,
  },
});
