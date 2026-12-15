import type { ReactNode } from 'react';

import { Button } from '@actual-app/components/button';
import { theme } from '@actual-app/components/theme';

type ReportLinkProps = {
  onPress: () => void;
  children: ReactNode;
};

/** Inline text that takes the reader to another report */
export function ReportLink({ onPress, children }: ReportLinkProps) {
  return (
    <Button
      variant="bare"
      onPress={onPress}
      style={{
        display: 'inline',
        alignSelf: 'flex-start',
        padding: 0,
        fontSize: 'inherit',
        color: theme.pageTextLink,
        textDecoration: 'underline',
        backgroundColor: 'transparent',
      }}
    >
      {children}
    </Button>
  );
}
