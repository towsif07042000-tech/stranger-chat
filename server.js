'use strict';

// Random stranger chat: server.
// Ei server ekdom shurute mesage kothao jomay na. Mesage shudhu ek jon theke arek jon-er kache
// pass kore deya hoy (memory-te), tarpor bhule jay.

const http = require('http');
const fs = require('fs');
const path = require('path');
const { WebSocketServer } = require('ws');

// ---- Settings (dorkar hole ekhane bodlaba) ----
const PORT = Number(process.env.PORT) || 3000;
const TRUST_PROXY = process.env.TRUST_PROXY === '1'; // Cloudflare/proxy-r pichone chalale 1 dao
const MAX_MSG_LEN = 500; // ek mesage-e max koto ta okkhor
const RATE_COUNT = 6; // ...
const RATE_WINDOW_MS = 5000; // ...ei somoyer moddhe max koto ta mesage
const MAX_BAD_INPUT = 8; // vul/ajaira data pathale connection kete dewa hobe
const MAX_RATE_HITS = 30; // bar bar speed limit bhangle connection kete dewa hobe
const MAX_CONN_PER_IP = Number(process.env.MAX_CONN_PER_IP) || 20; // mobile net-e onek jon ek IP share kore, tai beshi rakha
const AVOID_MS = Number(process.env.AVOID_MS) || 15000; // Next chaple ekoi manush-er sathe sathe sathe abar match hobe na
const PUBLIC_DIR = path.join(__dirname, 'public');

// ---- Static file server (public folder) ----
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy':
    "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; " +
    "connect-src 'self' ws: wss:; frame-ancestors 'none'; base-uri 'none'",
};

function reply(res, status, headers, body) {
  res.writeHead(status, { ...SECURITY_HEADERS, ...headers });
  res.end(body);
}

const server = http.createServer((req, res) => {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    return reply(res, 405, { Allow: 'GET, HEAD' }, 'Method not allowed');
  }

  let pathname;
  try {
    pathname = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  } catch (e) {
    return reply(res, 400, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Bad request');
  }
  if (pathname.includes('\0')) {
    return reply(res, 400, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Bad request');
  }

  if (pathname === '/health') {
    return reply(res, 200, { 'Content-Type': 'text/plain; charset=utf-8' }, 'ok');
  }
  if (pathname === '/') pathname = '/index.html';

  const filePath = path.join(PUBLIC_DIR, pathname);
  if (!filePath.startsWith(PUBLIC_DIR + path.sep)) {
    return reply(res, 403, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Forbidden');
  }

  fs.readFile(filePath, (err, data) => {
    if (err) {
      return reply(res, 404, { 'Content-Type': 'text/plain; charset=utf-8' }, 'Not found');
    }
    const type = MIME[path.extname(filePath).toLowerCase()] || 'application/octet-stream';
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': type,
      'Cache-Control': 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
});

// ---- Chat state (shob memory-te) ----
const wss = new WebSocketServer({ server, maxPayload: 4096 });

let nextId = 1;
const clients = new Set();
const ipCounts = new Map();
let waiting = []; // jara kauke khujchhe

function getIp(req) {
  if (TRUST_PROXY) {
    const cf = req.headers['cf-connecting-ip'];
    if (typeof cf === 'string' && cf) return cf;
    const xff = req.headers['x-forwarded-for'];
    if (typeof xff === 'string' && xff) return xff.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

function send(c, obj) {
  if (c.ws.readyState === 1) c.ws.send(JSON.stringify(obj));
}

// Online count: ekshathe onek jon ashle bar bar na pathiye 1 second-e ekbar pathai.
let onlineTimer = null;
function scheduleOnlineBroadcast() {
  if (onlineTimer) return;
  onlineTimer = setTimeout(() => {
    onlineTimer = null;
    const count = clients.size;
    for (const c of clients) send(c, { type: 'online', count });
  }, 1000);
}

function canMatch(a, b, now) {
  if (a.avoidId === b.id && now < a.avoidUntil) return false;
  if (b.avoidId === a.id && now < b.avoidUntil) return false;
  return true;
}

function pair(a, b) {
  a.partner = b;
  b.partner = a;
  a.lastTypingAt = 0;
  b.lastTypingAt = 0;
  send(a, { type: 'matched' });
  send(b, { type: 'matched' });
}

// Opekkha korte thaka manush der moddhe je duijon match kora jay, tader match kore dei.
function tryMatchWaiting() {
  const now = Date.now();
  for (let i = 0; i < waiting.length; i++) {
    for (let j = i + 1; j < waiting.length; j++) {
      const a = waiting[i];
      const b = waiting[j];
      if (canMatch(a, b, now)) {
        waiting.splice(j, 1);
        waiting.splice(i, 1);
        a.waiting = false;
        b.waiting = false;
        pair(a, b);
        i--;
        break;
      }
    }
  }
}

function enqueue(c) {
  if (c.partner || c.waiting) return;
  c.waiting = true;
  waiting.push(c);
  send(c, { type: 'waiting' });
  tryMatchWaiting();
}

function leave(c) {
  if (c.waiting) {
    c.waiting = false;
    waiting = waiting.filter((x) => x !== c);
  }
  const p = c.partner;
  if (p) {
    c.partner = null;
    p.partner = null;
    const until = Date.now() + AVOID_MS;
    c.avoidId = p.id;
    c.avoidUntil = until;
    p.avoidId = c.id;
    p.avoidUntil = until;
    send(p, { type: 'partner_left' });
  }
}

// Mesage porishkar kora: control character, bidi trick character shoriye dei.
function clean(text) {
  return text
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .replace(/[\u202A-\u202E\u2066-\u2069\uFEFF]/g, '')
    .trim();
}

function allowMessage(c) {
  const now = Date.now();
  c.msgTimes = c.msgTimes.filter((t) => now - t < RATE_WINDOW_MS);
  if (c.msgTimes.length >= RATE_COUNT) {
    c.rateHits++;
    if (c.rateHits >= MAX_RATE_HITS) c.ws.close(1008, 'Too fast');
    return false;
  }
  c.msgTimes.push(now);
  return true;
}

function badInput(c) {
  c.badCount++;
  if (c.badCount >= MAX_BAD_INPUT) c.ws.close(1008, 'Bad input');
}

function handle(c, raw) {
  let msg;
  try {
    msg = JSON.parse(raw);
  } catch (e) {
    return badInput(c);
  }
  if (!msg || typeof msg !== 'object' || typeof msg.type !== 'string') return badInput(c);

  switch (msg.type) {
    case 'find':
      enqueue(c);
      break;

    case 'next':
      leave(c);
      enqueue(c);
      break;

    case 'end':
      leave(c);
      break;

    case 'msg': {
      if (!c.partner) {
        send(c, { type: 'error', code: 'no_partner' });
        return;
      }
      if (typeof msg.text !== 'string') return badInput(c);
      const text = clean(msg.text);
      if (!text) return;
      if (text.length > MAX_MSG_LEN) {
        send(c, { type: 'error', code: 'too_long' });
        return;
      }
      if (!allowMessage(c)) {
        send(c, { type: 'error', code: 'rate_limit' });
        return;
      }
      send(c.partner, { type: 'msg', text });
      break;
    }

    case 'typing': {
      if (typeof msg.on !== 'boolean') return badInput(c);
      if (!c.partner) return;
      const now = Date.now();
      if (msg.on) {
        if (now - c.lastTypingAt < 700) return;
        c.lastTypingAt = now;
      }
      send(c.partner, { type: 'typing', on: msg.on });
      break;
    }

    default:
      badInput(c);
  }
}

wss.on('connection', (ws, req) => {
  const ip = getIp(req);
  const count = (ipCounts.get(ip) || 0) + 1;
  if (count > MAX_CONN_PER_IP) {
    ws.close(1013, 'Too many connections');
    return;
  }
  ipCounts.set(ip, count);

  const c = {
    id: nextId++,
    ws,
    ip,
    partner: null,
    waiting: false,
    msgTimes: [],
    rateHits: 0,
    badCount: 0,
    lastTypingAt: 0,
    avoidId: 0,
    avoidUntil: 0,
    isAlive: true,
  };
  clients.add(c);
  send(c, { type: 'online', count: clients.size });
  scheduleOnlineBroadcast();

  ws.on('pong', () => {
    c.isAlive = true;
  });

  ws.on('message', (data, isBinary) => {
    if (isBinary) return badInput(c);
    handle(c, data.toString());
  });

  ws.on('close', () => {
    leave(c);
    clients.delete(c);
    const left = (ipCounts.get(ip) || 1) - 1;
    if (left <= 0) ipCounts.delete(ip);
    else ipCounts.set(ip, left);
    scheduleOnlineBroadcast();
  });

  ws.on('error', () => {});
});

// Opekkha kora manush der prati second-e ekbar match kore dekhi (Next-er por avoid somoy sheshe).
setInterval(tryMatchWaiting, 1000);

// Mora connection khuje bar kora (30 second-e ekbar ping).
setInterval(() => {
  for (const c of clients) {
    if (!c.isAlive) {
      c.ws.terminate();
      continue;
    }
    c.isAlive = false;
    c.ws.ping();
  }
}, 30000);

server.listen(PORT, () => {
  console.log(`Server is running: http://localhost:${PORT}  (bondho korte Ctrl+C chapo)`);
});

function shutdown() {
  console.log('Bondho hocche...');
  for (const c of clients) c.ws.close(1001, 'Server restarting');
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
