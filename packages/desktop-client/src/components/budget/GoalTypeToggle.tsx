import React from 'react';

import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { CategoryGoalType } from '@actual-app/core/types/models';
import { css } from '@emotion/css';

type GoalTypeToggleProps = {
  name: string;
  value: CategoryGoalType;
  onChange: (value: CategoryGoalType) => void;
};

/**
 * The goal popover's type picker: a segmented control over native radios, so
 * it keeps radio semantics and arrow-key navigation.
 */
export function GoalTypeToggle({ name, value, onChange }: GoalTypeToggleProps) {
  return (
    <View
      role="radiogroup"
      aria-label="Goal type"
      style={{
        flexDirection: 'row',
        border: `1px solid ${theme.formInputBorder}`,
        borderRadius: 4,
        overflow: 'hidden',
      }}
    >
      {GOAL_TYPES.map(({ type, label }) => (
        <label key={type} className={segmentClassName}>
          <input
            type="radio"
            name={name}
            checked={value === type}
            onChange={() => onChange(type)}
          />
          {label}
        </label>
      ))}
    </View>
  );
}

const GOAL_TYPES: Array<{ type: CategoryGoalType; label: string }> = [
  { type: 'budgeted', label: 'Monthly budget' },
  { type: 'balance', label: 'Balance' },
];

const segmentClassName = css({
  flex: 1,
  position: 'relative',
  padding: '4px 8px',
  textAlign: 'center',
  fontSize: 13,
  cursor: 'pointer',
  color: theme.pageText,
  backgroundColor: theme.tableBackground,
  '& + &': { borderLeft: `1px solid ${theme.formInputBorder}` },
  '&:hover': { backgroundColor: theme.tableRowBackgroundHover },
  '& input': {
    position: 'absolute',
    opacity: 0,
    width: 0,
    height: 0,
    margin: 0,
  },
  '&:has(input:checked)': {
    backgroundColor: theme.buttonPrimaryBackground,
    color: theme.buttonPrimaryText,
  },
  '&:has(input:focus-visible)': {
    outline: `2px solid ${theme.formInputBorderSelected}`,
    outlineOffset: -2,
  },
});
