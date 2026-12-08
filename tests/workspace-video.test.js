const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
function fixture(){
  const source=read('scripts/dashboard.js'),fields={title:{value:''},inboxDateEnabled:{checked:false},inboxNoteDate:{value:''},noteColor:{value:''}};
  const values=new Map(),classes=new Set();
  const form={elements:fields},panel={querySelector(selector){if(selector==='form')return form;if(!values.has(selector))values.set(selector,{textContent:'',dataset:{},classList:{toggle(key,on){if(on)classes.add(key);else classes.delete(key);}}});return values.get(selector);}};
  const context=vm.createContext({document:{querySelector:()=>panel},Date,Intl,window:{EstudiemosTimetableRules:require('../shared/timetable')}});
  const helpers=source.slice(source.indexOf('  function toDateValue('),source.indexOf('  function randomId('));
  const preview=source.slice(source.indexOf('  function updateQuickNotePreview('),source.indexOf('  function saveQuickNote('));
  vm.runInContext(helpers+preview,context);
  return {fields,classes,value:selector=>values.get(selector)?.textContent,color:()=>values.get('.quick-note-preview')?.dataset.noteColor,update:()=>vm.runInContext('updateQuickNotePreview()',context)};
}
test('recording-inspired summary mirrors the draft literally without date or storage side effects',()=>{
  const f=fixture();f.fields.title.value='<img src=x onerror=alert(1)> estudiar';f.fields.inboxNoteDate.value='2030-02-28';f.update();
  assert.equal(f.value('[data-note-preview-title]'),f.fields.title.value);
  assert.equal(f.value('[data-note-preview-day]'),'Sin fecha');assert.equal(f.value('[data-note-preview-date]'),'Inbox');
  assert.equal(f.classes.has('has-date'),false);assert.equal(f.fields.inboxDateEnabled.checked,false);
  f.fields.title.value='';f.update();assert.equal(f.value('[data-note-preview-title]'),'Nueva tarea');
});
test('date summary uses the chosen local date and rejects impossible dates',()=>{
  const f=fixture();f.fields.inboxDateEnabled.checked=true;f.fields.inboxNoteDate.value='2030-02-28';f.update();
  assert.equal(f.value('[data-note-preview-day]'),'28');assert.equal(f.value('[data-note-preview-month]'),'febrero');assert.equal(f.classes.has('has-date'),true);
  f.fields.inboxNoteDate.value='2030-02-30';f.update();assert.equal(f.value('[data-note-preview-day]'),'Sin fecha');assert.equal(f.classes.has('has-date'),false);
});
test('summary color follows only an existing note color without changing the draft',()=>{
  const f=fixture();for(const color of ['blue','teal','violet','rose','amber']){f.fields.noteColor.value=color;f.update();assert.equal(f.color(),color);assert.equal(f.fields.noteColor.value,color);}
  f.fields.noteColor.value='untrusted-value';f.update();assert.equal(f.color(),'blue');assert.equal(f.fields.noteColor.value,'untrusted-value');
});
test('desktop summary stays optional and duplicated presentation is excluded from assistive navigation',()=>{
  const source=read('scripts/dashboard.js'),css=read('styles/workspace-chrome.css');
  assert.match(source,/class="quick-note-preview" aria-hidden="true"/);
  assert.match(read('styles/dashboard.css'),/\.quick-note-preview\{display:none\}/);
  assert.match(css,/@media \(min-width:901px\) \{[\s\S]*grid-template-columns:220px minmax\(0,1fr\)/);
  const preview=source.slice(source.indexOf('  function updateQuickNotePreview('),source.indexOf('  function saveQuickNote('));
  assert.doesNotMatch(preview,/fetch|localStorage|sessionStorage|setTimeout|\.checked\s*=|\.value\s*=|innerHTML/);
});
test('view motion is batched and deduplicated, with cancellation when reduced motion is enabled',()=>{
  const source=read('scripts/workspace-interactions.js');
  assert.match(source,/views = new Set\(\)/);assert.match(source,/parent !== panel && parent\.contains\(panel\)/);
  assert.match(source,/style \? \{opacity:style\.opacity,translate:style\.translate\}/);
  assert.match(source,/views\.clear\(\)/);assert.match(source,/reduced\.matches\) for \(const animation of running\) animation\.cancel\(\)/);
});
