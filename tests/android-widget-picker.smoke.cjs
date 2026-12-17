const {chromium}=require(require.resolve('playwright',{paths:[__dirname,...require('node:module').globalPaths]}));
const {createPreview}=require('./helpers/workspace-preview.cjs');
const assert=require('node:assert/strict');
(async()=>{
  const server=createPreview({built:process.argv.includes('--built')});
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  const origin='http://127.0.0.1:'+server.address().port;
  const browser=await chromium.launch({channel:'chrome'});
  try{
    const page=await browser.newPage({viewport:{width:390,height:820},userAgent:'Mozilla/5.0 (Linux; Android 14)',hasTouch:true,serviceWorkers:'block'});
    await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    await page.goto(origin);
    await page.locator('[data-workspace-menu-toggle]').click();
    await page.getByRole('link',{name:'Widgets de Android'}).click();
    const picker=page.locator('[data-account-android-widgets]');
    await picker.waitFor();
    assert.equal(await picker.locator('[data-android-widget-install]').isVisible(),true);
    assert.equal(await picker.locator('[data-account-widget=agenda]').isVisible(),false);
    assert.equal(new URL(await picker.locator('a').getAttribute('href'),origin).hash,'#android-widgets');
    await page.evaluate(()=>{window.pins=[];window.EstudiemosAndroid={postMessage:s=>window.pins.push(JSON.parse(s))};window.EstudiemosAndroidDriveWidget=true;window.dispatchEvent(new Event('estudiemos-android-ready'));});
    for(const type of ['agenda','calendar','streak','pomodoro','workspace'])await picker.locator('[data-account-widget='+type+']').click();
    assert.deepEqual(await page.evaluate(()=>window.pins.filter(x=>x.type==='widget-pin').map(x=>x.widget)),['agenda','calendar','streak','pomodoro','workspace']);
    assert.equal(await picker.locator('[data-android-widget-install]').isVisible(),false);
    assert.equal(await page.locator('[data-android-widgets-open]').count(),1);
    assert.deepEqual(errors,[]);console.log('PASS Android browser, late native bridge and all five widget pin requests');
  }finally{await browser.close();server.closeAllConnections();await new Promise(ok=>server.close(ok));}
})().catch(error=>{console.error(error);process.exitCode=1;});
