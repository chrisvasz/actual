import type { ComponentProps, ReactNode } from 'react';

import { Button } from '@actual-app/components/button';

import {
  headerIconButtonClass,
  revealOnHoverAttr,
} from './headerIconButtonStyle';

type HeaderIconButtonProps = {
  label: string;
  revealOnHover?: boolean;
  onPress: ComponentProps<typeof Button>['onPress'];
  children: ReactNode;
};

export function HeaderIconButton({
  label,
  revealOnHover,
  onPress,
  children,
}: HeaderIconButtonProps) {
  return (
    <Button
      variant="bare"
      aria-label={label}
      onPress={onPress}
      {...(revealOnHover && { [revealOnHoverAttr]: true })}
      className={headerIconButtonClass}
    >
      {children}
    </Button>
  );
}
