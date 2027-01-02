import { generateAccount } from '@actual-app/core/mocks';
import type { AccountEntity, PayeeEntity } from '@actual-app/core/types/models';
import { render, screen } from '@testing-library/react';
import type { Screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { TestProviders } from '#mocks';
import { initLiveReads } from '#mocks/live-reads';

import { PayeeAutocomplete } from './PayeeAutocomplete';
import type { PayeeAutocompleteProps } from './PayeeAutocomplete';

const PAYEE_SELECTOR = '[data-testid][role=option]';
const PAYEE_SECTION_SELECTOR = '[data-testid$="-item-group"]';
const ALL_PAYEE_ITEMS_SELECTOR = '[data-testid$="-payee-item"]';

const payees = [
  makePayee('Bob', { favorite: true }),
  makePayee('Alice', { favorite: true }),
  makePayee('This guy on the side of the road'),
];

const accounts: AccountEntity[] = [generateAccount('Bank of Montreal')];
const defaultProps = {
  value: null,
  embedded: true,
  payees,
  accounts,
};

function makePayee(name: string, options?: { favorite: boolean }): PayeeEntity {
  return {
    id: name.toLowerCase() + '-id',
    name,
    favorite: options?.favorite ? true : false,
    transfer_acct: undefined,
  };
}

function extractPayeesAndHeaderNames(
  screen: Screen,
  itemSelector: string = PAYEE_SELECTOR,
) {
  const autocompleteElement = screen.getByTestId('autocomplete');

  // Get all elements that match either selector, but query them separately
  // and then sort by their position in the DOM to maintain document order
  const headers = [
    ...autocompleteElement.querySelectorAll(PAYEE_SECTION_SELECTOR),
  ];
  const items = [...autocompleteElement.querySelectorAll(itemSelector)];

  // Combine all elements and sort by their position in the DOM
  const allElements = [...headers, ...items];
  allElements.sort((a, b) => {
    // Compare document position to maintain DOM order
    return a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING
      ? -1
      : 1;
  });

  return allElements
    .map(e => e.getAttribute('data-testid'))
    .map(firstOrIncorrect);
}

// Not good, see `Autocomplete.js` for details
function waitForAutocomplete() {
  return new Promise(resolve => setTimeout(resolve, 0));
}

async function clickAutocomplete(autocomplete: HTMLElement) {
  const input = autocomplete.querySelector(`input`);
  if (input != null) {
    await userEvent.click(input);
  }
  await waitForAutocomplete();
}

function firstOrIncorrect(id: string | null): string {
  return id?.split('-', 1)[0] || 'incorrect';
}

describe('PayeeAutocomplete.getPayeeSuggestions', () => {
  function renderPayeeAutocomplete(
    props?: Partial<PayeeAutocompleteProps>,
  ): HTMLElement {
    const autocompleteProps = {
      ...defaultProps,
      ...props,
    };

    render(
      <TestProviders>
        <div data-testid="autocomplete-test">
          <PayeeAutocomplete
            {...autocompleteProps}
            onSelect={vi.fn()}
            type="single"
            value={null}
            embedded={false}
          />
        </div>
      </TestProviders>,
    );
    return screen.getByTestId('autocomplete-test');
  }

  test('offers the picked payee its link', async () => {
    const openURLInBrowser = vi.fn();
    vi.stubGlobal('Actual', { ...window.Actual, openURLInBrowser });
    const url = 'https://www.amazon.com/your-orders';
    render(
      <TestProviders>
        <PayeeAutocomplete
          {...defaultProps}
          payees={[{ ...makePayee('Amazon'), url }, makePayee('Target')]}
          type="single"
          value="amazon-id"
          onSelect={vi.fn()}
        />
      </TestProviders>,
    );

    await userEvent.click(
      screen.getByRole('button', { name: 'Open amazon.com' }),
    );

    expect(openURLInBrowser).toHaveBeenCalledWith(url);
    vi.unstubAllGlobals();
  });

  test.each([
    ['has no link', null],
    // oxlint-disable-next-line no-script-url
    ['has an unsafe link', 'javascript:alert(1)'],
  ])('offers nothing to open when the payee %s', (_, url) => {
    render(
      <TestProviders>
        <PayeeAutocomplete
          {...defaultProps}
          payees={[{ ...makePayee('Amazon'), url }]}
          type="single"
          value="amazon-id"
          onSelect={vi.fn()}
        />
      </TestProviders>,
    );

    expect(screen.queryByRole('button', { name: /^Open/ })).toBeNull();
  });

  test('favorites get sorted alphabetically', async () => {
    const autocomplete = renderPayeeAutocomplete();
    await clickAutocomplete(autocomplete);

    expect(
      [
        ...screen.getByTestId('autocomplete').querySelectorAll(PAYEE_SELECTOR),
      ].map(e => e.getAttribute('data-testid')),
    ).toStrictEqual([
      'Alice-payee-item',
      'Bob-payee-item',
      'This guy on the side of the road-payee-item',
    ]);
  });

  test('favorites are listed in their own section above other payees', async () => {
    //Note that the payees list assumes the payees are already sorted
    const payees = [
      makePayee('Alice', { favorite: true }),
      makePayee('Bob'),
      makePayee('Eve', { favorite: true }),
      makePayee('Bruce', { favorite: true }),
      makePayee('Carol'),
    ];
    const autocomplete = renderPayeeAutocomplete({ payees });
    await clickAutocomplete(autocomplete);

    expect(extractPayeesAndHeaderNames(screen)).toStrictEqual([
      'Favorite payees',
      'Alice',
      'Bruce',
      'Eve',
      'Payees',
      'Bob',
      'Carol',
    ]);
  });

  test('list with no favorites shows just the payees list', async () => {
    //Note that the payees list assumes the payees are already sorted
    const payees = [
      makePayee('Alice'),
      makePayee('Bob'),
      makePayee('Eve'),
      makePayee('Natasha'),
      makePayee('Steve'),
    ];
    const expectedPayeeOrder = ['Alice', 'Bob', 'Eve', 'Natasha', 'Steve'];
    const autocomplete = renderPayeeAutocomplete({ payees });
    await clickAutocomplete(autocomplete);

    expect(
      [
        ...screen
          .getByTestId('autocomplete')
          .querySelectorAll('[data-testid][role=option]'),
      ]
        .map(e => e.getAttribute('data-testid'))
        .flatMap(firstOrIncorrect),
    ).toStrictEqual(expectedPayeeOrder);
    expect(
      [
        ...screen
          .getByTestId('autocomplete')
          .querySelectorAll('[data-testid$="-item-group"]'),
      ]
        .map(e => e.getAttribute('data-testid'))
        .flatMap(firstOrIncorrect),
    ).toStrictEqual(['Payees']);
  });

  function useCounts(counts: Record<string, number>) {
    initLiveReads(null, name => ({
      data: name === 'payees-get-usage' ? counts : [],
      dependencies: [],
    }));
  }

  function drawnPayees() {
    return [
      ...screen
        .getByTestId('autocomplete')
        .querySelectorAll(ALL_PAYEE_ITEMS_SELECTOR),
    ]
      .map(e => e.getAttribute('data-testid'))
      .flatMap(firstOrIncorrect);
  }

  test('ranks equally good matches by recent use', async () => {
    useCounts({ 'ameren-id': 12 });
    const payees = [makePayee('Amazon'), makePayee('Ameren')];
    const autocomplete = renderPayeeAutocomplete({ payees });
    await clickAutocomplete(autocomplete);

    await userEvent.type(autocomplete.querySelector('input')!, 'am');
    await waitForAutocomplete();

    expect(drawnPayees()).toStrictEqual(['Ameren', 'Amazon']);
  });

  test('lists the most used payees first with nothing typed', async () => {
    useCounts({ 'zed-id': 5, 'mia-id': 2 });
    const payees = [makePayee('Abe'), makePayee('Mia'), makePayee('Zed')];
    const autocomplete = renderPayeeAutocomplete({ payees });
    await clickAutocomplete(autocomplete);

    expect(drawnPayees()).toStrictEqual(['Zed', 'Mia', 'Abe']);
  });

  test('ranks an exact payee match above a longer tied substring match', async () => {
    // Payees are already alpha-sorted, so 'AAA Google' is listed first;
    // a stable sort on a tied fzf score would otherwise leave it ahead of
    // the exact 'Google' match.
    const payees = [makePayee('AAA Google'), makePayee('Google')];
    const autocomplete = renderPayeeAutocomplete({ payees });
    await clickAutocomplete(autocomplete);

    const input = autocomplete.querySelector('input')!;
    await userEvent.type(input, 'Google');
    await waitForAutocomplete();

    expect(
      [
        ...screen
          .getByTestId('autocomplete')
          .querySelectorAll(ALL_PAYEE_ITEMS_SELECTOR),
      ]
        .map(e => e.getAttribute('data-testid'))
        .flatMap(firstOrIncorrect),
    ).toStrictEqual(['Google', 'AAA Google']);
  });
});

describe('PayeeAutocomplete escape', () => {
  test('keeps showing the chosen payee after escaping a search and leaving', async () => {
    const onSelect = vi.fn();
    render(
      <TestProviders>
        <button type="button">Elsewhere</button>
        <PayeeAutocomplete
          {...defaultProps}
          type="single"
          value="bob-id"
          embedded={false}
          onSelect={onSelect}
        />
      </TestProviders>,
    );
    const input = screen.getByRole<HTMLInputElement>('textbox');
    expect(input.value).toBe('Bob');

    await userEvent.click(input);
    await userEvent.clear(input);
    await userEvent.type(input, 'Ali');
    await userEvent.keyboard('{Escape}');
    expect(input.value).toBe('Bob');

    await userEvent.click(screen.getByRole('button', { name: 'Elsewhere' }));
    await waitForAutocomplete();
    expect(input.value).toBe('Bob');
    expect(onSelect).not.toHaveBeenCalled();
  });
});

describe('PayeeAutocomplete keyboard highlight', () => {
  // A transfer payee comes first in `payees` but the list draws it last, in
  // its own section, so list order and drawn order differ.
  const transferPayee: PayeeEntity = {
    id: 'transfer-id',
    name: 'Test',
    favorite: false,
    transfer_acct: accounts[0].id,
  };
  const testA = makePayee('Test A');
  const testB = makePayee('Test B');

  test.each([
    [1, 'Test A-payee-item', testA.id],
    [2, 'Test B-payee-item', testB.id],
    [3, 'Test-payee-item', transferPayee.id],
  ])(
    'ArrowDown %i time(s) then Tab takes the highlighted row',
    async (arrowDowns, row, id) => {
      const onUpdate = vi.fn();
      render(
        <TestProviders>
          <PayeeAutocomplete
            type="single"
            value={testB.id}
            embedded={false}
            payees={[transferPayee, testA, testB]}
            accounts={accounts}
            onUpdate={onUpdate}
            onSelect={vi.fn()}
          />
        </TestProviders>,
      );

      await userEvent.click(screen.getByRole('textbox'));
      for (let i = 0; i < arrowDowns; i++) {
        await userEvent.keyboard('{ArrowDown}');
      }
      const highlighted = document
        .querySelector('[data-highlighted]')
        ?.getAttribute('data-testid');
      await userEvent.keyboard('{Tab}');
      await waitForAutocomplete();

      // A table saves the value last reported through onUpdate on Tab.
      expect(highlighted).toBe(row);
      expect(onUpdate.mock.calls.at(-1)?.[0]).toBe(id);
    },
  );
});

describe('PayeeAutocomplete typing then Tab', () => {
  test('takes the highlighted row when a favorite is drawn above the best match', async () => {
    // Typing "Test" ranks "Test" above "Test X", but the favorite "Test X"
    // is drawn first and so is the highlighted row.
    const favorite = makePayee('Test X', { favorite: true });
    const plain = makePayee('Test');
    const onUpdate = vi.fn();
    render(
      <TestProviders>
        <PayeeAutocomplete
          type="single"
          value={null}
          embedded={false}
          payees={[plain, favorite]}
          accounts={accounts}
          onUpdate={onUpdate}
          onSelect={vi.fn()}
        />
      </TestProviders>,
    );

    await userEvent.click(screen.getByRole('textbox'));
    await userEvent.keyboard('Test');
    const highlighted = document
      .querySelector('[data-highlighted]')
      ?.getAttribute('data-testid');
    await userEvent.keyboard('{Tab}');
    await waitForAutocomplete();

    expect(highlighted).toBe('Test X-payee-item');
    expect(onUpdate.mock.calls.at(-1)?.[0]).toBe(favorite.id);
  });
});
