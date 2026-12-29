import { useId, type ComponentRef, type Ref } from 'react';
import { Platform, StyleSheet, TextInput, View, type TextInputProps } from 'react-native';

type NamedTextInputProps = Omit<TextInputProps, 'accessibilityLabel'> & {
  ref?: Ref<ComponentRef<typeof TextInput>> | undefined;
  /** All the screen readers say of the field, besides its text. */
  name: string;
};

/**
 * A text input that keeps its name once filled. TalkBack says the text of a field instead of its
 * `accessibilityLabel` (« 900 », without « Profondeur max » nor its error), but always the element
 * that labels it. That element has no size: TalkBack finds it from the field and never stops on it.
 */
export function NamedTextInput({ name, ...input }: NamedTextInputProps) {
  const id = useId();
  if (Platform.OS !== 'android') return <TextInput accessibilityLabel={name} {...input} />;
  return (
    <>
      <View
        nativeID={id}
        accessible
        importantForAccessibility="yes"
        accessibilityLabel={name}
        style={styles.name}
      />
      <TextInput accessibilityLabelledBy={id} {...input} />
    </>
  );
}

const styles = StyleSheet.create({
  name: {
    position: 'absolute',
    width: 0,
    height: 0,
  },
});
