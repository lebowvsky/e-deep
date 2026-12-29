import { formatDiveCount } from '@e-deep/client/format';
import { Stack, usePreventRemove } from 'expo-router';
import { useHeaderHeight } from 'expo-router/react-navigation';
import { useEffect, useRef, type ComponentRef } from 'react';
import {
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
  type TextInput,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlertBanner } from '@/features/auth/components/AlertBanner';
import { PasswordField } from '@/features/auth/components/PasswordField';
import { useSession, type SignedInSession } from '@/features/auth/session/SessionProvider';
import { useLogbook } from '@/features/dives/hooks/useLogbook';
import { useSync } from '@/features/sync/SyncProvider';
import { Button } from '@/shared/ui/Button';
import { Icon, type IconName } from '@/shared/ui/Icon';
import { cancelButton } from '@/shared/ui/modalOptions';
import { nativeTextVariant, theme } from '@/theme/theme';

import { DELETING, useDeleteAccount } from '../hooks/useDeleteAccount';

const TITLE = 'Supprimer mon compte';
const DELETE = 'Supprimer définitivement';

/** « Supprimer mon compte » (screen 74). */
export function DeleteAccountScreen() {
  const session = useSession();
  // Only rendered under `SignedInGate`; the narrowing is for the types.
  return session.status === 'signed-in' ? <DeleteAccount session={session} /> : null;
}

function DeleteAccount({ session }: { session: SignedInSession }) {
  const form = useDeleteAccount();
  const { isDeleting, refusals } = form;
  const { hasLog } = useSync();
  const dives = useLogbook(session).data?.length ?? 0;
  const headerHeight = useHeaderHeight();

  // The request cannot be taken back: the screen stays to say how it ends.
  usePreventRemove(isDeleting, () => undefined);

  const passwordRef = useRef<ComponentRef<typeof TextInput>>(null);
  // Android runs the focus before it enables the field again, and a disabled field takes none.
  useEffect(() => {
    if (refusals === 0) return;
    const timer = setTimeout(() => passwordRef.current?.focus(), ENABLED_DELAY_MS);
    return () => clearTimeout(timer);
  }, [refusals]);

  // The button under the field stays in sight, once the system has scrolled to the field itself.
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const shown = Keyboard.addListener('keyboardDidShow', () => {
      clearTimeout(timer);
      timer = setTimeout(() => scrollRef.current?.scrollToEnd(), KEYBOARD_SCROLL_MS);
    });
    return () => {
      clearTimeout(timer);
      shown.remove();
    };
  }, []);

  const reason = form.isLocked ? 'attends avant de réessayer' : 'saisis d’abord ton mot de passe';
  const isOff = form.isLocked || form.password === '';

  return (
    <KeyboardAvoidingView
      behavior="padding"
      keyboardVerticalOffset={headerHeight}
      style={styles.screen}
    >
      <Stack.Screen
        options={{
          ...cancelButton(isDeleting),
          ...(IS_ANDROID ? { headerTitle: BarTitle } : {}),
        }}
      />
      <ScrollView
        ref={scrollRef}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
      >
        <SafeAreaView edges={BOTTOM} style={styles.content}>
          <View style={styles.intro}>
            {IS_ANDROID ? null : (
              <Text style={styles.title} accessibilityRole="header">
                {TITLE}
              </Text>
            )}
            <Text style={styles.message}>
              C’est définitif : rien ne pourra être récupéré. Les données de cet appareil sont
              effacées aussi.
            </Text>
          </View>

          <View style={styles.group}>
            <Text style={styles.groupTitle} accessibilityRole="header">
              Effacés définitivement
            </Text>
            <Erased icon="diver" label="Ton compte et ton profil" />
            <Erased
              icon="logbook"
              // A log not downloaded whole would be counted short.
              label={
                hasLog === true && dives > 0
                  ? `Ton carnet : ${formatDiveCount(dives)}`
                  : 'Ton carnet'
              }
            />
            <Erased icon="site" label="Tes sites" />
            <Erased icon="buddies" label="Tes binômes" isLast />
          </View>

          {form.message === null ? null : <AlertBanner message={form.message} />}
          <PasswordField
            ref={passwordRef}
            hint="Saisis-le pour confirmer."
            spokenHint="saisis-le pour confirmer"
            error={form.passwordError}
            isDisabled={isDeleting}
            value={form.password}
            onChangeText={form.setPassword}
          />
          <Button
            variant="danger"
            label={isDeleting ? 'Suppression…' : DELETE}
            spoken={isDeleting ? DELETING : isOff ? `${DELETE}, ${reason}` : undefined}
            busy={isDeleting}
            disabled={isOff}
            onPress={form.submit}
          />
        </SafeAreaView>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

/** A bar of the system does not grow with the text. */
function BarTitle() {
  return (
    <Text
      style={styles.barTitle}
      accessibilityRole="header"
      numberOfLines={1}
      allowFontScaling={false}
    >
      {TITLE}
    </Text>
  );
}

function Erased({
  icon,
  label,
  isLast = false,
}: {
  icon: IconName;
  label: string;
  isLast?: boolean;
}) {
  return (
    <View style={[styles.row, !isLast && styles.separated]}>
      <Icon name={icon} size={theme.iconSize.xl} />
      <Text style={styles.rowLabel}>{label}</Text>
    </View>
  );
}

const ENABLED_DELAY_MS = 100;
const KEYBOARD_SCROLL_MS = 250;
const IS_ANDROID = Platform.OS === 'android';
const BOTTOM = ['bottom'] as const;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  barTitle: {
    ...nativeTextVariant('barTitle'),
    color: theme.color.textHigh,
  },
  content: {
    gap: theme.space[4],
    paddingTop: theme.space[3],
    paddingBottom: theme.space[5],
    paddingHorizontal: theme.space[5],
  },
  intro: { gap: theme.space[2] },
  title: {
    ...nativeTextVariant('screenTitle'),
    color: theme.color.textHigh,
  },
  message: {
    ...nativeTextVariant('body'),
    color: theme.color.textMed,
  },
  group: {
    paddingVertical: theme.space[3],
    paddingHorizontal: theme.space[4],
    borderRadius: theme.radius.lg,
    backgroundColor: theme.color.surface1,
  },
  groupTitle: {
    ...nativeTextVariant('label'),
    paddingVertical: theme.space[1],
    color: theme.color.textMed,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
    minHeight: theme.size.rowLabelValue,
  },
  separated: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: theme.color.line,
  },
  rowLabel: {
    ...nativeTextVariant('body'),
    flexShrink: 1,
    color: theme.color.textHigh,
    fontVariant: ['tabular-nums'],
  },
});
