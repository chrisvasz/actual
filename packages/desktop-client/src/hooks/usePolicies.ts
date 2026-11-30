import type { PolicyEntity } from '@actual-app/core/types/models';

import { useLiveRead } from './useLiveRead';

const NO_POLICIES: PolicyEntity[] = [];

/** Every insurance policy, in order */
export function usePolicies(): PolicyEntity[] {
  return useLiveRead('policies-get').data ?? NO_POLICIES;
}
