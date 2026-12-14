const {chromium,webkit}=require(require.resolve('playwright',{paths:[__dirname,require('node:path').resolve(__dirname,'../tmp/ui-check'),...require('node:module').globalPaths]}));
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const {PGlite}=require('@electric-sql/pglite');
const root=path.resolve(__dirname,'..'),owner='11111111-1111-4111-8111-111111111111';
const headers=require('../vercel.json').headers.find(rule=>rule.source==='/(.*)').headers;
(async()=>{
  let browser;const db=new PGlite(),pages=[],rows=new Map(),writes=[],reads=[],pageErrors=[];let deliverBroadcasts=true;
  rows.set(owner,{state:{values:{estudiemos_pomodoro_streak:JSON.stringify({days:{},goal:{minutes:25,updatedAt:1}})},changedAt:{}},updated_at:new Date().toISOString()});
  const server=http.createServer((req,res)=>{
    const pathname=new URL(req.url,'http://localhost').pathname;
    const file=path.resolve(root,'.'+decodeURIComponent(pathname==='/'?'/index.html':pathname));
    if(!file.startsWith(root+path.sep))return res.writeHead(403).end();
    try{
      for(const {key,value} of headers)res.setHeader(key,key==='Content-Security-Policy'?value.replace(/;\s*upgrade-insecure-requests/,''):value);
      res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(file)]||'application/octet-stream');
      res.end(fs.readFileSync(file));
    }catch(_){res.writeHead(404).end();}
  });
  try{
    await db.exec("create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key);create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;grant usage on schema auth to authenticated;grant execute on function auth.uid() to authenticated;");
    await db.exec(fs.readFileSync(path.join(root,'supabase/schema.sql'),'utf8'));await db.exec(fs.readFileSync(path.join(root,'supabase/account-sync-delta.sql'),'utf8'));
    await db.query('insert into auth.users values($1),($2)',[owner,'22222222-2222-4222-8222-222222222222']);
    await db.query('insert into user_states(user_id,state,updated_at) values($1,$2,$3)',[owner,rows.get(owner).state,rows.get(owner).updated_at]);
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
    browser=process.env.TEST_WEBKIT==='1'?await webkit.launch():await chromium.launch({channel:'chrome'});
    for(const width of [1440,412]){
      const context=await browser.newContext({viewport:{width,height:1000},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block',userAgent:width<500?'Mozilla/5.0 (iPhone; CPU iPhone OS 17_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.6 Mobile/15E148 Safari/604.1':undefined});
      await context.addInitScript(({owner})=>{
        window.__user={id:owner,email:'fixture@example.test'};
        localStorage.setItem('estudiemos_cloud_user',owner);
        const session=()=>window.__user?{user:window.__user,access_token:'fixture-only',refresh_token:'fixture-only',expires_at:9999999999}:null;
        window.__channels={};
        const client={
          auth:{getSession:async()=>({data:{session:session()}}),onAuthStateChange:cb=>{window.__authChange=cb;return {data:{subscription:{unsubscribe(){}}}};},signOut:async()=>{window.__user=null;window.__authChange('SIGNED_OUT',null);return {};}},
          from:table=>({select(fields){this.fields=fields;return this;},eq(_key,value){this.owner=value;return this;},neq(_key,value){this.revision=value;return this;},maybeSingle:async function(){return {data:await fetch('/__fixture/state?owner='+encodeURIComponent(this.owner)+'&revision='+encodeURIComponent(this.revision||'')+'&fields='+encodeURIComponent(this.fields)).then(r=>r.json()),error:null};},
            upsert:async value=>{await fetch('/__fixture/state',{method:'POST',body:JSON.stringify(value)});return {};}}),
          channel:name=>{const c={on(_type,_filter,cb){window.__channels[name]=cb;return c;},subscribe(callback){setTimeout(()=>callback?.('SUBSCRIBED'),0);return c;},send:async value=>{await fetch('/__fixture/broadcast',{method:'POST',body:JSON.stringify({name,...value})});return 'ok';}};return c;},
          removeChannel:async()=>{},rpc:async(name,args)=>name==='sync_account_state'?fetch('/__fixture/rpc',{method:'POST',body:JSON.stringify({owner:window.__user?.id,args})}).then(r=>r.json()):({data:[],error:null})
        };
        window.supabase={createClient:()=>client};
      },{owner});
      await context.route('**/*',async route=>{
        const req=route.request(),url=new URL(req.url());
        if(url.origin!==base)return route.abort();
        if(url.pathname==='/__fixture/rpc'){
          const {owner:uid,args}=JSON.parse(req.postData());
          const data=await db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[uid]);return(await tx.query('select sync_account_state($1,$2,$3) as data',[args.p_known,args.p_patch,args.p_expected])).rows[0].data;});
          if(args.p_patch&&data.written)writes.push({owner:uid,patch:args.p_patch});
          else reads.push({owner:uid,conditional:Boolean(Object.keys(args.p_known).length>2),full:Boolean(Object.keys(data.state?.values||{}).length||Object.keys(data.state?.lists||{}).length)});
          return route.fulfill({json:{data,error:null}});
        }
        if(url.pathname==='/__fixture/state'){
          if(req.method()==='POST'){const row=JSON.parse(req.postData());rows.set(row.user_id,{state:row.state,updated_at:row.updated_at});writes.push(row);return route.fulfill({json:{}});}
          const uid=url.searchParams.get('owner'),revision=url.searchParams.get('revision'),fields=url.searchParams.get('fields');
          const row=await db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[uid]);return(await tx.query("select jsonb_build_object('state',state,'updated_at',updated_at) as data from user_states where user_id=$1",[uid])).rows[0]?.data||null;});
          const unchanged=row?.updated_at===revision;
          reads.push({owner:url.searchParams.get('owner'),conditional:Boolean(url.searchParams.get('revision')),full:Boolean(row&&!unchanged)});
          return route.fulfill({json:unchanged?null:fields==='updated_at'&&row?{updated_at:row.updated_at}:row||null});
        }
        if(url.pathname==='/__fixture/broadcast'){
          const message=JSON.parse(req.postData());
          await route.fulfill({json:{}});
          if(deliverBroadcasts)for(const p of pages)if(!p.isClosed())await p.evaluate(m=>window.__channels?.[m.name]?.({payload:m.payload}),message).catch(error=>{if(!/context was destroyed|closed/.test(error.message))throw error;});
          return;
        }
        if(url.pathname.startsWith('/api/')){
          if(url.pathname==='/api/account-config'&&!url.search)return route.fulfill({json:{enabled:true,url:'https://fixture.supabase.co',publishableKey:'fixture-public'}});
          return route.fulfill({json:{enabled:false}});
        }
        return route.continue();
      });
      const page=await context.newPage();pages.push(page);page.on('pageerror',e=>{pageErrors.push(e.message);console.error('PAGE',e.message);});
      await page.goto(base);
      await page.waitForFunction(()=>window.EstudiemosStudy&&window.EstudiemosAccount?.isSynchronized());
    }
    const [pc,phone]=pages;
    for(const [i,page] of pages.entries()){
      const more=page.locator('[data-workspace-menu-toggle]');
      if(await more.isVisible())await more.click();
      await page.locator('[data-account-open]').click();
      const account=page.locator('.account-panel');
      await account.getByRole('region',{name:'Cuenta y sincronización'}).waitFor();
      assert.equal(await account.getByRole('region',{name:'Preferencias generales'}).count(),1);
      assert.equal(await account.locator('[data-account-email]').innerText(),'fixture@example.test');
      assert.ok(await account.locator('[data-account-sync]').evaluate(el=>el.classList.contains('account-primary')));
      assert.equal(await account.getByRole('region',{name:'Widgets de escritorio'}).isVisible(),i===0);
      await account.locator('[data-account-sync]').click();
      await account.locator('[data-account-status]').filter({hasText:'Tus dispositivos ya tienen la misma información.'}).waitFor();
      await page.locator('[data-account-usage] summary').click();
      const usage=page.locator('[data-account-usage-values]');assert.match(await usage.textContent(),/Perfil sincronizado.*Recibido hoy/s);
      assert.equal(await usage.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
      assert.equal(await account.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
      fs.mkdirSync(path.join(root,'tmp/sync-efficiency'),{recursive:true});
      await page.locator('.account-panel').screenshot({path:path.join(root,'tmp/sync-efficiency/account-'+(i?'phone':'pc')+'.png')});
      await page.locator('[data-nav-key=home]:visible').click();
      await page.waitForFunction(()=>!document.documentElement.classList.contains('workspace-screen-active'));
    }
    const readCount=reads.length;await Promise.all(pages.map(page=>page.evaluate(()=>EstudiemosAccount.refresh())));
    assert.equal(reads.length,readCount,'Widget refreshes share the account cooldown');
    await pc.evaluate(()=>{EstudiemosStudy.configure('study',27);EstudiemosStudy.configure('break',7);EstudiemosStudy.configure('blocks',5);EstudiemosStudy.toggle();});
    await phone.waitForFunction(()=>EstudiemosStudy.snapshot().running&&EstudiemosStudy.snapshot().config.study===27);
    const endPc=await pc.evaluate(()=>JSON.parse(localStorage.getItem('estudiemos_pomodoro_sync')).endAt);
    assert.equal(await phone.evaluate(()=>JSON.parse(localStorage.getItem('estudiemos_pomodoro_sync')).endAt),endPc);
    assert.ok(Math.abs((await pc.evaluate(()=>EstudiemosStudy.snapshot().remaining))-(await phone.evaluate(()=>EstudiemosStudy.snapshot().remaining)))<=1);
    const writesBefore=writes.length;await phone.waitForTimeout(1200);
    assert.ok(writes.length-writesBefore<4,'No per-second cloud publishing');
    await phone.evaluate(()=>EstudiemosStudy.toggle());
    await pc.waitForFunction(()=>!EstudiemosStudy.snapshot().running);
    await pc.evaluate(()=>EstudiemosStudy.skip());
    await phone.waitForFunction(()=>EstudiemosStudy.snapshot().phase==='break');
    await phone.evaluate(()=>{EstudiemosStudy.seek(180);EstudiemosStudy.toggle();});
    await pc.waitForFunction(()=>EstudiemosStudy.snapshot().running&&EstudiemosStudy.snapshot().phase==='break'&&EstudiemosStudy.snapshot().remaining<=180);
    await pc.evaluate(()=>{EstudiemosStudy.skip();EstudiemosStudy.alarm('volume',0.9);});
    await phone.waitForFunction(()=>EstudiemosStudy.snapshot().phase==='study'&&EstudiemosStudy.snapshot().block===2);
    assert.notEqual(await phone.evaluate(()=>EstudiemosStudy.snapshot().alarmVolume),0.9,'Sound volume stays local');
    await phone.reload();await phone.waitForFunction(()=>EstudiemosAccount?.isSynchronized()&&EstudiemosStudy?.snapshot().running&&EstudiemosStudy.snapshot().block===2);
    await phone.evaluate(()=>EstudiemosStudy.toggle());await pc.waitForFunction(()=>!EstudiemosStudy.snapshot().running);
    deliverBroadcasts=false;
    await pc.evaluate(()=>{EstudiemosStudy.configure('break',11);});
    await pc.waitForFunction(()=>localStorage.getItem('estudiemos_cloud_dirty')==='false');
    await phone.evaluate(()=>EstudiemosAccount.refresh({force:true}));
    await phone.waitForFunction(()=>EstudiemosStudy.snapshot().config.break===11);
    const beforeCheck=reads.filter(item=>item.full).length;
    await phone.evaluate(()=>EstudiemosAccount.refresh({force:true}));
    assert.equal(reads.filter(item=>item.full).length,beforeCheck,'Unchanged checks return no full state');
    deliverBroadcasts=true;
    await phone.evaluate(()=>{
      const writer=localStorage.getItem('estudiemos_pomodoro_device');
      const old=JSON.parse(localStorage.getItem('estudiemos_pomodoro'));
      const endAt=Date.now()-5000;
      Object.assign(old,{running:true,endAt,phase:'study',studyCreditAt:endAt-3540000,pendingStudySeconds:0,pendingStudyDays:{},sharedUpdatedAt:1,sharedWriter:writer,updatedAt:1});
      localStorage.setItem('estudiemos_pomodoro',JSON.stringify(old));
      localStorage.setItem('estudiemos_pomodoro_sync',JSON.stringify({...old,writer,updatedAt:1}));
    });
    await phone.reload();
    await phone.waitForFunction(()=>EstudiemosAccount?.isSynchronized()&&EstudiemosStudy&&!EstudiemosStudy.snapshot().running);
    assert.ok((await phone.evaluate(()=>EstudiemosStudy.snapshot().todayMinutes))<1,'Stale expired cache cannot mint an hour before account hydration');
    await pc.evaluate(()=>EstudiemosStudy.toggle());await phone.waitForFunction(()=>EstudiemosStudy.snapshot().running);
    await pc.evaluate(()=>{window.__user={id:'22222222-2222-4222-8222-222222222222',email:'other@example.test'};window.__authChange('SIGNED_IN',{user:window.__user,access_token:'fixture-only'});});
    await pc.waitForFunction(()=>EstudiemosAccount?.isSynchronized()&&EstudiemosAccount.getUser().id.startsWith('2222'));
    assert.equal(await pc.evaluate(()=>EstudiemosStudy.snapshot().running),false,'Switching accounts clears private timer');
    assert.equal(await phone.evaluate(()=>EstudiemosStudy.snapshot().running),true,'Another account cannot pause the original user');
    await phone.evaluate(()=>EstudiemosAccount.getClient().auth.signOut());
    await phone.waitForFunction(()=>!EstudiemosAccount.getUser());
    assert.equal(await phone.evaluate(()=>EstudiemosStudy.snapshot().running),false,'Signout stops the private timer');
    assert.deepEqual(pageErrors,[]);
    console.log('PASS two isolated devices: fast start/pause/seek/skip, shared deadline, no tick publishing, conditional reads, widget coalescing, missed broadcast recovery, usage UI, local sound, reload and account isolation');
  }finally{await browser?.close();if(server.listening)await new Promise(resolve=>server.close(resolve));await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
