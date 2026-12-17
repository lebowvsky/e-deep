/**
 * Quotes a PostgreSQL identifier (table or column name taken from the entity metadata), doubling
 * any embedded double quote. Never use it for values: those are always bound parameters.
 */
export function quoteIdentifier(identifier: string): string {
  return `"${identifier.replaceAll('"', '""')}"`;
}
