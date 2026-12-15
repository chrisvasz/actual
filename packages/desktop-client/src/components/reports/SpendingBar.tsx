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
    <View
      aria-hidden
      style={{ flex: 1, minWidth: 0, justifyContent: 'center' }}
    >
      <View
        style={{
          width: `${Math.min(100, Math.max(share * 100, 1))}%`,
          height: isChild ? 4 : 8,
          borderRadius: 4,
          backgroundColor: color,
          opacity: isChild ? 0.45 : 1,
        }}
      />
    </View>
  );
}
