const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../scripts/inmobi-choice-tag.js'),'utf8');
function run({ads=false,pathname='/',origin='https://estudiemos.ar',android=false,existing=false,unknown=false}={}){
  const scripts=[],frames=[];
  const c={location:{origin,pathname,hostname:new URL(origin).hostname},EstudiemosAndroid:android?{}:undefined,
    EstudiemosRelease:unknown?undefined:{enabled:()=>ads},frames:{},addEventListener(){},setTimeout:()=>1,setInterval:()=>1,clearInterval(){},
    document:{body:{appendChild:n=>frames.push(n)},createElement:tag=>({tag,style:{}}),getElementsByTagName:()=>[{parentNode:{insertBefore:n=>scripts.push(n)}}]}};
  c.window=c;c.top=c;c.parent=c;
  if(existing)c.__tcfapi=()=>{};
  vm.createContext(c);vm.runInContext(source,c);
  return {c,scripts,frames};
}
test('paused or unknown advertising never launches an automatic consent overlay or SDK',()=>{
  for(const options of [{},{unknown:true},{pathname:'/materias'},{pathname:'/mi-espacio'}]){
    const r=run(options);assert.deepEqual(r.scripts,[]);assert.deepEqual(r.frames,[]);assert.equal(r.c.__tcfapi,undefined);
  }
});
test('manual privacy preferences still load the real CMP while ads remain disabled',()=>{
  for(const pathname of ['/consentimiento','/consentimiento/','/consentimiento.html']){
    const r=run({pathname});assert.equal(r.scripts.length,1);
    assert.match(r.scripts[0].src,/^https:\/\/cmp\.inmobi\.com\/choice\/nBQb4nKDvv5RV\/estudiemos\.ar\/choice\.js/);
    assert.equal(typeof r.c.__tcfapi,'function');assert.ok(!JSON.stringify(r.scripts).includes('googlesyndication'));
  }
});
test('enabling ads retains CMP initialization, existing consent and native/origin isolation',()=>{
  assert.equal(run({ads:true}).scripts.length,1);
  assert.equal(run({ads:true,existing:true}).scripts.length,0);
  assert.equal(run({ads:true,android:true}).scripts.length,0);
  assert.equal(run({ads:true,origin:'https://other.example'}).scripts.length,0);
});
