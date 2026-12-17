// Isolated Google message probe: no production DOM, account data or ad delivery.
const { chromium } = require('playwright');
const assert = require('node:assert/strict');

(async () => {
  const {publisher, origin} = await import('../shared/study-ad-config.js');
  const browser = await chromium.launch({channel:'chrome'});
  try {
    const page = await browser.newPage({locale:'es-AR', serviceWorkers:'block'});
    const host = 'fundingchoicesmessages.google.com';
    const url = origin + '/consentimiento?fc=alwaysshow&fctype=gdpr';
    const tag = 'https://' + host + '/i/' + publisher.slice(3) + '?ers=1';
    const blocked = new Set();
    await page.route('**/*', route => {
      const target = new URL(route.request().url());
      if (target.href === url) return route.fulfill({contentType:'text/html',
        body:'<!doctype html><html lang="es"><head><meta charset="utf-8"><script async src="' + tag + '"></script></head><body></body></html>'});
      if (target.origin === 'https://' + host || target.href === origin + '/assets/icon-512.png') return route.continue();
      blocked.add(target.hostname);
      return route.abort();
    });
    await page.goto(url);
    const reject = page.getByRole('button',{name:/^(No consentir|No doy mi consentimiento|Rechazar( todo)?)$/i});
    const accept = page.getByRole('button',{name:/^(Consentir|Aceptar( todo)?)$/i});
    const manage = page.getByRole('button',{name:/^Gestionar opciones$/i});
    const decision = expected => page.evaluate(expected => new Promise((resolve,reject) => {
      const timer = setTimeout(() => reject(Error('No completed Google TCF decision')),8000);
      window.__tcfapi('addEventListener',2,(data,ok) => {
        if (!ok || data?.cmpId !== 300 || data.eventStatus !== 'useractioncomplete' ||
            !data.tcString || data.purpose?.consents?.[1] !== expected) return;
        clearTimeout(timer);
        window.__tcfapi('removeEventListener',2,()=>{},data.listenerId);
        resolve();
      });
    }),expected);
    try {
      await reject.waitFor({timeout:12000});
      assert.ok(await accept.isVisible() && await manage.isVisible());
      await Promise.all([decision(false),reject.click()]);
      await page.evaluate(() => window.googlefc.showRevocationMessage());
      await manage.click({timeout:8000});
      await page.getByRole('button',{name:'Confirmar opciones',exact:true}).waitFor({timeout:5000});
      await Promise.all([decision(true),page.getByRole('button',{name:'Aceptar todo',exact:true}).click()]);
      for (const [button,value] of [[reject,false],[accept,true],[reject,false]]) {
        await page.evaluate(() => window.googlefc.showRevocationMessage());
        await button.waitFor({timeout:8000});
        await Promise.all([decision(value),button.click()]);
      }
      assert.ok((await page.context().cookies(origin)).some(c => c.name === 'FCCDCF'));
      assert.deepEqual([...blocked],[]);
      console.log('Google CMP: Spanish controls, completed choices and withdrawal; verify normal reload separately.');
    } catch (error) {
      console.error({inactive:await page.locator('iframe[name="googlefcInactive"]').count(), blocked:[...blocked]});
      throw error;
    }
  } finally { await browser.close(); }
})().catch(error => {console.error(error.message);process.exitCode=1;});
