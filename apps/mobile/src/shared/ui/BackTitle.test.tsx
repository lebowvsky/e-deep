import { render } from '@testing-library/react-native';
import { Stack, useRoute } from 'expo-router';

import { BackTitle } from './BackTitle';

const mockRoutes = ['index', '[id]', 'sites/[id]', '[id]'].map((name, index) => ({
  key: `${name}-${index}`,
  name,
}));
jest.mock('expo-router', () => ({
  Stack: { Screen: jest.fn(() => null) },
  useRoute: jest.fn(),
}));
jest.mock('expo-router/react-navigation', () => ({
  useNavigationState: (select: (state: object) => unknown) => select({ routes: mockRoutes }),
}));

const TITLES = { index: 'Carnet', '[id]': 'Plongée', 'sites/[id]': 'Site' };

beforeEach(() => jest.mocked(Stack.Screen).mockClear());

it.each([
  ['[id]-1', 'Carnet'],
  ['sites/[id]-2', 'Plongée'],
  ['[id]-3', 'Site'],
])('names the screen under %s, not the bottom of the stack', async (key, headerBackTitle) => {
  jest.mocked(useRoute).mockReturnValue({ key, name: '' });
  await render(<BackTitle titles={TITLES} />);
  expect(jest.mocked(Stack.Screen).mock.lastCall?.[0]).toEqual({ options: { headerBackTitle } });
});

it('leaves the first screen alone', async () => {
  jest.mocked(useRoute).mockReturnValue({ key: 'index-0', name: 'index' });
  await render(<BackTitle titles={TITLES} />);
  expect(Stack.Screen).not.toHaveBeenCalled();
});
