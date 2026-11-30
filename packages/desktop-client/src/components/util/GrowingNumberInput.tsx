import { useRef, useState } from 'react';
import type { CSSProperties } from 'react';

import { Input } from '@actual-app/components/input';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';

import { useFormat } from '#hooks/useFormat';

type GrowingNumberInputProps = {
  id: string;
  /**
   * In integer cents for an amount, shown as whole dollars; the number
   * itself otherwise. Null shows the placeholder.
   */
  value: number | null;
  /** An amount of money, or a plain number like a percentage or a year */
  type: 'amount' | 'number';
  /** Text set just after the input, like "%", so editing never strips it */
  suffix?: string;
  placeholder?: string;
  /** The input is never narrower than this text */
  minWidthText?: string;
  /** Called on blur or Enter with what's typed, or null when it's cleared */
  onUpdate: (value: number | null) => void;
  style?: CSSProperties;
};

const textStyle: CSSProperties = {
  ...styles.tnum,
  fontSize: 'inherit',
  fontFamily: 'inherit',
  lineHeight: 'inherit',
  gridArea: '1 / 1',
};

// Same box as the input's: its padding and border around the digits
const boxStyle: CSSProperties = {
  padding: '0 4px',
  border: '1px solid transparent',
  boxSizing: 'border-box',
};

/**
 * A number input exactly as wide as its text, amounts in whole dollars, (but never narrower than
 * `minWidthText`): hidden copies of the text size a grid cell the input
 * fills, as the reconciliation's amount does.
 */
export function GrowingNumberInput({
  id,
  value,
  type,
  suffix,
  placeholder,
  minWidthText = '0',
  onUpdate,
  style,
}: GrowingNumberInputProps) {
  const format = useFormat();
  const shown =
    value == null
      ? ''
      : type === 'amount'
        ? format(value, 'financial-no-decimals')
        : String(value);
  // What's typed while the input has focus, null while it shows `value`
  const [typed, setTyped] = useState<string | null>(null);
  const text = typed ?? shown;
  // Escape leaves the value as it was, though blurring still follows it
  const isCancelled = useRef(false);

  const commit = () => {
    // Focusing and leaving without a change writes nothing
    if (typed == null || isCancelled.current || typed === shown) {
      isCancelled.current = false;
      setTyped(null);
      return;
    }
    setTyped(null);
    const trimmed = typed.trim();
    if (trimmed === '') {
      onUpdate(null);
      return;
    }
    if (type === 'amount') {
      const cents = format.fromEdit(trimmed, null);
      if (cents != null) {
        // Whole dollars only
        onUpdate(Math.round(Math.abs(cents) / 100) * 100);
      }
      return;
    }
    // A comma reads as a decimal point, for number formats that use one;
    // a minus sign is dropped, since none of these can be negative
    const number = parseFloat(trimmed.replace(',', '.').replace(/[^\d.]/g, ''));
    if (!isNaN(number)) {
      onUpdate(number);
    }
  };

  return (
    <span style={{ display: 'inline-flex', alignItems: 'baseline', ...style }}>
      <span style={{ display: 'inline-grid' }}>
        {[text || placeholder || '', minWidthText].map((sizer, i) => (
          <span
            key={i}
            aria-hidden
            style={{
              ...textStyle,
              ...boxStyle,
              visibility: 'hidden',
              whiteSpace: 'pre',
            }}
          >
            {sizer}
          </span>
        ))}
        <Input
          id={id}
          value={text}
          // Both take a decimal point, like a 0.25% fee
          inputMode="decimal"
          placeholder={placeholder}
          // Drop the browser's default ~20 character width so the sizers
          // alone decide how wide the input is
          size={1}
          onChangeValue={setTyped}
          onFocus={e => {
            setTyped(shown);
            e.currentTarget.select();
          }}
          onUpdate={commit}
          onEnter={(_, e) => e.currentTarget.blur()}
          onEscape={(_, e) => {
            isCancelled.current = true;
            e.currentTarget.blur();
          }}
          // No inline border: the default input class supplies it, and its
          // focus state could not recolor an inline one
          style={{
            ...textStyle,
            padding: boxStyle.padding,
            boxSizing: 'border-box',
            color: 'inherit',
            width: '100%',
            minWidth: 0,
            textAlign: 'center',
          }}
        />
      </span>
      {suffix && (
        <span style={{ marginLeft: 1, color: theme.pageText }}>{suffix}</span>
      )}
    </span>
  );
}
