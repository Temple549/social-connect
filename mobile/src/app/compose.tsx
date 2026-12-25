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
import { FitButton } from '@/components/instagram-copy';
import { PostReadiness } from '@/components/post-readiness';
import { QueryView } from '@/components/screen';
import { Button, Icon, IconButton, Notice, Txt } from '@/components/ui';
import * as api from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { MAX_CAPTION_LENGTH, type CheckedPost, type Media } from '@/lib/contracts';
import { pickPhoto, type Photo } from '@/lib/photo';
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
  const [removedPhoto, setRemovedPhoto] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  // What the server already has, so retrying after a failure resumes instead of duplicating.
  const server = useRef({ id: initial.id, photoUri: '', photoId: '' });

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

  const save = useMutation({
    mutationFn: async () => {
      const state = server.current;
      if (state.id) await api.updateContent(state.id, caption.trim());
      else state.id = (await api.createContent(caption.trim())).id;
      const contentId = state.id;

      if (photo && photo.uri !== state.photoUri) {
        try {
          state.photoId = (await api.uploadPhoto(contentId, photo.uri, setProgress)).id;
          state.photoUri = photo.uri;
        } catch (error) {
          const reason = error instanceof Error ? error.message : 'Please try again.';
          throw new Error(`Your text is saved, but the photo is not. ${reason}`);
        }
      }
      // A post has one photo, so others go once the new one is safely stored. The server is asked
      // which there are: one may have arrived earlier although its answer was lost on the way.
      if (photo || removedPhoto) {
        const keep = photo ? state.photoId : null;
        for (const item of await api.listMedia(contentId)) {
          if (item.id !== keep) await api.deleteMedia(contentId, item.id);
        }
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
      if (picked) setPhoto(picked);
    },
  });

  const isBusy = pick.isPending || save.isPending;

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

  const openPost = (contentId: string) => {
    router.dismissTo('/');
    router.push(`/post/${contentId}`);
  };

  const error = save.error ?? pick.error;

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
                  setRemovedPhoto(startMedia.length > 0 || server.current.id !== undefined);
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
        {isEmpty ? null : (
          <PostReadiness contentId={initial.id} post={{ caption, media }}>
            {/* The copy belongs to a saved photo, so the post is saved first. */}
            <FitButton
              post={{ caption, media }}
              disabled={isBusy}
              onPress={() =>
                saveThen((contentId) => {
                  openPost(contentId);
                  router.push(`/fit/${contentId}`);
                })
              }
            />
          </PostReadiness>
        )}
      </ScrollView>

      <View style={{ padding: space.lg, gap: space.sm }}>
        {progress !== null ? (
          <Txt variant="caption" color={t.muted} style={{ textAlign: 'center' }}>
            Uploading photo, {Math.round(progress * 100)}%
          </Txt>
        ) : null}
        <Button
          title="Next"
          disabled={isEmpty || pick.isPending}
          loading={save.isPending}
          onPress={() =>
            saveThen((contentId) => {
              openPost(contentId);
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
