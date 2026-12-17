const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '../..');
const headers = require('../../vercel.json').headers.find(rule => rule.source === '/(.*)').headers;
const types = {'.html':'text/html','.js':'text/javascript','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.woff2':'font/woff2','.wav':'audio/wav','.webmanifest':'application/manifest+json'};
function createPreview({built=false}={}) {
  const assets = built ? path.join(root, 'dist-cloudflare') : root;
  return http.createServer((req, res) => {
    const url = new URL(req.url.replace(/^\/+/, '/'), 'http://localhost');
    if (url.pathname.startsWith('/api/')) { res.setHeader('Content-Type','application/json'); res.end('{"enabled":false}'); return; }
    let pathname;
    try { pathname = decodeURIComponent(url.pathname); } catch (_) { res.writeHead(400).end(); return; }
    const name = pathname === '/' ? '/index.html' : path.extname(pathname) ? pathname : pathname + '.html';
    const file = path.resolve(assets, '.' + name);
    if (!file.startsWith(assets + path.sep) || !types[path.extname(file)]) { res.writeHead(404).end(); return; }
    try {
      const body = fs.readFileSync(file);
      for (const {key,value} of headers) res.setHeader(key,key==='Content-Security-Policy'?value.replace(/;\s*upgrade-insecure-requests/,''):value);
      res.setHeader('Content-Type',types[path.extname(file)]); res.end(body);
    } catch (_) { res.writeHead(404).end(); }
  });
}
module.exports = {createPreview};
if (require.main === module) {
  const port = Number(process.env.PORT || 8192);
  createPreview({built:process.argv.includes('--built')}).listen(port,'127.0.0.1',()=>console.log('Workspace preview: http://127.0.0.1:'+port));
}
