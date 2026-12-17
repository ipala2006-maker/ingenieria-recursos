const assert = require('node:assert/strict');
const { chromium } = require(require.resolve('playwright', { paths: [__dirname, ...require('node:module').globalPaths] }));
const { createPreview } = require('./helpers/workspace-preview.cjs');

(async () => {
  const server = createPreview({ built: process.argv.includes('--built') });
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const origin = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ channel: 'chrome' });
  try {
    for (const [name, width, ua, touch, platform, desktop, android] of [
      ['Windows', 1440, 'Windows NT 10.0', false, 'Win32', true, false],
      ['Android', 360, 'Linux; Android 14; Mobile', true, 'Linux', false, true],
      ['iPad', 820, 'Macintosh; Intel Mac OS X', true, 'MacIntel', false, false],
      ['Mac', 1280, 'Macintosh; Intel Mac OS X', false, 'MacIntel', true, false],
      ['iPhone', 320, 'iPhone; CPU iPhone OS', true, 'iPhone', false, false]
    ]) {
      const page = await browser.newPage({ viewport: {width, height: 820}, userAgent: 'Mozilla/5.0 (' + ua + ')', hasTouch: touch, serviceWorkers: 'block' });
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript(({platform,touch}) => {
        Object.defineProperty(navigator, 'platform', {get: () => platform});
        Object.defineProperty(navigator, 'maxTouchPoints', {get: () => touch ? 5 : 0});
        window.supabase = {createClient: () => ({auth: {
          getSession: async () => ({data: {session: null}}), onAuthStateChange() {}
        }})};
      }, {platform,touch});
      await page.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.origin !== origin) return route.abort();
        if (u.pathname === '/api/account-config' && !u.search) return route.fulfill({json: {enabled:true,url:'https://example.test',publishableKey:'test-only'}});
        return route.continue();
      });
      await page.goto(origin + '/?pantalla=cuenta');
      const panel = page.locator('.account-panel');
      await panel.locator('[data-account-auth]').waitFor();
      assert.equal(await panel.locator('#accountDeviceHeading').innerText(), name + ' · Navegador');
      assert.equal(await panel.locator('[data-account-desktop-widgets]').isVisible(), desktop);
      assert.equal(await panel.locator('[data-account-android-widgets]').isVisible(), android);
      assert.equal(await panel.locator('[data-account-setup-alarms]').isVisible(), name === 'Windows');
      assert.equal(await panel.locator('[data-account-install-windows][href$="instalar#pc"]').isVisible(), name === 'Windows');
      assert.equal(await panel.locator('[data-android-widget-install][href$="instalar#android-widgets"]').isVisible(), android);
      assert.equal(await panel.locator('[data-account-ios-help]').isVisible(), ['iPhone','iPad'].includes(name));
      assert.equal(await panel.locator('[data-account-update-label]').textContent(), 'Recargar versión web');
      assert.equal(await panel.locator('[data-account-audience]').innerText().then(s => s.toLowerCase()), 'estudiantes y docentes');
      await page.evaluate(() => window.EstudiemosCourseRole.set('student'));
      assert.match(await panel.locator('[data-account-audience]').textContent(), /Estudiante$/);
      const columns = await panel.locator('.account-layout').evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length);
      if (width >= 1200 || width < 400) assert.equal(columns, width >= 1200 ? 2 : 1);
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      if (android) {
        await page.evaluate(() => {window.EstudiemosAndroid = {postMessage() {}}; window.dispatchEvent(new Event('estudiemos-android-ready'));});
        assert.equal(await panel.locator('#accountDeviceHeading').textContent(), 'Android · App instalada');
        assert.equal(await panel.locator('[data-android-widget-install]').isVisible(), false);
        assert.equal(await panel.locator('[data-android-widget-requirement]').isVisible(), false);
        assert.equal(await panel.locator('[data-android-widget-list]').isVisible(), true);
        assert.equal(await panel.locator('[data-account-update-label]').textContent(), 'Actualizar Estudiemos');
      }
      await panel.locator('[data-account-reset]').click();
      assert.equal(await panel.locator('#accountTitle').textContent(), 'Recuperar contraseña');
      assert.equal(await panel.locator('[data-account-device]').isVisible(), false);
      await panel.locator('[data-recovery-back]').click();
      assert.equal(await panel.locator('[data-account-device]').isVisible(), true);
      assert.deepEqual(errors, []);
      await page.close(); console.log('PASS account context: ' + name);
    }
  } finally {
    await browser.close(); server.closeAllConnections(); await new Promise(resolve => server.close(resolve));
  }
})().catch(error => {console.error(error); process.exitCode = 1;});
