// Cinematic Cleveland skyline: a fixed canvas behind the whole app, drawn procedurally (no image
// downloads, ~10 KB), with time-of-day lighting, parallax depth, a Lake Erie reflection, and a
// "magnetic" pointer that pulls the scene and nearby controls toward it.
// Power rules: reduced motion / data saver / low-memory phones get one still frame and no loop.

const NOON = 12;
// Keyframes by local hour. sky: top, mid, horizon. b: far, mid, near building tints. glow: sun/moon halo.
const KEYS = [
  [0,  { sky:['#050a18','#0b1630','#1a2a4a'], b:['#22345a','#14223d','#0a1226'], glow:'#7d8fbf', ga:.18, win:1,  stars:1,  water:['#0d1a30','#050a14'] }],
  [5,  { sky:['#070d1f','#12213f','#2a3a5c'], b:['#26395e','#16243f','#0b1328'], glow:'#8a99c4', ga:.18, win:.95, stars:.9, water:['#0f1c34','#060b16'] }],
  [6.3,{ sky:['#33466e','#d58a7a','#ffcf9a'], b:['#6f6c86','#3a3a58','#1f2038'], glow:'#ffd29a', ga:.75, win:.5,  stars:.1, water:['#c88f86','#2a2c4a'] }],
  [8,  { sky:['#6ea6df','#a9cdee','#e8eef0'], b:['#9db4c8','#6f8aa3','#3d5568'], glow:'#fff3d0', ga:.5,  win:.05, stars:0,  water:['#9bbbd4','#3b5d78'] }],
  [16.5,{sky:['#6ea6df','#b3d2ec','#f0efe2'], b:['#9db4c8','#6f8aa3','#3d5568'], glow:'#fff0c8', ga:.5,  win:.05, stars:0,  water:['#9bbbd4','#3b5d78'] }],
  [18, { sky:['#46628f','#e0937a','#ffc27a'], b:['#7e7490','#483e5c','#241f38'], glow:'#ffb877', ga:.85, win:.45, stars:.1, water:['#d2907a','#2c2a48'] }],
  [19, { sky:['#1d2a52','#7a5280','#f08a6a'], b:['#4a4670','#2a2748','#12122a'], glow:'#ff9d6c', ga:.8,  win:.85, stars:.4, water:['#7a4f6e','#141a38'] }],
  [20.3,{sky:['#070d1f','#12213f','#2a3a5c'], b:['#26395e','#16243f','#0b1328'], glow:'#8a99c4', ga:.18, win:1,  stars:1,  water:['#0f1c34','#060b16'] }],
  [24, { sky:['#050a18','#0b1630','#1a2a4a'], b:['#22345a','#14223d','#0a1226'], glow:'#7d8fbf', ga:.18, win:1,  stars:1,  water:['#0d1a30','#050a14'] }]
];
// Photo plates: real imagery drives the scene when present; the drawn skyline is the instant first paint and fallback.
// water / horizon are fractions of the image, so each plate says where its lake is.
const FRAME = { water:{ x:0, y:.675, w:1, h:.325 }, horizon:.6, focus:{ x:.56, wide:.3, y:.58 }, at:.66 };   // all three plates share one framing
export const PLATES = {
  dusk:   { src:'/photos/cleveland-dusk.webp', ...FRAME },
  night:  { src:'/photos/cleveland-night.webp', ...FRAME },
  winter: { src:'/photos/cleveland-winter.webp', ...FRAME }        // snowy night, shown all day December through February
};
const OVERRIDE = { winter:1, night:1, dawn:6.3, day:12, golden:18, dusk:19.2 };

const hex = (h) => [1,3,5].map((i) => parseInt(h.slice(i,i+2),16));
const mix = (a,b,t) => { const x = hex(a), y = hex(b); return '#'+x.map((v,i) => Math.round(v+(y[i]-v)*t).toString(16).padStart(2,'0')).join(''); };
const lerp = (a,b,t) => a+(b-a)*t;
function palette(hour) {
  let i = 1; while (i < KEYS.length-1 && KEYS[i][0] < hour) i++;
  const [h0,a] = KEYS[i-1], [h1,b] = KEYS[i];
  const t = Math.min(1,Math.max(0,(hour-h0)/(h1-h0)));
  const col = (x,y) => x.map((c,k) => mix(c,y[k],t));
  return { sky:col(a.sky,b.sky), b:col(a.b,b.b), water:col(a.water,b.water), glow:mix(a.glow,b.glow,t),
    ga:lerp(a.ga,b.ga,t), win:lerp(a.win,b.win,t), stars:lerp(a.stars,b.stars,t) };
}
const rng = (seed) => () => { seed |= 0; seed = seed+0x6D2B79F5|0; let t = Math.imul(seed^seed>>>15,1|seed); t = t+Math.imul(t^t>>>7,61|t)^t; return ((t^t>>>14)>>>0)/4294967296; };
const mk = (w,h) => { const c = document.createElement('canvas'); c.width = Math.ceil(w); c.height = Math.ceil(h); return c; };

export function startSkyline() {
  if (document.getElementById('scene')) return;
  const host = document.createElement('div');
  host.id = 'scene'; host.setAttribute('aria-hidden','true');
  const view = document.createElement('canvas');
  host.appendChild(view);
  document.body.prepend(host);
  const ctx = view.getContext('2d',{ alpha:false });

  const reduce = matchMedia('(prefers-reduced-motion: reduce)');
  const coarse = matchMedia('(hover: none), (pointer: coarse)').matches;
  const lowPower = () => navigator.connection?.saveData || (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 2);
  let slow = false;
  const still = () => reduce.matches || lowPower() || slow || navigator.webdriver;   // automation and slow devices get a still frame
  const forced = new URLSearchParams(location.search).get('scene');

  let cost = 0, n = 0, W = 0, H = 0, D = 1, pad = 0, L = null, lastBuild = 0, raf = 0, lastFrame = 0;
  const hourNow = () => forced && OVERRIDE[forced] !== undefined ? OVERRIDE[forced] : new Date().getHours()+new Date().getMinutes()/60;

  // Pointer / tilt / scroll state. Everything eases toward its target so motion feels weighty, not twitchy.
  const p = { x:.5, y:.5, tx:.5, ty:.5, on:0, ton:0, lx:0, ly:0 };
  let scrollY = 0, tilt = { x:0, y:0 };

  function build() {
    W = innerWidth; H = innerHeight; D = Math.min(devicePixelRatio || 1, coarse ? 1.25 : 1.5);
    view.width = Math.round(W*D); view.height = Math.round(H*D);
    pad = Math.round(Math.max(28,W*.045));
    const cw = W+pad*2, ch = H+pad*2, hour = hourNow(), pal = palette(hour), R = rng(2044);
    const q = Math.min(H*.092,W*.12);              // one design unit; everything scales from it
    const base = ch*.745;                          // waterline
    const layer = () => { const c = mk(cw*D,ch*D); const x = c.getContext('2d'); x.scale(D,D); return [c,x]; };
    const [skyC,sx] = layer(), [farC,fx] = layer(), [midC,mx] = layer(), [litC,lx] = layer(), [nearC,nx] = layer(), [waterC,wx] = layer();

    // Sky: three-stop gradient, halo near the horizon, stars, soft high cloud bands.
    let g = sx.createLinearGradient(0,0,0,base);
    g.addColorStop(0,pal.sky[0]); g.addColorStop(.55,pal.sky[1]); g.addColorStop(1,pal.sky[2]);
    sx.fillStyle = g; sx.fillRect(0,0,cw,ch);
    const gx = cw*(hour < 12 ? .3 : .68), gy = base-q*1.2;
    g = sx.createRadialGradient(gx,gy,0,gx,gy,Math.max(cw,ch)*.6);
    g.addColorStop(0,pal.glow+Math.round(pal.ga*255).toString(16).padStart(2,'0')); g.addColorStop(1,pal.glow+'00');
    sx.fillStyle = g; sx.fillRect(0,0,cw,ch);
    if (pal.stars > .02) for (let i = 0; i < cw*ch/5200; i++) {
      const y = R()*base*.78, a = (.25+R()*.75)*pal.stars*(1-y/(base*.9));
      sx.fillStyle = 'rgba(235,240,255,'+a.toFixed(2)+')'; const s = R() < .08 ? 1.6 : .9; sx.fillRect(R()*cw,y,s,s);
    }
    for (let i = 0; i < 6; i++) {          // long cinematic cloud streaks catching the glow
      const cy = base*(.18+R()*.5), cx = R()*cw, rw = cw*(.25+R()*.3);
      const cg = sx.createRadialGradient(cx,cy,0,cx,cy,rw);
      cg.addColorStop(0,mix(pal.sky[2],'#ffffff',.35)+'3a'); cg.addColorStop(1,pal.sky[1]+'00');
      sx.save(); sx.translate(0,cy); sx.scale(1,.07); sx.translate(0,-cy); sx.fillStyle = cg; sx.fillRect(cx-rw,cy-rw,rw*2,rw*2); sx.restore();
    }

    // A building: gradient body, rim light on the glow-facing edge, window grid.
    const tower = (c,lit,x,w,h,tint,o = {}) => {
      const y = base-h, bg = c.createLinearGradient(x,0,x+w,0);
      bg.addColorStop(0,mix(tint,pal.glow,.16*pal.ga)); bg.addColorStop(.35,tint); bg.addColorStop(1,mix(tint,'#000000',.22));
      c.fillStyle = bg; (o.shape || ((cc) => cc.fillRect(x,y,w,h)))(c,x,y,w,h);
      c.fillStyle = mix(tint,pal.glow,.55)+'66'; c.fillRect(x,y,Math.max(1,w*.045),h);
      const cwid = o.cell || q*.1, chei = (o.cell || q*.1)*1.45, rows = Math.floor((h-q*.2)/chei), cols = Math.floor((w-q*.08)/cwid);
      const ox = x+(w-cols*cwid)/2;
      for (let r = 1; r < rows; r++) for (let k = 0; k < cols; k++) {
        const on = R() < pal.win*(o.lit ?? .5);
        const wxp = ox+k*cwid+cwid*.2, wyp = y+r*chei+chei*.2;
        if (on) { lit.fillStyle = R() < .18 ? '#cfe6ff' : '#ffd89a'; lit.fillRect(wxp,wyp,cwid*.58,chei*.55); }
        else { c.fillStyle = mix(tint,'#ffffff',.07)+(pal.win < .3 ? '88' : '44'); c.fillRect(wxp,wyp,cwid*.58,chei*.55); }
      }
    };
    const fill = (c,l,from,to,hmin,hmax,wmin,wmax,tint,o) => { for (let x = from; x < to;) { const w = q*(wmin+R()*(wmax-wmin)); tower(c,l,x,w,q*(hmin+R()*(hmax-hmin)),tint,o); x += w*(.55+R()*.5); } };

    const noLit = mx;                                           // far layer windows stay unlit (too distant to read)
    fill(fx,noLit,-q,cw+q,1.1,2.8,.7,1.5,pal.b[0],{ cell:q*.07,lit:.2 });
    // Haze over the far layer for atmospheric depth.
    g = fx.createLinearGradient(0,base-q*3.5,0,base); g.addColorStop(0,pal.sky[2]+'00'); g.addColorStop(1,pal.sky[2]+'aa'); fx.fillStyle = g; fx.fillRect(0,base-q*3.5,cw,q*3.5);

    // Mid layer: filler plus Cleveland's landmarks, placed as fractions of the visible width.
    fill(mx,lx,-q,cw+q,1.4,3.4,.8,1.6,pal.b[1]);
    const at = (f) => pad+W*f;
    const tint = pal.b[1];
    // 200 Public Square: broad flat-topped slab with a lit crown notch.
    { const w = q*1.5, x = at(.47)-w/2, h = q*3.9;
      tower(mx,lx,x,w,h,tint,{ lit:.6 }); mx.fillStyle = mix(tint,'#000000',.35); mx.fillRect(x+w*.3,base-h,w*.4,q*.18); }
    // Huntington Building: slender, with a rooftop pavilion.
    { const w = q*1.0, x = at(.72)-w/2, h = q*4.1;
      tower(mx,lx,x,w,h,tint,{ lit:.6 }); mx.fillStyle = mix(tint,'#000000',.2); mx.fillRect(x+w*.28,base-h-q*.35,w*.44,q*.35); }
    // Terminal Tower: wide base, tall shaft, stepped setbacks, pyramidal crown and lantern.
    { const cx = at(.34), bw = q*2.1, h = q*5.5, sw = q*1.05, tiers = [[0,.34,1],[.34,.62,.78],[.62,.82,.58],[.82,.94,.4]];
      tower(mx,lx,cx-bw/2,bw,h*.3,tint,{ lit:.65 });
      for (const [a,b,k] of tiers) { const w = sw*k*1.45, top = base-h*b, bot = base-h*a; const bgc = mx.createLinearGradient(cx-w/2,0,cx+w/2,0);
        bgc.addColorStop(0,mix(tint,pal.glow,.2*pal.ga)); bgc.addColorStop(.4,tint); bgc.addColorStop(1,mix(tint,'#000000',.25)); mx.fillStyle = bgc; mx.fillRect(cx-w/2,top,w,bot-top);
        for (let r = 0; r < (bot-top)/(q*.14); r++) for (let k2 = 0; k2 < w/(q*.1)-1; k2++) if (R() < pal.win*.6) { lx.fillStyle = '#ffd89a'; lx.fillRect(cx-w/2+q*.05+k2*q*.1,top+q*.05+r*q*.14,q*.058,q*.08); } }
      const cw2 = sw*.58; mx.fillStyle = mix(tint,'#000000',.1);
      mx.beginPath(); mx.moveTo(cx-cw2/2,base-h*.94); mx.lineTo(cx,base-h-q*.9); mx.lineTo(cx+cw2/2,base-h*.94); mx.closePath(); mx.fill();
      mx.fillRect(cx-q*.025,base-h-q*1.35,q*.05,q*.5); }
    // Key Tower: Cleveland's tallest. Chamfered shaft, stepped pyramid crown, mast.
    { const cx = at(.6), w = q*1.5, h = q*7;
      tower(mx,lx,cx-w/2,w,h*.86,tint,{ lit:.7 });
      for (let i = 0; i < 4; i++) { const k = 1-i*.22, top = base-h*(.86+i*.034); const ww = w*k;
        const bgc = mx.createLinearGradient(cx-ww/2,0,cx+ww/2,0); bgc.addColorStop(0,mix(tint,pal.glow,.2*pal.ga)); bgc.addColorStop(.4,tint); bgc.addColorStop(1,mix(tint,'#000000',.25));
        mx.fillStyle = bgc; mx.fillRect(cx-ww/2,top,ww,h*.036); }
      mx.fillStyle = tint; mx.beginPath(); mx.moveTo(cx-w*.17,base-h*.98); mx.lineTo(cx,base-h-q*.6); mx.lineTo(cx+w*.17,base-h*.98); mx.fill();
      mx.fillRect(cx-q*.02,base-h-q*1.4,q*.04,q*.9);
      lx.fillStyle = '#ffd89a'; lx.fillRect(cx-w*.06,base-h*.9,w*.12,h*.07); }                 // glowing crown band
    // Near layer: low waterfront buildings, stadium-ish shapes, hazy edge to ground the scene.
    fill(nx,lx,-q,cw+q,.55,1.35,.9,2.1,pal.b[2],{ lit:.4,cell:q*.12 });
    const dock = nx.createLinearGradient(0,base-q*.2,0,base+q*.05); dock.addColorStop(0,pal.b[2]+'00'); dock.addColorStop(1,pal.b[2]); nx.fillStyle = dock; nx.fillRect(0,base-q*.2,cw,q*.25);
    nx.fillStyle = pal.b[2]; nx.fillRect(0,base,cw,q*.08);
    // Aviation beacons are drawn live (they blink), so remember where the two tallest roofs are.
    const beacons = [[at(.6),base-q*7-q*1.4],[at(.34),base-q*5.5-q*1.35]];

    // Lake Erie: gradient water + a cached mirror of the skyline for the animated reflection.
    g = wx.createLinearGradient(0,base,0,ch); g.addColorStop(0,pal.water[0]); g.addColorStop(1,pal.water[1]);
    wx.fillStyle = g; wx.fillRect(0,base,cw,ch-base);
    const mirror = mk(cw*D,(ch-base)*D), mc = mirror.getContext('2d');
    mc.save(); mc.scale(1,-1); for (const c of [midC,nearC]) mc.drawImage(c,0,(base*D)-c.height,cw*D,c.height,0,-(ch-base)*D,cw*D,c.height); mc.restore();
    // Lit windows reflect too.
    mc.save(); mc.scale(1,-1); mc.globalAlpha = .9; mc.drawImage(litC,0,(base*D)-litC.height,cw*D,litC.height,0,-(ch-base)*D,cw*D,litC.height); mc.restore();

    L = { skyC,farC,midC,litC,nearC,waterC,mirror,cw,ch,base,q,pal,beacons,hour };
    lastBuild = performance.now();
  }

  function frame(t) {
    if (!L) return;
    if (photo.img) return photoFrame(t);
    const { cw,ch,base,q,pal } = L, s = t/1000;
    // Ease pointer + light.
    p.x += (p.tx-p.x)*.06; p.y += (p.ty-p.y)*.06; p.on += (p.ton-p.on)*.08;
    const px = (p.x-.5)+tilt.x, py = (p.y-.5)+tilt.y, sy = Math.min(scrollY,H*1.2)/H;
    const off = (k,v = 1) => [-pad-px*W*k, -pad-py*H*k*.6-sy*H*k*v*.5];
    ctx.setTransform(D,0,0,D,0,0);
    const draw = (c,k,v) => { const [x,y] = off(k,v); ctx.drawImage(c,x,y,cw,ch); };
    draw(L.skyC,.004,.1); draw(L.farC,.012,.45); draw(L.midC,.022,.7); draw(L.nearC,.045,1.0);

    // Water + animated reflection: horizontal strips nudged by travelling sine waves; the swell grows near the pointer.
    const [nx0,ny0] = off(.045,1), wy = ny0+base, wh = ch-base;
    ctx.drawImage(L.waterC,0,base,cw,wh,nx0,wy,cw,wh);
    const mx0 = p.x*W+pad, strips = Math.ceil(wh/(coarse ? 5 : 3));
    const sh = wh/strips;
    ctx.save(); ctx.beginPath(); ctx.rect(0,wy,W,H-wy); ctx.clip();
    for (let i = 0; i < strips; i++) {
      const f = i/strips, y = wy+i*sh, near = Math.max(0,1-Math.abs(mx0-(pad+W*.5))/W);
      const amp = (1.2+f*5)*(still() ? 0 : 1)*(1+p.on*near*.9);
      const dx = Math.sin(s*1.15+i*.55)*amp+Math.sin(s*.6+i*.21)*amp*.6;
      ctx.globalAlpha = .62*(1-f*.9)*(pal.win > .5 ? 1 : .8);
      ctx.drawImage(L.mirror,0,i*sh*D,cw*D,Math.max(1,sh*D),nx0+dx,y,cw,sh+.6);
    }
    ctx.restore();
    // Specular glints dancing on the water.
    if (!still()) { ctx.globalAlpha = 1; for (let i = 0; i < 28; i++) { const y = wy+((i*37.7+s*3)%wh), x = ((i*173.3+Math.sin(s*.4+i)*40+W)%W); const a = (.5+.5*Math.sin(s*2.1+i*3.1))*.2*(1-(y-wy)/wh); ctx.fillStyle = 'rgba(255,240,210,'+a.toFixed(3)+')'; ctx.fillRect(x,y,10+(i%5)*6,1); } }

    // A slow freighter on the horizon, for scale and life.
    if (!still()) { const sxp = ((s*4)%(W+300))-150, syp = wy+wh*.08; ctx.fillStyle = pal.b[2]; ctx.fillRect(sxp,syp-5,46,5); ctx.fillRect(sxp+34,syp-12,8,7); ctx.fillStyle = '#ffd89a'; ctx.fillRect(sxp+37,syp-10,2,2); }

    // The magnet: windows within reach of the pointer flare up, as if the city leaned toward it.
    if (p.on > .02 && L.litC) {
      const r = Math.min(W,H)*.34, cx = p.x*W, cy = p.y*H, size = Math.ceil(r*2*D), tmp = (L.tmp ||= mk(size,size));
      if (tmp.width !== size) { tmp.width = size; tmp.height = size; }
      const tc = tmp.getContext('2d'); tc.setTransform(1,0,0,1,0,0); tc.globalCompositeOperation = 'source-over'; tc.clearRect(0,0,size,size);
      const [lx,ly] = off(.022,.7);
      tc.drawImage(L.litC,(cx-r-lx)*D,(cy-r-ly)*D,size,size,0,0,size,size);
      tc.globalCompositeOperation = 'destination-in';
      const rg = tc.createRadialGradient(size/2,size/2,0,size/2,size/2,size/2); rg.addColorStop(0,'rgba(0,0,0,'+Math.min(1,p.on)+')'); rg.addColorStop(1,'rgba(0,0,0,0)');
      tc.fillStyle = rg; tc.fillRect(0,0,size,size);
      ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = .9; ctx.drawImage(tmp,cx-r,cy-r,r*2,r*2); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
      const bg = ctx.createRadialGradient(cx,cy,0,cx,cy,r*1.2); bg.addColorStop(0,'rgba(255,214,150,'+(.1*p.on).toFixed(3)+')'); bg.addColorStop(1,'rgba(255,214,150,0)');
      ctx.fillStyle = bg; ctx.fillRect(cx-r*1.2,cy-r*1.2,r*2.4,r*2.4);
    }
    // Aviation beacons blink on the two tallest roofs.
    for (let i = 0; i < L.beacons.length; i++) { const [bx,by] = L.beacons[i], [ox,oy] = off(.022,.7), a = still() ? .8 : Math.max(0,Math.sin(s*2.2+i*1.7)); if (pal.win > .3) { ctx.fillStyle = 'rgba(255,60,50,'+(a*.95).toFixed(2)+')'; ctx.beginPath(); ctx.arc(bx+ox,by+oy,2,0,7); ctx.fill(); } }
    // Vignette to focus the eye toward the skyline.
    const vg = ctx.createRadialGradient(W/2,H*.62,Math.min(W,H)*.35,W/2,H*.62,Math.max(W,H)*.85); vg.addColorStop(0,'rgba(0,0,0,0)'); vg.addColorStop(1,'rgba(4,8,16,.38)');
    ctx.fillStyle = vg; ctx.fillRect(0,0,W,H);
  }


  // ---- Photo mode ----
  const photo = { img:null, plate:null, fog:null, grain:null, fade:0 };
  function loadPlate() {
    const hour = hourNow(), month = new Date().getMonth(), night = hour >= 20 || hour < 6;
    const pick = forced && PLATES[forced] ? forced : (month === 11 || month <= 1) ? 'winter' : night ? 'night' : 'dusk';   // winter plate all day, Dec through Feb
    const plate = PLATES[pick];
    if (!plate) return;
    const img = new Image(); img.decoding = 'async'; img.src = plate.src;
    img.decode().then(() => { photo.img = img; photo.plate = plate; photo.fade = 0; prepPhoto(); kick(); if (still()) frame(0); }).catch(() => {});
  }
  function prepPhoto() {
    // Lake fog: a wide strip of soft blobs that drifts across the horizon.
    const fw = Math.ceil(W*2), fh = Math.ceil(H*.35), f = mk(fw,fh), fx = f.getContext('2d'), R = rng(7);
    for (let i = 0; i < 70; i++) { const x = R()*fw, y = fh*(.35+R()*.4), r = fh*(.15+R()*.35), g = fx.createRadialGradient(x,y,0,x,y,r);
      g.addColorStop(0,'rgba(225,215,235,.16)'); g.addColorStop(1,'rgba(225,215,235,0)'); fx.fillStyle = g; fx.fillRect(x-r,y-r,r*2,r*2); }
    photo.fog = f;
    // Film grain tile.
    const gt = mk(160,160), gx = gt.getContext('2d'), d = gx.createImageData(160,160);
    for (let i = 0; i < d.data.length; i += 4) { const v = Math.random()*255; d.data[i] = d.data[i+1] = d.data[i+2] = v; d.data[i+3] = 22; }
    gx.putImageData(d,0,0); photo.grain = ctx.createPattern(gt,'repeat');
  }
  function photoFrame(t) {
    const { img, plate } = photo, s = t/1000, moving = !still();
    p.x += (p.tx-p.x)*.06; p.y += (p.ty-p.y)*.06; p.on += (p.ton-p.on)*.08;
    const px = (p.x-.5)+tilt.x, py = (p.y-.5)+tilt.y, sy = Math.min(scrollY,H*1.2)/H;
    const iw = img.naturalWidth, ih = img.naturalHeight;
    // Cover-fit with headroom, slow "camera drift", pointer parallax, and a little rise on scroll.
    const zoom = 1.12+(moving ? Math.sin(s*.045)*.025 : 0), sc = Math.max(W/iw,H/ih)*zoom, dw = iw*sc, dh = ih*sc;
    const fx = W > H*1.1 ? (plate.focus.wide ?? plate.focus.x) : plate.focus.x, fy = plate.focus.y;   // wide screens: push the towers right of the headline
    let x = W/2-dw*fx+(dw*fx-W/2)*.0, y = H*(plate.at ?? .42)-dh*fy;
    x = Math.min(0,Math.max(W-dw,x-px*W*.035+(moving ? Math.sin(s*.03)*W*.012 : 0)));
    y = Math.min(0,Math.max(H-dh,y-py*H*.025-sy*H*.06));
    ctx.setTransform(D,0,0,D,0,0); ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img,x,y,dw,dh);
    // Ripple the lake: redraw its rows with travelling sine offsets, so the real reflections shimmer.
    if (moving) {
      const wv = plate.water, sx0 = wv.x*iw, sw = wv.w*iw, rows = Math.ceil(wv.h*dh/(coarse ? 4 : 2.5)), rh = wv.h*ih/rows;
      const mxp = p.x*W, myp = p.y*H;
      for (let i = 0; i < rows; i++) {
        const sy0 = wv.y*ih+i*rh, ty = y+sy0*sc, f = i/rows;
        const near = Math.max(0,1-Math.hypot((x+(sx0+sw/2)*sc)-mxp,ty-myp)/(W*.5));
        const amp = (.4+f*1.8)*(1+p.on*near*1.2);
        const dx = Math.sin(s*1.3+i*.7)*amp+Math.sin(s*.7+i*.23)*amp*.5;
        ctx.drawImage(img,sx0,sy0,sw,rh,x+sx0*sc+dx,ty,sw*sc,rh*sc+.5);
      }
    }
    // Lake fog drifting along the horizon.
    if (photo.fog) { const hy = y+plate.horizon*dh-photo.fog.height*.55, fw = photo.fog.width, off = moving ? (s*9)%fw : 0;
      ctx.globalCompositeOperation = 'screen'; ctx.globalAlpha = .55;
      ctx.drawImage(photo.fog,-off,hy); ctx.drawImage(photo.fog,fw-off,hy);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = 'source-over'; }
    // The magnet: a soft lens around the pointer pulls the city toward you and warms it.
    if (p.on > .02) {
      const r = Math.min(W,H)*.2, cx = p.x*W, cy = p.y*H, size = Math.ceil(r*2*D), tmp = (photo.tmp ||= mk(size,size));
      if (tmp.width !== size) { tmp.width = size; tmp.height = size; }
      const tc = tmp.getContext('2d'); tc.setTransform(1,0,0,1,0,0); tc.globalCompositeOperation = 'source-over'; tc.clearRect(0,0,size,size);
      const srcR = r/1.1;   // a 10% lens: the city bulges toward the pointer
      tc.drawImage(img,(cx-srcR-x)/sc,(cy-srcR-y)/sc,srcR*2/sc,srcR*2/sc,0,0,size,size);
      tc.globalCompositeOperation = 'destination-in';
      const rg = tc.createRadialGradient(size/2,size/2,size*.18,size/2,size/2,size/2); rg.addColorStop(0,'rgba(0,0,0,'+Math.min(1,p.on)+')'); rg.addColorStop(1,'rgba(0,0,0,0)');
      tc.fillStyle = rg; tc.fillRect(0,0,size,size);
      ctx.drawImage(tmp,cx-r,cy-r,r*2,r*2);
      const bg = ctx.createRadialGradient(cx,cy,0,cx,cy,r*1.6); bg.addColorStop(0,'rgba(255,200,140,'+(.13*p.on).toFixed(3)+')'); bg.addColorStop(1,'rgba(255,200,140,0)');
      ctx.globalCompositeOperation = 'screen'; ctx.fillStyle = bg; ctx.fillRect(cx-r*1.6,cy-r*1.6,r*3.2,r*3.2); ctx.globalCompositeOperation = 'source-over';
    }
    // Cinematic grade: grain, vignette, and a fade-in from the drawn first paint.
    if (photo.grain && moving) { ctx.save(); ctx.globalCompositeOperation = 'overlay'; ctx.translate(-(s*97%160),-(s*61%160)); ctx.fillStyle = photo.grain; ctx.fillRect(0,0,W+160,H+160); ctx.restore(); }
    const vg = ctx.createRadialGradient(W/2,H*.5,Math.min(W,H)*.3,W/2,H*.5,Math.max(W,H)*.8); vg.addColorStop(0,'rgba(0,0,0,0)'); vg.addColorStop(1,'rgba(4,8,16,.5)');
    ctx.fillStyle = vg; ctx.fillRect(0,0,W,H);
  }

  // Loop control: animate only when visible, not still, and capped at 30fps on touch devices.
  const tick = (t) => { raf = 0; if (document.hidden || still()) return; const gap = coarse ? 33 : 16; if (t-lastFrame >= gap) { lastFrame = t; if (t-lastBuild > 6e5) build(); const t0 = performance.now(); frame(t); cost = cost*.9+(performance.now()-t0)*.1; if (++n > 40 && cost > 14) { slow = true; frame(t); return; } } raf = requestAnimationFrame(tick); };
  const kick = () => { if (!raf && !document.hidden && !still()) raf = requestAnimationFrame(tick); else if (still()) { frame(0); } };
  const redraw = () => { build(); if (photo.img) prepPhoto(); frame(performance.now()); kick(); };

  let rt = 0; addEventListener('resize',() => { clearTimeout(rt); rt = setTimeout(redraw,150); });
  document.addEventListener('visibilitychange',() => { if (!document.hidden) { if (performance.now()-lastBuild > 6e5) build(); kick(); } });
  reduce.addEventListener?.('change',redraw);

  // Pointer = magnet. Touch drags pull the light too, then release.
  addEventListener('pointermove',(e) => { p.tx = e.clientX/W; p.ty = e.clientY/H; p.ton = 1; clearTimeout(p.idle); p.idle = setTimeout(() => { p.ton = .0; }, e.pointerType === 'mouse' ? 2600 : 700); },{ passive:true });
  document.addEventListener('pointerleave',() => { p.ton = 0; });
  addEventListener('scroll',() => { scrollY = scrollY = window.scrollY; },{ passive:true });
  // Gyro parallax where permission is not required (Android/Chrome); iOS keeps scroll + touch parallax.
  if (coarse && 'DeviceOrientationEvent' in window && typeof DeviceOrientationEvent.requestPermission !== 'function') {
    addEventListener('deviceorientation',(e) => { if (e.gamma == null) return; tilt.x = Math.max(-.5,Math.min(.5,e.gamma/60)); tilt.y = Math.max(-.5,Math.min(.5,(e.beta-50)/80)); },{ passive:true });
  }

  // Veil: on the landing hero the scene is unveiled and fades under the page as you scroll; elsewhere it stays soft.
  const veil = () => { const hero = document.querySelector('.photo-hero'); const v = hero ? Math.min(1,Math.max(0,window.scrollY/Math.max(1,hero.offsetHeight*.75)))*.9 : 0; host.style.setProperty('--veil',v.toFixed(3)); document.body.classList.toggle('on-scene',!!hero && v < .42); document.body.classList.toggle('scene-app',!hero); };   // every page but the landing hero sits on the photo
  addEventListener('scroll',veil,{ passive:true }); new MutationObserver(veil).observe(document.getElementById('app'),{ childList:true }); veil();

  redraw();
  if ('requestIdleCallback' in window) requestIdleCallback(loadPlate,{ timeout:1200 }); else setTimeout(loadPlate,300);
  return { redraw };
}
