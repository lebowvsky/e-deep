import { Image, StyleSheet, View } from 'react-native';

import { APP_NAME } from '@/shared/config/app';
import { theme } from '@/theme/theme';

import symbol from '../../../assets/splash-icon.png';

/**
 * While the app gets ready (screen 50): the image, the size and the colour of the native splash screen
 * (`app.config.ts`), which covers it at launch (`useNativeSplash`). Seen alone when the session loads
 * again.
 */
export function StartupScreen() {
  return (
    <View style={styles.screen}>
      <Image
        source={symbol}
        // Android would fade it in.
        fadeDuration={0}
        accessible
        accessibilityRole="image"
        accessibilityLabel={APP_NAME}
        style={styles.symbol}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: theme.color.abyss,
  },
  symbol: {
    width: theme.size.brandSymbol,
    height: theme.size.brandSymbol,
  },
});
