import DateTimePicker, { DateTimePickerAndroid } from '@react-native-community/datetimepicker';
import { useEffect, useEffectEvent, useRef, useState, type ComponentRef } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';

import { speakFrom } from '@/shared/lib/speakFrom';
import { nativeTextVariant, theme } from '@/theme/theme';

import type { MomentField } from '../pickedMoment';

const TITLES: Record<MomentField, string> = {
  date: 'Date de la plongée',
  entryTime: 'Heure d’immersion',
  exitTime: 'Heure de sortie',
};

interface MomentPickerProps {
  field: MomentField;
  /** What it opens on. */
  initial: Date;
  onChange: (picked: Date) => void;
  /** `picked`: what to keep; none when the diver cancels. */
  onClose: (picked?: Date) => void;
}

/** The picker of the system (screen 35): a panel with its wheel on iOS, its dialog on Android. */
export function MomentPicker(props: MomentPickerProps) {
  return Platform.OS === 'android' ? <Dialog {...props} /> : <Panel {...props} />;
}

function Dialog({ field, initial, onClose }: MomentPickerProps) {
  const open = useEffectEvent(() => {
    DateTimePickerAndroid.open({
      value: initial,
      mode: field === 'date' ? 'date' : 'time',
      is24Hour: true,
      ...(field === 'date' ? { maximumDate: new Date() } : {}),
      positiveButton: { label: 'OK' },
      negativeButton: { label: 'Annuler' },
      onValueChange: (_event, picked) => onClose(picked),
      onDismiss: () => onClose(),
    });
  });
  useEffect(() => {
    open();
    return () => {
      void DateTimePickerAndroid.dismiss(field === 'date' ? 'date' : 'time');
    };
  }, [field]);
  return null;
}

function Panel({ field, initial, onChange, onClose }: MomentPickerProps) {
  const [value, setValue] = useState(initial);
  const title = useRef<ComponentRef<typeof Text>>(null);
  useEffect(() => {
    speakFrom(title.current);
  }, []);
  return (
    <View style={styles.panel}>
      <View style={styles.header}>
        <Text ref={title} style={styles.title} accessibilityRole="header">
          {TITLES[field]}
        </Text>
        <Pressable accessibilityRole="button" style={styles.done} onPress={() => onClose(value)}>
          <Text style={styles.doneLabel}>OK</Text>
        </Pressable>
      </View>
      <DateTimePicker
        testID="moment-wheel"
        style={styles.wheel}
        value={value}
        mode={field === 'date' ? 'date' : 'time'}
        display="spinner"
        locale="fr-FR"
        themeVariant="dark"
        textColor={theme.color.textHigh}
        {...(field === 'date' ? { maximumDate: new Date() } : {})}
        onValueChange={(_event, picked) => {
          setValue(picked);
          onChange(picked);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    paddingTop: theme.space[3],
    paddingHorizontal: theme.space[5],
    borderTopLeftRadius: theme.radius.xl,
    borderTopRightRadius: theme.radius.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: theme.color.lineStrong,
    backgroundColor: theme.color.surface2,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: theme.space[3],
  },
  title: {
    ...nativeTextVariant('bodyStrong'),
    flex: 1,
    color: theme.color.textHigh,
  },
  done: {
    minWidth: theme.hitTarget,
    minHeight: theme.hitTarget,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: theme.space[4],
    borderRadius: theme.radius.pill,
    backgroundColor: theme.color.surface3,
  },
  // The system gives it its width.
  wheel: {
    alignSelf: 'center',
  },
  doneLabel: {
    ...nativeTextVariant('bodyStrong'),
    color: theme.color.textHigh,
  },
});
