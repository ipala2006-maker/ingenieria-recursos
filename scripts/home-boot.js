(function(){
  const storage=window.EstudiemosHomeLayout,board=window.EstudiemosHomeBoard,body=document.body,root=document.documentElement;
  if(!storage||!board||!body.classList.contains('workspace-home'))return;
  const mobile=matchMedia('(max-width:700px), (min-width:701px) and (max-width:900px) and (max-height:899px)');
  const keys=['focus','progress','assistant','shortcuts','workspace','calendar','inbox','classes'];
  const available=key=>key!=='shortcuts'&&(window.EstudiemosRelease?.homeSpaceEnabled?.(key) ?? (key==='assistant'?window.EstudiemosRelease?.enabled?.('ai')===true:key==='workspace'?window.EstudiemosRelease?.enabled?.('driveWorkspace')===true:true));
  const style=document.createElement('style');style.id='homeInitialGeometry';
  document.head.appendChild(style);root.classList.add('home-starting');body.classList.add('home-resizable');
  function apply(){
    const saved=storage.read(),visible={};
    body.dataset.homeDensity=saved.density==='compact'?'compact':'comfortable';
    for(const key of keys)visible[key]=available(key)
      &&(key==='classes'?saved.visible?.[key]===true:saved.visible?.[key]!==false);
    body.classList.toggle('home-board',!mobile.matches);
    if(mobile.matches){
      style.textContent=keys.filter(key=>!visible[key]).map(key=>`html.home-starting body.workspace-home [data-home-space="${key}"]{display:none!important}`).join('\n');
      return;
    }
    const framed=root.classList.contains('workspace-frame'),compact=matchMedia('(max-width:900px), (hover:none) and (pointer:coarse)').matches;
    const rail=framed&&!compact?parseFloat(getComputedStyle(root).getPropertyValue('--workspace-rail-width'))||232:0;
    const caption=framed&&root.classList.contains('has-window-controls-overlay')?(parseFloat(getComputedStyle(root).getPropertyValue('--workspace-caption-height'))||32):0;
    const headerOffset=framed?92:54;
    const bottom=framed&&compact?(parseFloat(getComputedStyle(body).paddingBottom)||88):0;
    const width=Math.max(1,framed?Math.min(1400,innerWidth-rail-(compact?24:64)):Math.min(1800,innerWidth-24)),height=Math.max(1,innerHeight-(framed?compact?64:0:57)-caption-headerOffset-10-bottom);
    const layout=board.freeLayout(saved.placement,board.sanitize(saved.tree),width,height,visible);
    style.textContent=keys.map(key=>{
      const selector=`html.home-starting body.workspace-home [data-home-space="${key}"]`;
      if(!visible[key])return selector+'{display:none!important}';
      const r=layout.boxes[key];
      return r?`${selector}{${key==='classes'?'display:flex!important;':''}left:${r.x}px;top:${r.y+headerOffset}px;width:${r.w}px;height:${r.h}px}`:'';
    }).join('\n');
  }
  apply();window.addEventListener('resize',apply);
  window.EstudiemosHomeBoot=Object.freeze({release(){window.removeEventListener('resize',apply);style.remove();root.classList.remove('home-starting');}});
})();
