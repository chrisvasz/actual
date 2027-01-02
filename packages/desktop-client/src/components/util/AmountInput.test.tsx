import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AmountInput } from './AmountInput';

vi.mock('#hooks/useSyncedPref', () => ({
  useSyncedPref: (name: string) => [
    name === 'hideFraction' ? 'true' : undefined,
    vi.fn(),
  ],
}));

describe('AmountInput with decimals hidden', () => {
  it('keeps the exact amount when left without an edit', async () => {
    const onUpdate = vi.fn();
    render(
      <AmountInput
        aria-label="Amount"
        value={344151}
        sign="+"
        onUpdate={onUpdate}
      />,
    );
    await userEvent.click(screen.getByLabelText('Amount'));
    await userEvent.tab();
    expect(onUpdate).toHaveBeenLastCalledWith(344151);

    await userEvent.click(screen.getByLabelText('Amount'));
    await userEvent.clear(screen.getByLabelText('Amount'));
    await userEvent.type(screen.getByLabelText('Amount'), '3500');
    await userEvent.tab();
    expect(onUpdate).toHaveBeenLastCalledWith(350000);
  });
});
