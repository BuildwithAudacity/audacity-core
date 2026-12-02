// Local-only path router. Mirrors the proposed receivables.audacitydao.com layout:
//   /investor   -> investor dev server (3013)
//   /admin      -> admin dev server (3011)
//   /originator -> originator dev server (3012)
//   /public     -> public dev server (3021)
//   /api        -> API (3101), prefix stripped
//   everything else -> homepage (3020)
// No production routing is changed by this file.

import http from 'node:http';
import net from 'node:net';

const PORT = Number(process.env.PORT ?? 3000);
const HOME = Number(process.env.HOME_PORT ?? 3020);

const routes = [
  { prefix: '/investor', port: 3013 },
  { prefix: '/admin', port: 3011 },
  { prefix: '/originator', port: 3012 },
  { prefix: '/public', port: 3021 },
  { prefix: '/api', port: 3101, strip: true },
];

function match(pathname) {
  return routes.find((r) => pathname === r.prefix || pathname.startsWith(`${r.prefix}/`));
}

function forward(req, res) {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = match(url.pathname);
  const port = route?.port ?? HOME;
  const path = route?.strip ? (req.url.slice(route.prefix.length) || '/') : req.url;
  const upstream = http.request({
    hostname: '127.0.0.1',
    port,
    path,
    method: req.method,
    headers: { ...req.headers, host: `localhost:${port}` },
  }, (response) => {
    res.writeHead(response.statusCode ?? 502, response.headers);
    response.pipe(res);
  });
  upstream.on('error', (error) => {
    if (!res.headersSent) res.writeHead(502, { 'content-type': 'text/plain' });
    res.end(`local-router: ${error.message}`);
  });
  res.on('error', () => upstream.destroy());
  req.on('error', () => upstream.destroy());
  req.pipe(upstream);
}

const server = http.createServer(forward);
server.on('upgrade', (req, socket, head) => {
  const url = new URL(req.url ?? '/', 'http://localhost');
  const route = match(url.pathname);
  const port = route?.port ?? HOME;
  const upstream = net.connect(port, '127.0.0.1', () => {
    let raw = `${req.method} ${req.url} HTTP/${req.httpVersion}\r\n`;
    for (let i = 0; i < req.rawHeaders.length; i += 2) {
      raw += `${req.rawHeaders[i]}: ${req.rawHeaders[i + 1]}\r\n`;
    }
    upstream.write(`${raw}\r\n`);
    if (head.length) upstream.write(head);
  });
  upstream.on('data', (chunk) => socket.write(chunk));
  socket.on('data', (chunk) => upstream.write(chunk));
  upstream.on('error', () => socket.destroy());
  socket.on('error', () => upstream.destroy());
  upstream.on('close', () => socket.destroy());
  socket.on('close', () => upstream.destroy());
});

server.listen(PORT, () => {
  console.log(`local router on http://localhost:${PORT}`);
  console.log('  / -> homepage, /investor, /admin, /originator, /public, /api');
});
