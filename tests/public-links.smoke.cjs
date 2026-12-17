const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {execFileSync}=require('node:child_process');
const {allowed}=require('../scripts/build-cloudflare.cjs');
(async()=>{
  const root=path.resolve(__dirname,'..'),built=path.join(root,'dist-cloudflare');
  const pages=execFileSync('git',['ls-files','-z'],{cwd:root,encoding:'utf8'}).split('\0').filter(file=>file.endsWith('.html')&&allowed(file));
  const browser=await chromium.launch({channel:'chrome'}),targets=new Set(),bad=[];
  try{
    const page=await browser.newPage();
    for(const file of pages){
      const refs=await page.evaluate(html=>{
        const doc=new DOMParser().parseFromString(html,'text/html'),nodes=[...doc.querySelectorAll('a[href],script[src],img[src],link[href]')];
        for(const template of doc.querySelectorAll('template'))nodes.push(...template.content.querySelectorAll('script[src],link[href]'));
        return nodes.map(node=>node.getAttribute('src')||node.getAttribute('href')).filter(Boolean);
      },fs.readFileSync(path.join(root,file),'utf8'));
      for(const ref of refs){
        const url=new URL(ref,'https://estudiemos.ar/'+file);
        if(url.origin!=='https://estudiemos.ar'||url.pathname.startsWith('/api/')||url.pathname.startsWith('/materia/')||url.pathname.startsWith('/amistad/'))continue;
        let name=decodeURIComponent(url.pathname).slice(1);if(!name)name='index.html';
        if(!path.extname(name))name+='.html';
        if(name.endsWith('/'))name+='index.html';
        targets.add(url.pathname);
        if(!fs.existsSync(path.join(built,name)))bad.push({file,ref,target:name});
      }
    }
    console.log(JSON.stringify({pages:pages.length,uniqueTargets:targets.size,broken:bad},null,2));
    assert.deepEqual(bad,[]);
    if(process.argv.includes('--live'))for(const route of targets){
      const response=await fetch('https://estudiemos.ar'+route,{method:'HEAD',signal:AbortSignal.timeout(15000)});
      assert.ok(response.ok,route+' '+response.status);
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
