import { Select } from '@actual-app/components/select';
import * as monthUtils from '@actual-app/core/shared/months';

import { useLocale } from '#hooks/useLocale';

type GoalTargetMonthSelectProps = {
  // '' means no target month
  value: string;
  onChange: (value: string) => void;
  // The goal's saved target month, offered even once it has passed
  savedTargetMonth: string | null | undefined;
};

/**
 * The goal popover's "Reach it by" month picker. Its own component so the
 * five years of formatted months are only built while the popover is open,
 * not on every render of each category's goal chip.
 */
export function GoalTargetMonthSelect({
  value,
  onChange,
  savedTargetMonth,
}: GoalTargetMonthSelectProps) {
  const locale = useLocale();

  // The next five years of months, plus the saved target if it's passed
  const currentMonth = monthUtils.currentMonth();
  const targetMonths = monthUtils.rangeInclusive(
    currentMonth,
    monthUtils.addMonths(currentMonth, 60),
  );
  if (savedTargetMonth && !targetMonths.includes(savedTargetMonth)) {
    targetMonths.unshift(savedTargetMonth);
  }
  const options: Array<readonly [string, string]> = [
    ['', 'No target date'],
    ...targetMonths.map(
      month => [month, monthUtils.format(month, 'MMMM yyyy', locale)] as const,
    ),
  ];

  return (
    <Select
      value={value}
      options={options}
      onChange={onChange}
      popoverStyle={{ maxHeight: 240 }}
    />
  );
}
