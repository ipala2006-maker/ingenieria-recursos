(function () {
  if (window.__estudiemosPomodoroInstalled) return;

  const topbar = document.querySelector(".topbar");
  if (!topbar) return;

  window.__estudiemosPomodoroInstalled = true;

  const SCRIPT_URL = document.currentScript?.src || new URL("scripts/pomodoro.js", location.href).href;
  const STORAGE_KEY = "estudiemos_pomodoro";
  const timerSync = window.EstudiemosPomodoroSync;
  let timerAccountId = window.EstudiemosAccount?.getUser()?.id || localStorage.getItem('estudiemos_cloud_user') || 'guest';
  let timerDeviceId = localStorage.getItem('estudiemos_pomodoro_device');
  if (!timerDeviceId) {
    timerDeviceId = window.crypto?.randomUUID?.() || 'device_'+Math.random().toString(36).slice(2);
    localStorage.setItem('estudiemos_pomodoro_device', timerDeviceId);
  }
  let sharedTimer = null;
  const STREAK_STORAGE_KEY = "estudiemos_pomodoro_streak";
  const MOBILE_FLOATING_KEY = "estudiemos_pomodoro_mobile_floating";
  const DEFAULT_CONFIG = { blocks: 4, study: 25, break: 5 };
  const goals = window.EstudiemosStudyGoal;
  const STREAK_REMINDER_SLOTS = [
    { id: "12:00", minutes: 12 * 60 },
    { id: "14:30", minutes: 14 * 60 + 30 },
    { id: "17:00", minutes: 17 * 60 },
    { id: "19:30", minutes: 19 * 60 + 30 },
    { id: "22:00", minutes: 22 * 60 }
  ];
  const MAX_MINUTES = 59;
  const MINUTE_VALUES = MAX_MINUTES + 1;
  let state = loadState();
  const cachedSharedTimer = timerSync?.normalize(localStorage.getItem(timerSync.KEY));
  if (cachedSharedTimer?.updatedAt === state.sharedUpdatedAt && cachedSharedTimer?.writer === state.sharedWriter) sharedTimer = cachedSharedTimer;
  let streakState = loadStreakState();
  let timerId = 0;
  let audioContext = null;
  let audioUnlockPromise = null;
  let alarmInterval = 0;
  let alarmActive = false;
  let alarmGeneration = 0;
  let ambientGain = null;
  let ambientNodes = [];
  let ambientIntervals = [];
  let ambientPlaying = false;
  let wheelTouch = null;
  let dragState = null;
  let draggedPosition = null;
  let pipWindow = null;
  let pipOpening = false;
  let pipDial = null;
  let pipDialPreview = null;
  let videoPip = null;
  let videoPipDrawTimer = 0;
  let videoPipOpening = false;
  let wakeLock = null;
  let wakeLockRequest = null;
  let serviceWorkerRegistration = null;
  let streakViewMonth = new Date().getMonth();
  let streakViewYear = new Date().getFullYear();
  let streakChartRange = "week";
  let streakChartValues = [];
  let streakChartSelected = -1;
  const streakDates = {};
  function streakDate(kind, options, date) {
    return (streakDates[kind] ||= new Intl.DateTimeFormat("es-AR", options)).format(date);
  }
  let lastStudySecond = -1;
  let streakReminderTimer = 0;
  let streakReminderBusy = false;
  let streakReminderCleanupKey = '';
  const streakReminderNotices = new Set();
  let goalPromptedFor = '';
  let goalReturnFocus = null;
  let goalAutomatic = false;
  let goalUserId = window.EstudiemosAccount?.getUser()?.id || 'guest';
  let androidNotificationPermission = "unknown";
  let androidAlertPermission = "unknown";
  let focusDepth = null;
  let timerDial = null;
  let timerDialPreview = null;
  let focusDepthRequested = false;
  let focusDepthGeneration = 0;
  const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)");
  reducedMotion.addEventListener("change", () => {
    focusDepth?.dispose();
    focusDepth = null;
    focusDepthRequested = false;
    focusDepthGeneration += 1;
    if (isOpen()) prepareFocusDepth();
  });

  addButton();
  addMenu();
  addStreakButton();
  addNotificationAlertButton();
  addStreakMenu();
  addGoalDialog();
  bindEvents();
  registerDeviceSupport();
  receiveSharedTimer();
  reconcileTimer(false);
  render();
  startTickerIfNeeded();
  restoreMobileFloating();
  syncStreakWithAndroid();
  syncPomodoroWithAndroid();
  startStreakReminderChecks();
  openPomodoroFromUrl();
  if (state.running) requestWakeLock();
  window.EstudiemosAccount?.whenReady().then(result => { if (!result.session || window.EstudiemosAccount.isSynchronized()) maybeAskStudyGoal(); });

  // All home controls share the existing timer, persistence and native sync.
  window.EstudiemosStudy = Object.freeze({ snapshot: homeSnapshot, history: studyHistory, toggle: toggleTimer, skip: skipPhase, configure: applyConfigValue, seek: setRemaining, alarm: configureAlarm, previewAlarm });
  window.dispatchEvent(new CustomEvent("estudiemos:study-ready"));

  function homeSnapshot() {
    const summary = streakSummary();
    const remaining = Math.max(0, Math.ceil(state.running ? preciseRemainingSeconds() : state.remaining));
    const total = durationSeconds(state.phase);
    const days = Array.from({ length: 7 }, (_, index) => {
      const date = dateKey(index - 6);
      return { date, minutes: Math.max(0, Number(streakState.days[date]) || 0) };
    });
    return {
      ...summary, days, remaining, running: state.running, alarm: alarmActive,
      phase: state.phase, block: state.currentBlock, blocks: state.config.blocks,
      config: { ...state.config }, autoStart: state.autoStart, alarmMode: state.alarmMode, alarmVolume: state.alarmVolume,
      progress: total > 0 ? Math.min(1, Math.max(0, 1 - remaining / total)) : 0,
      weekMinutes: days.reduce((sum, day) => sum + day.minutes, 0)
    };
  }

  function addButton() {
    let nav = topbar.querySelector(".topbar__nav");
    if (!nav) {
      nav = document.createElement("nav");
      nav.className = "topbar__nav";
      nav.setAttribute("aria-label", "Acciones rápidas");
      topbar.appendChild(nav);
    }

    if (nav.querySelector("[data-pomodoro-open]")) return;

    const button = document.createElement("button");
    button.className = "topbar__link topbar-icon-btn pomodoro-top-btn";
    button.type = "button";
    button.dataset.pomodoroOpen = "true";
    button.setAttribute("aria-label", "Abrir temporizador por bloques");
    button.setAttribute("aria-expanded", "false");
    button.title = "Temporizador Pomodoro";
    button.innerHTML = icon("timer");

    const agendaButton = nav.querySelector(".agenda-top-btn");
    if (agendaButton) agendaButton.insertAdjacentElement("afterend", button);
    else nav.prepend(button);
  }

  // Moving the dial changes the deadline, never the credited study duration.
  function setRemaining(seconds) {
    if (!Number.isFinite(Number(seconds))) return;
    adoptTimerState();
    reconcileTimer(false);
    captureStudyProgress();
    flushStudyCredit();
    stopAlarm();
    const remaining = Math.min(MAX_MINUTES * 60, Math.max(60, Math.round(Number(seconds))));
    const key = state.phase === "break" ? "break" : "study";
    if (remaining > durationSeconds(state.phase)) state.config[key] = Math.ceil(remaining / 60);
    state.remaining = remaining;
    state.endAt = state.running ? safeEndTime(remaining) : 0;
    state.studyCreditAt = state.running && state.phase === "study" ? Date.now() : 0;
    saveState();
    render();
  }

  function configureAlarm(key, value) {
    adoptTimerState();
    if (key === "mode" && ["digital", "bell", "chime", "pulse"].includes(value)) state.alarmMode = value;
    else if (key === "volume") state.alarmVolume = Math.max(0.15, volumeNumber(value, state.alarmVolume, 2));
    else if (key === "auto") {
      state.autoStart = value === true;
      state.autoStartConfigured = true;
    }
    else return;
    saveState();
    render();
  }

  async function previewAlarm() {
    await prepareAudio(true);
    if (!alarmActive) playAlarmPattern();
  }

  function studyHistory(range = "week", offset = 0) {
    const count = range === "month" ? 30 : 7;
    const page = Math.max(-120, Math.min(0, Math.trunc(Number(offset) || 0)));
    return Array.from({ length: count }, (_, index) => {
      const date = dateKey(index - count + 1 + page * count);
      return { date, minutes: Math.max(0, Number(streakState.days[date]) || 0) };
    });
  }

  function openPomodoroFromUrl() {
    const url = new URL(window.location.href);
    if (url.searchParams.get("pomodoro") !== "1") return;
    openMenu();
    url.searchParams.delete("pomodoro");
    history.replaceState(history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }

  function addStreakButton() {
    const nav = topbar.querySelector(".topbar__nav");
    if (!nav || nav.querySelector("[data-streak-open]")) return;
    const button = document.createElement("button");
    button.className = "topbar__link topbar-icon-btn streak-top-btn";
    button.type = "button";
    button.dataset.streakOpen = "true";
    button.setAttribute("aria-label", "Abrir racha de estudio");
    button.setAttribute("aria-expanded", "false");
    button.title = "Racha de estudio";
    button.innerHTML = icon("streak");
    nav.appendChild(button);
  }

  function addNotificationAlertButton() {
    const nav = topbar.querySelector(".topbar__nav");
    if (!nav || nav.querySelector("[data-streak-notification-enable]")) return;
    const button = document.createElement("button");
    button.className = "topbar__link topbar-icon-btn notification-alert-top-btn";
    button.type = "button";
    button.dataset.streakNotificationEnable = "true";
    button.setAttribute("aria-label", "Activar recordatorios de estudio");
    button.title = "Activar recordatorios de estudio";
    button.innerHTML = icon("alert");
    nav.appendChild(button);
    renderNotificationAlert();
  }

  function addStreakMenu() {
    if (document.querySelector(".streak-menu")) return;
    const menu = document.createElement("section");
    menu.className = "streak-menu";
    menu.setAttribute("aria-hidden", "true");
    menu.innerHTML = `
      <div class="streak-menu__panel" role="dialog" aria-modal="false" aria-label="Racha de estudio">
        <header class="streak-menu__head">
          <div>
            <p class="tray-kicker">Presencia Pomodoro</p>
            <h2>Racha de estudio</h2>
          </div>
          <button class="streak-menu__close" type="button" data-streak-close aria-label="Cerrar racha">${icon("close")}</button>
        </header>

        <div class="streak-menu__summary">
          <span class="streak-menu__mark" aria-hidden="true">${icon("streak")}</span>
          <span class="streak-menu__main">
            <small>Racha actual</small>
            <strong data-streak-current>0 días</strong>
          </span>
          <span class="streak-menu__progress" data-streak-progress>0/25 min hoy</span>
        </div>
        <div class="streak-time-summary" aria-label="Tiempo de estudio acumulado">
          <span><small>Hoy</small><strong data-streak-time-today>0 min</strong></span>
          <span><small>Semana</small><strong data-streak-time-week>0 min</strong></span>
        </div>
        <p class="streak-menu__message" data-streak-detail>Completá 25 min para iniciar tu racha.</p>
        <button type="button" class="streak-goal-edit" data-streak-goal-open title="Cambiar objetivo diario">${icon('settings')}<span data-streak-goal-label>Objetivo diario: 25 min</span></button>

        <section class="streak-chart" aria-label="Tiempo de estudio">
          <header class="streak-chart__head">
            <div><small>TIEMPO DE ESTUDIO</small><strong data-streak-chart-total>0 h</strong></div>
            <div class="streak-chart__range" role="group" aria-label="Período del gráfico">
              <button type="button" data-streak-chart-range="week" aria-pressed="true">Semana</button>
              <button type="button" data-streak-chart-range="month" aria-pressed="false">Mes</button>
            </div>
          </header>
          <div class="streak-chart__plot" data-streak-chart role="slider" tabindex="0" aria-label="Día del gráfico de estudio" aria-valuemin="0" aria-valuemax="6" aria-valuenow="6"></div>
          <output class="streak-chart__selection" data-streak-chart-selection></output>
          <footer><span data-streak-chart-period>Últimos 7 días</span><strong data-streak-chart-average>0 min por día</strong></footer>
        </section>

        <section class="streak-calendar" aria-label="Calendario de racha">
          <header class="streak-calendar__head">
            <strong data-streak-month></strong>
            <span>
              <button type="button" data-streak-month-change="-1" aria-label="Mes anterior">${icon("chevronUp")}</button>
              <button type="button" data-streak-month-change="1" aria-label="Mes siguiente">${icon("chevronDown")}</button>
            </span>
          </header>
          <div class="streak-calendar__weekdays" aria-hidden="true"><span>L</span><span>M</span><span>M</span><span>J</span><span>V</span><span>S</span><span>D</span></div>
          <div class="streak-calendar__grid" data-streak-calendar></div>
        </section>

        <div class="streak-menu__footer">
          <span>Últimos 7 días</span>
          <strong data-streak-week>0 activos</strong>
        </div>
      </div>
    `;
    document.body.appendChild(menu);
  }

  function addGoalDialog() {
    const style = document.createElement('link');
    style.rel = 'stylesheet'; style.href = new URL('../styles/study-goal.css?v=20261010', SCRIPT_URL);
    document.head.appendChild(style);
    const dialog = document.createElement('dialog');
    dialog.className = 'study-goal-dialog'; dialog.dataset.studyGoalDialog = '';
    dialog.setAttribute('aria-labelledby', 'studyGoalTitle');
    dialog.innerHTML = `<form data-study-goal-form>
      <header><h2 id="studyGoalTitle">Tu objetivo diario</h2><button type="button" data-study-goal-close aria-label="Cerrar objetivo diario">${icon('close')}</button></header>
      <label for="studyGoalMinutes">¿Cuántos minutos querés estudiar por día?</label>
      <div class="study-goal-value"><input id="studyGoalMinutes" name="minutes" type="number" min="1" max="720" step="1" required inputmode="numeric"><span>min</span></div>
      <div class="study-goal-presets" role="group" aria-label="Objetivos diarios"><button type="button" data-study-goal-preset="15">15 min</button><button type="button" data-study-goal-preset="25">25 min</button><button type="button" data-study-goal-preset="45">45 min</button><button type="button" data-study-goal-preset="60">1 h</button></div>
      <p>Tu día de racha se suma al completar este tiempo.</p>
      <button type="submit" class="study-goal-save">Guardar objetivo</button>
    </form>`;
    document.body.appendChild(dialog);
    dialog.querySelector('form').addEventListener('submit', event => {
      event.preventDefault();
      const input = event.currentTarget.elements.minutes;
      const minutes = Number(input.value);
      if (!goals.validMinutes(minutes)) { input.reportValidity(); return; }
      streakState = loadStreakState();
      goals.set(streakState, minutes, dateKey(0));
      saveStreakState(); renderStreak(); renderTimerOnly(); dialog.close();
    });
    dialog.addEventListener('close', () => goalReturnFocus?.isConnected && goalReturnFocus.focus({preventScroll:true}));
    dialog.addEventListener('input', () => {
      const value = dialog.querySelector('input').value;
      dialog.querySelectorAll('[data-study-goal-preset]').forEach(button => button.setAttribute('aria-pressed', String(button.dataset.studyGoalPreset === value)));
    });
  }

  function openStudyGoal(automatic = false) {
    const dialog = document.querySelector('[data-study-goal-dialog]');
    if (!dialog || dialog.open) return;
    goalReturnFocus = document.activeElement;
    goalAutomatic = automatic;
    dialog.querySelector('input').value = goals.read(streakState).minutes;
    dialog.dispatchEvent(new Event('input'));
    dialog.showModal();
  }

  function maybeAskStudyGoal() {
    if (window.EstudiemosOnboarding?.pending()) return;
    if (!window.EstudiemosAccount?.getUser() && !window.EstudiemosAndroid && !window.navigator?.standalone && !matchMedia('(display-mode: standalone)').matches) return;
    if (window.EstudiemosClasses?.pendingLaunch?.()) return;
    if (document.querySelector('dialog[open]') || ['clase','materia'].some(key=>new URLSearchParams(location.hash.slice(1)).has(key)) || ['clase','materia','materias','uploadClass'].some(key=>new URLSearchParams(location.search || '').has(key))) return;
    try { if (JSON.parse(sessionStorage.getItem('estudiemos_class_invite_v1') || 'null')?.expires > Date.now()) return; } catch (_) {}
    if (!document.body.classList.contains('workspace-home') || document.body.classList.contains('drive-library-page') || document.documentElement.classList.contains('rainmeter-widget')) return;
    streakState = loadStreakState();
    const identity = window.EstudiemosAccount?.getUser()?.id || 'guest';
    if (goals.read(streakState).configured || goalPromptedFor === identity) return;
    goalPromptedFor = identity;
    openStudyGoal(true);
  }

  function addMenu() {
    if (document.querySelector(".pomodoro-menu")) return;

    const menu = document.createElement("section");
    menu.className = "pomodoro-menu";
    menu.setAttribute("aria-hidden", "true");
    menu.innerHTML = `
      <div class="pomodoro-menu__panel" role="dialog" aria-modal="false" aria-label="Temporizador Pomodoro">
        <header class="pomodoro-head">
          <div>
            <p class="tray-kicker">Temporizador Pomodoro</p>
            <h2>Sesión por bloques</h2>
          </div>
          <div class="pomodoro-head__actions">
            <button class="pomodoro-icon-btn" type="button" data-pomodoro-popout aria-label="Abrir temporizador flotante" title="Abrir fuera de la página">${icon("popout")}</button>
            <button class="pomodoro-icon-btn" type="button" data-pomodoro-close aria-label="Cerrar temporizador" title="Cerrar">${icon("close")}</button>
          </div>
        </header>

        <div class="pomodoro-workbench"><div class="pomodoro-focus">
        <div class="pomodoro-cycle-status">
          <span data-pomodoro-cycle>Bloque 1 de 4</span>
          <strong data-pomodoro-phase>Estudio</strong>
        </div>

        <p class="pomodoro-platform-note" data-pomodoro-platform-note hidden></p>

        <div class="pomodoro-timer">
          <div class="study-dial" data-pomodoro-dial role="slider" tabindex="0" aria-label="Minutos restantes del bloque" aria-valuemin="1" aria-valuemax="59" aria-valuenow="25"><i aria-hidden="true"></i></div>
          <svg class="pomodoro-ring" viewBox="0 0 220 220" aria-hidden="true">
            <circle class="pomodoro-ring__track" cx="110" cy="110" r="96"></circle>
            <circle class="pomodoro-ring__progress" cx="110" cy="110" r="96"></circle>
          </svg>
          <div class="pomodoro-time">
            <strong data-pomodoro-time role="timer">25:00</strong>
            <span data-pomodoro-label>Estudio</span>
          </div>
        </div>

        <div class="pomodoro-controls">
          <button class="pomodoro-secondary-btn" type="button" data-pomodoro-reset aria-label="Reiniciar bloque actual" title="Reiniciar bloque">${icon("reset")}</button>
          <button class="pomodoro-start-btn" type="button" data-pomodoro-toggle>${icon("play")}<span>Empezar</span></button>
          <button class="pomodoro-secondary-btn" type="button" data-pomodoro-skip aria-label="Pasar al siguiente bloque" title="Siguiente bloque">${icon("skip")}</button>
        </div>

        </div><div class="pomodoro-preferences">
        <div class="pomodoro-streak" data-pomodoro-streak-panel>
          <span class="pomodoro-streak__icon" aria-hidden="true">${icon("streak")}</span>
          <span class="pomodoro-streak__copy">
            <strong data-pomodoro-streak>Racha: 0 días</strong>
            <small data-pomodoro-streak-message>Completá 25 min para iniciar tu racha.</small>
          </span>
          <span class="pomodoro-streak__today" data-pomodoro-streak-today>0/25 min</span>
        </div>

        <button class="pomodoro-settings-toggle" type="button" data-pomodoro-config-toggle aria-expanded="false">
          ${icon("settings")}<span>Configuración del temporizador</span>${icon("chevronDown")}
        </button>
        <section class="pomodoro-settings-panel" data-pomodoro-config-panel hidden>
          <section class="pomodoro-session-group" aria-labelledby="pomodoroSessionHeading">
          <h3 id="pomodoroSessionHeading">Bloques de estudio</h3>
          <div class="pomodoro-config" aria-label="Configurar sesión">
            ${numberControl("blocks", "Bloques", "")}
            ${numberControl("study", "Estudio", "min")}
            ${numberControl("break", "Descanso", "min")}
          </div>

          <div class="pomodoro-summary">
            <span>Bloques completados hoy</span>
            <strong data-pomodoro-count>0</strong>
          </div>

          <div class="pomodoro-options pomodoro-options--single">
            <label class="pomodoro-switch">
              <input type="checkbox" data-pomodoro-auto />
              <span>Continuar automáticamente</span>
            </label>
            <div class="pomodoro-device-alerts" data-pomodoro-device-alerts-row>
              <span>${icon("bell")}<span>Avisos del dispositivo</span></span>
              <button type="button" data-pomodoro-device-alerts>Activar</button>
            </div>
          </div>
          </section>

          <section class="pomodoro-alarm-panel" aria-labelledby="pomodoroAlarmHeading">
            <h3 id="pomodoroAlarmHeading">Alarma</h3>
            <div class="pomodoro-sound-row">
              <label>
                Sonido
                <select data-pomodoro-alarm-mode>
                  <option value="digital">Digital</option>
                  <option value="bell">Campana</option>
                  <option value="chime">Carrillón</option>
                  <option value="pulse">Pulso</option>
                </select>
              </label>
            </div>
            <label class="pomodoro-volume">
              <span>Volumen de alarma</span>
              <input type="range" min="0.15" max="2" step="0.05" data-pomodoro-alarm-volume />
            </label>
            <button type="button" class="pomodoro-alarm-preview" data-pomodoro-alarm-preview>${icon("bell")}<span>Probar alarma</span></button>
          </section>
        </section>
        </div></div>
      </div>
    `;
    document.body.appendChild(menu);
    const popoutButton = menu.querySelector("[data-pomodoro-popout]");
    if (popoutButton) {
      popoutButton.hidden = !("documentPictureInPicture" in window) && !supportsMobileFloating();
      if (supportsMobileFloating()) {
        popoutButton.setAttribute("aria-label", "Minimizar temporizador");
        popoutButton.title = "Usar como ventana flotante";
      }
    }
  }

  function numberControl(key, label, suffix) {
    const minimum = key === "blocks" ? 1 : 0;
    const maximum = key === "blocks" ? "" : ` max="${MAX_MINUTES}"`;
    return `
      <div class="pomodoro-number-control">
        <span>${label}</span>
        <span class="pomodoro-wheel-control">
          <button type="button" data-pomodoro-step="-1" data-pomodoro-key="${key}" aria-label="Reducir ${label.toLowerCase()}">${icon("minus")}</button>
          <input type="number" min="${minimum}"${maximum} step="1" inputmode="numeric" data-pomodoro-value="${key}" aria-label="${label}" />
          <button type="button" data-pomodoro-step="1" data-pomodoro-key="${key}" aria-label="Aumentar ${label.toLowerCase()}">${icon("plus")}</button>
        </span>
        ${suffix ? `<small>${suffix}</small>` : ""}
      </div>
    `;
  }

  function bindEvents() {
    document.addEventListener("click", handleDocumentClick);
    const chart = document.querySelector("[data-streak-chart]");
    chart?.addEventListener("pointerdown", (event) => {
      const bounds = chart.getBoundingClientRect();
      const fraction = ((event.clientX - bounds.left) / bounds.width * 308 - 30) / 248;
      selectStreakChartPoint(Math.round(fraction * (streakChartValues.length - 1)));
    });
    chart?.addEventListener("keydown", (event) => {
      const movement = { ArrowLeft:-1, ArrowRight:1, ArrowDown:-1, ArrowUp:1 }[event.key];
      if (movement === undefined && !["Home", "End"].includes(event.key)) return;
      event.preventDefault();
      selectStreakChartPoint(event.key === "Home" ? 0 : event.key === "End" ? streakChartValues.length - 1 : streakChartSelected + movement);
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && isOpen()) closeMenu();
      if (event.key === "Escape" && isStreakOpen()) closeStreakMenu();
    });
    window.addEventListener("resize", () => {
      if (isOpen()) placeMenu();
      if (isStreakOpen()) placeStreakMenu();
    }, { passive: true });
    window.visualViewport?.addEventListener("resize", () => {
      if (isMobileFloating()) placeMenu();
    }, { passive: true });
    window.visualViewport?.addEventListener("scroll", () => {
      if (isMobileFloating()) placeMenu();
    }, { passive: true });
    window.addEventListener("pointermove", handleDragMove, { passive: false });
    window.addEventListener("pointerup", stopDragging, { passive: true });
    window.addEventListener("pointercancel", stopDragging, { passive: true });
    window.addEventListener("estudiemos:theme-change", renderPipControls);
    window.addEventListener("storage", (event) => {
      if (timerSync && event.key === timerSync.KEY) {receiveSharedTimer();return;}
      if (event.key !== STORAGE_KEY && event.key !== STREAK_STORAGE_KEY) return;
      if (event.key === STORAGE_KEY) {
        if (event.newValue === null && !readStoredTimer()) {
          state = loadState(); stopTicker(); render(); syncWakeLock();
        } else adoptTimerState();
        return;
      }
      if (event.key === STREAK_STORAGE_KEY) streakState = loadStreakState();
      clearCompletedStreakReminders();
      reconcileTimer(false);
      render();
      startTickerIfNeeded();
    });
    window.addEventListener("estudiemos-android-ready", () => {
      syncStreakWithAndroid();
      syncPomodoroWithAndroid();
      requestAndroidNotificationStatus();
      renderDeviceAlerts();
    });
    window.addEventListener("estudiemos:pomodoro-widget-action", () => {
      adoptTimerState();
      publishSharedTimer();
    });
    window.addEventListener("estudiemos-android-pomodoro-state", (event) => {
      const incoming = event.detail;
      if (!incoming || !Number.isFinite(Number(incoming.updatedAt)) || Number(incoming.updatedAt) <= Math.max(Number(state.updatedAt || 0), Number(readStoredTimer()?.updatedAt) || 0)) return;
      try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(incoming));
      } catch (_) {}
      adoptTimerState(incoming);
      publishSharedTimer();
    });
    window.addEventListener("estudiemos-android-notification-status", (event) => {
      androidNotificationPermission = event.detail?.permission || "unknown";
      renderDeviceAlerts();
      updateAndroidNotificationAlert(androidNotificationPermission);
    });
    window.addEventListener("estudiemos-android-inbox-status", event => {
      updateAndroidNotificationAlert(event.detail?.permission);
    });
    window.addEventListener("estudiemos:mobile-notifications", renderNotificationAlert);
    window.addEventListener("pageshow", refreshDeviceNotificationStatus);
    window.addEventListener("estudiemos:cloud-restored", () => {
      streakState = loadStreakState();
      receiveSharedTimer();
      clearCompletedStreakReminders();
      if (goalAutomatic && goals.read(streakState).configured) document.querySelector('[data-study-goal-dialog]')?.close();
      render();
      syncStreakWithAndroid();
    });
    window.addEventListener('estudiemos:account-ready', event => { if (!event.detail?.user) maybeAskStudyGoal(); });
    window.addEventListener('estudiemos:onboarding-finished', event => { if (event.detail?.status !== 'interrupted') maybeAskStudyGoal(); });
    window.addEventListener('estudiemos:classes-closed', maybeAskStudyGoal);
    window.addEventListener('estudiemos:account-synced', () => {receiveSharedTimer();publishSharedTimer();maybeAskStudyGoal();});
    window.addEventListener('estudiemos:account-change', event => {
      const identity = event.detail?.user?.id || 'guest';
      if (identity === goalUserId) return;
      goalUserId = identity;
      streakReminderCleanupKey = '';
      clearStreakReminders();
      document.querySelector('[data-study-goal-dialog]')?.close();
      goalPromptedFor = '';
    });
    document.addEventListener("visibilitychange", () => {
      if (videoPip) syncVideoPipPlayback();
      if (document.visibilityState !== "visible") return;
      adoptTimerState();
      reconcileTimer(true);
      resumeActiveAlarm();
      render();
      syncWakeLock();
      refreshDeviceNotificationStatus();
      maybeShowStreakReminder();
    });
    window.addEventListener("pagehide", () => {
      adoptTimerState();
      captureStudyProgress();
      flushStudyCredit();
      saveState();
    });
    window.addEventListener("focus", () => {
      resumeActiveAlarm();
      refreshDeviceNotificationStatus();
      maybeShowStreakReminder();
    });
    document.addEventListener("estudiemos:navigation", () => {
      if (isOpen()) placeMenu();
      closeStreakMenu();
      render();
    });

    const menu = document.querySelector(".pomodoro-menu");
    menu?.querySelector(".pomodoro-head")?.addEventListener("pointerdown", handleDragStart);
    menu?.addEventListener("change", handleMenuChange);
    menu?.addEventListener("wheel", handleNumberWheel, { passive: false });
    menu?.addEventListener("touchstart", handleWheelTouchStart, { passive: true });
    menu?.addEventListener("touchmove", handleWheelTouchMove, { passive: false });
    menu?.addEventListener("touchend", () => { wheelTouch = null; });
    import(new URL("timer-dial.js?v=20260909-depth2", SCRIPT_URL).href).then(({ attachTimerDial }) => {
      timerDial = attachTimerDial(menu.querySelector('[data-pomodoro-dial]'), {
        read: remainingSeconds, commit: setRemaining,
        preview: seconds => { timerDialPreview = seconds; renderTimerOnly(); }
      });
    }).catch(() => {});
  }

  function handleDocumentClick(event) {
    if (event.target.closest('[data-streak-goal-open]')) { openStudyGoal(); return; }
    if (event.target.closest('[data-study-goal-close]')) { document.querySelector('[data-study-goal-dialog]').close(); return; }
    const preset = event.target.closest('[data-study-goal-preset]');
    if (preset) {
      const input = document.getElementById('studyGoalMinutes'); input.value = preset.dataset.studyGoalPreset;
      input.dispatchEvent(new Event('input', {bubbles:true})); return;
    }
    const openButton = event.target.closest("[data-pomodoro-open]");
    const streakOpenButton = event.target.closest("[data-streak-open]");
    const notificationAlertButton = event.target.closest("[data-streak-notification-enable]");
    const menu = document.querySelector(".pomodoro-menu");
    const streakMenu = document.querySelector(".streak-menu__panel");

    if (notificationAlertButton) {
      event.preventDefault();
      event.stopPropagation();
      requestDeviceAlerts();
      return;
    }

    if (streakOpenButton) {
      event.preventDefault();
      event.stopPropagation();
      if (isStreakOpen()) closeStreakMenu();
      else openStreakMenu();
      return;
    }

    if (openButton) {
      event.preventDefault();
      event.stopPropagation();
      if (isOpen()) closeMenu();
      else openMenu();
      return;
    }

    if (event.target.closest("[data-agenda-open]")) {
      closeMenu();
      closeStreakMenu();
      return;
    }

    const streakCloseButton = event.target.closest("[data-streak-close]");
    const streakMonthButton = event.target.closest("[data-streak-month-change]");
    const streakRangeButton = event.target.closest("[data-streak-chart-range]");
    if (streakCloseButton) {
      closeStreakMenu();
      return;
    }
    if (streakMonthButton) {
      moveStreakMonth(Number(streakMonthButton.dataset.streakMonthChange) || 0);
      return;
    }
    if (streakRangeButton) {
      streakChartRange = streakRangeButton.dataset.streakChartRange === "month" ? "month" : "week";
      streakChartSelected = -1;
      renderStreakChart();
      return;
    }
    if (isStreakOpen() && streakMenu && !streakMenu.contains(event.target) && !window.EstudiemosScreens?.isActive(document.querySelector('.streak-menu'))) closeStreakMenu();

    if (!menu) return;
    const closeButton = event.target.closest("[data-pomodoro-close]");
    const popoutButton = event.target.closest("[data-pomodoro-popout]");
    const stepButton = event.target.closest("[data-pomodoro-step]");
    const toggleButton = event.target.closest("[data-pomodoro-toggle]");
    const resetButton = event.target.closest("[data-pomodoro-reset]");
    const skipButton = event.target.closest("[data-pomodoro-skip]");
    const configButton = event.target.closest("[data-pomodoro-config-toggle]");
    const soundSettingsButton = event.target.closest("[data-pomodoro-sound-settings]");
    const ambientButton = event.target.closest("[data-pomodoro-ambient-toggle]");
    const deviceAlertsButton = event.target.closest("[data-pomodoro-device-alerts]");

    if (closeButton) closeMenu();
    else if (popoutButton) openFloatingTimer();
    else if (stepButton) changeConfig(stepButton.dataset.pomodoroKey, Number(stepButton.dataset.pomodoroStep));
    else if (toggleButton) toggleTimer();
    else if (resetButton) resetTimer();
    else if (skipButton) skipPhase();
    else if (configButton) toggleConfigPanel(configButton);
    else if (soundSettingsButton) toggleSoundPanel(soundSettingsButton);
    else if (ambientButton) toggleAmbient();
    else if (deviceAlertsButton) requestDeviceAlerts();
    else if (event.target.closest("[data-pomodoro-alarm-preview]")) previewAlarm();
    else if (isOpen() && !isMobileFloating() && !menu.contains(event.target) && !window.EstudiemosScreens?.isActive(menu)) closeMenu();
  }

  function handleMenuChange(event) {
    const valueInput = event.target.closest("[data-pomodoro-value]");
    if (valueInput) {
      const key = valueInput.dataset.pomodoroValue;
      applyConfigValue(key, valueInput.value);
      valueInput.value = String(state.config[key]);
      return;
    }

    if (event.target.matches("[data-pomodoro-ambient-mode]")) {
      setAmbientMode(event.target.value);
      return;
    }

    if (event.target.matches("[data-pomodoro-alarm-mode]")) {
      state.alarmMode = event.target.value;
      saveState();
      renderPipControls();
      return;
    }

    if (event.target.matches("[data-pomodoro-ambient-volume]")) {
      setAmbientVolume(event.target.value);
      return;
    }

    if (event.target.matches("[data-pomodoro-alarm-volume]")) {
      state.alarmVolume = Math.max(0.15, volumeNumber(event.target.value, state.alarmVolume, 2));
      saveState();
      renderPipControls();
      return;
    }

    if (event.target.matches("[data-pomodoro-auto]")) {
      configureAlarm("auto", event.target.checked);
    }
  }

  function handleNumberWheel(event) {
    const wheel = event.target.closest("[data-pomodoro-wheel]");
    if (!wheel) return;
    event.preventDefault();
    changeConfig(wheel.dataset.pomodoroWheel, event.deltaY < 0 ? 1 : -1);
  }

  function handleWheelTouchStart(event) {
    const wheel = event.target.closest("[data-pomodoro-wheel]");
    if (!wheel || event.target.closest("input, button")) return;
    wheelTouch = { key: wheel.dataset.pomodoroWheel, y: event.touches[0].clientY };
  }

  function handleWheelTouchMove(event) {
    if (!wheelTouch) return;
    const y = event.touches[0].clientY;
    const distance = wheelTouch.y - y;
    if (Math.abs(distance) < 24) return;
    event.preventDefault();
    changeConfig(wheelTouch.key, distance > 0 ? 1 : -1);
    wheelTouch.y = y;
  }

  function changeConfig(key, difference) {
    if (!Object.prototype.hasOwnProperty.call(state.config, key)) return;
    const next = state.config[key] + difference;
    applyConfigValue(key, next);
    const input = document.querySelector(`[data-pomodoro-value="${key}"]`);
    if (input) input.value = String(state.config[key]);
    animateWheel(key, difference);
  }

  function animateWheel(key, difference) {
    const wheel = document.querySelector(`[data-pomodoro-wheel="${key}"]`);
    if (!wheel) return;
    const className = difference > 0 ? "is-rolling-up" : "is-rolling-down";
    wheel.classList.remove("is-rolling-up", "is-rolling-down");
    void wheel.offsetWidth;
    wheel.classList.add(className);
    window.setTimeout(() => wheel.classList.remove(className), 140);
  }

  function applyConfigValue(key, value) {
    adoptTimerState();
    if (!Object.prototype.hasOwnProperty.call(state.config, key)) return;
    reconcileTimer(false);
    captureStudyProgress();
    flushStudyCredit();
    const affectsCurrentPhase = (key === "study" && state.phase === "study") || (key === "break" && state.phase === "break");
    const elapsed = affectsCurrentPhase && state.running
      ? Math.max(0, durationSeconds(state.phase) - remainingSeconds())
      : 0;
    const next = configInteger(key, value, state.config[key]);
    state.config[key] = next;

    if (key === "blocks" && state.currentBlock > next) state.currentBlock = next;
    if (affectsCurrentPhase) {
      state.remaining = state.running
        ? Math.max(1, durationSeconds(state.phase) - elapsed)
        : durationSeconds(state.phase);
      if (state.running) state.endAt = safeEndTime(state.remaining);
      if (state.running && state.phase === "study") state.studyCreditAt = Date.now();
    }

    saveState();
    render();
  }

  function openMenu() {
    prepareAudio(true);
    closeStreakMenu();
    document.body.classList.remove("agenda-open");
    document.querySelector(".agenda-board")?.setAttribute("aria-hidden", "true");
    document.body.classList.add("pomodoro-open");
    document.querySelector(".pomodoro-menu")?.setAttribute("aria-hidden", "false");
    document.querySelector("[data-pomodoro-open]")?.setAttribute("aria-expanded", "true");
    window.EstudiemosScreens?.open(document.querySelector('.pomodoro-menu'), 'pomodoro', closeMenu);
    placeMenu();
    render();
    prepareFocusDepth();
  }

  function closeMenu() {
    setMobileFloating(false);
    document.body.classList.remove("pomodoro-open");
    document.querySelector(".pomodoro-menu")?.setAttribute("aria-hidden", "true");
    document.querySelector("[data-pomodoro-open]")?.setAttribute("aria-expanded", "false");
  }

  function isOpen() {
    return document.body.classList.contains("pomodoro-open");
  }

  function openStreakMenu() {
    closeMenu();
    window.dispatchEvent(new CustomEvent("estudiemos:close-agenda"));
    const now = new Date();
    streakViewMonth = now.getMonth();
    streakViewYear = now.getFullYear();
    document.body.classList.add("streak-open");
    document.querySelector(".streak-menu")?.setAttribute("aria-hidden", "false");
    document.querySelector("[data-streak-open]")?.setAttribute("aria-expanded", "true");
    window.EstudiemosScreens?.open(document.querySelector('.streak-menu'), 'progress', closeStreakMenu);
    renderStreakMenu();
    requestAnimationFrame(placeStreakMenu);
  }

  function closeStreakMenu() {
    document.body.classList.remove("streak-open");
    document.querySelector(".streak-menu")?.setAttribute("aria-hidden", "true");
    document.querySelector("[data-streak-open]")?.setAttribute("aria-expanded", "false");
  }

  function isStreakOpen() {
    return document.body.classList.contains("streak-open");
  }

  function placeStreakMenu() {
    const button = document.querySelector("[data-streak-open]");
    const panel = document.querySelector(".streak-menu__panel");
    if (!button || !panel || !isStreakOpen() || panel.closest('.workspace-tool-screen')) return;
    const buttonRect = button.getBoundingClientRect();
    const width = Math.min(340, window.innerWidth - 20);
    const rail = document.documentElement.classList.contains('workspace-frame') && window.innerWidth > 900;
    const left = Math.min(window.innerWidth - width - 10, Math.max(10, rail ? buttonRect.right + 12 : buttonRect.right - width));
    panel.style.width = `${width}px`;
    panel.style.left = `${left}px`;
    panel.style.top = `${Math.min(buttonRect.bottom + 8, Math.max(10, window.innerHeight - panel.offsetHeight - 10))}px`;
  }

  function moveStreakMonth(direction) {
    const next = new Date(streakViewYear, streakViewMonth + direction, 1);
    streakViewMonth = next.getMonth();
    streakViewYear = next.getFullYear();
    renderStreakMenu();
    placeStreakMenu();
  }

  function supportsMobileFloating() {
    return window.matchMedia("(max-width: 760px), (pointer: coarse)").matches;
  }

  function isMobileFloating() {
    return document.querySelector(".pomodoro-menu")?.classList.contains("is-mobile-floating") || false;
  }

  function toggleMobileFloating() {
    setMobileFloating(!isMobileFloating());
    if (!isMobileFloating() && isOpen()) window.EstudiemosScreens?.open(document.querySelector('.pomodoro-menu'), 'pomodoro', closeMenu);
    if (!isOpen()) openMenu();
    else placeMenu();
  }

  function setMobileFloating(enabled) {
    const active = Boolean(enabled && supportsMobileFloating());
    const menu = document.querySelector(".pomodoro-menu");
    const button = document.querySelector("[data-pomodoro-popout]");
    menu?.classList.toggle("is-mobile-floating", active);
    document.body.classList.toggle("pomodoro-mobile-floating", active);
    button?.classList.toggle("is-active", active);
    if (button && !("documentPictureInPicture" in window)) {
      button.setAttribute("aria-label", active ? "Expandir temporizador" : "Minimizar temporizador");
      button.title = active ? "Volver al temporizador completo" : "Usar como ventana flotante";
    }
    if (active) { window.EstudiemosScreens?.release(menu); closeConfigPanel(); }
    try { localStorage.setItem(MOBILE_FLOATING_KEY, active ? "true" : "false"); } catch (error) {}
  }

  function restoreMobileFloating() {
    let saved = false;
    try { saved = localStorage.getItem(MOBILE_FLOATING_KEY) === "true"; } catch (error) {}
    if (!saved || !state.running || !supportsMobileFloating()) return;
    setMobileFloating(true);
    document.body.classList.add("pomodoro-open");
    document.querySelector(".pomodoro-menu")?.setAttribute("aria-hidden", "false");
    document.querySelector("[data-pomodoro-open]")?.setAttribute("aria-expanded", "true");
    placeMenu();
  }

  function placeMenu() {
    const button = document.querySelector("[data-pomodoro-open]");
    const menu = document.querySelector(".pomodoro-menu");
    if (!button || !menu || menu.classList.contains('workspace-tool-screen')) return;

    if (isMobileFloating()) {
      draggedPosition = null;
      const viewport = window.visualViewport;
      const visibleLeft = viewport?.offsetLeft || 0;
      const visibleTop = viewport?.offsetTop || 0;
      const visibleWidth = viewport?.width || window.innerWidth;
      const visibleHeight = viewport?.height || window.innerHeight;
      const left = Math.max(8, visibleLeft + visibleWidth - menu.offsetWidth - 12);
      const top = Math.max(8, visibleTop + visibleHeight - menu.offsetHeight - 12);
      menu.style.left = `${Math.round(left)}px`;
      menu.style.right = "auto";
      menu.style.top = `${Math.round(top)}px`;
      menu.style.bottom = "auto";
      return;
    }

    if (window.innerWidth <= 760) {
      draggedPosition = null;
      menu.style.removeProperty("left");
      menu.style.removeProperty("right");
      menu.style.removeProperty("top");
      menu.style.setProperty("--pomodoro-top", "10px");
      menu.style.setProperty("--pomodoro-right", "10px");
      return;
    } else if (draggedPosition) {
      applyDraggedPosition(menu, draggedPosition.left, draggedPosition.top);
      return;
    }

    const rect = button.getBoundingClientRect();
    const rail = document.documentElement.classList.contains('workspace-frame') && window.innerWidth > 900;
    const width = menu.offsetWidth;
    const left = Math.min(window.innerWidth - width - 10, Math.max(10, rail ? rect.right + 12 : rect.right - width));
    const top = Math.max(10, Math.min(rail ? rect.top : rect.bottom + 10, window.innerHeight - menu.offsetHeight - 10));
    const right = Math.max(10, window.innerWidth - left - width);
    menu.style.setProperty("--pomodoro-top", `${Math.round(top)}px`);
    menu.style.setProperty("--pomodoro-right", `${Math.round(right)}px`);
  }

  function handleDragStart(event) {
    if (event.button !== 0 || window.innerWidth <= 760) return;
    if (event.target.closest("button, input, select, textarea, a, [role='button']")) return;

    const menu = document.querySelector(".pomodoro-menu");
    if (!menu || !isOpen() || menu.classList.contains("workspace-tool-screen")) return;
    const rect = menu.getBoundingClientRect();
    dragState = {
      pointerId: event.pointerId,
      offsetX: event.clientX - rect.left,
      offsetY: event.clientY - rect.top
    };
    menu.classList.add("is-dragging");
    event.currentTarget.setPointerCapture?.(event.pointerId);
    event.preventDefault();
  }

  function handleDragMove(event) {
    if (!dragState || event.pointerId !== dragState.pointerId) return;
    const menu = document.querySelector(".pomodoro-menu");
    if (!menu) return;
    event.preventDefault();
    applyDraggedPosition(menu, event.clientX - dragState.offsetX, event.clientY - dragState.offsetY);
  }

  function applyDraggedPosition(menu, left, top) {
    const margin = 8;
    const maximumLeft = Math.max(margin, window.innerWidth - menu.offsetWidth - margin);
    const maximumTop = Math.max(margin, window.innerHeight - Math.min(menu.offsetHeight, window.innerHeight - margin * 2) - margin);
    const nextLeft = Math.min(maximumLeft, Math.max(margin, left));
    const nextTop = Math.min(maximumTop, Math.max(margin, top));
    draggedPosition = { left: nextLeft, top: nextTop };
    menu.style.left = `${Math.round(nextLeft)}px`;
    menu.style.right = "auto";
    menu.style.top = `${Math.round(nextTop)}px`;
  }

  function stopDragging(event) {
    if (!dragState || (event.pointerId != null && event.pointerId !== dragState.pointerId)) return;
    dragState = null;
    document.querySelector(".pomodoro-menu")?.classList.remove("is-dragging");
  }

  async function openFloatingTimer() {
    if (supportsMobileFloating()) {
      if (isMobileFloating()) {
        setMobileFloating(false);
        window.EstudiemosScreens?.open(document.querySelector('.pomodoro-menu'), 'pomodoro', closeMenu);
        placeMenu();
        return;
      }

      const opened = await openVideoPictureInPicture();
      if (opened) {
        setPlatformNote("");
        closeMenu();
        return;
      }

      setPlatformNote(isIOS()
        ? "iPhone no permite mostrar una app web instalada en la isla dinámica ni en Picture-in-Picture. Se mantiene el modo compacto dentro de Estudiemos."
        : "Este navegador no habilitó Picture-in-Picture. Se mantiene el modo compacto dentro de Estudiemos.");
      setMobileFloating(true);
      placeMenu();
      return;
    }
    if (!("documentPictureInPicture" in window)) return;
    // Keep the timer in its opener, including older installed Windows shortcuts.
    if (pipWindow && !pipWindow.closed) {
      pipWindow.focus();
      closeMenu();
      return;
    }
    if (pipOpening) return;

    pipOpening = true;
    try {
      prepareAudio();
      pipWindow = await window.documentPictureInPicture.requestWindow({
        width: 320,
        height: 360,
        disallowReturnToOpener: false
      });
      const targetWindow = pipWindow;
      buildFloatingTimer(targetWindow);
      targetWindow.addEventListener("pagehide", () => {
        if (pipWindow !== targetWindow) return;
        pipWindow = null; pipDial = null; pipDialPreview = null;
      }, { once: true });
      setPlatformNote("");
      closeMenu();
      render();
    } catch (error) {
      const failedWindow = pipWindow;
      pipWindow = null; pipDial = null; pipDialPreview = null;
      try { failedWindow?.close(); } catch (_) {}
      setPlatformNote("No pudimos abrir la ventana flotante. Volvé a tocar el botón; el temporizador sigue en Estudiemos.");
    } finally {
      pipOpening = false;
    }
  }

  function buildFloatingTimer(targetWindow) {
    const doc = targetWindow.document;
    doc.documentElement.lang = "es";
    doc.head.innerHTML = `<meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1">`;
    doc.title = "Temporizador Pomodoro - Estudiemos";
    doc.documentElement.style.setProperty("--font", getComputedStyle(document.body).fontFamily);
    loadFloatingFont(targetWindow);
    const style = doc.createElement("style");
    style.textContent = floatingTimerStyles();
    doc.head.appendChild(style);
    doc.body.innerHTML = `
      <main class="floating-timer" data-pip-root>
        <header>
          <div class="floating-heading"><strong data-pip-phase>Estudio</strong><small data-pip-cycle></small></div>
          <nav aria-label="Ventana flotante">
            <button type="button" data-pip-settings-toggle aria-label="Configurar sesión" title="Configurar sesión" aria-expanded="false" aria-controls="floating-settings">${icon("settings")}</button>
            <button type="button" data-pip-close aria-label="Cerrar ventana flotante" title="Cerrar">${icon("close")}</button>
          </nav>
        </header>
        <section class="floating-core">
          <div class="floating-stage">
          <div class="floating-clock" data-pip-dial role="slider" tabindex="0" aria-label="Minutos restantes" aria-valuemin="1" aria-valuemax="59" aria-valuenow="25" aria-valuetext="25 minutos restantes">
            <svg viewBox="0 0 220 220" aria-hidden="true">
              <circle class="track" cx="110" cy="110" r="96"></circle>
              <circle class="progress" data-pip-progress cx="110" cy="110" r="96"></circle>
            </svg>
            <div class="floating-clock__text"><strong data-pip-time>25:00</strong><span data-pip-label>Bloque 1</span></div>
            <div class="floating-clock__orbit" aria-hidden="true"><i></i></div>
          </div>
          </div>
          <div class="floating-actions">
          <div class="floating-controls" aria-label="Controles del temporizador">
            <button type="button" data-pip-reset aria-label="Reiniciar bloque" title="Reiniciar">${icon("reset")}</button>
            <button class="primary" type="button" data-pip-toggle>${icon("play")}<span>Empezar</span></button>
            <button type="button" data-pip-skip aria-label="Siguiente bloque" title="Siguiente">${icon("skip")}</button>
          </div>
          <div class="floating-adjust">
            <button type="button" data-pip-adjust="-1" aria-label="Restar un minuto" title="Restar un minuto">${icon("minus")}</button>
            <span data-pip-remaining>25 min</span>
            <button type="button" data-pip-adjust="1" aria-label="Sumar un minuto" title="Sumar un minuto">${icon("plus")}</button>
          </div>
          </div>
        </section>
        <section class="floating-settings" id="floating-settings" data-pip-settings-panel aria-label="Configuración de la sesión" hidden>
          <section class="floating-session" aria-labelledby="floating-session-heading">
          <h2 id="floating-session-heading">Bloques de estudio</h2>
          <div class="floating-config">
            ${floatingNumberControl("blocks", "Bloques", "")}
            ${floatingNumberControl("study", "Estudio", "min")}
            ${floatingNumberControl("break", "Descanso", "min")}
          </div>
          <div class="floating-summary"><span>Bloques completados hoy</span><strong data-pip-count>0</strong></div>
          <label class="floating-auto"><input type="checkbox" data-pip-auto><span>Continuar automáticamente</span></label>
          </section>
          <section class="floating-sounds" aria-labelledby="floating-alarm-heading">
            <h2 id="floating-alarm-heading">Alarma</h2>
            <label>Sonido
              <select data-pip-alarm-mode>
                <option value="digital">Digital</option><option value="bell">Campana</option>
                <option value="chime">Carrillón</option><option value="pulse">Pulso</option>
              </select>
            </label>
            <label class="floating-volume">Volumen de alarma<input type="range" min="0.15" max="2" step="0.05" data-pip-alarm-volume></label>
            <button type="button" class="floating-play" data-pip-alarm-preview>${icon("bell")}<span>Probar alarma</span></button>
          </section>
        </section>
      </main>
    `;

    doc.addEventListener("click", (event) => {
      if (event.target.closest("[data-pip-close]")) targetWindow.close();
      else if (event.target.closest("[data-pip-reset]")) resetTimer();
      else if (event.target.closest("[data-pip-toggle]")) toggleTimer();
      else if (event.target.closest("[data-pip-skip]")) skipPhase();
      else if (event.target.closest("[data-pip-adjust]")) setRemaining(remainingSeconds() + Number(event.target.closest("[data-pip-adjust]").dataset.pipAdjust) * 60);
      else if (event.target.closest("[data-pip-alarm-preview]")) previewAlarm();
      else if (event.target.closest("[data-pip-step]")) {
        const button = event.target.closest("[data-pip-step]");
        changeConfig(button.dataset.pipKey, Number(button.dataset.pipStep));
      } else if (event.target.closest("[data-pip-settings-toggle]")) {
        toggleFloatingSection(targetWindow, "settings");
      } else if (event.target.closest("[data-pip-sound-toggle]")) {
        toggleFloatingSection(targetWindow, "sound");
      } else if (event.target.closest("[data-pip-ambient-toggle]")) {
        toggleAmbient();
      }
    });
    doc.addEventListener("change", handleFloatingChange);
    doc.addEventListener("keydown", event => {
      if (event.key === "Escape" && !doc.querySelector("[data-pip-settings-panel]").hidden) {
        event.preventDefault(); toggleFloatingSection(targetWindow, "settings");
      } else if (event.code === "Space" && (event.target === doc.body || event.target.matches("[data-pip-dial]"))) {
        event.preventDefault(); toggleTimer();
      }
    });
    doc.addEventListener("wheel", (event) => {
      const wheel = event.target.closest("[data-pip-wheel]");
      if (!wheel) return;
      event.preventDefault();
      changeConfig(wheel.dataset.pipWheel, event.deltaY < 0 ? 1 : -1);
    }, { passive: false });
    const dial = doc.querySelector("[data-pip-dial]");
    dial.addEventListener("estudiemos:dial-input", event => {
      doc.querySelector("[data-pip-progress]").style.strokeDashoffset = String(603.19 * (1 - event.detail.angle / 360));
    });
    import(new URL("timer-dial.js?v=20260909-depth2", SCRIPT_URL).href).then(({ attachTimerDial }) => {
      if (pipWindow !== targetWindow || targetWindow.closed) return;
      pipDial = attachTimerDial(dial, {
        read: preciseRemainingSeconds, commit: setRemaining,
        preview: seconds => { pipDialPreview = seconds; renderTimerOnly(); }
      });
    }).catch(() => {});
  }

  function floatingNumberControl(key, label, suffix) {
    return `
      <div class="floating-number">
        <span>${label}</span>
        <div>
          <button type="button" data-pip-step="-1" data-pip-key="${key}" aria-label="Reducir ${label.toLowerCase()}">${icon("minus")}</button>
          <input type="number" min="${key === "blocks" ? 1 : 0}" ${key === "blocks" ? "" : `max="${MAX_MINUTES}"`} data-pip-value="${key}" aria-label="${label}">
          <button type="button" data-pip-step="1" data-pip-key="${key}" aria-label="Aumentar ${label.toLowerCase()}">${icon("plus")}</button>
        </div>
        ${suffix ? `<small>${suffix}</small>` : ""}
      </div>`;
  }

  function toggleFloatingSection(targetWindow, section) {
    const doc = targetWindow.document;
    const settings = section === "settings";
    const button = doc.querySelector(settings ? "[data-pip-settings-toggle]" : "[data-pip-sound-toggle]");
    const panel = doc.querySelector(settings ? "[data-pip-settings-panel]" : "[data-pip-sound-panel]");
    if (!button || !panel) return;
    const open = panel.hidden;
    panel.hidden = !open;
    button.classList.toggle("is-open", open);
    button.setAttribute("aria-expanded", String(open));
    const root = doc.querySelector("[data-pip-root]");
    root?.classList.toggle(settings ? "settings-open" : "sound-open", open);
    if (settings) doc.querySelector(".floating-core").hidden = open;
    if (!settings && open) root?.classList.add("settings-open");
    if (settings && !open) {
      const soundButton = doc.querySelector("[data-pip-sound-toggle]");
      const soundPanel = doc.querySelector("[data-pip-sound-panel]");
      if (soundButton && soundPanel) {
        soundPanel.hidden = true;
        soundButton.classList.remove("is-open");
        soundButton.setAttribute("aria-expanded", "false");
      }
      root?.classList.remove("sound-open");
    }
    renderPipControls();
    if (settings && open) panel.querySelector("input")?.focus();
    else button.focus();
  }

  function handleFloatingChange(event) {
    const valueInput = event.target.closest("[data-pip-value]");
    if (valueInput) {
      applyConfigValue(valueInput.dataset.pipValue, valueInput.value);
      return;
    }
    if (event.target.matches("[data-pip-auto]")) {
      configureAlarm("auto", event.target.checked);
      return;
    }
    if (event.target.matches("[data-pip-ambient-mode]")) {
      setAmbientMode(event.target.value);
      return;
    }
    if (event.target.matches("[data-pip-alarm-mode]")) {
      state.alarmMode = event.target.value;
      saveState();
      render();
      return;
    }
    if (event.target.matches("[data-pip-ambient-volume]")) {
      setAmbientVolume(event.target.value);
      return;
    }
    if (event.target.matches("[data-pip-alarm-volume]")) {
      state.alarmVolume = Math.max(0.15, volumeNumber(event.target.value, state.alarmVolume, 2));
      saveState();
      render();
    }
  }

  async function loadFloatingFont(targetWindow) {
    try {
      // Fetch through the opener; the PiP document has its own FontFaceSet.
      const response = await fetch(new URL("../assets/fonts/plus-jakarta-sans-latin.woff2", SCRIPT_URL));
      if (!response.ok) return;
      const bytes = await response.arrayBuffer();
      if (targetWindow.closed) return;
      const face = await new targetWindow.FontFace("Plus Jakarta Sans", bytes, { weight: "400 700", display: "swap" }).load();
      if (!targetWindow.closed) targetWindow.document.fonts.add(face);
    } catch (_) {
      // Keep the system fallback available when the font cannot be loaded.
    }
  }

  function floatingTimerStyles() {
    return `
      :root{color-scheme:dark;--bg:#0b1020;--panel:#111827;--border:#273248;--text:#f3f6fb;--muted:#9ba8bd;--accent:#8ab4f8;--phase:#8ab4f8;font-family:var(--font,sans-serif)}
      :root[data-theme="light"]{color-scheme:light;--bg:#edf1f5;--panel:#f7f9fb;--border:#d2dae5;--text:#263244;--muted:#657387;--accent:#1a73e8;--phase:#1a73e8}
      *{box-sizing:border-box;letter-spacing:0}[hidden]{display:none!important}
      body{margin:0;height:100dvh;overflow:hidden;background:var(--panel);color:var(--text)}
      button,select,input{font:inherit}button{cursor:pointer;touch-action:manipulation;box-shadow:none}
      button:disabled{opacity:.35;cursor:default}button svg{width:17px;height:17px;fill:currentColor;flex:none}
      .floating-timer{height:100dvh;padding:12px;display:flex;flex-direction:column;gap:10px;overflow:hidden}
      header{display:flex;align-items:center;justify-content:space-between;gap:6px;flex:none;min-height:32px}
      .floating-heading{min-width:0;display:flex;align-items:baseline;gap:8px;white-space:nowrap}
      header strong{font-size:13px;font-weight:600;color:var(--phase)}header small{font-size:11px;color:var(--muted);font-variant-numeric:tabular-nums}
      header nav{display:flex;gap:4px}header button{width:32px;height:32px;padding:0;display:grid;place-items:center;border:0;border-radius:6px;background:transparent;color:var(--muted)}
      button:hover:not(:disabled){background:color-mix(in srgb,var(--accent) 12%,transparent);color:var(--text)}
      button:active:not(:disabled){background:color-mix(in srgb,var(--accent) 20%,transparent)}
      :focus-visible{outline:2px solid var(--accent);outline-offset:2px}
      .floating-core{flex:1;min-height:0;display:grid;grid-template-rows:minmax(0,1fr) auto;gap:12px}
      .floating-stage{container-type:size;min-width:0;min-height:0;display:grid;place-items:center}
      .floating-clock{container:clock / inline-size;position:relative;width:min(270px,calc(100cqw - 12px),calc(100cqh - 12px));aspect-ratio:1;touch-action:none;user-select:none;cursor:grab;border-radius:50%;--dial-angle:150deg}
      .floating-clock.is-adjusting{cursor:grabbing}
      .floating-clock>svg{display:block;width:100%;height:100%;transform:rotate(-90deg);pointer-events:none}
      .floating-clock circle{fill:none;stroke-width:6}.track{stroke:var(--border)}
      .progress{stroke:var(--phase);stroke-linecap:round;stroke-dasharray:603.19;stroke-dashoffset:603.19;transition:stroke-dashoffset .2s linear,stroke .15s ease}
      .is-adjusting .progress{transition:none}
      .floating-clock__text{position:absolute;inset:15%;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;pointer-events:none}
      .floating-clock strong{font-size:min(54px,25cqw);font-weight:600;line-height:1.05;white-space:nowrap;font-variant-numeric:tabular-nums}
      .floating-clock span{font-size:min(12px,9cqw);line-height:1.2;white-space:nowrap;color:var(--muted)}
      .floating-clock__orbit{position:absolute;inset:6.36%;transform:rotate(var(--dial-angle));pointer-events:none}
      .floating-clock__orbit i{position:absolute;top:0;left:50%;width:11px;height:11px;border-radius:50%;background:var(--phase);transform:translate(-50%,-50%);box-shadow:0 0 0 3px var(--panel)}
      .floating-actions{min-width:0;display:grid;justify-items:center;gap:8px}
      .floating-controls{display:grid;grid-template-columns:40px minmax(40px,1fr) 40px;gap:8px;width:min(100%,320px)}
      .floating-controls>button{min-height:44px;padding:0;display:flex;align-items:center;justify-content:center;gap:6px;border:1px solid var(--border);border-radius:6px;background:transparent;color:var(--muted)}
      .floating-controls .primary{background:var(--accent);border-color:transparent;color:#08101f;font-size:13px;font-weight:650}
      :root[data-theme="light"] .floating-controls .primary{color:#fff}
      .floating-controls .primary:hover{background:var(--accent);color:#08101f;filter:brightness(1.06)}
      :root[data-theme="light"] .floating-controls .primary:hover{color:#fff}
      .floating-controls .primary.is-alarm{background:#ff7185;color:#25070d}
      .floating-adjust{display:grid;grid-template-columns:32px minmax(58px,1fr) 32px;align-items:center;width:min(100%,180px)}
      .floating-adjust button{height:32px;padding:0;border:0;border-radius:6px;background:transparent;color:var(--muted);display:grid;place-items:center}
      .floating-adjust span{text-align:center;font-size:12px;color:var(--muted);font-variant-numeric:tabular-nums}
      .floating-settings{flex:1;min-height:0;overflow:auto;overscroll-behavior:contain;padding:2px 3px 6px;scrollbar-width:thin}
      .floating-settings h2{font-size:12px;font-weight:650;margin:0 0 7px}
      .floating-session,.floating-sounds{min-width:0;padding:8px;border:1px solid var(--border);border-radius:7px;background:color-mix(in srgb,var(--bg) 55%,var(--panel))}
      .floating-config{display:grid;gap:5px}
      .floating-number{display:grid;grid-template-columns:minmax(0,1fr) 138px 24px;align-items:center;gap:6px}
      .floating-number>span{font-size:12px;color:var(--muted);overflow-wrap:anywhere}.floating-number>small{font-size:10px;color:var(--muted)}
      .floating-number>div{display:grid;grid-template-columns:36px minmax(0,1fr) 36px;min-width:0;border:1px solid var(--border);border-radius:6px;overflow:hidden}
      .floating-number button{height:40px;padding:0;border:0;background:transparent;color:var(--muted);display:grid;place-items:center}
      .floating-number input{width:100%;min-width:0;height:40px;border:0;background:transparent;color:var(--text);text-align:center;appearance:textfield;font-size:18px;font-variant-numeric:tabular-nums}
      .floating-number input::-webkit-inner-spin-button{appearance:none}
      .floating-summary{display:flex;justify-content:space-between;align-items:center;gap:8px;margin-top:8px;padding-top:7px;border-top:1px solid var(--border);color:var(--muted);font-size:11px}
      .floating-summary strong{color:var(--text);font-size:12px}
      .floating-auto{display:flex;align-items:center;gap:8px;min-height:36px;margin-top:2px;color:var(--text);font-size:12px}
      input[type="checkbox"]{width:16px;height:16px;accent-color:var(--accent);flex:none}
      .floating-sounds{display:grid;gap:7px;margin-top:8px}
      .floating-sounds h2{margin-bottom:0}
      .floating-sounds>label{display:grid;grid-template-columns:60px minmax(0,1fr);align-items:center;gap:10px;font-size:12px;color:var(--muted)}
      .floating-sounds select{min-width:0;height:40px;padding:6px;border:1px solid var(--border);border-radius:6px;background:var(--bg);color:var(--text);font-size:12px}
      .floating-sounds .floating-volume{display:grid;grid-template-columns:1fr;gap:8px}
      .floating-volume input{width:100%;accent-color:var(--accent)}
      .floating-play{min-height:40px;display:flex;align-items:center;justify-content:center;gap:8px;border:1px solid var(--border);border-radius:6px;background:transparent;color:var(--text);font-size:12px}
      @media(min-width:300px){
        .floating-config{grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
        .floating-number{grid-template-columns:minmax(0,1fr) auto;gap:4px}
        .floating-number>small{grid-column:2;grid-row:1}
        .floating-number>div{grid-column:1/-1;grid-row:2;grid-template-columns:24px minmax(0,1fr) 24px}
        .floating-number>span{font-size:11px}
      }
      @container clock (max-width:85px){.floating-clock span{display:none}.floating-clock__text{inset:12%;gap:2px}}
      @media(max-width:260px){.floating-timer{padding:8px;gap:6px}.floating-controls .primary span{display:none}.floating-controls{grid-template-columns:36px minmax(36px,1fr) 36px;gap:6px}.floating-number{grid-template-columns:minmax(0,1fr) 100px}.floating-number>small{display:none}.floating-number>div{grid-template-columns:28px minmax(0,1fr) 28px}.floating-number>span{font-size:11px}}
      @media(max-height:260px) and (min-width:280px){.floating-core{grid-template-columns:minmax(0,1fr) minmax(128px,1fr);grid-template-rows:minmax(0,1fr);gap:12px}.floating-actions{align-content:center}.floating-controls .primary span{display:none}}
      @media(max-height:220px) and (max-width:279px){.floating-adjust{display:none}.floating-core{gap:6px}.floating-controls>button{min-height:36px}}
      @media(max-height:190px) and (max-width:279px){.floating-clock{width:100%;height:100%;aspect-ratio:auto;pointer-events:none;border-radius:6px}.floating-clock>svg,.floating-clock__orbit,.floating-clock span{display:none}.floating-clock__text{inset:0}.floating-clock strong{font-size:28px}}
      @media(max-width:200px){header small{display:none}.floating-timer{padding:6px}.floating-clock__orbit i{width:8px;height:8px}}
      @media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}
    `;
  }

  function toggleSoundPanel(button) {
    const panel = document.querySelector("[data-pomodoro-sound-panel]");
    if (!panel) return;
    const open = panel.hidden;
    panel.hidden = !open;
    button.classList.toggle("is-open", open);
    button.setAttribute("aria-expanded", String(open));
    document.querySelector(".pomodoro-menu__panel")?.classList.toggle("is-sound-open", open);
    if (open) renderSoundControls();
  }

  function toggleConfigPanel(button) {
    const panel = document.querySelector("[data-pomodoro-config-panel]");
    if (!panel) return;
    const open = panel.hidden;
    panel.hidden = !open;
    button.classList.toggle("is-open", open);
    button.setAttribute("aria-expanded", String(open));
    document.querySelector(".pomodoro-menu__panel")?.classList.toggle("is-config-open", open);
  }

  function closeConfigPanel() {
    const button = document.querySelector("[data-pomodoro-config-toggle]");
    const panel = document.querySelector("[data-pomodoro-config-panel]");
    if (!button || !panel) return;
    panel.hidden = true;
    button.classList.remove("is-open");
    button.setAttribute("aria-expanded", "false");
    document.querySelector(".pomodoro-menu__panel")?.classList.remove("is-config-open", "is-sound-open");
    const soundButton = document.querySelector("[data-pomodoro-sound-settings]");
    const soundPanel = document.querySelector("[data-pomodoro-sound-panel]");
    if (soundButton && soundPanel) {
      soundPanel.hidden = true;
      soundButton.classList.remove("is-open");
      soundButton.setAttribute("aria-expanded", "false");
    }
  }

  function toggleTimer() {
    adoptTimerState();
    if (alarmActive) {
      stopAlarm();
      syncWakeLock();
      render();
      return;
    }

    prepareAudio(true);
    reconcileTimer(true);
    if (state.running) {
      captureStudyProgress();
      flushStudyCredit();
      state.remaining = remainingSeconds();
      state.running = false;
      state.endAt = 0;
      state.studyCreditAt = 0;
      stopTicker();
    } else {
      if (state.remaining <= 0) state.remaining = durationSeconds(state.phase);
      if (state.remaining <= 0) {
        advancePhase(false);
        return;
      }
      closeConfigPanel();
      state.running = true;
      state.endAt = safeEndTime(state.remaining);
      state.studyCreditAt = state.phase === "study" ? Date.now() : 0;
      startTickerIfNeeded();
    }
    saveState();
    syncWakeLock();
    render();
  }

  async function prepareFocusDepth() {
    if (focusDepthRequested || reducedMotion.matches || navigator.connection?.saveData) return;
    focusDepthRequested = true;
    const generation = ++focusDepthGeneration;
    try {
      const { createFocusDepth } = await import(new URL("focus-depth.js?v=20261003-refined", SCRIPT_URL).href);
      if (reducedMotion.matches || generation !== focusDepthGeneration) return;
      focusDepth = createFocusDepth(document.querySelector(".pomodoro-timer"));
      renderTimerOnly();
    } catch (_) {
      // The accessible SVG timer remains fully functional without WebGL.
    }
  }

  function resetTimer() {
    adoptTimerState();
    captureStudyProgress();
    flushStudyCredit();
    stopAlarm();
    stopTicker();
    state.running = false;
    state.endAt = 0;
    state.studyCreditAt = 0;
    state.remaining = durationSeconds(state.phase);
    saveState();
    syncWakeLock();
    render();
  }

  function skipPhase() {
    adoptTimerState();
    advancePhase(false, false, state.running);
  }

  function advancePhase(completed, shouldNotify = true, continueRunning = false) {
    const automatic = completed && state.autoStart && state.endAt > 0 && Date.now() - state.endAt <= 60000;
    const completedDate = state.endAt ? window.EstudiemosStudyCredit.dateKey(state.endAt) : todayKey();
    captureStudyProgress();
    flushStudyCredit();
    if (!completed) stopAlarm();
    const previousPhase = state.phase;
    stopTicker();

    if (completed && previousPhase === "study" && completedDate === todayKey()) {
      normalizeDailyCount();
      state.completedToday += 1;
    }

    if (previousPhase === "study" && state.config.break > 0) {
      state.phase = "break";
    } else {
      state.phase = "study";
      state.currentBlock = state.currentBlock >= state.config.blocks ? 1 : state.currentBlock + 1;
    }

    state.running = false;
    state.endAt = 0;
    state.studyCreditAt = 0;
    state.remaining = durationSeconds(state.phase);

    if ((automatic || continueRunning) && state.remaining > 0) {
      state.running = true;
      state.endAt = safeEndTime(state.remaining);
      state.studyCreditAt = state.phase === "study" ? Date.now() : 0;
      startTickerIfNeeded();
    }
    if (completed && shouldNotify) notifyCompletion(previousPhase, state.running);

    saveState();
    syncWakeLock();
    render();
  }

  function reconcileTimer(shouldNotify) {
    if (timerAccountId !== 'guest' && !window.EstudiemosAccount?.isSynchronized?.()) return;
    normalizeDailyCount();
    if (!state.running) return;

    state.remaining = remainingSeconds();
    if (state.remaining > 0) return;
    advancePhase(true, shouldNotify);
  }

  function startTickerIfNeeded() {
    if (!state.running || timerId) return;
    timerId = window.setInterval(() => {
      if (adoptTimerState()) return;
      if (timerAccountId !== 'guest' && !window.EstudiemosAccount?.isSynchronized?.()) {renderTimerOnly();return;}
      if (!state.running) { stopTicker(); return; }
      captureStudyProgress();
      if (state.pendingStudySeconds >= 60) {
        flushStudyCredit();
        saveState();
      }
      const remaining = remainingSeconds();
      if (remaining <= 0) {
        state.remaining = 0;
        advancePhase(true);
        return;
      }
      state.remaining = remaining;
      renderTimerOnly(true);
    }, 100);
  }

  function stopTicker() {
    if (!timerId) return;
    clearInterval(timerId);
    timerId = 0;
  }

  function remainingSeconds() {
    if (!state.running || !state.endAt) return Math.max(0, Math.ceil(state.remaining));
    return Math.max(0, Math.ceil((state.endAt - Date.now()) / 1000));
  }

  function preciseRemainingSeconds() {
    if (!state.running || !state.endAt) return Math.max(0, Number(state.remaining));
    return Math.max(0, (state.endAt - Date.now()) / 1000);
  }

  function durationSeconds(phase) {
    return state.config[phase === "break" ? "break" : "study"] * 60;
  }

  function safeEndTime(seconds) {
    const maximumSeconds = Math.floor((Number.MAX_SAFE_INTEGER - Date.now()) / 1000);
    return Date.now() + Math.min(seconds, maximumSeconds) * 1000;
  }

  function render() {
    normalizeDailyCount();
    document.querySelectorAll("[data-pomodoro-value]").forEach((input) => {
      const key = input.dataset.pomodoroValue;
      if (document.activeElement !== input) input.value = String(state.config[key]);
    });
    document.querySelectorAll("[data-pomodoro-preview]").forEach((preview) => {
      const key = preview.dataset.pomodoroKey;
      const value = state.config[key];
      const difference = preview.dataset.pomodoroPreview === "next" ? 1 : -1;
      const candidate = value + difference;
      preview.textContent = key === "blocks"
        ? String(Math.max(1, candidate))
        : String(wrapMinute(candidate));
    });
    document.querySelectorAll("[data-pomodoro-step]").forEach((button) => {
      const key = button.dataset.pomodoroKey;
      const candidate = state.config[key] + Number(button.dataset.pomodoroStep);
      button.disabled = key === "blocks" && candidate < 1;
    });

    const panel = document.querySelector(".pomodoro-menu__panel");
    if (panel) panel.dataset.phase = state.phase;
    const timerHost = document.querySelector('.pomodoro-timer');
    if (timerHost) timerHost.dataset.timerPhase = state.phase;

    const cycle = document.querySelector("[data-pomodoro-cycle]");
    const phase = document.querySelector("[data-pomodoro-phase]");
    const count = document.querySelector("[data-pomodoro-count]");
    if (cycle) cycle.textContent = `Bloque ${state.currentBlock} de ${state.config.blocks}`;
    if (phase) phase.textContent = state.phase === "study" ? "Estudio" : "Descanso";
    if (count) count.textContent = String(state.completedToday);
    renderStreak();

    const auto = document.querySelector("[data-pomodoro-auto]");
    if (auto) auto.checked = state.autoStart;

    const ambientMode = document.querySelector("[data-pomodoro-ambient-mode]");
    const alarmMode = document.querySelector("[data-pomodoro-alarm-mode]");
    const ambientVolume = document.querySelector("[data-pomodoro-ambient-volume]");
    const alarmVolume = document.querySelector("[data-pomodoro-alarm-volume]");
    if (ambientMode) ambientMode.value = state.ambientMode;
    if (alarmMode) alarmMode.value = state.alarmMode;
    if (ambientVolume) ambientVolume.value = String(state.ambientVolume);
    if (alarmVolume) alarmVolume.value = String(state.alarmVolume);
    renderSoundControls();
    renderPipControls();
    renderDeviceAlerts();

    const toggle = document.querySelector("[data-pomodoro-toggle]");
    if (toggle) {
      const toggleState = alarmActive ? "alarm" : state.running ? "pause" : "start";
      toggle.classList.toggle("is-alarm", alarmActive);
      if (toggle.dataset.pomodoroState !== toggleState) {
        toggle.dataset.pomodoroState = toggleState;
        toggle.innerHTML = alarmActive
          ? `${icon("bellOff")}<span>Silenciar</span>`
          : state.running
            ? `${icon("pause")}<span>Pausar</span>`
            : `${icon("play")}<span>Empezar</span>`;
      }
    }

    renderTimerOnly();
  }

  function renderTimerOnly(tick = false) {
    const preciseRemaining = state.running ? preciseRemainingSeconds() : state.remaining;
    const remaining = Math.ceil(preciseRemaining);
    const minutes = Math.floor(remaining / 60);
    const seconds = remaining % 60;
    const time = document.querySelector("[data-pomodoro-time]");
    const label = document.querySelector("[data-pomodoro-label]");
    const timeText = `${String(minutes).padStart(2, "0")}:${String(seconds).padStart(2, "0")}`;
    if (time) {
      if (time.textContent !== timeText) time.textContent = timeText;
      time.classList.toggle("is-long", timeText.length > 6);
      time.classList.toggle("is-very-long", timeText.length > 9);
    }
    const blockLabel = state.phase === "study" ? `Bloque ${state.currentBlock}` : "Descanso";
    if (label && label.textContent !== blockLabel) label.textContent = blockLabel;

    const total = durationSeconds(state.phase);
    const progress = total > 0 ? Math.min(1, Math.max(0, 1 - preciseRemaining / total)) : 0;
    const circle = document.querySelector(".pomodoro-ring__progress");
    if (circle) circle.style.strokeDashoffset = String(603.19 * (1 - progress));
    if (isOpen()) focusDepth?.update(progress);

    const topButton = document.querySelector("[data-pomodoro-open]");
    if (topButton) {
      topButton.classList.toggle("is-running", state.running);
      topButton.title = state.running ? `${compactTime(remaining)} - ${state.phase === "study" ? `Bloque ${state.currentBlock}` : "Descanso"}` : "Temporizador Pomodoro";
    }
    syncVideoPipControlState();
    renderPipTimer(timeText);
    // The dial animates at tick rate; dashboard subscribers display whole seconds.
    if (window.EstudiemosStudy && (!tick || lastStudySecond !== remaining)) {
      lastStudySecond = remaining;
      window.dispatchEvent(new CustomEvent("estudiemos:study-update"));
    }
  }

  function renderPipControls() {
    const doc = getPipDocument();
    if (!doc) return;
    const dark = document.documentElement.classList.contains("theme-dark");
    doc.documentElement.dataset.theme = dark ? "dark" : "light";
    doc.documentElement.style.setProperty("--phase", state.phase === "study" ? (dark ? "#8ab4f8" : "#1a73e8") : "#fbbc04");

    const cycle = doc.querySelector("[data-pip-cycle]");
    const phase = doc.querySelector("[data-pip-phase]");
    const toggle = doc.querySelector("[data-pip-toggle]");
    const settingsOpen = !doc.querySelector("[data-pip-settings-panel]").hidden;
    if (cycle) cycle.textContent = settingsOpen ? "" : `${state.currentBlock}/${state.config.blocks}`;
    if (phase) phase.textContent = settingsOpen ? "Tu sesión" : state.phase === "study" ? "Estudio" : "Descanso";
    const settings = doc.querySelector("[data-pip-settings-toggle]");
    settings.title = settingsOpen ? "Volver al temporizador" : "Configurar sesión";
    settings.setAttribute("aria-label", settings.title);
    const skip = doc.querySelector("[data-pip-skip]");
    skip.title = state.phase === "study" && state.config.break > 0 ? "Pasar al descanso" : `Pasar al bloque ${state.currentBlock >= state.config.blocks ? 1 : state.currentBlock + 1}`;
    skip.setAttribute("aria-label", skip.title);
    if (toggle) {
      toggle.classList.toggle("is-alarm", alarmActive);
      const mode = alarmActive ? "alarm" : state.running ? "running" : "paused";
      toggle.setAttribute("aria-label", alarmActive ? "Silenciar alarma" : state.running ? "Pausar temporizador" : "Empezar temporizador");
      toggle.title = toggle.getAttribute("aria-label");
      if (toggle.dataset.mode !== mode) {
        toggle.dataset.mode = mode;
        toggle.innerHTML = alarmActive
        ? `${icon("bellOff")}<span>Silenciar</span>`
        : state.running
          ? `${icon("pause")}<span>Pausar</span>`
          : `${icon("play")}<span>Empezar</span>`;
      }
    }

    doc.querySelectorAll("[data-pip-value]").forEach((input) => {
      const key = input.dataset.pipValue;
      if (doc.activeElement !== input) input.value = String(state.config[key]);
    });
    doc.querySelectorAll("[data-pip-preview]").forEach((preview) => {
      const key = preview.dataset.pipKey;
      const difference = preview.dataset.pipPreview === "next" ? 1 : -1;
      const candidate = state.config[key] + difference;
      preview.textContent = key === "blocks" ? String(Math.max(1, candidate)) : String(wrapMinute(candidate));
    });
    doc.querySelectorAll("[data-pip-step]").forEach((button) => {
      const candidate = state.config[button.dataset.pipKey] + Number(button.dataset.pipStep);
      button.disabled = button.dataset.pipKey === "blocks" && candidate < 1;
    });

    const count = doc.querySelector("[data-pip-count]");
    const auto = doc.querySelector("[data-pip-auto]");
    const ambientMode = doc.querySelector("[data-pip-ambient-mode]");
    const alarmMode = doc.querySelector("[data-pip-alarm-mode]");
    const ambientVolume = doc.querySelector("[data-pip-ambient-volume]");
    const alarmVolume = doc.querySelector("[data-pip-alarm-volume]");
    if (count) count.textContent = String(state.completedToday);
    if (auto) auto.checked = state.autoStart;
    if (ambientMode) ambientMode.value = state.ambientMode;
    if (alarmMode) alarmMode.value = state.alarmMode;
    if (ambientVolume) ambientVolume.value = String(state.ambientVolume);
    if (alarmVolume) alarmVolume.value = String(state.alarmVolume);

    const spotifySelected = state.ambientMode === "spotify";
    const ambientButton = doc.querySelector("[data-pip-ambient-toggle]");
    const ambientVolumeRow = doc.querySelector("[data-pip-ambient-volume-row]");
    const spotifyPlayer = doc.querySelector("[data-pip-spotify]");
    if (ambientButton) {
      ambientButton.hidden = spotifySelected;
      ambientButton.innerHTML = ambientPlaying
        ? `${icon("pause")}<span>Pausar</span>`
        : `${icon("play")}<span>Reproducir</span>`;
    }
    if (ambientVolumeRow) ambientVolumeRow.hidden = spotifySelected;
    if (spotifyPlayer) {
      spotifyPlayer.hidden = !spotifySelected;
      const soundPanel = doc.querySelector("[data-pip-sound-panel]");
      const iframe = spotifyPlayer.querySelector("iframe");
      if (spotifySelected && soundPanel && !soundPanel.hidden && iframe && !iframe.getAttribute("src")) iframe.src = iframe.dataset.src;
    }
  }

  function renderPipTimer(timeText) {
    const doc = getPipDocument();
    if (!doc) return;
    const time = doc.querySelector("[data-pip-time]");
    const label = doc.querySelector("[data-pip-label]");
    const remaining = pipDialPreview ?? remainingSeconds();
    if (pipDialPreview !== null) timeText = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(Math.ceil(remaining % 60)).padStart(2, "0")}`;
    if (time) {
      if (time.textContent !== timeText) time.textContent = timeText;
    }
    if (label) label.textContent = alarmActive ? "Finalizado" : state.running ? "En curso" : "En pausa";
    doc.querySelector("[data-pip-remaining]").textContent = `${Math.ceil(remaining / 60)} min`;
    doc.querySelectorAll("[data-pip-adjust]").forEach(button => {
      button.disabled = Number(button.dataset.pipAdjust) < 0 ? remaining <= 60 : remaining >= MAX_MINUTES * 60;
    });
    pipDial?.update();
  }

  function getPipDocument() {
    try {
      return pipWindow && !pipWindow.closed ? pipWindow.document : null;
    } catch (error) {
      return null;
    }
  }

  function notifyCompletion(previousPhase, continuing = false) {
    if (continuing) {
      stopAlarm();
      const generation = alarmGeneration;
      prepareAudio().then(context => {
        if (generation === alarmGeneration && context?.state === "running") playAlarmPattern();
      }).catch(() => {});
    } else startAlarm();
    if ("vibrate" in navigator && (!navigator.userActivation || navigator.userActivation.hasBeenActive)) {
      navigator.vibrate([120, 80, 120]);
    }
    const title = previousPhase === "study" ? "Bloque completado" : "Descanso terminado";
    const message = previousPhase === "study" ? "Es momento de descansar." : "Es momento de volver al estudio.";
    showDeviceNotification(title, message);
    const originalTitle = document.title;
    document.title = `${title} - Estudiemos`;
    setTimeout(() => {
      if (document.title === `${title} - Estudiemos`) document.title = originalTitle;
    }, 4000);
  }

  async function registerDeviceSupport() {
    if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
    try {
      const serviceWorkerUrl = new URL("../service-worker.js", SCRIPT_URL);
      const scopeUrl = new URL("../", SCRIPT_URL);
      serviceWorkerRegistration = await navigator.serviceWorker.register(serviceWorkerUrl, { scope: scopeUrl.pathname });
    } catch (error) {
      serviceWorkerRegistration = null;
    }
  }

  function supportsVideoPictureInPicture() {
    return Boolean(
      document.pictureInPictureEnabled
      && window.HTMLCanvasElement?.prototype?.captureStream
      && window.HTMLVideoElement?.prototype?.requestPictureInPicture
    );
  }

  async function openVideoPictureInPicture() {
    if (!supportsVideoPictureInPicture() || videoPipOpening) return false;
    if (videoPip?.video && document.pictureInPictureElement === videoPip.video) return true;

    videoPipOpening = true;
    try {
      const session = createVideoPipSession();
      drawVideoPipFrame();
      await session.video.play();
      await waitForVideoDimensions(session.video);
      await session.video.requestPictureInPicture();
      session.controlsReady = true;
      startVideoPipRenderer();
      configureVideoPipControls(true);
      return true;
    } catch (error) {
      destroyVideoPipSession();
      return false;
    } finally {
      videoPipOpening = false;
    }
  }

  function createVideoPipSession() {
    if (videoPip) return videoPip;

    const canvas = document.createElement("canvas");
    canvas.className = "pomodoro-pip-canvas";
    canvas.width = 1920;
    canvas.height = 1080;
    const context = canvas.getContext("2d", { alpha: false, desynchronized: true });
    context.imageSmoothingEnabled = true;
    context.imageSmoothingQuality = "high";
    const stream = canvas.captureStream(8);
    const video = document.createElement("video");
    video.className = "pomodoro-pip-video";
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.disableRemotePlayback = true;
    video.width = 1920;
    video.height = 1080;
    video.style.aspectRatio = "16 / 9";
    video.setAttribute("playsinline", "");
    video.setAttribute("webkit-playsinline", "");
    video.srcObject = stream;
    video.addEventListener("leavepictureinpicture", destroyVideoPipSession, { once: true });
    video.addEventListener("pause", handleVideoPipPause);
    document.body.append(canvas, video);
    videoPip = { canvas, context, stream, video, font: getComputedStyle(document.body).fontFamily, controlsReady: false };
    return videoPip;
  }

  function waitForVideoDimensions(video) {
    if (video.videoWidth > 0 && video.videoHeight > 0) return Promise.resolve();
    return new Promise((resolve) => {
      const finish = () => {
        clearTimeout(timeout);
        video.removeEventListener("loadedmetadata", finish);
        video.removeEventListener("resize", finish);
        resolve();
      };
      const timeout = window.setTimeout(finish, 300);
      video.addEventListener("loadedmetadata", finish, { once: true });
      video.addEventListener("resize", finish, { once: true });
    });
  }

  function syncVideoPipPlayback() {
    if (!videoPip?.controlsReady || document.pictureInPictureElement !== videoPip.video) return;
    const shouldPlay = state.running || alarmActive;
    if (shouldPlay && videoPip.video.paused) {
      videoPip.video.play().catch(() => {});
    } else if (!shouldPlay && !videoPip.video.paused) {
      videoPip.video.pause();
    }
  }

  function handleVideoPipPause() {
    window.setTimeout(() => {
      if (videoPip?.controlsReady && (state.running || alarmActive)) syncVideoPipPlayback();
    }, 180);
  }

  function startVideoPipRenderer() {
    stopVideoPipRenderer();
    drawVideoPipFrame();
    videoPipDrawTimer = window.setInterval(drawVideoPipFrame, 250);
  }

  function stopVideoPipRenderer() {
    if (!videoPipDrawTimer) return;
    clearInterval(videoPipDrawTimer);
    videoPipDrawTimer = 0;
  }

  function destroyVideoPipSession() {
    stopVideoPipRenderer();
    configureVideoPipControls(false);
    if (!videoPip) return;
    const session = videoPip;
    session.controlsReady = false;
    videoPip = null;
    session.video.removeEventListener("pause", handleVideoPipPause);
    session.video.pause();
    session.video.srcObject = null;
    session.stream.getTracks().forEach((track) => track.stop());
    session.canvas.remove();
    session.video.remove();
  }

  function drawVideoPipFrame() {
    if (!videoPip?.context) return;
    const { canvas, context: ctx, font } = videoPip;
    const width = 1280;
    const height = 720;
    const renderScale = canvas.width / width;
    ctx.setTransform(renderScale, 0, 0, renderScale, 0, 0);
    const dark = document.documentElement.classList.contains("theme-dark");
    const background = dark ? "#080d18" : "#e9eef4";
    const panel = dark ? "#111827" : "#f8fafc";
    const panelRaised = dark ? "#172033" : "#ffffff";
    const text = dark ? "#f3f6fb" : "#263244";
    const muted = dark ? "#9ba8bd" : "#657387";
    const track = dark ? "#2b364b" : "#d4dce7";
    const phaseColor = state.phase === "study" ? (dark ? "#8ab4f8" : "#1a73e8") : "#fbbc04";
    const preciseRemaining = timerDialPreview ?? (state.running ? preciseRemainingSeconds() : state.remaining);
    timerDial?.update();
    const remaining = Math.max(0, Math.ceil(preciseRemaining));
    const timeText = `${String(Math.floor(remaining / 60)).padStart(2, "0")}:${String(remaining % 60).padStart(2, "0")}`;
    const total = durationSeconds(state.phase);
    const progress = total > 0 ? Math.min(1, Math.max(0, 1 - preciseRemaining / total)) : 0;

    ctx.fillStyle = background;
    ctx.fillRect(0, 0, width, height);
    ctx.fillStyle = panel;
    roundedRect(ctx, 24, 24, width - 48, height - 48, 42);
    ctx.fill();

    ctx.fillStyle = panelRaised;
    roundedRect(ctx, 58, 54, 74, 74, 20);
    ctx.fill();
    ctx.fillStyle = phaseColor;
    ctx.font = `700 48px ${font}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("Σ", 95, 92);

    ctx.fillStyle = text;
    ctx.font = `700 30px ${font}`;
    ctx.textAlign = "left";
    ctx.fillText("Estudiemos", 154, 78);
    ctx.fillStyle = muted;
    ctx.font = `600 20px ${font}`;
    ctx.fillText("Temporizador Pomodoro", 154, 111);

    ctx.fillStyle = dark ? "#1d2a42" : "#e8f0fe";
    roundedRect(ctx, width - 262, 63, 190, 52, 26);
    ctx.fill();
    ctx.fillStyle = phaseColor;
    ctx.font = `700 20px ${font}`;
    ctx.textAlign = "center";
    ctx.fillText(state.phase === "study" ? "ESTUDIO" : "DESCANSO", width - 167, 90);

    const centerX = width / 2;
    ctx.fillStyle = text;
    ctx.font = `600 ${timeText.length > 6 ? 144 : 174}px ${font}`;
    ctx.textAlign = "center";
    ctx.fillText(timeText, centerX, 326);
    ctx.fillStyle = muted;
    ctx.font = `700 31px ${font}`;
    ctx.fillText(state.phase === "study" ? `Bloque ${state.currentBlock} de ${state.config.blocks}` : "Descanso", centerX, 426);

    const progressX = 92;
    const progressY = 498;
    const progressWidth = width - 184;
    const progressHeight = 18;
    ctx.fillStyle = track;
    roundedRect(ctx, progressX, progressY, progressWidth, progressHeight, 9);
    ctx.fill();
    if (progress > 0) {
      ctx.fillStyle = phaseColor;
      roundedRect(ctx, progressX, progressY, Math.max(progressHeight, progressWidth * progress), progressHeight, 9);
      ctx.fill();
    }

    ctx.fillStyle = state.running ? phaseColor : muted;
    ctx.font = `700 22px ${font}`;
    ctx.textAlign = "left";
    ctx.fillText(state.running ? "EN CURSO" : alarmActive ? "ALARMA" : "PAUSADO", progressX, 568);
    ctx.fillStyle = muted;
    ctx.font = `600 20px ${font}`;
    ctx.textAlign = "right";
    ctx.fillText("Tocá para pausar, reiniciar o avanzar", width - progressX, 568);

  }

  function roundedRect(context, x, y, width, height, radius) {
    const safeRadius = Math.min(radius, width / 2, height / 2);
    context.beginPath();
    context.moveTo(x + safeRadius, y);
    context.arcTo(x + width, y, x + width, y + height, safeRadius);
    context.arcTo(x + width, y + height, x, y + height, safeRadius);
    context.arcTo(x, y + height, x, y, safeRadius);
    context.arcTo(x, y, x + width, y, safeRadius);
    context.closePath();
  }

  function configureVideoPipControls(active) {
    if (!("mediaSession" in navigator)) return;
    const setHandler = (action, handler) => {
      try { navigator.mediaSession.setActionHandler(action, handler); } catch (error) {}
    };

    if (!active) {
      setHandler("play", null);
      setHandler("pause", null);
      setHandler("previoustrack", null);
      setHandler("nexttrack", null);
      return;
    }

    try {
      navigator.mediaSession.metadata = new MediaMetadata({
        title: "Temporizador Pomodoro",
        artist: "Estudiemos",
        album: "Sesión de estudio"
      });
    } catch (error) {}

    setHandler("play", () => {
      if (!state.running && !alarmActive) toggleTimer();
      syncVideoPipPlayback();
    });
    setHandler("pause", () => {
      if (state.running || alarmActive) toggleTimer();
      syncVideoPipPlayback();
    });
    setHandler("previoustrack", resetTimer);
    setHandler("nexttrack", () => advancePhase(false));
    syncVideoPipControlState();
  }

  function syncVideoPipControlState() {
    if (!videoPip || !("mediaSession" in navigator)) return;
    const shouldPlay = state.running || alarmActive;
    try { navigator.mediaSession.playbackState = shouldPlay ? "playing" : "paused"; } catch (error) {}
    syncVideoPipPlayback();
  }

  function setPlatformNote(message) {
    const note = document.querySelector("[data-pomodoro-platform-note]");
    if (!note) return;
    note.textContent = message;
    note.hidden = !message;
  }

  function isIOS() {
    return /iPad|iPhone|iPod/.test(navigator.userAgent)
      || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  }

  async function requestDeviceAlerts() {
    if (window.EstudiemosAndroid && typeof window.EstudiemosAndroid.postMessage === "function") {
      try {
        window.EstudiemosAndroid.postMessage(JSON.stringify({ type: "pomodoro-reminder-enable" }));
      } catch (error) {}
      window.setTimeout(requestAndroidNotificationStatus, 300);
      return;
    }
    if (!("Notification" in window)) {
      renderDeviceAlerts();
      return;
    }
    try {
      if (Notification.permission === "default") await Notification.requestPermission();
      if (!serviceWorkerRegistration && "serviceWorker" in navigator) {
        serviceWorkerRegistration = await navigator.serviceWorker.ready;
      }
    } catch (error) {}
    renderDeviceAlerts();
    renderNotificationAlert();
  }

  function requestAndroidNotificationStatus() {
    if (!window.EstudiemosAndroid || typeof window.EstudiemosAndroid.postMessage !== "function") return;
    try {
      window.EstudiemosAndroid.postMessage(JSON.stringify({ type: "pomodoro-notification-status" }));
      window.EstudiemosAndroid.postMessage(JSON.stringify({ type: "inbox-notifications-status" }));
    } catch (error) {}
  }

  function updateAndroidNotificationAlert(permission) {
    // Either native feature can confirm the shared system permission; "default" only means that feature is off.
    if (permission === "granted" || permission === "denied") androidAlertPermission = permission;
    renderNotificationAlert();
  }

  function refreshDeviceNotificationStatus() {
    requestAndroidNotificationStatus();
    renderDeviceAlerts();
    renderNotificationAlert();
  }

  function currentNotificationPermission() {
    if (window.EstudiemosAndroid && typeof window.EstudiemosAndroid.postMessage === "function") {
      return androidNotificationPermission;
    }
    if (!("Notification" in window) || !("serviceWorker" in navigator)) return "unsupported";
    return Notification.permission;
  }

  function renderNotificationAlert() {
    const button = document.querySelector("[data-streak-notification-enable]");
    if (!button) return;
    const nativeAndroid = Boolean(window.EstudiemosAndroid && typeof window.EstudiemosAndroid.postMessage === "function");
    const permission = nativeAndroid ? androidAlertPermission : currentNotificationPermission();
    button.hidden = permission === "granted";
    button.dataset.permission = permission;
    button.title = permission === "denied"
      ? "Las notificaciones están bloqueadas. Habilitalas en los ajustes del dispositivo."
      : permission === "unsupported"
        ? "Instalá Estudiemos para activar recordatorios."
        : "Activar recordatorios de estudio";
    button.setAttribute("aria-label", button.title);
  }

  function renderDeviceAlerts() {
    const row = document.querySelector("[data-pomodoro-device-alerts-row]");
    const button = document.querySelector("[data-pomodoro-device-alerts]");
    if (!row || !button) return;
    const nativeAndroid = Boolean(window.EstudiemosAndroid && typeof window.EstudiemosAndroid.postMessage === "function");
    const supported = nativeAndroid || ("Notification" in window && "serviceWorker" in navigator);
    if (nativeAndroid) {
      const permission = androidNotificationPermission;
      button.disabled = permission === "granted";
      button.textContent = permission === "granted" ? "Activos" : permission === "denied" ? "Revisar ajustes" : "Activar";
      row.dataset.status = permission;
      row.title = "Activa recordatorios de racha entre las 12:00 y las 22:00.";
      return;
    }
    const permission = supported ? Notification.permission : "unsupported";
    button.disabled = permission === "granted" || permission === "denied" || !supported;
    button.textContent = permission === "granted"
      ? "Activos"
      : permission === "denied"
        ? "Bloqueados"
        : supported ? "Activar" : "Instalá la app";
    row.dataset.status = permission;
    row.title = supported
      ? "Permite mostrar el final del bloque como aviso del dispositivo."
      : "En iPhone, agregá Estudiemos a la pantalla de inicio para activar avisos.";
  }

  async function showDeviceNotification(title, body, overrides = {}) {
    if (!("Notification" in window) || Notification.permission !== "granted") return false;
    const relevant = () => !overrides.isRelevant || overrides.isRelevant();
    if (!relevant()) return false;
    const showDirect = () => {
      if (!relevant()) return false;
      const notification = new Notification(title, options);
      overrides.onDirect?.(notification);
      return true;
    };
    const options = {
      body,
      icon: new URL("../assets/icon-192.png", SCRIPT_URL).href,
      badge: new URL("../assets/icon-192.png", SCRIPT_URL).href,
      tag: overrides.tag || "estudiemos-pomodoro",
      renotify: true,
      silent: false,
      requireInteraction: overrides.requireInteraction ?? true,
      vibrate: [180, 90, 180, 90, 260],
      data: { url: location.href }
    };
    try {
      const registration = serviceWorkerRegistration || await navigator.serviceWorker?.ready;
      if (!relevant()) return false;
      if (registration) await registration.showNotification(title, options);
      else return showDirect();
      return true;
    } catch (error) {
      try {
        return showDirect();
      } catch (notificationError) {
        return false;
      }
    }
  }

  function loadStreakState() {
    let saved = {};
    try {
      saved = JSON.parse(localStorage.getItem(STREAK_STORAGE_KEY) || "{}");
    } catch (error) {}
    const days = {};
    if (saved.days && typeof saved.days === "object") {
      Object.entries(saved.days).forEach(([key, value]) => {
        const minutes = Math.max(0, Math.floor(Number(value) || 0));
        if (/^\d{4}-\d{2}-\d{2}$/.test(key) && minutes > 0) days[key] = minutes;
      });
    }
    const carrySeconds = {};
    if (saved.carrySeconds && typeof saved.carrySeconds === "object") {
      Object.entries(saved.carrySeconds).forEach(([key, value]) => {
        const seconds = Math.min(59, Math.max(0, Math.floor(Number(value) || 0)));
        if (/^\d{4}-\d{2}-\d{2}$/.test(key) && seconds > 0) carrySeconds[key] = seconds;
      });
    }
    return {
      version: 3,
      days,
      carrySeconds,
      goal: goals.read(saved),
      dailyGoals: goals.history(saved),
      reminderSlots: saved.reminderSlots && typeof saved.reminderSlots === "object" ? saved.reminderSlots : {}
    };
  }

  function saveStreakState() {
    pruneStreakHistory();
    try {
      localStorage.setItem(STREAK_STORAGE_KEY, JSON.stringify(streakState));
      window.dispatchEvent(new CustomEvent("estudiemos:data-change", {
        detail: { key: STREAK_STORAGE_KEY }
      }));
    } catch (error) {}
    syncStreakWithAndroid();
    clearCompletedStreakReminders();
  }

  function recordStudyPresence(minutes) {
    const amount = Math.max(0, Math.floor(Number(minutes) || 0));
    if (!amount) return;
    const today = dateKey(0);
    streakState.days[today] = (streakState.days[today] || 0) + amount;
    goals.recordDay(streakState, today);
    saveStreakState();
  }

  function recordStudyPresenceSeconds(seconds, date = dateKey(0)) {
    const amount = Math.max(0, Math.floor(Number(seconds) || 0));
    if (!amount) return;
    const today = date;
    const previousCarry = Math.max(0, Math.floor(Number(streakState.carrySeconds?.[today]) || 0));
    if (today === dateKey(0) || !streakState.dailyGoals?.[today]) goals.recordDay(streakState, today);
    const totalSeconds = previousCarry + amount;
    const minutes = Math.floor(totalSeconds / 60);
    streakState.carrySeconds ||= {};
    streakState.carrySeconds[today] = totalSeconds % 60;
    if (minutes) streakState.days[today] = (streakState.days[today] || 0) + minutes;
    saveStreakState();
  }

  function captureStudyProgress(now = Date.now()) {
    const account = window.EstudiemosAccount;
    if (timerAccountId !== 'guest' && !account?.isSynchronized?.()) return 0;
    if (sharedTimer && sharedTimer.writer !== timerDeviceId) return 0;
    return window.EstudiemosStudyCredit.capture(state, now);
  }

  function flushStudyCredit(allowHydrating = false) {
    if (!allowHydrating && timerAccountId !== 'guest' && !window.EstudiemosAccount?.isSynchronized?.()) return;
    if (sharedTimer && sharedTimer.writer !== timerDeviceId) {
      window.EstudiemosStudyCredit.take(state);
      return;
    }
    for (const [date, seconds] of Object.entries(window.EstudiemosStudyCredit.take(state))) recordStudyPresenceSeconds(seconds, date);
  }

  function streakSummary() {
    return goals.summary(streakState);
  }

  function renderStreak() {
    const summary = streakSummary();
    const streak = document.querySelector("[data-pomodoro-streak]");
    const message = document.querySelector("[data-pomodoro-streak-message]");
    const today = document.querySelector("[data-pomodoro-streak-today]");
    const panel = document.querySelector("[data-pomodoro-streak-panel]");
    const dayLabel = summary.currentStreak === 1 ? "día" : "días";
    if (streak) streak.textContent = `Racha: ${summary.currentStreak} ${dayLabel}`;
    if (today) today.textContent = summary.todayActive
      ? "Presencia registrada"
      : `${Math.min(summary.goalMinutes, summary.todayMinutes)}/${summary.goalMinutes} min`;
    if (message) {
      if (summary.todayActive) {
        message.textContent = `Últimos 7 días: ${summary.activeLast7} activos.`;
      } else if (summary.currentStreak > 0) {
        message.textContent = `Te faltan ${Math.max(0, summary.goalMinutes - summary.todayMinutes)} min para tu objetivo · Últimos 7 días: ${summary.activeLast7} activos.`;
      } else if (summary.activeLast7 > 0) {
        message.textContent = `Perdiste la racha, pero podés recuperar el ritmo con una sesión hoy · Últimos 7 días: ${summary.activeLast7} activos.`;
      } else {
        message.textContent = `Completá ${summary.goalMinutes} min para iniciar tu racha.`;
      }
    }
    if (panel) {
      panel.classList.toggle("is-active", summary.todayActive);
      panel.classList.toggle("is-recovery", !summary.todayActive && summary.currentStreak === 0 && summary.activeLast7 > 0);
    }
    const topButton = document.querySelector("[data-streak-open]");
    if (topButton) {
      topButton.classList.toggle("has-streak", summary.currentStreak > 0);
      topButton.classList.toggle("is-complete", summary.todayActive);
      topButton.title = summary.currentStreak > 0
        ? `Racha de ${summary.currentStreak} ${summary.currentStreak === 1 ? "día" : "días"}`
        : "Racha de estudio";
    }
    if (isStreakOpen()) renderStreakMenu(summary);
  }

  function renderStreakMenu(summary = streakSummary()) {
    const current = document.querySelector("[data-streak-current]");
    const progress = document.querySelector("[data-streak-progress]");
    const detail = document.querySelector("[data-streak-detail]");
    const week = document.querySelector("[data-streak-week]");
    const todayTime = document.querySelector("[data-streak-time-today]");
    const weekTime = document.querySelector("[data-streak-time-week]");
    const month = document.querySelector("[data-streak-month]");
    const grid = document.querySelector("[data-streak-calendar]");
    const dayLabel = summary.currentStreak === 1 ? "día" : "días";
    if (current) current.textContent = `${summary.currentStreak} ${dayLabel}`;
    if (progress) progress.textContent = summary.todayActive
      ? "Presencia registrada"
      : `${Math.min(summary.goalMinutes, summary.todayMinutes)}/${summary.goalMinutes} min hoy`;
    const goalLabel = document.querySelector('[data-streak-goal-label]');
    if (goalLabel) goalLabel.textContent = `Objetivo diario: ${summary.goalMinutes} min`;
    if (week) week.textContent = `${summary.activeLast7} activos`;
    const weekMinutes = Array.from({ length: 7 }, (_, offset) => {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() - offset);
      return Math.max(0, Number(streakState.days[dateValue(date)]) || 0);
    }).reduce((total, minutes) => total + minutes, 0);
    if (todayTime) todayTime.textContent = formatStudyDuration(summary.todayMinutes);
    if (weekTime) weekTime.textContent = formatStudyDuration(weekMinutes);
    if (detail) {
      detail.textContent = summary.todayActive
        ? "La presencia de hoy ya está completa."
        : summary.currentStreak > 0
          ? `Te faltan ${Math.max(0, summary.goalMinutes - summary.todayMinutes)} min para completar tu objetivo.`
          : summary.activeLast7 > 0
            ? "Perdiste la racha, pero podés recuperar el ritmo con una sesión hoy."
            : `Completá ${summary.goalMinutes} min de estudio para iniciar tu racha.`;
    }
    renderStreakChart();
    if (!month || !grid) return;

    const monthDate = new Date(streakViewYear, streakViewMonth, 1);
    const monthText = streakDate("month", { month: "long", year: "numeric" }, monthDate);
    month.textContent = monthText.charAt(0).toUpperCase() + monthText.slice(1);
    const startOffset = (monthDate.getDay() + 6) % 7;
    const start = new Date(streakViewYear, streakViewMonth, 1 - startOffset);
    const today = dateValue(new Date());
    const cells = [];
    for (let index = 0; index < 42; index += 1) {
      const date = new Date(start.getFullYear(), start.getMonth(), start.getDate() + index);
      const value = dateValue(date);
      const active = goals.active(streakState, value, today);
      const outside = date.getMonth() !== streakViewMonth;
      const label = streakDate("day", { weekday: "long", day: "numeric", month: "long" }, date);
      cells.push(`
        <span class="streak-calendar__day ${outside ? "is-outside" : ""} ${value === today ? "is-today" : ""} ${active ? "is-active" : ""}" aria-label="${label}${active ? ", presencia registrada" : ""}">
          <span>${date.getDate()}</span>
          ${active ? icon("streak") : ""}
        </span>
      `);
    }
    grid.innerHTML = cells.join("");
  }

  function renderStreakChart() {
    const plot = document.querySelector("[data-streak-chart]");
    const total = document.querySelector("[data-streak-chart-total]");
    const average = document.querySelector("[data-streak-chart-average]");
    const period = document.querySelector("[data-streak-chart-period]");
    if (!plot) return;

    const count = streakChartRange === "month" ? 30 : 7;
    const values = [];
    for (let offset = count - 1; offset >= 0; offset -= 1) {
      const date = new Date();
      date.setHours(12, 0, 0, 0);
      date.setDate(date.getDate() - offset);
      values.push({ date, minutes: Math.max(0, Number(streakState.days[dateValue(date)]) || 0) });
    }

    const totalMinutes = values.reduce((sum, item) => sum + item.minutes, 0);
    streakChartValues = values;
    const maxMinutes = Math.max(60, ...values.map((item) => item.minutes));
    const ceilingMinutes = Math.max(60, Math.ceil(maxMinutes / 60) * 60);
    const left = 30;
    const right = 278;
    const top = 12;
    const bottom = 86;
    const width = right - left;
    const height = bottom - top;
    const point = (item, index) => ({
      x: left + (values.length === 1 ? 0 : (index / (values.length - 1)) * width),
      y: bottom - (item.minutes / ceilingMinutes) * height
    });
    const points = values.map(point);
    const line = points.map((item) => `${item.x.toFixed(1)},${item.y.toFixed(1)}`).join(" ");
    const area = points.length
      ? `M ${points[0].x.toFixed(1)} ${bottom} L ${line.replaceAll(",", " ")} L ${points[points.length - 1].x.toFixed(1)} ${bottom} Z`
      : "";
    const labelIndexes = streakChartRange === "month" ? [0, 7, 14, 21, 29] : [0, 1, 2, 3, 4, 5, 6];
    const labels = labelIndexes.map((index) => {
      const item = values[index];
      const label = streakChartRange === "month"
        ? String(item.date.getDate())
        : streakDate("weekday", { weekday: "short" }, item.date).slice(0, 1).toUpperCase();
      return `<span style="left:${((points[index].x / 308) * 100).toFixed(2)}%">${label}</span>`;
    }).join("");

    plot.innerHTML = `
      <svg viewBox="0 0 308 98" role="img" aria-label="${formatStudyDuration(totalMinutes)} estudiadas en los últimos ${count} días">
        <line class="streak-chart__grid" x1="${left}" y1="${top}" x2="${right}" y2="${top}"></line>
        <line class="streak-chart__grid" x1="${left}" y1="${top + height / 2}" x2="${right}" y2="${top + height / 2}"></line>
        <line class="streak-chart__grid" x1="${left}" y1="${bottom}" x2="${right}" y2="${bottom}"></line>
        <text x="0" y="${top + 3}">${ceilingMinutes / 60} h</text>
        <text x="0" y="${top + height / 2 + 3}">${formatAxisHours(ceilingMinutes / 120)}</text>
        <text x="9" y="${bottom + 3}">0</text>
        <path class="streak-chart__area" d="${area}"></path>
        <polyline class="streak-chart__line" points="${line}"></polyline>
        ${points.map((item, index) => `<circle class="streak-chart__point" cx="${item.x.toFixed(1)}" cy="${item.y.toFixed(1)}" r="${values[index].minutes ? 2.8 : 1.8}"><title>${formatLongStudyDate(values[index].date)}: ${formatStudyDuration(values[index].minutes)}</title></circle>`).join("")}
      </svg>
      <div class="streak-chart__labels" aria-hidden="true">${labels}</div>
    `;
    if (total) total.textContent = formatStudyDuration(totalMinutes);
    if (average) average.textContent = `${Math.round(totalMinutes / count)} min por día`;
    if (period) period.textContent = streakChartRange === "month" ? "Últimos 30 días" : "Últimos 7 días";
    selectStreakChartPoint(streakChartSelected < 0 ? values.length - 1 : streakChartSelected);
    document.querySelectorAll("[data-streak-chart-range]").forEach((button) => {
      const active = button.dataset.streakChartRange === streakChartRange;
      button.classList.toggle("is-active", active);
      button.setAttribute("aria-pressed", String(active));
    });
  }

  function selectStreakChartPoint(index) {
    if (!streakChartValues.length) return;
    streakChartSelected = Math.min(streakChartValues.length - 1, Math.max(0, index));
    const item = streakChartValues[streakChartSelected];
    const label = `${formatLongStudyDate(item.date)} · ${formatStudyDuration(item.minutes)}`;
    const plot = document.querySelector("[data-streak-chart]");
    plot?.setAttribute("aria-valuemax", String(streakChartValues.length - 1));
    plot?.setAttribute("aria-valuenow", String(streakChartSelected));
    plot?.setAttribute("aria-valuetext", label);
    plot?.querySelectorAll(".streak-chart__point").forEach((point, i) => {
      point.classList.toggle("is-selected", i === streakChartSelected);
    });
    const selection = document.querySelector("[data-streak-chart-selection]");
    if (selection) selection.textContent = label;
  }

  function formatStudyDuration(minutes) {
    const value = Math.max(0, Number(minutes) || 0);
    const roundedMinutes = Math.round(value);
    const hours = Math.floor(roundedMinutes / 60);
    const remainingMinutes = roundedMinutes % 60;
    if (!hours) return `${remainingMinutes} min`;
    if (!remainingMinutes) return `${hours} h`;
    return `${hours} h ${remainingMinutes} min`;
  }

  function formatAxisHours(hours) {
    return Number.isInteger(hours) ? `${hours} h` : `${hours.toFixed(1).replace(".", ",")} h`;
  }

  function formatLongStudyDate(date) {
    return streakDate("chart", { weekday: "long", day: "numeric", month: "short" }, date);
  }

  function syncStreakWithAndroid() {
    try {
      if (!window.EstudiemosAndroid || typeof window.EstudiemosAndroid.postMessage !== "function") return;
      window.EstudiemosAndroid.postMessage(JSON.stringify({
        type: "pomodoro-streak-sync",
        threshold: goals.read(streakState).minutes,
        goal: streakState.goal, dailyGoals: streakState.dailyGoals,
        days: streakState.days
      }));
    } catch (error) {}
  }

  function syncPomodoroWithAndroid() {
    try {
      if (!window.EstudiemosAndroid || typeof window.EstudiemosAndroid.postMessage !== "function") return;
      window.EstudiemosAndroid.postMessage(JSON.stringify({
        type: "pomodoro-sync",
        state: {
          ...state,
          remaining: remainingSeconds()
        }
      }));
    } catch (error) {}
  }

  function startStreakReminderChecks() {
    window.clearInterval(streakReminderTimer);
    maybeShowStreakReminder();
    streakReminderTimer = window.setInterval(maybeShowStreakReminder, 60 * 1000);
    requestAndroidNotificationStatus();
    renderNotificationAlert();
  }

  async function clearStreakReminders() {
    for (const notification of streakReminderNotices) {
      try { notification.close(); } catch (_) {}
    }
    streakReminderNotices.clear();
    try {
      const registration = serviceWorkerRegistration || await navigator.serviceWorker?.getRegistration?.();
      const notifications = await registration?.getNotifications?.() || [];
      notifications.filter(n => n.tag?.startsWith('estudiemos-streak-')).forEach(n => n.close());
    } catch (_) {}
  }

  function clearCompletedStreakReminders() {
    const summary = streakSummary();
    const key = `${goalUserId}:${summary.today}`;
    if (!summary.todayActive) { streakReminderCleanupKey = ''; return; }
    if (streakReminderCleanupKey === key) return;
    streakReminderCleanupKey = key;
    clearStreakReminders();
  }

  async function maybeShowStreakReminder() {
    if (navigator.locks?.request) {
      const owner = window.EstudiemosAccount?.getUser()?.id || 'guest';
      return navigator.locks.request(`estudiemos-study-reminder-${owner}`, { ifAvailable: true }, async lock => {
        if (!lock) return;
        streakState = loadStreakState();
        return checkStreakReminder();
      });
    }
    return checkStreakReminder();
  }

  async function checkStreakReminder() {
    if (window.EstudiemosAndroid || streakReminderBusy) return;
    if (streakSummary().todayActive) { await clearStreakReminders(); return; }
    if (!("Notification" in window) || Notification.permission !== "granted") return;
    const account = window.EstudiemosAccount;
    if (!account) return;
    streakReminderBusy = true;
    try {
      await account.whenReady?.();
      let summary = streakSummary();
      const now = new Date(), minutes = now.getHours() * 60 + now.getMinutes();
      const previousSlots = Array.isArray(streakState.reminderSlots[summary.today]) ? streakState.reminderSlots[summary.today] : [];
      const due = slot => minutes >= slot.minutes && minutes < slot.minutes + 5;
      const hasEligibleSlot = STREAK_REMINDER_SLOTS.some(slot => due(slot) && !previousSlots.includes(slot.id));
      if (summary.todayActive) { await clearStreakReminders(); return; }
      if (!goals.read(streakState).configured || !hasEligibleSlot) return;
      const userId = account.getUser()?.id || '';
      // An old tab must pull progress from other devices before deciding to remind.
      if (userId && await account.refresh({force:true}) !== true) return;
      if ((account.getUser()?.id || '') !== userId) return;
      streakState = loadStreakState();
      summary = streakSummary();
      if (summary.todayActive) { await clearStreakReminders(); return; }
      // Windows owns delivery once connected; the browser must not echo its five notices.
      const nativeOwnsReminder = () => window.EstudiemosInboxAlarms?.nativeReady?.() === true;
      if (nativeOwnsReminder()) { await clearStreakReminders(); return; }
      const relevant = () => (account.getUser()?.id || '') === userId && streakSummary().today === summary.today && !streakSummary().todayActive && goals.read(streakState).configured && !nativeOwnsReminder() && STREAK_REMINDER_SLOTS.some(slot => { const now = new Date(); const minute = now.getHours() * 60 + now.getMinutes(); return minute >= slot.minutes && minute < slot.minutes + 5; });
      if (!relevant()) return;
      const delivered = Array.isArray(streakState.reminderSlots[summary.today]) ? streakState.reminderSlots[summary.today] : [];
      const eligible = STREAK_REMINDER_SLOTS.filter(slot => due(slot) && !delivered.includes(slot.id));
      if (!eligible.length) return;
      const latest = eligible[eligible.length - 1];
      const shown = await showDeviceNotification(
        "Momento de estudiar",
        `Te faltan ${Math.max(0, summary.goalMinutes - summary.todayMinutes)} min para completar tu objetivo de hoy.`,
        { tag: `estudiemos-streak-${summary.today}-${latest.id}`, requireInteraction: true, isRelevant: relevant,
          onDirect: notification => { streakReminderNotices.add(notification); notification.addEventListener('close', () => streakReminderNotices.delete(notification), { once: true }); } }
      );
      if (!relevant()) { await clearStreakReminders(); return; }
      if (!shown) return;
      streakState.reminderSlots[summary.today] = Array.from(new Set([...delivered, ...eligible.map(slot => slot.id)]));
      pruneReminderHistory();
      saveStreakState();
    } catch (_) {
      // Without a confirmed state, skip this reminder instead of guessing.
    } finally { streakReminderBusy = false; }
  }

  function pruneReminderHistory() {
    const oldest = dateKey(-14);
    Object.keys(streakState.reminderSlots).forEach((key) => {
      if (key < oldest) delete streakState.reminderSlots[key];
    });
  }

  function pruneStreakHistory() {
    const oldest = dateKey(-730);
    Object.keys(streakState.days).forEach((key) => {
      if (key < oldest) delete streakState.days[key];
    });
    Object.keys(streakState.carrySeconds || {}).forEach((key) => {
      if (key < oldest) delete streakState.carrySeconds[key];
    });
    Object.keys(streakState.dailyGoals || {}).forEach(key => { if (key < oldest) delete streakState.dailyGoals[key]; });
  }

  function dateKey(offset) {
    const date = new Date();
    date.setHours(12, 0, 0, 0);
    date.setDate(date.getDate() + offset);
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function dateValue(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  async function requestWakeLock() {
    if (!("wakeLock" in navigator) || document.visibilityState !== "visible" || wakeLock || wakeLockRequest) return;
    try {
      wakeLockRequest = navigator.wakeLock.request("screen");
      wakeLock = await wakeLockRequest;
      wakeLock.addEventListener("release", () => { wakeLock = null; }, { once: true });
    } catch (error) {
      wakeLock = null;
    } finally {
      wakeLockRequest = null;
    }
  }

  async function releaseWakeLock() {
    const current = wakeLock;
    wakeLock = null;
    if (!current) return;
    try { await current.release(); } catch (error) {}
  }

  function syncWakeLock() {
    if (state.running || alarmActive) requestWakeLock();
    else releaseWakeLock();
  }

  function prepareAudio(primeOutput = false) {
    if (navigator.userActivation?.hasBeenActive === false && audioContext?.state !== "running") return Promise.resolve(null);
    const context = getAudioContext();
    if (!context) return Promise.resolve(null);
    if (audioUnlockPromise) return audioUnlockPromise;

    audioUnlockPromise = (async () => {
      try {
        if (context.state === "suspended") await context.resume();
        if (primeOutput && context.state === "running") primeAudioOutput(context);
        return context;
      } catch (error) {
        return context;
      }
    })().finally(() => { audioUnlockPromise = null; });
    return audioUnlockPromise;
  }

  function getAudioContext() {
    if (audioContext) return audioContext;
    const AudioContext = window.AudioContext || window.webkitAudioContext;
    if (!AudioContext) return null;
    try { audioContext = new AudioContext(); } catch (_) { return null; }
    return audioContext;
  }

  function primeAudioOutput(context) {
    try {
      const buffer = context.createBuffer(1, 1, context.sampleRate);
      const source = context.createBufferSource();
      const gain = context.createGain();
      gain.gain.value = 0.0001;
      source.buffer = buffer;
      source.connect(gain);
      gain.connect(context.destination);
      source.start(0);
      source.addEventListener?.("ended", () => {
        source.disconnect();
        gain.disconnect();
      }, { once: true });
    } catch (error) {}
  }

  async function startAlarm() {
    stopAlarm();
    const generation = ++alarmGeneration;
    alarmActive = true;
    render();
    syncWakeLock();

    const context = await prepareAudio();
    if (!alarmActive || generation !== alarmGeneration || !context || context.state !== "running") return;
    playAlarmPattern();
    alarmInterval = window.setInterval(playAlarmPattern, alarmPattern().repeat);
  }

  function stopAlarm() {
    if (alarmInterval) clearInterval(alarmInterval);
    alarmInterval = 0;
    alarmGeneration += 1;
    alarmActive = false;
  }

  function resumeActiveAlarm() {
    if (!alarmActive) return;
    prepareAudio().then((context) => {
      if (alarmActive && context?.state === "running") playAlarmPattern();
    });
  }

  function playAlarmPattern() {
    const context = getAudioContext();
    if (!context || context.state !== "running") {
      resumeActiveAlarm();
      return;
    }
    const pattern = alarmPattern();
    const now = context.currentTime;
    const master = context.createGain();
    const limiter = createAudioLimiter(context);
    master.gain.setValueAtTime(Math.max(0.15, state.alarmVolume) * 0.8, now);
    master.connect(limiter);
    limiter.connect(context.destination);

    pattern.notes.forEach((frequency, index) => {
      const start = now + index * pattern.spacing;
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      oscillator.type = pattern.wave;
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(1, start + 0.025);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + pattern.duration);
      oscillator.connect(gain);
      gain.connect(master);
      oscillator.start(start);
      oscillator.stop(start + pattern.duration + 0.03);
    });

    setTimeout(() => {
      master.disconnect();
      limiter.disconnect();
    }, pattern.repeat - 100);
  }

  function alarmPattern() {
    const patterns = {
      digital: { notes: [740, 880, 740], wave: "sine", spacing: 0.28, duration: 0.23, repeat: 1900 },
      bell: { notes: [659.25, 987.77], wave: "triangle", spacing: 0.42, duration: 0.65, repeat: 2400 },
      chime: { notes: [523.25, 659.25, 783.99, 1046.5], wave: "sine", spacing: 0.22, duration: 0.42, repeat: 2300 },
      pulse: { notes: [880, 880, 1046.5, 1046.5], wave: "square", spacing: 0.2, duration: 0.13, repeat: 1750 }
    };
    return patterns[state.alarmMode] || patterns.digital;
  }

  function toggleAmbient() {
    prepareAudio(true);
    if (ambientPlaying) stopAmbient();
    else startAmbient();
    render();
  }

  function startAmbient() {
    stopAmbient(false);
    const selected = state.ambientMode === "random" ? randomAmbientMode() : state.ambientMode;
    state.currentAmbient = selected;
    if (selected === "spotify") {
      saveState();
      renderSoundControls();
      return;
    }

    const context = getAudioContext();
    if (!context) return;

    ambientGain = context.createGain();
    const limiter = createAudioLimiter(context);
    ambientGain.gain.value = ambientOutputGain(state.ambientVolume);
    ambientGain.connect(limiter);
    limiter.connect(context.destination);
    ambientNodes.push(limiter);

    if (selected === "rain") startNoiseAmbient("rain", context, ambientGain);
    else if (selected === "brown") startNoiseAmbient("brown", context, ambientGain);
    else startJazzAmbient(context, ambientGain, selected);

    ambientPlaying = true;
    if (state.ambientMode === "random") {
      ambientIntervals.push(window.setInterval(startAmbient, 180000));
    }
    saveState();
    renderSoundControls();
  }

  function stopAmbient(renderAfter = true) {
    ambientIntervals.forEach(clearInterval);
    ambientIntervals = [];
    ambientNodes.forEach((node) => {
      try { node.stop?.(); } catch (error) {}
      try { node.disconnect?.(); } catch (error) {}
    });
    ambientNodes = [];
    if (ambientGain) {
      try { ambientGain.disconnect(); } catch (error) {}
    }
    ambientGain = null;
    ambientPlaying = false;
    if (renderAfter) renderSoundControls();
  }

  function startNoiseAmbient(kind, context, destination) {
    const seconds = 3;
    const buffer = context.createBuffer(1, context.sampleRate * seconds, context.sampleRate);
    const channel = buffer.getChannelData(0);
    let brown = 0;
    for (let index = 0; index < channel.length; index += 1) {
      const white = Math.random() * 2 - 1;
      if (kind === "brown") {
        brown = (brown + 0.02 * white) / 1.02;
        channel[index] = brown * 3.2;
      } else {
        channel[index] = white * 0.34;
      }
    }

    const source = context.createBufferSource();
    const filter = context.createBiquadFilter();
    source.buffer = buffer;
    source.loop = true;
    filter.type = kind === "brown" ? "lowpass" : "bandpass";
    filter.frequency.value = kind === "brown" ? 620 : 2400;
    filter.Q.value = kind === "brown" ? 0.5 : 0.7;
    source.connect(filter);
    filter.connect(destination);
    source.start();
    ambientNodes.push(source, filter);
  }

  function startJazzAmbient(context, destination, mode) {
    const arrangements = {
      jazz: {
        chords: [
          [261.63, 329.63, 392, 493.88, 587.33],
          [220, 261.63, 329.63, 392, 493.88],
          [174.61, 220, 261.63, 329.63, 392],
          [196, 246.94, 293.66, 369.99, 440],
          [220, 277.18, 329.63, 415.3, 493.88],
          [146.83, 185, 220, 277.18, 329.63],
          [164.81, 207.65, 246.94, 311.13, 369.99],
          [196, 246.94, 293.66, 349.23, 440]
        ],
        melody: [659.25, 587.33, 493.88, 523.25, 554.37, 493.88, 440, 493.88],
        interval: 3200
      },
      jazzCafe: {
        chords: [
          [220, 277.18, 329.63, 415.3, 493.88],
          [246.94, 293.66, 369.99, 440, 554.37],
          [196, 246.94, 311.13, 369.99, 466.16],
          [220, 261.63, 329.63, 392, 493.88],
          [174.61, 220, 277.18, 329.63, 415.3],
          [185, 233.08, 277.18, 349.23, 415.3],
          [196, 246.94, 293.66, 369.99, 440],
          [164.81, 207.65, 261.63, 311.13, 392]
        ],
        melody: [554.37, 659.25, 587.33, 493.88, 523.25, 466.16, 440, 523.25],
        interval: 2850
      },
      jazzNight: {
        chords: [
          [164.81, 196, 246.94, 293.66, 369.99],
          [146.83, 185, 220, 277.18, 329.63],
          [174.61, 207.65, 261.63, 311.13, 392],
          [130.81, 164.81, 196, 246.94, 293.66],
          [138.59, 174.61, 207.65, 261.63, 311.13],
          [155.56, 196, 233.08, 293.66, 349.23],
          [146.83, 185, 220, 261.63, 329.63],
          [164.81, 207.65, 246.94, 293.66, 369.99]
        ],
        melody: [493.88, 440, 392, 369.99, 415.3, 392, 349.23, 440],
        interval: 3600
      }
    };
    const arrangement = arrangements[mode] || arrangements.jazz;
    let chordIndex = 0;

    const playChord = () => {
      const now = context.currentTime;
      const indexInSequence = chordIndex % arrangement.chords.length;
      const notes = arrangement.chords[indexInSequence];
      const melodyNote = arrangement.melody[indexInSequence];
      chordIndex += 1;
      notes.forEach((frequency, index) => {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = index % 2 ? "sine" : "triangle";
        oscillator.frequency.value = frequency;
        oscillator.detune.value = index * 2;
        gain.gain.setValueAtTime(0.0001, now);
        gain.gain.exponentialRampToValueAtTime(0.035, now + 0.12 + index * 0.02);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + arrangement.interval / 1000 - 0.12);
        oscillator.connect(gain);
        gain.connect(destination);
        oscillator.start(now);
        oscillator.stop(now + arrangement.interval / 1000);
      });

      const bass = context.createOscillator();
      const bassGain = context.createGain();
      bass.type = "sine";
      bass.frequency.value = notes[0] / 2;
      bassGain.gain.setValueAtTime(0.0001, now);
      bassGain.gain.exponentialRampToValueAtTime(0.07, now + 0.04);
      bassGain.gain.exponentialRampToValueAtTime(0.0001, now + 1.45);
      bass.connect(bassGain);
      bassGain.connect(destination);
      bass.start(now);
      bass.stop(now + 1.5);

      [0.45, 1.35, 2.05].forEach((offset, melodyIndex) => {
        const lead = context.createOscillator();
        const leadGain = context.createGain();
        lead.type = "sine";
        lead.frequency.value = melodyNote * (melodyIndex === 1 ? 1.12246 : melodyIndex === 2 ? 0.8909 : 1);
        leadGain.gain.setValueAtTime(0.0001, now + offset);
        leadGain.gain.exponentialRampToValueAtTime(0.025, now + offset + 0.04);
        leadGain.gain.exponentialRampToValueAtTime(0.0001, now + offset + 0.48);
        lead.connect(leadGain);
        leadGain.connect(destination);
        lead.start(now + offset);
        lead.stop(now + offset + 0.5);
      });
    };

    playChord();
    ambientIntervals.push(window.setInterval(playChord, arrangement.interval));
  }

  function randomAmbientMode() {
    const modes = ["jazz", "jazzCafe", "jazzNight", "rain", "brown"];
    return modes[Math.floor(Math.random() * modes.length)];
  }

  function renderSoundControls() {
    const button = document.querySelector("[data-pomodoro-ambient-toggle]");
    const nowPlaying = document.querySelector("[data-pomodoro-now-playing]");
    const spotifyPlayer = document.querySelector("[data-pomodoro-spotify-player]");
    const soundPanel = document.querySelector("[data-pomodoro-sound-panel]");
    const ambientVolumeRow = document.querySelector("[data-pomodoro-ambient-volume-row]");
    const spotifySelected = state.ambientMode === "spotify";
    if (button) {
      button.hidden = spotifySelected;
      button.classList.toggle("is-playing", ambientPlaying);
      button.innerHTML = ambientPlaying
        ? `${icon("pause")}<span>Pausar</span>`
        : `${icon("play")}<span>Reproducir</span>`;
    }
    if (nowPlaying) {
      nowPlaying.textContent = spotifySelected
        ? "Reproducción mediante Spotify"
        : ambientPlaying ? `Sonando: ${ambientLabel(state.currentAmbient)}` : "";
    }
    if (spotifyPlayer) {
      spotifyPlayer.hidden = !spotifySelected;
      if (spotifySelected && isOpen() && soundPanel && !soundPanel.hidden) loadSpotifyPlayer();
    }
    if (ambientVolumeRow) ambientVolumeRow.hidden = spotifySelected;
  }

  function setAmbientMode(value) {
    const previousMode = state.ambientMode;
    state.ambientMode = value;
    saveState();
    if (ambientPlaying) startAmbient();
    if (previousMode === "spotify" && state.ambientMode !== "spotify") resetSpotifyPlayer();
    render();
  }

  function setAmbientVolume(value) {
    state.ambientVolume = volumeNumber(value, state.ambientVolume, 2);
    if (ambientGain) {
      const context = getAudioContext();
      if (context) ambientGain.gain.setTargetAtTime(ambientOutputGain(state.ambientVolume), context.currentTime, 0.04);
    }
    saveState();
    render();
  }

  function resetSpotifyPlayer() {
    document.querySelector("[data-pomodoro-spotify-player] iframe")?.removeAttribute("src");
    getPipDocument()?.querySelector("[data-pip-spotify] iframe")?.removeAttribute("src");
  }

  function loadSpotifyPlayer() {
    const iframe = document.querySelector("[data-pomodoro-spotify-player] iframe");
    if (!iframe || iframe.getAttribute("src")) return;
    iframe.src = iframe.dataset.src;
  }

  function ambientLabel(mode) {
    if (mode === "jazzCafe") return "Jazz de café";
    if (mode === "jazzNight") return "Jazz nocturno";
    if (mode === "rain") return "Lluvia suave";
    if (mode === "brown") return "Ruido marrón";
    return "Jazz suave";
  }

  function ambientOutputGain(value) {
    return volumeNumber(value, 0.28, 2) * 2.2;
  }

  function createAudioLimiter(context) {
    const limiter = context.createDynamicsCompressor();
    limiter.threshold.value = -10;
    limiter.knee.value = 12;
    limiter.ratio.value = 8;
    limiter.attack.value = 0.004;
    limiter.release.value = 0.22;
    return limiter;
  }

  function readStoredTimer() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
      return saved && typeof saved === 'object' && !Array.isArray(saved) ? saved : null;
    } catch (_) { return null; }
  }

  function adoptTimerState(saved = readStoredTimer()) {
    if (!saved || !Number.isFinite(Number(saved.updatedAt)) || Number(saved.updatedAt) <= Number(state.updatedAt || 0)) return false;
    state = loadState(saved);
    stopTicker();
    reconcileTimer(false);
    render();
    startTickerIfNeeded();
    syncWakeLock();
    return true;
  }

  function loadState(saved = readStoredTimer() || {}) {

    const legacyMode = saved.mode ? (saved.mode === "focus" ? "study" : "break") : "study";
    const phase = saved.phase === "study" || saved.phase === "break" ? saved.phase : legacyMode;
    const config = {
      blocks: positiveInteger(saved.config?.blocks ?? saved.totalBlocks, DEFAULT_CONFIG.blocks),
      study: configInteger("study", saved.config?.study ?? saved.durations?.focus, DEFAULT_CONFIG.study),
      break: configInteger("break", saved.config?.break ?? saved.durations?.short, DEFAULT_CONFIG.break)
    };
    const fallbackRemaining = config[phase] * 60;

    return {
      config,
      phase,
      currentBlock: Math.min(config.blocks, positiveInteger(saved.currentBlock, 1)),
      remaining: nonNegativeNumber(saved.remaining, fallbackRemaining),
      running: Boolean(saved.running && Number(saved.endAt) > 0),
      endAt: Number(saved.endAt) || 0,
      // Older versions saved false by default, without an explicit preference.
      autoStart: saved.autoStartConfigured !== true || saved.autoStart !== false,
      autoStartConfigured: saved.autoStartConfigured === true,
      ambientMode: ["jazz", "jazzCafe", "jazzNight", "rain", "brown", "spotify", "random"].includes(saved.ambientMode) ? saved.ambientMode : "jazz",
      currentAmbient: ["jazz", "jazzCafe", "jazzNight", "rain", "brown", "spotify"].includes(saved.currentAmbient) ? saved.currentAmbient : "jazz",
      alarmMode: ["digital", "bell", "chime", "pulse"].includes(saved.alarmMode) ? saved.alarmMode : "digital",
      ambientVolume: volumeNumber(saved.ambientVolume, 0.28, 2),
      alarmVolume: Math.max(0.15, volumeNumber(saved.alarmVolume, 0.65, 2)),
      completedDate: saved.completedDate || todayKey(),
      completedToday: nonNegativeInteger(saved.completedToday, 0),
      studyCreditAt: Number(saved.studyCreditAt) || (saved.running && phase === "study" ? Number(saved.updatedAt) || Date.now() : 0),
      pendingStudySeconds: nonNegativeInteger(saved.pendingStudySeconds, 0),
      pendingStudyDays: saved.pendingStudyDays && typeof saved.pendingStudyDays === 'object' ? saved.pendingStudyDays : {},
      updatedAt: Number(saved.updatedAt) || 0,
      sharedUpdatedAt: Number(saved.sharedUpdatedAt) || 0,
      sharedWriter: typeof saved.sharedWriter === 'string' ? saved.sharedWriter : ''
    };
  }

  function saveState() {
    // A suspended tab must not overwrite a more recent play/pause from another view.
    if (adoptTimerState()) return;
    state.updatedAt = Math.max(Date.now(), Number(state.updatedAt || 0) + 1);
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (error) {}
    syncPomodoroWithAndroid();
    publishSharedTimer();
  }

  function receiveSharedTimer() {
    if (!timerSync) return;
    if (!window.EstudiemosAccount?.getUser() && localStorage.getItem('estudiemos_cloud_user')) return;
    const identity = window.EstudiemosAccount?.getUser()?.id || 'guest';
    if (identity !== timerAccountId) {
      timerAccountId = identity;
      sharedTimer = null;
      state = loadState({});
      stopAlarm();stopTicker();
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }
    const incoming = timerSync.normalize(localStorage.getItem(timerSync.KEY));
    if (!incoming || timerSync.compare(incoming, sharedTimer) <= 0) {
      render();syncPomodoroWithAndroid();return;
    }
    // Only the controlling device credits study; a remote view never replays pending minutes.
    if (sharedTimer?.writer === timerDeviceId && incoming.previous?.updatedAt === sharedTimer.updatedAt
        && incoming.previous?.writer === sharedTimer.writer) {
      window.EstudiemosStudyCredit.capture(state, Math.min(Date.now(), incoming.updatedAt));
      flushStudyCredit(true);
    }
    sharedTimer = incoming;
    stopAlarm();stopTicker();
    state = loadState({...state,...incoming,
      remaining:incoming.running?Math.max(0,Math.ceil((incoming.endAt-Date.now())/1000)):incoming.remaining,
      studyCreditAt:incoming.running&&incoming.phase==='study'&&incoming.writer===timerDeviceId?Math.max(Number(state.studyCreditAt)||0,incoming.updatedAt):0,
      pendingStudySeconds:0,pendingStudyDays:{},
      sharedUpdatedAt:incoming.updatedAt,sharedWriter:incoming.writer,
      updatedAt:Math.max(Date.now(),Number(state.updatedAt||0)+1)
    });
    localStorage.setItem(STORAGE_KEY,JSON.stringify(state));
    render();startTickerIfNeeded();syncWakeLock();syncPomodoroWithAndroid();
  }

  function publishSharedTimer() {
    if (!timerSync) return;
    const account=window.EstudiemosAccount,user=account?.getUser();
    if (!user || user.id!==timerAccountId || !account.isSynchronized()) return;
    if (sharedTimer && timerSync.signature(state)===timerSync.signature(sharedTimer)) return;
    const previous=sharedTimer?{updatedAt:sharedTimer.updatedAt,writer:sharedTimer.writer}:null;
    sharedTimer={...timerSync.controls(state),updatedAt:Math.max(Date.now(),Number(sharedTimer?.updatedAt||0)+1),writer:timerDeviceId,previous};
    state.sharedUpdatedAt=sharedTimer.updatedAt;
    state.sharedWriter=sharedTimer.writer;
    localStorage.setItem(STORAGE_KEY,JSON.stringify(state));
    localStorage.setItem(timerSync.KEY,JSON.stringify(sharedTimer));
    syncPomodoroWithAndroid();
    window.dispatchEvent(new CustomEvent('estudiemos:data-change',{detail:{key:timerSync.KEY}}));
  }

  function normalizeDailyCount() {
    const today = todayKey();
    if (state.completedDate === today) return;
    state.completedDate = today;
    state.completedToday = 0;
    saveState();
  }

  function todayKey() {
    const date = new Date();
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;
  }

  function positiveInteger(value, fallback) {
    const number = Math.floor(Number(value));
    return Number.isFinite(number) && number >= 1 ? Math.min(number, Number.MAX_SAFE_INTEGER) : fallback;
  }

  function configInteger(key, value, fallback) {
    if (key === "blocks") return Math.min(12, positiveInteger(value, fallback));
    const number = Math.floor(Number(value));
    return Number.isFinite(number) ? Math.min(MAX_MINUTES, Math.max(0, number)) : fallback;
  }

  function wrapMinute(value) {
    return ((Math.floor(Number(value)) % MINUTE_VALUES) + MINUTE_VALUES) % MINUTE_VALUES;
  }

  function nonNegativeInteger(value, fallback) {
    const number = Math.floor(Number(value));
    return Number.isFinite(number) && number >= 0 ? number : fallback;
  }

  function nonNegativeNumber(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) && number >= 0 ? number : fallback;
  }

  function volumeNumber(value, fallback, maximum) {
    const number = Number(value);
    return Number.isFinite(number) ? Math.min(maximum, Math.max(0, number)) : fallback;
  }

  function compactTime(seconds) {
    return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  }

  function icon(name) {
    if (name === "minus" || name === "plus") return `<svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><path d="M5 12h14${name === "plus" ? "M12 5v14" : ""}"/></svg>`;
    const icons = {
      timer: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 2h6v2H9V2Zm3 4a8 8 0 1 1-8 8 8 8 0 0 1 8-8Zm0 2a6 6 0 1 0 6 6 6 6 0 0 0-6-6Zm-1 2h2v4.4l2.8 1.7-1 1.7-3.8-2.3V10Zm6.7-4.1 1.4-1.4 1.4 1.4-1.4 1.4-1.4-1.4Z"/></svg>',
      close: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6.7 5.3 5.3 5.3 5.3-5.3 1.4 1.4-5.3 5.3 5.3 5.3-1.4 1.4-5.3-5.3-5.3 5.3-1.4-1.4 5.3-5.3-5.3-5.3 1.4-1.4Z"/></svg>',
      play: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.2v13.6L19 12 8 5.2Z"/></svg>',
      pause: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h4v14H7V5Zm6 0h4v14h-4V5Z"/></svg>',
      reset: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.6 5.6A9 9 0 1 1 3 12h2a7 7 0 1 0 2-4.9L10 10H3V3l2.6 2.6Z"/></svg>',
      skip: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5.5 15 12 5 18.5v-13ZM17 5h2v14h-2V5Z"/></svg>',
      bell: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a2 2 0 0 1 2 2v.4a7 7 0 0 1 5 6.7V17h2v2H3v-2h2v-5.9a7 7 0 0 1 5-6.7V4a2 2 0 0 1 2-2Zm0 4a5 5 0 0 0-5 5.1V17h10v-5.9A5 5 0 0 0 12 6Zm-2 15h4a2 2 0 0 1-4 0Z"/></svg>',
      bellOff: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4.3 3 16.7 16.7-1.3 1.3-2.4-2.4H5v-2h2v-5.1c0-1.3.4-2.5 1.1-3.5L3 4.3 4.3 3Zm5.3 6.4c-.4.6-.6 1.3-.6 2.1v5.1h6.3L9.6 9.4ZM12 2a2 2 0 0 1 2 2v.4a7 7 0 0 1 5 6.7v3.2l-2-2v-1.2a5 5 0 0 0-5-5c-.5 0-1 .1-1.5.2L8.9 4.7c.4-.1.7-.2 1.1-.3V4a2 2 0 0 1 2-2Zm-2 18h4a2 2 0 0 1-4 0Z"/></svg>',
      music: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M19 3v12.2A3.5 3.5 0 1 1 17 12V6.1l-8 1.8v9.3A3.5 3.5 0 1 1 7 14V6.3L19 3ZM5.5 16A1.5 1.5 0 1 0 7 17.5V16H5.5Zm10 0a1.5 1.5 0 1 0 1.5 1.5V16h-1.5Z"/></svg>',
      popout: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 4h6v6h-2V7.4l-7.3 7.3-1.4-1.4L16.6 6H14V4ZM5 6h6v2H7v9h9v-4h2v6H5V6Z"/></svg>',
      settings: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9.7 4.1a2.3 2.3 0 0 1 4.6 0 2.3 2.3 0 0 0 3.3 1.9 2.3 2.3 0 0 1 2.3 4 2.3 2.3 0 0 0 0 3.8 2.3 2.3 0 0 1-2.3 4 2.3 2.3 0 0 0-3.3 1.9 2.3 2.3 0 0 1-4.6 0 2.3 2.3 0 0 0-3.3-1.9 2.3 2.3 0 0 1-2.3-4 2.3 2.3 0 0 0 0-3.8 2.3 2.3 0 0 1 2.3-4 2.3 2.3 0 0 0 3.3-1.9ZM12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Z"/></svg>',
      streak: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.2 2.2c.4 3-1 4.7-2.4 6.3-1.2-2.2-2.9-3.8-5-5.4.3 3.8-2.4 5.7-2.4 10.3A8.6 8.6 0 0 0 12 22a8.6 8.6 0 0 0 8.6-8.6c0-4.1-2.3-7.8-7.4-11.2ZM12 19.7a4.2 4.2 0 0 1-4.2-4.2c0-1.8.9-3.1 2.1-4.4.2 1.5.9 2.4 1.7 3.2 1.1-1.4 1.8-2.8 1.8-4.7 1.8 1.5 2.8 3.4 2.8 5.9a4.2 4.2 0 0 1-4.2 4.2Z"/></svg>',
      alert: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.5 21 20H3L12 3.5Z"/><path d="M12 9v5.2M12 17.2v.2"/></svg>',
      chevronUp: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5.4 14.8 1.4 1.4 5.2-5.2 5.2 5.2 1.4-1.4L12 8.2l-6.6 6.6Z"/></svg>',
      chevronDown: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="m5.4 9.2 1.4-1.4 5.2 5.2 5.2-5.2 1.4 1.4L12 15.8 5.4 9.2Z"/></svg>'
    };
    return icons[name] || "";
  }
})();
