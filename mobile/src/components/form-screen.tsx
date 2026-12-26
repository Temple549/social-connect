import type { PropsWithChildren } from 'react';
import { KeyboardAvoidingView, Platform, ScrollView } from 'react-native';
import { space } from '@/lib/theme';

export function FormScreen({ children }: PropsWithChildren) {
  return (
    <KeyboardAvoidingView
      style={{ flex: 1 }}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 96 : 0}
    >
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{
          padding: space.xl,
          paddingTop: space.sm,
          gap: space.lg,
          width: '100%',
          maxWidth: 520,
          alignSelf: 'center',
        }}
      >
        {children}
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
