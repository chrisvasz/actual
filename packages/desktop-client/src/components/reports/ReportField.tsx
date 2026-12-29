import type { CSSProperties, ReactNode } from 'react';

import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

export const reportFieldLabelStyle = {
  fontSize: 12,
  color: theme.pageTextLight,
} satisfies CSSProperties;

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
      <label htmlFor={htmlFor} style={reportFieldLabelStyle}>
        {label}
      </label>
      {children}
    </View>
  );
}
