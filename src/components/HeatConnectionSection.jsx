import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import ScrollCue from './ScrollCue';
import { tooltipBloomDate } from '../lib/tooltipFormat';

const fmtDate = d3.timeFormat('%d %b');
const MARGIN = { top: 26, right: 24, bottom: 56, left: 58 };
const YEAR_TICKS = [801, 1000, 1200, 1400, 1600, 1800, 2000];
const DIM = '#584b59';
const PINK = '#ff2aa3'; // same sakura-pink Section 03's dots converge to, and the warm end of
                         // the temperature scale below — so a fully "warm" dot barely moves
const lerp = (a, b, t) => a + (b - a) * t;
const clamp01 = t => Math.max(0, Math.min(1, t));
const stageT = (p, a, b) => clamp01((p - a) / (b - a));

// Fixed-position tooltip placement from raw viewport coordinates (e.clientX/clientY — never
// SVG-local, scroll, or chart-relative), clamped so it always stays fully on-screen. Default
// placement is unchanged (below-right of the cursor); only flips to the opposite side when
// the default would overflow, using the CSS max-width/an estimated worst-case height as the
// bound so it can never be measured wrong. This is what was missing: near the section's lower
// or right edge (e.g. hovering late in the "03 · The connection" state), the old unclamped
// `x+14, y+14` placement could push the tooltip partly off-screen.
const TOOLTIP_W = 220; // matches .tooltip's max-width (border-box, so this is the true worst case)
const TOOLTIP_H = 90;  // generous estimate covering its tallest (3-line) content
const TOOLTIP_OFFSET = 14;
const TOOLTIP_MARGIN = 8;
function tooltipPosition(x, y) {
  let left = x + TOOLTIP_OFFSET;
  let top = y + TOOLTIP_OFFSET;
  if (left + TOOLTIP_W > window.innerWidth - TOOLTIP_MARGIN) left = x - TOOLTIP_OFFSET - TOOLTIP_W;
  if (top + TOOLTIP_H > window.innerHeight - TOOLTIP_MARGIN) top = y - TOOLTIP_OFFSET - TOOLTIP_H;
  left = Math.max(TOOLTIP_MARGIN, Math.min(left, window.innerWidth - TOOLTIP_W - TOOLTIP_MARGIN));
  top = Math.max(TOOLTIP_MARGIN, Math.min(top, window.innerHeight - TOOLTIP_H - TOOLTIP_MARGIN));
  return { left, top };
}

// Scroll-progress stage boundaries within the pinned sequence (0..1), against a 400vh track.
// Fractions below are the prior 500vh-track fractions scaled by 500/400=1.25, so TIME/EXPLAIN/
// MORPH/HOLD keep their exact prior absolute vh duration (and feel) — only the REVEAL tail's
// absolute scroll distance is shortened.
// TIME [0,.05] 5% -> EXPLAIN [.05,.1875] 14% -> MORPH [.1875,.65] 46% -> HOLD [.65,.7875] 14% -> REVEAL [.7875,1] 21%
const TIME_END = .05;
const EXPLAIN_END = .1875;
const MORPH_END = .65;
const HOLD_END = .7875;

function Kicker({ children }) { return <div className="kicker">{children}</div> }

// Formats a raw Pearson r (e.g. -0.3798008232219341) as "r = −0.38" — same two-decimal
// rounding and the same Unicode MINUS SIGN (U+2212, not a hyphen) the previously-hardcoded
// copy used, so generated and hardcoded values are visually indistinguishable.
function formatR(r) { return `r = ${r < 0 ? '−' : ''}${Math.abs(r).toFixed(2)}`; }

export default function HeatConnectionSection({ data, stats }) {
  const scrollyRef = useRef(null);
  const chartElRef = useRef(null);
  const stateRef = useRef(null);
  const progressRef = useRef(0);
  const heatCaptionRef = useRef(null);
  const cueRef = useRef(null);
  const revealRef = useRef(null);
  const labelRef = useRef(null);
  // Ratchet: "03 · The connection" fades in exactly like the rest of the reveal content, but
  // once it has ever reached full visibility it must never fade or re-enter again — a
  // permanent chapter marker, not a scroll-scrubbed element. Math.max against this ref means
  // scrolling back up (which does fade revealOpacity back down, same as heat/cue) can never
  // pull the label's own opacity back down with it.
  const labelOpacityRef = useRef(0);
  const continueCueRef = useRef(null);
  const [hover, setHover] = useState(null);

  const bloom = useMemo(() => data.filter(d => Number.isFinite(d.bloomDoy)), [data]);
  const withTemp = useMemo(() => bloom.filter(d => Number.isFinite(d.tempEstimated)), [bloom]);
  const estAll = useMemo(() => data.filter(d => Number.isFinite(d.tempEstimated)), [data]);
  const colorDomain = useMemo(() => d3.extent(estAll, d => d.tempEstimated), [estAll]);
  const yDomain = useMemo(() => [d3.min(bloom, d => d.bloomDoy) - 4, d3.max(bloom, d => d.bloomDoy) + 4], [bloom]);
  const tempDomain = useMemo(() => d3.extent(withTemp, d => d.tempEstimated), [withTemp]);

  const applyProgress = (p) => {
    const s = stateRef.current;
    if (!s) return;

    const heatOpacity = 1 - stageT(p, TIME_END, TIME_END + .0375);
    const cueIn = stageT(p, TIME_END, TIME_END + .0375);
    const cueOut = stageT(p, EXPLAIN_END - .0375, EXPLAIN_END);
    const cueOpacity = Math.min(cueIn, 1 - cueOut);
    // Point movement is continuous across the full morph range.
    const morphT = stageT(p, EXPLAIN_END, MORPH_END);
    // Final hold: reveal fades in quickly, then a short settled read (~55vh) before release —
    // not the long multi-viewport dead scroll of the previous pass.
    const revealOpacity = stageT(p, HOLD_END, HOLD_END + .075);

    if (heatCaptionRef.current) heatCaptionRef.current.style.opacity = heatOpacity;
    if (cueRef.current) cueRef.current.style.opacity = cueOpacity;
    if (revealRef.current) revealRef.current.style.opacity = revealOpacity;
    if (continueCueRef.current) continueCueRef.current.style.opacity = revealOpacity;
    // The ratchet only holds while we're actually past Section 02 (heatOpacity already at 0) —
    // it must NOT survive scrolling back up into Section 02's own active range, or "03 · The
    // connection" would linger there from an earlier visit to Section 03. Once genuinely back
    // in Section 02, it resets, so it can only ever climb again once Section 02 has fully
    // handed off (matching "not a prolonged state where both labels are visible").
    labelOpacityRef.current = heatOpacity > 0 ? 0 : Math.max(labelOpacityRef.current, revealOpacity);
    if (labelRef.current) labelRef.current.style.opacity = labelOpacityRef.current;

    s.dots
      .attr('cx', d => Number.isFinite(d.tempEstimated) ? lerp(s.yearX(d.year), s.tempX(d.tempEstimated), morphT) : s.yearX(d.year))
      .attr('opacity', d => Number.isFinite(d.tempEstimated) ? .82 : lerp(.35, 0, morphT))
      // Temperature is encoded by COLOR in the year chart and by X-POSITION in the temperature
      // chart — never both. As the dots morph from one to the other, each dot's own
      // temperature-color gently converges to the single sakura-pink Section 03 uses, so by
      // the time X = temperature the color has already stopped carrying that meaning.
      .attr('fill', d => Number.isFinite(d.tempEstimated) ? d3.interpolateRgb(s.color(d.tempEstimated), PINK)(morphT) : DIM);

    // The axis is treated as ONE COMPLETE OBJECT that fades out, then a different complete
    // object fades in — never a spatial wipe (viewer-position-dependent) and never a state
    // where both tick systems are simultaneously visible. yearOpacity hits 0 at morphT=.6,
    // the exact instant tempOpacity leaves 0, so there is zero window where both are >0.
    // 0-30%: year axis fully visible, temp invisible.
    // 30-60%: year axis fades out as a whole.
    // 60-80%: temp axis fades in as a whole.
    // 80-100%: temp axis fully visible.
    const yearOpacity = 1 - stageT(morphT, .3, .6);
    const tempOpacity = stageT(morphT, .6, .8);
    s.yearAxisG.attr('opacity', yearOpacity);
    s.tempAxisG.attr('opacity', tempOpacity);
    s.yearLabel.attr('opacity', yearOpacity);
    s.tempLabel.attr('opacity', tempOpacity);
  };

  useEffect(() => {
    if (!chartElRef.current || !bloom.length) return;
    const el = chartElRef.current;
    const build = () => {
      const width = el.clientWidth;
      // el.clientHeight is a real, flex-resolved value once mounted (the container is
      // `flex:1` inside a fixed-100vh column) — a Math.max(320, …) floor here previously
      // forced the SVG taller than its actual flex-allocated box whenever real available
      // space dipped below 320px, and since `.chart-wrap svg{overflow:visible}` doesn't
      // clip it, the bottom axis title would bleed past the container's true bottom edge.
      const flexHeight = el.clientHeight || 460;
      // Deepen the plotting area downward only, past the flex box's own bottom edge — the top
      // (MARGIN.top, below) stays fixed, so this doesn't touch the top edge or the info block
      // above. 44px is the most this can grow before the x-axis title starts crowding the
      // SCROLL indicator, which sits at a fixed distance from the viewport bottom regardless
      // of chart size.
      const BOTTOM_BLEED = 44;
      const height = flexHeight + BOTTOM_BLEED;
      d3.select(el).selectAll('*').remove();
      const svg = d3.select(el).append('svg').attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`);

      const color = d3.scaleSequential(d3.interpolateRgb('#5a4b5e', '#ff2aa3')).domain(colorDomain);
      const yearX = d3.scaleLinear().domain([801, 2015]).range([MARGIN.left, width - MARGIN.right]);
      const tempX = d3.scaleLinear().domain(tempDomain).nice().range([MARGIN.left, width - MARGIN.right]);
      const y = d3.scaleLinear().domain(yDomain).range([height - MARGIN.bottom, MARGIN.top]);
      const yTicks = [80, 90, 100, 110, 120].filter(v => v >= yDomain[0] && v <= yDomain[1]);

      svg.append('g').attr('class', 'axis').attr('transform', `translate(${MARGIN.left},0)`)
        .call(d3.axisLeft(y).tickValues(yTicks).tickFormat(v => fmtDate(new Date(2000, 0, v))));

      const yearAxisG = svg.append('g').attr('class', 'axis axis-year')
        .attr('transform', `translate(0,${height - MARGIN.bottom})`)
        .call(d3.axisBottom(yearX).tickValues(YEAR_TICKS).tickFormat(d3.format('d')));
      const tempAxisG = svg.append('g').attr('class', 'axis axis-temp')
        .attr('transform', `translate(0,${height - MARGIN.bottom})`)
        .call(d3.axisBottom(tempX).ticks(6).tickFormat(d => `${d.toFixed(1)}°`));

      const yearLabel = svg.append('text').attr('class', 'axis-title')
        .attr('x', width - MARGIN.right).attr('y', height - 12).attr('text-anchor', 'end').text('YEAR');
      const tempLabel = svg.append('text').attr('class', 'axis-title')
        .attr('x', width - MARGIN.right).attr('y', height - 12).attr('text-anchor', 'end').text('MARCH TEMPERATURE °C');

      svg.append('g').selectAll('line.grid').data(yTicks).join('line')
        .attr('x1', MARGIN.left).attr('x2', width - MARGIN.right).attr('y1', d => y(d)).attr('y2', d => y(d)).attr('class', 'grid');

      const dots = svg.append('g').selectAll('circle').data(bloom, d => d.year).join('circle')
        .attr('class', 'temp-dot').attr('r', 2.3)
        .attr('cy', d => y(d.bloomDoy))
        .attr('fill', d => Number.isFinite(d.tempEstimated) ? color(d.tempEstimated) : DIM)
        .on('mouseenter', (e, d) => setHover({ x: e.clientX, y: e.clientY, d }))
        .on('mousemove', (e, d) => setHover({ x: e.clientX, y: e.clientY, d }))
        .on('mouseleave', () => setHover(null));

      stateRef.current = { yearX, tempX, y, dots, yearAxisG, tempAxisG, yearLabel, tempLabel, color };
      applyProgress(progressRef.current);
    };
    build();
    const ro = new ResizeObserver(build);
    ro.observe(el);
    return () => ro.disconnect();
  }, [bloom, colorDomain, yDomain, tempDomain]);

  useEffect(() => {
    const wrap = scrollyRef.current;
    if (!wrap) return;
    let raf = null;
    const onScroll = () => {
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = null;
        const rect = wrap.getBoundingClientRect();
        const total = rect.height - window.innerHeight;
        const p = total > 0 ? -rect.top / total : 0;
        const clamped = Math.max(0, Math.min(1, p));
        progressRef.current = clamped;
        applyProgress(clamped);
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    onScroll();
    return () => { window.removeEventListener('scroll', onScroll); if (raf) cancelAnimationFrame(raf); };
  }, []);

  return <div className="panel scrolly" ref={scrollyRef}>
    <div className="scrolly-sticky">
      <div className="scrolly-caption">
        <div ref={heatCaptionRef} className="scrolly-caption-layer">
          <Kicker>02 · The heat</Kicker>
          <h2>SPRING IS<br />GETTING WARMER.</h2>
          {/* Temperature is color-encoded only here, on the year chart — once the chart morphs
              into Section 03 (temperature as the x-axis), this legend has no meaning, so it
              lives only in this layer and fades with it, never in the reveal layer below. */}
          <div className="temp-legend-02">
            <span className="temp-legend-title">March temperature</span>
            <div className="temp-legend"><span>COOL</span><div className="temp-legend-bar" /><span>WARM</span></div>
          </div>
        </div>
        <div ref={cueRef} className="scrolly-caption-layer scrolly-cue">
          <h2>SAME YEARS.<br />NEW ORDER.</h2>
          <div className="cue-transform">
            <span className="cue-label">YEAR</span>
            <span className="cue-line" />
            <span className="cue-label cue-label-dest">MARCH TEMPERATURE °C</span>
          </div>
        </div>
        <div ref={revealRef} className="scrolly-caption-layer scrolly-reveal">
          {/* Real kicker text lives in the persistent label layer below instead — this one
              keeps the exact same box (height/margin) so the headline/stat block underneath
              doesn't shift, but renders nothing, since a parent's opacity can't be "opted out
              of" by a child's own opacity. */}
          <div className="kicker" style={{ visibility: 'hidden' }}>03 · The connection</div>
          <h2>WARMER MARCHES.<br />EARLIER BLOOMS.</h2>
          <div className="connection-stat">
            <strong>{formatR(stats.connection.r)}</strong>
            <span className="connection-stat-interp">moderate negative relationship</span>
            <span className="connection-stat-meta">{stats.connection.n} years with both records · each dot = one year</span>
          </div>
        </div>
        {/* Persistent chapter marker: identical layout structure to the reveal layer (so its
            flex-centered position matches exactly) but only the kicker is actually visible —
            the rest is an invisible same-size placeholder purely to reproduce the same
            centering math. Its own opacity is driven by the ratchet above, never by
            revealOpacity directly, so it can never fade or re-enter once shown. */}
        <div ref={labelRef} className="scrolly-caption-layer" style={{ opacity: 0 }} aria-hidden="true">
          <Kicker>03 · The connection</Kicker>
          <h2 style={{ visibility: 'hidden' }}>WARMER MARCHES.<br />EARLIER BLOOMS.</h2>
          <div className="connection-stat" style={{ visibility: 'hidden' }}>
            <strong>{formatR(stats.connection.r)}</strong>
            <span className="connection-stat-interp">moderate negative relationship</span>
            <span className="connection-stat-meta">{stats.connection.n} years with both records · each dot = one year</span>
          </div>
        </div>
      </div>
      <div className="chart-wrap scrolly-chart-wrap">
        <div ref={chartElRef} />
      </div>
      {/* Rendered outside .scrolly-chart-wrap deliberately: that element has a CSS transform
          (translateY, for the chart-height composition), and per the CSS spec any transformed
          ancestor becomes the containing block for position:fixed descendants — so a tooltip
          nested inside it never actually positions against the real viewport, only against
          that (scroll-dependent) container. Moving it here restores true fixed/viewport
          positioning without touching the chart or its wrapper at all. */}
      {hover && <div className="tooltip" style={tooltipPosition(hover.x, hover.y)}>
        <strong>{hover.d.year}</strong>
        <span>Full bloom · {tooltipBloomDate(hover.d)}</span>
        {Number.isFinite(hover.d.tempEstimated) && <span>March temperature · {hover.d.tempEstimated.toFixed(2)}°C</span>}
      </div>}
      <ScrollCue innerRef={continueCueRef} className="scrolly-continue" />
    </div>
  </div>;
}
