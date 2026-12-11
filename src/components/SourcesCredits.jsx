// Sources & credits colophon, below the End panel. Same wording as the case study's
// "Sources & credits" block (l-aniko.github.io/sakura-after-dark.html) — keep the two in step.
// Citations are taken from the NOAA/Aono dataset headers and checked against Crossref/DataCite;
// JMA attribution follows JMA's terms of use (source + statement that the data was edited).

const ext = { target: '_blank', rel: 'noopener noreferrer' };

function Doi({ id }) {
  return <a href={`https://doi.org/${id}`} {...ext}>doi:{id}</a>;
}

export default function SourcesCredits() {
  const licensesUrl = `${import.meta.env.BASE_URL}THIRD_PARTY_LICENSES.txt`;
  return <footer className="credits" aria-labelledby="credits-title">
    <h2 className="credits-title" id="credits-title">Sources &amp; credits</h2>
    <div className="credits-grid">
      <div className="credits-group">
        <h3>Kyoto · flowering dates &amp; reconstructed March temperatures</h3>
        <p>Aono, Y., Saito, S. &amp; Kazui, K. (2019). <em>NOAA/WDS Paleoclimatology – Kyoto, Japan 1,200 Year Cherry Tree Flowering Dates and March Temperature Reconstructions.</em> NOAA National Centers for Environmental Information. <Doi id="10.25921/1xy4-ht08" /></p>
        <p className="credits-sub">Based on:</p>
        <ul>
          <li>Aono, Y. &amp; Omoto, Y. (1994). Estimation of temperature at Kyoto since the 11th century using flowering data of cherry trees in old documents. <em>Journal of Agricultural Meteorology</em>, 49(4), 263–272. <Doi id="10.2480/agrmet.49.263" /></li>
          <li>Aono, Y. &amp; Kazui, K. (2008). Phenological data series of cherry tree flowering in Kyoto, Japan, and its application to reconstruction of springtime temperatures since the 9th century. <em>International Journal of Climatology</em>, 28(7), 905–914. <Doi id="10.1002/joc.1594" /></li>
          <li>Aono, Y. &amp; Saito, S. (2010). Clarifying springtime temperature reconstructions of the medieval period by gap-filling the cherry blossom phenological data series at Kyoto, Japan. <em>International Journal of Biometeorology</em>, 54(2), 211–219. <Doi id="10.1007/s00484-009-0272-x" /></li>
          <li>Aono, Y. (2011). <em>Time Studies</em>, 4, 17–29. In Japanese with English abstract.</li>
          <li>Aono, Y. (2012). <em>Chikyu Kankyo (Global Environment)</em>, 17, 21–29. In Japanese.</li>
        </ul>
        <p>The flowering series also includes earlier compilations by Taguchi (1939) and Sekiguchi (1969). March temperatures were reconstructed by Aono &amp; Saito (2010) for 801–1400 and by Aono &amp; Kazui (2008) from 1401, partly modified by Aono (2012).</p>
      </div>
      <div>
        <div className="credits-group">
          <h3>Japan · station network</h3>
          <p>Source: Japan Meteorological Agency website, <span lang="ja">生物季節観測の情報</span> (phenological observations): past sakura flowering and full-bloom dates. <a href="https://www.data.jma.go.jp/sakura/data/index.html" {...ext}>data.jma.go.jp/sakura/data</a></p>
          <p>Created by Anikó Lukácsovics based on these JMA tables. Flowering and full-bloom dates for 2001–2026 were extracted with Apps Script, restructured, enriched with station locations and summarised as median flowering dates. Missing observations remain missing. This is processed data, not an official JMA product. JMA content is used under the Public Data License (Version 1.0), compatible with CC BY 4.0.</p>
        </div>
        <div className="credits-group">
          <h3>Map &amp; software</h3>
          <p>Japan coastline: Natural Earth (public domain), via world-atlas by Mike Bostock (ISC License).</p>
          <p>Built with React, D3.js and Vite. <a href={licensesUrl} {...ext}>Third-party licence notices</a></p>
          <p><a href="https://lanikoworks.com/privacy.html">Privacy policy</a> · <button type="button" className="credits-button" data-cookie-settings>Cookie settings</button></p>
        </div>
      </div>
    </div>
  </footer>;
}
