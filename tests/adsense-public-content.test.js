const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
test('project information is public, factual and independent of account/tool scripts',()=>{
  const html=read('about.html');
  assert.match(html,/mailto:estudiemosapp@gmail\.com/);assert.match(html,/sin afiliación oficial/);
  assert.doesNotMatch(html,/scripts\/global-search\.js|data\/data\.js|Precios de demostración|Cuando se usa el asistente/);
  assert.match(html,/no es una conexión continua con Google Calendar/i);
  assert.match(read('index.html'),/data-home-space="assistant" data-release-unavailable/);
});
test('retired guides are excluded from publication, not deleted from source or replaced with ad pages',()=>{
  assert.ok(fs.existsSync(path.join(__dirname,'../guias/preparar-un-parcial.html')));
  const directories=read('scripts/build-cloudflare.cjs').split('const directories = new Set(')[1].split(');')[0];
  assert.doesNotMatch(directories,/'guias'/);
  assert.doesNotMatch(read('recurso-retirado.html'),/adsbygoogle|adsense-account|<script/);
  assert.match(read('recurso-retirado.html'),/href="\/planificador"/);
});
test('static planner content presents a real result with honest export and storage limits',()=>{
  const html=read('planificador.html');
  assert.match(html,/data-planner-hours>11 h/);assert.match(html,/data-planner-analysis/);
  assert.match(html,/data-planner-from/);assert.match(html,/data-planner-until/);
  assert.match(html,/No es una sincronización continua/);assert.match(html,/zona horaria/);
  assert.doesNotMatch(html,/adsbygoogle|pagead2\.googlesyndication/);
});

test('public study views opt into document transitions before linked styles and fonts load',()=>{
  for(const file of ['planificador.html','semana.html','progreso.html']){
    const html=read(file),rule='<style>@view-transition{navigation:auto;}</style>';
    assert.ok(html.includes(rule),file);
    assert.ok(html.indexOf(rule)<html.indexOf('rel="stylesheet"'),file);
  }
  assert.match(read('styles/study-views.css'),/prefers-reduced-motion: reduce/);
});
