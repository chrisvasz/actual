import type { TagEntity } from '@actual-app/core/types/models';

import { useLiveRead } from './useLiveRead';

/** The date (YYYY-MM-DD) of each tag's latest transaction, by tag name. */
export function useTagLastUsed(): Map<TagEntity['tag'], string> {
  const lastUsed = useLiveRead('tags-get-last-used').data;
  return new Map(Object.entries(lastUsed ?? {}));
}
