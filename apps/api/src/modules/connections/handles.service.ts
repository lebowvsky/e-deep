import type { HandleResponse, HandleUpdateRequest } from '@e-deep/shared';
import { Injectable } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { isUniqueViolation } from '../../common/database/postgres-errors';
import { DomainValidationError, HandleTakenError } from '../../common/errors/domain-errors';
import { Diver } from '../divers/diver.entity';
import { handleProblem, normalizeHandle } from './handle';

/** Unique constraint of the pseudo (`Diver`). */
const HANDLE_UNIQUE_CONSTRAINT = 'uq_divers__handle';

/** Pseudo and visibility in the search (D-48, RG-49). */
@Injectable()
export class HandlesService {
  constructor(private readonly dataSource: DataSource) {}

  /**
   * `PUT /api/me/handle`: stores the normalised pseudo (`btrim` + lowercase) and the visibility.
   *
   * @throws {DomainValidationError} `handle: ['pattern' | 'reserved']`, or
   *   `discoverable: ['requires-handle']` when visible without a pseudo.
   * @throws {HandleTakenError} when another diver uses the pseudo.
   */
  async update(diverId: string, request: HandleUpdateRequest): Promise<HandleResponse> {
    const handle = request.handle === null ? null : normalizeHandle(request.handle);
    const problem = handle === null ? null : handleProblem(handle);
    if (problem !== null) {
      throw new DomainValidationError({ handle: [problem] });
    }
    if (request.discoverable && handle === null) {
      throw new DomainValidationError({ discoverable: ['requires-handle'] });
    }
    try {
      await this.dataSource.manager.update(
        Diver,
        { id: diverId },
        { handle, discoverable: request.discoverable },
      );
    } catch (error) {
      throw isUniqueViolation(error, HANDLE_UNIQUE_CONSTRAINT) ? new HandleTakenError() : error;
    }
    return { handle, discoverable: request.discoverable };
  }
}
