(function(){
  if(window.EstudiemosClasses||!window.EstudiemosClassroomRules)return;
  const rules=window.EstudiemosClassroomRules,root=new URL('../',document.currentScript.src),endpoint=new URL('api/account-config?classes=1',root);
  let openingInvitation=rules.CODE.test(rules.invitation(location.href,root.origin))&&!document.body?.classList.contains('teacher-workspace')&&!location.pathname.endsWith('/widget.html');
  let owner='',model=null,epoch=0,serial=0,loading=null,writing=false,launching=false,lastRead=0,retryAt=0,failures=0,lastError=null,timer=0,uiPromise,directRead=true,projection=new Map();
  const account=()=>window.EstudiemosAccount;
  const identity=()=>account()?.getUser()?.id||'';
  const emit=detail=>{projection.clear();window.dispatchEvent(new CustomEvent('estudiemos:classes-updated',{detail}));};
  function snapshot(){return owner&&owner===identity()?model:null;}
  function calendarVisible(id){return !snapshot()?.calendarHidden?.includes(id);}
  async function setCalendarVisible(id,visible){
    if(writing||typeof visible!=='boolean'||typeof id!=='string'||!rules.UUID.test(id)||!snapshot()?.classes.some(course=>course.id===id&&!course.archived))return false;
    const client=account()?.getClient?.(),version=epoch;
    if(typeof client?.rpc!=='function')return false;
    const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),12000);
    writing=true;serial++;
    try{
      let query=client.rpc('classroom_set_calendar_visibility',{p_class:id,p_visible:visible});
      if(query.abortSignal)query=query.abortSignal(controller.signal);
      const {data,error}=await query;
      if(error||data!==visible||version!==epoch||!snapshot())return false;
      const hidden=new Set(model.calendarHidden||[]);
      if(visible)hidden.delete(id);else hidden.add(id);
      model={...model,calendarHidden:[...hidden]};
      cache();
      emit({calendarVisibility:true});
      return true;
    }catch(_){return false;}
    finally{clearTimeout(timeout);if(version===epoch){writing=false;schedule();}}
  }
  function cache(){try{localStorage.setItem(rules.CACHE_KEY,JSON.stringify({owner,model}));}catch(_){}}
  function persist(value){
    if(!value||!/^[a-f0-9]{32}$/.test(value.revision)||!Array.isArray(value.classes))throw new Error('No pudimos validar los datos de Clases.');
    const calendar=rules.mergeCalendar(model,value);
    const hidden=Array.isArray(value.calendarHidden)?value.calendarHidden:model?.calendarHidden||[];
    const classes=new Set(value.classes.map(course=>course.id));
    model={revision:value.revision,classes:value.classes,calendarHidden:hidden.filter(id=>classes.has(id)),...calendar};
    cache();
    emit();
  }
  function schedule(){
    clearTimeout(timer);if(!owner||document.hidden||(!model?.classes?.length&&!lastError))return;
    const interval=window.EstudiemosClassroomUI?.isOpen()?60000:300000;
    // An early poll would be skipped by refresh and leave no future retry.
    const delay=Math.max(interval,retryAt-Date.now());
    timer=setTimeout(()=>refresh(),delay+Math.floor(Math.random()*interval*.1));
  }
  function networkError(action){
    const message=action?'No pudimos confirmar el cambio. Revisá la cátedra antes de volver a intentar.':'No pudimos conectar con Cátedras. Volvé a intentar.';
    return Object.assign(new Error(message),{code:'CLASS_NETWORK'});
  }
  async function request(action='',data={},detailId='',full=false,history=false){
    const current=owner,version=epoch,session=account()?.getSession();
    if(!current||current!==identity()||!session?.access_token)throw new Error('Iniciá sesión para abrir tus clases.');
    const url=new URL(endpoint),calendarVersions=Object.fromEntries(Object.entries(full?{}:model?.calendarVersions||{}).slice(0,64));
    if(detailId){url.searchParams.set('id',detailId);if(history)url.searchParams.set('history','1');}
    else if(!action){url.searchParams.set('stateProtocol','2');url.searchParams.set('calendarVersions',JSON.stringify(calendarVersions));if(!full&&model?.revision)url.searchParams.set('revision',model.revision);}
    const controller=new AbortController();let timeout;
    // An SDK call may still be waiting on Auth before a fetch observes the signal.
    const deadline=new Promise((_,reject)=>{timeout=setTimeout(()=>{controller.abort();reject(networkError(action));},15000);});
    try{
      return await Promise.race([performRequest(),deadline]);
    }catch(error){
      if(['AbortError','TypeError','SyntaxError'].includes(error?.name))throw networkError(action);
      throw error;
    }finally{clearTimeout(timeout);}
    async function performRequest(){
      const client=account()?.getClient?.();
      if(!action&&directRead&&typeof client?.rpc==='function'){
        const operation=detailId?(history?'history':'detail'):'state',payload=detailId?{id:detailId}:{revision:full?'':model?.revision||'',calendarVersions};
        let query=client.rpc('classroom_read',{p_action:operation,p_data:payload});if(query.abortSignal)query=query.abortSignal(controller.signal);
        const {data:result,error}=await query;
        if(controller.signal.aborted)throw networkError(action);
        if(current!==identity()||version!==epoch)throw new Error('La cuenta cambió. Volvé a abrir Clases.');
        if(!error)return result;
        // Old servers can roll out before this private read function; never retry writes.
        if(['PGRST202','42883'].includes(error.code))directRead=false;
        else throw new Error(error.message==='CLASS_UNAVAILABLE'?'La clase no está disponible o no tenés acceso.':error.message==='AUTH_REQUIRED'?'Iniciá sesión para abrir tus clases.':'No pudimos consultar tus materias. Volvé a intentar.');
      }
      const response=await fetch(url,{method:action?'POST':'GET',headers:{Authorization:'Bearer '+session.access_token,...(action?{'Content-Type':'application/json'}:{})},...(action?{body:JSON.stringify({action,...data,stateProtocol:2,calendarVersions})}:{}),signal:controller.signal,cache:'no-store',credentials:'same-origin'});
      if(response.status>=500)throw networkError(action);
      const result=await response.json();
      if(current!==identity()||version!==epoch)throw new Error('La cuenta cambió. Volvé a abrir Clases.');
      if(!response.ok){const error=new Error(result.message||'No pudimos cargar Clases.');error.code=result.code;throw error;}
      return result;
    }
  }
  async function refresh(force=false){
    if(!owner||owner!==identity()||writing)return snapshot();
    if(loading)return force?loading.then(value=>{if(lastError)throw lastError;return value;}):loading;
    if(!force&&(openingInvitation||document.hidden||Date.now()<retryAt||Date.now()-lastRead<30000))return snapshot();
    const version=++serial;
    const task=(async()=>{
      try{const result=await request();if(version!==serial)return snapshot();if(!result.unchanged)try{persist(result);}catch(error){if(error.message!=='CALENDAR_REBASE_REQUIRED')throw error;const full=await request('',{},'',true);if(version!==serial)return snapshot();persist(full);}lastRead=Date.now();failures=0;retryAt=0;lastError=null;return snapshot();}
      catch(error){if(version!==serial)return snapshot();lastError=error;failures++;retryAt=Date.now()+Math.min(600000,30000*2**Math.min(failures-1,4));if(force)throw error;return snapshot();}
      finally{if(loading===task)loading=null;schedule();window.dispatchEvent(new CustomEvent('estudiemos:classes-status'));}
    })();
    loading=task;
    return loading;
  }
  async function act(action,data={}){
    if(writing)throw new Error('Esperá a que termine el cambio anterior.');
    writing=true;serial++;const version=epoch;
    try{const result=await request(action,data);try{persist(result);}catch(error){if(error.message!=='CALENDAR_REBASE_REQUIRED')throw error;const full=await request('',{},'',true);persist(full);}lastRead=Date.now();failures=0;retryAt=0;lastError=null;return result;}
    finally{if(version===epoch){writing=false;schedule();}}
  }
  async function changed(){
    const current=identity();window.EstudiemosCourseRole?.bind(account()?.getUser());if(current===owner){if(!model)refresh();return;}
    owner=current;epoch++;serial++;loading=null;writing=false;model=null;lastRead=0;retryAt=0;failures=0;lastError=null;clearTimeout(timer);
    try{const saved=JSON.parse(localStorage.getItem(rules.CACHE_KEY)||'null');if(current&&saved?.owner===current&&Array.isArray(saved.model?.classes)&&Array.isArray(saved.model?.calendar))model=saved.model;else localStorage.removeItem(rules.CACHE_KEY);}catch(_){}
    emit();if(owner)refresh();
  }
  function events(from,until=from){
    const value=snapshot()||window.EstudiemosCourseInvitation?.pending(identity())?.preview;if(!value)return [];
    const key=from+':'+until;
    if(!projection.has(key)){
      if(projection.size>=4)projection.clear();
      const hidden=new Set(value.calendarHidden||[]);
      const visible=hidden.size?{calendar:value.calendar?.filter(item=>!hidden.has(item.classId))}:value;
      projection.set(key,rules.occurrences(visible,from,until));
    }
    return projection.get(key);
  }
  function loadInterface(){
    if(!uiPromise)uiPromise=Promise.all([new Promise((resolve,reject)=>{if(document.querySelector('link[href*="styles/classrooms.css"]'))return resolve();const css=document.createElement('link');css.rel='stylesheet';css.href=new URL('styles/classrooms.css?v=20261218-classes',root);css.onload=resolve;css.onerror=error=>{css.remove();reject(error);};document.head.append(css);}),new Promise((resolve,reject)=>{const script=document.createElement('script');script.src=new URL('scripts/classrooms.js?v=20261218-classes',root);script.onload=resolve;script.onerror=reject;document.head.append(script);})]).catch(error=>{uiPromise=null;throw error;});
    return uiPromise;
  }
  async function open(options={}){
    if(location.pathname.endsWith('/widget.html')){const url=new URL('./',root);url.searchParams.set('clase',options.id||'');return window.open(url,'_blank','noopener,noreferrer');}
    const version=window.EstudiemosScreens?.navigationVersion?.();
    const stillRequested=()=>version===window.EstudiemosScreens?.navigationVersion?.();
    launching=true;
    try{await loadInterface();if(stillRequested())window.EstudiemosClassroomUI.open(options);}catch(_){if(stillRequested())window.EstudiemosAccount?.open();}finally{launching=false;}
  }
  window.EstudiemosClasses=Object.freeze({snapshot,status:()=>({loading:Boolean(loading),failed:Boolean(lastError)}),events,calendarVisible,setCalendarVisible,refresh,act,detail:id=>request('',{},id),history:id=>request('',{},id,false,true),open,pendingLaunch:()=>launching});
  if(!location.pathname.endsWith('/widget.html')&&!document.body.classList.contains('teacher-workspace')){
    const button=document.createElement('button');button.type='button';button.className='topbar__link topbar-icon-btn';button.dataset.classesOpen='';button.title='Materias y cátedras';button.setAttribute('aria-label','Abrir materias y cátedras');button.innerHTML=`<img src="${new URL('assets/icons/graduation-cap.svg',root)}" width="20" height="20" alt="">`;
    document.querySelector('.topbar__nav')?.append(button);button.addEventListener('click',()=>open());
    const prepare=()=>loadInterface().catch(()=>{}); // Click retries a failed preload.
    button.addEventListener('pointerenter',prepare,{once:true});
    button.addEventListener('focus',prepare,{once:true});
  }
  for(const name of ['estudiemos:account-change','estudiemos:account-ready'])window.addEventListener(name,changed);
  window.addEventListener('focus',()=>refresh());document.addEventListener('visibilitychange',()=>{if(!document.hidden)refresh();schedule();});
  window.addEventListener('storage',event=>{
    if(event.key===rules.CACHE_KEY&&owner===identity())try{const cached=JSON.parse(event.newValue||'null');if(cached?.owner===owner&&cached.model){model=cached.model;lastRead=Date.now();emit();schedule();}}catch(_){}
  });
  (async()=>{if(!account())await new Promise(resolve=>window.addEventListener('estudiemos:account-ready',resolve,{once:true}));await account()?.whenReady();await changed();
    if(document.body?.classList.contains('teacher-workspace'))return;
    const url=new URL(location.href),code=rules.invitation(url.href,root.origin),id=url.searchParams.get('clase')||url.searchParams.get('materia'),requested=url.searchParams.has('materias')||url.searchParams.has('clase')||url.searchParams.has('materia');
    if(rules.CODE.test(code)){
      const saved=window.EstudiemosCourseInvitation?.pending(identity());window.EstudiemosCourseInvitation?.save(code,identity(),saved?.code===code?saved.preview:undefined);
      try{sessionStorage.setItem(rules.PENDING_KEY,JSON.stringify({code,auto:true,expires:Date.now()+7*86400000,owner:identity(),...(saved?.code===code?{preview:saved.preview}:{})}));}catch(_){}
      if(!identity()&&!url.searchParams.has('unirme')&&!window.EstudiemosAndroid&&!matchMedia('(display-mode: standalone)').matches&&!navigator.standalone){const invitation=window.EstudiemosCourseAppLinks?.canonicalUrl(code,account()?.getPublicAppOrigin?.());if(invitation)return location.replace(invitation);}
      if(!window.EstudiemosCourseRole?.get())window.EstudiemosCourseRole?.set('student');
      const hash=new URLSearchParams(url.hash.slice(1));hash.delete('clase');hash.delete('materia');url.hash=hash.toString();url.searchParams.delete('materia');url.searchParams.delete('unirme');history.replaceState(history.state,'',url);
      try{await open({join:code,autoJoin:true,promptAccount:true});}finally{openingInvitation=false;}
    }
    else if(requested){const joinForm=url.searchParams.get('unir')==='1',create=url.searchParams.get('crear')==='1';url.searchParams.delete('crear');url.searchParams.delete('unir');const uploadId=url.searchParams.get('uploadClass'),upload=url.searchParams.get('drive')==='connected';url.searchParams.delete('clase');url.searchParams.delete('materia');url.searchParams.delete('materias');url.searchParams.delete('uploadClass');url.searchParams.delete('drive');history.replaceState(history.state,'',url);if(uploadId)await refresh(true);open({id:rules.UUID.test(uploadId||id||'')?(uploadId||id):'',upload,joinForm,create});}
    else try{const pending=window.EstudiemosCourseInvitation?.pending(identity())||JSON.parse(sessionStorage.getItem(rules.PENDING_KEY)||'null');if(pending?.expires>Date.now()&&(!pending.owner||pending.owner===identity())){if(!window.EstudiemosCourseRole?.get())window.EstudiemosCourseRole?.set('student');open({join:pending.code,autoJoin:pending.auto===true});}else{sessionStorage.removeItem(rules.PENDING_KEY);if(window.EstudiemosCourseRole?.get()==='teacher'&&document.body.classList.contains('workspace-home')&&!document.body.classList.contains('drive-library-page')&&!url.search&&!url.hash)location.replace(window.EstudiemosCourseRole.teacherUrl());}}catch(_){}
  })();
})();
