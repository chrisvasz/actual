import { useState } from 'react';
import type { ReactNode } from 'react';
import { Dialog, DialogTrigger } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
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
   * one there's no box
   */
  searchLabel?: string;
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
}: ChecklistPickerProps) {
  const [search, setSearch] = useState('');
  const needle = search.trim().toLowerCase();
  const shown = needle
    ? items.filter(item => item.name.toLowerCase().includes(needle))
    : items;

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
