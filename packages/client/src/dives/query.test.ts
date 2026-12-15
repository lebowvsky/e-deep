import { describe, expect, it } from 'vitest';
import { DEFAULT_QUERY, updateDivesQuery } from './query';

describe('updateDivesQuery', () => {
  const onPage3 = { ...DEFAULT_QUERY, page: 3 };

  it('goes back to page 1 when a filter, the sort or the page size changes', () => {
    expect(updateDivesQuery(onPage3, { regions: ['var'] }).page).toBe(1);
    expect(updateDivesQuery(onPage3, { sort: 'date' }).page).toBe(1);
    expect(updateDivesQuery(onPage3, { size: 50 }).page).toBe(1);
  });

  it('keeps the requested page when only the page changes', () => {
    expect(updateDivesQuery(onPage3, { page: 4 }).page).toBe(4);
  });
});
