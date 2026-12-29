import { healthConsentText } from '@e-deep/client/consent';
import type { HealthPolicyVersion } from '@e-deep/shared';
import { useIsFocused, useRouter } from 'expo-router';
import { useEffect, useRef, useState, type ComponentRef } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AlertBanner } from '@/features/auth/components/AlertBanner';
import type { SignedInSession } from '@/features/auth/session/SessionProvider';
import { useSettingsSignOut } from '@/features/settings/hooks/useSettingsSignOut';
import { APP_NAME } from '@/shared/config/app';
import { PRIVACY_URL } from '@/shared/config/web';
import { openWebPage } from '@/shared/lib/openWebPage';
import { speakFrom } from '@/shared/lib/speakFrom';
import { useIsLargeText } from '@/shared/lib/useIsLargeText';
import { busyState } from '@/shared/lib/busyState';
import { Button } from '@/shared/ui/Button';
import { Icon } from '@/shared/ui/Icon';
import { nativeTextVariant, theme } from '@/theme/theme';

import { SAVING_CONSENT, useGrantConsent } from '../hooks/useGrantConsent';
import { ConsentCheckbox } from './ConsentCheckbox';

const ACCEPT = 'Accepter et continuer';

interface ConsentScreenProps {
  session: SignedInSession;
  policyVersion: HealthPolicyVersion;
}

/** The consent to a new version of the policy (screen 71, D38). Refusing is deleting the account. */
export function ConsentScreen({ session, policyVersion }: ConsentScreenProps) {
  const router = useRouter();
  const { isSaving, failure, grant } = useGrantConsent(session);
  const { busy, failure: signOutFailure, askSignOut } = useSettingsSignOut();
  /** The version ticked: a newer one shows its box empty. */
  const [ticked, setTicked] = useState<HealthPolicyVersion | null>(null);
  const isChecked = ticked === policyVersion;
  const isBusy = isSaving || busy !== null;
  const message = failure ?? signOutFailure;

  const titleRef = useRef<ComponentRef<typeof Text>>(null);
  const isFocused = useIsFocused();
  useEffect(() => {
    if (isFocused) speakFrom(titleRef.current);
  }, [isFocused]);

  // Enlarged, the actions would leave no room for the text: they follow it.
  const isLargeText = useIsLargeText();
  const actions = (
    <SafeAreaView edges={BOTTOM} style={[styles.actions, isLargeText && styles.actionsInline]}>
      {message === null ? null : <AlertBanner message={message} />}
      <Button
        label={isSaving ? 'Enregistrement…' : ACCEPT}
        spoken={
          isSaving ? SAVING_CONSENT : isChecked ? undefined : `${ACCEPT}, coche d’abord la case`
        }
        busy={isSaving}
        disabled={!isChecked || busy !== null}
        onPress={() => grant(policyVersion)}
      />
      <Button
        variant="secondary"
        label="Refuser"
        disabled={isBusy}
        onPress={() => router.navigate('/delete-account')}
      />
      <Text style={styles.refusal}>
        Sans ton accord, ton carnet ne peut pas être conservé : refuser revient à supprimer ton
        compte.
      </Text>
      <Pressable
        accessibilityRole="button"
        {...busyState(busy !== null, isBusy)}
        disabled={isBusy}
        onPress={() => askSignOut('here')}
        style={({ pressed }) => [styles.signOut, (pressed || isBusy) && styles.dimmed]}
      >
        <Text style={styles.signOutLabel}>Se déconnecter</Text>
      </Pressable>
    </SafeAreaView>
  );

  return (
    <View style={styles.screen}>
      <SafeAreaView edges={TOP} style={styles.fill}>
        <ScrollView>
          <View style={styles.content}>
            <Text ref={titleRef} style={styles.title} accessibilityRole="header">
              Notre politique a changé
            </Text>
            <Text style={styles.message}>
              Relis-la et confirme ton accord pour continuer à utiliser ton carnet. La
              synchronisation est en pause en attendant.
            </Text>
            <Pressable
              accessibilityRole="link"
              accessibilityHint="Ouvre le navigateur"
              onPress={() =>
                openWebPage(PRIVACY_URL, 'La politique est sur edeep-diving.com/privacy.')
              }
              style={({ pressed }) => [styles.policy, pressed && styles.dimmed]}
            >
              <Text style={styles.policyLabel}>Lire la politique de confidentialité</Text>
              <Icon name="openOutside" size={theme.iconSize.lg} />
            </Pressable>
            <ConsentCheckbox
              text={healthConsentText(policyVersion, APP_NAME)}
              isChecked={isChecked}
              isDisabled={isBusy}
              onChange={(next) => setTicked(next ? policyVersion : null)}
            />
          </View>
          {isLargeText ? actions : null}
        </ScrollView>
      </SafeAreaView>
      {isLargeText ? null : actions}
    </View>
  );
}

const TOP = ['top'] as const;
const BOTTOM = ['bottom'] as const;

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: theme.color.abyss,
  },
  fill: { flex: 1 },
  content: {
    gap: theme.space[2],
    paddingTop: theme.space[6],
    paddingBottom: theme.space[5],
    paddingHorizontal: theme.space[5],
  },
  title: {
    ...nativeTextVariant('screenTitle'),
    color: theme.color.textHigh,
  },
  message: {
    ...nativeTextVariant('body'),
    color: theme.color.textMed,
  },
  policy: {
    minHeight: theme.hitTarget,
    marginBottom: theme.space[1],
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: theme.space[2],
  },
  policyLabel: {
    ...nativeTextVariant('label'),
    flexShrink: 1,
    textDecorationLine: 'underline',
    color: theme.color.textHigh,
  },
  actions: {
    gap: theme.space[3],
    paddingTop: theme.space[4],
    paddingHorizontal: theme.space[5],
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: theme.color.lineStrong,
    backgroundColor: theme.color.surface0,
  },
  actionsInline: {
    borderTopWidth: 0,
    backgroundColor: theme.color.abyss,
  },
  refusal: {
    ...nativeTextVariant('caption'),
    textAlign: 'center',
    color: theme.color.textMed,
  },
  signOut: {
    minHeight: theme.hitTarget,
    marginTop: -theme.space[2],
    alignItems: 'center',
    justifyContent: 'center',
  },
  signOutLabel: {
    ...nativeTextVariant('secondary'),
    textDecorationLine: 'underline',
    color: theme.color.textMed,
  },
  dimmed: { opacity: theme.opacity.busy },
});
