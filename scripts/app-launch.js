(function(){
  const root=document.documentElement;
  const type=performance.getEntriesByType('navigation')[0]?.type;
  if(type==='back_forward'||document.referrer.startsWith(location.origin+'/')||window.top!==window.self)return;
  try{
    if(sessionStorage.getItem('estudiemos_launch_seen'))return;
    sessionStorage.setItem('estudiemos_launch_seen','1');
  }catch(_){}
  root.dataset.appLaunch='loading';
  const listeners=new AbortController();
  const options={signal:listeners.signal};
  const deadline=setTimeout(finish,1200);
  function clear(){delete root.dataset.appLaunch;}
  function finish(){
    clearTimeout(deadline);listeners.abort();
    if(document.hidden||matchMedia('(prefers-reduced-motion:reduce)').matches){clear();return;}
    root.dataset.appLaunch='leaving';setTimeout(clear,160);
  }
  window.addEventListener('estudiemos:navigation-ready',finish,options);
  document.addEventListener('DOMContentLoaded',finish,options);
  window.addEventListener('pagehide',()=>{finish();clear();},{...options,once:true});
  // Don't cover a deep-linked dialog or an interaction on an already usable page.
  for(const name of ['pointerdown','keydown','focusin'])document.addEventListener(name,finish,{...options,capture:true,passive:true});
})();
