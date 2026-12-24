import { useMutation } from '@tanstack/react-query';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { FormScreen } from '@/components/form-screen';
import { Button, Field, Notice, Txt } from '@/components/ui';
import { forgotPassword } from '@/lib/api';
import { forgotPasswordSchema } from '@/lib/contracts';
import { useTheme } from '@/lib/theme';

/** Sends the reset email. The link in it opens the web app, where the new password is set. */
export default function ForgotPassword() {
  const t = useTheme();
  const { email: initial } = useLocalSearchParams<{ email?: string }>();
  const [email, setEmail] = useState(initial ?? '');
  const [submitted, setSubmitted] = useState(false);
  const mutation = useMutation({ mutationFn: forgotPassword });
  const error = forgotPasswordSchema.safeParse({ email }).error?.issues[0]?.message;

  return (
    <FormScreen>
      <Txt variant="title">Reset your password</Txt>
      {mutation.data ? (
        <>
          <Notice tone="success" text={mutation.data} />
          <Txt color={t.muted}>
            Open the link in the email to choose a new password, then sign in here.
          </Txt>
          <Button title="Back to sign in" onPress={() => router.back()} />
        </>
      ) : (
        <>
          <Txt color={t.muted}>Enter your email and we&apos;ll send you a link.</Txt>
          {mutation.error ? <Notice tone="danger" text={mutation.error.message} /> : null}
          <Field
            label="Email"
            value={email}
            onChangeText={setEmail}
            error={submitted ? error : undefined}
            autoCapitalize="none"
            autoComplete="email"
            keyboardType="email-address"
          />
          <Button
            title="Send link"
            loading={mutation.isPending}
            onPress={() => {
              setSubmitted(true);
              if (!error) mutation.mutate(email.trim());
            }}
          />
        </>
      )}
    </FormScreen>
  );
}
