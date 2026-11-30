import { Dialog, DialogTrigger } from 'react-aria-components';

import { Button } from '@actual-app/components/button';
import { DateRangePicker } from '@actual-app/components/date-range-picker';
import { SvgCheveronDown } from '@actual-app/components/icons/v1';
import { ModeButton } from '@actual-app/components/mode-button';
import { Popover } from '@actual-app/components/popover';
import type { CSSProperties } from '@actual-app/components/styles';
import { theme } from '@actual-app/components/theme';
import { View } from '@actual-app/components/view';

import { useLanguage } from '#hooks/useLocale';

import { REPORT_RANGE_PRESETS } from './reportRange';
import type { ReportRange } from './reportRange';

type ReportRangePickerProps = {
  /** What the button shows for the current range */
  label: string;
  /** Names the popover for assistive tech */
  ariaLabel: string;
  range: ReportRange;
  /** The range's resolved first and last months */
  start: string;
  end: string;
  minMonth: string;
  maxMonth: string;
  onChange: (range: ReportRange) => void;
  buttonStyle?: CSSProperties;
};

/**
 * A button showing a report's time range, opening the presets and a custom
 * month range.
 */
export function ReportRangePicker({
  label,
  ariaLabel,
  buttonStyle,
  range,
  start,
  end,
  minMonth,
  maxMonth,
  onChange,
}: ReportRangePickerProps) {
  const language = useLanguage();
  const selectedPreset = 'preset' in range ? range.preset : null;

  return (
    <DialogTrigger>
      <Button
        aria-label={`${ariaLabel}: ${label}`}
        style={{ gap: 6, ...buttonStyle }}
      >
        {label}
        <SvgCheveronDown width={9} height={9} aria-hidden />
      </Button>
      <Popover placement="bottom end">
        <Dialog aria-label={ariaLabel}>
          <View
            style={{
              padding: 12,
              gap: 10,
              alignItems: 'flex-start',
            }}
          >
            <View
              role="group"
              aria-label="Time range"
              style={{
                flexDirection: 'row',
                border: `1px solid ${theme.tableBorder}`,
                borderRadius: 4,
                overflow: 'hidden',
              }}
            >
              {REPORT_RANGE_PRESETS.map(preset => (
                <ModeButton
                  key={preset.key}
                  selected={selectedPreset === preset.key}
                  style={{ borderRadius: 0 }}
                  onSelect={() => onChange({ preset: preset.key })}
                >
                  {preset.label}
                </ModeButton>
              ))}
            </View>
            <DateRangePicker
              start={start}
              end={end}
              minDate={minMonth}
              maxDate={maxMonth}
              locale={language}
              labels={{
                selectBy: 'Select by',
                quickSelect: 'Quick select',
                month: 'Month',
                day: 'Day',
                previous: 'Previous',
                next: 'Next',
                previousMonth: 'Previous month',
                nextMonth: 'Next month',
                year: 'Year',
                dateRange: 'Date range',
              }}
              onChangeDates={(newStart, newEnd) =>
                onChange({ start: newStart, end: newEnd })
              }
            />
          </View>
        </Dialog>
      </Popover>
    </DialogTrigger>
  );
}
