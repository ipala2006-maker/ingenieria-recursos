const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const script=fs.readFileSync(require.resolve('../scripts/home-entry.js'),'utf8');
function entry({keys={},search='',hash='',standalone=false,unavailable=false}={}){
  const root={dataset:{}},listeners={},loaded=[],error={hidden:true};let released=false;
  const localStorage={length:Object.keys(keys).length,key:i=>Object.keys(keys)[i],getItem:key=>{if(unavailable)throw Error('unavailable');return keys[key]??null;}};
  const runtime={content:{querySelectorAll:()=>[{attributes:[{name:'src',value:'/fixture.js'}]}]}};
  const document={documentElement:root,querySelector:s=>s.includes('runtime')?runtime:s.includes('error')?error:null,
    createElement:()=>({setAttribute(k,v){this[k]=v;}}),head:{append:s=>loaded.push(s)}};
  const window={addEventListener:(name,fn)=>listeners[name]=fn,EstudiemosHomeBoot:{release(){released=true;}}};
  vm.runInNewContext(script,{document,window,localStorage,location:{search,hash},navigator:{standalone},matchMedia:()=>({matches:false})});
  return {root,loaded,released,listeners};
}
test('fresh visitors, theme preferences and generated light layout do not load app clients',()=>{
  for(const keys of [{},{estudiemos_theme:'dark'},{estudiemos_home_layout_local:'{"preset":"light"}'}]){
    const result=entry({keys});assert.equal(result.root.dataset.homeRuntime,'welcome');assert.equal(result.loaded.length,0);assert.equal(result.released,true);
  }
});
test('saved work, accounts, invitations, standalone apps and explicit tools retain full initialization',()=>{
  for(const options of [{keys:{bandeja_agenda:'[]'}},{keys:{'sb-fixture-auth-token':'fixture'}},{search:'?pantalla=calendario'},{search:'?materia=ABCDEFGHJK'},{hash:'#access_token=fixture'},{standalone:true},{keys:{estudiemos_home_layout_local:'{"preset":"custom"}'}},{keys:{estudiemos_home_layout_local:'invalid'}}]){
    const result=entry(options);assert.equal(result.root.dataset.homeRuntime,'loading');assert.equal(result.loaded.length,1);assert.equal(result.loaded[0].async,false);
  }
  assert.equal(entry({keys:{estudiemos_home_layout_local:'{"preset":"light","visible":{"classes":true}}'}}).root.dataset.homeRuntime,'loading');
});
test('a restored page initializes once after a task was saved in another document',()=>{
  const keys={},result=entry({keys});
  keys.bandeja_agenda='[{"title":"Fixture"}]';
  result.listeners.pageshow();result.listeners.storage();result.listeners['estudiemos-android-ready']();
  assert.equal(result.loaded.length,1);
});
test('private entry pages and tool queries cannot become indexed app copies',async()=>{
  const worker=(await import('../cloudflare/frontdoor.mjs')).default;
  for(const route of ['/?pantalla=cuenta','/?materias=1&unir=1','/?agenda=1','/?pomodoro=1','/?importarHorario=1','/mi-espacio','/materias.html']){
    const response=await worker.fetch(new Request('https://estudiemos.ar'+route),{ASSETS:{fetch:()=>new Response('app',{headers:{'Content-Type':'text/html'}})}});
    assert.equal(response.headers.get('x-robots-tag'),'noindex, follow');assert.match(response.headers.get('cache-control'),/no-transform/);
  }
});
test('www redirects all paths and queries to the fixed HTTPS canonical origin',async()=>{
  const worker=(await import('../cloudflare/www-redirect.mjs')).default;
  for(const protocol of ['http:','https:'])for(const suffix of ['/','/planificador?from=www','/assets/icon-180.png']){
    const response=worker.fetch(new Request(protocol+'//www.estudiemos.ar'+suffix));assert.equal(response.status,308);assert.equal(response.headers.get('location'),'https://estudiemos.ar'+suffix);
  }
  assert.equal(worker.fetch(new Request('https://other.test/')).status,404);
});
test('all 27 real topics have working native controls, useful context and non-JS resource links',()=>{
  const dir=require('node:path').resolve(__dirname,'../pages/tema');let count=0;
  for(const name of fs.readdirSync(dir).filter(name=>name.endsWith('.html')&&!name.includes('['))){
    const html=fs.readFileSync(require('node:path').join(dir,name),'utf8');
    assert.doesNotMatch(html,/href="\/guias\//);assert.match(html,/catalog-study-context/);
    assert.equal((html.match(/type="button" class="resource-card"/g)||[]).length,3);
    assert.match(html,/<noscript><h2>Material y herramientas/);assert.match(html,/catalog-topic\.js/);count++;
  }
  assert.equal(count,27);
});
