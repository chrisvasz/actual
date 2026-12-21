import type { ReactNode } from 'react';
import { Button } from 'react-aria-components';

import { spacing } from '@actual-app/components/tokens';
import { css } from '@emotion/css';

import { CollapseChevron } from './CollapseChevron';
import { foldChevronSize } from './styles';

type FoldChevronButtonProps = {
  isOpen: boolean;
  name: string;
  children: ReactNode;
};

// An account group heading's name with its fold chevron after it. The whole
// thing is the tree's `chevron` slot, so a click on the name or the chevron
// folds the group, while the rest of the row still opens it. It takes the
// heading's text color.
export function FoldChevronButton({
  isOpen,
  name,
  children,
}: FoldChevronButtonProps) {
  return (
    <Button
      slot="chevron"
      aria-label={isOpen ? `Fold ${name}` : `Unfold ${name}`}
      className={css({
        display: 'flex',
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xxs,
        minWidth: 0,
        // Fills the row's height, so the click target matches the row
        // without moving anything around it.
        paddingBlock: spacing.xs,
        marginBlock: -spacing.xs,
        paddingInline: 0,
        border: 'none',
        background: 'none',
        color: 'inherit',
        font: 'inherit',
        cursor: 'pointer',
        outline: 'none',
        textAlign: 'left',
        // Underlines the name on hover, to set the fold target apart from
        // the rest of the row, which opens the group.
        '&[data-hovered] > :first-child': { textDecoration: 'underline' },
      })}
    >
      {children}
      <CollapseChevron
        isOpen={isOpen}
        size={foldChevronSize}
        color="currentColor"
      />
    </Button>
  );
}
