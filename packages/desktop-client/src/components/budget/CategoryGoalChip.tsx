import React, { useRef, useState } from 'react';

import { Button } from '@actual-app/components/button';
import { baseInputStyle, Input } from '@actual-app/components/input';
import { Popover } from '@actual-app/components/popover';
import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';
import type {
  CategoryEntity,
  CategoryGoalType,
} from '@actual-app/core/types/models';
import { css } from '@emotion/css';

import { useUpdateCategory } from '#budget/mutations';
import { FinancialText } from '#components/FinancialText';
import { useFormat } from '#hooks/useFormat';
import { useLocale } from '#hooks/useLocale';

import { GoalPopoverField } from './GoalPopoverField';
import {
  formatGoalAmount,
  formatTargetMonth,
  getGoalType,
} from './goalProgress';
import { GoalTargetMonthSelect } from './GoalTargetMonthSelect';
import { GoalTypeToggle } from './GoalTypeToggle';

type CategoryGoalChipProps = {
  category: CategoryEntity;
};

export function CategoryGoalChip({ category }: CategoryGoalChipProps) {
  const format = useFormat();
  const triggerRef = useRef(null);
  const [isOpen, setIsOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [typeDraft, setTypeDraft] = useState<CategoryGoalType>('balance');
  // '' means no target month
  const [targetDraft, setTargetDraft] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const updateCategory = useUpdateCategory();

  const goal = category.goal_amount ?? null;
  const hasGoal = goal != null;
  const note = category.goal_note ?? null;
  const locale = useLocale();
  const goalType = getGoalType(category);
  const targetMonth =
    goalType === 'balance' ? category.goal_target_month : null;

  function getLabel(amount: number) {
    const formatted = formatGoalAmount(format, amount);
    if (goalType === 'budgeted') {
      return `${formatted}/mo`;
    }
    if (targetMonth) {
      return `${formatted} by ${formatTargetMonth(targetMonth, locale)}`;
    }
    return formatted;
  }

  function open() {
    setDraft(hasGoal ? format.forEdit(goal) : '');
    setTypeDraft(goalType);
    setTargetDraft(category.goal_target_month ?? '');
    setNoteDraft(note ?? '');
    setIsOpen(true);
  }

  function save(value: string) {
    const parsed = value.trim() === '' ? null : format.fromEdit(value, null);
    const next = parsed != null && parsed > 0 ? parsed : null;
    const nextType = next == null ? null : typeDraft;
    const nextTarget =
      nextType === 'balance' && targetDraft ? targetDraft : null;
    // A note belongs to a goal, so clearing the goal clears it too
    const nextNote = next == null ? null : noteDraft.trim() || null;
    setIsOpen(false);
    if (
      next !== goal ||
      nextType !== (category.goal_type ?? null) ||
      nextTarget !== (category.goal_target_month ?? null) ||
      nextNote !== note
    ) {
      void updateCategory({
        category: {
          ...category,
          goal_amount: next,
          goal_type: nextType,
          goal_target_month: nextTarget,
          goal_note: nextNote,
        },
      });
    }
  }

  return (
    <View style={{ flexShrink: 0 }}>
      <Tooltip
        content={<Text style={{ whiteSpace: 'pre-wrap' }}>{note}</Text>}
        placement="bottom start"
        style={{ ...styles.tooltip, maxWidth: 260 }}
        triggerProps={{ isDisabled: !note || isOpen }}
      >
        <Button
          ref={triggerRef}
          variant="bare"
          aria-label={hasGoal ? 'Edit goal' : 'Set goal'}
          className={hasGoal || isOpen ? undefined : 'hover-visible'}
          onPress={open}
          style={{
            padding: '0 6px',
            marginRight: 2,
            height: 16,
            borderRadius: 8,
            fontSize: 11,
            lineHeight: '16px',
            ...(hasGoal
              ? {
                  backgroundColor: theme.budgetGoalChipBackground,
                  color: theme.budgetGoalChipText,
                }
              : {
                  color: theme.pageTextLight,
                  boxShadow: `inset 0 0 0 1px ${theme.tableBorder}`,
                }),
          }}
        >
          {hasGoal ? (
            <FinancialText style={styles.tnum}>{getLabel(goal)}</FinancialText>
          ) : (
            'Goal'
          )}
        </Button>
      </Tooltip>

      <Popover
        triggerRef={triggerRef}
        isOpen={isOpen}
        onOpenChange={() => save(draft)}
        placement="bottom start"
        style={{ padding: 12, width: 260 }}
      >
        <View style={{ gap: 12 }}>
          <Text style={{ ...styles.mediumText, fontWeight: 600 }}>
            {hasGoal ? 'Edit goal' : 'Set a goal'}
            <Text style={{ fontWeight: 400, color: theme.pageTextLight }}>
              {' '}
              for {category.name}
            </Text>
          </Text>

          <GoalPopoverField label="Type">
            <GoalTypeToggle
              name={`goal-type-${category.id}`}
              value={typeDraft}
              onChange={setTypeDraft}
            />
            <Text style={{ ...styles.smallText, color: theme.pageTextLight }}>
              {typeDraft === 'budgeted'
                ? 'Budget this much every month.'
                : 'Build the balance up to this amount.'}
            </Text>
          </GoalPopoverField>

          <GoalPopoverField
            label={typeDraft === 'budgeted' ? 'Amount per month' : 'Amount'}
          >
            <Input
              autoFocus
              aria-label="Goal amount"
              value={draft}
              placeholder="No goal"
              onChangeValue={setDraft}
              onEnter={value => save(value)}
              style={styles.tnum}
            />
          </GoalPopoverField>

          {typeDraft === 'balance' && (
            <GoalPopoverField label="Reach it by">
              <GoalTargetMonthSelect
                value={targetDraft}
                onChange={setTargetDraft}
                savedTargetMonth={category.goal_target_month}
              />
            </GoalPopoverField>
          )}

          <GoalPopoverField label="Note">
            <textarea
              aria-label="Goal note"
              className={noteClassName}
              value={noteDraft}
              rows={3}
              placeholder="What's it for?"
              onChange={e => setNoteDraft(e.target.value)}
              onKeyDown={e => {
                // Plain Enter adds a line; Cmd/Ctrl+Enter saves like the amount
                if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
                  e.preventDefault();
                  save(draft);
                }
              }}
            />
          </GoalPopoverField>

          <View
            style={{
              flexDirection: 'row',
              justifyContent: 'space-between',
              alignItems: 'center',
              marginTop: 2,
            }}
          >
            {hasGoal ? (
              <Button
                variant="bare"
                onPress={() => save('')}
                style={{ color: theme.errorText, padding: '4px 6px' }}
              >
                Remove goal
              </Button>
            ) : (
              <View />
            )}
            <Button variant="primary" onPress={() => save(draft)}>
              Save
            </Button>
          </View>
        </View>
      </Popover>
    </View>
  );
}

const noteClassName = css({
  ...baseInputStyle,
  ...styles.smallText,
  fontFamily: 'inherit',
  resize: 'vertical',
  minHeight: 48,
  '::placeholder': { color: theme.formInputTextPlaceholder },
  ':focus': {
    border: '1px solid ' + theme.formInputBorderSelected,
    boxShadow: '0 1px 1px ' + theme.formInputShadowSelected,
  },
});
