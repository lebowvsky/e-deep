import { useRef, type ComponentProps, type ComponentRef, type Ref } from 'react';
import { KeyboardAvoidingView, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/shared/ui/Button';
import { textVariant, theme } from '@/theme/theme';

import { useSignInForm, type SignInField } from '../hooks/useSignInForm';

type TextInputHandle = ComponentRef<typeof TextInput>;

/**
 * The sign-in (D51). No mockup yet: a functional screen on the theme only, to be redrawn from the
 * phase D mockups.
 */
export function LoginScreen() {
  const emailRef = useRef<TextInputHandle>(null);
  const passwordRef = useRef<TextInputHandle>(null);
  const focusField = (field: SignInField) =>
    (field === 'email' ? emailRef : passwordRef).current?.focus();
  const form = useSignInForm(focusField);

  return (
    <SafeAreaView style={styles.screen}>
      {/* `padding` on both platforms: Android draws edge-to-edge, its window no longer resizes. */}
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <Text style={styles.title} accessibilityRole="header">
            Connexion
          </Text>

          {form.message !== null ? (
            <Text style={styles.banner} accessibilityRole="alert" accessibilityLiveRegion="polite">
              {form.message}
            </Text>
          ) : null}

          <Field
            ref={emailRef}
            label="E-mail"
            error={form.emailError}
            value={form.email}
            onChangeText={form.setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="email"
            textContentType="username"
            returnKeyType="next"
            submitBehavior="submit"
            onSubmitEditing={() => focusField('password')}
          />
          <Field
            ref={passwordRef}
            label="Mot de passe"
            error={form.passwordError}
            value={form.password}
            onChangeText={form.setPassword}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={form.submit}
          />

          <Button
            label="Se connecter"
            onPress={form.submit}
            busy={form.isSubmitting}
            disabled={form.isLocked}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type FieldProps = Omit<ComponentProps<typeof TextInput>, 'style' | 'accessibilityLabel' | 'ref'> & {
  label: string;
  error: string | null;
  ref: Ref<TextInputHandle>;
};

/** A labelled text field and its error, said with the field's name. */
function Field({ label, error, ref, ...input }: FieldProps) {
  return (
    <View style={styles.field}>
      {/* The input carries the same name: the visible label is not read twice. */}
      <Text style={styles.label} importantForAccessibility="no-hide-descendants" accessible={false}>
        {label}
      </Text>
      <TextInput
        ref={ref}
        accessibilityLabel={label}
        accessibilityHint={error ?? undefined}
        style={[styles.input, error !== null && styles.inputInvalid]}
        placeholderTextColor={theme.color.textLow}
        selectionColor={theme.color.accent}
        {...input}
      />
      {error !== null ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  fill: {
    flex: 1,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: theme.space[5],
    paddingHorizontal: theme.space[6],
    paddingVertical: theme.space[6],
  },
  title: {
    ...textVariant('h1'),
    color: theme.color.textHigh,
  },
  banner: {
    ...textVariant('body'),
    color: theme.color.danger,
    padding: theme.space[3],
    borderRadius: theme.radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.dangerLine,
    backgroundColor: theme.color.dangerSoft,
  },
  field: {
    gap: theme.space[2],
  },
  label: {
    ...textVariant('label'),
    color: theme.color.textMed,
  },
  input: {
    ...textVariant('bodyXl'),
    minHeight: theme.hitTarget,
    paddingHorizontal: theme.space[3],
    borderRadius: theme.radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.lineField,
    backgroundColor: theme.color.surface0,
    color: theme.color.textHigh,
  },
  inputInvalid: {
    borderColor: theme.color.danger,
  },
  error: {
    ...textVariant('fieldHint'),
    color: theme.color.danger,
  },
});
