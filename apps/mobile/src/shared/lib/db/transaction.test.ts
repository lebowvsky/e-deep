import type { SqlConnection } from './connection';
import { inTransaction } from './transaction';

/** Logs its statements; `failing`: one that rejects. */
function loggedConnection(failing?: string) {
  const log: string[] = [];
  const connection: SqlConnection = {
    execAsync: (sql) => {
      log.push(sql);
      return sql === failing ? Promise.reject(new Error(`failed ${sql}`)) : Promise.resolve();
    },
    runAsync: () => Promise.resolve({ changes: 0 }),
    getFirstAsync: () => Promise.resolve(null),
    getAllAsync: () => Promise.resolve([]),
  };
  return { connection, log };
}

describe('inTransaction', () => {
  it('runs the transactions of one connection one at a time, even after a failure', async () => {
    const { connection, log } = loggedConnection();
    const slow = (name: string, fail = false) =>
      inTransaction(connection, async () => {
        log.push(`${name} start`);
        for (let turn = 0; turn < 5; turn += 1) await Promise.resolve();
        log.push(`${name} end`);
        if (fail) throw new Error(name);
      });

    const results = await Promise.allSettled([slow('a', true), slow('b')]);

    expect(results.map(({ status }) => status)).toEqual(['rejected', 'fulfilled']);
    expect(log).toEqual([
      ...['BEGIN IMMEDIATE;', 'a start', 'a end', 'ROLLBACK;'],
      ...['BEGIN IMMEDIATE;', 'b start', 'b end', 'COMMIT;'],
    ]);
  });

  it('does not run the work when the transaction cannot begin', async () => {
    const { connection } = loggedConnection('BEGIN IMMEDIATE;');
    const work = jest.fn(() => Promise.resolve());

    await expect(inTransaction(connection, work)).rejects.toThrow('failed BEGIN IMMEDIATE;');
    expect(work).not.toHaveBeenCalled();
  });

  it('rolls back and reports a commit that fails', async () => {
    const { connection, log } = loggedConnection('COMMIT;');

    await expect(inTransaction(connection, () => Promise.resolve())).rejects.toThrow(
      'failed COMMIT;',
    );
    expect(log.at(-1)).toBe('ROLLBACK;');
  });

  it('reports the failure of the work, not the one of the rollback', async () => {
    const { connection } = loggedConnection('ROLLBACK;');
    const failure = new Error('disk full');

    await expect(inTransaction(connection, () => Promise.reject(failure))).rejects.toBe(failure);
  });
});
