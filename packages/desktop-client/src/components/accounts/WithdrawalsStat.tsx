import { SvgInformationOutline } from '@actual-app/components/icons/v1';
import { styles } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { Tooltip } from '@actual-app/components/tooltip';
import { View } from '@actual-app/components/view';

import { FinancialText } from '#components/FinancialText';
import { formatEstimate } from '#components/reports/formatEstimate';
import { ReportStat } from '#components/reports/ReportStat';

type WithdrawalsStatProps = {
  /** Names the figure, with how it's taxed */
  label: string;
  /** What could come out each year, in integer cents */
  yearly: number;
  /** How the figure is worked out, shown from the info icon */
  description: string;
};

/** What the projected balance could pay out each year, and how */
export function WithdrawalsStat({
  label,
  yearly,
  description,
}: WithdrawalsStatProps) {
  return (
    <ReportStat label={label} note={`${formatEstimate(yearly / 12)} a month`}>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
        <FinancialText data-testid="projection-withdrawal">
          {`${formatEstimate(yearly)} a year`}
        </FinancialText>
        <Tooltip
          content={description}
          placement="bottom start"
          style={{
            ...styles.tooltip,
            padding: 10,
            color: theme.pageTextLight,
            maxWidth: 320,
            lineHeight: 1.5,
            fontSize: 13,
            fontWeight: 400,
          }}
        >
          <View aria-label="How withdrawals are worked out" tabIndex={0}>
            <SvgInformationOutline
              style={{ width: 13, height: 13, color: theme.pageTextLight }}
            />
          </View>
        </Tooltip>
      </View>
    </ReportStat>
  );
}
