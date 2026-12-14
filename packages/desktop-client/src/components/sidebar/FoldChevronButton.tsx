import { Button } from 'react-aria-components';

import { radius, spacing } from '@actual-app/components/tokens';
import { css } from '@emotion/css';

import { CollapseChevron } from './CollapseChevron';
import { foldChevronHang, foldChevronSize } from './styles';

type FoldChevronButtonProps = {
  isOpen: boolean;
  name: string;
};

// The leading fold chevron of an account group heading. Its `chevron` slot
// lets the tree fold the row. It takes the heading's text color.
export function FoldChevronButton({ isOpen, name }: FoldChevronButtonProps) {
  return (
    <Button
      slot="chevron"
      aria-label={isOpen ? `Fold ${name}` : `Unfold ${name}`}
      className={css({
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        flexShrink: 0,
        // A bigger click target than the glyph, without moving the name
        // after it. The glyph hangs into the row's left padding, so it
        // takes up `foldChevronSlot` of the row. It sits above a heading's
        // stretched link.
        position: 'relative',
        zIndex: 1,
        padding: spacing.xs,
        marginBlock: -spacing.xs,
        marginLeft: -spacing.xs - foldChevronHang,
        marginRight: -spacing.xs,
        border: 'none',
        background: 'none',
        color: 'inherit',
        cursor: 'pointer',
        outline: 'none',
        borderRadius: radius.sm,
      })}
    >
      <CollapseChevron
        isOpen={isOpen}
        size={foldChevronSize}
        color="currentColor"
      />
    </Button>
  );
}
