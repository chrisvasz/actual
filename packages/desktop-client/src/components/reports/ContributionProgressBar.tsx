import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import type { ContributionProgress } from './contributionLimit';

type ContributionProgressBarProps = {
  progress: ContributionProgress;
};

/** The share of the limit contributed, with a tick where an even pace is */
export function ContributionProgressBar({
  progress,
}: ContributionProgressBarProps) {
  return (
    <View
      role="progressbar"
      aria-label="Share of the yearly limit contributed"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(progress.fraction * 100)}
      style={{
        position: 'relative',
        height: 10,
        borderRadius: 5,
        backgroundColor: theme.budgetGoalTrack,
      }}
    >
      <View
        style={{
          height: '100%',
          width: `${progress.fraction * 100}%`,
          borderRadius: 5,
          backgroundColor:
            progress.over > 0 ? theme.errorText : theme.budgetGoalProgress,
        }}
      />
      {progress.remaining > 0 && (
        <View
          aria-hidden
          title={
            progress.paceFraction === 1
              ? 'The full limit by the end of December'
              : 'Even pace through last month'
          }
          style={{
            position: 'absolute',
            top: -3,
            bottom: -3,
            left: `${progress.paceFraction * 100}%`,
            width: 2,
            marginLeft: -1,
            backgroundColor: theme.pageText,
          }}
        />
      )}
    </View>
  );
}
