const {chromium,webkit}=require(require.resolve('playwright',{paths:[__dirname,require('node:path').resolve(__dirname,'../tmp/ui-check'),...require('node:module').globalPaths]}));
const {createPreview}=require('./helpers/workspace-preview.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
(async()=>{
  const server=createPreview({built:process.argv.includes('--built')});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const safari=process.env.TEST_WEBKIT==='1',engine=safari?'webkit':'chrome';
  const browser=safari?await webkit.launch():await chromium.launch({channel:'chrome'});
  try{
    await fs.mkdir('tmp/mobile-navigation',{recursive:true});
    for(const [width,height,theme] of [[320,640,'light'],[390,844,'dark'],[932,430,'dark'],[1024,768,'light']]){
      if(process.env.TEST_WIDTHS&&!process.env.TEST_WIDTHS.split(',').map(Number).includes(width))continue;
      const context=await browser.newContext({viewport:{width,height},hasTouch:true,isMobile:true,serviceWorkers:'block',locale:'es-AR'});
      await context.addInitScript(theme=>{
        localStorage.setItem('estudiemos_theme',theme);
        localStorage.setItem('estudiemos_workspace_navigation_v1','collapsed');
        localStorage.setItem('estudiemos_onboarding_v1','{"status":"completed"}');
      },theme);
      await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
      const page=await context.newPage(),errors=[],writes=[];
      page.on('pageerror',error=>errors.push(error.stack));
      page.on('request',request=>{if(request.method()!=='GET')writes.push(request.url());});
      await page.goto(base);
      await page.waitForFunction(()=>window.EstudiemosWorkspaceNav&&window.EstudiemosStudy&&window.EstudiemosClasses&&window.EstudiemosScreens&&document.querySelector('.account-shell'));
      await page.evaluate(()=>document.fonts.ready);
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('.brand__text')).opacity==='1');
      const dock=page.locator('.workspace-mobile-dock'),more=page.locator('[data-workspace-menu-toggle]'),sheet=page.locator('#workspaceNavigation');
      const labels=async()=>{
        assert.equal(await dock.isVisible(),true);
        const items=await dock.locator(':scope > *').evaluateAll(nodes=>nodes.map(node=>{
          const label=node.querySelector('.workspace-nav-label,.workspace-more-label'),r=node.getBoundingClientRect(),b=label.getBoundingClientRect(),s=getComputedStyle(label);
          return {text:label.textContent,x:r.x,y:r.y,w:r.width,h:r.height,label:{x:b.x,y:b.y,w:b.width,h:b.height},hidden:s.visibility!=='visible'||Number(s.opacity)!==1,overflow:label.scrollWidth>label.clientWidth+1,hit:node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))};
        }));
        assert.deepEqual(items.map(item=>item.text),['Inicio','Agenda','Anotar','C\u00e1tedras','M\u00e1s']);
        for(let i=0;i<items.length;i++){
          const item=items[i];
          assert.ok(item.w>=44&&item.h>=44&&!item.hidden&&!item.overflow&&item.hit,JSON.stringify(item));
          assert.ok(item.label.x>=item.x&&item.label.x+item.label.w<=item.x+item.w+1,JSON.stringify(item));
          if(i)assert.ok(items[i-1].x+items[i-1].w<=item.x+1,'visual order must match DOM and reading order');
        }
        const main=await page.locator('main').first().boundingBox(),bar=await dock.boundingBox();
        if(await page.locator('main').first().evaluate(node=>getComputedStyle(node).visibility==='visible'))assert.ok(main.y+main.height<=bar.y,'home content reserves real space for the dock');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      };
      await labels();
      await page.screenshot({path:`tmp/mobile-navigation/${engine}-${width}-home.png`});
      for(let attempt=0;attempt<3;attempt++){
        await more.tap();assert.equal(await more.getAttribute('aria-expanded'),'true');
        assert.equal(await page.locator('main').first().evaluate(node=>node.inert),true);
        await sheet.evaluate(node=>Promise.all(node.getAnimations().map(a=>a.finished.catch(()=>{}))));
        const a=await sheet.boundingBox(),b=await dock.boundingBox();
        assert.ok(a.x>=0&&a.y>=64&&a.y+a.height<=b.y,'More stays clear of dock/header even in landscape');
        const visibleLabels=await sheet.locator('[data-nav-label] .workspace-nav-label').evaluateAll(nodes=>nodes.filter(node=>node.getClientRects().length).map(node=>{const s=getComputedStyle(node);return {text:node.textContent,opacity:s.opacity,visibility:s.visibility,overflow:node.scrollWidth>node.clientWidth+1};}));
        assert.ok(visibleLabels.length>=5);
        for(const label of visibleLabels)assert.ok(label.opacity==='1'&&label.visibility==='visible'&&!label.overflow,JSON.stringify(label));
        if(!attempt)await page.screenshot({path:`tmp/mobile-navigation/${engine}-${width}-more.png`});
        await more.tap();assert.equal(await sheet.evaluate(node=>node.inert),true);
        assert.equal(await page.locator('main').first().evaluate(node=>node.inert),false);
      }
      await dock.locator('[data-quick-note-open]').tap();
      await page.waitForFunction(()=>document.documentElement.dataset.workspaceScreen==='note');
      const input=page.locator('[data-quick-panel=note] [name=title]');
      await input.fill('Borrador conservado en el iPhone');await input.blur();
      await more.tap();
      assert.equal(await input.evaluate(node=>getComputedStyle(node.closest('.workspace-tool-screen')).visibility),'hidden');
      assert.equal(await sheet.evaluate(node=>Math.round(node.getBoundingClientRect().width)),width,'Más uses its own full-width view');
      await more.tap();assert.equal(await input.inputValue(),'Borrador conservado en el iPhone');
      await more.tap();await sheet.locator('[data-pomodoro-open]').tap();
      await page.waitForFunction(()=>document.documentElement.dataset.workspaceScreen==='pomodoro');
      await page.locator('[data-pomodoro-toggle]').tap();
      assert.equal(await page.evaluate(()=>EstudiemosStudy.snapshot().running),true);
      await dock.locator('[data-agenda-open]').tap();
      await page.waitForFunction(()=>document.documentElement.dataset.workspaceScreen==='calendar');
      await dock.locator('[data-quick-note-open]').tap();
      await page.waitForFunction(()=>document.documentElement.dataset.workspaceScreen==='note');
      assert.equal(await input.inputValue(),'Borrador conservado en el iPhone');
      assert.equal(await page.evaluate(()=>EstudiemosStudy.snapshot().running),true);
      await input.focus();
      await page.evaluate(()=>{const viewport=visualViewport;Object.defineProperty(viewport,'height',{configurable:true,value:innerHeight-300});Object.defineProperty(viewport,'offsetTop',{configurable:true,value:180});viewport.dispatchEvent(new Event('resize'));});
      assert.equal(await dock.isVisible(),false,'software keyboard hides the dock, not the input');
      await page.evaluate(()=>{delete visualViewport.height;delete visualViewport.offsetTop;visualViewport.dispatchEvent(new Event('resize'));});
      await input.blur();assert.equal(await dock.isVisible(),true);
      await more.tap();await sheet.locator('[data-account-open]').tap();
      await page.waitForFunction(()=>document.documentElement.dataset.workspaceScreen==='account');
      assert.equal(await more.getAttribute('aria-expanded'),'false');
      await page.waitForFunction(()=>document.querySelector('[data-workspace-menu-toggle]').hasAttribute('data-nav-active'));
      const screen=await page.locator('.workspace-tool-screen').boundingBox(),bar=await dock.boundingBox();
      assert.ok(screen.y+screen.height<=bar.y,'tool controls never sit behind the dock');
      if(width===390||width===1024){
        let release,requested;
        const hold=new Promise(r=>{release=r;}),start=new Promise(r=>{requested=r;});
        await page.route('**/scripts/classrooms.js*',async route=>{requested();await hold;await route.continue();});
        await dock.locator('[data-classes-open]').tap();await start;
        await dock.locator('[data-quick-note-open]').tap();release();
        await page.waitForFunction(()=>window.EstudiemosClassroomUI&&!EstudiemosClasses.pendingLaunch());
        assert.equal(await page.locator('html').getAttribute('data-workspace-screen'),'note');
        assert.equal(await page.locator('.workspace-tool-screen').count(),1);
      }
      await dock.locator('[data-nav-key=home]').tap();
      await page.waitForFunction(()=>!document.documentElement.classList.contains('workspace-screen-active'));
      await labels();
      if(width===390){
        await page.setViewportSize({width:932,height:430});await labels();
        await page.setViewportSize({width:390,height:844});await labels();
        assert.equal(await page.locator('[data-agenda-open]').count(),1);
        assert.equal(await page.locator('[data-classes-open]').count(),1);
      }
      assert.deepEqual(errors,[]);assert.deepEqual(writes,[]);
      await context.close();console.log(`PASS ${engine} ${width}: labels, taps, safe bounds, More, draft/timer, landscape, no writes`);
    }
    const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
    await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    const page=await context.newPage();await page.goto(base);
    await page.waitForFunction(()=>window.EstudiemosWorkspaceNav&&window.EstudiemosClasses&&window.EstudiemosStudy);
    await page.evaluate(()=>{window.originalCalendar=document.querySelector('[data-agenda-open]');window.originalNote=document.querySelector('[data-quick-note-open]');window.navigationPreference=localStorage.getItem('estudiemos_workspace_navigation_v1');});
    await page.setViewportSize({width:390,height:844});
    await page.waitForFunction(()=>document.querySelector('.workspace-mobile-dock').contains(originalCalendar));
    await page.locator('[data-workspace-menu-toggle]').click();
    await page.setViewportSize({width:1440,height:900});
    await page.waitForFunction(()=>!document.querySelector('.workspace-mobile-dock').contains(originalCalendar));
    assert.equal(await page.evaluate(()=>originalCalendar===document.querySelector('[data-agenda-open]')&&originalNote===document.querySelector('[data-quick-note-open]')&&!document.querySelector('main').inert&&navigationPreference===localStorage.getItem('estudiemos_workspace_navigation_v1')),true);
    await context.close();console.log(`PASS ${engine}: desktop/mobile resize restores real controls, preference and background access`);
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
