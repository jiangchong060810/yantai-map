/**
 * 本地小代理 —— 解决两个问题：
 *   1) file:// 直连 ark 被 CORS 拦 → 走本机 http 转发
 *   2) 前端不想暴露 Key → 可以把 Key 放这里
 *
 * 用法：
 *   1. 确保装了 Node（node -v 能出版本号）
 *   2. 在这个文件所在目录执行：node server.js
 *   3. 浏览器打开 http://localhost:8787/AI行程规划-demo.html
 *   4. 在 demo 里把 CONFIG.PROXY 改成 'http://localhost:8787/ai?target='
 *      （把 CONFIG.MODEL 换成你控制台里真·接入点 ID：ep-xxxxxxxx）
 *
 * 想在这里托管 Key（推荐）：启动前设置环境变量 ARK_KEY，或改下面的 ARK_KEY 常量。
 * 前端就只发 body、不带 Authorization，代理自动补上。
 */
const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = 8787;
const ROOT = __dirname;
const ARK_URL = 'https://ark.cn-beijing.volces.com/api/v3/chat/completions';
/* 在这里托管 Key（推荐）：启动前 set AI_KEY=sk-xxx / export AI_KEY=sk-xxx
   留空 = 用前端传来的 Authorization 头 */
const AI_KEY = process.env.AI_KEY || process.env.ARK_KEY || process.env.DEEPSEEK_KEY || '';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.md': 'text/plain; charset=utf-8'
};

function send(res, code, body, type) {
  res.writeHead(code, {
    'Content-Type': type || 'text/plain; charset=utf-8',
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Headers': '*',
    'Access-Control-Allow-Methods': 'GET,POST,OPTIONS'
  });
  res.end(body);
}

/** POST /ai?target=<encoded url> —— 原样转发到上游（Ark / DeepSeek 都行） */
function proxyArk(req, res) {
  const u = new URL(req.url, 'http://localhost');
  const target = u.searchParams.get('target') || ARK_URL;

  let raw = '';
  req.setEncoding('utf8');
  req.on('data', (c) => {
    raw += c;
    if (raw.length > 2e6) req.destroy(); // 简单防爆
  });
  req.on('end', async () => {
    const headers = { 'Content-Type': 'application/json' };
    const auth = AI_KEY ? 'Bearer ' + AI_KEY : req.headers['authorization'];
    if (auth) headers['Authorization'] = auth;

    try {
      const r = await fetch(target, { method: 'POST', headers, body: raw });
      const text = await r.text();
      console.log('[ai]', r.status, text.slice(0, 300).replace(/\s+/g, ' '));
      send(res, r.status, text, 'application/json; charset=utf-8');
    } catch (e) {
      console.error('[ai] 转发失败', e.message);
      send(res, 502, JSON.stringify({ error: { message: '代理转发失败：' + e.message } }),
        'application/json; charset=utf-8');
    }
  });
}

/** 静态文件 */
function serveStatic(req, res) {
  let p = decodeURIComponent(req.url.split('?')[0]);
  if (p === '/') p = '/AI行程规划-demo.html';

  const file = path.join(ROOT, path.normalize(p).replace(/^(\.\.[\/\\])+/, ''));
  if (!file.startsWith(ROOT)) return send(res, 403, 'forbidden');

  fs.readFile(file, (err, buf) => {
    if (err) return send(res, 404, 'Not found: ' + p);
    send(res, 200, buf, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream');
  });
}

http.createServer((req, res) => {
  if (req.method === 'OPTIONS') return send(res, 204, '');
  if (req.url.startsWith('/ark') || req.url.startsWith('/ai')) return proxyArk(req, res);
  if (req.method === 'GET') return serveStatic(req, res);
  send(res, 405, 'Method not allowed');
}).listen(PORT, () => {
  console.log(`\n  本地服务已启动： http://localhost:${PORT}/AI行程规划-demo.html`);
  console.log(`  代理地址（填进 demo 的 CONFIG.PROXY）： http://localhost:${PORT}/ai?target=`);
  console.log(`  Key 来源：${AI_KEY ? '服务端环境变量 AI_KEY' : '前端 Authorization 头'}\n`);
});
