const {chromium,webkit}=require('../tmp/ui-check/node_modules/playwright');
const {createPreview}=require('./helpers/workspace-preview.cjs'),{clickTool}=require('./helpers/workspace-actions.cjs');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path');
(async()=>{
 const server=createPreview({built:process.argv.includes('--built')});await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const base='http://127.0.0.1:'+server.address().port,engine=process.env.TEST_WEBKIT==='1'?'webkit':'chrome';
 const browser=engine==='webkit'?await webkit.launch():await chromium.launch({channel:'chrome'}),out=path.join(__dirname,'../tmp/component-system');
 try{
  await fs.mkdir(out,{recursive:true});
  for(const [width,height,theme,reduced] of [[1440,1000,'dark',false],[1024,800,'light',false],[768,1024,'dark',true],[390,844,'dark',false],[320,640,'light',true]]){
   const context=await browser.newContext({viewport:{width,height},isMobile:width<600,hasTouch:width<=900,serviceWorkers:'block',reducedMotion:reduced?'reduce':'no-preference'});
   const errors=[],requests=[];context.on('request',request=>requests.push(new URL(request.url())));
   await context.route('**/*',route=>new URL(route.request().url()).origin===base?route.continue():route.abort());
   await context.addInitScript(theme=>{
    localStorage.setItem('estudiemos_theme',theme);localStorage.setItem('estudiemos_onboarding_v1','{"status":"completed"}');
    localStorage.setItem('estudiemos_home_layout_local',JSON.stringify({version:5,preset:'custom',visible:{focus:false,progress:false,assistant:false,workspace:false,classes:false,calendar:true,inbox:true,shortcuts:false}}));
    const key=date=>[date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
    const names=['Parcial de Álgebra','Guía de Física','Entrega de programación','Consulta de Química','Trabajo de estadística'];
    const items=['blue','teal','violet','rose','amber'].map((color,index)=>{const date=new Date();date.setDate(date.getDate()+index);return {id:'color-'+index,title:names[index],date:key(date),type:index?'Tarea':'Examen',color,done:false,horaInicio:'09:00',createdAt:1};});
    const doneDate=new Date(),examDate=new Date();doneDate.setDate(doneDate.getDate()+5);examDate.setDate(examDate.getDate()+6);
    localStorage.setItem('bandeja_agenda',JSON.stringify([...items,...items.map((item,index)=>({...item,id:'undated-'+index,date:''})),{id:'completed-neutral',title:'Guía entregada',type:'Tarea',date:key(doneDate),done:true,horaInicio:'10:00'},{id:'exam-neutral',title:'Final de Física',type:'Examen',date:key(examDate),done:false,horaInicio:'10:00'}]));
   },theme);
   const page=await context.newPage();page.on('pageerror',error=>errors.push(error.message));
   await page.goto(base);await page.waitForFunction(()=>window.EstudiemosWorkspaceNav&&window.EstudiemosInteractions&&window.EstudiemosInboxAlarms&&window.EstudiemosNoteColors&&window.EstudiemosHomeCustomizer);
   await page.evaluate(()=>document.fonts.ready);
   const homeHeads=await page.locator('.dashboard-widget__head,.study-tool-head').evaluateAll(nodes=>nodes.filter(node=>node.getClientRects().length).map(node=>{const style=getComputedStyle(node);return {fill:style.backgroundImage,shadow:style.boxShadow};}));
   for(const head of homeHeads)assert.deepEqual(head,{fill:'none',shadow:'none'},'home sections do not introduce rectangular bands or colored rules');
   assert.equal(await page.locator('.dashboard-calendar[data-view=week] .dashboard-calendar__number').evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).display==='none')),true,'weekly dates cannot reveal their month-only number marker');
   if(width>900){
    await page.locator('.dashboard-agenda__item.is-colored').first().waitFor({state:'attached'});
    const fills=await page.locator('.dashboard-agenda__item.is-colored').evaluateAll(nodes=>nodes.map(node=>getComputedStyle(node).backgroundImage));
    assert.ok(new Set(fills).size>=Math.min(3,fills.length)&&fills.length>0,'rendered colored tasks have distinct raised surfaces: '+JSON.stringify(fills));
    await page.screenshot({path:path.join(out,`${engine}-${width}-home.png`)});
   }
   const saved=await page.evaluate(()=>localStorage.getItem('bandeja_agenda'));
   await clickTool(page,'.topbar [data-quick-note-open]');const note=page.locator('[data-quick-panel=note]');await note.waitFor({state:'visible'});
   await note.locator('[name=title]').fill('Preparar la próxima entrega de la comisión');
   assert.equal(await note.locator('.quick-panel__head').evaluate(node=>getComputedStyle(node).backgroundImage),'none');
   assert.equal(await note.locator('.quick-panel__head').evaluate(node=>getComputedStyle(node).borderInlineStartColor),'rgba(0, 0, 0, 0)');
   for(const color of ['blue','teal','violet','rose','amber']){
    await note.locator('.note-color-option').filter({has:page.locator('[name=noteColor][value='+color+']')}).click();
    await page.waitForFunction(color=>document.querySelector('.quick-note-preview').dataset.noteColor===color,color);
   }
   await note.locator('.note-color-option').filter({has:page.locator('[name=noteColor][value=teal]')}).click();
   await note.locator('[name=inboxDateEnabled]').check();
   await note.locator('[name=inboxNoteDate]').fill('2030-02-28');await note.locator('[name=title]').focus();
   await page.waitForFunction(()=>document.querySelector('[data-note-preview-day]').textContent==='28');
   const title=await note.locator('[name=title]').evaluate(node=>{const s=getComputedStyle(node);return {size:s.fontSize,weight:s.fontWeight,radius:s.borderRadius};});
   assert.deepEqual(title,{size:width>900?'17px':'16px',weight:'700',radius:'18px'});
   const toggle=note.locator('[name=inboxDateEnabled]');await page.waitForFunction(()=>getComputedStyle(document.querySelector('[name=inboxDateEnabled]'),'::after').transform.includes('16'));
   assert.equal(await toggle.evaluate(node=>node.checked),true);
   assert.equal(await note.locator('.quick-note-preview').isVisible(),width>900);
   const save=note.locator('[type=submit]'),box=await save.boundingBox();
   if(width>900&&!reduced){
    await save.hover();await save.evaluate(async node=>{await Promise.all(node.getAnimations().map(a=>a.finished.catch(()=>{})));});
    const hovered=await save.boundingBox();assert.equal(hovered.width,box.width);assert.equal(hovered.height,box.height);
    assert.equal(await save.evaluate(node=>getComputedStyle(node).translate),'0px -1px');
   }
   await note.locator('.quick-panel').evaluate(async node=>{await Promise.all(node.getAnimations({subtree:true}).filter(a=>a.effect?.getComputedTiming().iterations!==Infinity).map(a=>a.finished.catch(()=>{})));});
   await page.screenshot({path:path.join(out,`${engine}-${width}-note.png`)});
   assert.equal(await page.evaluate(()=>localStorage.getItem('bandeja_agenda')),saved,'all style interactions leave data unchanged');
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   const b=await note.locator('.quick-panel').boundingBox();assert.ok(b.x>=0&&b.y>=0&&b.x+b.width<=width+1&&b.y+b.height<=height+1);
   assert.ok(!requests.some(url=>/googlesyndication|doubleclick/.test(url.href)));assert.deepEqual(errors,[]);
   await context.close();console.log(`PASS ${engine} ${width} ${theme}: real color surfaces, draft palette, type/shape, switches, hover geometry, no writes or ads`);
  }
 }finally{await browser.close();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
