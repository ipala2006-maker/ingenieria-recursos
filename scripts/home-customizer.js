(function(){
  const dialog=document.querySelector('[data-home-customizer]'),trigger=document.querySelector('[data-home-customize]'),page=document.querySelector('.workspace-page'),board=window.EstudiemosHomeBoard;
  if(!dialog||!trigger||!page||!board)return;
  const layoutStorage=window.EstudiemosHomeLayout,KEY=layoutStorage.key,spaces=[['focus','Pomodoro',240],['progress','Tu progreso',300],['assistant','Organizador IA',260],['shortcuts','Accesos rápidos',64],['workspace','Mi espacio',280],['calendar','Calendario',340],['inbox','Inbox',280]];
  const mobile=matchMedia('(max-width:700px), (min-width:701px) and (max-width:900px) and (max-height:899px)');
  spaces.push(['classes','Cátedras',240]);
  const canResize=key=>!mobile.matches||['focus','progress','assistant','classes'].includes(key);
  const available=key=>key!=='shortcuts'&&(window.EstudiemosRelease?.homeSpaceEnabled?.(key) ?? (key==='assistant'?window.EstudiemosRelease?.enabled('ai')===true:key==='workspace'?window.EstudiemosRelease?.enabled('driveWorkspace')===true:true));
  const effectiveVisibility=visible=>Object.fromEntries(spaces.map(([key])=>[key,available(key)&&visible[key]!==false]));
  const reduced=matchMedia('(prefers-reduced-motion:reduce)'),nodes=new Map(spaces.map(([key])=>[key,document.querySelector(`[data-home-space="${key}"]`)])),list=dialog.querySelector('[data-home-customizer-spaces]');
  let editing=false,gesture=null,frame=0,lastLayout=null,undoValue=null,armed=null;
  const animations=new WeakMap();
  const headerOffset=()=>document.documentElement.classList.contains('workspace-frame')?92:54;
  const clone=value=>JSON.parse(JSON.stringify(value));
  const clamp=(n,min,max,fallback)=>Number.isFinite(Number(n))&&n!=null?Math.max(min,Math.min(max,Number(n))):fallback;
  document.body.classList.add('home-resizable');
  function refreshOptions(){
    const availableSpaces=spaces.filter(([key])=>available(key)),signature=availableSpaces.map(([key])=>key).join(',');
    if(list.dataset.availableSpaces===signature)return;
    list.dataset.availableSpaces=signature;
    list.innerHTML=availableSpaces.map(([key,label,min])=>`<div class="home-customizer__item"><label class="home-customizer__space"><strong>${label}</strong><input type="checkbox" value="${key}" aria-label="Mostrar ${label}"></label>${key==='shortcuts'?'':`<div class="home-customizer__dimensions" data-dimensions="${key}"><label>Alto<input type="range" min="${min}" max="720" step="1" data-height="${key}" aria-label="Alto de ${label}"><output data-size-label="${key}"></output></label></div><details class="home-customizer__precision" data-position="${key}"><summary>Posici\u00f3n y tama\u00f1o</summary><div class="home-customizer__position">${[['x','Horizontal'],['y','Vertical'],['w','Ancho'],['h','Alto']].map(([field,name])=>`<label>${name}<input type="number" min="0" step="1" data-box="${key}" data-field="${field}" aria-label="${name} de ${label}"></label>`).join('')}</div></details>`}</div>`).join('');
  }
  refreshOptions();
  function button(className,text,label){const b=document.createElement('button');b.type='button';b.className=className;b.textContent=text;b.hidden=true;if(label){b.title=label;b.setAttribute('aria-label',label);}trigger.after(b);return b;}
  const done=button('home-layout-done','Listo'),manage=button('home-layout-manage','Herramientas'),undo=button('home-layout-undo','↶','Deshacer último ajuste');
  const toolbar=document.createElement('div');toolbar.className='home-layout-toolbar';toolbar.hidden=true;toolbar.setAttribute('role','group');toolbar.setAttribute('aria-label','Editar distribución');trigger.after(toolbar);toolbar.append(undo,manage,done);
  function placeToolbar(){
    const floating=mobile.matches&&editing;toolbar.classList.toggle('home-layout-toolbar--mobile',floating);
    if(floating){const nav=page.querySelector('[data-home-navigation]');if(nav&&nav.previousElementSibling!==toolbar)nav.before(toolbar);else if(!nav&&toolbar.parentElement!==page)page.append(toolbar);}
    else if(toolbar.parentElement!==trigger.parentElement)trigger.after(toolbar);
  }
  const overlay=document.createElement('div');overlay.className='home-board-guides';overlay.setAttribute('aria-hidden','true');page.appendChild(overlay);
  const status=document.createElement('div');status.className='home-layout-status';status.setAttribute('role','status');status.setAttribute('aria-live','polite');page.appendChild(status);
  const dialogStatus=document.createElement('p');dialogStatus.className='home-layout-dialog-status';dialogStatus.setAttribute('role','status');dialog.querySelector('footer').before(dialogStatus);
  function announce(text=''){status.textContent=dialog.open?'':text;dialogStatus.textContent=dialog.open?text:'';}
  function read(){
    const saved=layoutStorage.read();
    const visible={},sizes={};for(const [key,,min] of spaces){visible[key]=key==='classes'?saved.visible?.[key]===true:saved.visible?.[key]!==false;sizes[key]={mobileHeight:clamp(saved.sizes?.[key]?.mobileHeight,min,720,min)};}
    return {version:5,preset:saved.preset==='light'?'light':'custom',density:saved.density==='compact'?'compact':'comfortable',visible,sizes,tree:board.sanitize(saved.tree),placement:saved.placement||null};
  }
  function store(value){layoutStorage.write(value);window.dispatchEvent(new CustomEvent('estudiemos:home-customized',{detail:value}));}
  function save(value,before=read()){undoValue=clone(before);undo.disabled=false;store(value);}
  function prepare(value=read()){if(lastLayout)value.placement=board.remember(lastLayout,value.placement,value.tree);return value;}
  function moveBox(node,r,animate,old){
    const changed=Math.abs(parseFloat(node.style.left)-r.x)>.1||Math.abs(parseFloat(node.style.top)-(r.y+headerOffset()))>.1||Math.abs(parseFloat(node.style.width)-r.w)>.1||Math.abs(parseFloat(node.style.height)-r.h)>.1||!node.style.width;
    if(!changed&&!animate)return;
    if(changed||animate){animations.get(node)?.cancel();animations.delete(node);}
    Object.assign(node.style,{left:`${r.x}px`,top:`${r.y+headerOffset()}px`,width:`${r.w}px`,height:`${r.h}px`});
    if(node.dataset.homeSpace==='focus')node.dataset.boardStacked=String(r.w<340&&r.h>=360);
    if(animate&&!reduced.matches&&(changed||!old)){
      const next=node.getBoundingClientRect(),from=old?{transform:`translate(${old.x-next.x}px,${old.y-next.y}px) scale(${old.width/next.width},${old.height/next.height})`}:{opacity:0,transform:'translateY(5px) scale(.99)'};
      const animation=node.animate([from,{opacity:1,transform:'none'}],{duration:280,easing:'cubic-bezier(.22,1,.36,1)'});animations.set(node,animation);
      animation.onfinish=()=>{if(animations.get(node)===animation)animations.delete(node);};
    }
  }
  function apply(value=read(),animate=false){
    const previous=new Map(animate?[...nodes].filter(([,node])=>node&&!node.classList.contains('home-space-disabled')&&node.getClientRects().length).map(([key,node])=>[key,node.getBoundingClientRect()]):[]);
    document.body.dataset.homeDensity=value.density;document.body.classList.toggle('home-board',!mobile.matches);
    const visible=effectiveVisibility(value.visible);
    for(const [key,node] of nodes){if(!node)continue;node.classList.toggle('home-space-disabled',!visible[key]);node.setAttribute('aria-hidden',String(!visible[key]));
      if(key==='shortcuts')continue;
      if(mobile.matches){for(const prop of ['left','top','width','height'])node.style.removeProperty(prop);node.style.setProperty('--home-tool-height',`${value.sizes[key].mobileHeight}px`);delete node.dataset.boardCompact;delete node.dataset.boardStacked;}
    }
    document.body.dataset.homeToolCount=String(['focus','progress','assistant','classes'].filter(k=>visible[k]).length);
    if(mobile.matches){lastLayout=null;return;}
    lastLayout=board.freeLayout(value.placement,value.tree,page.clientWidth,Math.max(1,page.clientHeight-headerOffset()-10),visible);
    for(const [key,r] of Object.entries(lastLayout.boxes)){const node=nodes.get(key);moveBox(node,r,animate,previous.get(key));node.dataset.boardCompact=r.h<280?'true':'false';}
  }
  function form(value=read()){
    refreshOptions();
    for(const [key] of spaces){
      const toggle=list.querySelector(`input[value="${key}"]`);if(!toggle)continue;toggle.checked=value.visible[key];const input=list.querySelector(`[data-height="${key}"]`);if(!input)continue;
      input.value=value.sizes[key].mobileHeight;list.querySelector(`[data-size-label="${key}"]`).textContent=`${input.value} px`;
      list.querySelector(`[data-dimensions="${key}"]`).hidden=!mobile.matches||!canResize(key)||!value.visible[key];list.querySelector(`[data-position="${key}"]`).hidden=mobile.matches||!value.visible[key];
      const box=lastLayout?.boxes[key];if(box)for(const field of ['x','y','w','h'])list.querySelector(`[data-box="${key}"][data-field="${field}"]`).value=Math.round(box[field]);
    }
    dialog.querySelector(`[name="homeDensity"][value="${value.density}"]`).checked=true;
  }
  function select(key){armed=key;for(const [k,node] of nodes){node?.classList.toggle('home-tool-selected',k===key);node?.querySelector('[data-home-move]')?.setAttribute('aria-pressed',String(k===key));}}
  function findSwapTarget(key,pointer){
    if(!pointer||mobile.matches)return null;
    let best=null;
    for(const [other,node] of nodes){
      if(other===key||other==='shortcuts'||!node||node.classList.contains('home-space-disabled'))continue;
      const handle=node.querySelector('[data-home-move]');
      if(!handle||handle.hidden)continue;
      const r=handle.getBoundingClientRect(),pad=10;
      if(pointer.x<r.left-pad||pointer.x>r.right+pad||pointer.y<r.top-pad||pointer.y>r.bottom+pad)continue;
      const score=Math.hypot(pointer.x-(r.left+r.width/2),pointer.y-(r.top+r.height/2));
      if(!best||score<best.score)best={key:other,score};
    }
    return best?.key||null;
  }
  function markSwapTarget(target,key){
    for(const [other,node] of nodes){
      if(!node)continue;
      node.classList.toggle('home-swap-target',other===target);
      node.classList.toggle('home-swap-source',Boolean(target)&&other===key);
    }
  }
  function setEditing(on){
    if(gesture)finish({pointerId:gesture.id,type:'pointercancel'});
    editing=on;select(null);announce();document.body.classList.toggle('home-layout-editing',on);toolbar.hidden=!on;done.hidden=!on;manage.hidden=!on;undo.hidden=!on;undo.disabled=!undoValue;trigger.setAttribute('aria-pressed',String(on));
    placeToolbar();
    for(const [key,node] of nodes)if(key!=='shortcuts'&&node){node.querySelectorAll('.home-resize-handle').forEach(handle=>{handle.hidden=!on||!canResize(key)||(mobile.matches&&handle.dataset.edge!=='se');});node.querySelector('[data-home-move]').hidden=!on||mobile.matches;node.querySelector('.home-tool-editbar').hidden=!on;}apply();
    window.dispatchEvent(new CustomEvent('estudiemos:home-editing'));
  }
  function begin(event,kind,key){
    if(event.button!==0||!event.isPrimary||!editing||!canResize(key)||(mobile.matches&&kind==='move'))return;event.preventDefault();announce();
    const start=read(),value=prepare(clone(start)),node=nodes.get(key);animations.get(node)?.cancel();animations.delete(node);
    gesture={kind,key,mobile:mobile.matches,width:innerWidth,height:innerHeight,edge:event.currentTarget.dataset.edge||'se',value,start,x:event.clientX,y:event.clientY,id:event.pointerId,target:event.currentTarget,rect:node.getBoundingClientRect(),layout:lastLayout};
    event.currentTarget.setPointerCapture(event.pointerId);document.body.classList.add('home-board-dragging');node.classList.add(kind==='move'?'home-tool-moving':'is-resizing');
  }
  function change(event){if(!gesture||gesture.id!==event.pointerId)return;gesture.pointer={x:event.clientX,y:event.clientY,snap:!event.altKey};cancelAnimationFrame(frame);frame=requestAnimationFrame(updateGesture);}
  function updateGesture(){
    if(!gesture?.pointer)return;const g=gesture,p=g.pointer;
    if(g.mobile){g.value.sizes[g.key].mobileHeight=clamp(g.rect.height+p.y-g.y,spaces.find(s=>s[0]===g.key)[2],720,300);apply(g.value);return;}
    const l=g.layout,swapTarget=g.kind==='move'?findSwapTarget(g.key,p):null;
    g.swapTarget=swapTarget;markSwapTarget(swapTarget,g.key);
    if(swapTarget){
      const box={...l.boxes[swapTarget]};g.result={box,valid:true,guides:[]};
      moveBox(nodes.get(g.key),box,false);nodes.get(g.key).classList.remove('home-placement-blocked');overlay.replaceChildren();return;
    }
    const delta={x:p.x-g.x,y:p.y-g.y},result=g.kind==='resize'?board.resizeProposal(l.boxes[g.key],delta,l.boxes,g.key,l.width,l.height,p.snap,g.edge):board.proposal(l.boxes[g.key],delta,g.kind,l.boxes,g.key,l.width,l.height,p.snap,g.edge);
    g.result=result;moveBox(nodes.get(g.key),result.box,false);nodes.get(g.key).classList.toggle('home-placement-blocked',!result.valid);overlay.replaceChildren();
    for(const guide of result.guides){const line=document.createElement('i');line.className=`home-align-guide home-align-guide--${guide.axis}`;line.style[guide.axis==='x'?'left':'top']=`${guide.position+(guide.axis==='y'?headerOffset():0)}px`;overlay.appendChild(line);}
  }
  function cleanup(g){
    if(g.target.hasPointerCapture(g.id))g.target.releasePointerCapture(g.id);
    document.body.classList.remove('home-board-dragging');overlay.replaceChildren();for(const node of nodes.values())node?.classList.remove('is-resizing','home-tool-moving','home-placement-blocked','home-swap-target','home-swap-source');
  }
  function finish(event){
    if(!gesture||gesture.id!==event.pointerId)return;
    cancelAnimationFrame(frame);
    // A cancelled or rotated touch must never commit geometry from the old screen.
    const cancelled=event.type!=='pointerup'||gesture.mobile!==mobile.matches||gesture.width!==innerWidth||gesture.height!==innerHeight;
    if(!cancelled){
      gesture.pointer={x:event.clientX,y:event.clientY,snap:!event.altKey};
      updateGesture();
    }
    const g=gesture;gesture=null;cleanup(g);
    if(cancelled){apply(g.start,true);return;}
    const distance=g.pointer?Math.hypot(g.pointer.x-g.x,g.pointer.y-g.y):0;
    if(g.kind==='move'&&distance<4){select(armed===g.key?null:g.key);apply(g.start);return;}
    select(null);
    if(!mobile.matches&&g.kind==='move'&&g.swapTarget){
      const sourceBox={...g.layout.boxes[g.key]},targetBox={...g.layout.boxes[g.swapTarget]};
      g.value.placement.boxes[g.key]=targetBox;g.value.placement.boxes[g.swapTarget]=sourceBox;
      apply(g.value,true);save(g.value,g.start);announce('Herramientas intercambiadas.');return;
    }
    if(!mobile.matches){if(!g.result?.valid){apply(g.start,true);if(g.result)announce('No hay espacio ahí. El resto de las herramientas no se movió.');return;}g.value.placement.boxes[g.key]=g.result.box;}
    apply(g.value);save(g.value,g.start);
  }
  function wire(b){b.addEventListener('pointermove',change);for(const type of ['pointerup','pointercancel','lostpointercapture'])b.addEventListener(type,finish);}
  function cancelGesture(){if(gesture)finish({pointerId:gesture.id,type:'pointercancel'});}
  function commitProposal(key,delta,kind,edge='se'){
    const before=read(),value=prepare(clone(before)),l=lastLayout,r=kind==='resize'?board.resizeProposal(l.boxes[key],delta,l.boxes,key,l.width,l.height,false,edge):board.proposal(l.boxes[key],delta,kind,l.boxes,key,l.width,l.height,false,edge);
    if(!r.valid){announce('No hay espacio para ese ajuste.');return false;}
    if(['x','y','w','h'].every(field=>Math.abs(r.box[field]-l.boxes[key][field])<.1))return false;
    value.placement.boxes[key]=r.box;apply(value,true);save(value,before);announce();return true;
  }
  for(const [key,label] of spaces){const node=nodes.get(key);if(!node||key==='shortcuts')continue;
    for(const [edge,name] of [['n','borde superior'],['e','borde derecho'],['s','borde inferior'],['w','borde izquierdo'],['nw','esquina superior izquierda'],['ne','esquina superior derecha'],['sw','esquina inferior izquierda'],['se','esquina inferior derecha']]){
      const handle=document.createElement('button');handle.type='button';handle.className='home-resize-handle';handle.dataset.edge=edge;handle.dataset.homeEdge=key;if(edge==='se')handle.dataset.homeResize=key;
      handle.hidden=true;handle.title=`Ajustar ${name} de ${label}`;handle.setAttribute('aria-label',edge==='se'?`Cambiar tamaño de ${label}`:handle.title);node.appendChild(handle);wire(handle);
      handle.addEventListener('pointerdown',e=>begin(e,'resize',key));
      handle.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key))return;e.preventDefault();const d=e.shiftKey?1:8;if(mobile.matches){const value=read();value.sizes[key].mobileHeight=clamp(value.sizes[key].mobileHeight+(['ArrowUp','ArrowLeft'].includes(e.key)?-d:d),spaces.find(s=>s[0]===key)[2],720,300);apply(value);save(value);}else commitProposal(key,{x:e.key==='ArrowLeft'?-d:e.key==='ArrowRight'?d:0,y:e.key==='ArrowUp'?-d:e.key==='ArrowDown'?d:0},'resize',edge);});
    }
    const chrome=document.createElement('div');chrome.className='home-tool-editbar';chrome.hidden=true;chrome.setAttribute('role','group');chrome.setAttribute('aria-label',`Editar ${label}`);node.appendChild(chrome);
    const move=document.createElement('button');move.type='button';move.className='home-move-handle';move.dataset.homeMove=key;move.hidden=true;move.title=`Mover ${label}. Arrastrar o seleccionar y tocar un espacio vacío`;move.setAttribute('aria-label',`Mover ${label}`);move.setAttribute('aria-pressed','false');move.innerHTML='<span aria-hidden="true">⠿</span>';chrome.appendChild(move);wire(move);move.addEventListener('pointerdown',e=>begin(e,'move',key));
    const remove=document.createElement('button');remove.type='button';remove.className='home-remove-tool';remove.dataset.homeRemove=key;remove.title=`Quitar ${label} del inicio`;remove.setAttribute('aria-label',remove.title);remove.innerHTML='<img src="./assets/icons/x.svg" width="16" height="16" alt="">';chrome.appendChild(remove);
    remove.addEventListener('click',()=>{cancelGesture();select(null);setVisible(key,false);announce(`${label} se quitó del inicio. Tus datos se conservan.`);undo.focus({preventScroll:true});});
    move.addEventListener('click',e=>{if(e.detail===0)select(armed===key?null:key);});
    move.addEventListener('keydown',e=>{if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)||!lastLayout)return;e.preventDefault();const d=e.shiftKey?1:8;commitProposal(key,{x:e.key==='ArrowLeft'?-d:e.key==='ArrowRight'?d:0,y:e.key==='ArrowUp'?-d:e.key==='ArrowDown'?d:0},'move');});
  }
  page.addEventListener('click',e=>{
    if(!editing||!armed||mobile.matches||gesture||e.target.closest('button, input, dialog, [data-home-space]'))return;
    const r=page.getBoundingClientRect(),b=lastLayout.boxes[armed];if(commitProposal(armed,{x:e.clientX-r.x-b.w/2-b.x,y:e.clientY-r.y-headerOffset()-b.h/2-b.y},'move'))select(null);
  });
  trigger.addEventListener('click',()=>setEditing(!editing));done.addEventListener('click',()=>setEditing(false));manage.addEventListener('click',openManager);
  undo.addEventListener('click',()=>{if(!undoValue)return;const value=undoValue;undoValue=null;undo.disabled=true;select(null);apply(value,true);store(value);announce('Ajuste deshecho.');});
  dialog.querySelector('[data-home-customizer-edit]').addEventListener('click',()=>{dialog.close();setEditing(true);window.dispatchEvent(new CustomEvent('estudiemos:home-navigate',{detail:{view:'overview'}}));});
  function setVisible(key,on){
    if(!available(key)||!nodes.get(key))return false;
    const before=read(),value=on&&before.preset==='light'&&!before.placement?clone(before):prepare(clone(before));
    if(value.visible[key]===on)return true;
    let adapted=false;
    const stored=value.placement,desktop=mobile.matches?null:lastLayout||(stored?.width>0&&stored?.height>0?board.freeLayout(stored,value.tree,stored.width,stored.height,effectiveVisibility(before.visible)):null);
    if(on&&desktop&&key!=='shortcuts'){
      value.placement=board.remember(desktop,value.placement,value.tree);
      const result=board.addTool(key,value.placement.boxes[key],desktop.boxes,desktop.width,desktop.height);
      if(!result)return false;
      Object.assign(value.placement.boxes,result.boxes);adapted=result.mode!=='space';
    }
    value.visible[key]=on;
    apply(value,true);save(value,before);form(value);
    if(adapted)announce('Herramienta agregada. Ajustamos el espacio disponible.');
    return true;
  }
  function openManager(){form();if(!window.EstudiemosScreens?.open(dialog,'tools',()=>dialog.close())&&!dialog.open)dialog.showModal();}
  // The screen controller can restore the existing view as soon as the manager is exposed.
  document.addEventListener('click',event=>{
    if(event.target.closest('[data-home-tools-open]'))openManager();
  });
  window.EstudiemosHomeCustomizer=Object.freeze({open:openManager,show(key){const shown=setVisible(key,true);if(!shown)openManager();return shown;}});
  list.addEventListener('input',e=>{
    if(e.target.dataset.box)return;
    if(e.target.type==='checkbox'){setVisible(e.target.value,e.target.checked);return;}
    const before=read(),value=prepare(clone(before));
    if(e.target.dataset.height)value.sizes[e.target.dataset.height].mobileHeight=Number(e.target.value);
    apply(value,true);save(value,before);form(value);
  });
  function changeBox(e){
    const key=e.target.dataset.box,field=e.target.dataset.field;if(!key||!lastLayout)return;const b=lastLayout.boxes[key],n=Number(e.target.value);if(!Number.isFinite(n)||e.target.value===''){form();return;}
    if(Math.abs(n-b[field])<.51)return;
    commitProposal(key,{x:['x','w'].includes(field)?n-b[field]:0,y:['y','h'].includes(field)?n-b[field]:0},['x','y'].includes(field)?'move':'resize');form();
  }
  list.addEventListener('change',changeBox);
  list.addEventListener('focusout',changeBox);
  dialog.querySelectorAll('[name="homeDensity"]').forEach(input=>input.addEventListener('change',()=>{const value=read();value.density=input.value;apply(value);save(value);}));
  dialog.querySelector('[data-home-customizer-reset]').addEventListener('click',()=>{const value=read();value.placement=null;value.tree=board.defaults();value.density='comfortable';spaces.filter(([k])=>available(k)).forEach(([k,,min])=>{value.visible[k]=true;value.sizes[k].mobileHeight=min;});apply(value,true);save(value);form(value);});
  dialog.addEventListener('click',e=>{if(e.target===dialog&&!window.EstudiemosScreens?.isActive(dialog))dialog.close();});
  function restoreRemote(){if(!gesture){undoValue=null;undo.disabled=true;select(null);apply(undefined,true);}}
  window.addEventListener('storage',e=>{if(e.key===KEY)restoreRemote();});window.addEventListener('estudiemos:cloud-restored',restoreRemote);
  document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!dialog.open){if(gesture)finish({pointerId:gesture.id,type:'pointercancel'});if(armed)select(null);else setEditing(false);}});
  mobile.addEventListener('change',()=>{cancelGesture();setEditing(editing);if(dialog.open)form();});
  window.addEventListener('resize',cancelGesture);
  window.addEventListener('blur',cancelGesture);
  window.addEventListener('pagehide',cancelGesture);
  window.addEventListener('estudiemos:home-view',placeToolbar);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)cancelGesture();});
  new ResizeObserver(()=>{cancelAnimationFrame(frame);frame=requestAnimationFrame(()=>{if(!gesture)apply();});}).observe(page);apply();
  window.EstudiemosHomeBoot?.release();
})();
