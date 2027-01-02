// @ts-strict-ignore
import React, { Fragment, useMemo, useState } from 'react';
import type {
  ComponentProps,
  ComponentPropsWithoutRef,
  ComponentType,
  CSSProperties,
  ReactElement,
  ReactNode,
  SVGProps,
} from 'react';

import { Button } from '@actual-app/components/button';
import { SvgAdd, SvgBookmark } from '@actual-app/components/icons/v1';
import { SvgExternalLink } from '@actual-app/components/icons/v2';
import { Text } from '@actual-app/components/text';
import { TextOneLine } from '@actual-app/components/text-one-line';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { getNormalisedString } from '@actual-app/core/shared/normalisation';
import { toWebUrl, webUrlHost } from '@actual-app/core/shared/web-url';
import type { AccountEntity, PayeeEntity } from '@actual-app/core/types/models';
import { css, cx } from '@emotion/css';

import { useAccounts } from '#hooks/useAccounts';
import { usePayees } from '#hooks/usePayees';
import { usePayeeUsage } from '#hooks/usePayeeUsage';
import { pushModal } from '#modals/modalsSlice';
import { getActivePayees, useCreatePayee } from '#payees';
import { useDispatch } from '#redux';

import { Autocomplete, AutocompleteFooter } from './Autocomplete';
import { ItemHeader } from './ItemHeader';
import { rankPayeeMatches, sortPayeesByUsage } from './rankPayeeMatches';

type PayeeAutocompleteItem = PayeeEntity & PayeeItemType;

function getPayeeSuggestions(payees: PayeeEntity[]): PayeeAutocompleteItem[] {
  const favoritePayees: PayeeAutocompleteItem[] = payees
    .filter(p => p.favorite)
    .map(p => {
      return { ...p, itemType: determineItemType(p, true) };
    })
    .sort((a, b) => a.name.localeCompare(b.name));

  const otherPayees: PayeeAutocompleteItem[] = payees
    .filter(p => !p.favorite)
    .map(p => {
      return { ...p, itemType: determineItemType(p, false) };
    });

  return favoritePayees.concat(otherPayees);
}

function filterActivePayees<T extends PayeeEntity>(
  payees: T[],
  accounts: AccountEntity[],
): T[] {
  return accounts ? getActivePayees(payees, accounts) : payees;
}

function filterTransferPayees<T extends PayeeEntity>(payees: T[]): T[] {
  return payees.filter(payee => !!payee.transfer_acct);
}

function makeNew(id, rawPayee) {
  if (id === 'new' && !rawPayee.startsWith('new:')) {
    return 'new:' + rawPayee;
  }
  return id;
}

// Convert the fully resolved new value into the 'new' id that can be
// looked up in the suggestions
function stripNew(value) {
  if (typeof value === 'string' && value.startsWith('new:')) {
    return 'new';
  }
  return value;
}

type PayeeListProps = {
  items: (PayeeAutocompleteItem & PayeeItemType)[];
  getItemProps: (arg: {
    item: PayeeAutocompleteItem;
  }) => ComponentProps<typeof View>;
  highlightedIndex: number;
  embedded: boolean;
  inputValue: string;
  renderCreatePayeeButton?: (
    props: ComponentPropsWithoutRef<typeof CreatePayeeButton>,
  ) => ReactNode;
  renderPayeeItemGroupHeader?: (
    props: ComponentPropsWithoutRef<typeof ItemHeader>,
  ) => ReactNode;
  renderPayeeItem?: (
    props: ComponentPropsWithoutRef<typeof PayeeItem>,
  ) => ReactNode;
  footer: ReactNode;
};

type ItemTypes = 'account' | 'payee' | 'favorite_payee';
type PayeeItemType = {
  itemType: ItemTypes;
};

function determineItemType(item: PayeeEntity, isFavorite: boolean): ItemTypes {
  if (item.transfer_acct) {
    return 'account';
  }
  if (isFavorite) {
    return 'favorite_payee';
  } else {
    return 'payee';
  }
}

const DRAWN_ORDER: Record<ItemTypes | 'new', number> = {
  new: 0,
  favorite_payee: 1,
  payee: 2,
  account: 3,
};

// PayeeList draws its items in groups (create, favorites, payees, transfers),
// and the highlighted index counts drawn rows. Return the suggestions in that
// same order so every lookup by index (Tab, Enter, the highlight) agrees.
// The sort is stable, so each group keeps its match ranking.
function inDrawnOrder(items: PayeeAutocompleteItem[]) {
  return [...items].sort(
    (a, b) =>
      DRAWN_ORDER[a.id === 'new' ? 'new' : a.itemType] -
      DRAWN_ORDER[b.id === 'new' ? 'new' : b.itemType],
  );
}

function PayeeList({
  items,
  getItemProps,
  highlightedIndex,
  embedded,
  inputValue,
  renderCreatePayeeButton = defaultRenderCreatePayeeButton,
  renderPayeeItemGroupHeader = defaultRenderPayeeItemGroupHeader,
  renderPayeeItem = defaultRenderPayeeItem,
  footer,
}: PayeeListProps) {
  // If the "new payee" item exists, create it as a special-cased item
  // with the value of the input so it always shows whatever the user
  // entered

  const { newPayee, favoritePayees, payees, transferPayees } = useMemo(() => {
    // Items arrive in drawn order (see inDrawnOrder), so an item's position
    // is the highlighted index Downshift gives its row.
    type IndexedItem = PayeeAutocompleteItem & { highlightedIndex: number };
    const result = {
      newPayee: null as IndexedItem | null,
      favoritePayees: [] as IndexedItem[],
      payees: [] as IndexedItem[],
      transferPayees: [] as IndexedItem[],
    };
    items.forEach((item, highlightedIndex) => {
      const indexed = { ...item, highlightedIndex };
      if (item.id === 'new') {
        result.newPayee = indexed;
      } else if (item.itemType === 'favorite_payee') {
        result.favoritePayees.push(indexed);
      } else if (item.itemType === 'payee') {
        result.payees.push(indexed);
      } else if (item.itemType === 'account') {
        result.transferPayees.push(indexed);
      }
    });
    return result;
  }, [items]);

  // We limit the number of payees shown to 100.
  // So we show a hint that more are available via search.
  const showSearchForMore = items.length >= 100;

  return (
    <View>
      <View
        style={{
          overflow: 'auto',
          padding: '5px 0',
          ...(!embedded && { maxHeight: 175 }),
        }}
      >
        {newPayee &&
          renderCreatePayeeButton({
            ...(getItemProps ? getItemProps({ item: newPayee }) : {}),
            payeeName: inputValue,
            highlighted: newPayee.highlightedIndex === highlightedIndex,
            embedded,
          })}

        {favoritePayees.length > 0 &&
          renderPayeeItemGroupHeader({ title: 'Favorite payees' })}
        {favoritePayees.map(item => (
          <Fragment key={item.id}>
            {renderPayeeItem({
              ...(getItemProps ? getItemProps({ item }) : {}),
              item,
              highlighted: highlightedIndex === item.highlightedIndex,
              embedded,
            })}
          </Fragment>
        ))}

        {payees.length > 0 && renderPayeeItemGroupHeader({ title: 'Payees' })}
        {payees.map(item => (
          <Fragment key={item.id}>
            {renderPayeeItem({
              ...(getItemProps ? getItemProps({ item }) : {}),
              item,
              highlighted: highlightedIndex === item.highlightedIndex,
              embedded,
            })}
          </Fragment>
        ))}

        {transferPayees.length > 0 &&
          renderPayeeItemGroupHeader({ title: 'Transfer to/from' })}
        {transferPayees.map(item => (
          <Fragment key={item.id}>
            {renderPayeeItem({
              ...(getItemProps ? getItemProps({ item }) : {}),
              item,
              highlighted: highlightedIndex === item.highlightedIndex,
              embedded,
            })}
          </Fragment>
        ))}

        {showSearchForMore && (
          <div
            style={{
              fontSize: 11,
              padding: 5,
              color: theme.pageTextLight,
              textAlign: 'center',
            }}
          >
            More payees are available, search to find them
          </div>
        )}
      </View>
      {footer}
    </View>
  );
}

export type PayeeAutocompleteProps = ComponentProps<
  typeof Autocomplete<PayeeAutocompleteItem>
> & {
  showInactivePayees?: boolean;
  showMakeTransfer?: boolean;
  showManagePayees?: boolean;
  /** Offer to create a payee from what's typed */
  showCreatePayee?: boolean;
  embedded?: boolean;
  onManagePayees?: () => void;
  renderCreatePayeeButton?: (
    props: ComponentPropsWithoutRef<typeof CreatePayeeButton>,
  ) => ReactElement<typeof CreatePayeeButton>;
  renderPayeeItemGroupHeader?: (
    props: ComponentPropsWithoutRef<typeof ItemHeader>,
  ) => ReactElement<typeof ItemHeader>;
  renderPayeeItem?: (
    props: ComponentPropsWithoutRef<typeof PayeeItem>,
  ) => ReactElement<typeof PayeeItem>;
  accounts?: AccountEntity[];
  payees?: PayeeEntity[];
  /** The raw payee name from the bank import, shown in the footer for reference. */
  importedPayee?: string;
  /**
   * Sets the payee picked in the Identify payee dialog, which is offered only
   * when this is given. The dialog outlives this autocomplete, so this must
   * not depend on it staying open.
   */
  onSelectIdentifiedPayee?: (payeeId: PayeeEntity['id']) => void;
};

export function PayeeAutocomplete({
  value,
  inputProps,
  showInactivePayees = false,
  showMakeTransfer = true,
  showManagePayees = false,
  showCreatePayee = true,
  clearOnBlur = true,
  closeOnBlur,
  embedded,
  onUpdate,
  onSelect,
  onManagePayees,
  renderCreatePayeeButton = defaultRenderCreatePayeeButton,
  renderPayeeItemGroupHeader = defaultRenderPayeeItemGroupHeader,
  renderPayeeItem = defaultRenderPayeeItem,
  accounts,
  payees,
  importedPayee,
  onSelectIdentifiedPayee,
  ...props
}: PayeeAutocompleteProps) {
  const dispatch = useDispatch();
  const retrievedPayees = usePayees();
  if (!payees) {
    payees = retrievedPayees;
  }
  const createPayee = useCreatePayee();

  // The picked payee's web page, offered in the footer
  const payeeUrl =
    typeof value === 'string'
      ? toWebUrl(payees.find(payee => payee.id === value)?.url)
      : null;

  const cachedAccounts = useAccounts();
  if (!accounts) {
    accounts = cachedAccounts;
  }

  const [focusTransferPayees, setFocusTransferPayees] = useState(false);
  const [rawPayee, setRawPayee] = useState('');
  const hasPayeeInput = !!rawPayee;
  const payeeSuggestions: PayeeAutocompleteItem[] = useMemo(() => {
    const suggestions = getPayeeSuggestions(payees);

    let filteredSuggestions: PayeeAutocompleteItem[] = [...suggestions];

    if (!showInactivePayees) {
      filteredSuggestions = filterActivePayees(filteredSuggestions, accounts);
    }

    if (focusTransferPayees) {
      filteredSuggestions = filterTransferPayees(filteredSuggestions);
    }

    if (!hasPayeeInput || !showCreatePayee) {
      return filteredSuggestions;
    }

    return [
      { id: 'new', favorite: false, name: '' } as PayeeAutocompleteItem,
      ...filteredSuggestions,
    ];
  }, [
    payees,
    focusTransferPayees,
    accounts,
    hasPayeeInput,
    showInactivePayees,
    showCreatePayee,
  ]);

  async function handleSelect(idOrIds, rawInputValue) {
    if (!clearOnBlur) {
      onSelect?.(makeNew(idOrIds, rawInputValue), rawInputValue);
    } else {
      const create = payeeName => createPayee({ name: payeeName });

      if (Array.isArray(idOrIds)) {
        idOrIds = await Promise.all(
          idOrIds.map(v => (v === 'new' ? create(rawInputValue) : v)),
        );
      } else {
        if (idOrIds === 'new') {
          idOrIds = await create(rawInputValue);
        }
      }
      // A payee that failed to save was reported as a notification
      if ([idOrIds].flat().some(id => id === undefined)) {
        return;
      }
      onSelect?.(idOrIds, rawInputValue);
    }
  }

  const [payeeFieldFocused, setPayeeFieldFocused] = useState(false);
  // Rank by recent use only while the field is being edited; an embedded
  // list is shown only while picking a payee
  const usage = usePayeeUsage(embedded || payeeFieldFocused);

  const filterSuggestions = (
    suggestions: PayeeAutocompleteItem[],
    value: string,
  ) => {
    // Separate the 'new' sentinel from real payees
    const newItem = suggestions.find(s => s.id === 'new');
    const realSuggestions = suggestions.filter(s => s.id !== 'new');

    let filtered: PayeeAutocompleteItem[];
    if (!value) {
      filtered = sortPayeesByUsage(realSuggestions, usage).slice(0, 100);
    } else {
      filtered = rankPayeeMatches(realSuggestions, value, usage);
    }

    // Re-prepend 'new' when the user has typed something
    const showNew = newItem && value && value !== '' && !focusTransferPayees;
    const results = showNew ? [newItem, ...filtered] : filtered;

    if (results.length >= 2 && results[0].id === 'new') {
      const firstFiltered = results[1];
      if (
        getNormalisedString(firstFiltered.name) ===
          getNormalisedString(value) &&
        !firstFiltered.transfer_acct
      ) {
        // Exact match found, remove the 'Create payee' option.
        return inDrawnOrder(results.slice(1));
      }
    }
    return inDrawnOrder(results);
  };

  return (
    <Autocomplete
      key={focusTransferPayees ? 'transfers' : 'all'}
      strict
      embedded={embedded}
      value={stripNew(value)}
      suggestions={payeeSuggestions}
      clearOnBlur={clearOnBlur}
      closeOnBlur={closeOnBlur}
      itemToString={item => {
        if (!item) {
          return '';
        } else if (item.id === 'new') {
          return rawPayee;
        }
        return item.name;
      }}
      focused={payeeFieldFocused}
      inputProps={{
        ...inputProps,
        autoCapitalize: 'words',
        onBlur: () => {
          setRawPayee('');
          setPayeeFieldFocused(false);
        },
        'aria-label': 'Payee',
        onFocus: () => setPayeeFieldFocused(true),
        onChangeValue: setRawPayee,
      }}
      onUpdate={(id, inputValue) => onUpdate?.(id, makeNew(id, inputValue))}
      onSelect={handleSelect}
      getHighlightedIndex={suggestions => {
        if (suggestions.length === 0) {
          return null;
        } else if (suggestions[0].id === 'new') {
          // Highlight the first payee since the create payee option is at index 0.
          return suggestions.length > 1 ? 1 : 0;
        }
        return 0;
      }}
      filterSuggestions={filterSuggestions}
      renderItems={(items, getItemProps, highlightedIndex, inputValue) => (
        <PayeeList
          items={items}
          getItemProps={getItemProps}
          highlightedIndex={highlightedIndex}
          inputValue={inputValue}
          embedded={embedded}
          renderCreatePayeeButton={renderCreatePayeeButton}
          renderPayeeItemGroupHeader={renderPayeeItemGroupHeader}
          renderPayeeItem={renderPayeeItem}
          footer={
            <AutocompleteFooter
              embedded={embedded}
              show={
                showMakeTransfer ||
                showManagePayees ||
                !!importedPayee ||
                !!payeeUrl
              }
            >
              {payeeUrl && (
                <Button
                  variant="menu"
                  style={
                    (showMakeTransfer || showManagePayees) && {
                      marginBottom: 5,
                    }
                  }
                  onPress={() => window.Actual.openURLInBrowser(payeeUrl)}
                >
                  <TextOneLine>Open {webUrlHost(payeeUrl)}</TextOneLine>
                  <SvgExternalLink
                    aria-hidden
                    style={{
                      width: 10,
                      height: 10,
                      flexShrink: 0,
                      marginLeft: 5,
                    }}
                  />
                </Button>
              )}
              {showMakeTransfer && (
                <Button
                  variant={focusTransferPayees ? 'menuSelected' : 'menu'}
                  style={showManagePayees && { marginBottom: 5 }}
                  onPress={() => {
                    onUpdate?.(null, null);
                    setFocusTransferPayees(!focusTransferPayees);
                  }}
                >
                  Make transfer
                </Button>
              )}
              {showManagePayees && (
                <Button variant="menu" onPress={() => onManagePayees()}>
                  Manage payees
                </Button>
              )}
              {importedPayee && (
                <ImportedPayeeFooterItem
                  importedPayee={importedPayee}
                  hasButtonsAbove={
                    showMakeTransfer || showManagePayees || !!payeeUrl
                  }
                  onIdentify={
                    onSelectIdentifiedPayee &&
                    (() =>
                      dispatch(
                        pushModal({
                          modal: {
                            name: 'identify-payee',
                            options: {
                              importedPayee,
                              onSelect: onSelectIdentifiedPayee,
                            },
                          },
                        }),
                      ))
                  }
                />
              )}
            </AutocompleteFooter>
          }
        />
      )}
      {...props}
    />
  );
}

type ImportedPayeeFooterItemProps = {
  importedPayee: string;
  hasButtonsAbove: boolean;
  onIdentify?: () => void;
};

function ImportedPayeeFooterItem({
  importedPayee,
  hasButtonsAbove,
  onIdentify,
}: ImportedPayeeFooterItemProps) {
  return (
    <View
      style={{
        ...(hasButtonsAbove && { marginTop: 4 }),
        padding: '0 2px',
        lineHeight: 1.3,
      }}
    >
      <View
        style={{
          flexDirection: 'row',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <Text
          style={{
            fontSize: 11,
            color: theme.menuAutoCompleteTextHeader,
          }}
        >
          Imported payee
        </Text>
        {onIdentify && (
          <Button
            variant="bare"
            style={{
              fontSize: 11,
              padding: '0 4px',
              color: theme.menuAutoCompleteText,
              textDecoration: 'underline',
            }}
            onPress={onIdentify}
          >
            Identify
          </Button>
        )}
      </View>
      <Text
        style={{
          fontSize: 12,
          color: theme.menuAutoCompleteText,
          overflowWrap: 'anywhere',
        }}
      >
        {importedPayee}
      </Text>
    </View>
  );
}

type CreatePayeeButtonProps = {
  Icon?: ComponentType<SVGProps<SVGElement>>;
  payeeName: string;
  highlighted?: boolean;
  embedded?: boolean;
  style?: CSSProperties;
};

function CreatePayeeButton({
  Icon,
  payeeName,
  highlighted,
  embedded,
  style,
  ...props
}: CreatePayeeButtonProps) {
  const iconSize = 8;

  return (
    <View
      data-testid="create-payee-button"
      style={{
        display: 'block',
        flex: '1 0',
        color: highlighted
          ? theme.menuAutoCompleteTextHover
          : theme.noticeTextMenu,
        borderRadius: embedded ? 4 : 0,
        fontSize: 11,
        fontWeight: 500,
        padding: '6px 9px',
        backgroundColor: highlighted
          ? theme.menuAutoCompleteBackgroundHover
          : 'transparent',
        ':active': {
          backgroundColor: 'rgba(100, 100, 100, .25)',
        },
        ...style,
      }}
      {...props}
    >
      {Icon ? (
        <Icon style={{ marginRight: 5, display: 'inline-block' }} />
      ) : (
        <SvgAdd
          width={iconSize}
          height={iconSize}
          style={{ marginRight: 5, display: 'inline-block' }}
        />
      )}
      Create payee "{payeeName}"
    </View>
  );
}

function defaultRenderCreatePayeeButton(
  props: ComponentPropsWithoutRef<typeof CreatePayeeButton>,
): ReactElement<typeof CreatePayeeButton> {
  return <CreatePayeeButton {...props} />;
}

function defaultRenderPayeeItemGroupHeader(
  props: ComponentPropsWithoutRef<typeof ItemHeader>,
): ReactElement<typeof ItemHeader> {
  return <ItemHeader {...props} type="payee" />;
}

type PayeeItemProps = {
  item: PayeeAutocompleteItem;
  className?: string;
  style?: CSSProperties;
  highlighted?: boolean;
  embedded?: boolean;
};

function PayeeItem({
  item,
  className,
  highlighted,
  embedded,
  ...props
}: PayeeItemProps) {
  const iconSize = 8;
  let paddingLeftOverFromIcon = 20;
  let itemIcon = undefined;
  if (item.favorite) {
    itemIcon = (
      <SvgBookmark
        width={iconSize}
        height={iconSize}
        style={{ marginRight: 5, display: 'inline-block' }}
      />
    );
    paddingLeftOverFromIcon -= iconSize + 5;
  }
  return (
    <button
      type="button"
      // Downshift calls `setTimeout(..., 250)` in the `onMouseMove`
      // event handler they set on this element. When this code runs
      // in WebKit on touch-enabled devices, taps on this element end
      // up not triggering the `onClick` event (and therefore delaying
      // response to user input) until after the `setTimeout` callback
      // finishes executing. This is caused by content observation code
      // that implements various strategies to prevent the user from
      // accidentally clicking content that changed as a result of code
      // run in the `onMouseMove` event.
      //
      // Long story short, we don't want any delay here between the user
      // tapping and the resulting action being performed. It turns out
      // there's some "fast path" logic that can be triggered in various
      // ways to force WebKit to bail on the content observation process.
      // One of those ways is setting `role="button"` (or a number of
      // other aria roles) on the element. Now we use a semantic button
      // element instead which provides the same fast path behavior.
      //
      // ref:
      // * https://github.com/WebKit/WebKit/blob/447d90b0c52b2951a69df78f06bb5e6b10262f4b/LayoutTests/fast/events/touch/ios/content-observation/400ms-hover-intent.html
      // * https://github.com/WebKit/WebKit/blob/58956cf59ba01267644b5e8fe766efa7aa6f0c5c/Source/WebCore/page/ios/ContentChangeObserver.cpp
      // * https://github.com/WebKit/WebKit/blob/58956cf59ba01267644b5e8fe766efa7aa6f0c5c/Source/WebKit/WebProcess/WebPage/ios/WebPageIOS.mm#L783
      className={cx(
        className,
        css({
          backgroundColor: highlighted
            ? theme.menuAutoCompleteBackgroundHover
            : 'transparent',
          color: highlighted
            ? theme.menuAutoCompleteItemTextHover
            : theme.menuAutoCompleteItemText,
          borderRadius: embedded ? 4 : 0,
          padding: 4,
          paddingLeft: paddingLeftOverFromIcon,
          border: 'none',
          font: 'inherit',
          textAlign: 'left',
        }),
      )}
      data-testid={`${item.name}-payee-item`}
      data-highlighted={highlighted || undefined}
      {...props}
    >
      <TextOneLine>
        {itemIcon}
        {item.name}
      </TextOneLine>
    </button>
  );
}

function defaultRenderPayeeItem(
  props: ComponentPropsWithoutRef<typeof PayeeItem>,
): ReactElement<typeof PayeeItem> {
  return <PayeeItem {...props} />;
}
