import { useIsFocused } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { ScrollView, StyleSheet, type Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlertBanner } from '@/features/auth/components/AlertBanner';
import { GENERIC_MESSAGE, UNREACHABLE } from '@/features/auth/signInFailure';
import { useSettingsSignOut } from '@/features/settings/hooks/useSettingsSignOut';
import type { SyncIssue } from '@/features/sync/syncController';
import { useSync } from '@/features/sync/SyncProvider';
import { APP_OUTDATED } from '@/features/sync/syncStatus';
import { WEB_SIGN_IN_URL } from '@/shared/config/web';
import { announce } from '@/shared/lib/announce';
import { openWebPage } from '@/shared/lib/openWebPage';
import { speakFrom } from '@/shared/lib/speakFrom';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { theme } from '@/theme/theme';

const TEXTS = {
  profile: {
    title: 'Termine la création de ton compte sur le web',
    message: 'Il reste quelques étapes à faire sur edeep-diving.com. Reviens ici ensuite.',
  },
  // Without mockup: the app does not have the text of this version of the policy.
  consent: {
    title: 'Notre politique a changé',
    message:
      'Relis-la et confirme ton accord sur edeep-diving.com pour continuer à utiliser ton carnet. Reviens ici ensuite.',
  },
} as const;

/** The words of the sign-in for the same failures. */
const CHECK_FAILURES: Record<SyncIssue, string | null> = {
  'account-step': null,
  unreachable: UNREACHABLE,
  throttled: GENERIC_MESSAGE,
  failed: GENERIC_MESSAGE,
  'client-outdated': APP_OUTDATED,
};

/**
 * What can only be done on the web (screen 54). Back in the app, the sync asks the API again and the
 * log opens by itself.
 */
export function FinishOnWebScreen({ reason }: { reason: keyof typeof TEXTS }) {
  const { busy, failure, askSignOut } = useSettingsSignOut();
  const titleRef = useRef<ComponentRef<typeof Text>>(null);
  const isFocused = useIsFocused();
  useEffect(() => {
    if (isFocused) speakFrom(titleRef.current);
  }, [isFocused]);
  // Back from the web, the check may get no answer: without this the screen would seem stuck.
  const { isRunning, issue, refresh } = useSync();
  const checkFailure = isRunning ? null : CHECK_FAILURES[issue ?? 'account-step'];
  useEffect(() => {
    if (isFocused && checkFailure !== null) announce(checkFailure);
  }, [isFocused, checkFailure]);
  // Its button stays while it runs: the focus of the screen readers is on it.
  const [isRetrying, setIsRetrying] = useState(false);
  const retry = async () => {
    setIsRetrying(true);
    await refresh();
    setIsRetrying(false);
  };

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <EmptyState icon="server" titleRef={titleRef} isInList {...TEXTS[reason]}>
          {failure === null ? null : <AlertBanner message={failure} />}
          {checkFailure === null ? null : <AlertBanner message={checkFailure} />}
          {checkFailure === null && !isRetrying ? null : (
            <Button
              variant="secondary"
              label="Réessayer"
              busy={isRetrying}
              onPress={() => void retry()}
            />
          )}
          <Button
            icon="openOutside"
            label="Ouvrir edeep-diving.com"
            accessibilityHint="Ouvre le navigateur"
            onPress={() => openWebPage(WEB_SIGN_IN_URL, 'Va sur edeep-diving.com pour continuer.')}
          />
          <Button
            variant="plain"
            label="Se déconnecter"
            busy={busy !== null}
            onPress={() => askSignOut('here')}
          />
        </EmptyState>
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
    paddingHorizontal: theme.space[4],
  },
});
