import React, { Fragment } from 'react';
import type {
  ComponentProps,
  ComponentPropsWithoutRef,
  CSSProperties,
  ReactElement,
} from 'react';

import { TextOneLine } from '@actual-app/components/text-one-line';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { AccountGroupEntity } from '@actual-app/core/types/models';
import { css, cx } from '@emotion/css';

import { Autocomplete } from './Autocomplete';

export const NEW_ACCOUNT_GROUP_ID = 'new';

type AccountGroupAutocompleteItem = Pick<AccountGroupEntity, 'id' | 'name'>;

function filterGroupSuggestions(
  suggestions: AccountGroupAutocompleteItem[],
  value: string,
  allowCreate: boolean,
): AccountGroupAutocompleteItem[] {
  const trimmed = value.trim().toLowerCase();
  // An exact match first, then names starting with the text, then the rest,
  // so Enter on a typed name picks that group. The sort is stable, so each
  // tier keeps the groups' own order.
  const rank = (name: string) =>
    name === trimmed ? 0 : name.startsWith(trimmed) ? 1 : 2;
  const matches = suggestions
    .filter(suggestion => suggestion.name.toLowerCase().includes(trimmed))
    .sort((a, b) => rank(a.name.toLowerCase()) - rank(b.name.toLowerCase()));
  const hasExactMatch = matches.some(
    suggestion => suggestion.name.toLowerCase() === trimmed,
  );
  if (!allowCreate || trimmed === '' || hasExactMatch) {
    return matches;
  }
  return [...matches, { id: NEW_ACCOUNT_GROUP_ID, name: value.trim() }];
}

type AccountGroupListProps = {
  items: AccountGroupAutocompleteItem[];
  getItemProps?: (arg: {
    item: AccountGroupAutocompleteItem;
  }) => Partial<ComponentProps<typeof View>>;
  highlightedIndex: number;
  embedded?: boolean;
  renderAccountGroupItem?: (
    props: ComponentPropsWithoutRef<typeof AccountGroupItem>,
  ) => ReactElement<typeof AccountGroupItem>;
};

function AccountGroupList({
  items,
  getItemProps,
  highlightedIndex,
  embedded,
  renderAccountGroupItem = defaultRenderAccountGroupItem,
}: AccountGroupListProps) {
  return (
    <View>
      <View
        style={{
          overflowY: 'auto',
          willChange: 'transform',
          padding: '5px 0',
          ...(!embedded && { maxHeight: 175 }),
        }}
      >
        {items.map((item, index) => (
          <Fragment key={item.id}>
            {renderAccountGroupItem({
              ...(getItemProps ? getItemProps({ item }) : {}),
              item,
              highlighted: highlightedIndex === index,
              embedded,
            })}
          </Fragment>
        ))}
      </View>
    </View>
  );
}

type AccountGroupAutocompleteProps = Omit<
  Extract<
    ComponentProps<typeof Autocomplete<AccountGroupAutocompleteItem>>,
    { type?: 'single' | never }
  >,
  'suggestions' | 'renderItems'
> & {
  groups: AccountGroupAutocompleteItem[];
  /** Offers a "Create" row for a typed name that matches no group */
  allowCreate?: boolean;
  renderAccountGroupItem?: (
    props: ComponentPropsWithoutRef<typeof AccountGroupItem>,
  ) => ReactElement<typeof AccountGroupItem>;
};

export function AccountGroupAutocomplete({
  groups,
  allowCreate = true,
  embedded,
  renderAccountGroupItem,
  ...props
}: AccountGroupAutocompleteProps) {
  return (
    <Autocomplete
      strict
      highlightFirst
      embedded={embedded}
      suggestions={groups}
      filterSuggestions={(suggestions, value) =>
        filterGroupSuggestions(suggestions, value, allowCreate)
      }
      renderItems={(items, getItemProps, highlightedIndex) => (
        <AccountGroupList
          items={items}
          getItemProps={getItemProps}
          highlightedIndex={highlightedIndex}
          embedded={embedded}
          renderAccountGroupItem={renderAccountGroupItem}
        />
      )}
      {...props}
    />
  );
}

type AccountGroupItemProps = {
  item: AccountGroupAutocompleteItem;
  className?: string;
  style?: CSSProperties;
  highlighted?: boolean;
  embedded?: boolean;
};

function AccountGroupItem({
  item,
  className,
  style,
  highlighted,
  embedded,
  ...props
}: AccountGroupItemProps) {
  const isCreateRow = item.id === NEW_ACCOUNT_GROUP_ID;

  return (
    <button
      type="button"
      style={style}
      className={cx(
        className,
        css({
          backgroundColor: highlighted
            ? theme.menuAutoCompleteBackgroundHover
            : 'transparent',
          color: highlighted
            ? theme.menuAutoCompleteItemTextHover
            : isCreateRow
              ? theme.noticeTextMenu
              : theme.menuAutoCompleteItemText,
          fontWeight: isCreateRow ? 500 : undefined,
          padding: 4,
          paddingLeft: 20,
          borderRadius: embedded ? 4 : 0,
          border: 'none',
          font: 'inherit',
        }),
      )}
      data-testid={`${item.name}-account-group-item`}
      data-highlighted={highlighted || undefined}
      {...props}
    >
      <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
        <TextOneLine>
          {isCreateRow ? `+ ${`Create "${item.name}"`}` : item.name}
        </TextOneLine>
      </View>
    </button>
  );
}

function defaultRenderAccountGroupItem(
  props: ComponentPropsWithoutRef<typeof AccountGroupItem>,
): ReactElement<typeof AccountGroupItem> {
  return <AccountGroupItem {...props} />;
}
