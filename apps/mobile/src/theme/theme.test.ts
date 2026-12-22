import { tokens, type NativeTextToken } from '@e-deep/design-tokens';

import {
  nativeTextVariant,
  nativeTokensFor,
  textVariant,
  theme,
  toEasing,
  toTextStyle,
} from './theme';

describe('toTextStyle', () => {
  it('maps size, line height, weight and letter spacing to React Native text style keys', () => {
    expect(toTextStyle(tokens.type.h1)).toEqual({
      fontSize: 28,
      lineHeight: 34,
      fontWeight: 600,
      letterSpacing: -0.6,
    });
  });

  it('converts every variant of the type scale', () => {
    for (const [name, token] of Object.entries(tokens.type)) {
      expect({ name, style: toTextStyle(token) }).toEqual({
        name,
        style: {
          fontSize: token.size,
          lineHeight: token.lh,
          fontWeight: token.w,
          letterSpacing: token.ls,
        },
      });
    }
  });

  it('reads a variant by name', () => {
    expect(textVariant('body')).toEqual(toTextStyle(tokens.type.body));
  });
});

describe('toEasing', () => {
  it('starts at 0 and ends at 1', () => {
    const easing = toEasing(tokens.motion.ease.std);
    expect(easing(0)).toBeCloseTo(0);
    expect(easing(1)).toBeCloseTo(1);
  });

  it('keeps the control points in order: « in » starts slow, « out » starts fast', () => {
    expect(theme.motion.easing.in(0.5)).toBeLessThan(0.5);
    expect(theme.motion.easing.out(0.5)).toBeGreaterThan(0.5);
  });
});

describe('theme', () => {
  it('converts every easing curve of the tokens', () => {
    expect(Object.keys(theme.motion.easing).sort()).toEqual(Object.keys(tokens.motion.ease).sort());
  });

  it('takes its values from the tokens, unchanged', () => {
    expect(theme.color).toBe(tokens.color);
    expect(theme.space).toBe(tokens.space);
    expect(theme.radius).toBe(tokens.radius);
    expect(theme.shadow).toBe(tokens.shadow);
    expect(theme.opacity).toBe(tokens.opacity);
    expect(theme.iconSize).toBe(tokens.iconSize);
    expect(theme.motion.duration).toBe(tokens.motion.dur);
    expect(theme.icon).toBe(tokens.native.icon);
    expect(theme.pressedOpacity).toBe(tokens.native.opacity.pressed);
    expect(theme.ripple).toBe(tokens.color.lineStrong);
  });

  it('takes the sizes of the running platform (iOS under jest-expo)', () => {
    expect(theme.size).toBe(tokens.native.size.ios);
    expect(theme.hitTarget).toBe(44);
  });
});

describe('nativeTokensFor', () => {
  it('picks the Android values on Android, the iOS ones elsewhere', () => {
    expect(nativeTokensFor('android')).toEqual({
      type: tokens.native.type.android,
      size: tokens.native.size.android,
    });
    expect(nativeTokensFor('ios')).toEqual({
      type: tokens.native.type.ios,
      size: tokens.native.size.ios,
    });
    expect(nativeTokensFor('web').size).toBe(tokens.native.size.ios);
  });

  it('gives a touch target of 44 pt on iOS and 48 dp on Android', () => {
    expect(nativeTokensFor('ios').size.hitTarget).toBe(44);
    expect(nativeTokensFor('android').size.hitTarget).toBe(48);
  });

  it('has the same roles and sizes on both platforms', () => {
    const { ios, android } = tokens.native.type;
    expect(Object.keys(android).sort()).toEqual(Object.keys(ios).sort());
    expect(Object.keys(tokens.native.size.android).sort()).toEqual(
      Object.keys(tokens.native.size.ios).sort(),
    );
  });
});

describe('nativeTextVariant', () => {
  it('reads a role of the running platform', () => {
    expect(nativeTextVariant('body')).toEqual({
      fontSize: 17,
      lineHeight: 22,
      fontWeight: 400,
      letterSpacing: -0.2,
    });
  });

  it('converts every role of both platforms', () => {
    const platforms: readonly Readonly<Record<string, NativeTextToken>>[] = [
      tokens.native.type.ios,
      tokens.native.type.android,
    ];
    for (const platform of platforms) {
      for (const token of Object.values(platform)) {
        expect(toTextStyle(token)).toEqual({
          fontSize: token.size,
          lineHeight: token.lh,
          fontWeight: token.w,
          letterSpacing: token.ls,
        });
      }
    }
  });
});
