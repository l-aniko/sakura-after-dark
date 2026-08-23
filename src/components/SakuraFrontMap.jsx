import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';

// One row per station (source data is one row per station per year). Station location is
// all that matters for this static step — flowering dates come in the animated version.
function uniqueStations(data) {
  const seen = new Map();
  for (const d of data) if (!seen.has(d.station)) seen.set(d.station, d);
  return [...seen.values()];
}

// Day-of-year, accounting for leap years (matches the convention already used elsewhere
// in this project for DOY-based dates).
function isLeap(y) { return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
function dayOfYear(year, month, day) {
  const cum = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let d = cum[month - 1] + day;
  if (month > 2 && isLeap(year)) d += 1;
  return d;
}

// A reference year used only for reconstructing "MMM DD" date labels from a day-of-year
// number (Date.UTC needs some year; 2001 is non-leap, avoiding Feb-29 ambiguity). It no
// longer selects which data is used — see withBloomDoy below.
const REFERENCE_YEAR = 2001;
const YEAR_MIN = 2001, YEAR_MAX = 2026;

function median(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const n = sorted.length;
  return n % 2 ? sorted[(n - 1) / 2] : (sorted[n / 2 - 1] + sorted[n / 2]) / 2;
}

// Station-level MEDIAN flowering day-of-year, from every qualifying Observed Flowering
// record across 2001-2026 (not just one year) — a typical Sakura Front, not one specific
// season. Each observation's own year is used for its own leap-aware DOY conversion; a
// station only needs one qualifying record, never all 26 years. Median (not mean) is
// deliberate: robust to the handful of subtropical stations where a late-December
// observation is labeled under the following JMA season year.
function withBloomDoy(data, stations) {
  const byStation = new Map();
  for (const d of data) {
    if (d.event === 'Flowering' && d.status === 'Observed' &&
        d.year >= YEAR_MIN && d.year <= YEAR_MAX &&
        Number.isFinite(d.month) && Number.isFinite(d.day)) {
      if (!byStation.has(d.station)) byStation.set(d.station, []);
      byStation.get(d.station).push(dayOfYear(d.year, d.month, d.day));
    }
  }
  const medianByStation = new Map();
  for (const [station, doys] of byStation) medianByStation.set(station, median(doys));
  return stations.map(s => ({ ...s, bloomDoy: medianByStation.get(s.station) ?? null }));
}

const MUTED = '#8e828f';
const PINK = '#ff2aa3';
const colorScale = d3.interpolateRgb(MUTED, PINK);
const RISE = 8;   // days: how quickly a station's underlying glow brightens as the front nears
const FADE = 28;  // days: how gently it settles back afterward — slower than the rise
// The "already bloomed" resting point along the same muted->pink gradient (not a separate
// color), so the afterglow reads as a restrained, warmer relative of the same palette rather
// than a new hue: interpolateRgb('#8e828f','#ff2aa3')(.3) = rgb(176,104,149), a dusty mauve.
const AFTERGLOW_T = .3;
const AFTERGLOW_COLOR = colorScale(AFTERGLOW_T); // reused by the timeline's elapsed segment,
                                                  // so both stay visually identical
const fmtTimelineDate = d3.utcFormat('%b %d');
const timelineLabel = doy => fmtTimelineDate(new Date(Date.UTC(REFERENCE_YEAR, 0, Math.round(doy))));

const DURATION_MS = 9000; // total autonomous playback time for the whole south-to-north sweep
const START_PAUSE_MS = 1500; // editorial beat between the section becoming active (or a replay
                              // reset) and the sweep actually starting

// Continuous "underlying glow" envelope: three states along one gradient.
//   not yet bloomed (t=0, muted grey-violet) -> rising -> currently blooming (t=1, bright pink)
//   -> settling -> already bloomed (t=AFTERGLOW_T, dusty mauve afterglow — never all the way
//   back to t=0, so the map keeps a visible trail behind the travelling front instead of
//   reverting to a flat, "dead" grey once the wave has passed).
// The one-shot burst (fireBloomBurst/pulseDot) is a separate, much shorter flourish layered on
// top of this at the exact moment the front reaches a station.
function stationStyle(bloomDoy, frontDoy) {
  if (bloomDoy == null) return null;
  const delta = frontDoy - bloomDoy;
  let t;
  if (delta <= -RISE) t = 0;
  else if (delta < 0) t = 1 - (-delta) / RISE;
  else if (delta < FADE) t = 1 - (delta / FADE) * (1 - AFTERGLOW_T);
  else t = AFTERGLOW_T;
  return { fill: colorScale(t), opacity: .55 + t * .45 };
}

// A restrained one-shot flourish at the moment a station's bloom is reached: a thin expanding
// ring and 2-4 particles drifting a few px outward, both fading out and removed from the DOM —
// never a persistent element, never a glow filter, never more than a handful of px in size.
function fireBloomBurst(layer, cx, cy) {
  layer.append('circle')
    .attr('cx', cx).attr('cy', cy).attr('r', 3)
    .attr('fill', 'none').attr('stroke', PINK).attr('stroke-width', 1).attr('opacity', .55)
    .transition().duration(650).ease(d3.easeCubicOut)
    .attr('r', 13).attr('opacity', 0)
    .remove();

  const n = 2 + Math.floor(Math.random() * 3); // 2-4
  for (let i = 0; i < n; i++) {
    const angle = Math.random() * Math.PI * 2;
    const dist = 4 + Math.random() * 4; // only a few px outward
    layer.append('circle')
      .attr('cx', cx).attr('cy', cy).attr('r', 1).attr('fill', PINK).attr('opacity', .8)
      .transition().delay(i * 20).duration(430).ease(d3.easeCubicOut)
      .attr('cx', cx + Math.cos(angle) * dist).attr('cy', cy + Math.sin(angle) * dist)
      .attr('opacity', 0)
      .remove();
  }
}

// Brief size pulse on the station dot itself — quick rise, slightly slower settle. No bounce.
function pulseDot(sel) {
  sel.transition().duration(160).ease(d3.easeCubicOut).attr('r', 4.8)
    .transition().duration(420).ease(d3.easeCubicIn).attr('r', 2.4);
}

export default function SakuraFrontMap({ data }) {
  const ref = useRef(null);
  const timelineRef = useRef(null);
  const stateRef = useRef(null);
  const timelineStateRef = useRef(null);
  const firedRef = useRef(new Set());
  const playedRef = useRef(false);
  const timerRef = useRef(null);
  const pauseTimerRef = useRef(null);
  const runIdRef = useRef(0);
  const currentFrontRef = useRef(null);
  const [hover, setHover] = useState(null);
  const [coastline, setCoastline] = useState(null);
  const [hasStarted, setHasStarted] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isEnded, setIsEnded] = useState(false);
  const stations = useMemo(() => withBloomDoy(data, uniqueStations(data)), [data]);
  // The real, unpadded date range of the actual 2001 bloom observations — this is what the
  // timeline displays and what its 0..1 progress is measured against, per "derive the displayed
  // date from the SAME temporal scale driving the station bloom animation".
  const coreDomain = useMemo(() => {
    const valid = stations.filter(s => s.bloomDoy != null);
    return d3.extent(valid, s => s.bloomDoy);
  }, [stations]);
  const bloomDomain = useMemo(() => {
    const [lo, hi] = coreDomain;
    // Padded so the sequence starts on a clean, fully-muted state (before the first rise) and
    // ends once the last station has settled into its afterglow. The timeline itself ignores
    // this padding and stays clamped to coreDomain, per "starts at the beginning of the
    // animation's actual date range" — it doesn't sit idle through the lead-in/trail-off.
    return [lo - RISE, hi + FADE];
  }, [coreDomain]);
  // Progress (0..1) across the full padded sweep <-> a real frontDoy value. The single shared
  // mapping every entry point (autoplay, resume-after-pause, resume-after-scrub) goes through,
  // so "one canonical currentDate/progress state" holds regardless of how playback got there.
  const frontDoyToT = (frontDoy) => Math.max(0, Math.min(1, (frontDoy - bloomDomain[0]) / (bloomDomain[1] - bloomDomain[0])));
  const tToFrontDoy = (t) => bloomDomain[0] + t * (bloomDomain[1] - bloomDomain[0]);

  // Starts (or resumes) the autonomous sweep. With no argument, resumes from wherever
  // currentFrontRef currently sits (a paused or scrubbed position); pass 0 to force a start
  // from the very beginning. Guarded by runIdRef so that if this is called again (repeated
  // replay/play clicks) while an old timer's callback is still queued for this frame, that
  // stale callback recognizes it's no longer the current run and stops itself instead of
  // fighting the new one — repeated clicks always leave exactly one timer alive.
  const stopTimer = () => {
    if (timerRef.current) { timerRef.current.stop(); timerRef.current = null; }
  };
  const clearPause = () => {
    if (pauseTimerRef.current) { clearTimeout(pauseTimerRef.current); pauseTimerRef.current = null; }
  };

  const playAnimation = (fromT) => {
    stopTimer();
    const startT = fromT != null ? fromT : frontDoyToT(currentFrontRef.current ?? bloomDomain[0]);
    const myRun = ++runIdRef.current;
    setIsPlaying(true);
    setIsEnded(false);
    timerRef.current = d3.timer((elapsed) => {
      if (runIdRef.current !== myRun) { timerRef.current.stop(); return; }
      const t = Math.min(1, startT + elapsed / DURATION_MS);
      applyFront(tToFrontDoy(t));
      if (t >= 1) { timerRef.current.stop(); setIsPlaying(false); setIsEnded(true); }
    });
  };

  // A short quiet beat between the map settling into its current state and the sweep actually
  // starting — used only for the first, scroll-triggered play (never for a manual resume or
  // for the single control's replay action, both of which continue/restart immediately).
  // Cancels any pending pause and stops any still-running sweep first, so calling this again
  // mid-pause always leaves exactly one pending start.
  const beginAfterPause = (fromT) => {
    clearPause();
    stopTimer();
    pauseTimerRef.current = setTimeout(() => {
      pauseTimerRef.current = null;
      playAnimation(fromT);
    }, START_PAUSE_MS);
  };

  // One control, three states: not yet playing / mid-pause -> PLAY (resumes exactly where it
  // left off, no pause); actively running -> PAUSE (freezes exactly where it is — map, timeline
  // and date all read from the same currentFrontRef, so nothing needs to move); reached the end
  // -> REPLAY (resets to JAN 04 and starts again immediately, no pause).
  const handleControlClick = () => {
    if (isEnded) {
      const s = stateRef.current;
      firedRef.current = new Set();
      if (s) {
        // Stop any in-flight pulse/ring/particle transitions before resetting, so nothing
        // fights the reset on the next frame. Also clear any inline fill/opacity a dot may be
        // holding from a hover in progress, so every station returns to its plain pre-bloom
        // CSS default.
        s.dots.interrupt().attr('r', 2.4).style('fill', null).style('opacity', null);
        s.effectsLayer.selectAll('*').interrupt().remove();
      }
      const ts = timelineStateRef.current;
      if (ts) { ts.current.interrupt(); ts.elapsed.interrupt(); }
      applyFront(bloomDomain[0]);
      playAnimation(0);
    } else if (isPlaying) {
      stopTimer();
      clearPause();
      setIsPlaying(false);
    } else {
      clearPause();
      playAnimation();
    }
  };

  // Real coastline geometry (Natural Earth, via the standard `world-atlas` dataset, Japan's
  // feature extracted once into public/data/japan-coastline.json) — not an illustrative shape.
  // See App.jsx's dataUrl comment: BASE_URL prefixes this correctly in both dev and the
  // GitHub Pages project-subpath build, where a root-relative '/data/...' path would break.
  useEffect(() => { fetch(`${import.meta.env.BASE_URL}data/japan-coastline.json`).then(r => r.json()).then(setCoastline) }, []);

  // Applies the continuous glow envelope to every station and fires each station's one-shot
  // burst exactly once, the instant the front first reaches it. Shared by the initial paint,
  // any rebuild (resize), and the autonomous timer, so behavior is identical in all three.
  const applyFront = (frontDoy) => {
    currentFrontRef.current = frontDoy;
    const s = stateRef.current;
    if (!s) return;
    s.dots.each(function (d) {
      const style = stationStyle(d.bloomDoy, frontDoy);
      const sel = d3.select(this);
      if (style) sel.style('fill', style.fill).style('opacity', style.opacity);
      if (d.bloomDoy != null && frontDoy >= d.bloomDoy && !firedRef.current.has(d.station)) {
        firedRef.current.add(d.station);
        const cx = +this.getAttribute('cx'), cy = +this.getAttribute('cy');
        fireBloomBurst(s.effectsLayer, cx, cy);
        pulseDot(sel);
      }
    });

    // Same frontDoy, reprojected onto the real (unpadded) date range for display — the
    // timeline is never a second, independently-paced clock. Clamped so it sits at the start
    // before the lead-in and holds at the end through the trail-off, rather than idling.
    const ts = timelineStateRef.current;
    if (ts) {
      const [lo, hi] = ts.domain;
      const tCore = Math.max(0, Math.min(1, (frontDoy - lo) / (hi - lo)));
      const x = ts.x0 + tCore * (ts.x1 - ts.x0);
      ts.elapsed.attr('x2', x);
      ts.marker.attr('cx', x);
      ts.markerHit.attr('cx', x);
      const labelX = Math.max(ts.x0 + 16, Math.min(ts.x1 - 16, x));
      // Once the marker reaches the endpoint, the floating current-date label would sit right
      // on top of (and duplicate) the fixed "MAY 18" end label — fade it out so only the fixed
      // endpoint label remains once the sweep is done.
      const atEnd = tCore >= 1;
      ts.current.attr('x', labelX).text(timelineLabel(Math.max(lo, Math.min(hi, frontDoy))))
        .style('opacity', atEnd ? 0 : null);
    }
  };

  useEffect(() => {
    if (!ref.current || !stations.length) return;
    const el = ref.current;
    const draw = () => {
      const width = el.clientWidth;
      // flexHeight is the true, unaffected flex-allocated box height (el is `flex:1` inside the
      // 100vh sticky stage) — this is what the headline and metadata's positions are computed
      // from, so it is never changed by anything below.
      const flexHeight = el.clientHeight || 480;

      // To enlarge the map beyond flexHeight without moving the headline/metadata (whose layout
      // depends only on flexHeight, not on this element's rendered content), the SVG canvas is
      // drawn taller than its box and allowed to visually overflow into the small genuinely-empty
      // margins above and below — never into the text itself.
      const bleedTop = 8, bleedBottom = 28;
      const height = flexHeight + bleedTop + bleedBottom;
      d3.select(el).selectAll('*').remove();
      const svg = d3.select(el).append('svg')
        .attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`)
        .style('margin-top', `-${bleedTop}px`);

      // Real station coordinates, real projection (Mercator fitted to the actual lat/lon
      // extent of the 102 stations) — no illustrative or invented geography.
      const points = { type: 'MultiPoint', coordinates: stations.map(s => [s.longitude, s.latitude]) };
      const padTop = 6, padBottom = 8;

      // Fit within a center-right zone rather than right-anchoring against the container edge.
      const zoneLeft = width * .24;
      const zoneRight = width * .81;
      const projection = d3.geoMercator().fitExtent([[zoneLeft, padTop], [zoneRight, height - padBottom]], points);

      // Same projection instance as the station dots below, so the coastline and the points it's
      // context for are guaranteed to align. Drawn first (behind the dots), static, no fill.
      if (coastline) {
        svg.append('path')
          .datum(coastline)
          .attr('class', 'japan-coastline')
          .attr('d', d3.geoPath(projection));
      }

      const dots = svg.append('g').selectAll('circle').data(stations, d => d.station).join('circle')
        .attr('class', 'station-dot')
        .attr('cx', d => projection([d.longitude, d.latitude])[0])
        .attr('cy', d => projection([d.longitude, d.latitude])[1])
        .attr('r', 2.4)
        .on('mouseenter', function (e, d) {
          setHover({ x: e.clientX, y: e.clientY, d });
          d3.select(this).style('fill', PINK).style('opacity', 1);
        })
        .on('mousemove', (e, d) => setHover({ x: e.clientX, y: e.clientY, d }))
        .on('mouseleave', function (e, d) {
          setHover(null);
          const frontDoy = currentFrontRef.current ?? bloomDomain[0];
          const s = stationStyle(d.bloomDoy, frontDoy);
          const sel = d3.select(this);
          if (s) sel.style('fill', s.fill).style('opacity', s.opacity);
          else sel.style('fill', null).style('opacity', null);
        });

      // Effects layer sits above the dots so bursts are visible over/around them.
      const effectsLayer = svg.append('g');

      stateRef.current = { dots, effectsLayer };
      applyFront(currentFrontRef.current ?? bloomDomain[0]);
    };
    draw();
    const ro = new ResizeObserver(draw);
    ro.observe(el);
    return () => ro.disconnect();
  }, [stations, coastline, bloomDomain]);

  // Quiet editorial time indicator — built once (it's a fixed-size diagram, not tied to the
  // map's own responsive width/projection). Its start/end labels and marker position are
  // derived from coreDomain, the same real bloom-date range the station animation itself uses.
  useEffect(() => {
    if (!timelineRef.current || !coreDomain[0]) return;
    const el = timelineRef.current;
    d3.select(el).selectAll('*').remove();
    const width = 400, height = 22, x0 = 54, x1 = width - 54, y = 14;
    const svg = d3.select(el).append('svg')
      .attr('width', '100%').attr('viewBox', `0 0 ${width} ${height}`).attr('preserveAspectRatio', 'xMidYMid meet');

    svg.append('text').attr('class', 'front-timeline-label').attr('x', 0).attr('y', y + 3).attr('text-anchor', 'start').text(timelineLabel(coreDomain[0]));
    svg.append('text').attr('class', 'front-timeline-label').attr('x', width).attr('y', y + 3).attr('text-anchor', 'end').text(timelineLabel(coreDomain[1]));

    svg.append('line').attr('class', 'front-timeline-track').attr('x1', x0).attr('x2', x1).attr('y1', y).attr('y2', y);
    const elapsed = svg.append('line').attr('class', 'front-timeline-elapsed')
      .attr('stroke', AFTERGLOW_COLOR).attr('x1', x0).attr('x2', x0).attr('y1', y).attr('y2', y);
    // Invisible, generously-sized strip along the whole track — lets a click/tap anywhere on
    // the timeline (not just exactly on the thin line) jump straight to that date.
    const seekHit = svg.append('rect').attr('class', 'front-timeline-hit')
      .attr('x', x0).attr('y', y - 9).attr('width', x1 - x0).attr('height', 18);
    const marker = svg.append('circle').attr('class', 'front-timeline-marker').attr('cx', x0).attr('cy', y).attr('r', 2.1);
    // Invisible, larger overlay on top of the visible marker dot — the actual drag target,
    // since the rendered dot itself (r=2.1) is too small to grab comfortably.
    const markerHit = svg.append('circle').attr('class', 'front-timeline-markerhit').attr('cx', x0).attr('cy', y).attr('r', 9);
    const current = svg.append('text').attr('class', 'front-timeline-current').attr('x', x0).attr('y', y - 8).attr('text-anchor', 'middle');

    const [lo, hi] = coreDomain;
    const scrubToX = (px) => {
      const clampedX = Math.max(x0, Math.min(x1, px));
      const tCore = (clampedX - x0) / (x1 - x0);
      applyFront(lo + tCore * (hi - lo));
    };
    // Dragging (or a plain click, which is just a drag with no movement) always pauses
    // autoplay and leaves the visualization sitting at the scrubbed date — the user presses
    // Play to continue from there. A hover-only radius bump gives quiet discoverability;
    // "hovering" tracks it through the drag itself so release doesn't shrink it prematurely.
    let hovering = false;
    markerHit
      .on('mouseenter', () => { hovering = true; marker.attr('r', 2.6); })
      .on('mouseleave', () => { hovering = false; marker.attr('r', 2.1); });
    const scrub = d3.drag()
      .on('start', (event) => {
        stopTimer();
        clearPause();
        setIsPlaying(false);
        setIsEnded(false);
        marker.attr('r', 3.2);
        svg.classed('is-dragging', true);
        scrubToX(event.x);
      })
      .on('drag', (event) => scrubToX(event.x))
      .on('end', () => {
        marker.attr('r', hovering ? 2.6 : 2.1);
        svg.classed('is-dragging', false);
      });
    seekHit.call(scrub);
    markerHit.call(scrub);

    timelineStateRef.current = { elapsed, marker, markerHit, current, x0, x1, domain: coreDomain };
    applyFront(currentFrontRef.current ?? bloomDomain[0]);
  }, [coreDomain, bloomDomain]);

  // Scroll only triggers the sequence — once section 04 is sufficiently in view, the animation
  // plays once, autonomously, to completion via its own timer, independent of further scrolling.
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const stage = el.closest('.front-sticky');
    if (!stage) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio >= .5 && !playedRef.current) {
        playedRef.current = true;
        io.disconnect();
        setHasStarted(true);
        applyFront(bloomDomain[0]);
        beginAfterPause(0);
      }
    }, { threshold: [0, .5, 1] });
    io.observe(stage);
    return () => { io.disconnect(); stopTimer(); clearPause(); };
  }, [bloomDomain]);

  return <>
    <div className="front-map-wrap">
      <div ref={ref} />
      {hover && <div className="tooltip" style={{ left: hover.x + 14, top: hover.y + 14 }}>
        <strong>{hover.d.station}</strong>
        <span>{hover.d.prefecture}</span>
      </div>}
    </div>
    <div className="front-info-row">
      <div className="front-timeline" ref={timelineRef} />
      {hasStarted && <button type="button" className="front-playpause" onClick={handleControlClick}>
        {/* All three states are always laid out (hidden via visibility, not display) so the
            button's own width is always the widest ("REPLAY"), and switching state never
            resizes or repositions it. */}
        <span className={!isPlaying && !isEnded ? '' : 'front-playpause-hidden'}><span className="front-playpause-icon">▶</span> PLAY</span>
        <span className={isPlaying && !isEnded ? '' : 'front-playpause-hidden'}><span className="front-playpause-icon">Ⅱ</span> PAUSE</span>
        <span className={isEnded ? '' : 'front-playpause-hidden'}><span className="front-playpause-icon">↻</span> REPLAY</span>
      </button>}
    </div>
  </>;
}
