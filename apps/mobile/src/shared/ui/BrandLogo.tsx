import { Image, StyleSheet } from 'react-native';

import { theme } from '@/theme/theme';

import logo from '../../../assets/brand-logo.png';

/** The logo « edeep-diving » (D94): the symbol and the word, in one image. */
export function BrandLogo() {
  return (
    <Image
      source={logo}
      accessible
      accessibilityRole="image"
      accessibilityLabel="edeep-diving"
      style={styles.logo}
    />
  );
}

/** Pixels of `brand-logo.png`. */
const LOGO_RATIO = 208 / 38;

const styles = StyleSheet.create({
  logo: {
    width: theme.size.brandLogoWidth,
    // The height of the file would win over the ratio.
    height: undefined,
    aspectRatio: LOGO_RATIO,
  },
});
