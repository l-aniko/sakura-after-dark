import { useEffect, useMemo, useState } from 'react';
import BloomChart from './components/BloomChart';
import HeatConnectionSection from './components/HeatConnectionSection';
import ScrollCue from './components/ScrollCue';
import SakuraFrontMap from './components/SakuraFrontMap';
import SourcesCredits from './components/SourcesCredits';

function Kicker({children}) { return <div className="kicker">{children}</div> }

export default function App(){
  const [kyoto,setKyoto]=useState([]);
  const [jma,setJma]=useState([]);
  // Generated at build time by scripts/fetch-sheet-data.mjs from the same Clean_Master data
  // (finite bloomDoy + finite tempEstimated) THE CONNECTION plots — replaces the previously
  // hardcoded r = -0.38 / "800 years..." copy. Seeded with today's known-good values so
  // there's no loading flash; the fetch below just confirms/updates them.
  const [stats,setStats]=useState({connection:{n:800,r:-0.3798008232219341}});
  // BASE_URL is '/' in dev and '/sakura-after-dark/' in the GitHub Pages build (see
  // vite.config.js) — root-relative '/data/...' paths would silently resolve to the wrong
  // origin-root URL once deployed under a project subpath, so every data fetch goes through
  // this instead.
  const dataUrl = path => `${import.meta.env.BASE_URL}data/${path}`;
  useEffect(()=>{fetch(dataUrl('kyoto.json')).then(r=>r.json()).then(rows=>setKyoto(rows.map(d=>({...d,year:+d.year,bloomDoy:d.bloomDoy==null?null:+d.bloomDoy,tempEstimated:d.tempEstimated==null?null:+d.tempEstimated,tempObserved:d.tempObserved==null?null:+d.tempObserved}))))},[]);
  useEffect(()=>{fetch(dataUrl('jma-sakura.json')).then(r=>r.json()).then(setJma)},[]);
  useEffect(()=>{fetch(dataUrl('stats.json')).then(r=>r.json()).then(setStats)},[]);
  const jmaStats = useMemo(()=>{
    if (!jma.length) return null;
    const stations = new Set(jma.map(d=>d.station));
    const prefectures = new Set(jma.map(d=>d.prefecture));
    const years = jma.map(d=>d.year).filter(Number.isFinite);
    return { stations: stations.size, prefectures: prefectures.size, yearMin: Math.min(...years), yearMax: Math.max(...years) };
  },[jma]);
  return <main>
    <section className="panel hero"><div><Kicker>Kyoto · 801—2015</Kicker><h1 className="hero-headline">SAKURA<br/><em>AFTER DARK</em></h1><p className="dek">A data story about twelve centuries of spring — and what changes when spring grows warmer.</p></div><ScrollCue/></section>

    <section className="panel bloom"><div className="section-head"><div><Kicker>01 · The bloom</Kicker><h2>WHEN DOES<br/>SPRING ARRIVE?</h2></div><p>Each point is one recorded full-bloom date in Kyoto. Missing years remain missing.</p></div>{kyoto.length ? <BloomChart data={kyoto}/> : <div className="loading">Loading bloom records…</div>}<div className="statement">EARLIER<span>.</span></div></section>

    {kyoto.length ? <HeatConnectionSection data={kyoto} stats={stats}/> : <section className="panel heat"><div className="loading">Loading temperature layer…</div></section>}

    <div className="panel front-scrolly"><div className="front-sticky"><div className="front-head"><Kicker>04 · Sakura front</Kicker><h2>SPRING<br/>MOVES NORTH.</h2></div>{jma.length ? <SakuraFrontMap data={jma}/> : <div className="loading">Loading station network…</div>}<div className="front-meta">{jmaStats ? <><div className="front-meta-primary">TYPICAL SEASON · 96 STATIONS · 47 PREFECTURES</div><div className="front-meta-secondary">MEDIAN FLOWERING DATE · 2001–2026</div></> : <div className="front-meta-primary">Loading station network…</div>}</div></div></div>

    <section className="panel end"><Kicker>End</Kicker><h2 className="hero-headline">1,200 YEARS.<br/><em>SPRING IS CHANGING.</em></h2><a className="end-back" href="https://lanikoworks.com/#dataviz">← LANIKOWORKS</a><a className="end-meta" href="https://lanikoworks.com/sakura-after-dark.html"><span className="end-meta-desc">DATA · METHODOLOGY · PROCESS</span><span className="end-meta-arrow">→</span><span className="end-meta-cta">VIEW CASE STUDY ↗</span></a></section>

    <SourcesCredits/>
  </main>
}
