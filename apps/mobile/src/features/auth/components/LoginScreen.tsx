import { useEffect, useRef, useState, type ComponentProps, type ComponentRef } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { FORGOT_PASSWORD_URL } from '@/shared/config/web';
import { useIsLargeText } from '@/shared/lib/useIsLargeText';
import { BrandLogo } from '@/shared/ui/BrandLogo';
import { Button } from '@/shared/ui/Button';
import { InputField } from '@/shared/ui/Field';
import { nativeTextVariant, theme } from '@/theme/theme';

import { SIGNING_IN, useSignInForm, type SignInField } from '../hooks/useSignInForm';
import { confirmErase } from '../dataLossAlerts';
import { useSignOut } from '../hooks/useSignOut';
import { useSession, type SignOutReport } from '../session/SessionProvider';
import { AlertBanner } from './AlertBanner';
import { NoticeBanner } from './NoticeBanner';
import { PasswordField } from './PasswordField';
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

const IS_ANDROID = Platform.OS === 'android';

type TextInputHandle = ComponentRef<typeof TextInput>;

/**
 * The sign-in (D51, screen 51), with the notice of an expired session (screen 52) or of how the
 * session ended (screens 73 and 74, until the diver types), and « Effacer les données de cet
 * appareil » (screen 75).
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

  // A failure is said above the fields, out of sight with a large text or on a small screen.
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const hasFailed = form.alert !== null || erasure.failure !== null;
  useEffect(() => {
    if (hasFailed) scrollRef.current?.scrollTo({ y: 0 });
  }, [hasFailed]);

  const [isEmailActive, setIsEmailActive] = useState(false);
  const isLargeText = useIsLargeText();
  const isCompact = IS_ANDROID || isLargeText;

  const submitLabel = form.isSubmitting
    ? 'Connexion…'
    : form.wait === null
      ? SUBMIT
      : `${SUBMIT} · ${form.wait}`;
  const spokenSubmit = form.isSubmitting
    ? SIGNING_IN
    : form.wait === null
      ? undefined
      : `${SUBMIT}, attends avant de réessayer`;

  return (
    <SafeAreaView style={styles.screen}>
      {/* `padding` on both platforms: Android draws edge-to-edge, its window no longer resizes. */}
      <KeyboardAvoidingView behavior="padding" style={styles.fill}>
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
        >
          <View style={styles.form}>
            <View style={[styles.logo, isCompact && styles.compactLogo]}>
              <BrandLogo />
            </View>
            <Text style={styles.title} accessibilityRole="header">
              Connexion
            </Text>

            {lock !== null ? <SessionExpiredBanner unsyncedCount={lock.unsyncedCount} /> : null}
            {done !== undefined && !hasTyped ? <NoticeBanner {...REPORTS[done]} /> : null}
            {erasure.failure !== null ? <AlertBanner message={erasure.failure} /> : null}
            {form.alert !== null ? <AlertBanner {...form.alert} /> : null}

            <InputField
              ref={emailRef}
              label="E-mail"
              error={form.emailError ?? undefined}
              isActive={isEmailActive}
              onFocus={() => setIsEmailActive(true)}
              onBlur={() => setIsEmailActive(false)}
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
            <PasswordField
              ref={passwordRef}
              error={form.passwordError ?? undefined}
              value={form.password}
              onChangeText={typing(form.setPassword)}
              returnKeyType="go"
              onSubmitEditing={erasure.isSigningOut ? undefined : form.submit}
            />

            <Button
              label={submitLabel}
              spoken={spokenSubmit}
              onPress={form.submit}
              busy={form.isSubmitting}
              disabled={form.isLocked || erasure.isSigningOut}
            />
          </View>

          <Pressable
            accessibilityRole="link"
            accessibilityHint="Ouvre le navigateur"
            onPress={openForgotPassword}
            style={({ pressed }) => [styles.link, pressed && styles.dimmed]}
          >
            <Text style={[styles.linkLabel, styles.forgotLabel]}>Mot de passe oublié ?</Text>
          </Pressable>
          <Text style={styles.signUp}>
            Pas encore de compte ? Les inscriptions ouvriront bientôt sur edeep-diving.com.
          </Text>

          <Pressable
            accessibilityRole="button"
            accessibilityState={{ disabled: isBusy, busy: erasure.isSigningOut }}
            disabled={isBusy}
            onPress={() => confirmErase(lock === null ? 0 : lock.unsyncedCount, erasure.signOut)}
            style={({ pressed }) => [
              styles.link,
              styles.erase,
              (pressed || isBusy) && styles.dimmed,
            ]}
          >
            <Text style={[styles.linkLabel, styles.eraseLabel]}>
              Effacer les données de cet appareil
            </Text>
          </Pressable>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

/** Without mockup: no browser to open the page with. */
export const NO_BROWSER = {
  title: 'Impossible d’ouvrir le navigateur',
  message: 'Va sur edeep-diving.com pour retrouver l’accès à ton compte.',
};

function openForgotPassword() {
  Linking.openURL(FORGOT_PASSWORD_URL).catch(() =>
    Alert.alert(NO_BROWSER.title, NO_BROWSER.message),
  );
}

const SUBMIT = 'Se connecter';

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
    paddingHorizontal: theme.space[5],
  },
  form: {
    gap: theme.space[4],
  },
  logo: {
    paddingTop: theme.space[9],
    paddingBottom: theme.space[6],
  },
  compactLogo: {
    paddingTop: theme.space[5],
    paddingBottom: theme.space[3],
  },
  title: {
    ...nativeTextVariant(IS_ANDROID ? 'screenTitle' : 'largeTitle'),
    color: theme.color.textHigh,
  },
  link: {
    minHeight: theme.hitTarget,
    marginTop: theme.space[1],
    justifyContent: 'center',
    alignSelf: 'flex-start',
  },
  linkLabel: {
    ...nativeTextVariant('secondary'),
    textDecorationLine: 'underline',
  },
  forgotLabel: {
    color: theme.color.textHigh,
  },
  signUp: {
    ...nativeTextVariant('secondary'),
    marginTop: theme.space[1],
    color: theme.color.textMed,
  },
  // At the bottom of the screen, or after the rest when there is no room left.
  erase: {
    marginTop: 'auto',
    marginBottom: theme.space[2],
    paddingTop: theme.space[4],
    alignSelf: 'center',
  },
  eraseLabel: {
    textAlign: 'center',
    color: theme.color.textMed,
  },
  dimmed: {
    opacity: theme.opacity.busy,
  },
});
