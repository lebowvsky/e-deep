import { tokens } from '@e-deep/design-tokens';

import { textVariant, theme, toEasing, toTextStyle } from './theme';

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
    expect(theme.hitTarget).toBe(tokens.layout.hitTarget);
  });
});
