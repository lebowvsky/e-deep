/** Wait before a new try, rounded up: « 3 min », « 45 s » under a minute. */
export function formatRetryDelay(seconds: number): string {
  return seconds >= 60 ? `${Math.ceil(seconds / 60)} min` : `${seconds} s`;
}
