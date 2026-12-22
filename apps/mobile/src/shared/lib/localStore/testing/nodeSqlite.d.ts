// The part of Node's SQLite the tests use. Declared here: the app has no Node types, which would
// make Node's globals look available in its code.
declare module 'node:sqlite' {
  export class DatabaseSync {
    constructor(path: string);
    exec(sql: string): void;
    prepare(sql: string): {
      run(...params: (string | number | null)[]): { changes: number | bigint };
      get(...params: (string | number | null)[]): unknown;
      all(...params: (string | number | null)[]): unknown[];
    };
    close(): void;
  }
}
