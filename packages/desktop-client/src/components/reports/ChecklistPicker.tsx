import { useState } from 'react';
import type { ReactNode } from 'react';
import { Dialog, DialogTrigger } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { SvgDelete } from '@actual-app/components/icons/v0';
import { SvgCheveronDown } from '@actual-app/components/icons/v1';
import { Input } from '@actual-app/components/input';
import { Popover } from '@actual-app/components/popover';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { Checkbox } from '#components/forms';

type ChecklistItem = {
  id: string;
  name: string;
  /** Shown at the right of the item, like a balance */
  note?: ReactNode;
  /** Shown but can't be toggled here, like a choice made elsewhere */
  disabled?: boolean;
  /** Set in under the item above it, like a category under its group */
  indent?: boolean;
};

type ChecklistPickerProps = {
  id: string;
  /** What the button shows for the current choice */
  summary: string;
  /** A line above the items explaining the choice */
  description: string;
  items: readonly ChecklistItem[];
  checked: ReadonlySet<string>;
  onToggle: (id: string) => void;
  /**
   * Labels a box that narrows the items by name, for long lists; without
   * one there's no box. A long list also shows what's checked above it, each
   * with a button to uncheck it, so picks aren't lost far down the list.
   */
  searchLabel?: string;
  /**
   * What the picked list above shows, when it's fewer than are checked, like
   * a group without each of its categories; all that's checked by default
   */
  picked?: ReadonlySet<string>;
};

/** A button opening a list of checkboxes, for picking what a report counts. */
export function ChecklistPicker({
  id,
  summary,
  description,
  items,
  checked,
  onToggle,
  searchLabel,
  picked: pickedIds = checked,
}: ChecklistPickerProps) {
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const shown = needle
    ? items.filter(item => item.name.toLowerCase().includes(needle))
    : items;
  const picked = searchLabel
    ? items.filter(item => pickedIds.has(item.id) && !item.disabled)
    : [];

  return (
    <DialogTrigger
      onOpenChange={isOpen => {
        if (isOpen) {
          setSearch('');
        }
      }}
    >
      <Button id={id} style={{ gap: 6, justifyContent: 'space-between' }}>
        {summary}
        <SvgCheveronDown width={9} height={9} aria-hidden />
      </Button>
      <Popover placement="bottom end" style={{ width: 300 }}>
        <Dialog aria-label={description}>
          <View style={{ padding: '10px 12px', gap: 8 }}>
            <Text style={{ fontSize: 12, color: theme.pageTextLight }}>
              {description}
            </Text>
            {picked.length > 0 && (
              <View
                aria-label="Picked"
                role="group"
                style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}
              >
                {picked.map(item => (
                  <View
                    key={item.id}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'center',
                      maxWidth: '100%',
                      backgroundColor: theme.pillBackground,
                      borderRadius: 4,
                    }}
                  >
                    <Text
                      title={item.name}
                      style={{
                        fontSize: 12,
                        padding: '3px 0 3px 5px',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.name}
                    </Text>
                    <Button
                      variant="bare"
                      aria-label={`Remove ${item.name}`}
                      onPress={() => onToggle(item.id)}
                      style={{ padding: 4, flexShrink: 0 }}
                    >
                      <SvgDelete width={8} height={8} aria-hidden />
                    </Button>
                  </View>
                ))}
              </View>
            )}
            {searchLabel && items.length > 0 && (
              <Input
                aria-label={searchLabel}
                placeholder="Search"
                value={search}
                onChangeValue={setSearch}
                autoFocus
              />
            )}
            {shown.length === 0 && (
              <Text style={{ fontSize: 13, color: theme.pageTextLight }}>
                {items.length === 0 ? 'Nothing to pick.' : 'No matches.'}
              </Text>
            )}
            <View style={{ gap: 8, maxHeight: 320, overflowY: 'auto' }}>
              {shown.map(item => (
                <label
                  key={item.id}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 12,
                    fontSize: 13,
                    paddingLeft: item.indent ? 21 : 0,
                    cursor: item.disabled ? 'default' : 'pointer',
                    color: item.disabled ? theme.pageTextLight : undefined,
                  }}
                >
                  <span
                    style={{ display: 'flex', alignItems: 'center', flex: 1 }}
                  >
                    <Checkbox
                      checked={checked.has(item.id)}
                      disabled={item.disabled}
                      onChange={() => onToggle(item.id)}
                    />
                    {item.name}
                  </span>
                  {item.note}
                </label>
              ))}
            </View>
          </View>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
