import * as d3 from 'd3';
import { bloomCalendarDate } from './dates';

// UTC-based on both ends (see ./dates.js), so the displayed day never depends on the
// viewer's timezone.
const fmtTooltipDate = d3.utcFormat('%B %-d');

// Human-readable "April 12" for tooltips: the real calendar date of that year's bloom,
// derived from year + bloomDoy (the field the charts are positioned by), so tooltip and
// dot position can never disagree. DOY itself is never shown to the user.
export function tooltipBloomDate(d) {
  return fmtTooltipDate(bloomCalendarDate(d.year, d.bloomDoy));
}
