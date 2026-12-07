const {chromium,webkit} = require('../tmp/ui-check/node_modules/playwright');
const {createPreview} = require('./helpers/workspace-preview.cjs');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const output = path.resolve(__dirname,'../tmp/workspace-design');
(async()=>{
  const server = createPreview({built:process.argv.includes('--built')});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base = 'http://127.0.0.1:'+server.address().port;
  const safari = process.env.TEST_WEBKIT === '1';
  const browser = safari ? await webkit.launch() : await chromium.launch({channel:'chrome'});
  try {
    await fs.mkdir(output,{recursive:true});
    const cases = [[1440,900,'dark'],[1024,768,'light'],[768,1024,'dark'],[390,844,'dark'],[320,640,'light']].filter(([width])=>!process.env.TEST_WIDTHS||process.env.TEST_WIDTHS.split(',').map(Number).includes(width));
    for(const [width,height,theme] of cases) {
      const context = await browser.newContext({viewport:{width,height},locale:'es-AR',hasTouch:width<=900,isMobile:width<600,serviceWorkers:'block',reducedMotion:width===768?'reduce':'no-preference'});
      const errors=[],requests=[];
      await context.addInitScript(theme=>{
        localStorage.setItem('estudiemos_theme',theme);
        localStorage.setItem('estudiemos_onboarding_v1','{"status":"completed"}');
        localStorage.setItem('estudiemos_home_layout_local',JSON.stringify({version:5,preset:'custom',visible:{focus:true,progress:true,assistant:false,workspace:true,classes:true,calendar:true,inbox:true,shortcuts:false}}));
        const supports=HTMLScriptElement.supports?.bind(HTMLScriptElement);
        HTMLScriptElement.supports=type=>type==='speculationrules'?false:!!supports?.(type);
      },theme);
      if(width===1024)await context.addInitScript(()=>Object.defineProperty(navigator,'windowControlsOverlay',{value:{visible:true,addEventListener(){}}}));
      await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
      context.on('request',request=>requests.push(new URL(request.url())));
      const page = await context.newPage();
      page.on('pageerror',error=>{errors.push(error.message);console.error('PAGE ERROR',error.stack);});
      await page.goto(base);
      await page.waitForFunction(()=>window.EstudiemosWorkspaceNav&&window.EstudiemosStudy&&window.EstudiemosClasses&&window.EstudiemosHomeCustomizer);
      await page.locator('[data-home-timer]:not([disabled])').waitFor();
      // The existing timer module may arrive after Agenda and insert beside its button.
      await page.evaluate(()=>{
        const timer=document.querySelector('[data-pomodoro-open]');
        timer.removeAttribute('data-nav-label');timer.removeAttribute('data-nav-key');
        document.querySelector('.agenda-top-btn').after(timer);
      });
      await page.waitForFunction(()=>document.querySelector('[data-pomodoro-open]').parentElement.querySelector('.workspace-nav-heading')?.textContent==='Estudiar');
      await page.waitForTimeout(250);
      const prefix=(safari?'webkit':'chrome')+'-'+width;
      const shot=async name=>{
        await page.waitForFunction(()=>[...document.querySelectorAll('dialog[open]')].every(node=>Number(getComputedStyle(node).opacity)>=.99));
        await page.screenshot({path:path.join(output,prefix+'-'+name+'.png')});
      };
      const fit=async locator=>{
        await locator.evaluate(async element=>{
          const animations=[];
          for(let node=element;node&&node!==document.body;node=node.parentElement)animations.push(...node.getAnimations().filter(animation=>animation.effect?.getComputedTiming().iterations!==Infinity));
          await Promise.all(animations.map(animation=>animation.finished.catch(()=>{})));
        });
        const box=await locator.boundingBox();
        assert.ok(box&&box.x>=-1&&box.y>=-1&&box.x+box.width<=width+1&&box.y+box.height<=height+1,JSON.stringify(box));
      };
      const action=async selector=>{
        if(width<=900) {
          const toggle=page.locator('[data-workspace-menu-toggle]');
          if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
          await page.waitForFunction(()=>document.documentElement.classList.contains('workspace-menu-open'));
        }
        await page.locator('.topbar '+selector).click();
        if(width<=900)await page.waitForFunction(()=>!document.documentElement.classList.contains('workspace-menu-open'));
      };
      assert.equal(await page.locator('[data-classes-open]').count(),1,'real controls are reused, not cloned');
      assert.equal(await page.locator('[data-pomodoro-open]').count(),1);
      assert.equal(await page.locator('.workspace-rail [data-general-ai-open]').isVisible(),false,'navigation must not resurrect disabled tools');
      assert.equal(await page.locator('.workspace-rail .brand__text').isVisible(),true);
      assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),theme==='dark'?'rgb(9, 12, 16)':'rgb(244, 245, 247)');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      if(await page.locator('body').evaluate(node=>node.classList.contains('home-board'))) {
        const boxes=await page.locator('[data-home-space]:not(.home-space-disabled)').evaluateAll(nodes=>nodes.filter(node=>node.getClientRects().length).map(node=>{const r=node.getBoundingClientRect();return {name:node.dataset.homeSpace,x:r.x,y:r.y,w:r.width,h:r.height};}));
        for(const box of boxes)assert.ok(box.x>=0&&box.y>=0&&box.x+box.w<=width+1&&box.y+box.h<=height+1,JSON.stringify(box));
        for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
          const a=boxes[i],b=boxes[j];
          assert.ok(Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=1||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=1,a.name+' overlaps '+b.name);
        }
      }
      await shot('home');
      if(width>900) {
        const content=await page.locator('.workspace-page').boundingBox();
        assert.ok(content.x>=232,'pinned navigation does not overlap the tools');
        if(width===1024)assert.ok(content.y>=32,'Windows window controls retain their own caption area');
        await page.locator('[data-workspace-menu-toggle]').click();
        assert.equal(await page.evaluate(()=>document.documentElement.dataset.workspaceNavigation),'collapsed');
        await page.reload();await page.waitForFunction(()=>window.EstudiemosWorkspaceNav&&window.EstudiemosStudy);
        assert.equal(await page.evaluate(()=>document.documentElement.dataset.workspaceNavigation),'collapsed');
        await page.locator('[data-workspace-menu-toggle]').click();
        await page.waitForTimeout(200);
      } else {
        await page.locator('[data-workspace-menu-toggle]').click();
        assert.equal(await page.locator('main').evaluate(node=>node.inert),true);
        assert.equal(await page.evaluate(()=>getComputedStyle(document.body).overflow),'hidden');
        await page.waitForFunction(()=>document.getElementById('workspaceNavigation').getBoundingClientRect().left>=-1);
        assert.ok((await page.locator('#workspaceNavigation').boundingBox()).height>=height-128,'drawer uses the viewport, not the header containing block');
        assert.equal(await page.locator('#workspaceNavigation').evaluate(node=>getComputedStyle(node).flexWrap),'nowrap','tool groups cannot wrap into clipped columns');
        await fit(page.locator('#workspaceNavigation')); await shot('tools');
        await page.locator('[data-workspace-menu-toggle]').press('Escape');
        assert.equal(await page.locator('main').evaluate(node=>node.inert),false);
        assert.equal(await page.locator('[data-workspace-menu-toggle]').evaluate(node=>node===document.activeElement),true);
      }
      await action('[data-quick-note-open]');
      const note=page.locator('[data-quick-panel=note]');await note.waitFor({state:'visible'});await fit(note.locator('.quick-panel'));
      await note.locator('[name=title]').fill('Preparar las dudas para la pr\u00f3xima clase');
      await note.locator('[name=title]').press('Enter');await note.waitFor({state:'hidden'});
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bandeja_agenda')||'[]').length),1);
      await action('[data-pomodoro-open]');
      const pomodoro=page.locator('.pomodoro-menu');await pomodoro.waitFor({state:'visible'});await fit(pomodoro.locator('.pomodoro-menu__panel'));
      await page.locator('[data-pomodoro-toggle]').click();
      assert.equal(await page.evaluate(()=>EstudiemosStudy.snapshot().running),true);
      await page.locator('[data-pomodoro-toggle]').click();await page.locator('[data-pomodoro-close]').click();
      await action('[data-classes-open]');
      const classes=page.locator('.classroom-dialog');await classes.waitFor({state:'visible'});await fit(classes);await shot('classes');await classes.press('Escape');
      await action('[data-friends-open]');
      const friends=page.locator('.friends-dialog');await friends.waitFor({state:'visible'});await fit(friends);await friends.press('Escape');
      if(await page.locator('[data-home-view=calendar]').isVisible())await page.locator('[data-home-view=calendar]').click();
      await page.locator('[data-calendar-expand]').click();
      const calendar=page.locator('[data-calendar-reader]');await calendar.waitFor({state:'visible'});await fit(calendar);await shot('calendar');await calendar.press('Escape');
      if(await page.locator('[data-home-view=overview]').isVisible())await page.locator('[data-home-view=overview]').click();
      await page.locator('[data-home-customize]').click();
      await page.locator('.home-layout-manage').click();
      const customize=page.locator('[data-home-customizer]');await customize.waitFor({state:'visible'});await fit(customize);await customize.locator('.home-customizer__close').click();
      await page.locator('.home-layout-done').click();
      await action('[data-account-open]');
      const account=page.locator('.account-shell');await account.waitFor({state:'visible'});await fit(account.locator('.account-panel'));await shot('account');await page.locator('[data-account-close]').click();
      if(width<=900){assert.equal(await page.locator('main').evaluate(node=>node.inert),false);assert.equal(await page.locator('.workspace-menu-backdrop').isVisible(),false);}
      const prior=requests.length;
      await page.goto(base+'/about');await page.locator('.workspace-rail').waitFor();
      await page.locator('.footer__links a[href="#privacidad"]').click();
      assert.equal(await page.locator('#privacidad').evaluate(node=>node.open),true);
      assert.ok(!requests.slice(prior).some(url=>url.pathname.startsWith('/api/')),'public project information stays independent of account APIs');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      await page.goto(base+'/mi-espacio.html');await page.locator('[data-drive-connect]').waitFor();
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);await shot('drive');
      assert.ok(!requests.some(url=>/googlesyndication|doubleclick/.test(url.hostname)),'no advertising enabled by the redesign');
      assert.deepEqual(errors,[]);
      console.log('PASS '+prefix+' '+theme+': navigation, pin persistence, touch/focus, notes, timer, classes, friends, calendar, customization, account, Drive, public information');
      await context.close();
    }
    for(const blocked of ['/scripts/workspace-chrome.js','/styles/workspace-chrome.css']) {
      const fallback=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),page=await fallback.newPage();
      await fallback.addInitScript(()=>localStorage.setItem('estudiemos_onboarding_v1','{"status":"completed"}'));
      await fallback.route('**/*',route=>{const url=new URL(route.request().url());return url.origin!==base||url.pathname===blocked?route.abort():route.continue();});
      await page.goto(base);await page.waitForFunction(()=>window.EstudiemosStudy&&document.documentElement.dataset.workspaceChromeUnavailable==='true');
      assert.equal(await page.locator('html').evaluate(node=>node.classList.contains('workspace-frame')),false);
      await page.locator('.topbar [data-quick-note-open]').click();
      const form=page.locator('[data-quick-note-form]');await form.locator('[name=title]').fill('Nota con dise\u00f1o no disponible');await form.locator('[name=title]').press('Enter');
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bandeja_agenda')||'[]').length),1);
      await fallback.close();console.log('PASS missing '+blocked+': original navigation and note saving remain usable');
    }
    const context=await browser.newContext({serviceWorkers:'block'}),page=await context.newPage();
    await page.goto(base+'/widget.html');
    assert.equal(await page.locator('.workspace-rail').count(),0);
    assert.equal(await page.locator('html').evaluate(node=>node.classList.contains('workspace-ui')),false);
    await context.close();
    console.log('PASS native desktop widget keeps its independent layout');
  } finally {await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
