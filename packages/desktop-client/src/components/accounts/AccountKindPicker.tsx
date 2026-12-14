import { Label, Radio, RadioGroup } from 'react-aria-components';

import { theme } from '@actual-app/components/theme';
import type { AccountKind } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

// A radio's value can't be empty, so a standard account goes by this one
const STANDARD = 'standard';

const KIND_TILES: Array<{
  kind: AccountKind | '';
  label: string;
  summary: string;
}> = [
  { kind: '', label: 'Standard', summary: 'Banks, cards, cash' },
  { kind: 'loan', label: 'Loan', summary: 'Payoff date' },
  { kind: 'mortgage', label: 'Mortgage', summary: 'Payoff date and equity' },
  { kind: 'hsa', label: 'HSA', summary: 'Contribution limit' },
  { kind: 'investment', label: 'Investment', summary: 'Balance projection' },
  { kind: '401k', label: '401(k)', summary: 'Limit and projection' },
];

const tileClassName = ({
  isSelected,
  isFocusVisible,
}: {
  isSelected: boolean;
  isFocusVisible: boolean;
}) =>
  css({
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    padding: '8px 10px',
    borderRadius: 4,
    cursor: 'pointer',
    backgroundColor: theme.buttonNormalBackground,
    border: `1px solid ${theme.buttonNormalBorder}`,
    // The selected ring is drawn inside the border, so picking a tile doesn't
    // shift the grid
    boxShadow: isSelected
      ? `inset 0 0 0 1px ${theme.buttonPrimaryBackground}`
      : undefined,
    borderColor: isSelected
      ? theme.buttonPrimaryBackground
      : theme.buttonNormalBorder,
    outline: isFocusVisible
      ? `2px solid ${theme.formInputBorderSelected}`
      : 'none',
    outlineOffset: 1,
    '&:hover': {
      backgroundColor: theme.buttonNormalBackgroundHover,
    },
  });

type AccountKindPickerProps = {
  value: AccountKind | '';
  onChange: (kind: AccountKind | '') => void;
};

/** Picks what kind of account it is, as a grid of tiles */
export function AccountKindPicker({ value, onChange }: AccountKindPickerProps) {
  return (
    <RadioGroup
      value={value || STANDARD}
      onChange={next =>
        onChange(
          KIND_TILES.find(tile => (tile.kind || STANDARD) === next)?.kind ?? '',
        )
      }
      className={css({ display: 'flex', flexDirection: 'column', gap: 4 })}
    >
      <Label style={{ fontSize: 12, color: theme.pageTextLight }}>Type</Label>
      <div
        className={css({
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))',
          gap: 8,
        })}
      >
        {KIND_TILES.map(tile => (
          <Radio
            key={tile.kind || STANDARD}
            value={tile.kind || STANDARD}
            aria-label={tile.label}
            className={tileClassName}
          >
            <span
              style={{ fontSize: 13, fontWeight: 500, color: theme.pageText }}
            >
              {tile.label}
            </span>
            <span style={{ fontSize: 12, color: theme.pageTextLight }}>
              {tile.summary}
            </span>
          </Radio>
        ))}
      </div>
    </RadioGroup>
  );
}
