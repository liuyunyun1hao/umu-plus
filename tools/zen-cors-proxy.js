#!/usr/bin/env node
/*
 * 本机 CORS 小代理：把 http://127.0.0.1:9357 转给 127.0.0.1:9355（OpenCode Go / zen），
 * 并补上浏览器需要的 CORS 头。只在 Termux 本机运行，不对局域网开放。
 *
 * 用法（Termux）：
 *   node tools/zen-cors-proxy.js            # 默认监听 127.0.0.1:9357
 *   PORT=9399 node tools/zen-cors-proxy.js  # 换端口
 * 然后在 UmU 设置 → API 里填 http://127.0.0.1:9357/zen/go
 */
const http = require('http');

const PORT = Number(process.env.PORT || 9357);
const TARGET_HOST = process.env.TARGET_HOST || '127.0.0.1';
const TARGET_PORT = Number(process.env.TARGET_PORT || 9355);

function corsHeaders(req) {
    const origin = req.headers.origin;
    return {
        'Access-Control-Allow-Origin': origin || '*',
        'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
        'Access-Control-Allow-Headers': req.headers['access-control-request-headers'] || 'Authorization,Content-Type,x-api-key',
        'Access-Control-Max-Age': '86400',
        'Vary': 'Origin'
    };
}

const server = http.createServer((req, res) => {
    const cors = corsHeaders(req);
    if (req.method === 'OPTIONS') {
        res.writeHead(204, cors);
        res.end();
        return;
    }
    const proxyReq = http.request({
        host: TARGET_HOST,
        port: TARGET_PORT,
        method: req.method,
        path: req.url,
        headers: { ...req.headers, host: TARGET_HOST + ':' + TARGET_PORT }
    }, (proxyRes) => {
        const headers = {};
        for (const [k, v] of Object.entries(proxyRes.headers)) {
            // 上游可能已经带了 * 形式的 ACAO，必须去掉，否则浏览器会因为「多个 ACAO」整条失败
            if (/^access-control-/i.test(k) || k === 'content-length' || k === 'transfer-encoding' || k === 'connection') continue;
            headers[k] = v;
        }
        Object.assign(headers, cors);
        res.writeHead(proxyRes.statusCode || 502, headers);
        proxyRes.pipe(res);
    });
    proxyReq.on('error', (err) => {
        res.writeHead(502, { ...cors, 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ error: 'proxy_failed', detail: String(err.message) }));
    });
    req.pipe(proxyReq);
});

server.listen(PORT, '127.0.0.1', () => {
    console.log(`[zen-cors-proxy] 127.0.0.1:${PORT} -> ${TARGET_HOST}:${TARGET_PORT}`);
});
