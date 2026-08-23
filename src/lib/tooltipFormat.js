import * as d3 from 'd3';

// UTC-based: bloomDate is a bare "YYYY-MM-DD" string, parsed as UTC midnight by the Date
// constructor. Formatting with a local-time formatter could shift the displayed day by one
// in negative-UTC-offset zones, so both the real-date and DOY-derived paths use UTC.
const fmtTooltipDate = d3.utcFormat('%B %-d');

// Human-readable "April 12" for tooltips. Uses the dataset's real bloomDate when present;
// only derives from bloomDoy (day-of-year) as a fallback for rows lacking a real date. DOY
// itself is never shown to the user — it's for internal chart positioning only.
export function tooltipBloomDate(d) {
  return d.bloomDate ? fmtTooltipDate(new Date(d.bloomDate)) : fmtTooltipDate(new Date(Date.UTC(2000, 0, d.bloomDoy)));
}
