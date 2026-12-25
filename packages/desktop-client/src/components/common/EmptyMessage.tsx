import type { ReactNode } from 'react';

import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

type EmptyMessageProps = {
  children: ReactNode;
};

/** Shown in place of a table's rows when it has none. */
export function EmptyMessage({ children }: EmptyMessageProps) {
  return (
    <View
      style={{
        ...styles.smallText,
        textAlign: 'center',
        color: theme.pageTextSubdued,
        fontStyle: 'italic',
        marginTop: 15,
      }}
    >
      {children}
    </View>
  );
}
