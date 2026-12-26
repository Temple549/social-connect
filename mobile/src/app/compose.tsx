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
import { VideoPlayer } from '@/components/video-player';
import { Button, Icon, IconButton, Notice, Txt } from '@/components/ui';
import * as api from '@/lib/api';
import { confirm } from '@/lib/confirm';
import { MAX_CAPTION_LENGTH, type CheckedPost, type Media } from '@/lib/contracts';
import { pickMedia, type Photo } from '@/lib/pick';
import { contentDetail, invalidateContent, mediaFor } from '@/lib/queries';
import { radius, space, useTheme } from '@/lib/theme';
import type { Video } from '@/lib/video/prepare';
import { uploadVideo } from '@/lib/video/upload';

/** A photo's size in bytes is only known after upload, but these are far below any limit. */
const checkedMedia = (picked: Photo | Video): CheckedPost['media'][number] =>
  picked.type === 'video' ? picked : { ...picked, mimeType: 'image/jpeg', size: 0 };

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
  const [picked, setPicked] = useState<Photo | Video | null>(null);
  const [isRemoved, setIsRemoved] = useState(false);
  const [progress, setProgress] = useState<number | null>(null);
  const [saved, setSaved] = useState(false);
  // What the server already has, so retrying after a failure resumes instead of duplicating.
  const server = useRef({ id: initial.id, uri: '', mediaId: '' });
  const stop = useRef<AbortController | null>(null);

  const kept = isRemoved ? undefined : startMedia[0];
  const preview = picked?.uri ?? kept?.url ?? null;
  const isVideo = (picked ?? kept)?.type === 'video';
  const noun = isVideo ? 'video' : 'photo';
  const dirty = !saved && (caption !== startCaption || picked !== null || isRemoved);
  const isEmpty = !caption.trim() && !preview;

  const media = picked ? [checkedMedia(picked)] : isRemoved ? [] : startMedia;

  const save = useMutation({
    mutationFn: async () => {
      const state = server.current;
      if (state.id) await api.updateContent(state.id, caption.trim());
      else state.id = (await api.createContent(caption.trim())).id;
      const contentId = state.id;

      if (picked && picked.uri !== state.uri) {
        try {
          if (picked.type === 'video') {
            stop.current = new AbortController();
            const options = { onProgress: setProgress, signal: stop.current.signal };
            state.mediaId = (await uploadVideo(contentId, picked, options)).id;
          } else {
            state.mediaId = (await api.uploadPhoto(contentId, picked.uri, setProgress)).id;
          }
          state.uri = picked.uri;
        } catch (error) {
          const reason = error instanceof Error ? error.message : 'Please try again.';
          throw new Error(`Your text is saved, but the ${noun} is not. ${reason}`);
        }
      }
      // A post has one photo or video, so others go once the new one is safely stored. The server is asked
      // which there are: one may have arrived earlier although its answer was lost on the way.
      if (picked || isRemoved) {
        const keep = picked ? state.mediaId : null;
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
    mutationFn: pickMedia,
    onSuccess: (chosen) => {
      if (chosen) setPicked(chosen);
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
            {isVideo ? (
              <VideoPlayer key={preview} uri={preview} label="Video for this post" />
            ) : (
              <Image
                source={preview}
                style={[styles.photo, { backgroundColor: t.sunken }]}
                contentFit="contain"
                accessibilityLabel="Photo for this post"
              />
            )}
            <View style={[styles.remove, { backgroundColor: t.surface }]}>
              <IconButton
                name="trash-outline"
                label={`Remove ${noun}`}
                onPress={() => {
                  if (save.isPending) return;
                  setPicked(null);
                  setIsRemoved(startMedia.length > 0 || server.current.id !== undefined);
                }}
              />
            </View>
          </View>
        ) : (
          <View style={[styles.photo, styles.placeholder, { backgroundColor: t.sunken }]}>
            <Icon name="image-outline" size={32} color={t.muted} />
            <Txt color={t.muted}>
              {pick.isPending ? 'Preparing the file...' : 'Add a photo or video'}
            </Txt>
          </View>
        )}

        <View style={{ flexDirection: 'row', gap: space.md }}>
          <Button
            title="Take photo"
            icon="camera-outline"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={isBusy}
            onPress={() => pick.mutate('photo')}
          />
          <Button
            title="Film video"
            icon="videocam-outline"
            variant="secondary"
            style={{ flex: 1 }}
            disabled={isBusy}
            onPress={() => pick.mutate('film')}
          />
        </View>
        <Button
          title="Choose from gallery"
          icon="images-outline"
          variant="secondary"
          disabled={isBusy}
          onPress={() => pick.mutate('library')}
        />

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
            {isVideo && progress === 1
              ? 'Checking the video...'
              : `Uploading ${noun}, ${Math.floor(progress * 100)}%`}
          </Txt>
        ) : null}
        {progress !== null && progress < 1 && isVideo ? (
          <>
            <Txt variant="caption" color={t.muted} style={{ textAlign: 'center' }}>
              Keep the app open. After a break it goes on where it stopped.
            </Txt>
            <Button
              title="Stop uploading"
              variant="secondary"
              onPress={() => stop.current?.abort()}
            />
          </>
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
