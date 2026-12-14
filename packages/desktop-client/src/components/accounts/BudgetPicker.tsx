import { Radio, RadioGroup } from 'react-aria-components';

import { theme } from '@actual-app/components/theme';
import { css } from '@emotion/css';

const segmentClassName = ({
  isSelected,
  isFocusVisible,
}: {
  isSelected: boolean;
  isFocusVisible: boolean;
}) =>
  css({
    padding: '5px 12px',
    fontSize: 13,
    cursor: 'pointer',
    color: isSelected ? theme.buttonPrimaryText : theme.buttonNormalText,
    backgroundColor: isSelected
      ? theme.buttonPrimaryBackground
      : theme.buttonNormalBackground,
    outline: isFocusVisible
      ? `2px solid ${theme.formInputBorderSelected}`
      : 'none',
    outlineOffset: -2,
    '&:hover': {
      backgroundColor: isSelected
        ? theme.buttonPrimaryBackgroundHover
        : theme.buttonNormalBackgroundHover,
    },
  });

/** Picks whether a new account is on or off budget */
export function BudgetPicker({
  offBudget,
  onChange,
}: {
  offBudget: boolean;
  onChange: (offBudget: boolean) => void;
}) {
  return (
    <RadioGroup
      aria-label="Budget"
      orientation="horizontal"
      value={offBudget ? 'off' : 'on'}
      onChange={value => onChange(value === 'off')}
      className={css({
        display: 'flex',
        alignSelf: 'flex-start',
        border: `1px solid ${theme.buttonNormalBorder}`,
        borderRadius: 4,
        overflow: 'hidden',
      })}
    >
      <Radio value="on" className={segmentClassName}>
        On budget
      </Radio>
      <Radio value="off" className={segmentClassName}>
        Off budget
      </Radio>
    </RadioGroup>
  );
}
