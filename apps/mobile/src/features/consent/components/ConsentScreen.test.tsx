import { ApiError } from '@e-deep/client/http';
import type { OnboardingStatus } from '@e-deep/shared';
import { act, render, screen, userEvent } from '@testing-library/react-native';
import { AccessibilityInfo, Alert, Linking } from 'react-native';

import { useSession, type SignedInSession } from '@/features/auth/session/SessionProvider';
import { meResponse } from '@/features/auth/testing/sessionFixtures';
import { UNREACHABLE } from '@/features/auth/signInFailure';
import { useSettingsSignOut } from '@/features/settings/hooks/useSettingsSignOut';
import type { SyncIssue } from '@/features/sync/syncController';
import { useSync } from '@/features/sync/SyncProvider';
import { NO_BROWSER } from '@/shared/lib/openWebPage';

import { POLICY_CHANGED, SAVING_CONSENT } from '../hooks/useGrantConsent';
import { AccountStepScreen } from './AccountStepScreen';

jest.mock('../../../../modules/device-privacy');
jest.mock('react-native-safe-area-context', () => {
  const { default: mock }: { default: object } = jest.requireActual(
    'react-native-safe-area-context/jest/mock',
  );
  return mock;
});
const mockNavigate = jest.fn();
jest.mock('expo-router', () => ({
  useIsFocused: () => true,
  useRouter: () => ({ navigate: mockNavigate }),
}));
jest.mock('@/features/auth/session/SessionProvider', () => ({ useSession: jest.fn() }));
jest.mock('@/features/sync/SyncProvider', () => ({ useSync: jest.fn() }));
jest.mock('@/features/settings/hooks/useSettingsSignOut', () => ({
  useSettingsSignOut: jest.fn(),
}));

const grantConsent = jest.fn<Promise<void>, Parameters<SignedInSession['grantConsent']>>();
const check = jest.fn();
const refresh = jest.fn(() => Promise.resolve());
const askSignOut = jest.fn();

function signedIn(
  currentPolicyVersion = '2026-11',
  onboarding: OnboardingStatus = 'consent-required',
) {
  jest.mocked(useSession).mockReturnValue({
    status: 'signed-in',
    me: { ...meResponse(), currentPolicyVersion, onboarding },
    grantConsent,
    check,
  } as unknown as ReturnType<typeof useSession>);
}
const outdated = () =>
  new ApiError('http', 'refused', {
    status: 400,
    code: 'validation-failed',
    fieldErrors: { policyVersion: ['outdated'] },
  });

const syncIs = (issue: SyncIssue, isRunning = false) =>
  jest
    .mocked(useSync)
    .mockReturnValue({ refresh, issue, isRunning } as unknown as ReturnType<typeof useSync>);

const box = () => screen.getByRole('button', { name: /données de santé/ });
const TO_TICK = 'Accepter et continuer, coche d’abord la case';

beforeEach(() => {
  jest.clearAllMocks();
  signedIn();
  syncIs('account-step');
  jest.mocked(useSettingsSignOut).mockReturnValue({ busy: null, failure: null, askSignOut });
});

it('is never ticked in advance, and agrees only once it is', async () => {
  await render(<AccountStepScreen />);
  const user = userEvent.setup();
  expect(box()).toHaveAccessibilityValue({ text: 'case non cochée' });
  expect(screen.getByRole('button', { name: TO_TICK })).toBeDisabled();

  await user.press(box());
  expect(box()).toHaveAccessibilityValue({ text: 'case cochée' });
  grantConsent.mockResolvedValue(undefined);
  await user.press(screen.getByRole('button', { name: 'Accepter et continuer' }));

  expect(grantConsent).toHaveBeenCalledWith('2026-11');
  expect(refresh).toHaveBeenCalledTimes(1);
});

it('sends one consent for two presses, and says it is being saved', async () => {
  const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  let finish: () => void = () => undefined;
  grantConsent.mockReturnValue(new Promise((resolve) => (finish = resolve)));
  await render(<AccountStepScreen />);
  const user = userEvent.setup();
  await user.press(box());
  const accept = screen.getByRole('button', { name: 'Accepter et continuer' });
  await user.press(accept);
  await user.press(accept);

  expect(grantConsent).toHaveBeenCalledTimes(1);
  expect(say).toHaveBeenCalledWith(SAVING_CONSENT);
  expect(screen.getByRole('button', { name: 'Refuser' })).toBeDisabled();
  await act(() => finish());
});

it('keeps the box ticked after a network failure', async () => {
  grantConsent.mockRejectedValue(new ApiError('network', 'offline'));
  await render(<AccountStepScreen />);
  const user = userEvent.setup();
  await user.press(box());
  await user.press(screen.getByRole('button', { name: 'Accepter et continuer' }));

  expect(screen.getByText(UNREACHABLE)).toBeOnTheScreen();
  expect(box()).toHaveAccessibilityValue({ text: 'case cochée' });
  expect(refresh).not.toHaveBeenCalled();
});

it('reads the version again when another one was published meanwhile', async () => {
  grantConsent.mockRejectedValue(outdated());
  check.mockResolvedValue({ status: 'unreachable' });
  await render(<AccountStepScreen />);
  const user = userEvent.setup();
  await user.press(box());
  await user.press(screen.getByRole('button', { name: 'Accepter et continuer' }));

  expect(check).toHaveBeenCalledTimes(1);
  expect(screen.getByText(POLICY_CHANGED)).toBeOnTheScreen();
});

it('opens the policy in the browser, and says where it is without one', async () => {
  const open = jest.spyOn(Linking, 'openURL').mockRejectedValue(new Error('no browser'));
  const alert = jest.spyOn(Alert, 'alert').mockImplementation(() => undefined);
  await render(<AccountStepScreen />);
  await userEvent
    .setup()
    .press(screen.getByRole('link', { name: 'Lire la politique de confidentialité' }));

  expect(open).toHaveBeenCalledWith('https://edeep-diving.com/privacy');
  expect(alert).toHaveBeenCalledWith(NO_BROWSER, expect.stringContaining('/privacy'));
});

it('refuses by the deletion screen, and signs out by its confirmation', async () => {
  await render(<AccountStepScreen />);
  const user = userEvent.setup();
  await user.press(screen.getByRole('button', { name: 'Refuser' }));
  expect(mockNavigate).toHaveBeenCalledWith('/delete-account');
  await user.press(screen.getByRole('button', { name: 'Se déconnecter' }));
  expect(askSignOut).toHaveBeenCalledWith('here');
  expect(grantConsent).not.toHaveBeenCalled();
});

it('says that the check failed once back from the web, and tries again (screen 54)', async () => {
  signedIn('2026-11', 'profile-required');
  const { rerender } = await render(<AccountStepScreen />);
  expect(screen.queryByRole('button', { name: 'Réessayer' })).toBeNull();

  const say = jest.spyOn(AccessibilityInfo, 'announceForAccessibility');
  say.mockClear();
  syncIs('unreachable');
  await rerender(<AccountStepScreen />);
  expect(screen.getByText(UNREACHABLE)).toBeOnTheScreen();
  expect(say).toHaveBeenCalledWith(UNREACHABLE);

  let finish: () => void = () => undefined;
  refresh.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
  await userEvent.setup().press(screen.getByRole('button', { name: 'Réessayer' }));
  expect(refresh).toHaveBeenCalledTimes(1);

  // The focus of the screen readers is on the button: it stays while the check runs.
  syncIs('unreachable', true);
  await rerender(<AccountStepScreen />);
  expect(screen.queryByText(UNREACHABLE)).toBeNull();
  expect(screen.getByRole('button', { name: 'Réessayer' })).toBeDisabled();

  syncIs('unreachable');
  await act(() => finish());
  expect(screen.getByRole('button', { name: 'Réessayer' })).toBeEnabled();
});
