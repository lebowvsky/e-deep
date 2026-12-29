import { findTextMatch } from '@e-deep/client/format';
import { Text, StyleSheet, type StyleProp, type TextStyle } from 'react-native';

import { theme } from '@/theme/theme';

interface HighlightedTextProps {
  text: string;
  /** Words looked for, separated by spaces, whatever their case and accents. */
  query: string;
  style: StyleProp<TextStyle>;
  /** On a sheet, whose background is the one of a match elsewhere. */
  onSheet?: boolean;
}

/** A text whose searched words stand out by a background and an underline, not by a colour alone. */
export function HighlightedText({ text, query, style, onSheet = false }: HighlightedTextProps) {
  return (
    <Text style={style}>
      {splitMatches(text, query).map(({ start, part, isMatch }) =>
        isMatch ? (
          <Text key={start} style={[styles.match, onSheet && styles.onSheet]}>
            {part}
          </Text>
        ) : (
          part
        ),
      )}
    </Text>
  );
}

interface TextPart {
  start: number;
  part: string;
  isMatch: boolean;
}

/** (« Pointe de la Revellata », « revel ») → « Pointe de la  », « Revel » (match), « lata » */
export function splitMatches(text: string, query: string): TextPart[] {
  const matches = query
    .split(/\s+/)
    .map((word) => findTextMatch(text, word))
    .filter((match) => match !== null)
    .sort((a, b) => a.start - b.start);

  const parts: TextPart[] = [];
  let end = 0;
  const push = (to: number, isMatch: boolean) => {
    if (to > end) parts.push({ start: end, part: text.slice(end, to), isMatch });
    end = Math.max(end, to);
  };
  for (const match of matches) {
    push(match.start, false);
    push(match.end, true);
  }
  push(text.length, false);
  return parts;
}

const styles = StyleSheet.create({
  match: {
    // The colour of the text around, when faint, is not readable on this background.
    color: theme.color.textHigh,
    backgroundColor: theme.color.surface3,
    textDecorationLine: 'underline',
  },
  onSheet: {
    backgroundColor: theme.color.surface1,
  },
});
