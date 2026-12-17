(function () {
  if (window.EstudiemosScreens) return;
  const root = new URL('../', document.currentScript.src);
  const definitions = {
    note: ['anotar', 'Anotar', '[data-quick-note-open]', 'blue'],
    calendar: ['calendario', 'Calendario e Inbox', '[data-agenda-open]', 'blue'],
    day: ['dia', 'Calendario', '[data-calendar-expand]', 'blue'],
    pomodoro: ['pomodoro', 'Pomodoro', '[data-pomodoro-open]', 'amber'],
    progress: ['progreso', 'Mi progreso', '[data-streak-open]', 'amber'],
    classes: ['catedras', 'Materias y c\u00e1tedras', '[data-classes-open]', 'teal'],
    friends: ['amigos', 'Amigos', '[data-friends-open]', 'teal'],
    account: ['cuenta', 'Mi cuenta', '[data-account-open]', 'blue'],
    tools: ['herramientas', 'Herramientas del inicio', '[data-home-tools-open]', 'blue']
  };
  const entries = new Map();
  let active = null, replaying = false, scheduled = false, restoring = '', leaving = false, navigating = '';
  const enabled = () => document.documentElement.classList.contains('workspace-frame') &&
    document.documentElement.dataset.workspaceChromeUnavailable !== 'true' &&
    !document.querySelector('[data-desktop-widget-host]') && !window.EstudiemosOnboarding?.isActive();
  const keyFromUrl = () => Object.keys(definitions).find(key => definitions[key][0] === new URL(location.href).searchParams.get('pantalla')) || '';
  function screenUrl(key) {
    const url = new URL(location.href);
    if (key) url.searchParams.set('pantalla', definitions[key][0]); else url.searchParams.delete('pantalla');
    return url.pathname + url.search + url.hash;
  }
  let navigationVersion=0;
  function visible(entry) { return entry.node instanceof HTMLDialogElement ? entry.node.open : entry.node.getAttribute('aria-hidden') === 'false'; }
  function render() {
    document.documentElement.classList.toggle('workspace-screen-active', Boolean(active));
    document.documentElement.dataset.workspaceScreen = active?.key || '';
  }
  function deactivate() {
    if (!active) return;
    const previous = active; active = null;
    previous.cleanup?.();
    previous.node.classList.remove('workspace-tool-screen');
    previous.close();
    render();
  }
  function back() {
    if (!active || leaving) return;
    leaving = true;
    if (history.state?.estudiemosScreenEntry && history.state.estudiemosScreen === active.key && keyFromUrl() === active.key) {
      history.back();
    } else {
      deactivate();
      history.replaceState({...history.state, estudiemosScreen: null, estudiemosScreenEntry: false}, '', screenUrl(''));
      document.querySelector('.workspace-rail [data-nav-key=home]')?.focus({preventScroll:true});
      leaving = false;
    }
  }
  function closed(entry) {
    if (active !== entry || visible(entry)) return;
    // WebKit can deliver mutation callbacks between delegated click listeners.
    // A tool switch is not a request to go Back when its previous surface closes.
    if (!navigating && !replaying && keyFromUrl() === entry.key) { back(); return; }
    active = null; entry.cleanup?.(); entry.node.classList.remove('workspace-tool-screen'); render();
  }
  function decorate(entry, secondary) {
    const node = entry.node;
    const bar = document.createElement('div'); bar.className = 'workspace-screen-bar'; bar.dataset.screenBar = '';
    const nativeClose = node.querySelector('[data-account-close],[data-quick-panel-close],[data-pomodoro-close],[data-streak-close],[data-class-close],.friends-head [data-close],[data-calendar-reader-close],[data-agenda-close],.home-customizer header button');
    // Leave the original dialog control and its handlers intact for modal or floating mode.
    nativeClose?.setAttribute('data-screen-native-close','');
    const role = node.getAttribute('role'), label = node.getAttribute('aria-label'), modal = node.getAttribute('aria-modal');
    const inner = node.querySelector(':scope > [role=dialog]');
    const title = document.createElement('span'); title.textContent = definitions[entry.key][1]; title.tabIndex = -1;
    bar.append(title);
    if (secondary) {
      const close=document.createElement('button'); close.type='button'; close.dataset.screenBack='';
      close.className='workspace-screen-close';
      close.title='Cerrar '+title.textContent; close.setAttribute('aria-label',close.title);
      const icon=document.createElement('img'); icon.src=new URL('assets/icons/x.svg',root).href;
      icon.alt=''; icon.width=icon.height=18;
      close.append(icon); close.addEventListener('click',back); bar.append(close);
    }
    node.prepend(bar);
    node.setAttribute('role', 'region'); node.removeAttribute('aria-modal');
    inner?.setAttribute('role', 'region');
    if (!node.hasAttribute('aria-label') && !node.hasAttribute('aria-labelledby')) node.setAttribute('aria-label', definitions[entry.key][1]);
    entry.cleanup = () => {
      const attribute = (target, name, value) => value === null ? target.removeAttribute(name) : target.setAttribute(name,value);
      nativeClose?.removeAttribute('data-screen-native-close');
      bar.remove(); attribute(node,'role',role); attribute(node,'aria-label',label); attribute(node,'aria-modal',modal);
      inner?.setAttribute('role','dialog'); entry.cleanup = null;
    };
  }
  function open(node, key, close, options = {}) {
    if (!node || !definitions[key] || !enabled()) return false;
    // Nested authentication must remain above a native file/alarm editor.
    if (document.querySelector('dialog:modal')) return false;
    let entry = entries.get(key);
    if (!entry || entry.node !== node) {
      entry = {node, key, close}; entries.set(key, entry); node.addEventListener('close', () => closed(entry));
    }
    entry.close = close;
    const restoringEntry=keyFromUrl()===key && history.state?.estudiemosScreen===key;
    const secondary=key==='day'||key==='tools'||(options.secondary ?? (restoringEntry && history.state.estudiemosSecondary===true));
    if (active !== entry) deactivate();
    if (!entry.cleanup || entry.secondary !== secondary) {
      entry.cleanup?.(); decorate(entry, secondary); entry.secondary=secondary;
    }
    active = entry;
    restoring = ''; leaving = false; navigating = '';
    node.dataset.screenAccent = definitions[key][3]; node.classList.add('workspace-tool-screen');
    if (node instanceof HTMLDialogElement && !node.open) node.show();
    if (!replaying && keyFromUrl() !== key) {
      history.pushState({...history.state, estudiemosUi: null, estudiemosScreen:key, estudiemosScreenEntry:true, estudiemosSecondary:secondary}, '', screenUrl(key));
    }
    render();
    window.EstudiemosWorkspaceNav?.close();
    if (document.querySelector('.workspace-rail')?.contains(document.activeElement)) node.querySelector('[data-screen-bar] > span')?.focus({preventScroll:true});
    return true;
  }
  function restore() {
    scheduled = false;
    if (!enabled() || leaving) return;
    const key = keyFromUrl();
    if (active?.key === key && visible(active)) return;
    if (!key) { if (active) { replaying = true; deactivate(); replaying = false; } return; }
    const widgets = key === 'account' && new URL(location.href).searchParams.get('widgets') === '1';
    const selector = widgets ? '[data-android-widgets-open]' : definitions[key][2];
    const button = document.querySelector('.topbar ' + selector) || document.querySelector(selector);
    const ready = {note:'[data-quick-panel=note]',calendar:'.agenda-board',day:'[data-calendar-reader]',pomodoro:'.pomodoro-menu',progress:'.streak-menu',classes:'.classroom-dialog',friends:'.friends-dialog',account:'.account-shell',tools:'.home-customizer'};
    if (!button || (key === 'classes' ? !window.EstudiemosClasses : !document.querySelector(ready[key])) || (key === 'tools' && !window.EstudiemosHomeCustomizer) || restoring === key) return;
    restoring = key;
    replaying = true;
    try { button.click(); } finally { replaying = false; }
  }
  function schedule() { if (!scheduled) { scheduled = true; queueMicrotask(restore); } }
  function initialize() {
    const observer = new MutationObserver(records => {
      if (active && !visible(active)) closed(active);
      if (records.some(record => record.addedNodes.length)) schedule();
    });
    observer.observe(document.body, {subtree:true,childList:true,attributes:true,attributeFilter:['aria-hidden','open']});
    document.addEventListener('load', event => { if (event.target instanceof HTMLScriptElement) schedule(); }, true);
    document.addEventListener('keydown', event => {
      if (event.key !== 'Escape' || !active || !enabled() || document.documentElement.classList.contains('workspace-menu-open') || document.querySelector('dialog:modal')) return;
      event.preventDefault(); event.stopImmediatePropagation(); back();
    }, true);
    document.addEventListener('click', event => {
      const target = event.target.closest('.workspace-rail [data-nav-key]');
      if(target||event.target.closest('.workspace-rail [data-workspace-menu-toggle],.workspace-rail .brand'))navigationVersion++;
      const next = target?.dataset.navKey;
      navigating = definitions[next] && active?.key !== next ? next : '';
      const home = event.target.closest('.workspace-rail [data-nav-key=home],.workspace-rail .brand');
      if (!home || !active || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      replaying = true; deactivate(); replaying = false;
      history.pushState({...history.state, estudiemosUi:null, estudiemosScreen:null, estudiemosScreenEntry:false}, '', screenUrl(''));
    }, true);
    window.addEventListener('popstate', () => { navigationVersion++; restoring = ''; leaving = false; restore(); });
    window.addEventListener('pageshow', schedule);
    window.addEventListener('estudiemos:onboarding-finished', schedule);
    schedule();
  }
  function release(node) {
    if (active?.node !== node) return;
    active.cleanup?.(); active.node.classList.remove('workspace-tool-screen'); active = null; leaving = false; render();
    history.replaceState({...history.state,estudiemosUi:null,estudiemosScreen:null,estudiemosScreenEntry:false},'',screenUrl(''));
  }
  function reset() {
    if (!active) return false;
    deactivate(); leaving = false;
    history.replaceState({...history.state,estudiemosUi:null,estudiemosScreen:null,estudiemosScreenEntry:false},'',screenUrl(''));
    return true;
  }
  window.EstudiemosScreens = Object.freeze({open, back, release, reset, navigationVersion:()=>navigationVersion, isActive(node) { return active?.node === node; }, enabled});
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, {once:true}); else initialize();
})();
