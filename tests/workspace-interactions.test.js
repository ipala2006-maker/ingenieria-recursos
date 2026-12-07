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
test('reference typography stays local and preserves body font and branding',()=>{
  const css=read('styles/workspace-chrome.css'),logo=read('assets/favicon.svg');
  assert.match(css,/font-family:"Gabarito"/);assert.match(css,/font-display:swap/);assert.match(css,/\.\.\/assets\/fonts\/gabarito-latin\.woff2/);
  assert.match(read('styles/typography.css'),/--font: "Plus Jakarta Sans"/);
  assert.match(logo,/aria-label="Estudiemos"/);assert.match(logo,/stroke-linecap="round"/);
  assert.ok(read('assets/fonts/Gabarito-OFL.txt').includes('SIL OPEN FONT LICENSE'));
  assert.ok(fs.statSync(path.join(__dirname,'../assets/fonts/gabarito-latin.woff2')).size<40000);
});
test('the optional interaction layer has no role in mounting or authenticating the app',()=>{
  const theme=read('scripts/theme-init.js');
  assert.match(theme,/interactions\.defer = true/);assert.match(theme,/scripts\/workspace-interactions\.js/);
  assert.doesNotMatch(theme,/interactions\.onerror = unavailable/);
  assert.match(read('styles/workspace-chrome.css'),/body\.driver-active \[data-motion-tabs\]::before/);
});
