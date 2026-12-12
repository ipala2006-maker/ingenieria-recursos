const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function routing(href){
  const source=read('scripts/tool-screens.js'),context=vm.createContext({URL,location:{href}});
  vm.runInContext(source.slice(source.indexOf('  const definitions ='),source.indexOf('  function visible(')),context);
  return vm.runInContext('({keyFromUrl,screenUrl})',context);
}
test('tool screens resolve only the fixed public route vocabulary',()=>{
  for(const [value,key]of[['anotar','note'],['calendario','calendar'],['dia','day'],['pomodoro','pomodoro'],['progreso','progress'],['catedras','classes'],['amigos','friends'],['cuenta','account'],['herramientas','tools'],['https://example.com',''],['<script>',''],['','']]){
    assert.equal(routing('https://estudiemos.ar/?pantalla='+encodeURIComponent(value)).keyFromUrl(),key);
  }
});
test('screen URLs preserve invitation context, paths and hashes without redirecting origins',()=>{
  const route=routing('https://estudiemos.ar/materia/ABCDE12345?materia=ABCDE12345&otro=1#seccion');
  assert.equal(route.screenUrl('account'),'/materia/ABCDE12345?materia=ABCDE12345&otro=1&pantalla=cuenta#seccion');
  const clean=routing('https://estudiemos.ar/?pantalla=cuenta&materia=ABCDE12345');
  assert.equal(clean.screenUrl(''),'/?materia=ABCDE12345');
  assert.equal(clean.screenUrl('pomodoro'),'/?pantalla=pomodoro&materia=ABCDE12345');
});
test('screen controller is presentation-only, reversible and keeps fallback/tour/widget boundaries',()=>{
  const source=read('scripts/tool-screens.js');new vm.Script(source);
  assert.doesNotMatch(source,/\bfetch\s*\(|setInterval\s*\(|localStorage|innerHTML|cloneNode|supabase|resetTimer/);
  for(const boundary of ['workspaceChromeUnavailable','data-desktop-widget-host','EstudiemosOnboarding?.isActive','data-screen-native-close',"nativeClose?.removeAttribute('data-screen-native-close')",'leaving','node.show()','popstate'])assert.ok(source.includes(boundary),boundary);
  for(const file of ['scripts/account.js','scripts/dashboard.js','scripts/classrooms.js','scripts/friends.js','scripts/bandeja.js','scripts/pomodoro.js','scripts/home-customizer.js']){
    const code=read(file);new vm.Script(code);assert.match(code,/EstudiemosScreens\?\./);
  }
});
test('screen surfaces are opaque, responsive and use three section accents without overriding chosen colors',()=>{
  const css=read('styles/workspace-chrome.css'),source=read('scripts/tool-screens.js');
  assert.match(css,/workspace-screen-active body > main/);assert.match(css,/workspace-tool-screen[^]*?background:var\(--screen-bg\)!important/);
  assert.match(css,/workspace-tool-screen[^]*?backdrop-filter:none!important/);
  assert.match(css,/max-width:900px/);assert.match(css,/safe-area-inset-bottom/);
  const colors=[...source.matchAll(/\[.*?'(blue|amber|teal)'\]/g)].map(match=>match[1]);
  assert.deepEqual([...new Set(colors)].sort(),['amber','blue','teal']);
  for(const color of ['blue','teal','rose','violet','amber'])assert.ok(css.includes('.timetable-color--'+color));
});

test('switching real navigation tools cannot mistake the previous close for browser Back',()=>{
  const source=read('scripts/tool-screens.js');
  assert.match(source,/if \(!navigating && !replaying && keyFromUrl\(\) === entry\.key\)/);
  assert.match(source,/navigating = definitions\[next\] && active\?\.key !== next \? next : ''/);
  assert.match(source,/restoring = ''; leaving = false; navigating = ''/);
});
