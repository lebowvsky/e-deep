import { isNotADatabaseError } from './sqliteError';

describe('isNotADatabaseError', () => {
  it.each([
    [
      'iOS',
      "Calling the 'prepareAsync' function has failed\n→ Caused by: Error code 26: file is not a database",
    ],
    [
      'Android',
      "Call to function 'NativeDatabase.prepareAsync' has been rejected.\n→ Caused by: Error code 26: file is not a database",
    ],
    ['bare code', 'Error code 26: file is not a database'],
    ['bare SQLite message (execAsync on iOS)', 'file is not a database'],
  ])('recognizes SQLITE_NOTADB (%s)', (_case, message) => {
    expect(isNotADatabaseError(new Error(message))).toBe(true);
  });

  it.each([
    ['busy', 'Error code 5: database is locked'],
    ['locked table', 'Error code 6: database table is locked'],
    ['I/O', 'Error code 10: disk I/O error'],
    ['corrupt', 'Error code 11: database disk image is malformed'],
    ['full disk', 'Error code 13: database or disk is full'],
    ['cannot open', 'Error code 14: unable to open database file'],
    ['code 260 (not 26)', 'Error code 260: something else'],
    ['closed resource', 'Access to closed resource'],
  ])('leaves any other failure alone (%s)', (_case, message) => {
    expect(isNotADatabaseError(new Error(message))).toBe(false);
  });

  it.each([
    null,
    undefined,
    'Error code 26: file is not a database',
    { message: 'file is not a database' },
  ])('only reads an Error (%p)', (value) => {
    expect(isNotADatabaseError(value)).toBe(false);
  });
});
