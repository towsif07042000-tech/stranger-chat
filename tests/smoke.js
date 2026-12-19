'use strict';

// Duijon user simulate kore server test kore. Chalate: npm test

const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const WebSocket = require('ws');

const PORT = 3917;
let server;
let failures = 0;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function check(name, ok) {
  if (ok) console.log('  OK    ' + name);
  else {
    failures++;
    console.log('  FAIL  ' + name);
  }
}

function startServer() {
  return new Promise((resolve, reject) => {
    server = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], {
      env: { ...process.env, PORT: String(PORT), AVOID_MS: '1500' },
    });
    let out = '';
    server.stdout.on('data', (d) => {
      out += d;
      if (out.includes('http://localhost:')) resolve();
    });
    server.stderr.on('data', (d) => process.stderr.write(d));
    server.on('exit', (code) => reject(new Error('server exited early: ' + code)));
  });
}

function get(p) {
  return new Promise((resolve, reject) => {
    http
      .get({ host: 'localhost', port: PORT, path: p }, (res) => {
        let body = '';
        res.on('data', (d) => (body += d));
        res.on('end', () => resolve({ status: res.statusCode, body, headers: res.headers }));
      })
      .on('error', reject);
  });
}

function makeClient() {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket('ws://localhost:' + PORT);
    const c = { ws, inbox: [], waiters: [] };
    ws.on('message', (d) => {
      const m = JSON.parse(d.toString());
      const i = c.waiters.findIndex((w) => w.type === m.type);
      if (i >= 0) {
        const [w] = c.waiters.splice(i, 1);
        clearTimeout(w.timer);
        w.resolve(m);
      } else c.inbox.push(m);
    });
    c.send = (o) => ws.send(typeof o === 'string' ? o : JSON.stringify(o));
    c.wait = (type, ms = 3000) =>
      new Promise((res, rej) => {
        const i = c.inbox.findIndex((m) => m.type === type);
        if (i >= 0) return res(c.inbox.splice(i, 1)[0]);
        const w = { type, resolve: res };
        w.timer = setTimeout(() => {
          c.waiters.splice(c.waiters.indexOf(w), 1);
          rej(new Error('timeout waiting for "' + type + '"'));
        }, ms);
        c.waiters.push(w);
      });
    c.none = async (type, ms = 500) => {
      await sleep(ms);
      return !c.inbox.some((m) => m.type === type);
    };
    ws.on('open', () => resolve(c));
    ws.on('error', reject);
  });
}

async function step(name, fn) {
  try {
    await fn();
  } catch (e) {
    failures++;
    console.log('  FAIL  ' + name + ' (' + e.message + ')');
  }
}

async function main() {
  await startServer();
  console.log('Static files');
  let r = await get('/');
  check('home page loads', r.status === 200 && r.body.includes('<title>'));
  check('security header set', r.headers['x-content-type-options'] === 'nosniff');
  r = await get('/app.js');
  check('app.js loads', r.status === 200);
  r = await get('/health');
  check('health check', r.status === 200);
  r = await get('/..%2fserver.js');
  check('encoded path traversal blocked', r.status !== 200 && !r.body.includes('WebSocketServer'));
  r = await get('/../server.js');
  check('plain path traversal blocked', r.status !== 200 && !r.body.includes('WebSocketServer'));
  r = await get('/nope.txt');
  check('missing file is 404', r.status === 404);

  console.log('Matching and chat');
  const A = await makeClient();
  const B = await makeClient();
  await step('online count on connect', async () => {
    const o = await A.wait('online');
    check('online count sent', typeof o.count === 'number');
  });

  await step('matching', async () => {
    A.send({ type: 'find' });
    await A.wait('waiting');
    check('first user waits alone', await A.none('matched', 300));
    B.send({ type: 'find' });
    await Promise.all([A.wait('matched'), B.wait('matched')]);
    check('two users get matched', true);
  });

  await step('message forwarded', async () => {
    A.send({ type: 'msg', text: 'hello <b>x</b>' });
    const m = await B.wait('msg');
    check('B receives A message unchanged', m.text === 'hello <b>x</b>');
  });

  await step('typing forwarded', async () => {
    B.send({ type: 'typing', on: true });
    const ty = await A.wait('typing');
    check('typing indicator forwarded', ty.on === true);
  });

  await step('too long message', async () => {
    A.send({ type: 'msg', text: 'x'.repeat(501) });
    const er = await A.wait('error');
    check('too long message rejected', er.code === 'too_long');
    check('B did not get the long message', await B.none('msg', 300));
  });

  await step('rate limit', async () => {
    for (let i = 0; i < 12; i++) A.send({ type: 'msg', text: 'spam ' + i });
    await sleep(600);
    const got = B.inbox.filter((m) => m.type === 'msg').length;
    const errs = A.inbox.filter((m) => m.type === 'error' && m.code === 'rate_limit').length;
    check('fast messages are limited (got ' + got + ' of 12)', got < 12 && errs > 0);
  });

  await step('bad input', async () => {
    A.send('this is not json{');
    A.send(JSON.stringify({ type: 'unknown_thing' }));
    await sleep(200);
    const r2 = await get('/health');
    check('server survives bad input', r2.status === 200);
  });

  await step('next / avoid same person', async () => {
    A.send({ type: 'next' });
    await B.wait('partner_left');
    await A.wait('waiting');
    check('other side is told partner left', true);
    B.send({ type: 'find' });
    await B.wait('waiting');
    check('not re-matched with same person at once', await A.none('matched', 700));
    await Promise.all([A.wait('matched', 4000), B.wait('matched', 4000)]);
    check('matched again after avoid time', true);
  });

  await step('end chat', async () => {
    A.send({ type: 'end' });
    await B.wait('partner_left');
    check('end tells the other person', true);
  });

  await step('disconnect', async () => {
    const C = await makeClient();
    A.send({ type: 'find' });
    await A.wait('waiting');
    C.send({ type: 'find' });
    await Promise.all([A.wait('matched'), C.wait('matched')]);
    C.ws.close();
    await A.wait('partner_left');
    check('disconnect tells the other person', true);
  });

  A.ws.close();
  B.ws.close();
}

main()
  .catch((e) => {
    failures++;
    console.log('  FAIL  ' + e.message);
  })
  .finally(() => {
    if (server) {
      server.removeAllListeners('exit');
      server.kill();
    }
    console.log(failures === 0 ? '\nSob test pass.' : '\n' + failures + ' ta test fail.');
    process.exit(failures === 0 ? 0 : 1);
  });
