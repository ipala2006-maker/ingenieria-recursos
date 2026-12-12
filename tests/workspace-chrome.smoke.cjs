const {chromium,webkit} = require(require.resolve('playwright',{paths:[__dirname,require('node:path').resolve(__dirname,'../tmp/ui-check'),...require('node:module').globalPaths]}));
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
        if(!localStorage.getItem('estudiemos_workspace_navigation_v1'))localStorage.setItem('estudiemos_workspace_navigation_v1','expanded');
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
      await page.waitForFunction(()=>window.EstudiemosWorkspaceNav&&window.EstudiemosStudy&&window.EstudiemosClasses&&window.EstudiemosHomeCustomizer&&window.EstudiemosInteractions);
      await page.locator('[data-home-timer]:not([disabled])').waitFor();
      // The existing timer module may arrive after Agenda and insert beside its button.
      await page.evaluate(()=>{
        const timer=document.querySelector('[data-pomodoro-open]');
        timer.removeAttribute('data-nav-label');timer.removeAttribute('data-nav-key');
        document.querySelector('.agenda-top-btn').after(timer);
      });
      await page.waitForFunction(()=>document.querySelector('[data-pomodoro-open]').parentElement.querySelector('.workspace-nav-heading')?.textContent==='Estudiar');
      await page.waitForTimeout(250);
      await page.evaluate(()=>document.fonts.ready);
      assert.equal(await page.locator('h1').evaluate(node=>getComputedStyle(node).fontFamily.includes('Gabarito')),true);
      assert.equal(await page.locator('h1').evaluate(node=>getComputedStyle(node).fontWeight),'900');
      assert.equal(await page.evaluate(()=>document.fonts.check('900 44px Gabarito')&&document.fonts.check('400 16px Geist')),true);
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
        const ownScreen=await locator.evaluate(node=>Boolean(node.closest('.workspace-tool-screen')));
        const box=ownScreen?await locator.evaluate(node=>node.closest('.workspace-tool-screen').getBoundingClientRect().toJSON()):await locator.boundingBox();
        assert.ok(box&&box.x>=-1&&box.y>=-1&&box.x+box.width<=width+1&&box.y+box.height<=height+1,JSON.stringify(box));
      };
      const action=async selector=>{
        if(width<=900 && await page.locator('.topbar '+selector).evaluate(node=>Boolean(node.closest('[inert]')))) {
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
      assert.equal(await page.evaluate(()=>getComputedStyle(document.body).backgroundColor),theme==='dark'?'rgb(10, 10, 10)':'rgb(244, 245, 247)');
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
      const frames=await page.locator('.workspace-page [data-home-space]:not([data-home-space=shortcuts])').evaluateAll(nodes=>nodes.filter(node=>node.getClientRects().length).map(node=>{const style=getComputedStyle(node);return {radius:style.borderRadius,border:style.borderTopWidth,fill:style.backgroundColor};}));
      for(const frame of frames){assert.equal(frame.radius,'22px');assert.equal(frame.border,'1px');assert.notEqual(frame.fill,'rgba(0, 0, 0, 0)');}
      if(await page.locator('body').evaluate(node=>node.classList.contains('home-board'))) {
        const boxes=await page.locator('[data-home-space]:not(.home-space-disabled)').evaluateAll(nodes=>nodes.filter(node=>node.getClientRects().length).map(node=>{const r=node.getBoundingClientRect();return {name:node.dataset.homeSpace,x:r.x,y:r.y,w:r.width,h:r.height};}));
        for(const box of boxes)assert.ok(box.x>=0&&box.y>=0&&box.x+box.w<=width+1&&box.y+box.h<=height+1,JSON.stringify(box));
        const title=await page.locator('.study-home__head').boundingBox();
        assert.ok(title.y+title.height<=Math.min(...boxes.map(box=>box.y))+1,'the complete title and date row stay above the tool grid');
        for(let i=0;i<boxes.length;i++)for(let j=i+1;j<boxes.length;j++){
          const a=boxes[i],b=boxes[j];
          assert.ok(Math.min(a.x+a.w,b.x+b.w)-Math.max(a.x,b.x)<=1||Math.min(a.y+a.h,b.y+b.h)-Math.max(a.y,b.y)<=1,a.name+' overlaps '+b.name);
        }
      }
      await shot('home');
      if(width>900) {
        const alignment=await page.locator('.workspace-rail [data-nav-label]:visible').evaluateAll(nodes=>nodes.map(node=>{
          const icon=node.querySelector('.workspace-nav-icon').getBoundingClientRect(),label=node.querySelector('.workspace-nav-label').getBoundingClientRect(),style=getComputedStyle(node);
          return {key:node.dataset.navKey,delta:Math.abs(icon.y+icon.height/2-label.y-label.height/2),size:style.fontSize,font:style.fontFamily,mask:getComputedStyle(node.querySelector('.workspace-nav-icon')).maskImage};
        }));
        for(const row of alignment){assert.ok(row.delta<1,JSON.stringify(row));assert.equal(row.size,'14.5px');assert.notEqual(row.mask,'none');}
        assert.equal(new Set(alignment.map(row=>row.font)).size,1,'labels use one font, not generated pseudo-content');
        // Late account/theme rendering must not erase the unified label and icon.
        await page.locator('[data-account-open]').evaluate(node=>node.querySelector('.workspace-nav-label').remove());
        await page.locator('[data-account-open] .workspace-nav-label').waitFor();
        const before=await page.locator('[data-nav-key=home] .workspace-nav-icon').boundingBox();
        const content=await page.locator('.workspace-page').boundingBox();
        assert.ok(content.x>=232,'pinned navigation does not overlap the tools');
        if(width===1024)assert.ok(content.y>=32,'Windows window controls retain their own caption area');
        await page.locator('.workspace-nav-pin').click();
        assert.equal(await page.evaluate(()=>document.documentElement.dataset.workspaceNavigation),'collapsed');
        await page.locator('.workspace-nav-pin').evaluate(node=>node.blur());await page.mouse.move(width-5,10);await page.waitForTimeout(350);
        const collapsed=await page.locator('[data-nav-key=home] .workspace-nav-icon').boundingBox();
        assert.ok(Math.abs(before.y-collapsed.y)<1,'collapsing the sidebar cannot move the icon rows vertically');
        await page.locator('[data-nav-key=home]').hover();await page.waitForTimeout(350);
        const expanded=await page.locator('[data-nav-key=home] .workspace-nav-icon').boundingBox();
        assert.ok(Math.abs(collapsed.y+collapsed.height/2-expanded.y-expanded.height/2)<=1.1,'hover expansion only reveals labels, without jumping groups: '+JSON.stringify({collapsed,expanded}));
        assert.ok((await page.locator('.workspace-rail').boundingBox()).width>=231);
        await shot('expanded');await page.mouse.move(width-5,10);
        await page.reload();await page.waitForFunction(()=>window.EstudiemosWorkspaceNav&&window.EstudiemosStudy);
        assert.equal(await page.evaluate(()=>document.documentElement.dataset.workspaceNavigation),'collapsed');
        await page.locator('.workspace-nav-pin').click();
        await page.waitForTimeout(200);
      } else {
        await page.locator('[data-workspace-menu-toggle]').click();
        assert.equal(await page.locator('main').evaluate(node=>node.inert),true);
        assert.equal(await page.evaluate(()=>getComputedStyle(document.body).overflow),'hidden');
        await page.waitForFunction(()=>document.getElementById('workspaceNavigation').getBoundingClientRect().left>=-1);
        const sheet=await page.locator('#workspaceNavigation').boundingBox(),dock=await page.locator('.workspace-mobile-dock').boundingBox();
        assert.ok(sheet.height>=200&&sheet.y>=64&&sheet.y+sheet.height<=dock.y,'More fits above the bottom dock and below the header');
        assert.equal(await page.locator('#workspaceNavigation').evaluate(node=>getComputedStyle(node).flexWrap),'nowrap','tool groups cannot wrap into clipped columns');
        await fit(page.locator('#workspaceNavigation')); await shot('tools');
        await page.locator('[data-workspace-menu-toggle]').press('Escape');
        assert.equal(await page.locator('main').evaluate(node=>node.inert),false);
        assert.equal(await page.locator('[data-workspace-menu-toggle]').evaluate(node=>node===document.activeElement),true);
      }
      await action('[data-quick-note-open]');
      const note=page.locator('[data-quick-panel=note]');await note.waitFor({state:'visible'});await fit(note.locator('.quick-panel'));
      assert.equal(await note.locator('.quick-note-preview').isVisible(),width>900,'desktop summary does not crowd compact screens');
      assert.equal(await note.locator('[name=title]').evaluate(node=>getComputedStyle(node).borderRadius),'18px');
      assert.equal(await note.locator('[name=title]').evaluate(node=>getComputedStyle(node).fontWeight),'700');
      assert.equal(await note.locator('[data-quick-panel-close]').isVisible(),false,'top-level tabs have no redundant dismissal');
      await note.locator('[name=title]').fill('Preparar las dudas para la pr\u00f3xima clase');
      await page.waitForFunction(()=>document.querySelector('[data-note-preview-title]').textContent===document.querySelector('[data-quick-note-form] [name=title]').value);
      if(width>900){
        await note.locator('[name=inboxDateEnabled]').check();
        await note.locator('[name=inboxNoteDate]').fill('2030-02-28');
        await page.waitForFunction(()=>document.querySelector('[data-note-preview-day]').textContent==='28');
        await fit(note.locator('.quick-panel'));await shot('note-preview');
        await note.locator('[name=inboxDateEnabled]').uncheck();
        await page.waitForFunction(()=>document.querySelector('[data-note-preview-day]').textContent==='Sin fecha');
        assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bandeja_agenda')||'[]').length),0,'summary edits never save a task');
      }
      await note.locator('[name=title]').press('Enter');await note.waitFor({state:'hidden'});
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bandeja_agenda')||'[]').length),1);
      await action('[data-pomodoro-open]');
      const pomodoro=page.locator('.pomodoro-menu');await pomodoro.waitFor({state:'visible'});await fit(pomodoro.locator('.pomodoro-menu__panel'));
      await page.waitForFunction(()=>document.querySelector('[data-nav-key=pomodoro]').hasAttribute('data-nav-active'));
      await page.locator('[data-pomodoro-toggle]').click();
      assert.equal(await page.evaluate(()=>EstudiemosStudy.snapshot().running),true);
      await page.locator('[data-pomodoro-toggle]').click();await page.locator('[data-pomodoro-close]').click();
      await action('[data-classes-open]');
      const classes=page.locator('.classroom-dialog');await classes.waitFor({state:'visible'});await fit(classes);await shot('classes');
      for(const action of await classes.locator('[data-class-create],[data-class-join]').all())assert.equal(await action.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1),true,'text commands cannot inherit the small circular close-button box');
      await classes.press('Escape');await classes.waitFor({state:'hidden'});
      await action('[data-friends-open]');
      const friends=page.locator('.friends-dialog');await friends.waitFor({state:'visible'});await fit(friends);await friends.press('Escape');await friends.waitFor({state:'hidden'});
      if(await page.locator('[data-home-view=calendar]').isVisible())await page.locator('[data-home-view=calendar]').click();
      await page.locator('[data-calendar-expand]').click();
      const calendar=page.locator('[data-calendar-reader]');await calendar.waitFor({state:'visible'});await fit(calendar);
      const tabs=calendar.locator('.calendar-reader__tabs');await tabs.locator('[data-calendar-detail-tab=program]').click();
      await page.waitForFunction(()=>document.querySelector('.calendar-reader__tabs')?.dataset.motionTabs==='ready');
      const verifySelection=async()=>{
        await page.waitForTimeout(300);
        const value=await tabs.evaluate(node=>{const active=node.querySelector('[aria-selected=true]'),s=getComputedStyle(node),r=active.getBoundingClientRect(),p=node.getBoundingClientRect();return {x:parseFloat(s.getPropertyValue('--selection-x')),y:parseFloat(s.getPropertyValue('--selection-y')),w:parseFloat(s.getPropertyValue('--selection-w')),actualX:r.left-p.left-node.clientLeft,actualY:r.top-p.top-node.clientTop,actualW:r.width,duration:getComputedStyle(node,'::before').transitionDuration};});
        assert.ok(Math.abs(value.x-value.actualX)<1&&Math.abs(value.y-value.actualY)<1&&Math.abs(value.w-value.actualW)<1,JSON.stringify(value));
        if(width===768)assert.equal(value.duration,'0s');
      };
      await verifySelection();await tabs.locator('[data-calendar-detail-tab=agenda]').click();await verifySelection();
      if(width===1440){
        await tabs.locator('[data-calendar-detail-tab=program]').click();await page.emulateMedia({reducedMotion:'reduce'});
        await page.waitForFunction(()=>!document.querySelector('#calendarProgramPanel').getAnimations().some(animation=>animation.playState==='running'));
        await tabs.locator('[data-calendar-detail-tab=agenda]').click();
        assert.equal(await page.locator('#calendarAgendaPanel').evaluate(node=>node.getAnimations().some(animation=>animation.playState==='running')),false);
        await page.emulateMedia({reducedMotion:'no-preference'});
      }
      await shot('calendar');await calendar.press('Escape');await calendar.waitFor({state:'hidden'});
      await page.waitForFunction(()=>!document.documentElement.classList.contains('workspace-screen-active'));
      if(await page.locator('[data-home-view=overview]').isVisible())await page.locator('[data-home-view=overview]').click();
      await page.locator('[data-home-customize]').click();
      if(width===1440){
        const tool=page.locator('[data-home-space=focus]'),neighbor=page.locator('[data-home-space=progress]');
        const original=await tool.boundingBox(),untouched=await neighbor.boundingBox();
        const resize=await page.locator('[data-home-resize=focus][data-edge=se]').boundingBox();
        assert.equal(await page.evaluate(({x,y})=>document.elementFromPoint(x,y)?.closest('[data-home-resize]')?.dataset.homeResize,{x:resize.x+resize.width/2,y:resize.y+resize.height/2}),'focus','rounded corners must not block the resize handle');
        await page.mouse.move(resize.x+resize.width/2,resize.y+resize.height/2);await page.mouse.down();
        await page.mouse.move(resize.x+resize.width/2-40,resize.y+resize.height/2-40,{steps:6});await page.mouse.up();await page.waitForTimeout(320);
        assert.ok(Math.abs((await tool.boundingBox()).width-original.width+40)<2,'resizing remains continuous with the new heading offset');
        assert.deepEqual(await neighbor.boundingBox(),untouched,'resizing cannot displace a neighbor');
        const move=await page.locator('[data-home-move=focus]').boundingBox();
        await page.mouse.move(move.x+move.width/2,move.y+move.height/2);await page.mouse.down();
        await page.mouse.move(move.x+move.width/2+20,move.y+move.height/2+20,{steps:6});await page.mouse.up();await page.waitForTimeout(320);
        const moved=await tool.boundingBox();
        assert.ok(Math.abs(moved.x-original.x-20)<2&&Math.abs(moved.y-original.y-20)<2,'dragging follows the pointer in both axes');
      }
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
    const fresh=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'}),freshPage=await fresh.newPage();
    await fresh.addInitScript(()=>localStorage.setItem('estudiemos_onboarding_v1','{"status":"completed"}'));
    await fresh.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
    await freshPage.goto(base);await freshPage.waitForFunction(()=>window.EstudiemosWorkspaceNav&&window.EstudiemosHomeCustomizer);
    await freshPage.evaluate(()=>document.fonts.ready);await freshPage.mouse.move(1000,100);
    assert.equal(await freshPage.locator('html').getAttribute('data-workspace-navigation'),'collapsed');
    assert.equal(Math.round((await freshPage.locator('.workspace-rail').boundingBox()).width),68);
    assert.equal(await freshPage.locator('body').evaluate(node=>getComputedStyle(node).fontFamily.includes('Geist')),true);
    for(const selector of ['.home-start-primary','.home-start-secondary','[data-home-connect-drive]'])assert.equal(await freshPage.locator(selector).evaluate(node=>getComputedStyle(node).borderRadius),'999px');
    await freshPage.screenshot({path:path.join(output,(safari?'webkit':'chrome')+'-1440-default-home.png')});
    await freshPage.setViewportSize({width:1280,height:400});await freshPage.locator('.topbar [data-quick-note-open]').click();
    const shortNote=freshPage.locator('[data-quick-panel=note]');await shortNote.waitFor({state:'visible'});
    await shortNote.locator('[name=title]').fill('Una tarea en una ventana de poca altura');
    await shortNote.locator('[name=inboxDateEnabled]').check();
    await shortNote.locator('.quick-panel').evaluate(async node=>{await Promise.all(node.getAnimations().map(a=>a.finished.catch(()=>{})));});
    const shortBox=await shortNote.locator('.quick-panel').boundingBox(),saveBox=await shortNote.locator('[type=submit]').boundingBox();
    assert.ok(shortBox.y>=0&&saveBox.x>=0&&saveBox.x+saveBox.width<=1281,'short screens retain an uncut form');
    await shortNote.locator('[type=submit]').scrollIntoViewIfNeeded();
    const visibleSave=await shortNote.locator('[type=submit]').boundingBox();
    assert.ok(visibleSave.y>=0&&visibleSave.y+visibleSave.height<=401,'the single screen scroll keeps Save reachable');
    assert.equal(await shortNote.locator('.quick-note-preview').isVisible(),false);
    await freshPage.screenshot({path:path.join(output,(safari?'webkit':'chrome')+'-short-note.png')});
    await fresh.close();console.log('PASS compact fresh install: 68px rail, Geist body, Gabarito headings, no preference reset');
    for(const blocked of ['/scripts/workspace-chrome.js','/styles/workspace-chrome.css','/scripts/workspace-interactions.js','/scripts/tool-screens.js','/assets/fonts/gabarito-latin.woff2','/assets/fonts/geist-latin.woff2']) {
      const optional=blocked.includes('interactions')||blocked.includes('tool-screens')||blocked.includes('woff2');
      const fallback=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),page=await fallback.newPage();
      await fallback.addInitScript(()=>localStorage.setItem('estudiemos_onboarding_v1','{"status":"completed"}'));
      await fallback.route('**/*',route=>{const url=new URL(route.request().url());return url.origin!==base||url.pathname===blocked?route.abort():route.continue();});
      await page.goto(base);await page.waitForFunction(optional=>window.EstudiemosStudy&&(optional?window.EstudiemosWorkspaceNav:document.documentElement.dataset.workspaceChromeUnavailable==='true'),optional);
      assert.equal(await page.locator('html').evaluate(node=>node.classList.contains('workspace-frame')),optional);
      if(optional)await page.locator('[data-workspace-menu-toggle]').click();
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
