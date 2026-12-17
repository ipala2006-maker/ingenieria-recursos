(function () {
  const source = document.currentScript;
  const root = new URL('../', source.src);
  const KEY = 'estudiemos_workspace_navigation_v1';
  function initialize() {
    if (document.documentElement.dataset.workspaceChromeUnavailable === 'true') return;
    const sheet = document.querySelector('link[rel="stylesheet"][href*="styles/workspace-chrome.css"]');
    if (sheet && !sheet.sheet) { sheet.addEventListener('load', initialize, {once:true}); return; }
    const header = document.querySelector('.topbar');
    if (!header || window.EstudiemosWorkspaceNav || document.querySelector('[data-desktop-widget-host]')) return;
    const html = document.documentElement;
    const mobile = matchMedia('(max-width:900px), (hover:none) and (pointer:coarse)');
    const teacher = document.body.classList.contains('teacher-workspace');
    const nav = header.querySelector('.topbar__nav');
    if (!nav) return;
    html.classList.add('workspace-frame');
    header.classList.add('workspace-rail');
    nav.id = 'workspaceNavigation';
    nav.setAttribute('aria-label', 'Herramientas de Estudiemos');
    let open = false, preview = false, frame = 0, ready = false;
    const inertBefore = new Map();
    const dockOrigins = new Map();
    const sections = new Map();
    const labels = [
      ['organize', 'Organizaci\u00f3n'], ['study', 'Estudiar'],
      ['together', 'Con otros'], ['personal', 'Personal']
    ];
    const image = name => {
      const node = document.createElement('img');
      node.src = new URL('assets/icons/' + name + '.svg', root).href;
      node.alt = ''; node.width = 20; node.height = 20;
      return node;
    };
    const icons = {home:teacher?'graduation-cap':'house',planner:'calendar-days',calendar:'calendar-days',note:'file-text',space:'folder',pomodoro:'timer',progress:'flame',assistant:'book-open',classes:'graduation-cap',friends:'users-round',account:'user-round',theme:'settings-2',install:'download',androidWidgets:'panel-left',notifications:'bell',resources:'book-open',suggestions:'message-square',about:'book-open'};
    function decorate(node) {
      for (const text of [...node.childNodes]) if (text.nodeType === Node.TEXT_NODE && text.textContent.trim()) text.remove();
      let icon = node.querySelector('.workspace-nav-icon');
      if (!icon) {
        icon = document.createElement('span'); icon.className = 'workspace-nav-icon';
        icon.setAttribute('aria-hidden', 'true');
        node.prepend(icon);
      }
      const url = new URL('assets/icons/' + (icons[node.dataset.navKey] || 'book-open') + '.svg', root).href;
      if (icon.dataset.source !== url) { icon.style.setProperty('--workspace-icon', 'url("' + url + '")'); icon.dataset.source = url; }
      let label = node.querySelector('.workspace-nav-label');
      if (!label) { label = document.createElement('span'); label.className = 'workspace-nav-label'; node.append(label); }
      const text = mobile.matches && node.dataset.navKey === 'calendar' ? 'Agenda' : node.dataset.navLabel;
      if (label.textContent !== text) label.textContent = text;
    }
    const mark = header.querySelector('.brand__mark');
    if (mark) {
      const logo = document.createElement('img'); logo.alt = ''; logo.src = new URL('assets/favicon.svg', root).href;
      logo.width = 36; logo.height = 36; mark.replaceChildren(logo);
    }
    const toggle = document.createElement('button');
    toggle.type = 'button'; toggle.className = 'workspace-menu-toggle';
    toggle.dataset.workspaceMenuToggle = '';
    toggle.setAttribute('aria-controls', nav.id);
    toggle.append(image('panel-left'));
    nav.before(toggle);
    const backdrop = document.createElement('button');
    backdrop.type = 'button'; backdrop.className = 'workspace-menu-backdrop';
    backdrop.setAttribute('aria-label', 'Cerrar herramientas');
    backdrop.tabIndex = -1; backdrop.hidden = true;
    header.after(backdrop);
    const pin = document.createElement('button');
    pin.type = 'button'; pin.className = 'workspace-nav-pin';
    pin.append(image('pin'));
    const pinLabel = document.createElement('span'); pinLabel.textContent = 'Mantener abierto'; pin.append(pinLabel);
    header.append(pin);
    const accountSlot = document.createElement('div'); accountSlot.className = 'workspace-nav-account';
    header.append(accountSlot);
    const dock = document.createElement('nav'); dock.className = 'workspace-mobile-dock';
    dock.setAttribute('aria-label', 'Navegaci\u00f3n principal'); header.append(dock);
    const moreLabel = document.createElement('span'); moreLabel.className = 'workspace-more-label';
    moreLabel.textContent = 'M\u00e1s'; toggle.append(moreLabel);
    const moreTitle = document.createElement('h2'); moreTitle.className = 'workspace-more-title';
    moreTitle.textContent = 'Tus herramientas'; nav.prepend(moreTitle);
    for (const [key, label] of labels) {
      const section = document.createElement('div'); section.className = 'workspace-nav-group'; section.dataset.navSection = key;
      const title = document.createElement('p'); title.className = 'workspace-nav-heading'; title.textContent = label;
      section.append(title); sections.set(key, section); nav.append(section);
    }
    function link(label, icon, pathname, section, key) {
      const node = document.createElement('a'); node.href = new URL(pathname, root).href;
      node.className = 'topbar__link workspace-nav-link';
      node.dataset.navLabel = label; node.dataset.navKey = key;
      node.setAttribute('aria-label', label); node.title = label; node.append(image(icon));
      sections.get(section).append(node); return node;
    }
    const home = link(teacher ? 'Mis c\u00e1tedras' : 'Inicio', teacher ? 'graduation-cap' : 'house', teacher ? 'materias.html' : './', 'organize', 'home');
    home.addEventListener('click', event => {
      if (teacher || !document.querySelector('.home-panels') || event.button > 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      window.dispatchEvent(new CustomEvent('estudiemos:home-navigate',{detail:{view:'overview'}}));
      const panels = document.querySelector('.home-panels'); panels.scrollTop = 0;
    });
    if (!teacher && !nav.querySelector('a[href$="/planificador"]')) link('Planificador', 'calendar-days', 'planificador', 'organize', 'planner');
    if (!nav.querySelector('a[href*="about"]')) link('Acerca de Estudiemos', 'book-open', 'about', 'personal', 'about');
    if (html.dataset.homeRuntime === 'welcome' && /Android/i.test(navigator.userAgent)) {
      const widgets = link('Widgets de Android', 'panel-left', './?pantalla=cuenta&widgets=1', 'personal', 'androidWidgets');
      widgets.dataset.publicTool = 'androidWidgets';
    }

    const definitions = [
      ['[data-agenda-open]', 'Calendario', 'organize', 'calendar'],
      ['[data-quick-note-open]', 'Anotar', 'organize', 'note'],
      ['[data-drive-library-link]', 'Mi espacio', 'organize', 'space'],
      ['[data-pomodoro-open]', 'Pomodoro', 'study', 'pomodoro'],
      ['[data-streak-open]', 'Mi progreso', 'study', 'progress'],
      ['[data-general-ai-open]', 'Organizador', 'study', 'assistant'],
      ['[data-classes-open]', 'C\u00e1tedras', 'together', 'classes'],
      ['[data-friends-open]', 'Amigos', 'together', 'friends'],
      ['[data-account-open]', 'Mi cuenta', 'personal', 'account'],
      ['[data-android-widgets-open]', 'Widgets de Android', 'personal', 'androidWidgets'],
      ['[data-theme-toggle]', 'Apariencia', 'personal', 'theme'],
      ['[data-app-install]', 'Instalar Estudiemos', 'personal', 'install'],
      ['[data-streak-notification-enable]', 'Recordatorios', 'personal', 'notifications'],
      ['[data-bandeja-trigger]', 'M\u00e1s opciones', 'personal', 'resources'],
      ['.suggestion-top-btn', 'Sugerencias', 'personal', 'suggestions'],
      ['.about-top-btn', 'Acerca de Estudiemos', 'personal', 'about']
    ];
    function path(url) { return new URL(url, root).pathname.replace(/\.html$/, '').replace(/\/$/, '') || '/'; }
    const primary = ['home', 'calendar', 'note', 'classes'];
    function arrange() {
      if (mobile.matches) {
        // Move the original controls, preserving their listeners and user activation.
        for (const [index, key] of primary.entries()) {
          let node = header.querySelector('[data-nav-key="' + key + '"]');
          if (!node) {
            node = link(key === 'calendar' ? 'Calendario' : key === 'note' ? 'Anotar' : 'C\u00e1tedras', icons[key], './?pantalla=' + ({calendar:'calendario',note:'anotar',classes:'catedras'}[key]), 'organize', key);
            node.dataset.dockFallback = '';
          }
          if (node.parentElement !== dock && !node.hasAttribute('data-dock-fallback')) dockOrigins.set(node, {parent:node.parentNode,next:node.nextSibling});
          if (dock.children[index] !== node) dock.insertBefore(node, dock.children[index] || null);
        }
        if (toggle.parentElement !== dock) dock.append(toggle);
        if (accountSlot.parentElement !== nav) nav.insertBefore(accountSlot, moreTitle.nextSibling);
      } else {
        for (const node of [...dock.children].reverse()) {
          if (node === toggle) { nav.before(toggle); continue; }
          if (node.hasAttribute('data-dock-fallback')) { node.remove(); continue; }
          const origin = dockOrigins.get(node);
          if (origin?.parent.isConnected) origin.parent.insertBefore(node, origin.next?.parentNode === origin.parent ? origin.next : null);
          else sections.get(node.dataset.navKey === 'classes' ? 'together' : 'organize').append(node);
          dockOrigins.delete(node);
        }
        if (accountSlot.parentElement !== header) header.append(accountSlot);
      }
    }
    function collect() {
      frame = 0;
      const incoming = [...nav.children, ...header.querySelectorAll('.workspace-nav-group > button:not([data-nav-label]),.workspace-nav-group > a[href]:not([data-nav-label]),.workspace-mobile-dock > button:not([data-nav-label]):not([data-workspace-menu-toggle])')];
      for (const child of incoming) {
        if (child.classList.contains('workspace-nav-group') || child === accountSlot || child === moreTitle) continue;
        const definition = definitions.find(([selector,,,key]) => child.matches(selector) || child.dataset.publicTool === key);
        let label, section, key;
        if (definition) [, label, section, key] = definition;
        else if (child.matches('a[href]')) {
          const target = path(child.href);
          if (target === path(root.href)) { child.remove(); continue; }
          key = target === path('planificador') ? 'planner' : target === path('about') ? 'about' : '';
          label = child.textContent.trim(); section = key === 'about' ? 'personal' : 'organize';
        } else { sections.get('personal').append(child); continue; }
        if (key) for (const previous of header.querySelectorAll('[data-nav-key="' + key + '"]')) if (previous !== child) previous.remove();
        child.dataset.navLabel = label; if (key) child.dataset.navKey = key;
        // Keep the real controls and their listeners; only add presentation metadata.
        // decorate() supplies the icon; don't fetch a second, hidden image.
        if (child.matches('a') && child.textContent.trim()) {
          for (const text of [...child.childNodes]) if (text.nodeType === Node.TEXT_NODE) text.remove();
          child.setAttribute('aria-label', label);
        }
        (key === 'account' ? accountSlot : sections.get(section)).append(child);
      }
      for (const node of header.querySelectorAll('[data-nav-label]')) decorate(node);
      arrange();
      for (const node of dock.querySelectorAll('[data-nav-label]')) if (!node.querySelector('.workspace-nav-label')) decorate(node);
      for (const section of sections.values()) {
        const hidden = ![...section.children].some(node => node.matches('[data-nav-label]') && !node.hidden && !node.hasAttribute('data-release-unavailable'));
        if (section.hidden !== hidden) section.hidden = hidden;
      }
      active();
      if(!ready && header.querySelector('[data-quick-note-open]') && header.querySelector('[data-agenda-open]') && header.querySelector('[data-classes-open]')){
        ready=true;window.dispatchEvent(new Event('estudiemos:navigation-ready'));
      }
    }
    function schedule() { if (!frame) frame = requestAnimationFrame(collect); }
    function active(view) {
      for (const node of header.querySelectorAll('a[data-nav-key]')) {
        const current = !open && !html.dataset.workspaceScreen && !node.hasAttribute('data-dock-fallback') && !node.hasAttribute('data-public-tool') && path(node.href) === path(location.href);
        if (current) node.setAttribute('aria-current', 'page'); else node.removeAttribute('aria-current');
      }
      const inbox = nav.querySelector('[data-nav-key="inbox"]');
      if (inbox) inbox.toggleAttribute('data-nav-active', view === 'inbox');
    }
    function lock(on) {
      if (!on) {
        for (const [main, before] of inertBefore) main.inert = before;
        inertBefore.clear(); return;
      }
      for (const main of document.querySelectorAll('body > main,body > footer,body > .workspace-tool-screen')) {
        if (on) { if (!inertBefore.has(main)) inertBefore.set(main, main.inert); main.inert = true; }
        else if (inertBefore.has(main)) { main.inert = inertBefore.get(main); inertBefore.delete(main); }
      }
    }
    function render() {
      html.classList.toggle('workspace-menu-open', mobile.matches && open);
      html.classList.toggle('workspace-nav-preview', preview);
      backdrop.hidden = !mobile.matches || !open || preview;
      nav.inert = mobile.matches && !open && !preview;
      accountSlot.inert = nav.inert;
      lock(mobile.matches && open && !preview);
      const pinned = html.dataset.workspaceNavigation !== 'collapsed';
      toggle.setAttribute('aria-expanded', String(mobile.matches ? open : pinned));
      const label = mobile.matches ? open ? 'Cerrar herramientas' : 'Abrir herramientas' : pinned ? 'Contraer herramientas' : 'Expandir herramientas';
      toggle.setAttribute('aria-label', label); toggle.title = label;
      if (toggle.hasAttribute('data-nav-active') !== (mobile.matches && open)) toggle.toggleAttribute('data-nav-active', mobile.matches && open);
      pin.setAttribute('aria-pressed', String(pinned));
      pin.title = pinned ? 'Contraer herramientas' : 'Mantener herramientas abiertas';
    }
    function setOpen(value, restoreFocus = false) {
      const next=Boolean(value),entering=next&&!open;
      open = next; render();
      if(entering)nav.scrollTop=0;
      if (restoreFocus) toggle.focus({preventScroll:true});
    }
    function setPinned() {
      const value = html.dataset.workspaceNavigation === 'collapsed' ? 'expanded' : 'collapsed';
      html.dataset.workspaceNavigation = value;
      try { localStorage.setItem(KEY, value); } catch (_) {}
      render();
    }
    toggle.addEventListener('click', () => mobile.matches ? setOpen(!open) : setPinned());
    pin.addEventListener('click', setPinned);
    backdrop.addEventListener('click', () => setOpen(false, true));
    header.addEventListener('pointerleave', () => header.removeAttribute('data-workspace-dismissed'));
    header.addEventListener('focusin', () => header.removeAttribute('data-workspace-dismissed'));
    header.addEventListener('click', event => {
      if (!mobile.matches || !open || !event.target.closest('[data-nav-label],.brand')) return;
      if (event.target.closest('[data-theme-toggle]')) return;
      setOpen(false);
    }, true);
    document.addEventListener('keydown', event => {
      if (!mobile.matches || !open) return;
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false, true); return; }
      if (event.key !== 'Tab') return;
      const controls = [...header.querySelectorAll('a[href],button:not([disabled]),input')].filter(node => !node.inert && node.getClientRects().length && getComputedStyle(node).visibility !== 'hidden');
      const first = controls[0], last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    });
    document.addEventListener('close', () => {
      if (!mobile.matches || open) return;
      queueMicrotask(() => { if (document.activeElement === document.body) toggle.focus({preventScroll:true}); });
    }, true);
    mobile.addEventListener('change', () => { open = false; collect(); render(); });
    window.addEventListener('pagehide', () => setOpen(false));
    window.addEventListener('pageshow', event => { if (event.persisted) setOpen(false); active(); });
    window.addEventListener('popstate', () => { setOpen(false); active(); });
    window.addEventListener('estudiemos:home-view', event => active(event.detail?.view));
    window.addEventListener('estudiemos:onboarding-finished', () => { preview = false; render(); });
    const observer = new MutationObserver(schedule);
    const observe = {childList:true,subtree:true,attributes:true,attributeFilter:['hidden','data-release-unavailable']};
    observer.observe(nav, observe); observer.observe(accountSlot, observe); observer.observe(dock, observe);
    // Hide the dock only while a software keyboard actually reduces the visual viewport.
    function keyboard() {
      const viewport = window.visualViewport;
      const editing = document.activeElement?.matches('input:not([type=checkbox]):not([type=radio]),textarea,[contenteditable=true]');
      const shown = mobile.matches && editing && viewport && innerHeight - viewport.height > 120;
      html.classList.toggle('workspace-keyboard-open', Boolean(shown));
    }
    window.visualViewport?.addEventListener('resize', keyboard, {passive:true});
    window.visualViewport?.addEventListener('scroll', keyboard, {passive:true});
    document.addEventListener('focusin', keyboard);
    document.addEventListener('focusout', () => queueMicrotask(keyboard));
    collect(); render();
    window.EstudiemosWorkspaceNav = Object.freeze({
      preview(target) { const next = Boolean(target && (mobile.matches ? nav.contains(target) : header.contains(target))); if (preview === next) return; preview = next; render(); },
      close() {
        setOpen(false);
        if (!mobile.matches && html.dataset.workspaceNavigation === 'collapsed') header.dataset.workspaceDismissed = 'true';
      }
    });
  }
  if (document.readyState === 'loading') document.addEventListener('readystatechange', function ready() {
    if (document.readyState === 'loading') return;
    document.removeEventListener('readystatechange', ready); initialize();
  });
  else initialize();
})();
