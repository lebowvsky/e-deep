import { useEffect, useRef, type ComponentRef, type ReactNode, type RefObject } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Modal,
  Platform,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

import { nativeTextVariant, theme } from '@/theme/theme';

import { IconButton } from './IconButton';

interface SheetProps {
  /** The close gesture of the platform: swipe down on iOS, back on Android. */
  onClose: () => void;
  /** Once it is on screen. */
  onShow?: () => void;
  children: ReactNode;
}

/** A sheet over the screen, up to the status bar. Mount it to open it. */
export function Sheet({ onClose, onShow, children }: SheetProps) {
  return (
    <Modal
      visible
      animationType="slide"
      presentationStyle={Platform.OS === 'ios' ? 'pageSheet' : 'overFullScreen'}
      transparent={Platform.OS === 'android'}
      statusBarTranslucent
      navigationBarTranslucent
      allowSwipeDismissal
      onRequestClose={onClose}
      onShow={onShow}
    >
      {/* The sheet is another window: it has its own safe areas. */}
      <SafeAreaProvider>
        <SafeAreaView style={styles.backdrop} edges={BACKDROP_EDGES}>
          {/* On iOS its lists make room for the keyboard themselves. */}
          <KeyboardAvoidingView
            enabled={Platform.OS === 'android'}
            behavior="padding"
            // The two-finger scrub of VoiceOver.
            onAccessibilityEscape={onClose}
            style={styles.sheet}
          >
            {Platform.OS === 'ios' ? <View style={styles.grabber} /> : null}
            {children}
          </KeyboardAvoidingView>
        </SafeAreaView>
      </SafeAreaProvider>
    </Modal>
  );
}

interface SheetHeaderProps {
  title: string;
  titleRef?: RefObject<ComponentRef<typeof Text> | null>;
  /** For a content that replaces another in an open sheet: screen readers go to its title. */
  isReplacing?: boolean;
  /** Before the title: a way back. */
  leading?: ReactNode;
  /** After the title: actions. */
  children?: ReactNode;
}

export function SheetHeader({
  title,
  titleRef: givenRef,
  isReplacing = false,
  leading,
  children,
}: SheetHeaderProps) {
  const ownRef = useRef<ComponentRef<typeof Text>>(null);
  const titleRef = givenRef ?? ownRef;
  useEffect(() => {
    if (isReplacing && titleRef.current) {
      AccessibilityInfo.sendAccessibilityEvent(titleRef.current, 'focus');
    }
  }, [isReplacing, titleRef]);
  return (
    <View style={styles.header}>
      {leading}
      <Text ref={titleRef} style={styles.title} accessibilityRole="header">
        {title}
      </Text>
      {children}
    </View>
  );
}

interface SheetCloseButtonProps {
  /** What closing means, when « Fermer » does not say it all. */
  spoken?: string;
  onPress: () => void;
}

export function SheetCloseButton({ spoken = 'Fermer', onPress }: SheetCloseButtonProps) {
  return (
    <IconButton
      icon="close"
      label={spoken}
      isRound={Platform.OS === 'ios'}
      onSheet
      onPress={onPress}
    />
  );
}

// iOS places its page sheet itself; on Android the sheet leaves the status bar visible.
const BACKDROP_EDGES = Platform.OS === 'android' ? (['top'] as const) : ([] as const);

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: Platform.OS === 'android' ? theme.color.scrim : theme.color.surface2,
  },
  sheet: {
    flex: 1,
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    backgroundColor: theme.color.surface2,
  },
  grabber: {
    alignSelf: 'center',
    width: theme.sheetHandle,
    height: theme.space[1],
    marginTop: theme.space[2],
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.lineField,
  },
  header: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    columnGap: theme.space[4],
    paddingTop: theme.space[2],
    paddingHorizontal: theme.space[5],
  },
  title: {
    ...nativeTextVariant('title'),
    flexGrow: 1,
    color: theme.color.textHigh,
  },
});
