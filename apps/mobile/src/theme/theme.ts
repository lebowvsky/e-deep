// The DiveLog tokens (@e-deep/design-tokens, D50) converted for React Native. This module only
// converts: a value missing from the tokens is added to the tokens package, never written here.
//
// Units: the tokens are CSS pixels. React Native lengths are density-independent units (points on
// iOS, dp on Android), and a CSS pixel is one such unit, so sizes, spacings, radii, font sizes,
// line heights and letter spacings carry over unchanged.
//
// Not converted, because React Native has no use for them or no matching style yet:
// - `font`: CSS stacks of Geist; V1 uses the system fonts (D50), so no `fontFamily` is set.
// - `gradient`: multi-layer CSS radial gradients, not checked against `backgroundImage` on device.
// - `breakpoint`, `zIndex`, `iconStroke`, `avatarPalette`, `layout` (but `hitTarget`): web layout,
//   SVG attributes or runtime data, taken when a screen needs them.
import { tokens, type CubicBezier } from '@e-deep/design-tokens';
import { Easing, type EasingFunction } from 'react-native';

/** A text style of the type scale: `type.<name>` of the tokens. */
export type TextVariant = keyof typeof tokens.type;

type TypeToken = (typeof tokens.type)[TextVariant];

/** The React Native text style of a type token. */
export interface TextVariantStyle {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly fontWeight: TypeToken['w'];
  readonly letterSpacing: number;
}

/** `{ size, lh, w, ls }` (px) → `{ fontSize, lineHeight, fontWeight, letterSpacing }`. */
export function toTextStyle(token: TypeToken): TextVariantStyle {
  return {
    fontSize: token.size,
    lineHeight: token.lh,
    fontWeight: token.w,
    letterSpacing: token.ls,
  };
}

/**
 * The text style of a variant of the type scale, to spread in a `StyleSheet.create` entry. Font
 * scaling stays on (`allowFontScaling` is the default of `Text`): the sizes are a base, not a cap.
 */
export function textVariant(variant: TextVariant): TextVariantStyle {
  return toTextStyle(tokens.type[variant]);
}

/** `[x1, y1, x2, y2]`, the control points of a CSS `cubic-bezier()`, as an Animated easing. */
export function toEasing(curve: CubicBezier): EasingFunction {
  const [x1, y1, x2, y2] = curve;
  return Easing.bezier(x1, y1, x2, y2);
}

const { color, motion, opacity, radius, shadow, space, iconSize, layout } = tokens;

export const theme = {
  /** Hex and `rgba()` strings, both understood by React Native as they are. */
  color,
  space,
  radius,
  /** CSS `box-shadow` strings (inset and several layers included), for the `boxShadow` style. */
  shadow,
  opacity,
  iconSize,
  /** Minimum touch target (44 pt), for `minHeight` / `minWidth` of a pressable. */
  hitTarget: layout.hitTarget,
  motion: {
    /** Milliseconds, for `Animated.timing({ duration })`. */
    duration: motion.dur,
    easing: {
      out: toEasing(motion.ease.out),
      in: toEasing(motion.ease.in),
      std: toEasing(motion.ease.std),
    },
  },
} as const;

export type Theme = typeof theme;
