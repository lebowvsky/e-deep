import { useState, type ComponentProps, type ComponentRef, type Ref } from 'react';
import { StyleSheet, View, type TextInput } from 'react-native';

import { InputField } from '@/shared/ui/Field';
import { IconButton } from '@/shared/ui/IconButton';
import { theme } from '@/theme/theme';

interface PasswordFieldProps extends Pick<
  ComponentProps<typeof InputField>,
  | 'hint'
  | 'spokenHint'
  | 'error'
  | 'isDisabled'
  | 'value'
  | 'onChangeText'
  | 'onSubmitEditing'
  | 'returnKeyType'
> {
  ref?: Ref<ComponentRef<typeof TextInput>>;
}

/** The current password of the account, masked, with the button that shows it. */
export function PasswordField(props: PasswordFieldProps) {
  const [isShown, setIsShown] = useState(false);
  const [isActive, setIsActive] = useState(false);
  return (
    <InputField
      label="Mot de passe"
      isActive={isActive}
      onFocus={() => setIsActive(true)}
      onBlur={() => setIsActive(false)}
      secureTextEntry={!isShown}
      autoCapitalize="none"
      autoCorrect={false}
      autoComplete="current-password"
      textContentType="password"
      returnKeyType="done"
      trailing={
        <View style={styles.eye}>
          <IconButton
            icon={isShown ? 'hide' : 'show'}
            label={isShown ? 'Masquer le mot de passe' : 'Afficher le mot de passe'}
            onPress={() => setIsShown((previous) => !previous)}
          />
        </View>
      }
      {...props}
    />
  );
}

const styles = StyleSheet.create({
  // The target goes to the edge of the field: the icon alone is on its margin.
  eye: { marginRight: -theme.space[3] },
});
