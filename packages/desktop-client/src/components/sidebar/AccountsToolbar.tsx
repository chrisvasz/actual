import { Dialog, DialogTrigger } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { SvgAdd } from '@actual-app/components/icons/v1';
import { Menu } from '@actual-app/components/menu';
import { Popover } from '@actual-app/components/popover';
import { theme } from '@actual-app/components/theme';
import { radius, spacing } from '@actual-app/components/tokens';
import { View } from '@actual-app/components/view';
import { css } from '@emotion/css';

import { replaceModal } from '#modals/modalsSlice';
import { useDispatch } from '#redux';

import { BalanceModeToggle } from './BalanceModeToggle';

// Controls for the account list. They sit on their own strip, above the
// tree, so no button is nested inside a row's click target.
export function AccountsToolbar() {
  const dispatch = useDispatch();

  const onNewMenuSelect = (item: string) => {
    if (item === 'add-account') {
      dispatch(replaceModal({ modal: { name: 'add-local-account' } }));
    } else if (item === 'add-account-group') {
      dispatch(replaceModal({ modal: { name: 'new-account-group' } }));
    } else if (item === 'manage-account-groups') {
      dispatch(replaceModal({ modal: { name: 'manage-account-groups' } }));
    }
  };

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.xs,
        marginTop: spacing.sm,
        paddingInline: spacing.sm,
        paddingBottom: spacing.xs,
        flexShrink: 0,
      }}
    >
      <DialogTrigger>
        <Button
          variant="bare"
          className={css({
            gap: spacing.xxs,
            paddingBlock: spacing.xxs,
            paddingInline: spacing.xs,
            fontSize: 12,
            fontWeight: 600,
            color: theme.sidebarTextSubdued,
            backgroundColor: 'transparent',
            '&[data-hovered], &[aria-expanded="true"]': {
              color: theme.sidebarItemText,
              backgroundColor: theme.sidebarItemBackgroundHover,
            },
            '&[data-focus-visible]': {
              boxShadow: `inset 0 0 0 1px ${theme.sidebarItemAccentSelected}`,
            },
          })}
          style={{ borderRadius: radius.sm }}
        >
          <SvgAdd width={9} height={9} style={{ flexShrink: 0 }} />
          New
        </Button>
        <Popover placement="bottom start">
          <Dialog>
            <Menu
              slot="close"
              onMenuSelect={onNewMenuSelect}
              items={[
                { name: 'add-account', text: 'Add account' },
                { name: 'add-account-group', text: 'Add account group' },
                Menu.line,
                {
                  name: 'manage-account-groups',
                  text: 'Manage account groups…',
                },
              ]}
            />
          </Dialog>
        </Popover>
      </DialogTrigger>
      <View style={{ flex: 1 }} />
      <BalanceModeToggle />
    </View>
  );
}
