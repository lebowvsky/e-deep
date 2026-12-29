import { useRef, useState, type ComponentProps, type ComponentRef, type Ref } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { Button } from '@/shared/ui/Button';
import { nativeTextVariant, textVariant, theme } from '@/theme/theme';

import { useSignInForm, type SignInField } from '../hooks/useSignInForm';
import { confirmErase } from '../dataLossAlerts';
import { useSignOut } from '../hooks/useSignOut';
import { useSession, type SignOutReport } from '../session/SessionProvider';
import { AlertBanner } from './AlertBanner';
import { NoticeBanner } from './NoticeBanner';
import { SessionExpiredBanner } from './SessionExpiredBanner';

export const ERASE_FAILED = 'L’effacement n’a pas abouti. Réessaie.';

const REPORTS = {
  'signed-out-everywhere': {
    tone: 'success',
    title: 'Tous tes appareils sont déconnectés',
    message: 'Reconnecte-toi pour continuer sur cet appareil.',
  },
  'account-deleted': {
    tone: 'success',
    title: 'Compte supprimé',
    message: 'Ton compte et ton carnet ont été effacés, ainsi que les données de cet appareil.',
  },
  // Without mockup. Nothing says that the account is gone.
  'device-erased': {
    tone: 'info',
    title: 'Données de cet appareil effacées',
    message:
      'La suppression de ton compte n’a pas été confirmée. Si tu peux encore te connecter, il existe toujours.',
  },
} as const satisfies Record<SignOutReport, ComponentProps<typeof NoticeBanner>>;

type TextInputHandle = ComponentRef<typeof TextInput>;

/**
 * The sign-in (D51), with the notice of an expired session (screen 52) or of how
 * the session ended (screens 73 and 74, until the diver types), and « Effacer les données de
 * cet appareil » (screen 75). The rest is still to be redrawn from screen 51.
 */
export function LoginScreen() {
  const emailRef = useRef<TextInputHandle>(null);
  const passwordRef = useRef<TextInputHandle>(null);
  const focusField = (field: SignInField) =>
    (field === 'email' ? emailRef : passwordRef).current?.focus();
  const form = useSignInForm(focusField);
  const session = useSession();
  const lock = session.status === 'signed-out' ? session.lock : null;
  const done = session.status === 'signed-out' ? session.done : undefined;
  const [hasTyped, setHasTyped] = useState(false);
  const typing = (setValue: (value: string) => void) => (value: string) => {
    setHasTyped(true);
    setValue(value);
  };
  const erasure = useSignOut(session.eraseDevice, ERASE_FAILED);
  const isBusy = form.isSubmitting || erasure.isSigningOut;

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

          {lock !== null ? <SessionExpiredBanner unsyncedCount={lock.unsyncedCount} /> : null}
          {done !== undefined && !hasTyped ? <NoticeBanner {...REPORTS[done]} /> : null}
          {erasure.failure !== null ? <AlertBanner message={erasure.failure} /> : null}
          {form.message !== null ? <AlertBanner message={form.message} /> : null}

          <Field
            ref={emailRef}
            label="E-mail"
            error={form.emailError}
            value={form.email}
            onChangeText={typing(form.setEmail)}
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
            onChangeText={typing(form.setPassword)}
            secureTextEntry
            autoCapitalize="none"
            autoCorrect={false}
            autoComplete="current-password"
            textContentType="password"
            returnKeyType="go"
            onSubmitEditing={erasure.isSigningOut ? undefined : form.submit}
          />

          <Button
            label="Se connecter"
            onPress={form.submit}
            busy={form.isSubmitting}
            disabled={form.isLocked || erasure.isSigningOut}
          />

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isBusy, busy: erasure.isSigningOut }}
            disabled={isBusy}
            onPress={() => confirmErase(lock === null ? 0 : lock.unsyncedCount, erasure.signOut)}
            style={({ pressed }) => [styles.erase, (pressed || isBusy) && styles.dimmed]}
          >
            <Text style={styles.eraseLabel}>Effacer les données de cet appareil</Text>
          </Pressable>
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
  erase: {
    minHeight: theme.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
  },
  eraseLabel: {
    ...nativeTextVariant('secondary'),
    textAlign: 'center',
    textDecorationLine: 'underline',
    color: theme.color.textMed,
  },
  dimmed: {
    opacity: theme.opacity.busy,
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
