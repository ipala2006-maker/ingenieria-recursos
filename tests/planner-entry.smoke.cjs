const {chromium}=require('playwright');
const assert=require('node:assert/strict');
const server=require('./helpers/workspace-preview.cjs').createPreview({built:process.argv.includes('--built')});
(async()=>{
  let browser;
  try{
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
    const base='http://127.0.0.1:'+server.address().port;
    browser=await chromium.launch({channel:'chrome'});
    for(const width of [1280,390]){
      const context=await browser.newContext({viewport:{width,height:800},serviceWorkers:'block'});
      await context.route('**/*',route=>new URL(route.request().url()).hostname==='127.0.0.1'?route.continue():route.abort());
      const page=await context.newPage(),errors=[];page.setDefaultTimeout(15000);page.setDefaultNavigationTimeout(45000);page.on('pageerror',error=>errors.push(error.message));
      const welcome=page.locator('[data-home-empty]'),dialog=page.locator('.planner-import');
      await page.goto(base);await welcome.waitFor();
      assert.equal(await page.locator('[data-home-space=inbox]').isVisible(),false);
      await welcome.getByText('Tengo un código').click();await page.locator('[data-class-form=join] input').waitFor();
      assert.equal(await page.locator('[data-class-role-choice]').count(),0);
      await page.locator('[data-class-back]').click();await page.locator('.classroom-example summary').click();await page.getByText(/Un móvil recorre/).waitFor();
      await page.locator('[data-class-create]').first().click();await page.locator('[data-class-role-choice=student]').waitFor();
      const close=page.locator('[data-class-back]');assert.equal(await close.innerText(),'');assert.equal(await close.getAttribute('aria-label'),'Cerrar selección de rol');
      await close.click();await page.locator('.classroom-example').waitFor();await page.keyboard.press('Escape');
      await welcome.getByText('Armá tu horario').click();
      await page.getByRole('button',{name:'Empezar en blanco'}).click();
      await page.locator('[data-planner-add]').click();
      await page.locator('[name=title]').fill('Mecánica · Comisión B');
      await page.locator('[name=place]').fill('Aula 4');
      await page.getByRole('button',{name:'Guardar horario'}).click();
      await page.locator('[data-planner-agenda]').click();await dialog.getByText('Nuevo',{exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>localStorage.getItem('bandeja_horarios')),null);
      await dialog.getByRole('link').click();
      const other={id:'existing',title:'Mi otra clase',days:[2],start:'18:00',end:'19:00',color:'amber',place:''};
      await page.evaluate(item=>localStorage.setItem('bandeja_horarios',JSON.stringify([item])),other);
      await page.locator('[data-planner-agenda]').click();await dialog.getByRole('button',{name:'Confirmar'}).click();
      await page.locator('[data-calendar-reader][open] [data-calendar-day-items]').getByText('Mecánica · Comisión B',{exact:true}).waitFor();
      const read=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('bandeja_horarios')));
      const saved=await read();assert.equal(saved.length,2);assert.deepEqual(saved[0],other);assert.equal(saved[1].place,'Aula 4');assert.ok(saved[1].startDate&&saved[1].endDate);
      await page.waitForFunction(()=>document.querySelector('[data-home-empty]').hidden);
      await page.goto(base+'/planificador');await page.locator('[data-planner-agenda]').click();await dialog.getByText('Ya en tu Agenda',{exact:true}).waitFor();
      await dialog.getByRole('button',{name:'Ver mi Agenda'}).click();assert.deepEqual(await read(),saved);
      // Change the imported class to fortnightly in Agenda before reimporting the weekly draft.
      await page.evaluate(()=>{const rows=JSON.parse(localStorage.getItem('bandeja_horarios'));rows[1].recurrence={unit:'weeks',interval:2};localStorage.setItem('bandeja_horarios',JSON.stringify(rows));});
      await page.goto(base+'/planificador');await page.locator('[data-planner-item]').first().click();await page.locator('[name=title]').fill('Mecánica II');await page.getByRole('button',{name:'Guardar horario'}).click();
      await page.locator('[data-planner-agenda]').click();await dialog.getByText('Se actualizará',{exact:true}).waitFor();
      await dialog.getByRole('button',{name:'Confirmar'}).click();
      const updated=await read();assert.equal(updated.length,2);assert.equal(updated[1].title,'Mecánica II');assert.equal(updated[1].id,saved[1].id);assert.equal(updated[1].recurrence,undefined);
      await page.reload();assert.deepEqual(await read(),updated);
      assert.deepEqual(errors,[]);await context.close();console.log('PASS '+width+'px: first visit, code, example guide, role on create, cancel, import, repeat, update and reload');
    }
  }finally{await browser?.close();server.closeAllConnections();await new Promise(resolve=>server.close(resolve));}
})().catch(error=>{console.error(error);process.exitCode=1;});
