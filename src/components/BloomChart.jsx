import { useEffect, useMemo, useRef, useState } from 'react';
import * as d3 from 'd3';
import { tooltipBloomDate } from '../lib/tooltipFormat';

const fmtDate = d3.timeFormat('%d %b');

// LOWESS (locally weighted linear regression, tricube kernel). Computed only from the
// observed [x,y] pairs passed in — no interpolation of unobserved years. `bandwidth` is the
// fraction of nearest-by-x points used for each local fit.
function lowess(points, bandwidth = 0.3) {
  const n = points.length;
  if (n < 3) return points;
  const xs = points.map(p => p[0]);
  const ys = points.map(p => p[1]);
  const r = Math.max(2, Math.round(bandwidth * n));
  return points.map((_, i) => {
    const x0 = xs[i];
    const dists = xs.map(x => Math.abs(x - x0));
    const h = [...dists].sort((a, b) => a - b)[Math.min(r, n - 1)] || 1e-6;
    let sw = 0, swx = 0, swy = 0, swxy = 0, swx2 = 0;
    for (let j = 0; j < n; j++) {
      const u = dists[j] / h;
      if (u >= 1) continue;
      const w = (1 - u * u * u) ** 3;
      sw += w; swx += w * xs[j]; swy += w * ys[j]; swxy += w * xs[j] * ys[j]; swx2 += w * xs[j] * xs[j];
    }
    const denom = sw * swx2 - swx * swx;
    let yhat;
    if (Math.abs(denom) < 1e-9) {
      yhat = swy / sw;
    } else {
      const b = (sw * swxy - swx * swy) / denom;
      const a = (swy - b * swx) / sw;
      yhat = a + b * x0;
    }
    return [x0, yhat];
  });
}

export default function BloomChart({ data }) {
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  const bloom = useMemo(() => data.filter(d => Number.isFinite(d.bloomDoy)), [data]);
  const trend = useMemo(() => lowess(bloom.map(d => [d.year, d.bloomDoy]), .3), [bloom]);

  useEffect(() => {
    if (!ref.current || !bloom.length) return;
    const el = ref.current;
    const draw = () => {
      const width = el.clientWidth;
      const height = Math.max(430, Math.min(650, window.innerHeight * .62));
      const margin = { top: 26, right: 24, bottom: 56, left: 58 };
      d3.select(el).selectAll('*').remove();
      const svg = d3.select(el).append('svg').attr('width', width).attr('height', height).attr('viewBox', `0 0 ${width} ${height}`);
      const x = d3.scaleLinear().domain([801, 2015]).range([margin.left, width-margin.right]);
      const y = d3.scaleLinear().domain([d3.min(bloom,d=>d.bloomDoy)-4, d3.max(bloom,d=>d.bloomDoy)+4]).range([height-margin.bottom, margin.top]);
      const yTicks = [80,90,100,110,120].filter(v => v >= d3.min(bloom,d=>d.bloomDoy)-4 && v <= d3.max(bloom,d=>d.bloomDoy)+4);
      svg.append('g').attr('class','axis').attr('transform',`translate(0,${height-margin.bottom})`).call(d3.axisBottom(x).tickValues([801,1000,1200,1400,1600,1800,2000]).tickFormat(d3.format('d')));
      svg.append('g').attr('class','axis').attr('transform',`translate(${margin.left},0)`).call(d3.axisLeft(y).tickValues(yTicks).tickFormat(v => fmtDate(new Date(2000,0,v))));
      svg.append('g').selectAll('line.grid').data(yTicks).join('line').attr('x1',margin.left).attr('x2',width-margin.right).attr('y1',d=>y(d)).attr('y2',d=>y(d)).attr('class','grid');
      const trendLine = d3.line().x(d=>x(d[0])).y(d=>y(d[1]));
      svg.append('path').datum(trend).attr('d',trendLine).attr('class','bloom-trend');
      // Tuck the label right against the curve (no connector) by searching for a spot the
      // eye reads as "belonging" to the line: try years across 1300-1450 first (falling back
      // to nearby decades only if that band is too crowded there), hugging the curve from
      // just above and then just below, and only keep a placement whose measured bounding
      // box (via getBBox — real rendered text metrics, not an estimate) doesn't touch any dot.
      const trendAt = yr => trend.reduce((best,p)=>Math.abs(p[0]-yr) < Math.abs(best[0]-yr) ? p : best, trend[0]);
      const dotPx = bloom.map(d => ({ cx: x(d.year), cy: y(d.bloomDoy) }));
      const dotR = 2.3, pad = 4;
      const overlapsAnyDot = bbox => dotPx.some(p =>
        p.cx + dotR + pad >= bbox.x && p.cx - dotR - pad <= bbox.x + bbox.width &&
        p.cy + dotR + pad >= bbox.y && p.cy - dotR - pad <= bbox.y + bbox.height
      );
      const candidateYears = [];
      for (let yr = 1300; yr <= 1450; yr += 15) candidateYears.push(yr);
      for (let yr = 1150; yr < 1300; yr += 15) candidateYears.push(yr);
      for (let yr = 1450; yr <= 1600; yr += 15) candidateYears.push(yr);
      for (const yr of candidateYears) {
        const anchor = trendAt(yr);
        const labelX = x(anchor[0]);
        let placed = false;
        for (const side of [-1, 1]) {
          const labelY = y(anchor[1]) + side * 12;
          const label = svg.append('text').attr('class','trend-label').attr('x',labelX).attr('y',labelY).attr('text-anchor','middle').text('LONG-TERM TREND');
          if (!overlapsAnyDot(label.node().getBBox())) { placed = true; break; }
          label.remove();
        }
        if (placed) break;
      }
      svg.append('g').selectAll('circle').data(bloom).join('circle')
        .attr('cx',d=>x(d.year)).attr('cy',d=>y(d.bloomDoy)).attr('r',2.3).attr('class','bloom-dot')
        .on('mouseenter',(e,d)=>setHover({x:e.clientX,y:e.clientY,d})).on('mousemove',(e,d)=>setHover({x:e.clientX,y:e.clientY,d})).on('mouseleave',()=>setHover(null));
    };
    draw();
    const ro = new ResizeObserver(draw); ro.observe(el); return () => ro.disconnect();
  }, [bloom]);

  return <div className="chart-wrap"><div ref={ref}/>{hover && <div className="tooltip" style={{left:hover.x+14,top:hover.y+14}}><strong>{hover.d.year}</strong><span>Full bloom · {tooltipBloomDate(hover.d)}</span></div>}</div>;
}
