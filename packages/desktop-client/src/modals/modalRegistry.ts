import { AccountAutocompleteModal } from '#components/modals/AccountAutocompleteModal';
import { AccountModal } from '#components/modals/AccountModal';
import { CategoryAutocompleteModal } from '#components/modals/CategoryAutocompleteModal';
import { CloseAccountModal } from '#components/modals/CloseAccountModal';
import { ConfirmCategoryDeleteModal } from '#components/modals/ConfirmCategoryDeleteModal';
import { ConfirmDeleteModal } from '#components/modals/ConfirmDeleteModal';
import { ConfirmPayeesMergeModal } from '#components/modals/ConfirmPayeesMergeModal';
import { ConfirmTransactionEditModal } from '#components/modals/ConfirmTransactionEditModal';
import { ConvertToScheduleModal } from '#components/modals/ConvertToScheduleModal';
import { CreateEncryptionKeyModal } from '#components/modals/CreateEncryptionKeyModal';
import { EditFieldModal } from '#components/modals/EditFieldModal';
import { EditPayeeLinkModal } from '#components/modals/EditPayeeLinkModal';
import { EditPolicyModal } from '#components/modals/EditPolicyModal';
import { EditRuleModal } from '#components/modals/EditRuleModal';
import { FixEncryptionKeyModal } from '#components/modals/FixEncryptionKeyModal';
import { IdentifyPayeeModal } from '#components/modals/IdentifyPayeeModal';
import { ImportTransactionsModal } from '#components/modals/ImportTransactionsModal/ImportTransactionsModal';
import { KeyboardShortcutModal } from '#components/modals/KeyboardShortcutModal';
import { LoadBackupModal } from '#components/modals/LoadBackupModal';
import { ManageAccountGroupsModal } from '#components/modals/ManageAccountGroupsModal';
import { DeleteFileModal } from '#components/modals/manager/DeleteFileModal';
import { DuplicateFileModal } from '#components/modals/manager/DuplicateFileModal';
import { ImportActualModal } from '#components/modals/manager/ImportActualModal';
import { ManageRulesModal } from '#components/modals/ManageRulesModal';
import { MergeUnusedPayeesModal } from '#components/modals/MergeUnusedPayeesModal';
import { NewAccountGroupModal } from '#components/modals/NewAccountGroupModal';
import { OutOfSyncMigrationsModal } from '#components/modals/OutOfSyncMigrationsModal';
import { PayeeAutocompleteModal } from '#components/modals/PayeeAutocompleteModal';
import { TransactionTableColumnsModal } from '#components/modals/TransactionTableColumnsModal';
import { DiscoverSchedules } from '#components/schedules/DiscoverSchedules';
import { PostsOfflineNotification } from '#components/schedules/PostsOfflineNotification';
import { ScheduleEditModal } from '#components/schedules/ScheduleEditModal';
import { ScheduleLink } from '#components/schedules/ScheduleLink';
import { UpcomingLength } from '#components/schedules/UpcomingLength';

/**
 * Every modal the app can open, by name. A modal's `options` are its
 * component's props, so adding a modal is one entry here.
 */
export const modalComponents = {
  'account-autocomplete': AccountAutocompleteModal,
  'account-details': AccountModal,
  'add-local-account': AccountModal,
  'category-autocomplete': CategoryAutocompleteModal,
  'close-account': CloseAccountModal,
  'confirm-category-delete': ConfirmCategoryDeleteModal,
  'confirm-delete': ConfirmDeleteModal,
  'confirm-payees-merge': ConfirmPayeesMergeModal,
  'confirm-transaction-edit': ConfirmTransactionEditModal,
  'convert-to-schedule': ConvertToScheduleModal,
  'create-encryption-key': CreateEncryptionKeyModal,
  'delete-budget': DeleteFileModal,
  'duplicate-budget': DuplicateFileModal,
  'edit-field': EditFieldModal,
  'edit-policy': EditPolicyModal,
  'edit-payee-link': EditPayeeLinkModal,
  'edit-rule': EditRuleModal,
  'fix-encryption-key': FixEncryptionKeyModal,
  'identify-payee': IdentifyPayeeModal,
  'import-actual': ImportActualModal,
  'import-transactions': ImportTransactionsModal,
  'keyboard-shortcuts': KeyboardShortcutModal,
  'load-backup': LoadBackupModal,
  'manage-account-groups': ManageAccountGroupsModal,
  'manage-rules': ManageRulesModal,
  'merge-unused-payees': MergeUnusedPayeesModal,
  'new-account-group': NewAccountGroupModal,
  'out-of-sync-migrations': OutOfSyncMigrationsModal,
  'payee-autocomplete': PayeeAutocompleteModal,
  'schedule-edit': ScheduleEditModal,
  'schedule-link': ScheduleLink,
  'schedule-posts-offline-notification': PostsOfflineNotification,
  'schedules-discover': DiscoverSchedules,
  'schedules-upcoming-length': UpcomingLength,
  'transaction-table-columns': TransactionTableColumnsModal,
};
