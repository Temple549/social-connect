import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FormScreen } from '@/components/form-screen';
import { Button, Field, Notice, Txt } from '@/components/ui';
import { registerSchema, type RegisterInput } from '@/lib/contracts';
import { deviceZone } from '@/lib/contracts/zoned-time';
import { useSession } from '@/lib/session';

const EMPTY: RegisterInput = {
  firstName: '',
  lastName: '',
  workspaceName: '',
  email: '',
  password: '',
};

/** The backend checks with the same schema, so both always agree. */
function validate(values: RegisterInput): Partial<RegisterInput> {
  const errors: Partial<RegisterInput> = {};
  for (const { path, message } of registerSchema.safeParse(values).error?.issues ?? []) {
    errors[path[0] as keyof RegisterInput] ??= message;
  }
  return errors;
}

export default function Register() {
  const { signUp } = useSession();
  const [values, setValues] = useState(EMPTY);
  const [submitted, setSubmitted] = useState(false);
  const mutation = useMutation({ mutationFn: signUp });
  const errors = submitted ? validate(values) : {};

  const set = (key: keyof RegisterInput) => (value: string) =>
    setValues((current) => ({ ...current, [key]: value }));

  const submit = () => {
    setSubmitted(true);
    if (Object.keys(validate(values)).length === 0) {
      mutation.mutate({ ...values, timeZone: deviceZone() });
    }
  };

  return (
    <FormScreen>
      <Txt variant="title">Create your account</Txt>
      {mutation.error ? <Notice tone="danger" text={mutation.error.message} /> : null}
      <Field
        label="First name"
        value={values.firstName}
        onChangeText={set('firstName')}
        error={errors.firstName}
        autoComplete="given-name"
      />
      <Field
        label="Last name"
        value={values.lastName}
        onChangeText={set('lastName')}
        error={errors.lastName}
        autoComplete="family-name"
      />
      <Field
        label="Business or project name"
        value={values.workspaceName}
        onChangeText={set('workspaceName')}
        error={errors.workspaceName}
        autoComplete="organization"
      />
      <Field
        label="Email"
        value={values.email}
        onChangeText={set('email')}
        error={errors.email}
        autoCapitalize="none"
        autoComplete="email"
        keyboardType="email-address"
        textContentType="username"
      />
      <Field
        label="Password"
        value={values.password}
        onChangeText={set('password')}
        error={errors.password}
        secureTextEntry
        autoCapitalize="none"
        autoComplete="new-password"
        textContentType="newPassword"
        onSubmitEditing={submit}
      />
      <Button title="Create account" onPress={submit} loading={mutation.isPending} />
      <Button
        title="I already have an account"
        variant="plain"
        onPress={() => router.replace('/login')}
      />
    </FormScreen>
  );
}
