import { act, renderHook } from '@testing-library/react-native';

import { SIGN_OUT_FAILED, useSignOut } from './useSignOut';

describe('useSignOut', () => {
  it('starts one sign-out for two presses within the same render', async () => {
    const signOut = jest.fn(() => new Promise<void>(() => undefined));
    const { result } = await renderHook(() => useSignOut(signOut));

    // Both presses read the same render: `isSigningOut` is still false for the second one.
    await act(() => {
      const { signOut: press } = result.current;
      press();
      press();
    });

    expect(signOut).toHaveBeenCalledTimes(1);
    expect(result.current.isSigningOut).toBe(true);
  });

  it('says the sign-out failed and lets it be pressed again', async () => {
    const signOut = jest.fn<Promise<void>, []>(() => Promise.reject(new Error('purge')));
    const { result } = await renderHook(() => useSignOut(signOut));

    await act(() => {
      result.current.signOut();
    });

    expect(result.current.failure).toBe(SIGN_OUT_FAILED);
    expect(result.current.isSigningOut).toBe(false);

    await act(() => {
      result.current.signOut();
    });

    expect(signOut).toHaveBeenCalledTimes(2);
  });
});
