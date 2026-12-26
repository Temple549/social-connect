import { useMutation } from '@tanstack/react-query';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState, type ComponentRef } from 'react';
import {
  BackHandler,
  Keyboard,
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  interpolate,
  useAnimatedReaction,
  useAnimatedStyle,
  useDerivedValue,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { scheduleOnRN } from 'react-native-worklets';
import { Logo } from '@/components/auth/logo';
import { art, font, OPEN_MS, SWITCH_MS, useAuthLook } from '@/components/auth/look';
import { Fold, GradientButton, LineField, TextLink, Title } from '@/components/auth/parts';
import { SHEET, Waves } from '@/components/auth/waves';
import { Icon, Notice } from '@/components/ui';
import { forgotPassword } from '@/lib/api';
import {
  forgotPasswordSchema,
  loginSchema,
  registerSchema,
  type RegisterInput,
} from '@/lib/contracts';
import { deviceZone } from '@/lib/contracts/zoned-time';
import { useSession } from '@/lib/session';
import { space } from '@/lib/theme';

type Form = 'login' | 'signUp' | 'reset';

const TEXTS: Record<Form, { title: string; note: string; button: string }> = {
  login: { title: 'Welcome Back', note: 'Pick up right where you left off.', button: 'Log in' },
  signUp: {
    title: 'Create Something New',
    note: 'Plan, publish and answer in one place.',
    button: 'Create account',
  },
  reset: {
    title: 'Reset Password',
    note: "Enter your email and we'll send you a link.",
    button: 'Send link',
  },
};

const SCHEMAS = { login: loginSchema, signUp: registerSchema, reset: forgotPasswordSchema };
const EMPTY: RegisterInput = {
  firstName: '',
  lastName: '',
  workspaceName: '',
  email: '',
  password: '',
};

/** The server checks with the same schemas, so both always agree. */
function problemsOf(form: Form, values: RegisterInput): Partial<RegisterInput> {
  const problems: Partial<RegisterInput> = {};
  for (const { path, message } of SCHEMAS[form].safeParse(values).error?.issues ?? []) {
    problems[path[0] as keyof RegisterInput] ??= message;
  }
  return problems;
}

const INTRO_MS = 1100;
const loadedAt = Date.now();
/** The opening belongs to starting the app, not to signing out of it. */
const isAppStart = () => Date.now() - loadedAt < 15_000;

/** Opens with the logo, then shows signing in, creating an account or asking for a new password. */
export default function Welcome() {
  const look = useAuthLook();
  const insets = useSafeAreaInsets();
  const window = useWindowDimensions();
  const isLarge = window.fontScale > 1.2;
  const isCalm = useReducedMotion();
  const { hasEnded, signIn, signUp } = useSession();

  const [withOpening] = useState(() => !isCalm && isAppStart());
  const [isOpen, setIsOpen] = useState(!withOpening);
  const [form, setForm] = useState<Form>('login');
  /** Its fields stay until they have folded away. */
  const [leaving, setLeaving] = useState<Form | null>(null);
  const [values, setValues] = useState(EMPTY);
  const [isSubmitted, setIsSubmitted] = useState(false);
  // The keyboard can make the window smaller; the picture stays as it was.
  const [screen, setScreen] = useState(window.height);
  const [total, setTotal] = useState(window.height);
  const scroll = useRef<ComponentRef<typeof ScrollView>>(null);

  const intro = useSharedValue(withOpening ? 0 : 1);
  const open = useSharedValue(withOpening ? 0 : 1);
  const drift = useSharedValue(0);
  const toSignUp = useSharedValue(0);
  const toReset = useSharedValue(0);
  const notLogin = useDerivedValue(() => Math.max(toSignUp.get(), toReset.get()));
  const isLogin = useDerivedValue(() => 1 - notLogin.get());
  const hasPassword = useDerivedValue(() => 1 - toReset.get());

  useEffect(() => {
    if (!isCalm) {
      drift.set(withRepeat(withTiming(1, { duration: 14_000, easing: Easing.linear }), -1));
    }
    if (!withOpening) return;
    intro.set(withTiming(1, { duration: INTRO_MS, easing: Easing.linear }));
    open.set(
      withDelay(INTRO_MS + 150, withTiming(1, { duration: OPEN_MS, easing: Easing.linear }))
    );
  }, [drift, intro, isCalm, open, withOpening]);

  // The logo has made room for the title by then, also on a slow phone
  useAnimatedReaction(
    () => open.get() > 0.45,
    (isClear, wasClear) => {
      if (isClear && !wasClear) scheduleOnRN(setIsOpen, true);
    }
  );

  const login = useMutation({ mutationFn: signIn });
  const register = useMutation({ mutationFn: signUp });
  const reset = useMutation({ mutationFn: forgotPassword });
  const current = { login, signUp: register, reset }[form];
  const isBusy = login.isPending || register.isPending || reset.isPending;

  const change = useCallback(
    (next: Form) => {
      if (isBusy) return;
      const timing = { duration: isCalm ? 0 : SWITCH_MS, easing: Easing.linear };
      Keyboard.dismiss();
      setLeaving(form);
      setForm(next);
      setIsSubmitted(false);
      toSignUp.set(withTiming(next === 'signUp' ? 1 : 0, timing));
      toReset.set(withTiming(next === 'reset' ? 1 : 0, timing));
      for (const mutation of [login, register, reset]) mutation.reset();
    },
    [form, isBusy, isCalm, login, register, reset, toReset, toSignUp]
  );

  useEffect(() => {
    if (!leaving) return;
    const timer = setTimeout(() => setLeaving(null), SWITCH_MS);
    return () => clearTimeout(timer);
  }, [leaving]);

  // Android's back button returns to signing in before it leaves the app.
  useEffect(() => {
    if (form === 'login') return;
    const listener = BackHandler.addEventListener('hardwareBackPress', () => {
      change('login');
      return true;
    });
    return () => listener.remove();
  }, [change, form]);

  // The form moves up, so that the keyboard does not cover it.
  const formTop = SHEET[form === 'signUp' ? 'signUp' : 'login'][0] * screen;
  useEffect(() => {
    const listener = Keyboard.addListener('keyboardDidShow', () =>
      scroll.current?.scrollTo({ y: formTop - insets.top - space.xl, animated: true })
    );
    return () => listener.remove();
  }, [formTop, insets.top]);

  const submit = () => {
    setIsSubmitted(true);
    if (isBusy || Object.keys(problemsOf(form, values)).length > 0) return;
    const { email, password } = values;
    if (form === 'login') login.mutate({ email: email.trim(), password });
    else if (form === 'reset') reset.mutate(email.trim());
    else register.mutate({ ...values, timeZone: deviceZone() });
  };

  const problems = isSubmitted ? problemsOf(form, values) : {};
  const field = (name: keyof RegisterInput) => ({
    value: values[name],
    error: problems[name],
    editable: !isBusy,
    onChangeText: (value: string) => setValues((before) => ({ ...before, [name]: value })),
  });
  const has = (...forms: Form[]) => forms.includes(form) || (!!leaving && forms.includes(leaving));

  const heroStyle = useAnimatedStyle(() => ({
    height: interpolate(toSignUp.get(), [0, 1], [SHEET.login[0], SHEET.signUp[0]]) * screen,
  }));
  const formStyle = useAnimatedStyle(() => {
    const share = Easing.inOut(Easing.cubic)(interpolate(open.get(), [0.55, 1], [0, 1], 'clamp'));
    return {
      // On the sheet, not ahead of it
      opacity: interpolate(open.get(), [0.78, 0.95], [0, 1], 'clamp'),
      transform: [{ translateY: (1 - share) * screen * 0.5 }],
    };
  });

  const { title, note, button } = TEXTS[form];

  return (
    <View
      style={{ flex: 1, backgroundColor: isOpen ? look.sheet : art.brand }}
      onLayout={({ nativeEvent: { layout } }) =>
        setScreen((before) => Math.max(before, layout.height))
      }
    >
      <StatusBar style="light" />
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1 }}>
        <ScrollView
          ref={scroll}
          bounces={false}
          overScrollMode="never"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={{ minHeight: screen, backgroundColor: art.brand, overflow: 'hidden' }}
            onLayout={({ nativeEvent }) => setTotal(nativeEvent.layout.height)}
          >
            <Waves
              // One more, so that rounding never leaves a gap at the edge
              width={window.width + 1}
              screen={screen}
              total={Math.max(total, screen)}
              open={open}
              signUp={toSignUp}
              drift={drift}
              sheet={look.sheet}
            />
            <Logo
              width={window.width}
              screen={screen}
              left={space.xl}
              top={insets.top + space.lg}
              intro={intro}
              open={open}
              hidden={notLogin}
            />
            {form === 'login' ? null : (
              <Animated.View
                entering={FadeIn.delay(300)}
                exiting={FadeOut.duration(150)}
                style={[styles.back, { top: insets.top + space.sm }]}
              >
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Back to log in"
                  hitSlop={8}
                  onPress={() => change('login')}
                  style={({ pressed }) => [styles.backButton, { opacity: pressed ? 0.6 : 1 }]}
                >
                  <Icon name="arrow-back" size={20} color="#FFFFFF" />
                  <Text style={styles.backText}>Back</Text>
                </Pressable>
              </Animated.View>
            )}

            <Animated.View style={[styles.column, heroStyle]}>
              <View style={{ flex: 1, marginBottom: screen * 0.055 }}>
                {isOpen ? (
                  <Title
                    key={form}
                    text={title}
                    note={isLarge ? undefined : note}
                    isNarrow={form === 'signUp'}
                  />
                ) : null}
              </View>
            </Animated.View>

            <Animated.View
              pointerEvents={isOpen ? 'auto' : 'none'}
              style={[
                styles.column,
                styles.form,
                { paddingBottom: Math.max(insets.bottom, space.md) + space.sm },
                formStyle,
              ]}
            >
              {hasEnded && form === 'login' && !login.error ? (
                <Notice tone="warning" text="Your login has ended. Please sign in again." />
              ) : null}
              {current.error ? <Notice tone="danger" text={current.error.message} /> : null}
              {form === 'reset' && reset.data ? (
                <Notice
                  tone="success"
                  text={`${reset.data} Open the link in it to choose a new password, then log in here.`}
                />
              ) : null}

              <View>
                {has('signUp') ? (
                  <Fold shown={toSignUp}>
                    <View style={isLarge ? undefined : { flexDirection: 'row', gap: space.lg }}>
                      <LineField
                        {...field('firstName')}
                        isInRow={!isLarge}
                        label="First name"
                        icon="person"
                        autoComplete="given-name"
                      />
                      <LineField
                        {...field('lastName')}
                        isInRow={!isLarge}
                        label="Last name"
                        icon={isLarge ? 'person' : undefined}
                        autoComplete="family-name"
                      />
                    </View>
                    <LineField
                      {...field('workspaceName')}
                      label="Business or project"
                      icon="briefcase"
                      autoComplete="organization"
                    />
                  </Fold>
                ) : null}
                <LineField
                  {...field('email')}
                  label="Email"
                  icon="mail"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  keyboardType="email-address"
                  textContentType="username"
                  onSubmitEditing={form === 'reset' ? submit : undefined}
                />
                {has('login', 'signUp') ? (
                  <Fold shown={hasPassword}>
                    <LineField
                      {...field('password')}
                      key={form === 'signUp' ? 'new' : 'current'}
                      label="Password"
                      icon="lock-closed"
                      secureTextEntry
                      autoCapitalize="none"
                      autoComplete={form === 'signUp' ? 'new-password' : 'current-password'}
                      textContentType={form === 'signUp' ? 'newPassword' : 'password'}
                      onSubmitEditing={submit}
                    />
                  </Fold>
                ) : null}
                {has('login') ? (
                  <Fold shown={isLogin}>
                    <View style={{ alignItems: 'flex-end', paddingTop: space.sm }}>
                      <TextLink title="Forgot password?" onPress={() => change('reset')} />
                    </View>
                  </Fold>
                ) : null}
              </View>

              <GradientButton title={button} loading={isBusy} onPress={submit} />

              <Animated.View key={form} entering={FadeIn.delay(200)} style={styles.other}>
                {form === 'login' ? (
                  <TextLink question="New here?" title="Sign up" onPress={() => change('signUp')} />
                ) : (
                  <TextLink
                    question={form === 'signUp' ? 'Already have an account?' : 'Remembered it?'}
                    title="Log in"
                    onPress={() => change('login')}
                  />
                )}
              </Animated.View>
            </Animated.View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  column: { width: '100%', maxWidth: 520, alignSelf: 'center' },
  form: { flexGrow: 1, paddingHorizontal: space.xl, paddingTop: space.lg, gap: space.xl },
  other: { flexGrow: 1, alignItems: 'center', justifyContent: 'flex-end' },
  back: { position: 'absolute', left: space.xl, zIndex: 1 },
  backButton: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: space.sm },
  backText: { fontFamily: font.regular, fontSize: 16, color: '#FFFFFF' },
});
