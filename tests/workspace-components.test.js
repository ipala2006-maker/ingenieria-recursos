const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function contrast(a,b){
  const light=hex=>hex.replace('#','').match(/../g).map(part=>parseInt(part,16)/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4).reduce((n,v,i)=>n+v*[.2126,.7152,.0722][i],0);
  const [low,high]=[light(a),light(b)].sort((x,y)=>x-y);return (high+.05)/(low+.05);
}
test('all saturated summary surfaces preserve readable text at both gradient endpoints',()=>{
  const css=read('styles/workspace-chrome.css');
  for(const [from,to,ink] of [['#3b73d1','#2857ad','#ffffff'],['#2dd4bf','#14b8a6','#042f2e'],['#fcd34d','#f59e0b','#422006'],['#f9a8d4','#f472b6','#500724'],['#c4b5fd','#a78bfa','#2e1065'],['#2dd46b','#16a34a','#04200e'],['#2dd46b','#16a34a','#0a2b15']]){
    for(const color of [from,to]){assert.ok(css.includes(color));assert.ok(contrast(color,ink)>=4.5,`${color}/${ink}: ${contrast(color,ink)}`);}
  }
});
test('recorded component states cover tools without changing the unframed page layout',()=>{
  const css=read('styles/workspace-chrome.css');
  for(const selector of ['.classroom-items > .classroom-row','.workspace-item[data-file-kind=pdf]','.dashboard-calendar__event','.dashboard-agenda__item','.friends-avatar','.quick-note-preview[data-note-color=teal]','input[type=checkbox][role=switch]'])assert.ok(css.includes(selector));
  assert.match(css,/--ui-blue:[^;]+; --ui-green:/);assert.match(css,/--ui-elevation:/);assert.match(css,/--ui-panel-shadow:/);
  assert.match(css,/home-layout-editing .*border-color:var\(--border\)/);
  assert.match(css,/@media \(hover:hover\) and \(pointer:fine\) and \(prefers-reduced-motion:no-preference\)/);
  assert.match(css,/body\.driver-active .*translate:none!important/);
});
test('file surfaces are derived only from MIME metadata with a fixed safe vocabulary',()=>{
  const source=read('scripts/workspace-drive.js'),start=source.indexOf('  function visualKind('),end=source.indexOf('  let account',start);
  const context=vm.createContext({rules:{FOLDER:'application/vnd.google-apps.folder'}});vm.runInContext(source.slice(start,end),context);
  for(const [type,kind]of[['application/pdf','pdf'],['application/vnd.google-apps.folder','folder'],['application/vnd.google-apps.spreadsheet','sheet'],['application/vnd.ms-excel','sheet'],['application/vnd.google-apps.presentation','slides'],['image/png','media'],['video/mp4','media'],['audio/mpeg','media'],['application/unknown','document'],['"><script>','document'],[undefined,'document']])assert.equal(context.visualKind(type),kind);
  assert.match(source,/data-file-kind="\$\{visualKind\(item\.mimeType\)\}"/);
});

test('section headings stay unframed while functional colors and geometry are preserved',()=>{
  const css=read('styles/workspace-chrome.css');
  assert.match(css,/body\.workspace-home :is\(\.dashboard-widget__head,\.study-tool-head\) \{ background:transparent; box-shadow:none; \}/);
  assert.match(css,/\.workspace-screen-bar > span \{ font:var\(--home-label\); color:var\(--ui-blue\)/);
  assert.match(css,/--workspace-divider:#ffffff0a/);assert.match(css,/--workspace-divider:#19202b12/);
  assert.match(css,/\.workspace-tool-screen :is\(\.classroom-head[^}]*border-inline-start:0 solid transparent; padding:0 0 var\(--home-space\); background:transparent/);
  for(const file of ['styles/workspace-chrome.css','styles/study-views.css']){
    const styles=read(file);
    for(const token of ['home-title','home-section','home-primary','home-secondary','home-field','home-pill'])assert.ok(styles.includes('var(--'+token+')'),file+' uses '+token);
  }
  assert.match(css,/workspace-eyebrow\) \{ color:var\(--section-color\)/);
});
