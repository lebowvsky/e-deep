import { prefixFieldErrors } from './sync-push.mapper';

describe('prefixFieldErrors', () => {
  it('keys every error by its path in the body of the push, _unknown included', () => {
    expect(
      prefixFieldErrors(
        {
          'participation.maxDepthM': ['max'],
          'observations.3.label': ['length'],
          id: ['uuid-v7'],
          _unknown: ['unknown'],
        },
        'changes.1.record.',
      ),
    ).toStrictEqual({
      'changes.1.record.participation.maxDepthM': ['max'],
      'changes.1.record.observations.3.label': ['length'],
      'changes.1.record.id': ['uuid-v7'],
      'changes.1.record._unknown': ['unknown'],
    });
  });

  it('prefixes the fields of a dive-delete with the change itself', () => {
    expect(prefixFieldErrors({ id: ['uuid'], baseUpdatedAt: ['required'] }, 'changes.0.')).toEqual({
      'changes.0.id': ['uuid'],
      'changes.0.baseUpdatedAt': ['required'],
    });
  });

  it('keeps the codes as they are, and the input untouched', () => {
    const fieldErrors = { 'event.startedAt': ['type', 'date'] };

    expect(prefixFieldErrors(fieldErrors, 'changes.24.record.')).toStrictEqual({
      'changes.24.record.event.startedAt': ['type', 'date'],
    });
    expect(fieldErrors).toStrictEqual({ 'event.startedAt': ['type', 'date'] });
  });

  it('no error: none', () => {
    expect(prefixFieldErrors({}, 'changes.0.')).toStrictEqual({});
  });
});
