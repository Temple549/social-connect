import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState, type PropsWithChildren } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { FormScreen } from '@/components/form-screen';
import { QueryView } from '@/components/screen';
import { TimeZoneNote } from '@/components/time-zone-note';
import { Badge, Button, Card, Field, Icon, Notice, Txt } from '@/components/ui';
import { changePassword, resendVerification, signOutOthers, updateAccount } from '@/lib/api';
import {
  APPEARANCES,
  chooseAppearance,
  useAppearance,
  type AppearanceChoice,
} from '@/lib/appearance';
import { ApiError } from '@/lib/client';
import { confirm } from '@/lib/confirm';
import { newPasswordSchema, type Account, type User, type Workspace } from '@/lib/contracts';
import { account as accountQuery } from '@/lib/queries';
import { useSession } from '@/lib/session';
import { space, useTheme } from '@/lib/theme';
import { useSaveWorkspace } from '@/lib/use-save-workspace';

export default function Settings() {
  const { profile } = useSession();
  const query = useQuery(accountQuery);
  if (!profile) return null;
  return (
    <FormScreen>
      <NameForm user={profile.user} />
      <WorkspaceForm workspace={profile.workspace} />
      <AppearanceChoices />
      <QueryView query={query}>
        {(account) => (
          <>
            <EmailState account={account} />
            <PasswordForm />
            <OtherDevices count={account.otherLogins} />
          </>
        )}
      </QueryView>
    </FormScreen>
  );
}

function Part({ title, children }: PropsWithChildren<{ title: string }>) {
  return (
    <Card style={{ gap: space.md, padding: space.lg }}>
      <Txt variant="heading">{title}</Txt>
      {children}
    </Card>
  );
}

const fieldsOf = (error: Error | null): Record<string, string> =>
  error instanceof ApiError ? error.fields : {};

/** What came of pressing a button. Errors that belong to a field are shown there instead. */
function Result({ error, done }: { error: Error | null; done?: string | false }) {
  if (error) {
    return Object.keys(fieldsOf(error)).length > 0 ? null : (
      <Notice tone="danger" text={error.message} />
    );
  }
  return done ? <Notice tone="success" text={done} /> : null;
}

function NameForm({ user }: { user: User }) {
  const client = useQueryClient();
  const { saveProfile } = useSession();
  const [draft, setDraft] = useState<Partial<Pick<User, 'firstName' | 'lastName'>>>({});
  const firstName = draft.firstName ?? user.firstName;
  const lastName = draft.lastName ?? user.lastName;
  const isChanged = firstName.trim() !== user.firstName || lastName.trim() !== user.lastName;
  const save = useMutation({
    mutationFn: updateAccount,
    onSuccess: async (saved) => {
      await saveProfile({ user: saved });
      setDraft({});
      return client.invalidateQueries({ queryKey: accountQuery.queryKey });
    },
  });
  const type = (change: typeof draft) => {
    save.reset();
    setDraft((before) => ({ ...before, ...change }));
  };
  const errors = fieldsOf(save.error);

  return (
    <Part title="Your name">
      <Field
        label="First name"
        value={firstName}
        onChangeText={(value) => type({ firstName: value })}
        error={errors.firstName}
        autoComplete="given-name"
      />
      <Field
        label="Last name"
        value={lastName}
        onChangeText={(value) => type({ lastName: value })}
        error={errors.lastName}
        autoComplete="family-name"
      />
      <Result error={save.error} done={save.isSuccess && 'Saved'} />
      <Button
        title="Save name"
        disabled={!isChanged}
        loading={save.isPending}
        onPress={() => save.mutate({ firstName, lastName })}
      />
    </Part>
  );
}

function WorkspaceForm({ workspace }: { workspace: Workspace }) {
  const [draft, setDraft] = useState<string | null>(null);
  const name = draft ?? workspace.name;
  const save = useSaveWorkspace();
  return (
    <Part title="Workspace">
      <Field
        label="Workspace name"
        value={name}
        onChangeText={(value) => {
          save.reset();
          setDraft(value);
        }}
        error={fieldsOf(save.error).name}
        autoComplete="organization"
      />
      <Result error={save.error} done={save.isSuccess && 'Saved'} />
      <Button
        title="Save workspace"
        disabled={name.trim() === workspace.name}
        loading={save.isPending}
        onPress={() => save.mutate({ name }, { onSuccess: () => setDraft(null) })}
      />
      <TimeZoneNote />
    </Part>
  );
}

const APPEARANCE_LABELS: Record<AppearanceChoice, string> = {
  system: 'Same as this phone',
  light: 'Light',
  dark: 'Dark',
};

function AppearanceChoices() {
  const t = useTheme();
  const { choice } = useAppearance();
  return (
    <Part title="Appearance">
      <View accessibilityRole="radiogroup" accessibilityLabel="Appearance">
        {APPEARANCES.map((option) => {
          const isChosen = option === choice;
          return (
            <Pressable
              key={option}
              accessibilityRole="radio"
              accessibilityLabel={APPEARANCE_LABELS[option]}
              accessibilityState={{ checked: isChosen }}
              aria-checked={isChosen}
              onPress={() => chooseAppearance(option)}
              style={styles.option}
            >
              <Icon
                name={isChosen ? 'radio-button-on' : 'radio-button-off'}
                size={22}
                color={isChosen ? t.accent : t.muted}
              />
              <Txt>{APPEARANCE_LABELS[option]}</Txt>
            </Pressable>
          );
        })}
      </View>
      <Txt variant="caption" color={t.muted}>
        Applies to this phone at once.
      </Txt>
    </Part>
  );
}

function EmailState({ account: { user, emailVerified } }: { account: Account }) {
  const t = useTheme();
  const client = useQueryClient();
  const send = useMutation({
    mutationFn: resendVerification,
    // It may have been confirmed meanwhile.
    onSuccess: () => client.invalidateQueries({ queryKey: accountQuery.queryKey }),
  });
  return (
    <Part title="Email">
      <View style={{ gap: space.sm, alignItems: 'flex-start' }}>
        <Txt selectable style={{ alignSelf: 'stretch' }}>
          {user.email}
        </Txt>
        <Badge
          text={emailVerified ? 'Confirmed' : 'Not confirmed yet'}
          tone={emailVerified ? 'success' : 'warning'}
        />
      </View>
      <Result error={send.error} done={send.isSuccess && 'Sent. The link works for 24 hours.'} />
      {emailVerified ? null : (
        <Button
          title="Send the link again"
          variant="secondary"
          loading={send.isPending}
          onPress={() => send.mutate()}
        />
      )}
      <Txt variant="caption" color={t.muted}>
        You sign in with this address. It cannot be changed yet.
      </Txt>
    </Part>
  );
}

const EMPTY = { currentPassword: '', newPassword: '', repeated: '' };

function PasswordForm() {
  const t = useTheme();
  const client = useQueryClient();
  const [typed, setTyped] = useState(EMPTY);
  const [problems, setProblems] = useState<Partial<typeof EMPTY>>({});
  const save = useMutation({
    mutationFn: changePassword,
    onSuccess: () => {
      setTyped(EMPTY);
      return client.invalidateQueries({ queryKey: accountQuery.queryKey });
    },
  });
  const type = (key: keyof typeof EMPTY) => (value: string) => {
    save.reset();
    setProblems({});
    setTyped((before) => ({ ...before, [key]: value }));
  };

  const submit = () => {
    const { currentPassword, newPassword, repeated } = typed;
    const found: typeof problems = {};
    if (!currentPassword) found.currentPassword = 'Your current password is required.';
    const unsuitable = newPasswordSchema.safeParse(newPassword).error?.issues[0].message;
    if (unsuitable) found.newPassword = unsuitable;
    else if (newPassword !== repeated) found.repeated = 'The two new passwords are not the same.';
    setProblems(found);
    if (Object.keys(found).length === 0) save.mutate({ currentPassword, newPassword });
  };

  const errors: Record<string, string | undefined> = { ...fieldsOf(save.error), ...problems };
  // Without an answer nobody knows whether it was changed.
  const isUnknown = save.error instanceof ApiError && save.error.status === 0;

  return (
    <Part title="Password">
      <Txt variant="caption" color={t.muted}>
        You stay signed in on this phone. All other browsers and devices are signed out.
      </Txt>
      <Field
        label="Current password"
        value={typed.currentPassword}
        onChangeText={type('currentPassword')}
        error={errors.currentPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
      />
      <Field
        label="New password"
        value={typed.newPassword}
        onChangeText={type('newPassword')}
        error={errors.newPassword}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
      />
      <Field
        label="New password again"
        value={typed.repeated}
        onChangeText={type('repeated')}
        error={errors.repeated}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
      />
      {isUnknown ? (
        <Notice
          tone="danger"
          text="The connection was lost, so your password may or may not be changed. If you are asked to sign in, use the new one first; if it does not work, the old one still does."
        />
      ) : (
        <Result error={save.error} done={save.isSuccess && 'Your password is changed.'} />
      )}
      <Button title="Change password" loading={save.isPending} onPress={submit} />
    </Part>
  );
}

function OtherDevices({ count }: { count: number }) {
  const client = useQueryClient();
  const end = useMutation({
    mutationFn: signOutOthers,
    onSuccess: () => client.invalidateQueries({ queryKey: accountQuery.queryKey }),
  });
  const logins = count === 1 ? '1 other browser or device' : `${count} other browsers or devices`;
  return (
    <Part title="Other devices">
      <Txt>{count === 0 ? 'You are signed in only here.' : `You are signed in on ${logins}.`}</Txt>
      <Result
        error={end.error}
        done={
          end.isSuccess &&
          'Signed out. A page that is open there can work for up to 10 more minutes.'
        }
      />
      {count > 0 ? (
        <Button
          title={count === 1 ? 'Sign it out' : 'Sign them out'}
          variant="secondary"
          loading={end.isPending}
          onPress={() =>
            confirm(`Sign out on ${logins}?`, 'You stay signed in here.', 'Sign out', () =>
              end.mutate()
            )
          }
        />
      ) : null}
    </Part>
  );
}

const styles = StyleSheet.create({
  option: { flexDirection: 'row', alignItems: 'center', gap: space.md, minHeight: 48 },
});
