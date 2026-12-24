import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Image } from 'expo-image';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { PostReadiness } from '@/components/post-readiness';
import { QueryView } from '@/components/screen';
import { Button, Icon, IconButton, Notice, Txt } from '@/components/ui';
import * as api from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { checkPost, MAX_CAPTION_LENGTH, type CheckedPost, type Media } from '@/lib/contracts';
import { cropPhoto, pickPhoto, type Photo } from '@/lib/photo';
import { contentDetail, invalidateContent, mediaFor } from '@/lib/queries';
import { radius, space, useTheme } from '@/lib/theme';

/** Creates a post, or edits a draft when opened with `?id=`. */
export default function Compose() {
  const { id } = useLocalSearchParams<{ id?: string }>();
  const t = useTheme();
  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: t.bg }}>
      {id ? <EditDraft id={id} /> : <Editor caption="" media={[]} />}
    </SafeAreaView>
  );
}

function EditDraft({ id }: { id: string }) {
  const content = useQuery(contentDetail(id));
  const media = useQuery(mediaFor(id));
  return (
    <QueryView query={content}>
      {(draft) => (
        <QueryView query={media}>
          {(items) => <Editor id={id} caption={draft.caption ?? ''} media={items} />}
        </QueryView>
      )}
    </QueryView>
  );
}

function Editor(initial: { id?: string; caption: string; media: Media[] }) {
  const t = useTheme();
  const client = useQueryClient();
  // Fixed at first render: background refetches must not disturb what is being typed.
  const [startCaption] = useState(initial.caption);
  const [startMedia] = useState(initial.media);
  const [caption, setCaption] = useState(startCaption);
  const [photo, setPhoto] = useState<Photo | null>(null);
  const [uncropped, setUncropped] = useState<Photo | null>(null);
  const [removedPhoto, setRemovedPhoto] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  // What the server already has, so retrying after a failure resumes instead of duplicating.
  const server = useRef({ id: initial.id, media: initial.media, photoUri: '', photoId: '' });

  const savedPhoto = removedPhoto ? undefined : startMedia[0];
  const preview = photo?.uri ?? savedPhoto?.url ?? null;
  const dirty = !saved && (caption !== startCaption || photo !== null || removedPhoto);
  const isEmpty = !caption.trim() && !preview;

  // The size in bytes is only known after upload, but these photos are far below any limit.
  const media: CheckedPost['media'] = photo
    ? [{ type: 'image', mimeType: 'image/jpeg', size: 0, width: photo.width, height: photo.height }]
    : removedPhoto
      ? []
      : startMedia;
  const isWrongShape = checkPost('instagram', { caption, media }).some(
    ({ code }) => code === 'SHAPE_NOT_SUPPORTED',
  );

  const save = useMutation({
    mutationFn: async () => {
      const state = server.current;
      if (state.id) await api.updateContent(state.id, caption.trim());
      else state.id = (await api.createContent(caption.trim())).id;
      const contentId = state.id;

      if (photo && photo.uri !== state.photoUri) {
        const uploaded = await api.uploadPhoto(contentId, photo.uri, setProgress);
        state.media = [...state.media, uploaded];
        state.photoUri = photo.uri;
        state.photoId = uploaded.id;
      }
      // Platforms accept one photo, so replaced ones go once the new one is safely stored.
      const obsolete = photo
        ? state.media.filter((item) => item.id !== state.photoId)
        : removedPhoto
          ? state.media
          : [];
      for (const item of obsolete) {
        await api.deleteMedia(contentId, item.id);
        state.media = state.media.filter((other) => other.id !== item.id);
      }
      return contentId;
    },
    onSettled: () => {
      setProgress(null);
      if (server.current.id) return invalidateContent(client, server.current.id);
    },
  });

  const pick = useMutation({
    mutationFn: pickPhoto,
    onSuccess: (picked) => {
      if (!picked) return;
      setPhoto(picked);
      setUncropped(null);
    },
  });

  const crop = useMutation({
    mutationFn: (original: Photo) => cropPhoto(original),
    onSuccess: (cropped, original) => {
      setPhoto(cropped);
      setUncropped(original);
    },
  });
  const isBusy = pick.isPending || crop.isPending || save.isPending;

  const allowLeaving = usePreventRemove(dirty || save.isPending, ({ repeat }) => {
    if (save.isPending) return;
    confirm('Discard changes?', "What you've added here won't be saved.", 'Discard', () => {
      setSaved(true);
      repeat();
    });
  });

  const saveThen = (next: (contentId: string) => void) =>
    save.mutate(undefined, {
      onSuccess: (contentId) => {
        setSaved(true);
        allowLeaving();
        next(contentId);
      },
    });

  const error = save.error ?? pick.error ?? crop.error;

  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={styles.header}>
        <IconButton name="close" label="Close" onPress={() => router.back()} />
        <Txt variant="label">{initial.id ? 'Edit post' : 'New post'}</Txt>
        <Button
          title={initial.id ? 'Save' : 'Save draft'}
          variant="plain"
          disabled={isEmpty || isBusy}
          onPress={() => saveThen(() => router.back())}
          style={{ paddingHorizontal: space.sm }}
        />
      </View>

      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.body}>
        {error ? <Notice tone="danger" text={error.message} /> : null}

        {preview ? (
          <View>
            <Image
              source={preview}
              style={[styles.photo, { backgroundColor: t.sunken }]}
              contentFit="contain"
              accessibilityLabel="Photo for this post"
            />
            <View style={[styles.remove, { backgroundColor: t.surface }]}>
              <IconButton
                name="trash-outline"
                label="Remove photo"
                onPress={() => {
                  setPhoto(null);
                  setUncropped(null);
                  setRemovedPhoto(startMedia.length > 0 || server.current.media.length > 0);
                }}
              />
            </View>
          </View>
        ) : (
          <View style={[styles.photo, styles.placeholder, { backgroundColor: t.sunken }]}>
            <Icon name="image-outline" size={32} color={t.muted} />
            <Txt color={t.muted}>Add a photo</Txt>
          </View>
        )}

        {isWrongShape ? (
          <Button
            title="Crop to fit Instagram"
            icon="crop-outline"
            loading={crop.isPending}
            disabled={isBusy}
            onPress={() => {
              const { width, height } = media[0];
              if (preview && width && height) crop.mutate({ uri: preview, width, height });
            }}
          />
        ) : null}
        {uncropped ? (
          <Button
            title="Undo crop"
            variant="plain"
            disabled={isBusy}
            onPress={() => {
              // A photo that was already saved is still on the server, so nothing needs uploading.
              setPhoto(uncropped.uri === savedPhoto?.url ? null : uncropped);
              setUncropped(null);
            }}
          />
        ) : null}

        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Button
            title="Camera"
            icon="camera-outline"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={isBusy}
            onPress={() => pick.mutate('camera')}
          />
          <Button
            title="Gallery"
            icon="images-outline"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={isBusy}
            onPress={() => pick.mutate('library')}
          />
        </View>

        <TextInput
          accessibilityLabel="Caption"
          placeholder="Write a caption..."
          placeholderTextColor={t.muted}
          value={caption}
          onChangeText={setCaption}
          editable={!save.isPending}
          maxLength={MAX_CAPTION_LENGTH}
          multiline
          textAlignVertical="top"
          style={[
            styles.caption,
            { color: t.text, backgroundColor: t.surface, borderColor: t.border },
          ]}
        />
        {isEmpty ? null : <PostReadiness contentId={initial.id} post={{ caption, media }} />}
      </ScrollView>

      <View style={{ padding: space.lg, gap: space.sm }}>
        {progress !== null ? (
          <Txt variant="caption" color={t.muted} style={{ textAlign: 'center' }}>
            Uploading photo, {Math.round(progress * 100)}%
          </Txt>
        ) : null}
        <Button
          title="Next"
          disabled={isEmpty || pick.isPending || crop.isPending}
          loading={save.isPending}
          onPress={() =>
            saveThen((contentId) => {
              router.dismissTo('/');
              router.push(`/post/${contentId}`);
              router.push(`/publish/${contentId}`);
            })
          }
        />
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: space.sm,
  },
  body: { padding: space.lg, gap: space.md, width: '100%', maxWidth: 640, alignSelf: 'center' },
  photo: { width: '100%', aspectRatio: 4 / 3, borderRadius: radius.lg },
  placeholder: { alignItems: 'center', justifyContent: 'center', gap: space.sm },
  remove: { position: 'absolute', top: space.sm, right: space.sm, borderRadius: radius.pill },
  caption: {
    minHeight: 140,
    borderWidth: 1,
    borderRadius: radius.md,
    padding: space.lg,
    fontSize: 16,
    lineHeight: 23,
  },
});
