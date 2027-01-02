import { SvgDelete, SvgMerge } from '@actual-app/components/icons/v0';
import { SvgBookmark, SvgViewShow } from '@actual-app/components/icons/v1';
import { SvgExternalLink } from '@actual-app/components/icons/v2';
import { Menu } from '@actual-app/components/menu';
import type { MenuItem } from '@actual-app/components/menu';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { PayeeEntity } from '@actual-app/core/types/models';

type PayeeMenuProps = {
  payeesById: Record<PayeeEntity['id'], PayeeEntity>;
  selectedPayees: Set<PayeeEntity['id']>;
  onDelete: () => void;
  onMerge: () => Promise<void>;
  onFavorite: () => void;
  onEditLink: (id: PayeeEntity['id']) => void;
  onViewTransactions: () => void;
  onClose: () => void;
};

export function PayeeMenu({
  payeesById,
  selectedPayees,
  onDelete,
  onMerge,
  onFavorite,
  onEditLink,
  onViewTransactions,
  onClose,
}: PayeeMenuProps) {
  // Transfer accounts are never editable
  const isDisabled = [...selectedPayees].some(
    id => payeesById[id] == null || payeesById[id].transfer_acct,
  );

  const [firstSelectedId] = selectedPayees;

  const selectedPayeeNames = [...selectedPayees]
    .slice(0, 4)
    .map(id => payeesById[id].name)
    .join(', ');

  const items: MenuItem[] = [
    {
      icon: SvgDelete,
      name: 'delete',
      text: 'Delete',
      disabled: isDisabled,
    },
    {
      icon: SvgBookmark,
      iconSize: 9,
      name: 'favorite',
      text: 'Favorite',
      disabled: isDisabled,
    },
    {
      icon: SvgMerge,
      iconSize: 9,
      name: 'merge',
      text: 'Merge',
      disabled: isDisabled || selectedPayees.size < 2,
    },
    {
      icon: SvgExternalLink,
      iconSize: 9,
      name: 'edit-link',
      text: payeesById[firstSelectedId]?.url ? 'Edit link' : 'Add link',
      disabled: isDisabled || selectedPayees.size !== 1,
    },
    {
      icon: SvgViewShow,
      iconSize: 9,
      name: 'view-transactions',
      text: 'View transactions',
    },
    Menu.line,
  ];

  return (
    <Menu
      onMenuSelect={type => {
        onClose();
        switch (type) {
          case 'delete':
            onDelete();
            break;
          case 'merge':
            void onMerge();
            break;
          case 'favorite':
            onFavorite();
            break;
          case 'edit-link':
            onEditLink(firstSelectedId);
            break;
          case 'view-transactions':
            onViewTransactions();
            break;
          default:
        }
      }}
      footer={
        <View
          style={{
            padding: 3,
            fontSize: 11,
            fontStyle: 'italic',
            color: theme.pageTextLight,
          }}
        >
          {selectedPayees.size > 4 ? (
            <>{selectedPayeeNames}, and more</>
          ) : (
            selectedPayeeNames
          )}
        </View>
      }
      items={items}
    />
  );
}
