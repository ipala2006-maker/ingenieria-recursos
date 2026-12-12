const {chromium,webkit}=require('../tmp/ui-check/node_modules/playwright');
const {PGlite}=require('@electric-sql/pglite'),{createRequire}=require('node:module');
const http=require('node:http'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),out=path.join(root,'tmp/classrooms');
const assets=process.argv.includes('--built')?path.join(root,'dist-cloudflare'):root;
const teacher='00000000-0000-4000-8000-000000000001',student='00000000-0000-4000-8000-000000000002',moderator='00000000-0000-4000-8000-000000000003';
const headers=require('../vercel.json').headers.find(rule=>rule.source==='/(.*)').headers;
const links=require('../shared/course-app-links'),official=links.publicOrigin();
const workerOrigin='https://estudiemos.estudiemos-services.workers.dev';
(async()=>{
  let browser,server,lastPage,directReads=0,legacyReads=0;const db=new PGlite();
  try{
    fs.mkdirSync(out,{recursive:true});
    await db.exec('create role anon;create role authenticated;create role service_role;create schema auth;create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);create table friend_profiles(user_id uuid primary key,username text);');
    for(const [id,name]of[[teacher,'Teacher'],[student,'Student'],[moderator,'StudyMate42']]){await db.query('insert into auth.users values($1,$2,now())',[id,name+'@example.test']);await db.query('insert into friend_profiles values($1,$2)',[id,name]);}
    await db.exec("create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;");
    await db.exec(fs.readFileSync(path.join(root,'supabase/classrooms.sql'),'utf8'));
    await db.exec(fs.readFileSync(path.join(root,'supabase/classroom-invitations.sql'),'utf8'));
    const file=path.join(root,'api/_lib/classrooms.js'),localRequire=createRequire(file),sandbox={module:{exports:{}},require(name){
      if(name==='./supabase-admin')return {authenticateBearer:async auth=>[teacher,student,moderator].includes(auth?.replace('Bearer ',''))?{id:auth.replace('Bearer ','')}:null,adminRequest:async(url,options={})=>{if(!url.startsWith('/rest/v1/rpc/'))throw new Error('Direct table requests are not permitted');const v=JSON.parse(options.body);return db.transaction(async tx=>{await tx.exec('set local role service_role');const query=url.endsWith('/classroom_invitation')?['select classroom_invitation($1) as data',[v.p_code]]:url.endsWith('/classroom_delete')?['select classroom_delete($1,$2) as data',[v.p_user,v.p_id]]:['select classroom_action($1,$2,$3) as data',[v.p_user,v.p_action,v.p_data]];return(await tx.query(...query)).rows[0].data;});}};
      if(name==='./request-security')return {...localRequire(name),enforceRateLimit:async()=>true};return localRequire(name);
    }};vm.runInNewContext(fs.readFileSync(file,'utf8'),sandbox);
    const inviteFile=path.join(root,'api/_lib/course-invitation.js'),inviteRequire=createRequire(inviteFile),inviteSandbox={module:{exports:{}},__dirname:path.dirname(inviteFile),process:{env:{PUBLIC_APP_ORIGIN:official}},require(name){
      if(name==='./request-security')return {enforceRateLimit:async()=>true};
      if(name==='./course-preview')return code=>inviteRequire(name)(code,sandbox.require('./supabase-admin').adminRequest);
      return inviteRequire(name);
    }};vm.runInNewContext(fs.readFileSync(inviteFile,'utf8'),inviteSandbox);
    server=http.createServer(async(req,res)=>{
      const url=new URL(req.url,'http://localhost');
      if(['/rest/v1/rpc/classroom_read','/rest/v1/rpc/classroom_set_calendar_visibility'].includes(url.pathname)){
        const user=req.headers.authorization?.replace('Bearer ','');if(![teacher,student,moderator].includes(user))return res.writeHead(401).end();
        let raw='';for await(const chunk of req)raw+=chunk;const args=JSON.parse(raw);
        const setting=url.pathname.endsWith('/classroom_set_calendar_visibility');
        if(!setting)directReads++;
        const query=setting?['select classroom_set_calendar_visibility($1,$2) data',[args.p_class,args.p_visible]]:['select classroom_read($1,$2) data',[args.p_action,args.p_data]];
        try{const value=await db.transaction(async tx=>{await tx.exec('set local role authenticated');await tx.query("select set_config('request.jwt.claim.sub',$1,true)",[user]);return(await tx.query(...query)).rows[0].data;});res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({data:value,error:null}));}catch(error){res.setHeader('Content-Type','application/json');return res.end(JSON.stringify({data:null,error:{code:'P0001',message:error.message}}));}
      }
      const friendly=/^\/materia\/([A-HJ-NP-Z2-9]{10})$/.exec(url.pathname);
      if(friendly){for(const{key,value}of headers)res.setHeader(key,key==='Content-Security-Policy'?value.replace(/;\s*upgrade-insecure-requests/,''):value);const setHeader=res.setHeader.bind(res);res.setHeader=(name,value)=>setHeader(name,name==='Content-Security-Policy'?value.replace(/;\s*upgrade-insecure-requests/,''):value);req.query={...Object.fromEntries(url.searchParams),courseInvitation:friendly[1]};res.status=code=>{res.statusCode=code;return res;};res.json=value=>res.end(JSON.stringify(value));res.send=value=>res.end(value);return inviteSandbox.module.exports(req,res);}
      if(url.pathname==='/api/account-config'&&url.searchParams.get('classes')==='1'){
        if(req.method==='GET'&&!url.searchParams.has('invite'))legacyReads++;
        let raw='';for await(const chunk of req)raw+=chunk;req.query=Object.fromEntries(url.searchParams);try{req.body=raw?JSON.parse(raw):{};}catch(_){return res.writeHead(400).end();}
        res.status=code=>{res.statusCode=code;return res;};res.json=value=>{res.setHeader('Content-Type','application/json');res.end(JSON.stringify(value));};return sandbox.module.exports(req,res);
      }
      if(url.pathname.startsWith('/api/'))return res.writeHead(200,{'Content-Type':'application/json'}).end('{"enabled":false}');
      const target=path.resolve(assets,'.'+decodeURIComponent(url.pathname==='/'?'/index.html':url.pathname));if(!target.startsWith(assets+path.sep))return res.writeHead(403).end();
      try{for(const{key,value}of headers)res.setHeader(key,key==='Content-Security-Policy'?value.replace(/;\s*upgrade-insecure-requests/,''):value);res.setHeader('Content-Type',({'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.woff2':'font/woff2'})[path.extname(target)]||'application/octet-stream');res.end(fs.readFileSync(target));}catch(_){res.writeHead(404).end();}
    });
    await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));const base='http://127.0.0.1:'+server.address().port;
    browser=process.env.TEST_WEBKIT==='1'?await webkit.launch():await chromium.launch({channel:'chrome'});
    async function context(user,width,role='student',driveFixture=false,actualAccount=false,launchPlatform=''){
      const userAgent=launchPlatform.includes('ios')?'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X) AppleWebKit/605.1.15 Version/26.0 Mobile/15E148 Safari/604.1':launchPlatform==='ipad'?'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15) AppleWebKit/605.1.15 Version/26.0 Safari/605.1.15':launchPlatform.includes('android')?'Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Chrome/140.0.0.0 Mobile Safari/537.36':launchPlatform.startsWith('windows')?'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/140.0.0.0 Safari/537.36';
      const ctx=await browser.newContext({viewport:{width,height:900},isMobile:width<500,hasTouch:width<500,serviceWorkers:'block',userAgent});
      const driveItems=new Map(),driveCalls=[];let driveId=0,pendingUpload;
      const driveRoot={id:'course-root',name:'Estudiemos',mimeType:'application/vnd.google-apps.folder'};ctx.courseDriveCalls=driveCalls;
      await ctx.addInitScript(({user,role,actualAccount,launchPlatform,student})=>{
        const effectiveUser=localStorage.getItem('class_test_user')??user;
        localStorage.setItem('estudiemos_onboarding_v1',JSON.stringify({status:'completed'}));
        localStorage.setItem('estudiemos_home_layout','{}');
        if(effectiveUser)localStorage.setItem('estudiemos_pomodoro_streak',JSON.stringify({days:{},goal:{minutes:25,updatedAt:1}}));
        if(role){localStorage.setItem('estudiemos_course_role:'+(effectiveUser||'guest'),role);if(effectiveUser)localStorage.setItem('estudiemos_course_role:owner',effectiveUser);}
        window.__classUser=effectiveUser;
        if(launchPlatform==='inapp-android')window.EstudiemosAndroid={postMessage(){}};
        if(launchPlatform==='inapp-ios')Object.defineProperty(navigator,'standalone',{value:true});
        if(launchPlatform==='ipad'){Object.defineProperty(navigator,'platform',{value:'MacIntel'});Object.defineProperty(navigator,'maxTouchPoints',{value:5});}
        if(launchPlatform==='windows-installed')localStorage.setItem('estudiemos_windows_app_links','true');
        window.__externalLinks=[];document.addEventListener('click',event=>{const link=event.target.closest('a[href^="intent:"],a[href^="estudiemos-app:"]');if(link){window.__externalLinks.push({href:link.href,active:navigator.userActivation.isActive});event.preventDefault();}});
        window.addEventListener('estudiemos:account-change',event=>{
          if(event.detail?.user)window.__classUser=event.detail.user.id;
          localStorage.setItem('class_test_user',window.__classUser||'');
        });
        if(actualAccount){
          const fixtureSession={user:{id:student,email:'student@example.test'},access_token:student};
          const accountState={select(){return this;},eq(){return this;},maybeSingle:async()=>({data:{state:{},updated_at:'2026-01-01T00:00:00Z'}})};
          window.supabase={createClient:()=>({
            auth:{
              getSession:async()=>{
                if(new URLSearchParams(location.hash.slice(1)).get('access_token')==='fixture-email-confirmed'){
                  localStorage.setItem('class_test_user',student);history.replaceState(history.state,'',location.pathname+location.search);
                }
                return {data:{session:localStorage.getItem('class_test_user')===student?fixtureSession:null}};
              },onAuthStateChange:()=>{},
              signInWithOtp:async values=>{window.__courseEmail=values;return {data:{session:null},error:null};},
              signUp:async values=>{window.__signup=values;return {data:{session:null},error:null};},
              signInWithPassword:async({password})=>{
                if(password!=='FixtureOnlyPass123!')return {error:{code:'invalid_credentials'}};
                localStorage.setItem('class_test_user',student);
                return {data:{session:fixtureSession},error:null};
              }
            },
            channel:()=>({on(){return this;},subscribe(){return this;}}),
            removeChannel:async()=>{},
            from:()=>accountState,
            rpc:async(name,args)=>name.startsWith('classroom_')?(await fetch('/rest/v1/rpc/'+name,{method:'POST',headers:{Authorization:'Bearer '+student},body:JSON.stringify(args)})).json():{error:{code:'PGRST202'}}
          })};
        }
      },{user,role,actualAccount,launchPlatform,student});
      await ctx.route('**/*',async route=>{
        const url=new URL(route.request().url()),request=route.request(),method=request.method();
        if(driveFixture&&url.origin==='https://www.googleapis.com'){
          driveCalls.push({path:url.pathname,method,body:method==='PUT'?'PDF bytes':request.postData()});
          const send=data=>route.fulfill({json:data});
          if(url.pathname==='/drive/v3/about')return send({user:{emailAddress:(user===teacher?'Teacher':user===student?'Student':'StudyMate42')+'@example.test'},storageQuota:{limit:'15000000000',usage:'1000'}});
          if(url.pathname==='/drive/v3/files'&&method==='GET')return send({files:(url.searchParams.get('q')||'').includes('estudiemosRoot')?[driveRoot]:[...driveItems.values()].filter(item=>item.mimeType===driveRoot.mimeType)});
          if(url.pathname==='/drive/v3/files'&&method==='POST'){const item={id:'folder-'+(++driveId),...request.postDataJSON()};driveItems.set(item.id,item);return send(item);}
          if(url.pathname==='/upload/drive/v3/files'&&method==='POST'){pendingUpload=request.postDataJSON();return route.fulfill({status:200,headers:{Location:'https://www.googleapis.com/upload/drive/v3/files?upload_id=fixture','Access-Control-Expose-Headers':'Location'},body:''});}
          if(url.pathname==='/upload/drive/v3/files'&&method==='PUT'){const item={id:'pdf-'+(++driveId),mimeType:'application/pdf',...pendingUpload};driveItems.set(item.id,item);return send(item);}
          if(url.pathname==='/drive/v3/files/FILE_123'&&method==='GET')return ctx.denyCourseSource?route.fulfill({status:403,json:{error:{}}}):send({id:'FILE_123',mimeType:'application/pdf',capabilities:{canCopy:true}});
          if(url.pathname==='/drive/v3/files/FILE_123/copy'&&method==='POST'){const item={id:'copy-'+(++driveId),mimeType:'application/pdf',...request.postDataJSON()};driveItems.set(item.id,item);return send(item);}
          const fileId=url.pathname.split('/')[4],item=driveItems.get(fileId);
          if(url.pathname.endsWith('/permissions')&&method==='POST')return send({id:'permission-fixture'});
          if(item){if(method==='PATCH')Object.assign(item,request.postDataJSON());return send(item);}
          return route.fulfill({status:404,json:{error:{message:'Fixture file missing'}}});
        }
        if(![base,official,workerOrigin].includes(url.origin))return route.abort();
        if(ctx.pausedCoursePreview&&url.pathname==='/api/account-config'&&url.searchParams.has('invite')){
          const pause=ctx.pausedCoursePreview;
          await new Promise(resolve=>{pause.release=resolve;});
        }
        if(ctx.pausedCoursePreview&&url.pathname.startsWith('/materia/')){
          const response=await route.fetch({url:base+url.pathname+url.search,maxRedirects:0,headers:{...request.headers(),origin:base}});
          const body=(await response.text()).replace('data-course-preview=','data-unused-course-preview=');
          return route.fulfill({response,body});
        }
        if(ctx.pausedCourseRead&&url.pathname==='/rest/v1/rpc/classroom_read'&&request.postDataJSON()?.p_action===ctx.pausedCourseRead.operation){
          const pause=ctx.pausedCourseRead;
          await new Promise(resolve=>{pause.release=resolve;});
        }
        if(url.searchParams.get('classes')==='1'&&method==='POST'&&ctx.failNextCourseWrite){
          ctx.failNextCourseWrite=false;
          return route.abort('internetdisconnected');
        }
        if(url.searchParams.get('drive')==='status')return route.fulfill({json:{connected:driveFixture}});
        if(url.searchParams.get('drive')==='token')return route.fulfill({json:{accessToken:'fixture-only',expiresAt:Date.now()+3600000}});
        if(actualAccount&&url.pathname==='/api/account-config'&&!url.search)return route.fulfill({json:{enabled:true,url:'https://fixture.supabase.co',publishableKey:'test-only',captchaSiteKey:'',publicAppOrigin:official}});
        if(url.pathname==='/scripts/account.js'&&!actualAccount)return route.fulfill({contentType:'text/javascript',body:`window.EstudiemosAccount={getUser:()=>window.__classUser?{id:window.__classUser}:null,getSession:()=>window.__classUser?{access_token:window.__classUser}:null,whenReady:()=>Promise.resolve({session:window.__classUser?{access_token:window.__classUser}:null}),isSynchronized:()=>true,getPublicAppOrigin:()=>${JSON.stringify(official)},getClient:()=>({rpc:async(name,args)=>(await fetch('/rest/v1/rpc/'+name,{method:'POST',headers:{Authorization:'Bearer '+window.__classUser},body:JSON.stringify(args)})).json()}),open:()=>{window.__loginOpened=true},refresh:async()=>{}};window.dispatchEvent(new CustomEvent('estudiemos:account-ready'));`});
        if(url.origin!==base){
          try{
            const response=await route.fetch({url:base+url.pathname+url.search,maxRedirects:0,headers:{...request.headers(),origin:base}});
            await route.fulfill({response});
          }catch(error){
            // A fast navigation can cancel a proxied asset while the context is closing.
            if(!/Fetch response has been disposed|Target page, context or browser has been closed/.test(error.message))throw error;
          }
          return;
        }
        return route.continue();
      });return ctx;
    }
    const tc=await context(teacher,1440,'teacher'),sc=await context(student,390,'student',true),tp=await tc.newPage(),sp=await sc.newPage(),errors=[];lastPage=tp;
    for(const page of[tp,sp])page.on('pageerror',error=>{errors.push(error.message);console.error(error.message);});
    await tp.goto(base+'/materias.html');const td=tp.locator('.classroom-dialog');await td.waitFor({state:'visible'});await tp.locator('[data-class-create]').first().click();
    const form=tp.locator('[data-class-form=create]');await form.locator('[name=title]').fill('Física · 1.º año');await form.locator('[name=teacherName]').fill('Prof. Ana');await form.locator('summary').click();await form.locator('[name=institution]').fill('Universidad piloto');await form.locator('[type=submit]').click();
    await tp.locator('[data-class-code]').waitFor();await tp.waitForFunction(()=>document.querySelector('.classroom-dialog').getAttribute('aria-busy')==='false');
    const state=await tp.evaluate(()=>EstudiemosClasses.snapshot()),code=state.classes[0].code,id=state.classes[0].id;assert.match(code,/^[A-HJ-NP-Z2-9]{10}$/);
    await tp.locator('[data-class-event]').click();const ef=tp.locator('[data-class-form=event_save]'),today=new Date().toISOString().slice(0,10);
    await ef.evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{}))));await tp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-date-editor.png`)});
    await ef.locator('[name=title]').fill('Parcial de física');await ef.locator('[name=date]').fill(today);await ef.locator('[name=start]').fill('10:00');await ef.locator('[name=end]').fill('12:00');await ef.locator('[name=type]').selectOption('Examen');await ef.locator('[type=submit]').click();await tp.locator('.classroom-row strong').filter({hasText:'Parcial de física'}).waitFor();
    await tp.locator('[data-class-tab=materials]').click();await tp.locator('[data-class-material]').click();const mf=tp.locator('[data-class-form=material_save]');await mf.locator('[name=title]').fill('Guía de ejercicios');await mf.locator('[name=url]').fill('https://drive.google.com/file/d/FILE_123/view');await mf.locator('[type=submit]').click();await tp.locator('.classroom-material-link').waitFor();
    await tp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-teacher-materials.png`)});
    lastPage=sp;await sp.goto(base+'/#materia='+code);const sd=sp.locator('.classroom-dialog');await sd.waitFor({state:'visible'});await sp.locator('.classroom-course-head h3').waitFor();await sp.locator('.classroom-row strong').filter({hasText:'Parcial de física'}).waitFor();
    assert.equal(await sp.locator('[data-class-code]').innerText(),code.slice(0,5)+'-'+code.slice(5));assert.equal(await sp.locator('[data-class-event]').count(),0);
    assert.equal(await sp.locator('[data-class-tab=members]').innerText(),'Equipo');
    await sp.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__classCopied=value;}}}));
    await sp.locator('[data-class-copy-link]').click();await sp.waitForFunction(()=>window.__classCopied);
    assert.equal(await sp.evaluate(()=>window.__classCopied),official+'/materia/'+code);
    assert.equal(await sp.locator('[data-class-link]').count(),0,'Quick copy keeps the current tab open');
    assert.ok(await sp.locator('[data-class-share]').isEnabled(),'students can share without editing permissions');
    await sp.locator('[data-class-share]').click();
    assert.equal(await sp.locator('[data-class-link]').inputValue(),official+'/materia/'+code);
    assert.ok(!(await sp.locator('[data-class-link]').inputValue()).includes('null'));
    await sp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-student-share.png`)});
    await sp.locator('[data-class-back]').click();
    assert.equal(await sp.evaluate(()=>JSON.parse(localStorage.getItem('bandeja_agenda')||'[]').some(item=>item.title==='Parcial de física')),false,'Class dates never become editable personal copies');
    const visibility=sp.getByRole('switch',{name:/Mostrar en mi calendario/});
    assert.ok(await visibility.isChecked(),'Members see course dates by default');
    const onColor=await visibility.evaluate(el=>getComputedStyle(el).backgroundColor);
    await visibility.uncheck();
    await sp.waitForFunction(on=>{const el=document.querySelector('[data-class-calendar-visible]');return !el.checked&&getComputedStyle(el).backgroundColor!==on;},onColor);
    await sp.locator('[data-class-calendar]').waitFor({state:'hidden'});
    assert.equal(await sp.locator('.classroom-row strong').filter({hasText:'Parcial de física'}).count(),1,'The course keeps displaying its own dates');
    await sp.locator('[data-class-close]').click();
    await sp.evaluate(date=>dispatchEvent(new CustomEvent('estudiemos:class-calendar',{detail:{date}})),today);
    await sp.locator('[data-calendar-reader]').waitFor({state:'visible'});
    assert.equal(await sp.locator('[data-calendar-reader] [data-calendar-class]').count(),0,'Hidden courses do not appear in the personal calendar');
    const secondDevice=await context(student,1024),secondPage=await secondDevice.newPage();
    await secondPage.goto(base+'/?clase='+id);
    const secondToggle=secondPage.getByRole('switch',{name:/Mostrar en mi calendario/});
    await secondToggle.waitFor();
    assert.equal(await secondToggle.isChecked(),false,'A fresh device gets the saved choice with no shared browser storage');
    assert.equal(await secondPage.evaluate(date=>EstudiemosClasses.events(date).length,today),0);
    await sp.goto(base+'/?clase='+id);
    await visibility.waitFor();assert.equal(await visibility.isChecked(),false,'The preference survives reopening the app');
    await visibility.check();await sp.locator('[data-class-calendar]').waitFor({state:'visible'});
    await secondPage.locator('[data-class-refresh]').click();
    await secondPage.waitForFunction(()=>document.querySelector('[data-class-calendar-visible]')?.checked);
    assert.ok(await secondPage.evaluate(date=>EstudiemosClasses.events(date).length>0,today),'Re-enabling is reflected on the second device');
    await secondDevice.close();
    await sp.waitForFunction(on=>{const el=document.querySelector('[data-class-calendar-visible]');return getComputedStyle(el).backgroundColor===on&&getComputedStyle(el,'::after').transform==='matrix(1, 0, 0, 1, 16, 0)';},onColor);
    await sp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-student-dates.png`)});
    for(const page of[tp,sp])assert.equal(await page.locator('.classroom-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'No dialog overflow');
    await sp.locator('[data-class-calendar]').click();await sp.locator('[data-calendar-reader]').waitFor({state:'visible'});const calendar=sp.locator('[data-calendar-reader]');await calendar.locator('[data-calendar-class]').waitFor();assert.equal(await calendar.locator('[data-calendar-edit-entry]').count(),0);assert.equal(await calendar.locator('[data-calendar-day-items]').innerText().then(text=>text.includes('Parcial de física')),true);
    await sp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-student-calendar.png`)});
    await calendar.locator('[data-calendar-class]').click();await sd.waitFor({state:'visible'});await sp.locator('[data-class-tab=materials]').click();await sp.locator('.classroom-material-link').waitFor();assert.equal(await sp.locator('.classroom-material-link').getAttribute('href'),'https://drive.google.com/file/d/FILE_123/view');
    await sp.locator('[data-class-tab=members]').click();
    assert.equal(await sp.locator('.classroom-team .classroom-contact').innerText(),'Teacher@example.test');
    assert.doesNotMatch(await sp.locator('.classroom-team').innerText(),/Student@example/);
    assert.equal(await sp.locator('[data-class-remove-member]').count(),0);
    await sp.locator('[data-class-tab=materials]').click();
    const courseRevision=await sp.evaluate(()=>EstudiemosClasses.snapshot().revision),saveForm=sp.locator('[data-class-form=drive_save]');
    for(const mode of ['copy','shortcut']){
      await sp.locator('[data-class-save-drive]').first().click();await sp.waitForFunction(()=>document.querySelector('[data-class-form=drive_save]')?.dataset.destinations==='ready');
      assert.match(await saveForm.locator('[data-class-drive-destination]').innerText(),/Student@example\.test/);
      await saveForm.locator('[name=saveMode][value='+mode+']').check();
      await saveForm.locator('[name=driveFolder]').selectOption('course-root');
      await sp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-student-save-${mode}-390.png`)});
      assert.equal(await saveForm.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'Save panel fits the viewport');
      await saveForm.locator('[data-class-save-submit]').click();await saveForm.getByRole('link',{name:'Abrir en mi Drive'}).waitFor();
      assert.equal(await sp.evaluate(()=>EstudiemosClasses.snapshot().revision),courseRevision,'Saving to personal Drive does not modify shared course content');
      await sp.locator('[data-class-back]').click();
    }
    const personalWrites=sc.courseDriveCalls.filter(call=>call.method==='POST'&&(call.path.endsWith('/copy')||JSON.parse(call.body||'{}').mimeType==='application/vnd.google-apps.shortcut'));
    assert.equal(personalWrites.length,2);assert.ok(personalWrites.every(call=>JSON.parse(call.body).appProperties.estudiemosOwner===student));
    assert.equal(sc.courseDriveCalls.filter(call=>/upload|permissions/.test(call.path)).length,0,'Saving never sends bytes or changes the source permissions');
    sc.denyCourseSource=true;await sp.locator('[data-class-save-drive]').first().click();await sp.waitForFunction(()=>document.querySelector('[data-class-form=drive_save]')?.dataset.destinations==='ready');
    await saveForm.locator('[data-class-save-submit]').click();await sp.locator('.classroom-status.is-error').waitFor();assert.equal(await saveForm.locator('.classroom-drive-help').getAttribute('open')!==null,true);assert.equal(await saveForm.getByRole('link',{name:'Abrir en mi Drive'}).count(),0);
    await sp.locator('[data-class-back]').click();sc.denyCourseSource=false;
    lastPage=tp;await tp.locator('[data-class-tab=events]').click();await tp.locator('[data-class-event]').filter({hasText:'Editar'}).click();
    const eventDraft=tp.locator('[data-class-form=event_save]');
    await eventDraft.locator('[name=title]').fill('Parcial actualizado');
    tc.failNextCourseWrite=true;
    await eventDraft.locator('[type=submit]').click();
    await tp.locator('.classroom-status.is-error').filter({hasText:'No pudimos confirmar el cambio'}).waitFor();
    assert.equal(await eventDraft.locator('[name=title]').inputValue(),'Parcial actualizado','A network failure leaves the course draft intact');
    await eventDraft.locator('[type=submit]').click();
    await tp.locator('.classroom-row strong').filter({hasText:'Parcial actualizado'}).waitFor();
    lastPage=sp;await sp.locator('[data-class-tab=events]').click();await sp.locator('[data-class-refresh]').click();await sp.locator('.classroom-row strong').filter({hasText:'Parcial actualizado'}).waitFor();
    const dc=await context(teacher,1440,'teacher',true),dp=await dc.newPage();lastPage=dp;dp.on('pageerror',error=>errors.push(error.message));
    await dp.goto(base);await dp.waitForURL('**/materias.html');await dp.locator('[data-class-select="'+id+'"]').click();await dp.locator('.classroom-course-head h3').waitFor();
    await dp.locator('[data-class-event]').filter({hasText:'Editar'}).click();const stale=dp.locator('[data-class-form=event_save]');await stale.locator('[name=title]').fill('Borrador conservado');
    await tp.locator('[data-class-event]').filter({hasText:'Editar'}).click();await tp.locator('[data-class-form=event_save] [type=submit]').click();await tp.locator('.classroom-row strong').filter({hasText:'Parcial actualizado'}).waitFor();
    await stale.locator('[type=submit]').click();await dp.locator('[data-class-conflict-reload]').waitFor();assert.equal(await stale.locator('[name=title]').inputValue(),'Borrador conservado');await dp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-conflict-draft.png`)});
    await dp.locator('[data-class-conflict-reload]').click();await dp.locator('.classroom-confirm button').filter({hasText:'Confirmar'}).click();await dp.locator('.classroom-code-line').waitFor();
    assert.equal(await dp.locator('.classroom-tabs button').count(),3);assert.equal(await dp.locator('[data-dashboard-widget], [data-study-goal-dialog], [data-pomodoro]').count(),0);
    assert.equal(await dp.locator('dialog.classroom-dialog').count(),0,'Teacher account controls must not be blocked by a native modal');
    await dp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-dedicated-teacher.png`)});
    await dp.locator('[data-class-share]').click();const link=await dp.locator('[data-class-link]').inputValue();assert.match(link,/\/materia\//);assert.equal(require('../shared/classrooms').invitation(link,base),code);await dp.locator('[data-class-back]').click();
    await dp.locator('[data-class-tab=materials]').click();
    await dp.locator('[data-class-material]').first().click();const uploadForm=dp.locator('[data-class-form=material_save]');
    await uploadForm.locator('.classroom-upload summary').click();assert.equal(await uploadForm.locator('[name=shareByLink]').isChecked(),false);await uploadForm.locator('[name=pdf]').setInputFiles({name:'Guia privada.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nfixture course material')});await uploadForm.locator('[type=submit]').click();await dp.locator('.classroom-material-link').filter({hasText:'Guia privada'}).waitFor();assert.equal(dc.courseDriveCalls.filter(call=>call.path.endsWith('/permissions')).length,0);
    await dp.locator('[data-class-material]').first().click();await uploadForm.locator('.classroom-upload summary').click();await dp.waitForFunction(()=>document.querySelector('[name=driveFolder]')?.options.length>1);const selectedFolder=await uploadForm.locator('[name=driveFolder] option').nth(1).getAttribute('value');await uploadForm.locator('[name=driveFolder]').selectOption(selectedFolder);await uploadForm.locator('[name=pdf]').setInputFiles({name:'Guia compartida.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4\nfixture shared material')});await uploadForm.locator('[name=shareByLink]').check();await uploadForm.locator('[type=submit]').click();await dp.locator('.classroom-confirm').waitFor();assert.equal(dc.courseDriveCalls.filter(call=>call.path.endsWith('/permissions')).length,0,'Checkbox is not sufficient without the per-file confirmation');await dp.locator('.classroom-confirm button').filter({hasText:'Cancelar'}).click();await dp.waitForFunction(()=>document.querySelector('.classroom-dialog').getAttribute('aria-busy')==='false');assert.equal(dc.courseDriveCalls.filter(call=>call.path.endsWith('/permissions')).length,0);
    await uploadForm.locator('[type=submit]').click();await dp.locator('.classroom-confirm button').filter({hasText:'Confirmar'}).click();await dp.locator('.classroom-material-link').filter({hasText:'Guia compartida'}).waitFor();assert.equal(dc.courseDriveCalls.filter(call=>call.path.endsWith('/permissions')).length,1);assert.deepEqual(JSON.parse(dc.courseDriveCalls.find(call=>call.path.endsWith('/permissions')).body),{type:'anyone',role:'reader',allowFileDiscovery:false});
    await dp.setViewportSize({width:390,height:844});await dp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-dedicated-mobile.png`)});assert.equal(await dp.locator('.classroom-dialog').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await dp.evaluate(()=>window.EstudiemosTheme.set('light'));await dp.waitForFunction(()=>getComputedStyle(document.querySelector('.classroom-dialog')).backgroundColor==='rgb(255, 255, 255)');await dp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-teacher-light.png`)});
    async function captureEditor(name){
      await dp.locator('.classroom-main').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{}))));
      assert.deepEqual(await dp.locator('.classroom-main').evaluate(el=>{const b=el.getBoundingClientRect();return [...el.querySelectorAll('button,input,select,textarea')].filter(node=>node.getClientRects().length).filter(node=>{const r=node.getBoundingClientRect();return r.left<b.left-1||r.right>b.right+1;}).map(node=>node.getAttribute('name')||node.textContent);}),[],name+' controls stay inside the editor');
      await dp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-${name}-${dp.viewportSize().width}.png`)});
    }
    for(const width of[390,320]){
      await dp.setViewportSize({width,height:844});
      await dp.locator('[data-class-tab=events]').click();await captureEditor('course-overview');
      await dp.locator('[data-class-event]').first().click();await dp.locator('[name=repeat]').selectOption('weekly');await captureEditor('weekly-date');await dp.locator('[data-class-back]').click();
      await dp.locator('[data-class-tab=materials]').click();
      await dp.locator('[data-class-material]').first().click();await captureEditor('material-link');await dp.locator('.classroom-upload summary').click();await captureEditor('material-pdf');await dp.locator('[data-class-back]').click();
      await dp.locator('[data-class-share]').click();await captureEditor('share');await dp.locator('[data-class-back]').click();
      await dp.locator('[data-class-settings]').click();await captureEditor('settings-general');await dp.locator('[data-class-settings-tab=manage]').click();await captureEditor('settings-manage');await dp.locator('[data-class-back]').click();await dp.locator('[data-class-tab=members]').click();await captureEditor('participants');
    }
    const rc=await context(student,390,''),rp=await rc.newPage();lastPage=rp;await rp.goto(base+'/?materias=1');await rp.locator('[data-class-create]').first().click();await rp.locator('[data-class-role-choice=student]').waitFor();await rp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-role-choice.png`)});await rp.locator('[data-class-role-choice=student]').click();assert.equal(new URL(rp.url()).pathname,'/');const own=rp.locator('[data-class-form=create]');await own.locator('[name=title]').fill('Comisión entre compañeros');await own.locator('[name=teacherName]').fill('Estudiante coordinador');await own.locator('[type=submit]').click();await rp.locator('.classroom-code-line').waitFor();
    const shared=await rp.evaluate(()=>EstudiemosClasses.snapshot().classes.find(item=>item.title==='Comisión entre compañeros'));assert.equal(shared.role,'collaborator');
    const mc=await context(moderator,390),mp=await mc.newPage();lastPage=mp;mp.on('pageerror',error=>errors.push(error.message));await mp.goto(base+'/#materia='+shared.code);await mp.locator('.classroom-course-head h3').waitFor();assert.equal(await mp.locator('[data-class-event]').count(),0);
    lastPage=rp;await rp.locator('[data-class-refresh]').click();await rp.locator('[data-class-settings]').click();
    const courseForm=rp.locator('[data-class-form=update]');await courseForm.locator('[name=title]').fill('Borrador sin guardar');await rp.locator('[data-class-settings-tab=general]').focus();await rp.keyboard.press('ArrowRight');await rp.locator('.classroom-management').waitFor();await rp.keyboard.press('Home');assert.equal(await courseForm.locator('[name=title]').inputValue(),'Borrador sin guardar','Settings tabs preserve unsaved general fields without changing the course');await rp.locator('[data-class-back]').click();await rp.locator('[data-class-tab=members]').click();await rp.locator('[data-class-member="'+moderator+'"]').click();const permissions=rp.locator('[data-class-form=member_permissions]');
    await permissions.locator('[name=moderator]').check();assert.equal(await permissions.locator('input:checked').count(),1,'Promoting does not silently enable any grant');await permissions.locator('[name=datesAdd]').check();await permissions.locator('[name=filesRemove]').check();await permissions.locator('[type=submit]').click();await rp.waitForFunction(()=>document.querySelector('.classroom-dialog').getAttribute('aria-busy')==='false');
    await rp.locator('[data-class-form=member_permissions]').evaluate(el=>Promise.all(el.getAnimations({subtree:true}).map(animation=>animation.finished.catch(()=>{}))));await rp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-collaborator-permissions-mobile.png`)});assert.equal(await rp.locator('.classroom-main').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true);
    await rp.setViewportSize({width:1440,height:900});await rp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-collaborator-permissions-desktop.png`)});
    lastPage=mp;await mp.locator('[data-class-refresh]').click();await mp.locator('[data-class-tab=members]').click();await mp.locator('.classroom-rank').filter({hasText:'Delegado'}).waitFor();assert.equal(await mp.locator('[data-class-settings]').count(),0);assert.equal(await mp.locator('[data-class-material]').count(),0);
    await mp.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__classCopied=value;}}}));
    await mp.locator('[data-class-copy-link]').click();await mp.waitForFunction(()=>window.__classCopied);
    assert.equal(await mp.evaluate(()=>window.__classCopied),official+'/materia/'+shared.code);
    await mp.locator('.classroom-team summary').click();await mp.getByText('StudyMate42',{exact:true}).waitFor();assert.match(await mp.locator('.classroom-team-delegates').innerText(),/Agregar fechas/);assert.match(await mp.locator('.classroom-team-delegates').innerText(),/Quitar archivos/);assert.doesNotMatch(await mp.locator('.classroom-team-delegates').innerText(),/Editar fechas/);await mp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-course-team.png`)});
    await mp.locator('[data-class-tab=events]').click();
    await mp.locator('[data-class-event]').click();const modEvent=mp.locator('[data-class-form=event_save]');await modEvent.locator('[name=title]').fill('Práctica colaborativa');await modEvent.locator('[type=submit]').click();await mp.locator('.classroom-row strong').filter({hasText:'Práctica colaborativa'}).waitFor();assert.equal(await mp.locator('.classroom-row [data-class-event]').count(),0,'Add-only moderator cannot edit an existing date');
    await mp.locator('[data-class-event]').click();await modEvent.locator('[name=title]').fill('No se debe guardar');
    await rp.locator('[name=moderator]').uncheck();await permissions.locator('[type=submit]').click();await rp.waitForFunction(()=>document.querySelector('.classroom-dialog').getAttribute('aria-busy')==='false');
    await modEvent.locator('[type=submit]').click();await mp.locator('.classroom-status.is-error').waitFor();assert.match(await mp.locator('.classroom-status').innerText(),/No tenés permiso/);assert.equal(await mp.locator('[data-class-event]').count(),0,'Revoked permissions remove stale editor controls after a rejected save');assert.equal((await db.query('select count(*)::int n from classroom_events where class_id=$1',[shared.id])).rows[0].n,1);
    await mp.locator('[data-class-tab=members]').click();
    assert.match(await mp.locator('.classroom-team').innerText(),/Student@example\.test/);
    assert.equal(await mp.locator('.classroom-team').innerText().then(text=>text.includes('StudyMate42@example.test')),false,'Revoking delegation removes its contact from the current member detail');
    await mp.locator('[data-class-history]').click();await mp.locator('.classroom-history li strong').first().waitFor();assert.match(await mp.locator('.classroom-history').innerText(),/Práctica colaborativa/);assert.doesNotMatch(await mp.locator('.classroom-history').innerText(),/@example\.test/);await mp.locator('[data-class-back]').click();
    await rp.locator('[data-class-remove-member="'+moderator+'"]').click();await rp.locator('.classroom-confirm button').filter({hasText:'Confirmar'}).click();await rp.locator('[data-class-unblock="'+moderator+'"]').waitFor();
    const blocked=await mp.evaluate(async code=>{try{await EstudiemosClasses.act('join',{code});return null;}catch(error){return error.code;}},shared.code);assert.equal(blocked,'CLASS_BLOCKED');
    await rp.locator('[data-class-unblock="'+moderator+'"]').click();await rp.locator('.classroom-confirm button').filter({hasText:'Confirmar'}).click();await rp.waitForFunction(()=>!document.querySelector('[data-class-unblock]'));
    await rp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-moderation.png`)});
    await mc.close();await rc.close();await dc.close();
    await sp.evaluate(()=>{window.__classUser='';window.dispatchEvent(new CustomEvent('estudiemos:account-change'));});assert.equal(await sp.locator('.classroom-main').innerText().then(text=>text.includes('Parcial actualizado')),false);assert.equal(await sp.evaluate(()=>EstudiemosClasses.snapshot()),null);assert.equal(await sp.evaluate(()=>localStorage.getItem('estudiemos_classes_v1')),null);
    const previewResponse=await fetch(base+'/api/account-config?classes=1&invite='+code),preview=await previewResponse.json();assert.equal(previewResponse.status,200);assert.equal(preview.title,'Física · 1.º año');assert.equal(preview.calendar[0].data.note,'');assert.equal(preview.materials,undefined);assert.equal(preview.members,undefined);assert.equal(preview.owner_id,undefined);
    const landing=await context('',390,'student',false,false,'ios');
    await landing.addInitScript(()=>{
      const observer=new MutationObserver(()=>{
        const join=document.querySelector('[data-course-join]');if(!join)return;
        window.__firstJoinLink=join;observer.disconnect();
      });
      observer.observe(document,{childList:true,subtree:true});
    });
    const lp=await landing.newPage();lastPage=lp;let extraPreviewReads=0;lp.on('request',request=>{if(request.url().includes('classes=1&invite='))extraPreviewReads++;});
    await lp.goto(base+'/materia/'+code+'?local=1');await lp.locator('[data-course-invite-dates]').getByText(/Parcial actualizado/).waitFor();assert.equal(extraPreviewReads,0,'Server-rendered invitation avoids a second preview lookup');assert.equal(await lp.locator('#courseInviteTitle').innerText(),'Física · 1.º año');assert.equal(await lp.locator('body').evaluate(el=>el.scrollWidth<=innerWidth),true);await lp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-friendly-invitation-390.png`)});
    await lp.locator('[data-course-routing=ready]').waitFor();
    assert.equal(await lp.locator('[data-course-join]').evaluate(link=>link===window.__firstJoinLink),true,'Hydration must retain the link the visitor first sees');
    assert.equal(await lp.locator('[data-course-join]').evaluate(link=>getComputedStyle(link).touchAction),'manipulation');
    assert.equal(await lp.locator('script[src*="scripts/smooth-nav.js"],#estudiemosSpeculationRules').count(),0,'Invitation routes do not start the generic navigation prefetch');
    await lp.getByRole('link',{name:'Instalar Estudiemos',exact:true}).click();assert.equal(new URL(lp.url()).hash,'#instalar');assert.equal(new URL(lp.url()).pathname,'/materia/'+code);await lp.setViewportSize({width:1440,height:900});await lp.goto(base+'/materia/'+code+'?local=1');await lp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-friendly-invitation-1440.png`)});await landing.close();
    const slow=await context('',390,'student',false,false,'ios'),slowPage=await slow.newPage();lastPage=slowPage;
    slow.pausedCoursePreview={};
    try{
      await slowPage.goto(official+'/materia/'+code,{waitUntil:'domcontentloaded'});
      const join=slowPage.locator('[data-course-join]');
      await join.tap({timeout:5000});
      await slowPage.waitForFunction(()=>window.__loginOpened,null,{timeout:5000});
      assert.equal(typeof slow.pausedCoursePreview.release,'function','The first tap opens login while preview is still pending');
      assert.equal(await slowPage.evaluate(()=>EstudiemosCourseInvitation.pending()?.code),code);
      assert.equal(await join.evaluate(link=>{window.__heldJoin=link;const box=link.getBoundingClientRect();return document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest('[data-course-join]')===link;}),true,'No invisible layer intercepts the link');
      const pointer={pointerId:42,pointerType:'touch',isPrimary:true,bubbles:true};
      await join.dispatchEvent('pointerdown',pointer);
      const previewReturned=slowPage.waitForResponse(response=>response.url().includes('classes=1&invite='));
      slow.pausedCoursePreview.release();await (await previewReturned).finished();
      await slowPage.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      assert.equal(await slowPage.locator('#courseInviteTitle').innerText(),'Te invitaron a una cátedra','A late preview must not move a pressed target');
      if(process.env.TEST_WEBKIT==='1')await join.dispatchEvent('touchcancel',{bubbles:true,touches:[]});
      else await join.dispatchEvent('pointerup',pointer);
      await slowPage.locator('#courseInviteTitle').filter({hasText:'Física · 1.º año'}).waitFor();
      assert.equal(await join.evaluate(link=>link===window.__heldJoin),true,'The preview updates without replacing the join control');
    }finally{slow.pausedCoursePreview.release?.();await slow.close();}
    const guest=await context('',320),gp=await guest.newPage();lastPage=gp;await gp.goto(base+'/#materia='+code);await gp.locator('[data-course-join]').waitFor();assert.equal(gp.url(),official+'/materia/'+code);await gp.locator('[data-course-invite-dates]').getByText(/Parcial actualizado/).waitFor();await gp.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-invitation-install.png`)});await gp.locator('[data-course-join]').click();await gp.waitForFunction(()=>window.__loginOpened);assert.equal(gp.url(),official+'/materia/'+code,'Guest signs in without losing the invitation landing');assert.equal(await gp.locator('.classroom-dialog[open]').count(),0,'Account sign-in is not hidden behind a native modal');assert.equal(await gp.locator('[data-study-goal-dialog][open]').count(),0);
    await gp.evaluate(id=>{window.__classUser=id;window.dispatchEvent(new CustomEvent('estudiemos:account-change'));},student);await gp.locator('.classroom-course-head h3').waitFor();assert.equal(await gp.evaluate(()=>localStorage.getItem('estudiemos_class_invite_v1')),null,'Successful enrollment consumes the durable invitation');await guest.close();
    for(const platform of ['ios','inapp-ios','windows','android']){
      const signed=await context(student,390,'student',false,false,platform),signedPage=await signed.newPage();lastPage=signedPage;
      signedPage.on('pageerror',error=>errors.push(error.message));
      const stateRead={operation:'state'};
      signed.pausedCourseRead=stateRead;
      try{
        await signedPage.goto(official+'/materia/'+code);
        await signedPage.locator('.classroom-course-head h3').waitFor({timeout:5000});
        assert.equal(stateRead.release,undefined,'Joining skips the initial class-state read');
      }finally{signed.pausedCourseRead=null;stateRead.release?.();}
      await signedPage.waitForFunction(()=>!EstudiemosClasses.status().loading);
      assert.equal(await signedPage.locator('.classroom-course-head h3').innerText(),'Física · 1.º año');
      assert.equal(await signedPage.evaluate(()=>Boolean(window.__loginOpened)),false,'Active session opens the exact existing course without another login');
      assert.equal(await signedPage.locator('dialog[open]').count(),1,'No background dialog covers the course');
      const detailRead={operation:'detail'};
      signed.pausedCourseRead=detailRead;
      const isDetail=request=>request.url().endsWith('/rest/v1/rpc/classroom_read')&&request.postDataJSON()?.p_action==='detail';
      try{
        const pendingDetail=signedPage.waitForRequest(isDetail);
        await signedPage.locator('[data-class-refresh]').tap();
        await pendingDetail;
        await signedPage.evaluate(()=>{window.__courseTabs=document.querySelector('.classroom-tabs');});
        for(const tab of ['materials','members','events','materials']){
          const button=signedPage.locator('[data-class-tab='+tab+']');
          await button.tap({timeout:2500});
          assert.equal(await button.getAttribute('aria-selected'),'true',tab+' reacts to the first tap during a slow refresh');
        }
        assert.equal(await signedPage.evaluate(()=>document.querySelector('.classroom-tabs')===window.__courseTabs),true,'Switching tabs keeps the tab controls mounted');
        await signedPage.locator('[data-class-share]').tap({timeout:2500});
        await signedPage.locator('[data-class-link]').waitFor();
        await signedPage.locator('[data-class-back]').tap();
        assert.equal(await signedPage.locator('[data-class-tab=materials]').getAttribute('aria-selected'),'true');
        await signedPage.evaluate(()=>{window.__courseTabs=document.querySelector('.classroom-tabs');window.dispatchEvent(new CustomEvent('estudiemos:account-change'));});
        assert.equal(await signedPage.evaluate(()=>document.querySelector('.classroom-tabs')===window.__courseTabs),true,'Same-account refresh keeps the current controls mounted');
        const lateDetail=signedPage.waitForResponse(response=>isDetail(response.request()));
        signed.pausedCourseRead=null;detailRead.release();
        await lateDetail;
      }finally{signed.pausedCourseRead=null;detailRead.release?.();}
      await signedPage.locator('.classroom-material-link').filter({hasText:'Guía de ejercicios'}).waitFor();
      assert.equal(await signedPage.evaluate(()=>document.querySelector('.classroom-tabs')===window.__courseTabs),true,'Late detail does not replace the tab controls');
      await signedPage.locator('[data-class-close]').tap();
      await signedPage.locator('.classroom-dialog').waitFor({state:'hidden'});
      await signed.close();
    }
    const mirror=await context(student,390),mirrorPage=await mirror.newPage();lastPage=mirrorPage;
    await mirrorPage.goto(workerOrigin+'/#materia='+code);
    await mirrorPage.locator('[data-class-copy-link]').waitFor();
    await mirrorPage.evaluate(()=>Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__classCopied=value;}}}));
    await mirrorPage.locator('[data-class-copy-link]').click();
    await mirrorPage.waitForFunction(()=>window.__classCopied);
    assert.equal(await mirrorPage.evaluate(()=>window.__classCopied),official+'/materia/'+code,'Even a member using the old worker copies the official URL');
    await mirrorPage.goto(workerOrigin+'/instalar.html?materia='+code.toLowerCase()+'&abrir=web&extra=discard');
    await mirrorPage.locator('.classroom-course-head h3').waitFor();
    assert.equal(new URL(mirrorPage.url()).origin,official);
    await mirror.close();
    for(const platform of ['android','windows']){
      const native=await context('',390,'student',false,false,platform),nativePage=await native.newPage();lastPage=nativePage;
      await nativePage.goto(base+'/materia/'+code);await nativePage.locator('[data-course-native][data-course-primary]').waitFor();
      await nativePage.locator('[data-course-native][data-course-primary]').click();const attempts=await nativePage.evaluate(()=>window.__externalLinks);assert.equal(attempts.length,1);assert.equal(attempts[0].active,true,'Native URL receives the original trusted click, not an asynchronous Auth redirect');assert.ok(attempts[0].href.includes('materia='+code));assert.equal(await nativePage.evaluate(()=>Boolean(window.__loginOpened)),false,'Opening the installed app never shows the browser login');
      await nativePage.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-open-installed-${platform}.png`)});
      await nativePage.locator('[data-course-join]').click();await nativePage.waitForFunction(()=>window.__loginOpened);await native.close();
    }
    const noApp=await context('',390,'student',false,false,'android'),noAppPage=await noApp.newPage();lastPage=noAppPage;await noAppPage.goto(base+'/materia/'+code+'?abrir=web');await noAppPage.locator('[data-course-join][data-course-primary]').click();await noAppPage.waitForFunction(()=>window.__loginOpened);assert.equal((await noAppPage.evaluate(()=>window.__externalLinks)).length,0,'Missing/blocked app falls back to the same presentation, without another launch or APK download');await noApp.close();
    const known=await context('',390,'student',false,false,'windows-installed'),knownPage=await known.newPage();lastPage=knownPage;await knownPage.goto(base+'/materia/'+code);await knownPage.waitForFunction(()=>window.__externalLinks.length===1);await knownPage.reload();await knownPage.locator('[data-course-routing=ready]').waitFor();assert.equal((await knownPage.evaluate(()=>window.__externalLinks)).length,0,'A blocked opening or reload cannot create a launch loop');await knownPage.goto(base+'/materia/'+code+'?abrir=web');await knownPage.locator('[data-course-join][data-course-primary]').waitFor();assert.equal((await knownPage.evaluate(()=>window.__externalLinks)).length,0,'Explicit web mode suppresses automatic app opening');await known.close();
    const inside=await context(student,390,'student',false,false,'inapp-android'),insidePage=await inside.newPage();lastPage=insidePage;await insidePage.goto(base+'/materia/'+code);await insidePage.locator('.classroom-course-head h3').waitFor();assert.equal((await insidePage.evaluate(()=>window.__externalLinks)).length,0,'An already open Android app does not recursively launch itself');await inside.close();
    for(const platform of ['ios','ipad']){
      const ios=await context('',390,'student',false,false,platform),iosPage=await ios.newPage();lastPage=iosPage;await iosPage.goto(base+'/materia/'+code);await iosPage.locator('[data-course-open-status]').filter({hasText:'En iPhone y iPad'}).waitFor();assert.equal(await iosPage.locator('.course-install-invitation [data-course-native]').count(),0,'No fake iOS app-opening action');await iosPage.locator('[data-course-join][data-course-primary]').click();await iosPage.waitForFunction(()=>window.__loginOpened);assert.equal(new URL(iosPage.url()).pathname,'/materia/'+code);await iosPage.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-invitation-${platform}.png`)});await ios.close();
    }
    const iosInside=await context(student,390,'student',false,false,'inapp-ios'),iosInsidePage=await iosInside.newPage();lastPage=iosInsidePage;await iosInsidePage.goto(base+'/materia/'+code);await iosInsidePage.locator('.classroom-course-head h3').waitFor();assert.equal((await iosInsidePage.evaluate(()=>window.__externalLinks)).length,0);await iosInside.close();
    const retry=await context(student,390,'student',false,false,'ios'),retryPage=await retry.newPage();lastPage=retryPage;
    retry.failNextCourseWrite=true;await retryPage.goto(official+'/materia/'+code);
    await retryPage.getByText('No pudimos completar el ingreso. Volvé a intentar.').waitFor();
    assert.equal(await retryPage.locator('[data-class-form=join] input').inputValue(),code);
    await retryPage.locator('[data-class-form=join] button[type=submit]').tap();
    await retryPage.locator('.classroom-course-head h3').waitFor();await retry.close();
    const signup=await context('',390,'student',false,true,'ios'),signupPage=await signup.newPage();lastPage=signupPage;signupPage.on('pageerror',error=>errors.push(error.message));await signupPage.goto(official+'/materia/'+code);
    const emailForm=signupPage.locator('[data-account-form]');await emailForm.locator('[name=email]').fill('pilot@example.test');
    assert.equal(await emailForm.locator('[name=password]').isVisible(),false,'An invitation starts with email alone, without a prior click');
    await emailForm.getByRole('button',{name:'Enviarme el enlace'}).tap();
    await signupPage.getByText('Revisá tu correo y abrí el enlace para entrar directo a la cátedra.').waitFor();
    const emailRequest=await signupPage.evaluate(()=>window.__courseEmail),emailReturn=new URL(emailRequest.options.emailRedirectTo);
    assert.equal(emailRequest.options.shouldCreateUser,true);assert.equal(emailReturn.origin,official);assert.equal(emailReturn.searchParams.get('materia'),code);assert.equal(emailReturn.searchParams.get('unirme'),'1');
    const confirmed=await context('',390,'student',false,true,'ios'),confirmedPage=await confirmed.newPage();lastPage=confirmedPage;
    emailReturn.hash='access_token=fixture-email-confirmed&type=magiclink';
    await confirmedPage.goto(emailReturn.href);
    await confirmedPage.locator('.classroom-course-head h3').filter({hasText:'Física · 1.º año'}).waitFor();
    assert.equal(await confirmedPage.locator('.account-shell[open]').count(),0,'Email opens the correct course even in a fresh browser context');await confirmed.close();
    const expired=await context('',390,'student',false,true,'ios'),expiredPage=await expired.newPage();lastPage=expiredPage;
    emailReturn.hash='error=access_denied&error_code=otp_expired&error_description=expired';
    await expiredPage.goto(emailReturn.href);
    await expiredPage.getByText('El enlace de correo venció. Pedí uno nuevo para entrar a la misma cátedra.').waitFor();
    await expiredPage.locator('[data-account-form] [name=email]').fill('pilot@example.test');
    await expiredPage.getByRole('button',{name:'Enviarme el enlace'}).tap();
    assert.equal(new URL(await expiredPage.evaluate(()=>window.__courseEmail.options.emailRedirectTo)).searchParams.get('materia'),code);await expired.close();
    lastPage=signupPage;await emailForm.getByRole('button',{name:'Usar contraseña'}).tap();
    await emailForm.locator('[name=password]').fill('FixtureOnlyPass123!');await signupPage.locator('[data-account-signup]').tap();
    await signupPage.waitForFunction(()=>Boolean(window.__signup));
    assert.equal(new URL(await signupPage.evaluate(()=>window.__signup.options.emailRedirectTo)).searchParams.get('materia'),code);
    for(const width of [320,390,768]){await signupPage.setViewportSize({width,height:844});assert.equal(await signupPage.locator('.account-shell').evaluate(el=>getComputedStyle(el).position),'fixed','Account styles load on invitation pages');assert.equal(await signupPage.locator('.account-panel').evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'Sign-in panel fits');assert.equal(await signupPage.locator('[data-account-signup]').isVisible(),true);await signupPage.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-invitation-signup-${width}.png`)});}await signup.close();
    const crawler=await browser.newContext({javaScriptEnabled:false,viewport:{width:390,height:844}}),crawlerPage=await crawler.newPage();lastPage=crawlerPage;await crawlerPage.goto(base+'/materia/'+code);assert.equal(await crawlerPage.locator('#courseInviteTitle').innerText(),'Física · 1.º año');assert.match(await crawlerPage.locator('[property="og:title"]').getAttribute('content'),/Física/);assert.equal(await crawlerPage.locator('[data-course-join]').isVisible(),true);await crawler.close();
    const login=await context('',390,'student',false,true,'ios'),loginPage=await login.newPage();lastPage=loginPage;
    loginPage.on('pageerror',error=>errors.push(error.message));
    await loginPage.goto(official+'/materia/'+code);
    const loginForm=loginPage.locator('[data-account-form]');
    await loginForm.getByRole('button',{name:'Usar contraseña'}).tap();
    await loginForm.locator('[name=email]').fill('student@example.test');
    await loginForm.locator('[name=password]').fill('IncorrectPassword');
    await loginForm.locator('button[type=submit]').tap();
    await loginPage.getByText('El correo o la contraseña no son correctos.').waitFor();
    assert.equal(new URL(loginPage.url()).pathname,'/materia/'+code);
    await loginForm.locator('[name=password]').fill('FixtureOnlyPass123!');
    await loginForm.locator('button[type=submit]').tap();
    await loginPage.locator('.classroom-course-head h3').filter({hasText:'Física · 1.º año'}).waitFor();
    assert.equal(new URL(loginPage.url()).origin,official);assert.equal(await loginPage.locator('dialog[open]').count(),1);
    assert.equal(await loginPage.evaluate(()=>localStorage.getItem('estudiemos_class_invite_v1')),null);
    await login.close();
    const longCode='JKLMNPQRST';await db.query('select classroom_action($1,$2,$3)',[teacher,'create',{code:longCode,title:'Análisis Matemático y Aplicaciones para Ingeniería · Comisión del turno de la tarde',teacherName:'Departamento de Ciencias Básicas · Equipo docente',institution:'Universidad del grupo de prueba',timezone:'UTC',ownerRole:'teacher',color:'teal'}]);
    const responsive=await context('',390),responsivePage=await responsive.newPage();lastPage=responsivePage;
    for(const width of [320,390,768,1440]){await responsivePage.setViewportSize({width,height:844});await responsivePage.goto(base+'/materia/'+longCode);await responsivePage.locator('[data-course-join]').waitFor();await responsivePage.locator('.course-invite-symbol img').evaluate(img=>img.decode());assert.equal(await responsivePage.locator('.course-install-invitation img').evaluateAll(images=>images.every(img=>img.complete&&img.naturalWidth>0)),true,'All invitation icons render');assert.equal(await responsivePage.locator('body').evaluate(el=>el.scrollWidth<=innerWidth),true,'Long course names do not overflow');assert.equal(await responsivePage.locator('[data-course-join]').evaluate(el=>el.getBoundingClientRect().bottom<=innerHeight),true,'Primary action stays in the first viewport');await responsivePage.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-invitation-long-${width}.png`)});}await responsive.close();
    await sp.evaluate(id=>{window.__classUser=id;window.dispatchEvent(new CustomEvent('estudiemos:account-change'));},student);await sp.locator('[data-class-select="'+id+'"]').click();await sp.locator('[data-class-leave]').click();await sp.locator('.classroom-confirm button').filter({hasText:'Confirmar'}).click();await sp.waitForFunction(id=>!EstudiemosClasses.snapshot()?.classes.some(course=>course.id===id),id);assert.equal(await sp.evaluate(()=>JSON.parse(localStorage.getItem('bandeja_agenda')||'[]').length),0);
    await tp.locator('[data-class-settings]').click();await tp.locator('[data-class-settings-tab=manage]').click();await tp.locator('[data-class-delete-course]').click();await tp.locator('.classroom-confirm button').filter({hasText:'Confirmar'}).click();await tp.waitForFunction(id=>!EstudiemosClasses.snapshot()?.classes.some(course=>course.id===id),id);assert.equal((await db.query('select count(*)::int as total from classroom_events where class_id=$1',[id])).rows[0].total,0);assert.equal(dc.courseDriveCalls.filter(call=>call.method==='DELETE').length,0,'Removing a course does not delete Drive files');
    const direct=await context('',320),directPage=await direct.newPage();lastPage=directPage;await directPage.goto(base+'/?clase=');await directPage.locator('[data-class-create]').first().click();await directPage.locator('[data-class-login]').click();assert.equal(await directPage.locator('[data-study-goal-dialog][open]').count(),0,'A direct class link must also defer the daily goal until after sign-in');await direct.close();
    const teacherGuest=await context('',320,'teacher'),teacherGuestPage=await teacherGuest.newPage();lastPage=teacherGuestPage;await teacherGuestPage.goto(base+'/materias.html');await teacherGuestPage.locator('[data-class-create]').first().click();await teacherGuestPage.locator('[data-class-login]').click();assert.equal(await teacherGuestPage.locator('.classroom-embedded').isVisible(),true,'Teacher sign-in overlays the regular page so cancelling cannot leave an empty workspace');await teacherGuest.close();
    assert.ok(directReads>20);assert.equal(legacyReads,0,'All class reads bypass the Vercel endpoint');
    assert.deepEqual(errors,[]);console.log('PASS real HTTP + SQL: direct authenticated reads, deltas, conflicts preserve drafts, history, blocks, teacher/student/Drive flows and responsive UI.');
    await tc.close();await sc.close();
  }catch(error){if(lastPage&&!lastPage.isClosed())await lastPage.screenshot({path:path.join(out,`${process.env.TEST_WEBKIT?'webkit':'chrome'}-failure.png`)}).catch(()=>{});throw error;}
  finally{await browser?.close();if(server?.listening)await new Promise(resolve=>server.close(resolve));await db.close();}
})().catch(error=>{console.error(error);process.exitCode=1;});
