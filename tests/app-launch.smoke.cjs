const {chromium}=require('playwright');
const {createPreview}=require('./helpers/workspace-preview.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs/promises');
(async()=>{
  const server=createPreview({built:true});await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const base='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({channel:'chrome'});
  try{
    for(const reduced of [false,true]){
      const ctx=await browser.newContext({viewport:{width:390,height:844},reducedMotion:reduced?'reduce':'no-preference',serviceWorkers:'block'});
      await ctx.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
      const page=await ctx.newPage();let resume;
      const hold=new Promise(ok=>{resume=ok;});
      await page.route('**/scripts/global-search.js*',async route=>{await hold;await route.continue();});
      try{
        await page.goto(base,{waitUntil:'commit'});
        const logo=page.locator('.app-launch');
        await logo.waitFor({state:'visible',timeout:5000});
        const motion=await logo.locator('path').evaluate(p=>getComputedStyle(p).animationName);
        assert.equal(motion,reduced?'none':'launch-draw');
        if(!reduced){
          await fs.mkdir('tmp/mobile-navigation',{recursive:true});
          await page.screenshot({path:'tmp/mobile-navigation/startup.png',timeout:3000});
          resume();
        }
        await logo.waitFor({state:'hidden',timeout:4000}); // also fails open with the script held
        resume();await page.waitForLoadState('domcontentloaded');await page.waitForFunction(()=>window.EstudiemosWorkspaceNav);
        await page.goto(base+'/planificador');await page.goBack();assert.equal(await logo.isVisible(),false);
        await page.reload();assert.equal(await logo.isVisible(),false);
      }finally{resume();await ctx.close();}
    }
    const ctx=await browser.newContext({viewport:{width:820,height:1000},hasTouch:true,serviceWorkers:'block'});
    await ctx.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    const page=await ctx.newPage();
    let release;
    const slow=new Promise(resolve=>{release=resolve;});
    try{
      await page.route('**/pages/materia/fisica-1.html',async route=>{await slow;await route.continue();});
      await page.goto(base+'/pages/carrera/ingenieria.html',{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>window.__estudiemosSmoothNavInstalled);
      await page.locator('main a[href$="fisica-1.html"]').first().click();
      await page.locator('main a[href$="quimica.html"]').first().click();
      await page.waitForURL('**/quimica.html');
      release();await page.waitForLoadState('networkidle');
      assert.match(page.url(),/quimica\.html$/);
      await page.goBack();await page.waitForFunction(()=>Boolean(document.querySelector('main #carreraTitle')));
      console.log('PASS: changing destination during a delayed page load and returning to the course list.');
    }finally{release();await ctx.close();}
    console.log('PASS: animated cold entry, reduced motion, bounded slow load, no replay on Back or reload.');
  }finally{await browser.close();server.closeAllConnections();await new Promise(ok=>server.close(ok));}
})().catch(error=>{console.error(error);process.exitCode=1;});
