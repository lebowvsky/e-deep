import { useEffect, useRef, type ComponentRef, type ReactNode } from 'react';
import { ScrollView, StyleSheet, type Text } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { speakFrom } from '@/shared/lib/speakFrom';
import { Button } from '@/shared/ui/Button';
import { EmptyState } from '@/shared/ui/EmptyState';
import { StartupScreen } from '@/shared/ui/StartupScreen';
import { theme } from '@/theme/theme';

import { useDeviceReady } from '../useDeviceReady';
import { useNativeSplash } from '../useNativeSplash';

/**
 * Renders the app only once the device is prepared (D57): before that, nothing may read SecureStore,
 * which a reinstall check may still clear. A failure stops here, with a retry: the app never runs on
 * secrets left by a previous install, nor with a readable app switcher (screen 50).
 */
export function DeviceGate({ children }: { children: ReactNode }) {
  const { status, retry } = useDeviceReady();
  // Once ready, `StartupEnd` decides.
  useNativeSplash(status === 'preparing' || status === 'ready');

  if (status === 'ready') return children;
  if (status === 'preparing') return <StartupScreen />;
  return <StartupFailed onRetry={retry} isRetrying={status === 'retrying'} />;
}

interface StartupFailedProps {
  onRetry: () => void;
  isRetrying: boolean;
}

function StartupFailed({ onRetry, isRetrying }: StartupFailedProps) {
  const titleRef = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => speakFrom(titleRef.current), []);

  return (
    <SafeAreaView style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <EmptyState
          icon="error"
          title="Démarrage impossible"
          message="L’app n’a pas pu préparer cet appareil. Réessaie. Si ça continue, redémarre ton téléphone."
          titleRef={titleRef}
          isInList
        >
          <Button icon="sync" label="Réessayer" onPress={onRetry} busy={isRetrying} />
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
