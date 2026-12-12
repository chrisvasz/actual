import { View } from '@actual-app/components/view';

type SpendingBarProps = {
  /** The row's spending as a part of the largest row's */
  share: number;
  color: string;
  /** A thinner, lighter bar for a row nested under another */
  isChild?: boolean;
};

/** A spending table row's amount as a bar, for comparing rows at a glance. */
export function SpendingBar({
  share,
  color,
  isChild = false,
}: SpendingBarProps) {
  return (
    <View aria-hidden role="cell" style={{ justifyContent: 'center' }}>
      <View
        style={{
          width: `${Math.max(share * 100, 0.5)}%`,
          height: isChild ? 6 : 10,
          borderRadius: 2,
          backgroundColor: color,
          opacity: isChild ? 0.55 : 1,
        }}
      />
    </View>
  );
}
