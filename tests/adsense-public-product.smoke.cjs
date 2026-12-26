const {chromium,webkit}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
const origin='https://estudiemos.ar',root=path.resolve(__dirname,'../dist-cloudflare');
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.mjs':'text/javascript','.svg':'image/svg+xml','.woff2':'font/woff2','.png':'image/png','.webp':'image/webp','.webmanifest':'application/manifest+json'};
const live=process.argv.includes('--live');
const headers=Object.fromEntries(require('../vercel.json').headers.find(rule=>rule.source==='/(.*)').headers.map(({key,value})=>[key,value]));
(async()=>{
  const worker=(await import('../cloudflare/frontdoor.mjs')).default;
  const browser=process.env.TEST_WEBKIT==='1'?await webkit.launch():await chromium.launch({channel:'chrome'});
  const output=path.resolve(__dirname,'../tmp/adsense-review');await fs.mkdir(output,{recursive:true});
  try{
    for(const width of [1440,768,390,320]){
      const context=await browser.newContext({viewport:{width,height:900},locale:'es-AR',isMobile:width<600,hasTouch:width<600,serviceWorkers:'block',acceptDownloads:true});
      const requests=[],errors=[];
      if(!live)await context.addInitScript(()=>{
        // Chrome's document prefetch bypasses route fixtures and would mix live HTML with local scripts.
        const supports=HTMLScriptElement.supports?.bind(HTMLScriptElement);
        HTMLScriptElement.supports=type=>type==='speculationrules'?false:!!supports?.(type);
      });
      context.on('request',request=>requests.push(new URL(request.url())));
      // Do not intercept live traffic: WebKit's force-cache prefetch can fail under routing.
      if(!live)await context.route('**/*',async route=>{
        const url=new URL(route.request().url());
        if(url.origin!==origin)return route.abort();
        if(url.pathname.startsWith('/api/'))return route.fulfill({json:{enabled:false}});
        const response=await worker.fetch(new Request(url),{ASSETS:{fetch:async request=>{
          const pathname=new URL(request.url).pathname;
          const name=pathname==='/'?'/index.html':path.extname(pathname)?pathname:pathname+'.html';
          const file=path.resolve(root,'.'+name);
          if(!file.startsWith(root+path.sep))return new Response('',{status:404});
          try{return new Response(await fs.readFile(file),{headers:{...headers,'Content-Type':mime[path.extname(file)]||'application/octet-stream'}});}catch(_){return new Response('',{status:404});}
        }}});
        return route.fulfill({status:response.status,headers:Object.fromEntries(response.headers),body:Buffer.from(await response.arrayBuffer())});
      });
      const page=await context.newPage();page.on('pageerror',error=>{errors.push(error.message);console.log('PAGE ERROR:',error.stack);});
      page.on('console',message=>{if(message.type()==='error')console.log('BROWSER:',message.text());});
      await page.goto(origin+'/');
      await page.locator('[data-home-empty]').waitFor({state:'visible'});
      await page.waitForTimeout(600);
      assert.equal(await page.locator('.qc-cmp2-container').count(),0,'disabled ads must not cover a visitor with an automatic CMP');
      assert.ok(!requests.some(url=>url.hostname==='cmp.inmobi.com'),'no CMP SDK request while ads are off');
      assert.equal(await page.locator('[data-home-space="assistant"]').isVisible(),false,'disabled AI is not offered');
      await page.locator('[data-home-empty] a[href="/planificador"]').click();
      const publicRequests=requests.length;
      await page.locator('[data-planner-tools]').waitFor({state:'visible'});
      assert.equal(await page.locator('[data-planner-hours]').innerText(),'11 h');
      assert.equal(await page.locator('[data-planner-days]').innerText(),'5');
      await page.getByRole('button',{name:'Usar este ejemplo',exact:true}).click();
      await page.locator('[data-add-day="3"]').click();
      assert.deepEqual(await page.locator('input[name="day"]:checked').evaluateAll(nodes=>nodes.map(node=>node.value)),['3']);
      await page.keyboard.press('Escape');
      await page.getByRole('button',{name:'Agregar horario',exact:true}).click();
      await page.getByRole('textbox',{name:'Actividad',exact:true}).fill('Comisión alternativa');
      await page.locator('input[name="day"][value="1"]').uncheck();
      await page.locator('input[name="day"][value="2"]').check();
      await page.locator('[name="start"]').fill('10:30');await page.locator('[name="end"]').fill('11:30');
      await page.getByRole('button',{name:'Guardar horario',exact:true}).click();
      assert.equal(await page.locator('[data-planner-hours]').innerText(),'11 h','overlap is not added twice');
      assert.equal(await page.locator('[data-planner-overlap]').innerText(),'1 h');
      assert.equal(await page.locator('[data-planner-conflicts]').isVisible(),true);
      assert.match(await page.locator('[data-planner-conflicts]').innerText(),/Física I y Comisión alternativa/);
      await page.locator('[data-planner-from]').fill('2027-03-03');await page.locator('[data-planner-until]').fill('2027-03-02');
      let downloads=0;page.on('download',()=>downloads++);
      await page.getByRole('button',{name:'Exportar .ics',exact:true}).click();
      assert.match(await page.locator('[data-planner-period-error]').innerText(),/fecha de fin/);assert.equal(downloads,0);
      await page.locator('[data-planner-until]').fill('2027-06-18');
      const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Exportar .ics',exact:true}).click();
      const download=await pending,calendar=await fs.readFile(await download.path(),'utf8');
      assert.match(calendar,/UNTIL=20270618T235959/);assert.match(calendar,/DTSTART:20270303T080000/);
      assert.ok(!calendar.includes('DTSTART:20270301'),'no event before the semester');
      await page.reload();await page.locator('[data-planner-tools]').waitFor({state:'visible'});
      assert.equal(await page.locator('[data-planner-from]').inputValue(),'2027-03-03');
      assert.equal(await page.locator('[data-planner-until]').inputValue(),'2027-06-18');
      await page.evaluate(()=>{window.print=()=>{window.printed=true;};});
      await page.getByRole('button',{name:'Imprimir',exact:true}).click();assert.equal(await page.evaluate(()=>window.printed),true);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
      await page.screenshot({path:path.join(output,(process.env.TEST_WEBKIT?'webkit':'chrome')+'-planner-'+width+'.png'),fullPage:true});
      await page.goto(origin+'/about');
      await page.locator('.footer__links a[href="#privacidad"]').click();
      await page.waitForFunction(()=>document.querySelector('#privacidad').open);
      await page.locator('.footer__links a[href="#terminos"]').click();
      await page.waitForFunction(()=>document.querySelector('#terminos').open);
      assert.equal(await page.locator('.pomodoro-menu,.agenda-board,.account-shell').count(),0,'public information is not a duplicate app session');
      assert.ok(await page.locator('a[href="mailto:estudiemosapp@gmail.com"]').count()>0);
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth+1),false);
      assert.ok(!requests.slice(publicRequests).some(url=>url.pathname.startsWith('/api/')),'planner and project information never query Supabase or the API');
      assert.ok(!requests.some(url=>/googlesyndication|doubleclick/.test(url.hostname)),'no real ads during review');
      const retired=await page.goto(origin+'/guias/derivadas-y-tasa-de-cambio.html');
      assert.equal(retired.status(),410);assert.ok(await page.getByRole('link',{name:'Armar un horario sin registro'}).isVisible());
      assert.deepEqual(errors,[]);
      console.log('PASS '+(process.env.TEST_WEBKIT?'WebKit':'Chrome')+' '+width+': unblocked first use, real load/conflicts, bounded export, local persistence, print, legal navigation, no public API reads or ads, retired guides');
      await context.close();
    }
    const context=await browser.newContext({javaScriptEnabled:false,serviceWorkers:'block'});
    const page=await context.newPage();
    if(!live)await context.route(origin+'/**',async route=>{
      const pathname=new URL(route.request().url()).pathname;
      const name=pathname==='/'?'/index.html':path.extname(pathname)?pathname:pathname+'.html';
      const file=path.resolve(root,'.'+name);
      try{return route.fulfill({body:await fs.readFile(file),contentType:mime[path.extname(file)]||'application/octet-stream'});}catch(_){return route.fulfill({status:404,body:''});}
    });
    await page.goto(origin+'/planificador');
    assert.equal(await page.locator('[data-planner-hours]').innerText(),'11 h');
    await page.locator('.planner-more summary').first().click();
    assert.ok(await page.locator('[data-planner-analysis]').isVisible());
    assert.match(await page.locator('[data-planner-analysis]').innerText(),/Lunes/);
    await page.getByText('Guardado y exportación',{exact:true}).click();
    assert.match(await page.locator('main').innerText(),/No es una sincronización continua/i);
    await context.close();
    console.log('PASS public schedule, load and export details are accessible without login or JavaScript');
    if(!live){
      const legacy=await browser.newContext({serviceWorkers:'block',acceptDownloads:true}),page=await legacy.newPage(),failures=[];
      const html=await page.evaluate(html=>{
        const doc=new DOMParser().parseFromString(html,'text/html');
        for(const selector of ['.planner-totals','.planner-analysis','[data-planner-period]','[data-planner-print]'])doc.querySelector(selector)?.remove();
        return '<!doctype html>'+doc.documentElement.outerHTML;
      },await fs.readFile(path.join(root,'planificador.html'),'utf8'));
      await legacy.route(origin+'/**',async route=>{
        const pathname=new URL(route.request().url()).pathname;
        if(pathname==='/planificador')return route.fulfill({body:html,contentType:'text/html'});
        const file=path.resolve(root,'.'+pathname);
        try{return route.fulfill({body:await fs.readFile(file),contentType:mime[path.extname(file)]||'application/octet-stream'});}catch(_){return route.fulfill({status:404,body:''});}
      });
      page.on('pageerror',error=>failures.push(error.message));
      await page.goto(origin+'/planificador');await page.getByRole('button',{name:'Usar este ejemplo',exact:true}).click();
      const pending=page.waitForEvent('download');await page.getByRole('button',{name:'Exportar .ics',exact:true}).click();await pending;
      assert.deepEqual(failures,[]);await legacy.close();
      console.log('PASS prefetched older HTML still edits and exports safely with the new script');
    }
  }finally{await browser.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
