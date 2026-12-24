import { useMutation } from '@tanstack/react-query';
import { router } from 'expo-router';
import { useState } from 'react';
import { FormScreen } from '@/components/form-screen';
import { Button, Field, Notice, Txt } from '@/components/ui';
import type { RegisterInput } from '@/lib/api';
import { useSession } from '@/lib/session';

const EMPTY: RegisterInput = {
  firstName: '',
  lastName: '',
  workspaceName: '',
  email: '',
  password: '',
};

/** Same limits as the backend's User and Workspace models. */
function validate(values: RegisterInput): Partial<RegisterInput> {
  const errors: Partial<RegisterInput> = {};
  const firstName = values.firstName.trim();
  const lastName = values.lastName.trim();

  if (!firstName) errors.firstName = 'Enter your first name';
  else if (firstName.length > 20) errors.firstName = 'Use 20 characters or fewer';
  if (!lastName) errors.lastName = 'Enter your last name';
  else if (lastName.length > 50) errors.lastName = 'Use 50 characters or fewer';
  if (!values.workspaceName.trim()) errors.workspaceName = 'Enter a business or project name';
  if (!/^\S+@\S+\.\S+$/.test(values.email.trim())) errors.email = 'Enter a valid email';
  if (values.password.trim().length < 8) errors.password = 'Use at least 8 characters';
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
      mutation.mutate({ ...values, email: values.email.trim() });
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
