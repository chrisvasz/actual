import { Button } from '@actual-app/components/button';
import { Text } from '@actual-app/components/text';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';
import type { PayeeCandidate } from '@actual-app/core/types/server-handlers';

import type { PayeeMatch } from '#payees';

type IdentifiedPayeeRowProps = {
  candidate: PayeeCandidate;
  /** The budget's payee that picking this candidate uses. */
  match: PayeeMatch | null;
  isBestMatch: boolean;
  onPress: () => void;
};

export function IdentifiedPayeeRow({
  candidate,
  match,
  isBestMatch,
  onPress,
}: IdentifiedPayeeRowProps) {
  const payeeName = match ? match.payee.name : candidate.name;
  return (
    <View role="listitem">
      <Button
        variant="bare"
        aria-label={`Use ${payeeName} as the payee`}
        style={{ justifyContent: 'flex-start', padding: '6px 8px' }}
        onPress={onPress}
      >
        <View style={{ alignItems: 'flex-start', textAlign: 'left', gap: 2 }}>
          <View
            style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}
          >
            <Text style={{ fontWeight: 600 }}>{candidate.name}</Text>
            {isBestMatch && (
              <Text style={{ fontSize: 11, color: theme.pageTextLight }}>
                Best match
              </Text>
            )}
            {match && (
              <Text style={{ fontSize: 11, color: theme.pageTextPositive }}>
                {match.isExact
                  ? 'Existing payee'
                  : `Your payee "${match.payee.name}"`}
              </Text>
            )}
          </View>
          <Text style={{ fontSize: 13, color: theme.pageTextSubdued }}>
            {candidate.summary}
          </Text>
        </View>
      </Button>
    </View>
  );
}
