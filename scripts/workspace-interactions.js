(function () {
  const groups = '.friends-tabs,.friends-views,.classroom-tabs,.classroom-settings-tabs,.calendar-reader__tabs,.dashboard-calendar__views,.workspace-view-toggle,.study-chart-modes';
  const selected = '[aria-selected="true"],[aria-pressed="true"]';
  function initialize() {
    if (!document.documentElement.classList.contains('workspace-ui') || window.EstudiemosInteractions) return;
    const reduced = matchMedia('(prefers-reduced-motion:reduce)');
    const states = new Map(), pending = new Set(), views = new Set(), animations = new WeakMap(), running = new Set();
    let frame = 0;
    const touring = () => document.body.classList.contains('driver-active');
    function enter(panel) {
      if (!panel?.getClientRects().length || reduced.matches || touring() || typeof panel.animate !== 'function') return;
      // The screen already animates its shell. Don't replay it for list updates.
      if (panel.matches('.workspace-tool-screen[data-view="list"] .classroom-main')) return;
      const previous = animations.get(panel), style = previous?.playState === 'running' ? getComputedStyle(panel) : null;
      const from = style ? {opacity:style.opacity,translate:style.translate} : {opacity:.82,translate:'0 3px'};
      previous?.cancel();
      const animation = panel.animate([from,{opacity:1,translate:'0 0'}], {duration:150,easing:'cubic-bezier(.16,1,.3,1)'});
      animations.set(panel, animation);
      running.add(animation);
      animation.onfinish = animation.oncancel = () => { running.delete(animation); if (animations.get(panel) === animation) animations.delete(panel); };
    }
    function measure(group) {
      const state = states.get(group);
      if (!group.isConnected) { resize.unobserve(group); states.delete(group); return; }
      const active = [...group.querySelectorAll(selected)].find(node => node.parentElement === group && node.getClientRects().length);
      if (!active || !group.getClientRects().length) { group.removeAttribute('data-motion-tabs'); return; }
      const rect = group.getBoundingClientRect(), box = active.getBoundingClientRect();
      const values = [box.left-rect.left-group.clientLeft+group.scrollLeft,box.top-rect.top-group.clientTop+group.scrollTop,box.width,box.height];
      ['x','y','w','h'].forEach((key,i) => {
        const value = values[i].toFixed(2)+'px';
        if (group.style.getPropertyValue('--selection-'+key) !== value) group.style.setProperty('--selection-'+key,value);
      });
      const changed = state.active && state.active !== active;
      state.active = active;
      group.dataset.motionTabs = 'ready';
      if (changed) views.add(document.getElementById(active.getAttribute('aria-controls')));
    }
    function navigation() {
      if (touring()) return;
      const header = document.querySelector('.workspace-rail');
      if (!header) return;
      const surfaces = [
        ['.account-shell[open]','account'], ['[data-quick-panel="note"][open]','note'],
        ['.classroom-dialog[open]','classes'], ['.friends-dialog[open]','friends'],
        ['.calendar-reader[open],.agenda-board[aria-hidden="false"]','calendar'],
        ['.pomodoro-menu[aria-hidden="false"]','pomodoro'], ['.streak-menu[aria-hidden="false"]','progress']
      ];
      const showingMore=document.documentElement.classList.contains('workspace-menu-open');
      const key = showingMore ? '' : surfaces.find(([selector]) => document.querySelector(selector))?.[1] || '';
      if (header.dataset.activeTool !== key) header.dataset.activeTool = key;
      for (const node of header.querySelectorAll('[data-nav-key]')) {
        const active = node.dataset.navKey === key;
        if (node.hasAttribute('data-nav-active') !== active) node.toggleAttribute('data-nav-active',active);
        if (node.dataset.navKey === 'home') {
          const clean = value => new URL(value, location.href).pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/';
          if (!showingMore && !key && clean(node.href) === clean(location.href)) node.setAttribute('aria-current', 'page');
          else node.removeAttribute('aria-current');
        }
      }
      const more = header.querySelector('.workspace-mobile-dock [data-workspace-menu-toggle]');
      if (more) {
        const active = more.getAttribute('aria-expanded') === 'true' || Boolean(key && !header.querySelector('.workspace-mobile-dock [data-nav-key="' + key + '"]'));
        if (more.hasAttribute('data-nav-active') !== active) more.toggleAttribute('data-nav-active', active);
      }
    }
    function flush() {
      frame = 0;
      for (const group of pending) if (states.has(group)) measure(group);
      pending.clear(); navigation();
      const panels = [...views].filter(Boolean);
      for (const panel of panels) if (!panels.some(parent => parent !== panel && parent.contains(panel))) enter(panel);
      views.clear();
    }
    function schedule(group) { if (group) pending.add(group); if (!frame) frame = requestAnimationFrame(flush); }
    const resize = new ResizeObserver(entries => entries.forEach(entry => schedule(entry.target)));
    function scan(node) {
      if (node.nodeType !== 1 || node.namespaceURI !== 'http://www.w3.org/1999/xhtml') return;
      const found = [...node.querySelectorAll(groups)]; if (node.matches(groups)) found.push(node);
      for (const group of found) {
        if (!states.has(group)) { states.set(group,{active:null}); resize.observe(group); }
        schedule(group);
      }
    }
    function refresh() { states.forEach((_,group) => schedule(group)); }
    const observer = new MutationObserver(records => {
      for (const record of records) {
        if (record.type === 'childList') {
          for (const node of record.addedNodes) scan(node);
          if (record.addedNodes.length && record.target.matches('.classroom-main,.classroom-content,#classroomSettingsPanel')) { views.add(record.target); schedule(); }
          if (record.removedNodes.length) states.forEach((_,group) => { if (!group.isConnected) { resize.unobserve(group); states.delete(group); pending.delete(group); } });
        }
        if (record.type === 'attributes') {
          if (record.attributeName === 'hidden' && !record.target.hidden && record.target.matches('.friends-dialog [data-panel],.calendar-reader [role=tabpanel]')) views.add(record.target);
          if(record.attributeName==='aria-expanded'){
            if(record.target.hasAttribute('data-workspace-menu-toggle'))schedule();
            continue;
          }
          if (record.attributeName === 'open' || record.attributeName === 'hidden') refresh();
          else schedule(record.target.closest(groups));
        }
      }
    });
    observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['aria-selected','aria-pressed','aria-hidden','open','hidden','aria-expanded']});
    window.addEventListener('resize',refresh,{passive:true});
    reduced.addEventListener('change', () => { if (reduced.matches) for (const animation of running) animation.cancel(); });
    window.addEventListener('estudiemos:onboarding-finished',refresh);
    document.fonts?.ready.then(refresh);
    scan(document.body); schedule();
    window.EstudiemosInteractions = Object.freeze({refresh});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded',initialize,{once:true});
  else initialize();
})();
