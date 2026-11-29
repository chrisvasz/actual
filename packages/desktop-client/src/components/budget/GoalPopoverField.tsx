import React from 'react';
import type { ReactNode } from 'react';

import { styles } from '@actual-app/components/styles';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

type GoalPopoverFieldProps = {
  label: string;
  children: ReactNode;
};

/** A small caption over one of the goal popover's controls. */
export function GoalPopoverField({ label, children }: GoalPopoverFieldProps) {
  return (
    <View style={{ gap: 4 }}>
      <Text
        style={{
          ...styles.smallText,
          fontWeight: 500,
          color: theme.pageText,
        }}
      >
        {label}
      </Text>
      {children}
    </View>
  );
}
