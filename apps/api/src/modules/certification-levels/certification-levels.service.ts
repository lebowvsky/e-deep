import { Injectable } from '@nestjs/common';
import { DataSource, type EntityManager } from 'typeorm';
import { CertificationLevel } from './certification-level.entity';

/** Read-only reference data, pulled in full by the clients (small table, cached offline). */
@Injectable()
export class CertificationLevelsService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * Every level, inactive ones included (old participations may reference them), within the
   * caller's transaction (the sync pull reads them in the snapshot of its page).
   */
  findAllIn(manager: EntityManager): Promise<CertificationLevel[]> {
    return manager.find(CertificationLevel, {
      order: { agency: 'ASC', rank: 'ASC', code: 'ASC' },
    });
  }

  /** The levels a diver can choose (`/welcome`), in the same order. */
  findActive(): Promise<CertificationLevel[]> {
    return this.dataSource.manager.find(CertificationLevel, {
      where: { isActive: true },
      order: { agency: 'ASC', rank: 'ASC', code: 'ASC' },
    });
  }
}
