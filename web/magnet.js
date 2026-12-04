// Magnetic controls: buttons, nav items and cards drift a few pixels toward a mouse pointer that nears them.
// Uses the CSS `translate` property so it never fights existing `transform` rules. Mouse only: touch has no hover.
const SEL = '.button,.react,.act,.side-nav a,.bottom-nav a,.brand,.compose-quick a,.scope-bar a,.tabs a,.feed-card,.market-card,.business-card,.photo-card,.features article,.side-card';
const SOFT = '.feed-card,.market-card,.business-card,.photo-card,.features article,.side-card';
export function startMagnet() {
  const ok = matchMedia('(hover: hover) and (pointer: fine)');
  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  if (!ok.matches) return;
  const state = new Map(); let mx = -1e4, my = -1e4, raf = 0, active = false;
  const step = () => {
    raf = 0; if (reduce.matches) { for (const [el] of state) el.style.translate = ''; state.clear(); return; }
    const vh = innerHeight, cand = [...document.querySelectorAll(SEL)], reads = [];
    for (const el of cand) {
      const r = el.getBoundingClientRect(); if (r.bottom < -150 || r.top > vh+150 || !r.width) continue;
      const s = state.get(el) || { x:0,y:0 }; reads.push([el,r,s]);
    }
    let moving = false;
    for (const [el,r,s] of reads) {
      const soft = el.matches(SOFT), R = soft ? 220 : 130, max = soft ? 3.5 : 9;
      const cx = r.left+r.width/2-s.x, cy = r.top+r.height/2-s.y;
      const dx = Math.max(r.left-s.x-mx,0,mx-(r.right-s.x)), dy = Math.max(r.top-s.y-my,0,my-(r.bottom-s.y));
      const d = Math.hypot(dx,dy), k = active && d < R ? Math.pow(1-d/R,2) : 0;
      const vx = mx-cx, vy = my-cy, len = Math.hypot(vx,vy) || 1;
      const tx = k ? vx/len*max*k*Math.min(1,len/60) : 0, ty = k ? vy/len*max*k*Math.min(1,len/60) : 0;
      s.x += (tx-s.x)*.2; s.y += (ty-s.y)*.2;
      if (Math.abs(s.x) < .02 && Math.abs(s.y) < .02 && !k) { s.x = s.y = 0; el.style.translate = ''; state.delete(el); continue; }
      moving = true; state.set(el,s); el.style.translate = s.x.toFixed(2)+'px '+s.y.toFixed(2)+'px';
    }
    if (moving || active) raf = requestAnimationFrame(step);
  };
  const wake = () => { if (!raf) raf = requestAnimationFrame(step); };
  addEventListener('pointermove',(e) => { if (e.pointerType !== 'mouse') return; mx = e.clientX; my = e.clientY; active = true; wake(); },{ passive:true });
  document.addEventListener('pointerleave',() => { active = false; wake(); });
  addEventListener('blur',() => { active = false; wake(); });
  addEventListener('scroll',() => { if (active) wake(); },{ passive:true });
}
