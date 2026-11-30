import type { ReactNode } from 'react';

import { styles } from '@actual-app/components/styles';

type SentenceFieldProps = {
  /** Names the control for screen readers; the sentence around it shows it */
  label: string;
  /** The id of the control the label names */
  htmlFor: string;
  children: ReactNode;
};

/** A control set inline in a sentence, like "at a [6%] return". */
export function SentenceField({
  label,
  htmlFor,
  children,
}: SentenceFieldProps) {
  return (
    <span
      style={{
        display: 'inline-block',
        verticalAlign: 'baseline',
      }}
    >
      <label htmlFor={htmlFor} style={styles.visuallyHidden}>
        {label}
      </label>
      {children}
    </span>
  );
}
