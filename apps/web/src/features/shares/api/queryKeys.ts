/** Query keys of the proposals: `all` is invalidated once a proposal is answered (added, ignored). */
export const sharesKeys = {
  all: ['shares'] as const,
  list: () => [...sharesKeys.all, 'list'] as const,
  detail: (id: string) => [...sharesKeys.all, 'detail', id] as const,
};
