// Uji mode embed di Chromium memakai halaman tiruan struktur DOM Streamlit + skrip loader ASLI dari utils/embed.py.
// Jalankan:  node tests/embed_browser_check.js   (butuh paket `playwright` + Chromium)
// BUKAN uji Streamlit sungguhan: DOM Streamlit ditiru dari atribut data-testid yang dipakai CSS.
const { execFileSync } = require('child_process'); const http = require('http'); const fs = require('fs'); const path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/npm-tools/node_modules/playwright')); }
const ROOT = path.resolve(__dirname, '..');
const py = (code) => execFileSync('python3', ['-I', '-c', 'import sys; sys.path.insert(0, sys.argv[1]);' + code, ROOT], { encoding: 'utf8' });
const LOADER = py('from utils import embed; print(embed.loader_html(), end="")');
const UNSCOPED = py('from utils import embed; print(embed.css(""), end="")');
const STYLE = fs.readFileSync(path.join(ROOT, 'assets/style.css'), 'utf8').replace(/@import[^;]+;/, '');

const fakeApp = (variant) => `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>${STYLE}
body{margin:0} [data-testid=stAppViewContainer]{display:flex} [data-testid=stSidebar]{width:300px;flex:none;min-height:100vh}
[data-testid=stMain]{flex:1;min-width:0} .block-container{margin:0 auto;box-sizing:border-box}
${variant === 'server' ? '<!-- -->' + UNSCOPED : ''}</style></head><body><div class="stApp" data-testid="stApp">
<header data-testid="stHeader" style="height:56px">header</header>
<div data-testid="stAppViewContainer"><section data-testid="stSidebar" id="sb">Sidebar Streamlit</section>
<section data-testid="stMain" class="main"><div data-testid="stMainBlockContainer" class="block-container" id="bc">
<div data-testid="stElementContainer" id="box"><iframe id="loader" height="0" sandbox="allow-scripts ${variant === 'nosame' ? '' : 'allow-same-origin'}"></iframe></div>
<div id="content" style="height:300px;background:#fff">KONTEN ANALISIS</div></div></section></div></div>
<footer>footer</footer>
<script>document.getElementById('loader').srcdoc = ${JSON.stringify(LOADER).replace(/<\//g, '<\\/')};</script></body></html>`;

const srv = http.createServer((req, res) => {
  const u = new URL(req.url, 'http://x'); res.setHeader('Content-Type', 'text/html');
  if (u.pathname === '/outer') return res.end(`<body style="margin:0"><iframe id="f" src="/app${u.search}" style="width:100%;height:560px;border:0"></iframe></body>`);
  res.end(fakeApp(u.pathname === '/server' ? 'server' : u.pathname === '/nosame' ? 'nosame' : 'normal'));
});
const results = []; const chk = (n, ok, d = '') => results.push([ok ? 'PASS' : 'FAIL', n, ok ? '' : d]);
const probe = (f) => f.evaluate(() => {
  const vis = (id) => { const e = document.getElementById(id); return !!e && getComputedStyle(e).display !== 'none'; };
  const r = (id) => { const b = document.getElementById(id).getBoundingClientRect(); return { w: Math.round(b.width), h: Math.round(b.height) }; };
  return { sidebar: vis('sb'), header: getComputedStyle(document.querySelector('header')).display !== 'none', bc: r('bc'), box: r('box'),
    attr: document.documentElement.getAttribute('data-rokkus-embed'), css: !!document.getElementById('rokkus-embed-css'),
    vw: document.documentElement.clientWidth, hscroll: document.documentElement.scrollWidth > document.documentElement.clientWidth };
});
(async () => {
  await new Promise((r) => srv.listen(18700, r)); const b = await chromium.launch(); const B = 'http://localhost:18700';
  const open = async (url, vp = { width: 1200, height: 700 }) => { const p = await b.newPage({ viewport: vp }); await p.goto(B + url); await p.waitForTimeout(500); return p; };

  let p = await open('/app?embed=true'); let s = await probe(p);
  chk('embed=true: sidebar disembunyikan', !s.sidebar, JSON.stringify(s));
  chk('embed=true: konten memakai seluruh lebar (>= viewport - 4px)', s.bc.w >= s.vw - 4, JSON.stringify(s));
  chk('embed=true: header Streamlit disembunyikan', !s.header);
  chk('embed=true: atribut + CSS dipasang', s.attr === 'true' && s.css);
  chk('embed=true: wadah loader tidak memakan ruang', s.box.h === 0 && s.box.w === 0, JSON.stringify(s.box));
  chk('embed=true: tanpa scroll horizontal', !s.hscroll);
  await p.screenshot({ path: 'embed_on.png' }); await p.close();

  p = await open('/app'); s = await probe(p);
  chk('tanpa embed: sidebar tampil', s.sidebar);
  chk('tanpa embed: header tampil', s.header);
  chk('tanpa embed: lebar konten tetap dibatasi 1280 dan memuat sidebar (lebar <= viewport - 300)', s.bc.w <= s.vw - 300 + 1, JSON.stringify(s));
  chk('tanpa embed: tidak ada atribut/CSS embed', s.attr === null && !s.css);
  chk('tanpa embed: wadah loader tidak memakan ruang', s.box.h === 0);
  await p.screenshot({ path: 'embed_off.png' }); await p.close();

  for (const [q, want] of [['?embed=false', false], ['?embed=1', false], ['?embed=TRUE', true], ['?foo=1&embed=true&embed_options=light_theme', true], ['?embed=false&embed=true', true]]) {
    p = await open('/app' + q); s = await probe(p); chk(`${q} -> sidebar ${want ? 'tersembunyi' : 'tampil'}`, s.sidebar === !want, JSON.stringify(s)); await p.close();
  }
  // jalur server (CSS tanpa atribut)
  p = await open('/server?embed=true'); s = await probe(p); chk('jalur server (CSS langsung): sidebar tersembunyi', !s.sidebar); await p.close();
  // loader tidak boleh error saat tidak ada akses ke halaman induk
  p = await open('/nosame?embed=true'); const errs = []; p.on('pageerror', (e) => errs.push(e.message)); await p.reload(); await p.waitForTimeout(400); s = await probe(p);
  chk('tanpa akses induk (sandbox): tidak crash, tampilan normal', s.sidebar && errs.length === 0, JSON.stringify({ s, errs })); await p.close();
  // di dalam iframe ala website React (desktop & mobile)
  for (const [name, vp] of [['desktop', { width: 1300, height: 700 }], ['mobile', { width: 375, height: 700 }]]) {
    p = await open('/outer?embed=true', vp); const fr = p.frames().find((f) => f.url().includes('/app')); s = await probe(fr);
    chk(`iframe ${name}: sidebar tersembunyi & konten selebar iframe`, !s.sidebar && s.bc.w >= s.vw - 4 && !s.hscroll, JSON.stringify(s));
    if (name === 'mobile') await p.screenshot({ path: 'embed_mobile.png' });
    await p.close();
  }
  p = await open('/outer', { width: 1300, height: 700 }); s = await probe(p.frames().find((f) => f.url().includes('/app')));
  chk('iframe tanpa embed: sidebar tetap tampil', s.sidebar); await p.close();
  await b.close(); srv.close();
  for (const r of results) console.log(r[0].padEnd(5), r[1], r[2] ? '-> ' + r[2] : '');
  console.log('PASS', results.filter((r) => r[0] === 'PASS').length, 'FAIL', results.filter((r) => r[0] === 'FAIL').length);
  process.exit(results.some((r) => r[0] === 'FAIL') ? 1 : 0);
})();
