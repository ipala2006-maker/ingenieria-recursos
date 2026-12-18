const {chromium,webkit}=require(require.resolve('playwright',{paths:[__dirname,require('node:path').resolve(__dirname,'../tmp/ui-check'),...require('node:module').globalPaths]}));
const {createPreview}=require('./helpers/workspace-preview.cjs');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
(async()=>{
  const server=createPreview({built:process.argv.includes('--built')});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  const base='http://127.0.0.1:'+server.address().port;
  const safari=process.env.TEST_WEBKIT==='1',browser=safari?await webkit.launch():await chromium.launch({channel:'chrome'});
  try{
    await fs.mkdir('tmp/tool-screens',{recursive:true});
    for(const [width,height,theme] of [[1440,1000,'dark'],[1024,768,'light'],[820,1024,'light'],[390,844,'dark'],[320,640,'light']]){
      if(process.env.TEST_WIDTHS&&!process.env.TEST_WIDTHS.split(',').map(Number).includes(width))continue;
      const context=await browser.newContext({viewport:{width,height},hasTouch:width<=900,isMobile:width<600,serviceWorkers:'block',locale:'es-AR'});
      await context.addInitScript(theme=>{
        localStorage.setItem('estudiemos_theme',theme);
        localStorage.setItem('estudiemos_onboarding_v1','{"status":"completed"}');
        localStorage.setItem('estudiemos_workspace_navigation_v1','collapsed');
      },theme);
      await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
      const page=await context.newPage(),errors=[],writes=[];
      page.on('pageerror',error=>errors.push(error.stack));
      page.on('request',request=>{if(request.method()!=='GET')writes.push(request.url());});
      await page.goto(base);
      await page.waitForFunction(()=>window.EstudiemosScreens&&window.EstudiemosWorkspaceNav&&window.EstudiemosClasses&&document.querySelector('.pomodoro-menu')&&document.querySelector('.friends-dialog')&&document.querySelector('.account-shell'));
      const prefix=(safari?'webkit':'chrome')+'-'+width;
      const action=async selector=>{
        if(width<=900&&await page.locator('.topbar '+selector).evaluate(node=>Boolean(node.closest('[inert]')))){
          if(await page.locator('[data-workspace-menu-toggle]').getAttribute('aria-expanded')!=='true')await page.locator('[data-workspace-menu-toggle]').click();
          await page.waitForFunction(()=>document.documentElement.classList.contains('workspace-menu-open'));
        }
        await page.locator('.topbar '+selector).click();
      };
      const screen=async (key,secondary=['day','tools'].includes(key))=>{
        await page.waitForFunction(key=>document.documentElement.dataset.workspaceScreen===key,key);
        const surface=page.locator('.workspace-tool-screen');
        await surface.waitFor({state:'visible'});
        await surface.evaluate(node=>new Promise(resolve=>requestAnimationFrame(()=>{void node.offsetWidth;resolve();})));
        assert.equal(await surface.count(),1,'one tool screen, not a stack of overlays');
        assert.equal(await surface.evaluate(node=>node.matches(':modal')),false,'main tools do not trap the navigation in the modal top layer');
        const box=await surface.boundingBox();
        if(width>900){
          const rail=await page.locator('.workspace-rail').boundingBox();
          assert.equal(box.x,rail.x+rail.width,'tool starts after navigation');
          assert.equal(box.x+box.width,width,'tool uses the remaining viewport');
        }
        assert.ok(box.x>=-1&&box.y>=-1&&box.x+box.width<=width+1&&box.y+box.height<=height+1,JSON.stringify({box,style:await surface.evaluate(node=>{const s=getComputedStyle(node);return {class:node.className,inset:s.inset,transform:s.transform,translate:s.translate,transition:s.transition,viewport:[innerWidth,innerHeight]};})}));
        assert.equal(await page.locator('main').first().evaluate(node=>getComputedStyle(node).visibility),'hidden');
        assert.equal(await surface.evaluate(node=>node.inert),false);
        assert.equal(await surface.evaluate(node=>getComputedStyle(node).backdropFilter),'none');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true);
        const close=surface.locator('[data-screen-back]');
        const layout=await surface.evaluate(node=>{
          const s=getComputedStyle(node),panel=node.querySelector(':scope > :is(.quick-panel,.streak-menu__panel,.pomodoro-menu__panel,.account-panel,.agenda-board__panel,.classroom-shell,.calendar-reader__body)');
          return {width:node.clientWidth-parseFloat(s.paddingLeft)-parseFloat(s.paddingRight),panel:panel?.getBoundingClientRect().width,overflow:node.scrollWidth-node.clientWidth};
        });
        assert.ok(layout.overflow<=1,key+' horizontal overflow: '+JSON.stringify(layout));
        if(layout.panel)assert.ok(layout.panel>=layout.width-2,key+' panel too narrow: '+JSON.stringify(layout));
        assert.equal(await close.count(),secondary?1:0);
        assert.equal(await surface.locator('[data-screen-native-close]:visible').count(),0);
        if(secondary){assert.equal(await close.innerText(),'');assert.match(await close.getAttribute('aria-label'),/^Cerrar /);const hit=await close.boundingBox();assert.ok(hit.width>=44&&hit.height>=44);}
        return surface;
      };
      assert.equal(await page.locator('[data-streak-calendar] .streak-calendar__day').count(),0,'do not render the hidden calendar at startup');
      await action('[data-quick-note-open]');
      const note=await screen('note');
      await note.locator('[name=title]').fill('Conservar mi borrador al cambiar de pantalla');
      await page.screenshot({path:path.join('tmp/tool-screens',prefix+'-note.png')});
      await action('[data-pomodoro-open]');await screen('pomodoro');
      if(width<=900){
        await page.locator('[data-workspace-menu-toggle]').click();
        await page.keyboard.press('Escape');
        assert.equal(await page.locator('[data-workspace-menu-toggle]').getAttribute('aria-expanded'),'false');
        await screen('pomodoro');
      }
      const dial=page.locator('.workspace-tool-screen .pomodoro-timer'),bounds=await dial.boundingBox();
      assert.ok(bounds.width>=(width>=800?235:175)&&Math.abs(bounds.height-bounds.width)<2,JSON.stringify(bounds));
      const settings=page.locator('[data-pomodoro-config-toggle]');await settings.click();
      for(const selector of ['.pomodoro-head','.pomodoro-cycle-status','.pomodoro-head h2']){
        const size=await page.locator('.workspace-tool-screen '+selector).evaluate(el=>[el.clientWidth,el.scrollWidth,el.clientHeight,el.scrollHeight]);
        assert.ok(size[1]<=size[0]+1 && size[3]<=size[2]+1,selector+' clipped: '+size);
      }
      await page.locator('.pomodoro-settings-panel').waitFor({state:'visible'});await settings.click();
      await page.locator('[data-pomodoro-toggle]').click();
      assert.equal(await page.evaluate(()=>EstudiemosStudy.snapshot().running),true);
      await page.goBack();await screen('note');
      assert.equal(await note.locator('[name=title]').inputValue(),'Conservar mi borrador al cambiar de pantalla');
      assert.equal(await page.evaluate(()=>EstudiemosStudy.snapshot().running),true,'changing tools must not stop a timer');
      await page.goForward();await screen('pomodoro');
      await page.locator('[data-pomodoro-toggle]').click();
      await page.screenshot({path:path.join('tmp/tool-screens',prefix+'-pomodoro.png')});
      await action('[data-streak-open]');const progress=await screen('progress');
      assert.equal(await progress.locator('.streak-calendar__day').count(),42);
      await progress.locator('[data-streak-chart-range=month]').click();
      assert.equal(await progress.locator('.streak-chart__point').count(),30);
      const scrollers=await progress.evaluate(n=>[...n.querySelectorAll('*')].filter(el=>el.scrollHeight>el.clientHeight+1&&['auto','scroll'].includes(getComputedStyle(el).overflowY)).map(el=>el.className));
      assert.deepEqual(scrollers,[],'progress has one scroll owner');
      await progress.locator('[data-screen-bar] > span').click();await screen('progress');
      await action('[data-friends-open]');await screen('friends');
      await action('[data-classes-open]');await screen('classes');
      await page.screenshot({path:path.join('tmp/tool-screens',prefix+'-classes.png')});
      await action('[data-agenda-open]');await screen('calendar');
      await action('[data-account-open]');const account=await screen('account');
      await page.screenshot({path:path.join('tmp/tool-screens',prefix+'-account.png')});
      await page.reload();await screen('account');
      await page.locator('.account-panel #accountTitle').waitFor({state:'visible'});
      await page.locator('.account-panel #accountDeviceHeading').waitFor({state:'visible'});
      await page.goBack();await screen('calendar');
      await action('[data-quick-note-open]');await screen('note');
      if(width<=900){
        await page.locator('[data-workspace-menu-toggle]').click();assert.equal(await note.evaluate(node=>node.inert),true);
        await page.locator('[data-workspace-menu-toggle]').press('Escape');assert.equal(await note.evaluate(node=>node.inert),false);
        await screen('note');
        assert.equal(new URL(page.url()).searchParams.get('pantalla'),'anotar','Escape in the drawer must not navigate away from the tool');
      }
      await note.press('Escape');await screen('calendar');
      await action('[data-nav-key=home]');
      await page.waitForFunction(()=>!document.documentElement.classList.contains('workspace-screen-active'));
      assert.equal(new URL(page.url()).searchParams.has('pantalla'),false);
      assert.equal(await page.locator('main').first().evaluate(node=>getComputedStyle(node).visibility),'visible');
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('bandeja_agenda')||'[]').length),0,'navigation never saves the draft');
      await page.goto(base+'/?pantalla=dia');const day=await screen('day');
      await day.locator('[data-calendar-edit-day]').click();const inbox=await screen('calendar',true);
      await inbox.locator('[data-screen-back]').click();await screen('day');
      await page.goto(base+'/?pantalla=anotar');await screen('note');
      await action('[data-nav-key=home]');
      await page.waitForFunction(()=>!document.documentElement.classList.contains('workspace-screen-active'));
      assert.equal(new URL(page.url()).origin,base,'a direct tool link can return without leaving the app');
      if(width===1440){
        await page.goto(base);
        await page.waitForFunction(()=>window.EstudiemosWorkspaceNav&&window.EstudiemosScreens&&document.querySelector('[data-quick-panel=note]'));
        assert.equal(await page.locator('.workspace-nav-pin').count(),0);
        await page.locator('.topbar [data-quick-note-open]').click();await screen('note');
        await action('[data-nav-key=home]');
        await page.waitForFunction(()=>!document.documentElement.classList.contains('workspace-screen-active'));
        assert.equal((await page.locator('.workspace-rail').boundingBox()).width,232);
        await page.locator('.topbar [data-classes-open]').press('Enter');await screen('classes');
        const title=page.locator('[data-screen-bar] > span');
        await title.focus();
        assert.equal(await title.evaluate(node=>getComputedStyle(node).outlineStyle),'none');
        await page.keyboard.press('Tab');
        assert.equal(await page.evaluate(()=>document.activeElement.matches(':focus-visible')&&getComputedStyle(document.activeElement).outlineStyle!=='none'),true);
        for(const [value,key] of [['catedras','classes'],['cuenta','account'],['calendario','calendar'],['dia','day'],['herramientas','tools'],['amigos','friends'],['progreso','progress'],['pomodoro','pomodoro']]){
          await page.goto(base+'/?pantalla='+value);await screen(key);
          if(['day','tools'].includes(key))await page.locator('[data-screen-back]').click();else await action('[data-nav-key=home]');
          await page.waitForFunction(()=>!document.documentElement.classList.contains('workspace-screen-active'));
        }
        await action('[data-quick-note-open]');await screen('note');
        await note.locator('[name=title]').fill('Conservar el borrador durante un ingreso desde un editor');
        await page.evaluate(()=>{const editor=document.createElement('dialog');editor.className='drive-dialog';editor.dataset.testNestedEditor='';editor.innerHTML='<button type="button">Editor local de prueba</button>';document.body.append(editor);editor.showModal();EstudiemosAccount.open();});
        assert.equal(await page.locator('.account-shell').evaluate(node=>node.matches(':modal')),true,'nested login stays accessible above a native editor');
        await page.locator('[data-account-close]').click();
        assert.equal(await page.locator('[data-test-nested-editor]').evaluate(node=>node.open),true,'login must not discard the original editor');
        await page.evaluate(()=>{const editor=document.querySelector('[data-test-nested-editor]');editor.close();editor.remove();});
        await screen('note');assert.equal(await note.locator('[name=title]').inputValue(),'Conservar el borrador durante un ingreso desde un editor');
        await action('[data-nav-key=home]');await page.waitForFunction(()=>!document.documentElement.classList.contains('workspace-screen-active'));
      }
      if(width===390){
        await action('[data-pomodoro-open]');await screen('pomodoro');
        await page.evaluate(()=>Object.defineProperty(document,'pictureInPictureEnabled',{configurable:true,value:false}));
        await page.locator('[data-pomodoro-popout]').click();
        await page.waitForFunction(()=>document.querySelector('.pomodoro-menu').classList.contains('is-mobile-floating'));
        assert.equal(await page.locator('html').evaluate(node=>node.classList.contains('workspace-screen-active')),false,'compact timer releases the main screen');
        await page.locator('[data-pomodoro-popout]').click();await screen('pomodoro');
        assert.equal(await page.locator('.pomodoro-menu').evaluate(node=>node.classList.contains('is-mobile-floating')),false);
      }
      assert.deepEqual(writes,[]);assert.deepEqual(errors,[]);
      await context.close();console.log('PASS '+prefix+': separate screens, back/forward/reload, draft/timer continuity, live navigation, touch unlock, no writes');
    }
  }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
