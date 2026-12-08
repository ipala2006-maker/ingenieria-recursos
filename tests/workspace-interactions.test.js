const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
test('shared selection motion cannot change requests, storage, navigation or input behavior',()=>{
  const source=read('scripts/workspace-interactions.js');new vm.Script(source);
  assert.doesNotMatch(source,/fetch\s*\(|setInterval|setTimeout|localStorage|sessionStorage|innerHTML|preventDefault|stopPropagation|pushState|replaceState|addEventListener\(['"](?:click|touch)/);
  for(const name of ['friends-tabs','classroom-tabs','classroom-settings-tabs','calendar-reader__tabs','dashboard-calendar__views','workspace-view-toggle','study-chart-modes'])assert.ok(source.includes(name));
});
test('selection follows real ARIA state, cleans detached views and honors reduced motion/tutorials',()=>{
  const source=read('scripts/workspace-interactions.js');
  assert.match(source,/aria-selected/);assert.match(source,/aria-pressed/);assert.match(source,/resize\.unobserve\(group\)/);
  assert.match(source,/states\.delete\(group\)/);assert.match(source,/requestAnimationFrame\(flush\)/);
  assert.match(source,/reduced\.matches \|\| touring\(\)/);assert.match(source,/driver-active/);
});
test('reference display/body typography stays local and preserves Estudiemos branding',()=>{
  const css=read('styles/typography.css'),logo=read('assets/favicon.svg');
  assert.match(css,/font-family:"Gabarito"/);assert.match(css,/font-display:swap/);assert.match(css,/\.\.\/assets\/fonts\/gabarito-latin\.woff2/);
  assert.match(css,/--font: "Geist"/);assert.match(css,/font-family:"Geist"/);
  assert.ok(read('assets/fonts/Geist-OFL.txt').includes('SIL OPEN FONT LICENSE'));
  assert.match(logo,/aria-label="Estudiemos"/);assert.match(logo,/stroke-linecap="round"/);
  assert.ok(read('assets/fonts/Gabarito-OFL.txt').includes('SIL OPEN FONT LICENSE'));
  assert.ok(fs.statSync(path.join(__dirname,'../assets/fonts/gabarito-latin.woff2')).size<40000);
});
test('compact defaults preserve explicit navigation preferences and use the same geometry at boot',()=>{
  const theme=read('scripts/theme-init.js'),chrome=read('styles/workspace-chrome.css'),boot=read('scripts/home-boot.js');
  assert.match(theme,/=== 'expanded' \? 'expanded' : 'collapsed'/);
  assert.match(chrome,/--workspace-rail-width:68px/);assert.match(boot,/Math\.min\(1400,innerWidth-rail/);
  assert.match(chrome,/font-family:var\(--font-ui\); font-size:14\.5px/);
});
test('home tool frames stay separate from the canvas without discarding layout editing affordances',()=>{
  const css=read('styles/workspace-chrome.css');
  assert.match(css,/\[data-home-space\]:not\(\[data-home-space=shortcuts\]\) \{ background:var\(--home-tool-surface\); border-color:var\(--home-tool-edge\); border-radius:var\(--home-tool-radius\)/);
  assert.match(css,/--home-tool-radius:22px/);
  assert.match(css,/home-layout-editing .*\[data-home-space\] \{ border-color:var\(--border\)/);
  assert.match(css,/font-size:44px; font-weight:900; line-height:46px/);
});
test('the optional interaction layer has no role in mounting or authenticating the app',()=>{
  const theme=read('scripts/theme-init.js');
  assert.match(theme,/interactions\.defer = true/);assert.match(theme,/scripts\/workspace-interactions\.js/);
  assert.doesNotMatch(theme,/interactions\.onerror = unavailable/);
  assert.match(read('styles/workspace-chrome.css'),/body\.driver-active \[data-motion-tabs\]::before/);
});
