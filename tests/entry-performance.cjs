const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');
const origin=process.env.TEST_BASE_URL||'https://estudiemos.ar/';
(async()=>{
  const browser=await chromium.launch({channel:'chrome'}),results=[];
  try{for(let run=0;run<3;run++){
    const context=await browser.newContext({viewport:{width:390,height:844},locale:'es-AR',isMobile:true,hasTouch:true,serviceWorkers:'block'});
    const page=await context.newPage(),cdp=await context.newCDPSession(page);let bytes=0;const requests=[];
    await cdp.send('Network.enable');await cdp.send('Network.setCacheDisabled',{cacheDisabled:true});
    await cdp.send('Network.emulateNetworkConditions',{offline:false,latency:150,downloadThroughput:200000,uploadThroughput:93750});
    await cdp.send('Emulation.setCPUThrottlingRate',{rate:4});
    cdp.on('Network.loadingFinished',event=>bytes+=event.encodedDataLength);
    page.on('request',r=>requests.push(r.url()));
    await page.addInitScript(()=>{
      window.__entryMetrics={lcp:0,blocking:0};
      new PerformanceObserver(list=>{for(const entry of list.getEntries())window.__entryMetrics.lcp=entry.startTime;}).observe({type:'largest-contentful-paint',buffered:true});
      new PerformanceObserver(list=>{for(const entry of list.getEntries())window.__entryMetrics.blocking+=Math.max(0,entry.duration-50);}).observe({type:'longtask',buffered:true});
    });
    const start=Date.now();await page.goto(origin,{waitUntil:'commit'});
    await page.locator('[data-home-empty]').waitFor({state:'visible'});
    await page.waitForFunction(()=>!document.documentElement.dataset.appLaunch);
    const ready=Date.now()-start;await page.waitForLoadState('networkidle');
    const metrics=await page.evaluate(()=>({...window.__entryMetrics,fcp:performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0}));
    results.push({run:run+1,readyMs:ready,...metrics,bytes,requests:requests.length,three:requests.some(url=>/three\.(core|module)/.test(url)),account:requests.some(url=>/scripts\/account\.js|supabase/.test(url))});
    console.log(results.at(-1));await context.close();
  }}finally{await browser.close();}
  const out=path.resolve(__dirname,'../tmp/entry-performance-'+(process.env.TEST_LABEL||'current')+'.json');
  fs.writeFileSync(out,JSON.stringify({origin,conditions:{viewport:'390x844',downloadBytesPerSecond:200000,uploadBytesPerSecond:93750,latencyMs:150,cpu:4,cleanProfile:true,cache:false,serviceWorkers:false},results},null,2));
})().catch(error=>{console.error(error);process.exitCode=1;});
