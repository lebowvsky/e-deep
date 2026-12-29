/** « Calvi · Corse » → « Corse »: the broadest part of the place, for the filter and the groups. */
export function regionGroupOf(region: string | null): string | null {
  if (region === null) return null;
  const parts = region
    .split('·')
    .map((part) => part.trim())
    .filter((part) => part !== '');
  return parts.at(-1) ?? null;
}
