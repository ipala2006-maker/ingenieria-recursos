(function(){
  const url=new URL(location.href);
  if(url.searchParams.get('importarHorario')!=='1')return;
  const key='estudiemos_public_week_v1';
  const dialog=document.createElement('dialog');
  dialog.className='planner-import';
  dialog.setAttribute('aria-labelledby','planner-import-title');
  dialog.innerHTML='<header><a href="/planificador" class="planner-import-close" title="Cerrar vista previa" aria-label="Cerrar vista previa y regresar al Planificador">×</a><small>Planificador semanal</small><h2 id="planner-import-title">Pasar a mi Agenda</h2></header><p data-period></p><ul aria-label="Horarios a importar"></ul><p role="status"></p><footer><button type="button" disabled>Confirmar</button></footer>';
  const list=dialog.querySelector('ul'), periodText=dialog.querySelector('[data-period]'), message=dialog.querySelector('[role=status]'), confirm=dialog.querySelector('button');
  const days=['Dom','Lun','Mar','Mié','Jue','Vie','Sáb'];
  const format=new Intl.DateTimeFormat('es-AR',{day:'numeric',month:'short',year:'numeric'});
  let ready=false,review=null;
  function build(){
    const account=window.EstudiemosAccount,rules=window.EstudiemosTimetableRules;
    if(!ready||!rules||!account)throw new Error('Preparando tu Agenda…');
    if(!account.canSaveLocalNotes()||(account.getUser()&&!account.isSynchronized()))throw new Error('Esperando la sincronización de tu cuenta. Tu borrador sigue en el Planificador.');
    const raw=localStorage.getItem(rules.KEY), existing=JSON.parse(raw??'[]');
    if(!Array.isArray(existing)||rules.list(existing).length!==existing.length)throw new Error('No pudimos leer todos los horarios de tu Agenda. No se modificó nada.');
    const draft=JSON.parse(localStorage.getItem(key)),period=JSON.parse(localStorage.getItem(key+'_period'));
    if(!Array.isArray(draft)||!draft.length||rules.list(draft).length!==draft.length)throw new Error('Volvé al Planificador y elegí qué horarios querés pasar.');
    if(!rules.date(period?.startDate)||!rules.date(period?.endDate)||period.endDate<period.startDate)throw new Error('Revisá el período de cursada en el Planificador.');
    const items=existing.slice(), rows=[];
    let changed=0, first='';
    for(const source of draft){
      const id='planner:'+source.id;
      if(id.length>100)throw new Error('No se pudo identificar uno de los horarios. No se modificó la Agenda.');
      const next=rules.normalize({...source,id,startDate:period.startDate,endDate:period.endDate});
      const occurrence=rules.occurrences([next],period.startDate,period.endDate)[0];
      if(!occurrence)throw new Error('«'+source.title+'» no tiene clases en ese período. Revisá las fechas en el Planificador.');
      if(!first||occurrence.date<first)first=occurrence.date;
      const i=existing.findIndex(it=>it.id===id);
      const same=i>=0&&JSON.stringify(rules.normalize(existing[i]))===JSON.stringify(next);
      if(i===-1)items.push(next);else if(!same)items[i]=next;
      if(!same)changed++;
      rows.push({next,label:i===-1?'Nuevo':same?'Ya en tu Agenda':'Se actualizará'});
    }
    if(items.length>rules.MAX_ITEMS)throw new Error('La Agenda admite hasta '+rules.MAX_ITEMS+' horarios. No se importó ninguno.');
    return {rows,items,first,changed,period,version:JSON.stringify([account.getUser()?.id||'',raw,draft,period])};
  }
  function render(){
    confirm.disabled=true;review=null;list.replaceChildren();periodText.textContent='';
    try{
      const model=build(),rules=window.EstudiemosTimetableRules;
      periodText.textContent='Cada semana · '+format.format(rules.date(model.period.startDate))+' al '+format.format(rules.date(model.period.endDate));
      for(const {next,label} of model.rows){
        const li=document.createElement('li'),title=document.createElement('strong'),detail=document.createElement('span'),state=document.createElement('small');
        title.textContent=next.title;detail.textContent=next.days.map(day=>days[day]).join(', ')+' · '+next.start+'–'+next.end+(next.place?' · '+next.place:'');
        state.textContent=label;li.append(title,detail,state);list.append(li);
      }
      message.textContent=model.changed?'Solo se agregarán o actualizarán los horarios indicados.':'Ya tenés estos horarios. No se crearán copias.';
      confirm.textContent=model.changed?'Confirmar':'Ver mi Agenda';confirm.disabled=false;review=model;
    }catch(error){message.textContent=error instanceof SyntaxError?'No pudimos leer los horarios guardados. No se modificó tu Agenda.':error.message;}
  }
  confirm.addEventListener('click',()=>{
    if(!review)return;
    try{
      const current=build();
      if(current.version!==review.version){render();if(review)message.textContent='Tus horarios cambiaron. Revisá la vista previa y confirmá de nuevo.';return;}
      if(current.changed){
        const storageKey=window.EstudiemosTimetableRules.KEY;
        localStorage.setItem(storageKey,JSON.stringify(current.items));
        window.dispatchEvent(new CustomEvent('estudiemos:data-change',{detail:{key:storageKey}}));
      }
      dialog.close();
      window.dispatchEvent(new CustomEvent('estudiemos:class-calendar',{detail:{date:current.first}}));
    }catch(error){render();if(review)message.textContent='No se pudo guardar la importación. Tu borrador sigue en el Planificador.';}
  });
  dialog.addEventListener('close',()=>{
    const current=new URL(location.href);current.searchParams.delete('importarHorario');history.replaceState(history.state,'',current);
    dialog.remove();
  },{once:true});
  document.body.append(dialog);dialog.showModal();render();
  async function accountReady(){await window.EstudiemosAccount.whenReady();ready=true;if(dialog.open)render();}
  if(window.EstudiemosAccount)accountReady();
  else window.addEventListener('estudiemos:account-ready',accountReady,{once:true});
  for(const event of ['estudiemos:account-change','estudiemos:account-synced','estudiemos:cloud-restored']){
    window.addEventListener(event,()=>{if(dialog.open)render();});
  }
})();
