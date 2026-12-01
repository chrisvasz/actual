import type { ReactNode } from 'react';

import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

type PolicyFieldProps = {
  label: string;
  /** Show the value in the larger type the policy's headline figures use */
  large?: boolean;
  /** The value; a dash stands in when there's none */
  children: ReactNode;
};

/** One labelled value on a policy's details */
export function PolicyField({ label, large, children }: PolicyFieldProps) {
  return (
    <View style={{ minWidth: 0 }}>
      <Text style={{ fontSize: 12, color: theme.pageTextLight }}>{label}</Text>
      <Text
        style={{
          ...(large && { fontSize: 18, fontWeight: 600 }),
          ...(children == null && { color: theme.pageTextLight }),
        }}
      >
        {children ?? '—'}
      </Text>
    </View>
  );
}
