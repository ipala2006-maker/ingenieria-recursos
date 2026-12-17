(function () {
  var STORAGE_KEY = "estudiemos_theme";
  var DEFAULT_THEME = "dark";
  var root = document.documentElement;

  function normalizeAppLaunch() {
    try {
      var page = new URL(window.location.href);
      var rawLaunch = page.searchParams.get("app_launch");
      if (!rawLaunch) return;

      page.searchParams.delete("app_launch");
      var launch = new URL(rawLaunch);
      if (launch.protocol !== "web+estudiemos:" || launch.hostname !== "open" || launch.username || launch.password || launch.port || (launch.pathname && launch.pathname !== '/')) {
        history.replaceState(history.state, "", page.pathname + page.search + page.hash);
        return;
      }

      var target = launch.searchParams.get("target");
      var course = (launch.searchParams.get('materia') || '').toUpperCase();
      if (/^[A-HJ-NP-Z2-9]{10}$/.test(course) && launch.searchParams.getAll('materia').length === 1) {
        page.searchParams.set('materia', course);
        page.searchParams.set('unirme', '1');
      } else if (target === "agenda") {
        page.searchParams.set("agenda", "1");
        var date = launch.searchParams.get("date") || "";
        if (/^\d{4}-\d{2}-\d{2}$/.test(date)) page.searchParams.set("date", date);
      } else if (target === "pomodoro") {
        page.searchParams.set("pomodoro", "1");
      } else if (target === "workspace") {
        var item = launch.searchParams.get("item") || "";
        if (/^[0-9a-f-]{20,}$/i.test(item)) {
          page.searchParams.set("workspaceItem", item);
          page.searchParams.set("workspaceKind", launch.searchParams.get("kind") === "file" ? "file" : "folder");
        }
      } else if (target === "widget-added") {
        var widget = launch.searchParams.get("widget") || "";
        if (/^(workspace|inbox|calendar|pomodoro|streak)$/.test(widget)) {
          page.searchParams.set("windows-widget-added", widget);
        }
      }

      history.replaceState(history.state, "", page.pathname + page.search + page.hash);
    } catch (error) {}
  }

  function getRootPath() {
    var currentScript = document.currentScript;
    var src = currentScript ? currentScript.getAttribute("src") || "" : "";
    return src.replace(/scripts\/theme-init\.js(?:\?.*)?$/, "");
  }

  function installEarlyThemeStyles() {
    if (document.getElementById("earlyThemeStyles")) return;

    var style = document.createElement("style");
    style.id = "earlyThemeStyles";
    style.textContent = "\n" +
      "html,html body{background:#0f172a;color:#e5e7eb;}\n" +
      "html.theme-light{\n" +
      "  --bg:#edf1f5;\n" +
      "  --panel:#f7f9fb;\n" +
      "  --panel-2:#e8edf3;\n" +
      "  --border:#d2dae5;\n" +
      "  --text:#263244;\n" +
      "  --muted:#657387;\n" +
      "  --muted-2:#8795a8;\n" +
      "  --accent:#1a73e8;\n" +
      "  --accent-2:#34a853;\n" +
      "  --accent-3:#fbbc04;\n" +
      "  --danger:#d93025;\n" +
      "  --shadow:0 10px 30px rgba(15,23,42,.08);\n" +
      "  --ring:0 0 0 4px rgba(26,115,232,.14);\n" +
      "  color-scheme:light;\n" +
      "  background:#edf1f5;\n" +
      "}\n" +
      "html.theme-light body{\n" +
      "  background:radial-gradient(900px 420px at 15% -15%, rgba(26,115,232,.055), transparent 60%), radial-gradient(760px 360px at 95% -10%, rgba(52,168,83,.04), transparent 55%), var(--bg);\n" +
      "}\n" +
      "html.theme-light .topbar{\n" +
      "  background:rgba(247,249,251,.94);\n" +
      "  border-bottom-color:rgba(196,207,220,.9);\n" +
      "}\n" +
      "html.theme-dark{color-scheme:dark;background:#0f172a;}\n" +
      "html.theme-dark body{background-color:#0f172a;}\n" +
      "html.theme-syncing,html.theme-syncing *{transition:none!important;}\n" +
      "@view-transition{navigation:auto;}\n" +
      "::view-transition-old(root),::view-transition-new(root){animation-duration:.11s;animation-timing-function:ease-out;}\n";
    document.head.appendChild(style);
  }

  function loadProfessionalStyleEarly() {
    if (document.querySelector('link[href*="styles/professional.css"]')) return;
    var link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = getRootPath() + "styles/professional.css?v=20261027-resume-check";
    document.head.appendChild(link);
  }

  function loadWorkspaceChrome() {
    if (/\/widget(?:\.html)?\/?$/.test(location.pathname) || root.classList.contains('rainmeter-widget')) return;
    root.classList.add('workspace-ui');
    if (navigator.windowControlsOverlay?.visible) root.classList.add('has-window-controls-overlay');
    try { root.dataset.workspaceNavigation = localStorage.getItem('estudiemos_workspace_navigation_v1') === 'expanded' ? 'expanded' : 'collapsed'; }
    catch (_) { root.dataset.workspaceNavigation = 'collapsed'; }
    if (!/\/(?:instalar|404|amistad|consentimiento)(?:\.html)?\/?$/.test(location.pathname)) root.classList.add('workspace-frame');
    var frame = document.createElement('style'); frame.id = 'workspaceFrameMetrics';
    frame.textContent = 'html.workspace-frame{--workspace-rail-width:232px;--workspace-caption-height:0px;--workspace-dock-space:0px;--home-topbar-height:var(--workspace-caption-height)}html.workspace-frame.has-window-controls-overlay{--workspace-caption-height:env(titlebar-area-height,32px)}html.workspace-frame[data-workspace-navigation=collapsed]{--workspace-rail-width:68px}html.workspace-frame .topbar{position:fixed}html.workspace-frame body{padding-inline-start:var(--workspace-rail-width);padding-top:var(--workspace-caption-height)}@media(max-width:900px),(hover:none) and (pointer:coarse){html.workspace-frame{--workspace-rail-width:0px;--workspace-dock-space:calc(88px + env(safe-area-inset-bottom,0px));--home-topbar-height:calc(64px + var(--workspace-caption-height))}html.workspace-frame body{padding-inline-start:0;padding-top:calc(64px + var(--workspace-caption-height));padding-bottom:var(--workspace-dock-space)}}';
    document.head.appendChild(frame);
    // Reserve the final header box before deferred tools finish loading.
    frame.textContent += 'html.workspace-ui.workspace-frame .topbar{inset:0 auto 0 0;width:var(--workspace-rail-width);height:100dvh}html.workspace-frame .topbar:not(.workspace-rail) .topbar__nav{visibility:hidden}@media(max-width:900px),(hover:none) and (pointer:coarse){html.workspace-ui.workspace-frame .topbar{inset:0 0 auto;width:100%;height:calc(64px + var(--workspace-caption-height))}}';
    var base = getRootPath();
    function unavailable() {
      root.dataset.workspaceChromeUnavailable = 'true';
      root.classList.remove('workspace-frame', 'workspace-ui');
      applyTheme(readTheme(), false);
    }
    var link = document.createElement('link'); link.rel = 'stylesheet';
    link.href = base + 'styles/workspace-chrome.css?v=20261213-speed'; link.onerror = unavailable; document.head.appendChild(link);
    var script = document.createElement('script'); script.defer = true;
    script.src = base + 'scripts/workspace-chrome.js?v=20261217-entry'; script.onerror = unavailable; document.head.appendChild(script);
    var interactions = document.createElement('script'); interactions.defer = true;
    interactions.src = base + 'scripts/workspace-interactions.js?v=20261211-navigation'; document.head.appendChild(interactions);
    var screens = document.createElement('script'); screens.defer = true;
    screens.src = base + 'scripts/tool-screens.js?v=20261217-widgets'; document.head.appendChild(screens);
  }

  function installSpeculationRules() {
    if (document.getElementById("estudiemosSpeculationRules")) return;
    if (!HTMLScriptElement.supports || !HTMLScriptElement.supports("speculationrules")) return;

    var script = document.createElement("script");
    script.id = "estudiemosSpeculationRules";
    script.type = "speculationrules";
    script.textContent = JSON.stringify({
      prefetch: [{
        source: "document",
        where: { href_matches: "/*" },
        eagerness: "moderate"
      }]
    });
    document.head.appendChild(script);
  }

  function readTheme() {
    var theme = DEFAULT_THEME;
    try {
      theme = localStorage.getItem(STORAGE_KEY) || DEFAULT_THEME;
    } catch (error) {}
    return theme === "light" ? "light" : "dark";
  }

  function applyTheme(theme, notify, instant) {
    var next = theme === "dark" ? "dark" : "light";
    if (instant) root.classList.add("theme-syncing");
    root.classList.toggle("theme-dark", next === "dark");
    root.classList.toggle("theme-light", next === "light");
    root.dataset.theme = next;
    var themeColor = document.querySelector('meta[name="theme-color"]');
    if (themeColor) themeColor.setAttribute("content", root.classList.contains('workspace-ui') ? next === 'dark' ? '#090c10' : '#f4f5f7' : next === "dark" ? "#0f172a" : "#edf1f5");
    if (instant) {
      requestAnimationFrame(function () {
        requestAnimationFrame(function () {
          root.classList.remove("theme-syncing");
        });
      });
    }
    if (notify) {
      window.dispatchEvent(new CustomEvent("estudiemos:theme-change", { detail: { theme: next } }));
    }
  }

  function saveTheme(theme) {
    var next = theme === "dark" ? "dark" : "light";
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch (error) {}
    applyTheme(next, true);
    window.dispatchEvent(new CustomEvent("estudiemos:data-change", { detail: { key: STORAGE_KEY } }));
  }

  function loadSmoothNavigation() {
    if (document.querySelector('script[src*="scripts/smooth-nav.js"]')) return;

    var rootPath = getRootPath();
    try {
      window.EstudiemosRoot = new URL(rootPath || "./", location.href).pathname;
    } catch (error) {
      window.EstudiemosRoot = rootPath || "./";
    }
    var script = document.createElement("script");
    script.src = rootPath + "scripts/smooth-nav.js?v=20261217-entry";
    script.defer = true;
    document.head.appendChild(script);
  }

  function registerServiceWorkerEarly() {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    try {
      var rootPath = getRootPath();
      var workerUrl = new URL(rootPath + "service-worker.js", location.href);
      var scopeUrl = new URL(rootPath || "./", location.href);
      navigator.serviceWorker.register(workerUrl.href, { scope: scopeUrl.pathname }).catch(function () {});
    } catch (error) {}
  }

  function syncHomeLinks() {
    var href = window.EstudiemosRoot || "./";
    document.querySelectorAll(".brand").forEach(function (link) {
      link.setAttribute("href", href);
    });
  }

  normalizeAppLaunch();
  installEarlyThemeStyles();
  loadWorkspaceChrome();
  applyTheme(readTheme(), false);
  if (!document.querySelector('script[data-app-feedback]')) {
    var feedback = document.createElement('script');
    feedback.src = getRootPath() + 'scripts/app-feedback.js?v=20261028';
    feedback.dataset.appFeedback = '';
    document.head.appendChild(feedback);
  }
  loadProfessionalStyleEarly();
  registerServiceWorkerEarly();
  // Invitation pages use native links and handle joining themselves.
  if (!/^\/materia\/[A-HJ-NP-Z2-9]{10}\/?$/i.test(location.pathname)) {
    if (!document.querySelector('template[data-home-styles]')) installSpeculationRules();
    loadSmoothNavigation();
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", syncHomeLinks);
  } else {
    syncHomeLinks();
  }

  window.EstudiemosTheme = {
    key: STORAGE_KEY,
    get: readTheme,
    set: saveTheme,
    sync: function () {
      applyTheme(readTheme(), true, true);
    }
  };

  function syncThemeInstantly() {
    applyTheme(readTheme(), true, true);
  }

  window.addEventListener("pageshow", syncThemeInstantly);
  window.addEventListener("pageshow", syncHomeLinks);
  window.addEventListener("pagereveal", syncThemeInstantly);
  window.addEventListener("popstate", syncThemeInstantly, true);

  document.addEventListener("visibilitychange", function () {
    if (!document.hidden) syncThemeInstantly();
  });

  window.addEventListener("storage", function (event) {
    if (event.key === STORAGE_KEY) syncThemeInstantly();
  });
})();
