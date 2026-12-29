// What the screen readers say of a form field, in one go: its label and its message are hidden.

export interface FieldIssues {
  error?: string | undefined;
  warning?: string | undefined;
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

/** « erreur, la sortie doit être après l’immersion (14:30) », `null` without an issue. */
export function spokenIssue({ error, warning }: FieldIssues): string | null {
  if (error !== undefined) return `erreur, ${lowerFirst(error)}`;
  return warning === undefined ? null : `attention, ${lowerFirst(warning)}`;
}

interface SpokenField extends FieldIssues {
  label: string;
  required?: boolean;
  /** Between the name and the value: « en mètres ». */
  unit?: string | undefined;
  /** Left out for a text input: the system says its value itself. */
  value?: string | undefined;
  hint?: string | undefined;
}

/** « Sortie, obligatoire, 14 heures 12, erreur, la sortie doit être après… » */
export function spokenField({
  label,
  required = false,
  unit,
  value,
  hint,
  ...issues
}: SpokenField): string {
  const issue = spokenIssue(issues);
  return [
    label,
    unit,
    required ? 'obligatoire' : null,
    value,
    // An issue takes the place of the help, as on screen.
    issue ?? hint?.replaceAll(' · ', ', '),
  ]
    .filter((part) => part !== null && part !== undefined)
    .join(', ');
}
