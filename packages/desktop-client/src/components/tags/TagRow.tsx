import React, { memo, useRef } from 'react';
import type { KeyboardEvent } from 'react';

import { SvgArrowThinRight } from '@actual-app/components/icons/v1';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import * as monthUtils from '@actual-app/core/shared/months';
import type { TagEntity } from '@actual-app/core/types/models';

import {
  Cell,
  CellButton,
  InputCell,
  Row,
  SelectCell,
} from '#components/table';
import { useContextMenu } from '#hooks/useContextMenu';
import { useDateFormat } from '#hooks/useDateFormat';
import { useNavigate } from '#hooks/useNavigate';
import { useProperFocus } from '#hooks/useProperFocus';
import { useSelectedDispatch, useSelectedItems } from '#hooks/useSelected';
import {
  useDeleteTags,
  useHideTags,
  useRenameTag,
  useUnhideTags,
  useUpdateTag,
} from '#tags';

import { TagEditor } from './TagEditor';

export const LAST_USED_WIDTH = 110;

type TagRowProps = {
  tag: TagEntity;
  // The date of the tag's latest transaction, if it has any
  lastUsed: string | undefined;
  hovered?: boolean;
  onHover: (id?: string) => void;
  focusedField: string | null;
  onEdit: (id: string | null, field?: string) => void;
};

export const TagRow = memo(
  ({ tag, lastUsed, hovered, onHover, focusedField, onEdit }: TagRowProps) => {
    const dateFormat = useDateFormat() || 'MM/dd/yyyy';
    const dispatchSelected = useSelectedDispatch();
    const selectedIds = useSelectedItems();
    const selected = selectedIds.has(tag.id);
    const borderColor = selected ? theme.tableBorderSelected : 'none';

    const colorButtonRef = useRef(null);
    useProperFocus(colorButtonRef, focusedField === 'color');
    const resetButtonRef = useRef(null);
    useProperFocus(resetButtonRef, focusedField === 'select');

    const triggerRef = useRef(null);
    const navigate = useNavigate();
    const updateTag = useUpdateTag();
    const renameTag = useRenameTag();
    const deleteTags = useDeleteTags();
    const hideTags = useHideTags();
    const unhideTags = useUnhideTags();

    const onUpdate = (description: string) => {
      void updateTag({ tag: { ...tag, description } });
    };

    const onRename = (name: string) => {
      const trimmed = name.trim();
      if (!trimmed || trimmed === tag.tag) {
        return;
      }
      void renameTag({ id: tag.id, tag: trimmed });
    };

    // Enter must be handled here: the navigator would otherwise move editing
    // to the next row's tag field, which after the list re-sorts is an
    // unrelated tag
    const onRenameKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        e.stopPropagation();
        onRename(e.currentTarget.value);
        onEdit(null);
      }
    };

    const onShowActivity = () => {
      const filterConditions = [
        {
          field: 'notes',
          op: 'hasTags',
          value: `#${tag.tag}`,
          type: 'string',
        },
      ];
      void navigate('/accounts', {
        state: {
          filterConditions,
        },
      });
    };

    const contextActionIds = selected ? Array.from(selectedIds) : [tag.id];
    // The other actions apply to every id above, so renaming — which edits a
    // single row — is only offered when that is the one tag
    const isSingleTagAction = contextActionIds.length === 1;

    useContextMenu({
      triggerRef,
      items: [
        isSingleTagAction && {
          name: 'rename',
          text: 'Rename',
          onClick: () => onEdit(tag.id, 'tag'),
        },
        {
          name: 'delete',
          text: 'Delete',
          onClick: () => deleteTags({ ids: contextActionIds }),
        },
        tag.hidden
          ? {
              name: 'unhide',
              text: 'Unhide',
              onClick: () => unhideTags({ ids: contextActionIds }),
            }
          : {
              name: 'hide',
              text: 'Hide',
              onClick: () => hideTags({ ids: contextActionIds }),
            },
      ],
    });

    return (
      <Row
        ref={triggerRef}
        data-test-id={tag.id}
        style={{
          borderColor,
          backgroundColor: selected
            ? theme.tableRowBackgroundHighlight
            : hovered
              ? theme.tableRowBackgroundHover
              : theme.tableBackground,
        }}
        collapsed
        onMouseEnter={() => onHover(tag.id)}
        onMouseLeave={() => onHover()}
      >
        <SelectCell
          exposed={hovered || selected || focusedField === 'select'}
          focused={focusedField === 'select'}
          onSelect={e => {
            dispatchSelected({
              type: 'select',
              id: tag.id,
              isRangeSelect: e.shiftKey,
            });
          }}
          selected={selected}
        />

        {focusedField === 'tag' ? (
          <InputCell
            width={250}
            name="tag"
            textAlign="flex"
            exposed
            value={tag.tag}
            inputProps={{
              onUpdate: onRename,
              onKeyDownCapture: onRenameKeyDown,
            }}
          />
        ) : (
          <Cell width={250} plain style={{ padding: '5px', display: 'block' }}>
            <TagEditor tag={tag} ref={colorButtonRef} />
          </Cell>
        )}

        <InputCell
          width="flex"
          name="description"
          textAlign="flex"
          exposed={focusedField === 'description'}
          onExpose={name => onEdit(tag.id, name)}
          value={tag.description || 'No description'}
          valueStyle={{
            opacity: tag.hidden ? 0.5 : undefined,
            fontStyle: !tag.description ? 'italic' : undefined,
            color: !tag.description ? theme.tableTextLight : undefined,
          }}
          inputProps={{
            value: tag.description || '',
            onUpdate,
            placeholder: 'No description',
          }}
        />

        <Cell width="auto" style={{ padding: '0 10px' }} plain>
          <CellButton
            style={{
              borderRadius: 4,
              padding: '3px 6px',
              backgroundColor: theme.noticeBackground,
              border: '1px solid ' + theme.noticeBackground,
              color: theme.noticeTextDark,
              fontSize: 12,
              cursor: 'pointer',
              opacity: tag.hidden ? 0.5 : undefined,
              ':hover': { backgroundColor: theme.noticeBackgroundLight },
            }}
            onSelect={onShowActivity}
          >
            <Text style={{ paddingRight: 5 }}>View Transactions</Text>
            <SvgArrowThinRight style={{ width: 8, height: 8 }} />
          </CellButton>
        </Cell>
        <Cell
          name="last-used"
          width={LAST_USED_WIDTH}
          value={lastUsed ? monthUtils.format(lastUsed, dateFormat) : ''}
          style={{
            color: selected ? theme.tableTextSelected : theme.pageTextSubdued,
            opacity: tag.hidden ? 0.5 : undefined,
          }}
        />
      </Row>
    );
  },
);

TagRow.displayName = 'TagRow';
