import { useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { Button } from '@actual-app/components/button';
import { SvgCheveronDown } from '@actual-app/components/icons/v1';
import { Menu } from '@actual-app/components/menu';
import { Popover } from '@actual-app/components/popover';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import { reportFieldLabelStyle } from './ReportField';

type ReportSelectFieldProps<Value extends string> = {
  options: ReadonlyArray<readonly [Value, string]>;
  value: Value;
  onChange: (value: Value) => void;
  /** The control; it needs its own `aria-label`, since a button can't label it */
  children: ReactNode;
};

/**
 * A `ReportField` whose label is also a menu that changes what the control
 * means. It looks like any other label, with a chevron after it.
 */
export function ReportSelectField<Value extends string>({
  options,
  value,
  onChange,
  children,
}: ReportSelectFieldProps<Value>) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [isOpen, setIsOpen] = useState(false);

  return (
    <View style={{ gap: 4 }}>
      <Button
        ref={triggerRef}
        variant="bare"
        aria-haspopup="menu"
        aria-expanded={isOpen}
        onPress={() => setIsOpen(true)}
        className={css({
          ...reportFieldLabelStyle,
          alignSelf: 'flex-start',
          gap: 3,
          padding: 0,
          lineHeight: 'inherit',
          '&[data-hovered], &[data-pressed]': {
            backgroundColor: 'transparent',
            color: theme.pageText,
          },
        })}
      >
        {options.find(([key]) => key === value)?.[1]}
        <SvgCheveronDown width={9} height={9} aria-hidden />
      </Button>
      <Popover
        triggerRef={triggerRef}
        placement="bottom start"
        isOpen={isOpen}
        onOpenChange={() => setIsOpen(false)}
      >
        <Menu
          items={options.map(([name, text]) => ({ name, text }))}
          onMenuSelect={selected => {
            onChange(selected);
            setIsOpen(false);
          }}
          getItemStyle={item =>
            item.name === value ? { fontWeight: 'bold' } : {}
          }
        />
      </Popover>
      {children}
    </View>
  );
}
