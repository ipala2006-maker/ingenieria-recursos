(function () {
  const root = document.documentElement;
  let started = false;
  let styled = false;
  function loadStyles() {
    if (styled) return;
    const styles = document.querySelector('template[data-home-styles]');
    if (!styles) return;
    styled = true;
    const content = styles.content.cloneNode(true);
    for (const link of content.querySelectorAll('link')) link.setAttribute('blocking', 'render');
    document.head.insertBefore(content, styles);
  }
  function needsWorkspace() {
    if (location.search || location.hash || window.EstudiemosAndroid || navigator.standalone || matchMedia('(display-mode: standalone)').matches) return true;
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key === 'estudiemos_home_layout_local') {
          const layout = JSON.parse(localStorage.getItem(key) || '{}');
          const defaultVisibility = Object.entries(layout.visible || {}).every(([tool, shown]) => shown === ['calendar', 'inbox'].includes(tool));
          if (layout.preset === 'light' && defaultVisibility && !layout.placement && layout.density !== 'compact') continue;
        }
        if (/^(bandeja_|estudiemos_|sb-)/.test(key) && !['estudiemos_theme', 'estudiemos_workspace_navigation_v1'].includes(key)) return true;
      }
    } catch (_) { return true; }
    return false;
  }
  // Keep the dashboard's intermediate layouts out of the first in-place navigation.
  function pendingClasses() {
    const main = document.querySelector('main.workspace-page');
    const status = document.createElement('p');
    status.className = 'home-opening-classes';
    status.setAttribute('role', 'status');
    status.textContent = 'Abriendo Cátedras…';
    main.before(status);
    main.inert = true;
    const observer = new MutationObserver(() => {
      if (root.dataset.workspaceScreen || root.dataset.homeRuntime === 'failed') finish();
    });
    const timeout = setTimeout(finish, 15000);
    function finish() {
      clearTimeout(timeout);
      observer.disconnect();
      window.removeEventListener('popstate', finish);
      status.remove();
      main.inert = false;
    }
    observer.observe(root, {attributes:true, attributeFilter:['data-workspace-screen','data-home-runtime']});
    window.addEventListener('popstate', finish);
  }
  function start() {
    if (started) return;
    const runtime = document.querySelector('template[data-home-runtime]');
    if (!runtime) return;
    started = true;
    loadStyles();
    root.dataset.homeRuntime = 'loading';
    const welcome = document.querySelector('[data-home-empty]');
    if (welcome) welcome.hidden = true;
    const pending = [];
    for (const original of runtime.content.querySelectorAll('script[src]')) {
      pending.push(new Promise((resolve, reject) => {
        const script = document.createElement('script');
        for (const attribute of original.attributes) script.setAttribute(attribute.name, attribute.value);
        // Classic dependencies download together and execute in their original order.
        script.async = false;
        script.onload = resolve;
        script.onerror = reject;
        document.head.append(script);
      }));
    }
    Promise.all(pending).then(() => { root.dataset.homeRuntime = 'ready'; }).catch(() => {
      root.dataset.homeRuntime = 'failed';
      if (welcome) welcome.hidden = false;
      document.querySelector('[data-home-load-error]').hidden = false;
    });
  }
  const workspace = needsWorkspace();
  root.dataset.homeRuntime = workspace ? 'loading' : 'welcome';
  if (workspace) loadStyles();
  function initialize() {
    // Keep real links for no-JS and new tabs. A first visit can start the
    // workspace in place; tool-screens restores the route as it becomes ready.
    window.addEventListener('click', event => {
      const link = event.target.closest('a[data-nav-key="classes"], .home-public-tools a[href="/?pantalla=catedras"]');
      if (!link || event.defaultPrevented || event.button || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
      if (window.EstudiemosClasses) {
        event.preventDefault();
        window.EstudiemosClasses.open();
      } else if (!started && root.classList.contains('workspace-frame')) {
        event.preventDefault();
        history.pushState({...history.state, estudiemosUi:null, estudiemosScreen:'classes', estudiemosScreenEntry:true, estudiemosSecondary:false}, '', link.href);
        pendingClasses();
        start();
      }
    });
    if (workspace) { start(); return; }
    root.dataset.homeRuntime = 'welcome';
    window.EstudiemosHomeBoot?.release();
    const resume = () => { if (needsWorkspace()) start(); };
    window.addEventListener('storage', resume);
    window.addEventListener('pageshow', resume);
    window.addEventListener('estudiemos-android-ready', start, {once:true});
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initialize, {once:true});
  else initialize();
})();
