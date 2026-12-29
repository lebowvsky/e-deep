import { useEffect, useRef, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { speakFrom } from '@/shared/lib/speakFrom';
import { Button } from '@/shared/ui/Button';
import { textVariant, theme } from '@/theme/theme';

import { useSignOut } from '../hooks/useSignOut';
import type { UnavailableReason } from '../session/sessionService';
import { AlertBanner } from './AlertBanner';

interface SessionUnavailableScreenProps {
  reason: UnavailableReason;
  onRetry: () => void;
  onSignOut: () => Promise<void>;
}

const TEXT = {
  network: {
    title: 'Connexion impossible',
    body: 'Ton compte n’a pas pu être chargé. Vérifie ta connexion et réessaie.',
  },
  storage: {
    title: 'Données illisibles',
    body: 'Les données de l’app sur cet appareil sont illisibles.',
  },
  'sign-out': {
    title: 'Déconnexion inachevée',
    body: 'La déconnexion n’a pas abouti. Réessaie.',
  },
} as const satisfies Record<UnavailableReason, { title: string; body: string }>;

/** The changes waiting cannot be counted here: said without a number (screen 56). */
const LOSS =
  'Se déconnecter efface les données de cet appareil, y compris les modifications pas encore synchronisées. Le reste est sur ton compte.';

/**
 * A session is stored but could not be loaded, or could not be ended. The API cannot be reached and
 * the device holds no profile yet (`network`) or the device storage fails (`storage`, often transient): retry, or sign out. The
 * session had to end but its token may still be there (`sign-out`): retry only, until it is gone.
 */
export function SessionUnavailableScreen({
  reason,
  onRetry,
  onSignOut,
}: SessionUnavailableScreenProps) {
  const signOut = useSignOut(onSignOut);
  const titleRef = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => speakFrom(titleRef.current), [reason]);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text ref={titleRef} style={styles.title} accessibilityRole="header">
          {TEXT[reason].title}
        </Text>
        <Text style={styles.text}>{TEXT[reason].body}</Text>
        {signOut.failure !== null ? <AlertBanner message={signOut.failure} /> : null}
        <View style={styles.actions}>
          <Button label="Réessayer" onPress={onRetry} disabled={signOut.isSigningOut} />
          {reason !== 'sign-out' ? (
            <Button
              label="Se déconnecter"
              variant="secondary"
              onPress={signOut.signOut}
              busy={signOut.isSigningOut}
              accessibilityHint={LOSS}
            />
          ) : null}
        </View>
        {reason !== 'sign-out' ? <Text style={styles.note}>{LOSS}</Text> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  content: {
    flexGrow: 1,
    justifyContent: 'center',
    gap: theme.space[4],
    paddingHorizontal: theme.space[6],
  },
  title: {
    ...textVariant('h1'),
    color: theme.color.textHigh,
  },
  text: {
    ...textVariant('bodyLg'),
    color: theme.color.textMed,
  },
  note: {
    ...textVariant('body'),
    color: theme.color.textMed,
  },
  actions: {
    gap: theme.space[3],
  },
});
