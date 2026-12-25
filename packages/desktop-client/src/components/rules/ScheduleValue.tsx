import React, { useMemo } from 'react';

import { AnimatedLoading } from '@actual-app/components/icons/AnimatedLoading';
import { View } from '@actual-app/components/view';
import { q } from '@actual-app/core/shared/query';
import type { ScheduleEntity } from '@actual-app/core/types/models';

import { useDateFormat } from '#hooks/useDateFormat';
import { usePayeesById } from '#hooks/usePayees';
import { useSchedules } from '#hooks/useSchedules';
import { describeSchedule } from '#util/schedule';

import { Value } from './Value';

type ScheduleValueProps = {
  value: ScheduleEntity['id'];
};

export function ScheduleValue({ value }: ScheduleValueProps) {
  const byId = usePayeesById();
  const dateFormat = useDateFormat() || 'MM/dd/yyyy';
  const schedulesQuery = useMemo(() => q('schedules').select('*'), []);
  const { schedules = [], isLoading } = useSchedules({ query: schedulesQuery });

  if (isLoading) {
    return (
      <View aria-label="Loading…" style={{ display: 'inline-flex' }}>
        <AnimatedLoading width={10} height={10} />
      </View>
    );
  }

  const schedule = schedules.find(item => item.id === value);
  const display = schedule
    ? describeSchedule(schedule, byId.get(schedule._payee), dateFormat)
    : '(deleted)';

  return <Value value={display} field="notes" valueIsRaw />;
}
