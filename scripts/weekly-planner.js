(function(){
  const rules=window.EstudiemosTimetableRules, views=window.EstudiemosStudyViews;
  const key='estudiemos_public_week_v1';
  const q=selector=>document.querySelector(selector);
  const grid=q('[data-planner-grid]'), editor=q('[data-planner-editor]'), form=q('[data-planner-form]');
  const error=q('[data-planner-error]'), status=q('[data-planner-status]');
  const fromControl=q('[data-planner-from]'),untilControl=q('[data-planner-until]');
  const periodError=q('[data-planner-period-error]')||status;
  document.querySelectorAll('.planner-more').forEach(section=>{section.open=false;});
  let draft=null, editing='', example=true;
  const periodKey=key+'_period';
  const first=views.week(new Date())[0];
  let period={startDate:rules.dateKey(first),endDate:rules.dateKey(views.offset(first,111))};
  try{
    const saved=localStorage.getItem(key);
    if(saved!==null){draft=rules.list(JSON.parse(saved));example=false;}
    if(localStorage.getItem('estudiemos_theme')==='light')document.documentElement.dataset.theme='light';
    const savedPeriod=JSON.parse(localStorage.getItem(periodKey)||'null');
    if(savedPeriod&&rules.date(savedPeriod.startDate)&&rules.date(savedPeriod.endDate)&&savedPeriod.startDate<=savedPeriod.endDate)period=savedPeriod;
  }catch(_){}
  // A prefetched page can keep the previous markup across a deployment.
  if(fromControl)fromControl.value=period.startDate;
  if(untilControl)untilControl.value=period.endDate;
  function element(tag,text,style){
    const node=document.createElement(tag);
    if(text)node.textContent=text;
    if(style)node.className=style;
    return node;
  }
  function save(){
    try{localStorage.setItem(key,JSON.stringify(draft));return true;}catch(_){return false;}
  }
  function render(message=''){
    const items=example?views.example:draft;
    q('[data-planner-mode]').textContent=example?'Semana de ejemplo':'Mi horario';
    q('[data-planner-start]').hidden=!example;
    q('[data-planner-start]').textContent=draft?'Volver a mi semana':'Usar este ejemplo';
    q('[data-planner-blank]').hidden=!example||draft!==null;
    q('[data-planner-example]').hidden=example;
    const hasSchedule=!example&&items.length>0;
    q('[data-planner-export]').hidden=!hasSchedule;
    const dates=q('[data-planner-period]');
    if(dates)dates.hidden=!hasSchedule;
    if(q('[data-planner-agenda]'))q('[data-planner-agenda]').hidden=!hasSchedule;
    status.textContent=message||(example?'Ejemplo sin guardar.':items.length?'Guardado en este navegador.':'Elegí un día para agregar tu primer horario.');
    grid.replaceChildren(...views.days.map(day=>{
      const cell=element('section'), list=element('ul');
      const heading=element('h2',views.names[day]);
      if(!example){
        const add=element('button','+','planner-day-add');
        add.type='button';add.dataset.addDay=String(day);
        add.title='Agregar horario · '+views.names[day];
        add.setAttribute('aria-label',add.title);
        heading.append(add);
      }
      cell.append(heading);
      for(const item of rules.forDay(items,day)){
        const entry=element('li');
        const block=element(example?'div':'button','','study-event tone-'+item.color);
        if(!example){
          block.type='button';block.dataset.plannerItem=item.id;block.dataset.day=String(day);
          block.setAttribute('aria-label','Editar '+item.title+' · '+views.names[day]+' '+item.start);
        }
        block.append(element('strong',item.title),element('span',item.start+'–'+item.end+(item.place?' · '+item.place:'')));
        entry.append(block);list.append(entry);
      }
      cell.append(list.children.length?list:element('p','Sin horarios'));
      return cell;
    }));
    if(q('[data-planner-analysis]')){
      const result=views.summary(items);
      q('[data-planner-hours]').textContent=views.duration(result.minutes);
      q('[data-planner-days]').textContent=String(result.days);
      q('[data-planner-overlap]').textContent=result.overlap?views.duration(result.overlap):'Sin cruces';
      q('[data-planner-summary-label]').textContent=example?'Carga del ejemplo':'Tu carga semanal';
      q('[data-planner-analysis-description]').textContent=example
        ?'El lunes reúne dos horas de clase y una de repaso. En total, el ejemplo reserva once horas en cinco días. Cambiá las actividades para comparar tus propias comisiones sin tocar tu agenda de Estudiemos.'
        :result.activities?'Tus '+result.activities+' actividades reservan '+views.duration(result.minutes)+' por semana en '+result.days+' '+(result.days===1?'día':'días')+'. Este cálculo no modifica tu agenda de Estudiemos.':'Tu horario está en blanco. La carga se calcula con las actividades que agregues, sin modificar tu agenda de Estudiemos.';
      q('[data-planner-analysis]').replaceChildren(...result.rows.map(row=>{
        const line=element('tr');
        const label=element('th',views.names[row.day]);label.scope='row';
        line.append(label,element('td',row.count?views.duration(row.minutes):'Sin horarios'),element('td',row.overlap?views.duration(row.overlap):'-'));
        return line;
      }));
      const conflicts=q('[data-planner-conflicts]');
      const warning=q('[data-planner-warning]');
      if(warning)warning.hidden=!result.conflicts.length;
      conflicts.replaceChildren(...result.conflicts.slice(0,8).map(row=>element('li',views.names[row.day]+' '+row.start+'–'+row.end+': '+row.titles.join(' y '))));
      q('[data-planner-conflict-label]').textContent=result.conflicts.length?'Revisá '+result.conflicts.length+' '+(result.conflicts.length===1?'cruce de horarios':'cruces de horarios')+(result.conflicts.length>8?'. Se muestran los primeros ocho.':'.'):(items.length?'No hay superposiciones en esta semana.':'Agregá horarios para calcular tu semana.');
    }
  }
  function personal(copy=false){
    if(!draft)draft=copy?rules.list(views.example):[];
    example=false;
    render(save()?'':'No se pudo guardar en este navegador. Podés exportar el horario antes de salir.');
  }
  function open(item,day=1,copy=false){
    editing=copy?'':item?.id||'';
    error.textContent='';
    form.reset();
    q('#planner-editor-title').textContent=editing?'Editar horario':'Agregar horario';
    q('[data-planner-remove]').hidden=!editing;
    for(const input of form.querySelectorAll('[name="day"]'))input.checked=(item?.days||[day]).includes(Number(input.value));
    if(item){
      for(const field of ['title','start','end','place','color'])form.elements[field].value=item[field];
    }
    editor.showModal();
    form.elements.title.focus();
  }
  form.addEventListener('submit',event=>{
    event.preventDefault();
    const data=new FormData(form);
    const next=rules.normalize({id:editing||crypto.randomUUID(),title:data.get('title'),days:data.getAll('day').map(Number),
      start:data.get('start'),end:data.get('end'),place:data.get('place'),color:data.get('color')});
    if(!next){error.textContent='Elegí al menos un día y una hora de fin posterior al inicio.';return;}
    if(!editing&&(draft?.length||0)>=rules.MAX_ITEMS){error.textContent='Tu semana admite hasta '+rules.MAX_ITEMS+' horarios.';return;}
    const current=draft||[];
    const overlaps=rules.overlaps(current,next);
    draft=rules.list([...current.filter(item=>item.id!==editing),next]);
    example=false;
    editor.close();
    const saved=save();
    render(!saved?'No se pudo guardar en este navegador. Podés exportar el horario antes de salir.':overlaps.length?'Guardado. Se superpone con '+overlaps.map(item=>item.title).join(', ')+'.':'Horario guardado.');
    q('[data-planner-add]').focus();
  });
  q('[data-planner-add]').addEventListener('click',()=>open());
  q('[data-planner-course]').addEventListener('click',()=>open(views.example[2],2,true));
  q('[data-planner-close]').addEventListener('click',()=>editor.close());
  q('[data-planner-start]').addEventListener('click',()=>{personal(true);q('[data-planner-add]').focus();});
  q('[data-planner-blank]').addEventListener('click',()=>{personal();q('[data-planner-add]').focus();});
  q('[data-planner-example]').addEventListener('click',()=>{example=true;render();q('[data-planner-start]').focus();});
  q('[data-planner-remove]').addEventListener('click',()=>{
    if(!editing||!draft)return;
    draft=draft.filter(item=>item.id!==editing);editor.close();
    render(save()?'Horario quitado.':'No se pudo guardar el cambio en este navegador.');
    q('[data-planner-add]').focus();
  });
  function chosenPeriod(){
    if(example||!draft?.length)return null;
    const startDate=fromControl?fromControl.value:period.startDate,endDate=untilControl?untilControl.value:period.endDate;
    if(!rules.date(startDate)||!rules.date(endDate)||startDate>endDate){
      periodError.textContent='Elegí fechas válidas y una fecha de fin igual o posterior al inicio.';
      untilControl?.focus();return;
    }
    period={startDate,endDate};
    periodError.textContent='';
    return period;
  }
  q('[data-planner-agenda]')?.addEventListener('click',()=>{
    if(!chosenPeriod())return;
    try{
      if(!save())throw new Error();
      localStorage.setItem(periodKey,JSON.stringify(period));
    }catch(_){status.textContent='No pudimos guardar el borrador. Todavía podés exportarlo como .ics.';return;}
    location.assign('/?importarHorario=1');
  });
  q('[data-planner-export]').addEventListener('click',()=>{
    if(!chosenPeriod())return;
    const {startDate,endDate}=period;
    try{localStorage.setItem(periodKey,JSON.stringify(period));}catch(_){}
    const calendar=views.ics(draft,new Date(),()=>crypto.randomUUID(),period);
    if(!calendar.includes('BEGIN:VEVENT')){periodError.textContent='No hay clases en ese período. Revisá las fechas y los días elegidos.';return;}
    const url=URL.createObjectURL(new Blob([calendar],{type:'text/calendar;charset=utf-8'}));
    const link=element('a');link.href=url;link.download='estudiemos-semana.ics';document.body.append(link);
    link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),1500);
    status.textContent='Exportamos tus horarios desde '+startDate+' hasta '+endDate+'. El archivo no mantiene una sincronización automática.';
  });
  q('[data-planner-print]')?.addEventListener('click',()=>window.print());
  grid.addEventListener('click',event=>{
    const add=event.target.closest('[data-add-day]');
    if(add)return open(null,Number(add.dataset.addDay));
    const entry=event.target.closest('[data-planner-item]');
    const item=entry&&draft?.find(row=>row.id===entry.dataset.plannerItem);
    if(item)open(item,Number(entry.dataset.day));
  });
  q('[data-planner-add]').hidden=false;
  q('[data-planner-course]').hidden=false;
  q('[data-planner-tools]').hidden=false;
  const print=q('[data-planner-print]');
  if(print)print.hidden=typeof window.print!=='function'||!!window.EstudiemosAndroid;
  render();
})();
