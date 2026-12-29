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
// - `breakpoint`, `zIndex`, `iconStroke`, `layout`: web layout or SVG attributes, but for the
//   lengths of `layout` that the native mockups reuse (design, critique § 3.2).
//
// The `native` group (D92) holds the values of the native mockups, per platform: `theme.size` and
// `nativeTextVariant` give those of the running platform, `nativeTokensFor` picks them for any.
import { tokens, type CubicBezier, type NativeTextToken } from '@e-deep/design-tokens';
import { Easing, Platform, type EasingFunction } from 'react-native';

/** A text style of the type scale: `type.<name>` of the tokens. */
export type TextVariant = keyof typeof tokens.type;

type TypeToken = (typeof tokens.type)[TextVariant];

/** A text style of the native type scale: `native.type.<platform>.<name>` of the tokens. */
export type NativeTextVariant = keyof typeof tokens.native.type.ios;

/** The React Native text style of a type token. */
export interface TextVariantStyle {
  readonly fontSize: number;
  readonly lineHeight: number;
  readonly fontWeight: TypeToken['w']; // the same weights as `NativeTextToken['w']`
  readonly letterSpacing: number;
}

/** `{ size, lh, w, ls }` (px) → `{ fontSize, lineHeight, fontWeight, letterSpacing }`. */
export function toTextStyle(token: TypeToken | NativeTextToken): TextVariantStyle {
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

/** The native values of a platform: Android for `'android'`, iOS for any other (the app ships both). */
export function nativeTokensFor(os: typeof Platform.OS) {
  const platform = os === 'android' ? 'android' : 'ios';
  return { type: tokens.native.type[platform], size: tokens.native.size[platform] };
}

const platformNative = nativeTokensFor(Platform.OS);

/**
 * The text style of a role of the native type scale on the running platform (17 pt body on iOS,
 * 16 dp on Android), to spread in a `StyleSheet.create` entry. Font scaling stays on.
 */
export function nativeTextVariant(variant: NativeTextVariant): TextVariantStyle {
  return toTextStyle(platformNative.type[variant]);
}

const { avatarPalette, color, layout, motion, opacity, radius, shadow, space, iconSize, native } =
  tokens;

export const theme = {
  /** Hex and `rgba()` strings, both understood by React Native as they are. */
  color,
  /** Backgrounds of the buddies' avatars, one per buddy (`hashOf` of the id, as on the web). */
  avatarPalette,
  space,
  radius,
  /** CSS `box-shadow` strings (inset and several layers included), for the `boxShadow` style. */
  shadow,
  opacity,
  iconSize,
  /** Icons above `iconSize`: icon button on Android (24), empty state (28). */
  icon: native.icon,
  /** Minimum sizes of the running platform (`minHeight`, never `height`). */
  size: platformNative.size,
  /** Inner margin of the chips. */
  tilePad: layout.tilePad,
  /** Width of the grabber of a sheet. */
  sheetHandle: layout.sheetHandle,
  /** Height of the extended floating button of Android. */
  fab: layout.fabSize,
  /** Minimum touch target, 44 pt on iOS and 48 dp on Android, for `minHeight` / `minWidth`. */
  hitTarget: platformNative.size.hitTarget,
  /** Opacity of a pressed primary button on iOS. */
  pressedOpacity: native.opacity.pressed,
  /** `android_ripple` colour of a pressable on Android: no colour of its own. */
  ripple: color.lineStrong,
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
