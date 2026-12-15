import { render, screen } from '@testing-library/react-native';

import { INTL_CASES } from '../intlCases';
import { DevIntlScreen } from './DevIntlScreen';

const checkedCount = INTL_CASES.filter((intlCase) => intlCase.expected !== null).length;

describe('DevIntlScreen', () => {
  it('sums up the cases: under Node, all of them match the web', async () => {
    await render(<DevIntlScreen />);

    expect(
      screen.getByRole('header', {
        name: `${checkedCount} cas sur ${checkedCount} identiques au web`,
      }),
    ).toBeOnTheScreen();
  });

  it('reads each row as one element, with the obtained value, the expected one and the verdict', async () => {
    await render(<DevIntlScreen />);

    expect(
      screen.getByLabelText(
        "'ﬁ①Ｅ²'.normalize('NFKC'). Obtenu : fi1E2. Attendu : fi1E2. ✓ Identique au web.",
      ),
    ).toBeOnTheScreen();
  });
});
