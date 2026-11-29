import type { ReactNode } from 'react';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

type ReportStatProps = {
  label: string;
  children: ReactNode;
  /** A line under the value */
  note?: ReactNode;
};

/** A labeled figure in a report's row of key numbers. */
export function ReportStat({ label, children, note }: ReportStatProps) {
  return (
    <View style={{ gap: 2, minWidth: 140 }}>
      <Text style={{ fontSize: 12, color: theme.pageTextSubdued }}>
        {label}
      </Text>
      <View style={{ fontSize: 17, fontWeight: 600 }}>{children}</View>
      {note && (
        <Text style={{ fontSize: 12, color: theme.pageTextSubdued }}>
          {note}
        </Text>
      )}
    </View>
  );
}
