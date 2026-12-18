const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
test('workspace navigation reuses real controls without account/network or timer work',()=>{
  const source=read('scripts/workspace-chrome.js');new vm.Script(source);
  assert.doesNotMatch(source,/\bfetch\s*\(|setInterval\s*\(|innerHTML|cloneNode|removeItem/);
  for(const selector of ['data-account-open','data-pomodoro-open','data-classes-open','data-friends-open','data-quick-note-open'])assert.ok(source.includes(selector));
  assert.match(source,/key === 'account' \? accountSlot : sections\.get\(section\)/);
  assert.match(source,/inertBefore\.get\(main\)/);
});
test('navigation respects release gates and reduced motion without a collapse switch',()=>{
  const css=read('styles/workspace-chrome.css'),source=read('scripts/workspace-chrome.js');
  assert.match(css,/\[data-nav-label\]\[data-release-unavailable\]/);
  assert.match(css,/prefers-reduced-motion:reduce/);assert.match(css,/flex-wrap:nowrap/);
  assert.match(css,/backdrop-filter:none/);assert.doesNotMatch(source,/workspace-nav-pin|estudiemos_workspace_navigation_v1/);
  assert.doesNotMatch(source,/bandeja_agenda|drive_connections|estudiemos_home_layout_local/);
});
test('native widgets remain separate and initial home geometry reserves the sidebar',()=>{
  const source=read('scripts/theme-init.js'),boot=read('scripts/home-boot.js');
  assert.match(source,/widget\(\?:/);assert.match(source,/workspaceFrameMetrics/);
  assert.match(boot,/innerWidth-rail-\(compact\?24:64\)/);assert.match(boot,/getPropertyValue\('--workspace-rail-width'\)/);
  assert.match(source,/loadWorkspaceChrome\(\);\s*applyTheme\(readTheme\(\), false\);/);
});
test('a missing design asset falls back instead of leaving a half-mounted navigation',()=>{
  const source=read('scripts/theme-init.js'),chrome=read('scripts/workspace-chrome.js');
  assert.match(source,/link\.onerror = unavailable/);assert.match(source,/script\.onerror = unavailable/);
  assert.match(source,/root\.classList\.remove\('workspace-frame', 'workspace-ui'\)/);
  assert.match(chrome,/workspaceChromeUnavailable === 'true'/);assert.match(chrome,/sheet && !sheet\.sheet/);
});
test('motion polish uses stable real labels, local icons and one dialog entrance',()=>{
  const source=read('scripts/workspace-chrome.js'),css=read('styles/workspace-chrome.css'),boot=read('scripts/home-boot.js'),layout=read('scripts/home-customizer.js');
  assert.match(source,/workspace-nav-label/);assert.match(source,/observer\.observe\(accountSlot, observe\)/);
  assert.doesNotMatch(css,/content:attr\(data-nav-label\)|workspace-surface-in/);
  assert.match(css,/cubic-bezier\(\.22,1,\.36,1\)/);assert.match(css,/mask:var\(--workspace-icon\)/);
  assert.match(boot,/headerOffset=framed\?92:54/);assert.match(layout,/page\.clientHeight-headerOffset\(\)-10/);
  for(const icon of ['timer','flame','user-round','message-square','download','bell'])assert.match(read('assets/icons/'+icon+'.svg'),/stroke-linecap="round"/);
});

test('mobile navigation exposes real labeled controls, safe insets and optional keyboard handling',()=>{
  const source=read('scripts/workspace-chrome.js'),css=read('styles/workspace-chrome.css'),theme=read('scripts/theme-init.js'),boot=read('scripts/home-boot.js');
  assert.match(source,/primary = \['home', 'calendar', 'note', 'classes'\]/);
  assert.match(source,/dockOrigins\.set\(node/);assert.match(source,/origin\.parent\.insertBefore\(node/);
  assert.match(source,/observer\.observe\(dock, observe\)/);assert.match(source,/visualViewport\?\.addEventListener\('resize'/);
  assert.doesNotMatch(source,/addEventListener\(['"]touch|\.click\(\)/);
  assert.match(css,/workspace-mobile-dock[^]*?grid-template-columns:repeat\(5,minmax\(0,1fr\)\)/);
  assert.match(css,/\.workspace-rail \.workspace-nav-label \{ display:block!important; opacity:1!important; visibility:visible!important/);
  assert.match(css,/workspace-keyboard-open .workspace-mobile-dock/);
  for(const code of [source,theme,boot,css])assert.ok(code.includes('(hover:none) and (pointer:coarse)'));
  assert.match(theme,/--workspace-dock-space:calc\(88px/);
  assert.match(css,/workspace-tool-screen[^]*?var\(--workspace-dock-space\)/);
});
