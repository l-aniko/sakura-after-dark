// position:absolute, out of normal/flex flow entirely, so it can never affect a flex-row
// parent's item distribution (e.g. HERO) and never depends on chart/SVG/content sizing.
// Positioned relative to its nearest positioned ancestor — the viewport-sized panel/sticky
// layer it's mounted in — via the shared .scroll-mark rule. One implementation, used by both
// HERO (always visible) and CONNECTION (visibility toggled by its caller via opacity).
export default function ScrollCue({ innerRef, className = '' }) {
  return <div ref={innerRef} className={`scroll-mark${className ? ' ' + className : ''}`}>SCROLL <span>↓</span></div>;
}
