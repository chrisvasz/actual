import type { AccountEntity } from './account';

export type PayeeEntity = {
  id: string;
  name: string;
  transfer_acct?: AccountEntity['id'];
  favorite?: boolean;
  learn_categories?: boolean;
  /** The payee's web page, an http(s) URL; null when not set */
  url?: string | null;
  tombstone?: boolean;
};
