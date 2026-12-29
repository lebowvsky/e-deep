import { Stack } from 'expo-router';
import { useEffect, useRef, type ComponentRef } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { speakFrom } from '@/shared/lib/speakFrom';
import { headerTextButton } from '@/shared/ui/headerTextButton';
import { nativeTextVariant, theme } from '@/theme/theme';

interface FormHeaderProps {
  title: string;
  number: number;
  onSave: () => void;
}

/** The title, with the number of the dive, and « Enregistrer »; « Annuler » is of the modal. */
export function FormHeader({ title, number, onSave }: FormHeaderProps) {
  return (
    <Stack.Screen
      options={{
        headerTitle: () => <FormTitle title={title} number={number} />,
        ...headerTextButton('Enregistrer', onSave),
      }}
    />
  );
}

function FormTitle({ title, number }: { title: string; number: number }) {
  const view = useRef<ComponentRef<typeof View>>(null);
  useEffect(() => {
    speakFrom(view.current);
  }, []);
  return (
    <View
      ref={view}
      accessible
      accessibilityRole="header"
      accessibilityLabel={`${title}, numéro ${number}`}
      // iOS: a long press shows it large.
      accessibilityShowsLargeContentViewer
      accessibilityLargeContentTitle={`${title}, n° ${number}`}
      style={styles.title}
    >
      {/* A bar of the system does not grow with the text. */}
      <Text style={styles.name} numberOfLines={1} allowFontScaling={false}>
        {title}
      </Text>
      <Text style={styles.number} allowFontScaling={false}>{`n° ${number}`}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  title: {
    alignItems: Platform.OS === 'ios' ? 'center' : 'flex-start',
  },
  name: {
    ...nativeTextVariant('modalTitle'),
    color: theme.color.textHigh,
  },
  number: {
    ...nativeTextVariant('caption'),
    color: theme.color.textMed,
    fontVariant: ['tabular-nums'],
  },
});
