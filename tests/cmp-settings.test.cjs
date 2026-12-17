const test = require('node:test');
const assert = require('node:assert/strict');
const vm = require('node:vm');
const source = require('node:fs').readFileSync(require.resolve('../scripts/cmp-preferences.js'), 'utf8');

function settings(api) {
  const status = {hidden:true}, link = {textContent:'Preferencias de cookies'};
  let timeout;
  vm.runInNewContext(source, {
    document: { addEventListener() {}, querySelector: s => s === '[data-cmp-status]' ? status : link },
    location: {search:'?preferencias=1'}, URLSearchParams, window: {__tcfapi:api},
    setTimeout(fn) { timeout = fn; }, clearTimeout() { timeout = null; }
  });
  return {status, link, expire: () => timeout?.()};
}

test('a missing, blocked or broken CMP offers retry without recording consent', () => {
  for (const api of [undefined, () => {}, () => { throw Error('blocked'); }, (cmd,v,cb) => cb(null,false)]) {
    const ui = settings(api);
    ui.expire();
    assert.equal(ui.status.hidden,false);
    assert.match(ui.status.textContent,/no otorga consentimiento/);
    assert.equal(ui.link.textContent,'Reintentar');
  }
});

test('a late CMP opens stored preferences once and clears the retry state', () => {
  let listener, opened = 0, removed;
  const ui = settings((cmd,version,cb,id) => {
    if (cmd === 'addEventListener') listener = cb;
    if (cmd === 'displayConsentUi') opened++;
    if (cmd === 'removeEventListener') removed = id;
  });
  ui.expire();
  const emit = eventStatus => listener({eventStatus, cmpStatus:'loaded', listenerId:8},true);
  emit('tcloaded'); emit('tcloaded'); emit('cmpuishown');
  assert.equal(opened,1);
  assert.equal(removed,8);
  assert.equal(ui.status.hidden,true);
  assert.equal(ui.link.textContent,'Preferencias de cookies');
});
