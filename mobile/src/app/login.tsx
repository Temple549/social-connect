import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FormScreen } from '@/components/form-screen';
import { Button, Field, Notice, Txt } from '@/components/ui';
import { useSession } from '@/lib/session';

export default function Login() {
  const { signIn } = useSession();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const mutation = useMutation({ mutationFn: signIn });

  const submit = () => {
    setSubmitted(true);
    if (email.trim() && password) mutation.mutate({ email: email.trim(), password });
  };

  return (
    <FormScreen>
      <Txt variant="title">Welcome back</Txt>
      {mutation.error ? <Notice tone="danger" text={mutation.error.message} /> : null}
      <Field
        label="Email"
        value={email}
        onChangeText={setEmail}
        error={submitted && !email.trim() ? 'Enter your email' : undefined}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
      />
      <Field
        label="Password"
        value={password}
        onChangeText={setPassword}
        error={submitted && !password ? 'Enter your password' : undefined}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="current-password"
        textContentType="password"
        onSubmitEditing={submit}
      />
      <Button title="Sign in" onPress={submit} loading={mutation.isPending} />
      <Button
        title="Forgot password?"
        variant="plain"
        onPress={() => router.push({ pathname: '/forgot-password', params: { email: email.trim() } })}
      />
      <Button
        title="Create an account"
        variant="plain"
        onPress={() => router.replace('/register')}
      />
    </FormScreen>
  );
}
