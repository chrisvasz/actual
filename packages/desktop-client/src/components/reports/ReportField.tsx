import type { ReactNode } from 'react';

import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

type ReportFieldProps = {
  label: string;
  /** The id of the control the label names */
  htmlFor: string;
  children: ReactNode;
};

/** A report control with a small label above it. */
export function ReportField({ label, htmlFor, children }: ReportFieldProps) {
  return (
    <View style={{ gap: 4 }}>
      <label
        htmlFor={htmlFor}
        style={{ fontSize: 12, color: theme.pageTextSubdued }}
      >
        {label}
      </label>
      {children}
    </View>
  );
}
