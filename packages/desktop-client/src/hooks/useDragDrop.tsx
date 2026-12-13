import {
  createContext,
  useContext,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from 'react';
import type { Context, RefObject } from 'react';
import {
  useDrag as useReactAriaDrag,
  useDrop as useReactAriaDrop,
} from 'react-aria';
import type {
  DragPreviewRenderer,
  DropPosition,
  DropResult,
  TextDropItem,
} from 'react-aria';

import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

// ===========================================================================
// Drag and drop in desktop-client
// ===========================================================================
//
// All drag and drop runs on react-aria. There are two layers:
//
// 1. react-aria-components `useDragAndDrop`, for lists built on a collection
//    component (GridList, Tree):
//    - Sidebar account tree (sidebar/useAccountTreeDragAndDrop.tsx)
//    - Reports index
//    - TransactionTableColumnsModal.tsx
//
// 2. This module, a thin layer over react-aria's low-level `useDrag` /
//    `useDrop` for custom tables that aren't collection components:
//    - Desktop budget table: ExpenseCategory.tsx, ExpenseGroup.tsx and
//      IncomeCategory.tsx drag and drop rows; BudgetCategories.tsx owns the
//      drag state and the DropHighlightPosContext.
//    - Transactions: TransactionsTable.tsx (rows), TransactionList.tsx
//      (isValidBoundaryDrop).
//
// On top of react-aria, this module adds:
// - Two-phase drag start ('start-preview', then 'start' on the next tick) so
//   a row can style itself as the drag image before it dims in place
// - Drop position ('before' / 'after') from the cursor's half of the target
// - Long hover via react-aria's onDropActivate
// - DropHighlight, the line drawn where an item will land
//
// Moving a table onto a react-aria-components collection would replace these
// with `useDragAndDrop` (onReorder, renderDropIndicator, renderDragPreview).
//
// ===========================================================================

// ============================================================
// Types
// ============================================================

// Re-exported from react-aria for convenience
export type { DropPosition };

/**
 * Check if a drop at a date boundary is valid.
 * A boundary drop is valid when the adjacent transaction has the same date as the dragged transaction.
 *
 * @param dropPos - The drop position relative to the target ('before' or 'after')
 * @param targetDate - The date of the transaction being dropped onto
 * @param draggedDate - The date of the transaction being dragged
 * @param neighborDate - The date of the adjacent transaction in the drop direction, or null if none
 * @param isAscending - Whether the list is sorted in ascending order (oldest first)
 * @returns True if the drop is valid at this boundary position
 */
export function isValidBoundaryDrop(
  dropPos: DropPosition,
  targetDate: string,
  draggedDate: string,
  neighborDate: string | null,
  isAscending: boolean,
): boolean {
  if (!neighborDate || neighborDate !== draggedDate) {
    return false;
  }

  if (isAscending) {
    // Ascending: older at top, newer at bottom
    // Valid: drop 'before' later-dated, or 'after' earlier-dated
    return (
      (dropPos === 'before' && targetDate > draggedDate) ||
      (dropPos === 'after' && targetDate < draggedDate)
    );
  }
  // Descending (default): newer at top, older at bottom
  // Valid: drop 'before' earlier-dated, or 'after' later-dated
  return (
    (dropPos === 'before' && targetDate < draggedDate) ||
    (dropPos === 'after' && targetDate > draggedDate)
  );
}

/**
 * Represents the current state of a drag operation. 'start-preview' fires
 * during the native dragstart, before the browser captures the drag image;
 * 'start' follows on the next tick.
 */
export type DragState<T> = {
  state: 'start-preview' | 'start' | 'end';
  type?: string;
  item?: T;
  preview?: boolean;
};

export type OnDragChangeCallback<T> = (
  drag: DragState<T>,
) => Promise<void> | void;

export type OnDropCallback = (
  id: string,
  dropPos: DropPosition,
  targetId: string,
) => Promise<void> | void;

/**
 * Called by react-aria's onDropActivate after a drag hovers the target for
 * ~800ms.
 */
export type OnLongHoverCallback = () => Promise<void> | void;

// ============================================================
// useDrag
// ============================================================

export type UseDragArgs<T> = {
  item?: T;
  type: string;
  canDrag: boolean;
  onDragChange?: OnDragChangeCallback<T>;
  /** Custom drag image. Without it the browser snapshots the dragged element. */
  preview?: RefObject<DragPreviewRenderer | null>;
  /**
   * Leave out react-aria's keyboard and screen-reader drag start (Enter, or a
   * virtual click, on the dragged element). Set it when the element holds its
   * own clickable controls, so activating one doesn't also start a drag.
   */
  hasDragButton?: boolean;
};

/**
 * Low-level drag hook for custom components. Spread `dragProps` on the
 * element to drag.
 */
export function useDrag<T extends { id: string }>({
  item,
  type,
  canDrag,
  onDragChange,
  preview,
  hasDragButton,
}: UseDragArgs<T>) {
  const _onDragChange = useRef(onDragChange);
  const dragRef = useRef<HTMLDivElement>(null);
  const dragStartTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null,
  );

  useLayoutEffect(() => {
    _onDragChange.current = onDragChange;
  });

  useEffect(() => {
    return () => {
      if (dragStartTimeoutRef.current) {
        clearTimeout(dragStartTimeoutRef.current);
        dragStartTimeoutRef.current = null;
      }
    };
  }, []);

  const { dragProps, isDragging } = useReactAriaDrag({
    isDisabled: !canDrag,
    preview,
    hasDragButton,
    getItems() {
      return [
        {
          [type]: JSON.stringify(item),
          'text/plain': item?.id ?? '',
        },
      ];
    },
    onDragStart() {
      void _onDragChange.current?.({ state: 'start-preview', type, item });
      // Clear any pending timeout before scheduling a new one
      if (dragStartTimeoutRef.current) {
        clearTimeout(dragStartTimeoutRef.current);
      }
      // Two-phase start: 'start-preview' renders the drag image state
      // before the browser snapshots it; 'start' then updates the rest of
      // the UI (dimming the source row, showing drop overlays).
      dragStartTimeoutRef.current = setTimeout(() => {
        void _onDragChange.current?.({ state: 'start' });
        dragStartTimeoutRef.current = null;
      }, 0);
    },
    onDragEnd() {
      // Clear pending timeout to prevent stale 'start' callback after 'end'
      if (dragStartTimeoutRef.current) {
        clearTimeout(dragStartTimeoutRef.current);
        dragStartTimeoutRef.current = null;
      }
      void _onDragChange.current?.({ state: 'end', type, item });
    },
  });

  return { dragRef, dragProps, isDragging };
}

// ============================================================
// useDrop
// ============================================================

export type UseDropArgs = {
  types: string | string[];
  id: string;
  onDrop?: OnDropCallback;
  onLongHover?: OnLongHoverCallback;
};

/**
 * Low-level drop hook for custom components. Attach `dropRef` and spread
 * `dropProps` on the target; `dropPos` says which half the cursor is over.
 */
export function useDrop<T extends { id: string }>({
  types,
  id,
  onDrop,
  onLongHover,
}: UseDropArgs): {
  dropRef: RefObject<HTMLDivElement | null>;
  dropProps: DropResult['dropProps'];
  dropPos: DropPosition | null;
  isDropTarget: boolean;
} {
  const dropRef = useRef<HTMLDivElement>(null);
  const [dropPos, setDropPos] = useState<DropPosition | null>(null);
  // Track if cursor is actually within this element's bounds (not just drag preview overlap)
  const [isCursorOver, setIsCursorOver] = useState(false);
  const lastClientY = useRef<number | null>(null);
  // Track if react-aria thinks we're a drop target (needed to attach dragover listener)
  const [isDropActive, setIsDropActive] = useState(false);

  // Reset state when cursor leaves
  useEffect(() => {
    if (!isCursorOver) {
      setDropPos(null);
      lastClientY.current = null;
    }
  }, [isCursorOver]);

  const acceptedTypes = Array.isArray(types) ? types : [types];

  const { dropProps, isDropTarget }: DropResult = useReactAriaDrop({
    ref: dropRef as RefObject<HTMLDivElement | null>,
    getDropOperation(dragTypes) {
      // Check if any of our accepted types are in the drag types
      const hasAcceptedType = acceptedTypes.some(t => dragTypes.has(t));
      return hasAcceptedType ? 'move' : 'cancel';
    },
    onDropEnter() {
      // Mark that a drag is active over this element (enables dragover listener)
      setIsDropActive(true);
    },
    onDropActivate() {
      void onLongHover?.();
    },
    onDropExit() {
      setIsDropActive(false);
      setIsCursorOver(false);
    },
    async onDrop(e) {
      if (!onDrop) return;
      if (!dropRef.current) return;

      // Find the first matching type
      const matchingType = acceptedTypes.find(t =>
        e.items.some(
          (item): item is TextDropItem =>
            item.kind === 'text' && item.types.has(t),
        ),
      );

      if (!matchingType) return;

      const textItem = e.items.find(
        (item): item is TextDropItem =>
          item.kind === 'text' && item.types.has(matchingType),
      );

      if (!textItem) return;

      const data = await textItem.getText(matchingType);
      if (typeof data !== 'string' || !data.trim()) return;

      let parsed: T;
      try {
        parsed = JSON.parse(data) as T;
      } catch {
        // Ignore malformed payloads
        return;
      }

      // Validate payload shape: must be an object with a non-empty string id
      if (
        !parsed ||
        typeof parsed !== 'object' ||
        typeof parsed.id !== 'string' ||
        !parsed.id
      ) {
        return;
      }

      // Drop position comes from the last dragover's cursor position.
      const rect = dropRef.current.getBoundingClientRect();
      const hoverMiddleY = (rect.bottom - rect.top) / 2;
      const hoverClientY =
        lastClientY.current != null
          ? lastClientY.current - rect.top
          : hoverMiddleY + 1;
      const pos: DropPosition =
        hoverClientY < hoverMiddleY ? 'before' : 'after';

      void onDrop(parsed.id, pos, id);
    },
  });

  // react-aria's low-level useDrop doesn't report the cursor position, so
  // track dragover to compute the drop position and highlight.
  useEffect(() => {
    if (!isDropActive) return;

    const handleDragOver = (e: DragEvent) => {
      if (!dropRef.current) return;

      const rect = dropRef.current.getBoundingClientRect();
      const { clientX, clientY } = e;

      // Check if cursor is actually within this element's bounds
      const cursorInBounds =
        clientX >= rect.left &&
        clientX <= rect.right &&
        clientY >= rect.top &&
        clientY <= rect.bottom;

      if (!cursorInBounds) {
        setIsCursorOver(false);
        return;
      }

      setIsCursorOver(true);
      lastClientY.current = clientY;

      const hoverMiddleY = (rect.bottom - rect.top) / 2;
      const hoverClientY = clientY - rect.top;
      const newPos: DropPosition =
        hoverClientY < hoverMiddleY ? 'before' : 'after';

      setDropPos(newPos);
    };

    const element = dropRef.current;
    element?.addEventListener('dragover', handleDragOver);

    return () => {
      element?.removeEventListener('dragover', handleDragOver);
    };
  }, [isDropActive, dropRef]);

  return {
    dropRef,
    dropProps,
    dropPos: isCursorOver ? dropPos : null,
    isDropTarget,
  };
}

// ============================================================
// DropHighlight
// ============================================================

type ItemPosition = 'first' | 'last' | null;

/**
 * Whether the row is the first or last in its table, so DropHighlight can
 * keep its line inside the table's rounded edges.
 */
export const DropHighlightPosContext: Context<ItemPosition> =
  createContext<ItemPosition>(null);

type DropHighlightProps = {
  pos: DropPosition | null;
  offset?: {
    top?: number;
    bottom?: number;
  };
};

/**
 * Visual indicator showing where a dragged item will be dropped. Render it
 * inside a `position: relative` drop target.
 */
export function DropHighlight({ pos, offset }: DropHighlightProps) {
  const itemPos = useContext(DropHighlightPosContext);

  // 'on' position is not supported for highlight (used for dropping onto items, not between)
  if (pos == null || pos === 'on') {
    return null;
  }

  const topOffset = (itemPos === 'first' ? 2 : 0) + (offset?.top ?? 0);
  const bottomOffset = (itemPos === 'last' ? 2 : 0) + (offset?.bottom ?? 0);

  const posStyle =
    pos === 'before' ? { top: topOffset } : { bottom: bottomOffset };

  return (
    <View
      style={{
        position: 'absolute',
        left: 2,
        right: 2,
        borderRadius: 3,
        height: 3,
        background: theme.pageTextLink,
        zIndex: 10000,
        pointerEvents: 'none',
        ...posStyle,
      }}
    />
  );
}
