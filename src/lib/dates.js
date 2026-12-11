import * as d3 from 'd3';

// Two different questions, two different calendars — keep them apart.
//
// 1) "When did it bloom in year Y?"  ->  bloomCalendarDate(year, doy)
//    A real observation: day-of-year `doy` counted in that year's own calendar. Uses the
//    proleptic Gregorian calendar (JS Date), which is how the source dataset relates DOY to
//    its month/day columns: verified against all 827 observations of
//    KyotoFullFlower7.xls (NOAA NCEI, doi:10.25921/1xy4-ht08), 0 mismatches.
//    Example: 1409, DOY 86 -> March 27.
//
// 2) "Which date does this DOY tick stand for?"  ->  doyAxisLabel(doy)
//    A shared DOY axis spans many years, leap and non-leap, so a tick has no single true
//    date. Ticks are labelled in a fixed NON-LEAP reference year (DOY_REFERENCE_YEAR = 2001),
//    the same reference SakuraFrontMap uses for its timeline. Consequence: in leap years the
//    real date for a given DOY from March onward is one day earlier than its tick label.
//
// Everything is built and formatted in UTC, so the displayed day never depends on the
// viewer's timezone. (A local-midnight Date serialised as UTC is exactly what shifted every
// Clean_Master Full_Flower_Date one day early — see scripts/fetch-sheet-data.mjs.)
export const DOY_REFERENCE_YEAR = 2001;

function utcDateFromDoy(year, doy) {
  const d = new Date(Date.UTC(2001, 0, 1));
  d.setUTCFullYear(year, 0, doy); // setUTCFullYear avoids Date.UTC's 0–99 -> 1900s remap
  return d;
}

export const bloomCalendarDate = (year, doy) => utcDateFromDoy(year, doy);
export const bloomIsoDate = (year, doy) => utcDateFromDoy(year, doy).toISOString().slice(0, 10);

const fmtAxis = d3.utcFormat('%d %b');
export const doyAxisLabel = doy => fmtAxis(utcDateFromDoy(DOY_REFERENCE_YEAR, doy));
