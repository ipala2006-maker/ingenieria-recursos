const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const {createPreview}=require('./helpers/workspace-preview.cjs');
(async()=>{
  const server=createPreview();await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port,out=path.resolve(__dirname,'../tmp/public-entry');fs.mkdirSync(out,{recursive:true});
  try{
    for(const engine of ['chrome','webkit']){
      const browser=await(engine==='chrome'?chromium.launch({channel:'chrome'}):webkit.launch());
      try{for(const width of [1440,820,390,320])for(const javaScriptEnabled of [true,false]){
        const context=await browser.newContext({viewport:{width,height:900},locale:'es-AR',javaScriptEnabled,serviceWorkers:'block'});
        await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
        const page=await context.newPage(),requests=[],errors=[];page.on('request',r=>requests.push(r.url()));page.on('pageerror',e=>errors.push(e.message));
        if(javaScriptEnabled && width===320) await page.addInitScript(()=>{
          const get=HTMLCanvasElement.prototype.getContext;
          HTMLCanvasElement.prototype.getContext=function(kind,...args){
            if(kind!=='webgl2')return get.call(this,kind,...args);
            setTimeout(()=>this.dispatchEvent(new Event('webglcontextrestored')),0);
            return null;
          };
        });
        await page.goto(base);await page.locator('[data-home-empty]').waitFor();
        assert.ok(await page.getByText('Estudiemos · Organizador universitario',{exact:true}).isVisible());
        assert.equal(await page.locator('[data-home-space=inbox]').isVisible(),false);
        assert.ok(!requests.some(url=>/three\.(?:core|module)|supabase|scripts\/account\.js|\/api\//.test(url)),'fresh entry does not load clients or read private data');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
        await page.screenshot({path:path.join(out,`${engine}-${width}-${javaScriptEnabled?'js':'nojs'}.png`),fullPage:true});
        if(javaScriptEnabled){
          assert.equal(await page.evaluate(()=>document.documentElement.dataset.homeRuntime),'welcome');
          const edges=await page.evaluate(()=>['#studyHomeTitle','.home-first-start h2','.home-first-note','.home-public-tools a'].map(s=>document.querySelector(s).getBoundingClientRect().left));
          assert.ok(Math.max(...edges)-Math.min(...edges)<2, 'aligned home content: '+edges);
          await page.evaluate(()=>{window.entryMarker=true;});
          await page.locator('.home-public-tools a[href*="catedras"]').click();
          await page.locator('.classroom-dialog[open] [data-example-guide]').waitFor();
          assert.equal(await page.locator('.home-opening-classes, main[inert]').count(),0);
          assert.equal(await page.evaluate(()=>window.entryMarker),true);
          await page.goBack();
          await page.locator('[data-home-empty]').waitFor();
          await page.locator('.classroom-dialog[open]').waitFor({state:'hidden'});
          await page.goto(base);
          if(width<=820){
            await page.locator('[data-workspace-menu-toggle]').click();
            await page.evaluate(()=>window.dispatchEvent(new PageTransitionEvent('pageshow',{persisted:false})));
            assert.equal(await page.locator('[data-workspace-menu-toggle]').getAttribute('aria-expanded'),'true');
            await page.keyboard.press('Escape');
            assert.equal(await page.locator('[data-workspace-menu-toggle]').getAttribute('aria-expanded'),'false');
          }
          await page.locator('.home-public-tools a[href*="pomodoro"]').click();
          await page.waitForFunction(()=>document.documentElement.dataset.homeRuntime==='ready');
          await page.locator('.pomodoro-menu[aria-hidden="false"]').waitFor();
          assert.ok(!requests.some(url=>url.includes('drive=config')),'a guest cannot have a Drive connection to check');
          assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
          await page.keyboard.press('Escape');
          if(width===390){
            await page.goto(base);
            await page.locator('.home-first-note[href*="anotar"]').click();
            const title=page.locator('[data-quick-note-form] [name=title]');
            await title.fill('Repasar para el parcial');await title.press('Enter');
            await page.waitForFunction(()=>JSON.parse(localStorage.getItem('bandeja_agenda')||'[]').some(item=>item.title==='Repasar para el parcial'));
            await page.goto(base);await page.waitForFunction(()=>document.documentElement.dataset.homeRuntime==='ready');
            await page.locator('[data-home-empty]').waitFor({state:'hidden'});
            await page.goto(base+'/?pantalla=cuenta');await page.locator('.account-shell[open]').waitFor();
            await page.reload();await page.locator('.account-shell[open]').waitFor();
          }
          await page.goto(base+'/pages/tema/cinematica.html');
          assert.ok(await page.locator('.catalog-study-context').isVisible());
          const before=requests.length;
          await page.locator('[data-resource-view=material]').press('Enter');
          await page.locator('#pdfsView').waitFor();assert.ok(await page.locator('#pdfList a').count()>0);
          assert.ok(!requests.slice(before).some(url=>url.includes('noembed.com')));
          const overlap=await page.evaluate(()=>{const a=document.querySelector('.global-search')?.getBoundingClientRect(),b=document.querySelector('#topicTitle').getBoundingClientRect();return a&&a.bottom>b.top;});
          assert.ok(!overlap);await page.screenshot({path:path.join(out,`${engine}-${width}-catalog.png`),fullPage:true});
        }else{
          assert.equal(await page.locator('a[href*="pantalla="]:visible, [data-home-join-code]:visible, [data-onboarding-replay]:visible').count(),0);
          await page.locator('.home-guides a[href="/planificador"]').click();
          assert.equal(await page.locator('[data-planner-hours]').innerText(),'11 h');
        }
        assert.deepEqual(errors,[]);console.log(`PASS ${engine} ${width} ${javaScriptEnabled?'JS: lazy entry, menu, Pomodoro, catalog':'noJS: meaningful content and links'}`);await context.close();
      }}finally{await browser.close();}
    }
  }finally{server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
