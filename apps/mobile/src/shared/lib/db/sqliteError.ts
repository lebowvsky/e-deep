// expo-sqlite 58 reports a SQLite failure as "Error code <code>: <sqlite3_errmsg>" on iOS
// (ios/SQLiteResult.swift) and Android (android/src/main/cpp/SQLiteError.h), wrapped by the Expo
// module layer ("… → Caused by: …"); `execAsync` on iOS gives the bare SQLite message instead.
const NOT_A_DATABASE = /\bError code 26\b|\bfile is not a database\b/;

/**
 * SQLITE_NOTADB (26): the file does not read as a database, which is what SQLCipher answers for a
 * key that is not the file's. Any other failure (busy, locked, I/O, full disk) is not one.
 */
export function isNotADatabaseError(error: unknown): boolean {
  return error instanceof Error && NOT_A_DATABASE.test(error.message);
}
