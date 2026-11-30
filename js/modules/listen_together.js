/* Upod（原「一起听」）v2：从聊天拓展里「掏出」一台 UPod，浮在聊天页上方（不全屏，聊天照常用）。
 * - UPod：点击转盘（滚动 / MENU / 上一首 / 下一首 / 播放暂停 / 中间键）；可拖动、可收起成小圆标
 * - 音源：网易云（NeteaseCloudMusicApi 风格接口，支持扫码登录）+ 本地音乐
 * - 角色：不在 UPod 里聊天，而是在聊天页的回复里用 [一起听：…] 指令操作播放器
 *         （切歌 / 点歌 / 下一首 / 收藏 / 新建歌单），指令会被截下执行并从气泡里去掉
 * - 一起听资讯：这次时长、首数、累计时长……显示在 UPod 里
 * 数据：c.listenTogether（每个角色一份：一起听记录、待播、TA 建的歌单）；db.listenTogether（全局：音乐服务地址、登录 cookie、位置、大小、我的歌单）
 */
(function () {
    'use strict';
    const NAME = 'Upod';

    // ───────────────────────── 基础工具 ─────────────────────────
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const toast = m => { try { if (typeof showToast === 'function') showToast(m); } catch (e) { } try { if (R.state === 'out') hud(m, Math.min(4200, 1800 + String(m).length * 70)); } catch (e) { } };
    // 旧版本曾把登录信息暂存在浏览器 localStorage（当时宿主没存住全局设置）。现在 db.js 的 globalSettingKeys 已包含 listenTogether，
    // 这里只做一次性迁移：把旧暂存搬回 db，搬完就删掉，之后不再使用 localStorage。
    function migrateOldBackup() {
        try {
            const raw = localStorage.getItem('upod-login-backup-v1'); if (!raw) return;
            const o = JSON.parse(raw) || {}, g = gcfg();
            ['cookie', 'uid', 'nick', 'apiBase', 'kind', 'kinds', 'cnip'].forEach(k => { if (o[k] != null && (g[k] == null || g[k] === '')) g[k] = o[k]; });
            localStorage.removeItem('upod-login-backup-v1'); persist();
        } catch (e) { }
    }
    const persist = () => { try { return Promise.resolve(typeof saveData === 'function' ? saveData() : null); } catch (e) { return Promise.resolve(); } };
    const uid = p => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const pad = n => String(n).padStart(2, '0');
    const fmt = s => { s = Math.max(0, Math.floor(s || 0)); return `${Math.floor(s / 60)}:${pad(s % 60)}`; };
    const fmtDur = s => { s = Math.floor(s || 0); return s < 3600 ? fmt(s) : `${Math.floor(s / 3600)}小时${Math.floor(s % 3600 / 60)}分`; };
    const getChat = () => (typeof currentChatId === 'undefined' || typeof currentChatType === 'undefined' || currentChatType !== 'private') ? null : (db.characters || []).find(c => c.id === currentChatId);
    const nameOf = c => c.remarkName || c.realName || 'TA';
    const myNameOf = c => c.myName || '我';
    const keyOf = s => `${s.src}:${s.id}`;
    const slim = s => ({ id: s.id, src: s.src, name: s.name, artist: s.artist, album: s.album || '', cover: s.cover || '', dur: s.dur || 0 });

    // ───────────────────────── 数据 ─────────────────────────
    function store(c) {
        if (!c.listenTogether || typeof c.listenTogether !== 'object') c.listenTogether = {};
        const s = c.listenTogether;
        s.v = 2;
        if (!s.settings || typeof s.settings !== 'object') s.settings = {};
        if (typeof s.settings.sync !== 'boolean') s.settings.sync = true;
        if (typeof s.settings.click !== 'boolean') s.settings.click = true;
        if (typeof s.settings.live !== 'boolean') s.settings.live = true;
        if (!Array.isArray(s.playlists)) s.playlists = [];
        migrateMyPlaylists(s);
        if (!Array.isArray(s.history)) s.history = [];
        if (!Array.isArray(s.queue)) s.queue = [];
        ['totalSec', 'totalSongs', 'charPicks'].forEach(k => { if (typeof s[k] !== 'number') s[k] = 0; });
        if (!s.firstAt) s.firstAt = Date.now();
        return s;
    }
    function gcfg() { if (!db.listenTogether || typeof db.listenTogether !== 'object') db.listenTogether = {}; return db.listenTogether; }
    // 歌单分两种：我自己的歌单是「全局」的（所有角色共用，存在 db.listenTogether.playlists）；
    // 角色建的歌单（by:'char'）仍然跟着各自的角色。一起听记录 / 待播 / 累计时长等也仍然按角色分开。
    function gpls() { const g = gcfg(); if (!Array.isArray(g.playlists)) g.playlists = []; return g.playlists; }
    const allPls = c => [...gpls(), ...store(c).playlists.filter(p => p.by === 'char')];
    // 旧版本我的歌单存在每个角色身上：第一次读到时并进全局（同名的合并，歌曲去重），角色身上只留 TA 自己建的
    function migrateMyPlaylists(s) {
        const mine = s.playlists.filter(p => p.by !== 'char');
        if (!mine.length) return;
        const g = gpls();
        mine.forEach(p => {
            let t = g.find(x => x.name === p.name);
            if (!t) { t = { id: p.id || uid('pl'), name: p.name, by: 'me', songs: [], at: p.at || Date.now() }; g.push(t); }
            (p.songs || []).forEach(sg => { if (!t.songs.some(x => keyOf(x) === keyOf(sg))) t.songs.push(sg); });
        });
        s.playlists = s.playlists.filter(p => p.by === 'char');
        setTimeout(() => { persist(); }, 0);
    }
    // 收起小窗里的头像：按顺序找这些字段（角色对象 / 全局 db），都没有就显示名字首字
    const AVATAR_KEYS = {
        ta: ['avatar', 'avatarUrl', 'avatarSrc', 'avatarImage', 'image', 'img', 'icon', 'headImg', 'portrait'],
        me: ['myAvatar', 'myAvatarUrl', 'myAvatarSrc', 'myImage', 'userAvatar'],
        dbMe: ['myAvatar', 'userAvatar', 'myAvatarUrl', 'avatar']
    };
    const SIZES = { s: { label: '小', w: '58vw' }, m: { label: '中', w: '72vw' }, l: { label: '大', w: '88vw' } };

    // ───────────────────────── 运行时状态（不持久化） ─────────────────────────
    const R = {
        c: null, state: 'closed', queue: [], idx: -1, local: [], shuffle: false, repeat: 0,
        stack: [], audio: null, token: 0, lyrics: [], lyricIdx: -1, skipRun: 0, muteHud: 0,
        session: [], says: [], sessionSec: 0, lastTick: 0, lastFlush: 0, lastLive: 0, clockMin: -1,
        qr: null, mine: null, battery: null, trying: 0, hud: null, byChar: false, liveMsg: null
    };
    const active = () => R.state !== 'closed';

    // ───────────────────────── 音源层（Meting API + 网易云 API，多节点自动切换） ─────────────────────────
    // 「音乐服务地址」可以填一个或多个（逗号 / 空格 / 换行分隔）。每个地址可以是 Meting API，也可以是网易云 API（NeteaseCloudMusicApi 系），
    // 会自动识别类型（也可在设置里固定）。请求时按顺序轮询：超时 / 报错 / 非 200 / 空数据 → 自动换下一个节点，全部失败才提示。
    const DEFAULT_NODES = ['https://api.qijieya.cn/meting/', 'https://api.i-meto.com/meting/api'];   // 内置公共 Meting 节点：没填自己的地址时用这两个；在设置里填了自己的地址，就只用自己填的
    const FETCH_MS = 6000;
    const parseNodes = () => {
        const seen = new Set(), out = [];
        String(gcfg().apiBase || '').split(/[\s,，;；]+/).forEach(x => { x = x.trim(); if (/^https?:\/\//i.test(x) && !seen.has(x)) { seen.add(x); out.push(x); } });
        return out.length ? out : DEFAULT_NODES.slice();
    };
    const hasNodes = () => parseNodes().length > 0;
    const hasCustom = () => parseNodes().some(b => !DEFAULT_NODES.includes(b));   // 用户自己填了地址（登录 / cookie 只会发给这类地址，不会发给内置公共节点）
    async function timed(url, ms, read) {
        const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms || FETCH_MS);
        try {
            const r = await fetch(url, { signal: ac.signal, credentials: 'omit', referrerPolicy: 'no-referrer' });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return read ? await read(r) : r;
        } catch (e) { throw (e && (/^HTTP/.test(e.message) || e.message === 'empty' || e.message === 'bad-json')) ? e : new Error('network'); }
        finally { clearTimeout(tm); }
    }
    // 节点排序：上次成功的优先；刚失败的节点冷却 45 秒（全冷却时仍会按顺序试）
    const badUntil = {}; let lastGood = '';
    function orderedNodes() {
        const now = Date.now(), all = parseNodes();
        const ok = all.filter(b => !(badUntil[b] > now)), cold = all.filter(b => badUntil[b] > now);
        ok.sort((a, b) => (b === lastGood) - (a === lastGood)); return [...ok, ...cold];
    }
    const markGood = b => { lastGood = b; delete badUntil[b]; };
    const markBad = b => { badUntil[b] = Date.now() + 45000; };
    async function viaNodes(fn) {
        const list = orderedNodes(); if (!list.length) throw new Error('no-base');
        let last = null, onlyEmpty = true;
        for (const b of list) {
            try { const k = await ensureKind(b); const r = await fn(b, k); markGood(b); return r; }
            catch (e) { last = e; const m = e && e.message; if (m !== 'empty') onlyEmpty = false; if (m !== 'empty' && m !== 'unavailable') markBad(b); }
        }
        throw last || new Error('network');
    }
    // 节点类型：meting / ncm（auto 时探测一次并记住）
    const kindMode = () => gcfg().kind || 'auto';
    function cacheKind(b, k) { const g = gcfg(); if (!g.kinds) g.kinds = {}; if (g.kinds[b] !== k) { g.kinds[b] = k; persist(); } }
    const nodeKind = b => { const m = kindMode(); return m !== 'auto' ? m : ((gcfg().kinds || {})[b] || null); };
    async function ensureKind(b) {
        const k = nodeKind(b); if (k) return k;
        try { await mSearch(b, 'a', 1); cacheKind(b, 'meting'); return 'meting'; }
        catch (e) { const m = e && e.message; if (m === 'empty') { cacheKind(b, 'meting'); return 'meting'; } if (m === 'bad-json') cacheKind(b, 'ncm'); return 'ncm'; }
    }
    async function findNcm() { for (const b of orderedNodes().filter(x => !DEFAULT_NODES.includes(x))) { if (await ensureKind(b) === 'ncm') return b; } return null; }

    // —— Meting ——
    function metingUrl(base, params) { const q = new URLSearchParams(Object.assign({ server: 'netease' }, params)); return `${base}${base.includes('?') ? '&' : '?'}${q}`; }
    const idOf = s => { const m = String(s || '').match(/[?&]id=([^&#]+)/); return m ? decodeURIComponent(m[1]) : ''; };
    // 兼容两种常见回传：{title, author, url, pic, lrc}（url/pic/lrc 是 API 链接）和 {name, artist[], id, url_id, pic_id, lyric_id}
    function mSong(it) {
        if (!it || typeof it !== 'object') return null;
        let ar = it.artist != null ? it.artist : (it.author != null ? it.author : it.singer);
        if (Array.isArray(ar)) ar = ar.map(a => (a && a.name) || a).join(' / ');
        const id = String(it.id || it.songid || it.url_id || idOf(it.url) || idOf(it.lrc) || idOf(it.pic) || '').trim();
        if (!id) return null;
        const pic = typeof it.pic === 'string' && /^https?:/i.test(it.pic) ? it.pic : '';
        const direct = typeof it.url === 'string' && /^https?:/i.test(it.url) && !/[?&]type=url\b/.test(it.url) ? it.url : '';
        const s = { id, src: 'ne', name: String(it.name || it.title || '未知'), artist: String(ar || '未知歌手'), album: String(it.album || (it.al && it.al.name) || ''), cover: pic && !/[?&]type=pic\b/.test(pic) ? pic : '', dur: +it.dt || +it.duration || 0 };
        if (direct) s._hint = direct.replace(/^http:\/\//i, 'https://');   // 直链只当「优先尝试」的提示，不持久化
        if (pic && !s.cover) s._cov = pic;                                  // 封面是 API 链接（会重定向到图片）：直接给 <img> 用
        return s;
    }
    async function mList(base, params, limit) {
        const t = await timed(metingUrl(base, params), FETCH_MS, r => r.text());
        if (!t.trim()) throw new Error('empty');
        let j; try { j = JSON.parse(t); } catch (e) { throw new Error('bad-json'); }
        const arr = Array.isArray(j) ? j : (j && (Array.isArray(j.data) ? j.data : (Array.isArray(j.songs) ? j.songs : null)));
        if (!arr) throw new Error('bad-json');
        const seen = new Set(), out = [];
        for (const it of arr) { const s = mSong(it); if (s && !seen.has(s.id)) { seen.add(s.id); out.push(s); if (limit && out.length >= limit) break; } }
        if (!out.length) throw new Error('empty');
        return out;
    }
    const mSearch = (base, kw, limit) => mList(base, { type: 'search', id: kw }, limit || 20);
    // type=url 通常会 302 到真实音频：能拿到最终地址就用（顺便转 https），拿不到就直接把 API 链接交给 <audio>
    async function metingPlayUrl(base, id) {
        const link = metingUrl(base, { type: 'url', id });
        try {
            const r = await timed(link, 4500);
            if (r.redirected && r.url) { try { r.body && r.body.cancel(); } catch (e) { } return r.url.replace(/^http:\/\//i, 'https://'); }
            const ct = r.headers.get('content-type') || '';
            if (/json|text/i.test(ct)) {
                const t = (await r.text()).trim(); let u = t;
                try { const j = JSON.parse(t); u = (Array.isArray(j) ? j[0] && j[0].url : j && j.url) || ''; } catch (e) { }
                if (/^https?:\/\//i.test(u)) return u.replace(/^http:\/\//i, 'https://');
            } else { try { r.body && r.body.cancel(); } catch (e) { } }
        } catch (e) { }
        return link;
    }

    // —— 网易云 API ——
    async function api(path, params, base) {
        if (!base) { if (!hasNodes()) throw new Error('no-base'); base = await findNcm(); if (!base) throw new Error('need-ncm'); }
        const g = gcfg(), q = new URLSearchParams(params || {}); q.set('timestamp', Date.now());
        if (g.cookie && !DEFAULT_NODES.includes(base) && !(params && 'cookie' in params)) q.set('cookie', g.cookie);
        if (cnipOn(base) && !q.has('realIP') && !q.has('randomCNIP')) q.set('randomCNIP', 'true');
        const t = await timed(`${base.replace(/\/+$/, '')}${path}?${q}`, FETCH_MS, r => r.text());
        try { return JSON.parse(t); } catch (e) { throw new Error('bad-json'); }
    }
    // 部署在 Vercel 上的网易云 API 需要带「国内 IP」参数才可用（该项目文档的说明）：自动 = 地址是 *.vercel.app 时才带
    function cnipOn(base) {
        const m = gcfg().cnip || 'auto';
        if (m === 'on') return true; if (m === 'off') return false;
        try { return new URL(base).hostname.endsWith('.vercel.app'); } catch (e) { return false; }
    }
    function neSong(s) {
        const ar = s.ar || s.artists || [], al = s.al || s.album || {};
        return { id: String(s.id), src: 'ne', name: s.name || '未知', artist: ar.map(a => a.name).join(' / ') || '未知歌手', album: al.name || '', cover: al.picUrl || '', dur: s.dt || s.duration || 0 };
    }
    async function ncmSearch(base, kw, limit) {
        let j; try { j = await api('/cloudsearch', { keywords: kw, limit: limit || 20 }, base); } catch (e) { j = await api('/search', { keywords: kw, limit: limit || 20 }, base); }
        const r = ((j.result && j.result.songs) || []).map(neSong); if (!r.length) throw new Error('empty'); return r;
    }
    async function ncmUrl(base, id) {
        let j; try { j = await api('/song/url/v1', { id, level: 'standard' }, base); } catch (e) { j = await api('/song/url', { id }, base); }
        const u = j && j.data && j.data[0] && j.data[0].url;
        if (!u) throw new Error('unavailable');
        return u.replace(/^http:\/\//, 'https://');
    }
    async function neTracks(id) { const t = await api('/playlist/track/all', { id, limit: 300 }); return (t.songs || []).map(neSong); }

    // —— 统一入口：搜歌 / 播放链接 / 歌词 / 封面 / 导入歌单 ——
    const srcSearch = (kw, limit) => viaNodes((b, k) => k === 'meting' ? mSearch(b, kw, limit) : ncmSearch(b, kw, limit));
    // 播放链接：返回「按顺序尝试」的一串取链接函数（缓存 → 直链提示 → 各节点），播不出来就试下一个
    function urlThunks(song) {
        const out = [];
        if (song._url && Date.now() - (song._urlAt || 0) < 15 * 60 * 1000) out.push(async () => song._url);
        if (song._hint) out.push(async () => song._hint);
        const list = orderedNodes(); if (!list.length && !out.length) throw new Error('no-base');
        list.forEach(b => out.push(async () => (await ensureKind(b)) === 'meting' ? metingPlayUrl(b, song.id) : ncmUrl(b, song.id)));
        return out;
    }
    async function srcLyric(song) {
        try {
            return await viaNodes(async (b, k) => {
                if (k === 'meting') {
                    const s = (await timed(metingUrl(b, { type: 'lrc', id: song.id }), FETCH_MS, r => r.text())).trim();
                    if (!s) throw new Error('empty');
                    if (s[0] === '{') { try { const j = JSON.parse(s), l = j.lyric || j.lrc || ''; if (!l) throw new Error('empty'); return { lrc: String(l), tr: String(j.tlyric || '') }; } catch (e) { if (e.message === 'empty') throw e; } }
                    if (!/\[\d+:\d+/.test(s)) throw new Error('empty');
                    return { lrc: s, tr: '' };      // Meting 的 lrc 直接是纯文本 LRC（翻译已合并在里面）
                }
                const j = await api('/lyric', { id: song.id }, b), lrc = (j.lrc && j.lrc.lyric) || '';
                if (!lrc) throw new Error('empty');
                return { lrc, tr: (j.tlyric && j.tlyric.lyric) || '' };
            });
        } catch (e) { return { lrc: '', tr: '' }; }
    }
    async function fillCover(song) {
        try {
            await viaNodes(async (b, k) => {
                if (k === 'meting') { song._cov = metingUrl(b, { type: 'pic', id: song.id }); return; }
                const j = await api('/song/detail', { ids: song.id }, b), al = j.songs && j.songs[0] && j.songs[0].al;
                if (!al || !al.picUrl) throw new Error('empty'); song.cover = al.picUrl;
            });
        } catch (e) { }
    }
    async function srcImport(raw) {
        const m = String(raw || '').match(/id=(\d+)/) || String(raw || '').match(/(\d{5,})/);
        if (!m) throw new Error('bad-id');
        const id = m[1];
        return viaNodes(async (b, k) => {
            if (k === 'meting') return { name: `网易云歌单 ${id}`, songs: await mList(b, { type: 'playlist', id }, 500) };
            const d = await api('/playlist/detail', { id }, b), t = await api('/playlist/track/all', { id, limit: 300 }, b), songs = (t.songs || []).map(neSong);
            if (!songs.length) throw new Error('empty');
            return { name: (d.playlist && d.playlist.name) || `网易云歌单 ${id}`, songs };
        });
    }
    const smallCover = u => !u ? '' : (/music\.126\.net|p\d\.music/.test(u) && !/\?/.test(u) ? u.replace(/^http:/, 'https:') + '?param=420y420' : u);

    function errMsg(e) {
        const m = e && e.message || '';
        if (m === 'no-base') return '还没设置音乐服务地址';
        if (m === 'network') return '连不上服务地址（地址不对、服务没开，或节点太慢）';
        if (m === 'bad-json') return '地址返回的不是 API 数据（是不是填成网页地址了）';
        if (m === 'need-ncm') return '这个功能需要你自建的网易云 API（见 设置 → 使用教程）';
        if (m === 'empty') return '没有找到';
        if (/^HTTP/.test(m)) return `服务返回错误（${m}）`;
        return '请求失败';
    }
    async function probeNode(base) {
        const t0 = Date.now(), mode = kindMode(); let err = null;
        if (mode !== 'ncm') { try { await mSearch(base, 'a', 3); cacheKind(base, 'meting'); return { ok: true, kind: 'meting', ms: Date.now() - t0 }; } catch (e) { err = e; } }
        if (mode !== 'meting') { try { await ncmSearch(base, 'a', 1); cacheKind(base, 'ncm'); return { ok: true, kind: 'ncm', ms: Date.now() - t0 }; } catch (e) { err = e; } }
        return { ok: false, err };
    }
    async function testApi() {
        const nodes = parseNodes(); if (!nodes.length) { toast('还没设置音乐服务地址'); return; }
        Object.keys(badUntil).forEach(k => delete badUntil[k]);
        toast(`测试 ${nodes.length} 个节点…`);
        const rs = await Promise.all(nodes.map(probeNode)), ok = rs.filter(r => r.ok);
        if (!ok.length) { toast(`${nodes.length} 个节点都不通：${errMsg((rs[0] || {}).err)}`); return; }
        const mt = ok.filter(r => r.kind === 'meting').length, nc = ok.length - mt, avg = Math.round(ok.reduce((a, r) => a + r.ms, 0) / ok.length);
        toast(`${ok.length}/${nodes.length} 个节点可用${mt ? ` · Meting ${mt}` : ''}${nc ? ` · API ${nc}` : ''} · ${avg}ms`);
    }
    function dropLogin(msg) { const g = gcfg(); g.cookie = ''; g.uid = ''; g.nick = ''; R.mine = null; persist(); render(); if (msg) toast(msg); }
    async function checkLogin() { try { await neProfile(); } catch (e) { if (e && e.message === 'not-login') dropLogin('网易云登录已失效，请重新扫码'); } }

    // 扫码登录
    async function neProfile() {
        const g = gcfg(), j = await api('/login/status');
        const pr = (j.data && j.data.profile) || j.profile;
        if (!pr) throw new Error('not-login');
        g.uid = pr.userId; g.nick = pr.nickname || ''; persist();
    }
    function stopQr() { if (R.qr && R.qr.timer) clearInterval(R.qr.timer); if (R.qr) R.qr.timer = null; }
    async function qrStart() {
        stopQr();
        const q = R.qr = { img: '', msg: '正在生成二维码…', key: '', timer: null };
        render();
        try {
            const k = await api('/login/qr/key', { cookie: '' });
            q.key = k.data.unikey;
            const c = await api('/login/qr/create', { key: q.key, qrimg: 'true', cookie: '' });
            q.img = c.data.qrimg; q.msg = '等待扫码';
        } catch (e) { q.msg = errMsg(e); render(); return; }
        render();
        q.timer = setInterval(async () => {
            if (R.qr !== q) return;
            try {
                const r = await api('/login/qr/check', { key: q.key, cookie: '' });
                if (r.code === 801) q.msg = '等待扫码';
                else if (r.code === 802) q.msg = '已扫码，请在手机上确认';
                else if (r.code === 800) { q.msg = '二维码过期，按中间键刷新'; stopQr(); }
                else if (r.code === 803) {
                    stopQr(); gcfg().cookie = r.cookie || ''; persist();
                    try { await neProfile(); } catch (e) { }
                    toast(`网易云已登录${gcfg().nick ? '：' + gcfg().nick : ''}`); R.mine = null;
                    if (curDesc().type === 'qr') { R.stack.pop(); } render(); return;
                }
                if (curDesc().type === 'qr') render();
            } catch (e) { }
        }, 2500);
    }

    function parseLrc(txt) {
        const out = [];
        String(txt || '').split(/\r?\n/).forEach(line => {
            const ms = [...line.matchAll(/\[(\d+):(\d+(?:\.\d+)?)\]/g)]; if (!ms.length) return;
            const text = line.replace(/\[[^\]]*\]/g, '').trim();
            if (!text || /^(作词|作曲|编曲|制作人|混音|录音|母带|吉他|贝斯|鼓|和声|监制|OP|SP|词|曲)\s*[:：]/i.test(text)) return;
            ms.forEach(x => out.push({ t: +x[1] * 60 + +x[2], text }));
        });
        return out.sort((a, b) => a.t - b.t);
    }
    function mergeLyric(lrc, tr) {
        const a = parseLrc(lrc), b = parseLrc(tr);
        if (b.length) a.forEach(l => { const m = b.find(x => Math.abs(x.t - l.t) < 0.6); if (m) l.tr = m.text; });
        return a;
    }

    // ───────────────────────── 播放引擎 ─────────────────────────
    function audio() {
        if (R.audio) return R.audio;
        const a = new Audio(); a.preload = 'auto'; a.setAttribute('playsinline', '');
        a.addEventListener('timeupdate', onTime);
        a.addEventListener('ended', onEnded);
        a.addEventListener('play', () => { R.lastTick = 0; onPlayState(); });
        a.addEventListener('pause', () => { R.lastTick = 0; flush(true); onPlayState(); });
        a.addEventListener('loadedmetadata', updateProgress);
        a.addEventListener('error', () => { if (a.src && R.token && !R.trying) onFail('这首放不出来'); });
        R.audio = a; return a;
    }
    const cur = () => R.queue[R.idx] || null;

    // 设置音源并等它真的开始播放（playing）；加载失败 / 超时就抛错，让上面换下一个来源
    function tryPlay(a, u, ms) {
        return new Promise((res, rej) => {
            let done = false;
            const cleanup = () => { clearTimeout(to); a.removeEventListener('error', onErr); a.removeEventListener('playing', onOk); };
            const to = setTimeout(() => { if (!done) { done = true; cleanup(); rej(new Error('timeout')); } }, ms);
            const onErr = () => { if (!done) { done = true; cleanup(); rej(new Error('load')); } };
            const onOk = () => { if (!done) { done = true; cleanup(); res(); } };
            a.addEventListener('error', onErr); a.addEventListener('playing', onOk);
            a.src = u;
            const p = a.play();
            if (p && p.catch) p.catch(e => { if (!done && e && e.name === 'NotAllowedError') { done = true; cleanup(); rej(e); } });
        });
    }
    async function playIndex(i) {
        const song = R.queue[i]; if (!song) return false;
        const a = audio(), token = ++R.token;
        R.idx = i; R.lyrics = []; R.lyricIdx = -1;
        render();
        R.trying++;
        try {
            const thunks = song.url ? [async () => song.url] : urlThunks(song);
            let ok = false, lastErr = null;
            for (const get of thunks) {
                if (token !== R.token) return false;
                try {
                    const u = await get(); if (token !== R.token) return false;
                    await tryPlay(a, u, 9000);
                    if (!song.url) { song._url = u; song._urlAt = Date.now(); }
                    ok = true; break;
                } catch (e) { if (e && e.name === 'NotAllowedError') throw e; lastErr = e; }
            }
            if (!ok) throw new Error(lastErr && lastErr.message === 'no-base' ? 'no-base' : 'unavailable');
            R.skipRun = 0;
        } catch (e) {
            if (token !== R.token) return false;
            if (e && e.name === 'NotAllowedError') { toast('点一下 ▶ 开始播放'); return false; }
            onFail(e && e.message === 'unavailable' ? '这首放不出来（VIP / 无版权 / 节点失效）' : (e && e.message === 'no-base' ? '还没设置音乐服务地址' : '这首放不出来'));
            return false;
        } finally { R.trying--; }
        if (token !== R.token) return false;
        onSongStart(song); return true;
    }
    function liveNote(song) {
        const c = R.c; if (!c || !store(c).settings.live) return;
        const me = myNameOf(c), now = Date.now(), n = R.session.length, prev = n > 1 ? R.session[n - 2] : null;
        const t = `[system: ${me}正在和你用「${NAME}」一起听歌（像各戴一边耳机）。${n > 1 ? '刚切到' : '开始放了'}《${song.name}》— ${song.artist}${prev ? `，上一首是《${prev.name}》` : ''}。不用特意回复，聊天时自然提起就好。]`;
        let m = R.liveMsg;
        if (m && c.history[c.history.length - 1] === m) { m.content = t; m.parts = [{ type: 'text', text: t }]; m.timestamp = now; }
        else { m = { id: `msg_context_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now }; c.history.push(m); R.liveMsg = m; }
    }
    function onFail(msg) {
        const bad = cur(); toast(msg + (bad ? `：${bad.name}` : ''));
        if (++R.skipRun >= 3 || R.queue.length < 2) { R.skipRun = 0; return; }
        const j = nextIndex(1, true); if (j >= 0) playIndex(j);
    }
    function onSongStart(song) {
        const s = store(R.c), by = R.byChar; R.byChar = false;
        R.session.push(slim(song)); s.totalSongs++;
        s.history.push({ n: song.name, a: song.artist, at: Date.now() }); if (s.history.length > 60) s.history.splice(0, s.history.length - 60);
        s.queue = R.queue.filter(x => x.src === 'ne').slice(0, 60).map(slim); s.queueIdx = Math.max(0, s.queue.findIndex(x => keyOf(x) === keyOf(song)));
        if (!by) { try { liveNote(song); } catch (e) { console.warn(e); } }   // 角色自己切的歌不用记（它自己知道）
        persist(); mediaSession(song);
        if (!song.cover && !song._cov && song.src === 'ne') fillCover(song).then(() => { if (cur() === song) render(); });
        if (song.src === 'ne') srcLyric(song).then(r => { if (cur() === song) { R.lyrics = mergeLyric(r.lrc, r.tr); R.lyricIdx = -1; if (curDesc().type === 'lyrics') render(); } }).catch(() => { });
        render(); updateChip();
    }
    function nextIndex(dir, auto) {
        const n = R.queue.length; if (!n) return -1;
        if (auto && R.repeat === 2) return R.idx;
        if (R.shuffle && n > 1) { let j; do { j = Math.floor(Math.random() * n); } while (j === R.idx); return j; }
        let j = R.idx + dir;
        if (j >= n) { if (R.repeat === 1 || !auto) j = 0; else return -1; }
        if (j < 0) j = n - 1;
        return j;
    }
    function go(dir) {
        const a = audio();
        if (dir < 0 && a.currentTime > 3) { a.currentTime = 0; return; }
        const j = nextIndex(dir, false); if (j >= 0) playIndex(j);
    }
    function togglePlay() {
        const a = audio();
        if (!a.src) { if (R.idx < 0 && R.queue.length) R.idx = 0; if (R.idx >= 0) return playIndex(R.idx); toast('还没有歌，先去搜索一首吧'); return; }
        if (a.paused) a.play().catch(() => { }); else a.pause();
    }
    function onEnded() { const j = nextIndex(1, true); if (j >= 0) playIndex(j); else { onPlayState(); if (R.state === 'tucked') close(); } }
    function onPlayState() {
        const a = R.audio, p = !!(a && !a.paused);
        const ps = $('lt-ps'); if (ps) ps.classList.toggle('is-play', p);
        const pod = $('lt-pod'); if (pod) pod.classList.toggle('is-playing', p);
        const ch = $('lt-chip'); if (ch) ch.classList.toggle('is-playing', p);
    }
    function flush(force) { const now = Date.now(); if (!R.c) return; if (force || now - R.lastFlush > 30000) { R.lastFlush = now; persist(); } }
    function onTime() {
        const a = R.audio, now = performance.now();
        if (R.lastTick && !a.paused) { const dt = Math.min(2, (now - R.lastTick) / 1000); R.sessionSec += dt; if (R.c) store(R.c).totalSec += dt; }
        R.lastTick = now; flush(false);
        updateProgress();
        const t = a.currentTime;
        if (R.lyrics.length) {
            let k = -1; for (let i = 0; i < R.lyrics.length; i++) { if (R.lyrics[i].t <= t + 0.25) k = i; else break; }
            if (k !== R.lyricIdx) { R.lyricIdx = k; updateLyric(); }
        }
        const d = curDesc(); if (d.live && Date.now() - R.lastLive > 2000) { R.lastLive = Date.now(); render(); }
    }
    function mediaSession(song) {
        try {
            if (!('mediaSession' in navigator)) return;
            navigator.mediaSession.metadata = new MediaMetadata({ title: song.name, artist: song.artist, album: song.album || '', artwork: song.cover ? [{ src: smallCover(song.cover), sizes: '420x420' }] : [] });
            navigator.mediaSession.setActionHandler('play', () => audio().play());
            navigator.mediaSession.setActionHandler('pause', () => audio().pause());
            navigator.mediaSession.setActionHandler('nexttrack', () => go(1));
            navigator.mediaSession.setActionHandler('previoustrack', () => go(-1));
        } catch (e) { }
    }

    // ───────────────────────── 队列 / 歌单 ─────────────────────────
    function insertNext(song) {
        const k = keyOf(song), at = R.queue.findIndex(x => keyOf(x) === k);
        if (at >= 0 && at === R.idx) return R.idx;
        if (at >= 0) { R.queue.splice(at, 1); if (at < R.idx) R.idx--; }
        R.queue.splice(R.idx + 1, 0, song); return R.idx + 1;
    }
    function playFromList(list, i) {
        R.queue = list.map(x => Object.assign({}, x)); R.idx = -1;
        playIndex(i).then(() => { if (curDesc().type !== 'now') push({ type: 'now' }); });
    }
    function addToPlaylist(name, song, by) {
        const s = store(R.c); if (!song) return null;
        name = String(name || '').trim().slice(0, 24) || (by === 'char' ? 'TA 的歌单' : '我的歌单');
        let p = allPls(R.c).find(x => x.name === name);
        if (!p) { p = { id: uid('pl'), name, by: by || 'me', songs: [], at: Date.now() }; (p.by === 'char' ? s.playlists : gpls()).push(p); }
        if (!p.songs.some(x => keyOf(x) === keyOf(song))) p.songs.push(slim(song));
        persist(); return p;
    }

    // ───────────────────────── 角色：聊天里的指令 + 提示词 ─────────────────────────
    // 角色在聊天回复里写 [一起听：切歌] 等标签 → 这里截下来执行，并把标签从气泡文本里去掉
    const CMD_RE = /[\[【]\s*一起[听聽]\s*[：:]\s*([^\]】]+?)\s*[\]】]/g;
    function applyCommands(chat, text) {
        if (typeof text !== 'string' || !/一起[听聽]/.test(text)) return text;
        const cmds = [];
        text = text.replace(CMD_RE, (all, body) => { cmds.push(body); return ''; });
        if (cmds.length && active() && R.c && chat && chat.id === R.c.id) runCommands(cmds.slice(0, 3));
        return text.replace(/\n{3,}/g, '\n\n');
    }
    async function findSong(q) {
        q = String(q || '').trim(); if (!q) return null;
        if (hasNodes()) { try { const r = await srcSearch(q, 6); const lq = q.toLowerCase(); const hit = r.find(x => lq.includes(String(x.name).toLowerCase())) || r[0]; if (hit) return hit; } catch (e) { } }
        const k = q.toLowerCase();
        const pool = [...R.queue, ...allPls(R.c).flatMap(p => p.songs), ...R.local];
        return pool.find(x => (x.name + ' ' + x.artist).toLowerCase().includes(k) || k.includes(String(x.name).toLowerCase())) || null;
    }
    function notice(text) { if (R.state === 'out') hud(text, 2600); else toast(text); }
    async function runCommands(list) {
        const ta = nameOf(R.c), s = store(R.c);
        for (const body of list) {
            const parts = String(body).split('|').map(x => x.trim()), cmd = parts[0], arg = parts[1] || '';
            try {
                if (/^(切歌|下一曲|切到下一首)$/.test(cmd) || (cmd === '下一首' && !arg)) {
                    if (R.queue.length > 1) { notice(`${ta} 切了歌`); R.byChar = true; await playIndex(nextIndex(1, false)); R.byChar = false; }
                } else if (/^(点歌|播放|放)$/.test(cmd) || /^(下一首|排歌|排队|加入待播)$/.test(cmd)) {
                    const now = /^(点歌|播放|放)$/.test(cmd), song = await findSong(arg);
                    if (!song) { notice(`${ta} 想放「${arg.slice(0, 14)}」，但没找到`); continue; }
                    s.charPicks++;
                    const at = insertNext(song);
                    if (now) { notice(`${ta} 放了《${song.name}》`); R.byChar = true; await playIndex(at); R.byChar = false; }
                    else { notice(`${ta} 把《${song.name}》排到下一首`); render(); }
                } else if (/^(收藏|收进歌单|加入歌单)$/.test(cmd)) {
                    const p = addToPlaylist(arg, cur(), 'char'); if (p) { notice(`${ta} 把这首收进了《${p.name}》`); render(); }
                } else if (/^新建歌单$/.test(cmd)) {
                    const qs = String(parts.slice(2).join('|')).split(/[;；]/).map(x => x.trim()).filter(Boolean).slice(0, 6); let p = null, n = 0;
                    for (const q of qs) { const song = await findSong(q); if (song) { p = addToPlaylist(arg, song, 'char'); n++; } }
                    if (!p && !qs.length) { p = addToPlaylist(arg, null, 'char'); if (!p) { const st = store(R.c); p = { id: uid('pl'), name: arg.slice(0, 24) || 'TA 的歌单', by: 'char', songs: [], at: Date.now() }; st.playlists.push(p); persist(); } }
                    if (p) { notice(`${ta} 新建了歌单《${p.name}》${n ? `（${n} 首）` : ''}`); render(); }
                }
            } catch (e) { console.warn('[一起听] cmd', e); }
        }
    }
    function promptText(character) {
        if (!active() || !R.c || !character || character.id !== R.c.id) return '';
        const me = myNameOf(character), s = store(character), canSearch = hasNodes();
        const heard = R.session.slice(-8).map(x => `《${x.name}》`).join('、') || '（还没听完过一首）';
        const pls = allPls(character).slice(0, 6).map(p => `《${p.name}》${p.by === 'char' ? '（你建的）' : ''}${p.songs.length}首`).join('、');
        const pool = canSearch ? '' : `\n（现在没有联网音源，点歌/排歌只能从待播列表里选：${R.queue.slice(0, 30).map(x => x.name).join('、') || '空'}）`;
        const cur_ = cur(), a = R.audio, ly = R.lyrics[R.lyricIdx];
        const now = cur_ ? `《${cur_.name}》— ${cur_.artist}，${a && !a.paused ? '正在播放' : '已暂停'}，${fmt(a ? a.currentTime : 0)}${ly ? `，唱到「${ly.text}」` : ''}` : '（现在没有在放歌）';
        return `\n\n【一起听】你和${me}正在用「${NAME}」一起听歌（像各戴一边耳机），已经一起听了 ${fmtDur(R.sessionSec)}。\n现在：${now}\n这次一起听过：${heard}${pls ? `\n你们的歌单：${pls}` : ''}${pool}\n你可以聊天时顺口提到这首歌，不用每条都提。想操作播放器时，在聊天回复里附上下面的指令标签（方括号原样写，不要解释它；一条回复最多用 2 个；只有真想切歌/点歌/排歌/收藏时才用）：\n[一起听：切歌] 切到下一首\n[一起听：点歌|歌名 歌手] 立刻放这首（给真实存在的歌）\n[一起听：下一首|歌名 歌手] 排到下一首播放\n[一起听：收藏|歌单名] 把现在这首收进你的歌单\n[一起听：新建歌单|歌单名|歌名 歌手;歌名 歌手] 新建歌单并放入歌（最多 6 首）\n${me}明确让你切歌、点歌、排歌时要照做。`;
    }
    function hookHost() {
        let ok = true;
        if (typeof window.handleAiReplyContent === 'function') {
            if (!window.handleAiReplyContent.__lt) {
                const orig = window.handleAiReplyContent;
                const w = function () { const a = Array.prototype.slice.call(arguments); try { a[0] = applyCommands(a[1], a[0]); } catch (e) { console.warn(e); } return orig.apply(this, a); };
                w.__lt = true; window.handleAiReplyContent = w;
            }
        } else ok = false;
        if (typeof window.generatePrivateSystemPrompt === 'function') {
            if (!window.generatePrivateSystemPrompt.__lt) {
                const orig = window.generatePrivateSystemPrompt;
                const w = function (character) { const p = orig.apply(this, arguments); try { const ps = String(p); return ps.includes('【一起听】你和') ? ps : ps + promptText(character); } catch (e) { return p; } };   // 已经带过提示词就不再追加，避免重复
                w.__lt = true; window.generatePrivateSystemPrompt = w;
            }
        } else ok = false;
        return ok;
    }

    // ───────────────────────── 结束时同步到聊天室 ─────────────────────────
    function syncFinal() {
        const c = R.c; if (!c || !R.session.length) return;
        const s = store(c); if (!s.settings.sync) return;
        const me = myNameOf(c), now = Date.now();
        const list = R.session.slice(-10).map(x => `《${x.name}》— ${x.artist}`).join('、');
        const t = `[system: ${me}刚和你一起听完歌（用「${NAME}」，像各戴一边耳机）。这次一起听了 ${fmtDur(R.sessionSec)}、${R.session.length} 首：${list}。可以在聊天里自然地提起，不用刻意。]`;
        c.history.push({ id: `msg_context_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now + 1 });
        const disp = { id: `msg_lt_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'system', content: `[system-display:一起听了 ${fmtDur(R.sessionSec)} · ${R.session.length} 首歌]`, timestamp: now, isContextDisabled: true };
        c.history.push(disp);
        try { if (typeof currentChatId !== 'undefined' && currentChatId === c.id && typeof addMessageBubble === 'function') addMessageBubble(disp, c.id, 'private'); } catch (e) { }
        persist();
    }

    // ───────────────────────── 屏幕：导航 ─────────────────────────
    const curDesc = () => R.stack[R.stack.length - 1] || { type: 'list' };
    function push(d) { d.sel = d.sel || 0; R.stack.push(d); render(); }
    function pop() { if (R.stack.length > 1) { const d = R.stack.pop(); if (d.type === 'qr') stopQr(); render(); } }
    const rootDesc = () => ({ type: 'list', title: NAME, root: true, sel: 0, build: rootItems });

    function rootItems() {
        const it = [], g = gcfg();
        if (cur()) it.push({ label: '正在播放', chev: 1, run: () => push({ type: 'now' }) });
        it.push({ label: '搜索', chev: 1, run: () => askText({ title: '搜索', ph: '歌名 / 歌手', ok: doSearch }) });
        it.push({ label: '歌单', chev: 1, run: () => push(playlistsDesc()) });
        if (g.cookie) it.push({ label: '我的网易云', chev: 1, run: () => { R.mine = null; push(mineDesc()); loadMine(); } });
        it.push({ label: '待播列表', right: R.queue.length ? `${R.queue.length}` : '', chev: 1, run: () => push(queueDesc()) });
        it.push({ label: '一起听', right: fmtDur(R.sessionSec), chev: 1, run: () => push(statsDesc()) });
        it.push({ label: '添加本地音乐', run: pickLocal });
        it.push({ label: '设置', chev: 1, run: () => push(settingsDesc()) });
        return it;
    }
    function songItem(list, i, extra) { const s = list[i]; return Object.assign({ label: s.name, sub: s.artist, run: () => playFromList(list, i), hold: () => songMenu(s) }, extra || {}); }
    function queueDesc() { return { type: 'list', title: '待播列表', build: () => R.queue.length ? R.queue.map((s, i) => songItem(R.queue, i, { mark: i === R.idx, run: () => { playIndex(i).then(() => push({ type: 'now' })); } })) : [{ label: '（空的）', run: () => { } }] }; }
    function statsDesc() {
        return {
            type: 'list', title: `与 ${nameOf(R.c)}`, live: true, build: () => {
                const s = store(R.c), n = x => ({ label: x[0], right: x[1], run: () => { } }), d = new Date(s.firstAt);
                const chars = s.playlists.filter(p => p.by === 'char').length;
                return [n(['这次时长', fmtDur(R.sessionSec)]), n(['这次听了', `${R.session.length} 首`]), n(['累计时长', fmtDur(s.totalSec)]), n(['累计首数', `${s.totalSongs} 首`]), n([`${nameOf(R.c)} 点的歌`, `${s.charPicks} 首`]), n([`${nameOf(R.c)} 的歌单`, `${chars} 个`]), n(['第一次一起听', `${d.getMonth() + 1}月${d.getDate()}日`])];
            }
        };
    }
    function playlistsDesc() {
        return {
            type: 'list', title: '歌单', build: () => {
                const s = store(R.c);
                const it = allPls(R.c).map(p => ({ label: p.name, tag: p.by === 'char' ? 'TA' : '', right: `${p.songs.length}`, chev: 1, run: () => push(plDesc(p.id)) }));
                it.push({ label: '＋ 新建歌单', run: () => askText({ title: '新建歌单', ph: '歌单名字', ok: v => { if (v.trim()) { gpls().push({ id: uid('pl'), name: v.trim().slice(0, 24), by: 'me', songs: [], at: Date.now() }); persist(); render(); } } }) });
                return it;
            }
        };
    }
    function plDesc(id) {
        return {
            type: 'list', title: '歌单', build: () => {
                const s = store(R.c), p = allPls(R.c).find(x => x.id === id); if (!p) return [{ label: '（歌单不存在）', run: pop }];
                const it = [];
                if (p.songs.length) it.push({ label: '全部播放', run: () => playFromList(p.songs, 0) });
                p.songs.forEach((sg, i) => it.push(songItem(p.songs, i, { hold: () => songMenu(sg, p) })));
                if (!p.songs.length) it.push({ label: '（还没有歌，长按歌曲可以加进来）', run: () => { } });
                it.push({ label: '删除这个歌单', run: () => { if (confirm(`删除歌单「${p.name}」？`)) { [gpls(), s.playlists].forEach(arr => { const i = arr.indexOf(p); if (i >= 0) arr.splice(i, 1); }); persist(); pop(); } } });
                return it;
            }
        };
    }
    function songMenu(song, fromPl) {
        push({
            type: 'list', title: song.name.slice(0, 12), build: () => {
                const s = store(R.c);
                const it = [
                    { label: '下一首播放', run: () => { insertNext(Object.assign({}, song)); toast('已排到下一首'); pop(); } },
                    { label: '加入待播', run: () => { if (!R.queue.some(x => keyOf(x) === keyOf(song))) R.queue.push(Object.assign({}, song)); toast('已加入待播'); pop(); } },
                    { label: '加入歌单…', chev: 1, run: () => push({ type: 'list', title: '加入歌单', build: () => [...allPls(R.c).map(p => ({ label: p.name, tag: p.by === 'char' ? 'TA' : '', run: () => { addToPlaylist(p.name, song, 'me'); toast(`已加入《${p.name}》`); pop(); pop(); } })), { label: '＋ 新建并加入', run: () => askText({ title: '新建歌单', ph: '歌单名字', ok: v => { if (v.trim()) { addToPlaylist(v, song, 'me'); toast('已加入'); } pop(); } }) }] }) }
                ];
                if (fromPl) it.push({ label: '从歌单移除', run: () => { fromPl.songs = fromPl.songs.filter(x => keyOf(x) !== keyOf(song)); persist(); pop(); } });
                return it;
            }
        });
    }
    // 网易云账号（扫码登录后可用：我的歌单 / 每日推荐 / VIP 歌曲）
    function remoteDesc(title, loader) {
        const d = {
            type: 'list', title: String(title).slice(0, 12), songs: null, build: () => {
                if (!d.songs) return [{ label: d.err || '加载中…', run: () => { } }];
                if (!d.songs.length) return [{ label: '（空的）', run: () => { } }];
                return [{ label: '全部播放', run: () => playFromList(d.songs, 0) }, ...d.songs.map((s, i) => songItem(d.songs, i))];
            }
        };
        loader().then(s => { d.songs = s; render(); }).catch(() => { d.err = '读取失败'; render(); });
        return d;
    }
    function mineDesc() {
        return {
            type: 'list', title: '我的网易云', build: () => {
                if (!R.mine) return [{ label: '加载中…', run: () => { } }];
                return [{ label: '每日推荐', chev: 1, run: () => push(remoteDesc('每日推荐', async () => ((await api('/recommend/songs')).data.dailySongs || []).map(neSong))) }, ...R.mine.map(p => ({ label: p.name, right: `${p.n}`, chev: 1, run: () => push(remoteDesc(p.name, () => neTracks(p.id))) }))];
            }
        };
    }
    async function loadMine() {
        try { const g = gcfg(); if (!g.uid) await neProfile(); const j = await api('/user/playlist', { uid: g.uid, limit: 50 }); R.mine = (j.playlist || []).map(p => ({ id: p.id, name: p.name, n: p.trackCount })); }
        catch (e) { R.mine = []; if (e && e.message === 'not-login') dropLogin('网易云登录已失效，请重新扫码'); else toast(errMsg(e)); }
        render();
    }
    function acctDesc() {
        return {
            type: 'list', title: '网易云账号', build: () => {
                const g = gcfg();
                return [{ label: g.nick || '已登录', run: () => { } }, { label: '重新扫码登录', run: () => { R.stack.pop(); qrOpen(); } }, { label: '退出登录', run: () => { g.cookie = ''; g.uid = ''; g.nick = ''; R.mine = null; persist(); toast('已退出网易云'); pop(); } }];
            }
        };
    }
    function qrOpen() {
        if (!hasCustom()) {
            askText({ title: '音乐服务地址', ph: 'https://你的网易云API地址', hint: '扫码登录需要你自己部署的网易云 API；内置的 Meting 节点不支持登录。部署方法见 设置 → 使用教程', ok: v => { gcfg().apiBase = String(v || '').trim(); persist(); if (hasCustom()) qrOpen(); else { gcfg().apiBase = ''; persist(); toast('地址要以 http(s):// 开头'); render(); } } });
            return;
        }
        push({ type: 'qr' }); qrStart();
    }
    function settingsDesc() {
        return {
            type: 'list', title: '设置', build: () => {
                const s = store(R.c), st = s.settings, g = gcfg(), onoff = v => v ? '开' : '关';
                return [
                    { label: '网易云账号', right: g.cookie ? (g.nick || '已登录') : '未登录', chev: 1, run: () => g.cookie ? push(acctDesc()) : qrOpen() },
                    { label: '导入网易云歌单', run: () => askText({ title: '导入歌单', ph: '歌单链接或 ID', ok: async v => { try { toast('导入中…'); const r = await srcImport(v); gpls().push({ id: uid('pl'), name: r.name, by: 'me', songs: r.songs.map(slim), at: Date.now() }); persist(); toast(`已导入《${r.name}》${r.songs.length} 首`); render(); } catch (e) { toast(e && e.message === 'bad-id' ? '没认出歌单 ID' : (e && e.message === 'empty' ? '歌单是空的，或这个节点读不到' : errMsg(e))); } } }) },
                    { label: '音乐服务地址', right: hasCustom() ? (parseNodes().length > 1 ? `${parseNodes().length} 个节点` : '已设置') : `内置 ${DEFAULT_NODES.length} 个`, run: () => askText({ title: '音乐服务地址', ph: 'Meting 或 网易云 API 地址', value: g.apiBase || '', hint: '留空 = 用内置的 2 个 Meting 节点。填了就只用你填的（可填多个，逗号分隔，失败自动换下一个）', ok: v => { g.apiBase = String(v || '').trim(); if (g.apiBase && !hasCustom()) { g.apiBase = ''; persist(); toast('地址要以 http(s):// 开头'); render(); return; } persist(); toast(g.apiBase ? `已保存 ${parseNodes().length} 个节点` : '已恢复内置节点'); render(); } }) },
                    { label: '音源类型', right: { auto: '自动', meting: 'Meting', ncm: '网易云API' }[g.kind || 'auto'], run: () => { g.kind = { auto: 'meting', meting: 'ncm', ncm: 'auto' }[g.kind || 'auto']; persist(); render(); } },
                    { label: '国内 IP 参数', right: { auto: '自动', on: '开', off: '关' }[g.cnip || 'auto'], run: () => { g.cnip = { auto: 'on', on: 'off', off: 'auto' }[g.cnip || 'auto']; persist(); render(); } },
                    { label: '测试连接', run: testApi },
                    { label: '机身大小', right: (SIZES[g.size] || SIZES.m).label, run: () => { g.size = { s: 'm', m: 'l', l: 's' }[g.size] || 'l'; persist(); applySize(); render(); } },
                    { label: '头像位置', right: g.flip ? '我左 TA右' : 'TA左 我右', run: () => { g.flip = !g.flip; persist(); const ch = $('lt-chip'); if (ch) ch.dataset.cid = ''; updateChip(); render(); } },
                    { label: '切歌时同步到聊天', right: onoff(st.live), run: () => { st.live = !st.live; persist(); render(); } },
                    { label: '结束时同步到聊天', right: onoff(st.sync), run: () => { st.sync = !st.sync; persist(); render(); } },
                    { label: '转盘咔哒声', right: onoff(st.click), run: () => { st.click = !st.click; persist(); render(); } },
                    { label: '使用教程', chev: 1, run: () => push(guideDesc()) }
                ];
            }
        };
    }
    // 使用教程：UPod 小屏幕上的可滚动文档（转盘 / 滚轮 / 手指拖动都能滚）
    function guideDesc() {
        return {
            type: 'doc', title: '使用教程', sel: 0, blocks: [
                { h: '怎么用（先看这里）' },
                { p: '这是一台 UPod，所有操作都在下面的转盘上，没有别的按钮。' },
                { h: '转盘' },
                { p: '・手指沿着转盘画圈：在列表里上下滚动；在「正在播放」页是快进 / 快退 3 秒。电脑上也可以用鼠标滚轮。' },
                { p: '・点转盘上方「MENU」：返回上一页。' },
                { p: '・点转盘左边：上一首（这首已经播过 3 秒时，会先回到开头）。' },
                { p: '・点转盘右边：下一首。' },
                { p: '・点转盘下方：播放 / 暂停。' },
                { p: '・点中间的圆键：确认 / 进入。在「正在播放」页按一下看歌词，在歌词页再按一下返回。' },
                { p: '・长按中间圆键，或直接长按屏幕里的某一首歌：弹出菜单（下一首播放 / 加入待播 / 加入歌单）。' },
                { h: '第一次听歌' },
                { p: '① 主菜单选「搜索」，输入歌名或歌手，输入完按回车或中间键。' },
                { p: '② 画圈选中一首歌，按中间键播放。' },
                { p: '③ 「正在播放」页的进度条可以直接拖动。' },
                { p: '④ 想存歌：长按歌曲 → 加入歌单。歌单里也能导入网易云的歌单（设置里）。' },
                { h: '机身和小圆标' },
                { p: '・按住机身边缘（屏幕和转盘以外的地方）可以拖到喜欢的位置。' },
                { p: '・正在播放时，点机身外面的空白处，会缩成小圆标，歌继续放；点小圆标把它拿出来，小圆标也能拖动。没在播放时点外面，会直接关闭。' },
                { h: '和 TA 一起听' },
                { p: 'TA 不会出现在 UPod 里，还是在聊天页里聊天。你切歌时 TA 会知道你们在听什么，TA 也可能自己在回复里切歌、点歌、收藏。结束时会把这次一起听了多久同步到聊天（设置里可以关）。' },
                { h: '音源设置（可选）' },
                { p: '搜歌、播放、看歌词开箱即用，不用设置。想更稳定，或想登录网易云，看下面两种方法。' },
                { h: '方法一：登录网易云（要先自建 API）' },
                { p: '作用：看「我的网易云」歌单、每日推荐，放 VIP 歌。内置的 Meting 节点不支持登录，所以要先自己部署一个网易云 API。' },
                { p: '① 部署 NeteaseCloudMusicApi（原版已停更，现在多用社区维护版 NeteaseCloudMusicApiEnhanced / api-enhanced），可以用 Docker、Vercel 或自己的服务器。' },
                { p: '② 部署完得到一个地址，例如：' },
                { code: 'https://你的项目.vercel.app' },
                { p: '③ 设置 → 音乐服务地址，填进去。' },
                { p: '④ 设置 → 网易云账号 → 用网易云 App 扫码登录。登录信息只会发给你自己填的地址，不会发给内置节点。' },
                { h: '方法二：搜索开源 Meting API 填入' },
                { p: '不想自建就用这个：在 GitHub 搜索「Meting API」，会有很多开源项目（例如 injahow/meting-api、xizeyoupan/Meting-API、imsyy/Meting-API），有人会公开自己部署好的地址，你也可以一键部署一份自用。' },
                { p: '把拿到的地址填到 设置 → 音乐服务地址，可填多个（逗号分隔），失败会自动换下一个。填完点「测试连接」确认能用。' },
                { p: '地址要填 API 本身，不是网站首页，常见长这样：' },
                { code: 'https://域名/meting/\nhttps://域名/api' },
            ]
        };
    }
    async function doSearch(q) {
        q = String(q || '').trim(); if (!q) return;
        const local = [...R.local, ...allPls(R.c).flatMap(p => p.songs)].filter(x => (x.name + x.artist).toLowerCase().includes(q.toLowerCase()));
        let res = [];
        if (hasNodes()) { try { toast('搜索中…'); res = await srcSearch(q, 25); } catch (e) { if (!(e && e.message === 'empty')) toast(errMsg(e)); } }
        else if (!local.length) { toast('还没设置音乐服务地址（设置里填），或先添加本地音乐'); return; }
        const seen = new Set(); res = [...local, ...res].filter(x => { const k = keyOf(x); if (seen.has(k)) return false; seen.add(k); return true; });
        if (!res.length) { toast('没有找到'); return; }
        push({ type: 'list', title: `“${q.slice(0, 8)}”`, build: () => res.map((s, i) => songItem(res, i)) });
    }
    function pickLocal() {
        let inp = $('lt-file');
        if (!inp) { document.body.insertAdjacentHTML('beforeend', '<input type="file" id="lt-file" accept="audio/*" multiple hidden>'); inp = $('lt-file'); }
        inp.onchange = () => {
            const fs = [...inp.files]; if (!fs.length) return;
            fs.forEach(f => { const s = { id: uid('l'), src: 'local', name: f.name.replace(/\.[^.]+$/, ''), artist: '本地音乐', album: '', cover: '', dur: 0, url: URL.createObjectURL(f) }; R.local.push(s); R.queue.push(s); });
            inp.value = ''; toast(`已添加 ${fs.length} 首（本地音乐只在本次打开期间有效）`); if (R.idx < 0) R.idx = 0; render();
        };
        inp.click();
    }
    const askText = o => push({ type: 'input', title: o.title, ph: o.ph || '', value: o.value || '', hint: o.hint || '', ok: o.ok });

    // ───────────────────────── 屏幕：渲染 ─────────────────────────
    const I = {
        back: '<svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        quote: '<svg viewBox="0 0 24 24"><path fill="currentColor" d="M3.5 6h6.5v6.6c0 3-1.8 5.1-5 5.6V15.8c1.5-.5 2.3-1.5 2.3-2.9H3.5V6zm10 0H20v6.6c0 3-1.8 5.1-5 5.6V15.8c1.5-.5 2.3-1.5 2.3-2.9h-3.8V6z"/></svg>',
        shuffle: '<svg viewBox="0 0 24 24"><path d="M3 7h3.5c5 0 6 10 11 10H21M3 17h3.5c1.8 0 3-.9 3.9-2.2M21 7h-3.5c-1.8 0-3 .9-3.9 2.2M18.5 4.5L21 7l-2.5 2.5M18.5 14.5L21 17l-2.5 2.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        repeat: '<svg viewBox="0 0 24 24"><path d="M17 3l3.5 3.5L17 10M3.5 12V10a3.5 3.5 0 013.5-3.5h13.5M7 21l-3.5-3.5L7 14M20.5 12v2a3.5 3.5 0 01-3.5 3.5H3.5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>',
        slash: '<path d="M4 3.5l16 17" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" fill="none"/>',
        play: '<svg viewBox="0 0 12 14"><path fill="currentColor" d="M1 .8v12.4L11.6 7z"/></svg>',
        prev: '<svg viewBox="0 0 26 20"><path fill="currentColor" d="M1 1h3v18H1zM25 1v18L6.5 10z"/></svg>',
        next: '<svg viewBox="0 0 26 20"><path fill="currentColor" d="M22 1h3v18h-3zM1 1v18l18.5-9z"/></svg>',
        pp: '<svg viewBox="0 0 28 20"><path fill="currentColor" d="M1 1v18l15-9z"/><path fill="currentColor" d="M18 1h3.6v18H18zM24 1h3.6v18H24z"/></svg>',
        x: '<svg viewBox="0 0 24 24"><path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" fill="none"/></svg>',
        down: '<svg viewBox="0 0 24 24"><path d="M5 9l7 7 7-7" stroke="currentColor" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round" fill="none"/></svg>'
    };
    function batteryHTML() {
        const lv = R.battery == null ? 1 : R.battery, w = Math.max(1, Math.round(22 * lv)), red = lv < 0.2;
        return `<svg class="lt-bat" viewBox="0 0 30 14"><rect x=".8" y=".8" width="25" height="12.4" rx="3.4" fill="none" stroke="currentColor" stroke-width="1.6"/><rect x="2.6" y="2.6" width="${w}" height="8.8" rx="1.8" fill="${red ? '#e53935' : 'currentColor'}"/><rect x="27" y="4.4" width="2.2" height="5.2" rx="1" fill="currentColor"/></svg>`;
    }
    const barTitle = d => d.type === 'now' || d.type === 'lyrics' ? 'Now Playing' : (d.type === 'qr' ? '扫码登录' : (d.title || NAME));

    function render() {
        const sc = $('lt-screen'); if (!sc) return;
        const d = curDesc(); let body = '';
        if (d.type === 'list') body = listHTML(d); else if (d.type === 'now') body = nowHTML(); else if (d.type === 'lyrics') body = lyricsHTML(); else if (d.type === 'input') body = inputHTML(d); else if (d.type === 'qr') body = qrHTML(); else if (d.type === 'doc') body = docHTML(d);
        const a = R.audio, playing = !!(a && !a.paused), d2 = new Date(); R.clockMin = d2.getMinutes();
        sc.innerHTML = `<div class="lt-bar"><span class="lt-bar-t">${esc(barTitle(d))}</span><span class="lt-bar-c" id="lt-clock">${d2.getHours() % 12 || 12}:${pad(d2.getMinutes())}</span><span class="lt-bar-r"><i class="lt-ps${playing ? ' is-play' : ''}" id="lt-ps">${I.play}</i>${batteryHTML()}</span></div><div class="lt-body lt-v-${d.type}">${body}</div><div class="lt-hud" id="lt-hud"></div>`;
        onPlayState(); showHud();
        if (d.type === 'list') scrollSel(); else if (d.type === 'lyrics') updateLyric(true); else if (d.type === 'now') updateProgress();
        else if (d.type === 'input') { const i = $('lt-in'); if (i) setTimeout(() => i.focus(), 120); }
    }
    function listHTML(d) {
        d.items = d.build ? d.build() : (d.items || []);
        if (d.sel >= d.items.length) d.sel = Math.max(0, d.items.length - 1);
        return `<div class="lt-list" id="lt-list">${d.items.map((it, i) => `<div class="lt-row${i === d.sel ? ' is-sel' : ''}${it.mark ? ' is-mark' : ''}" data-i="${i}"><span class="lt-row-l">${esc(it.label)}${it.tag ? `<em class="lt-tag">${esc(it.tag)}</em>` : ''}${it.sub ? `<small>${esc(it.sub)}</small>` : ''}</span>${it.right ? `<span class="lt-row-r">${esc(it.right)}</span>` : ''}${it.chev ? '<i class="lt-chev"></i>' : ''}</div>`).join('')}</div>`;
    }
    function nowHTML() {
        const s = cur(), rep = R.repeat;
        const repIcon = rep === 2 ? I.repeat.replace('</svg>', '<text x="12" y="15.4" font-size="8.5" font-weight="700" text-anchor="middle" fill="currentColor">1</text></svg>') : (rep ? I.repeat : I.repeat.replace('</svg>', I.slash + '</svg>'));
        const tools = `<div class="lt-tools"><button data-act="back" class="lt-tb">${I.back}</button><button data-act="lyr" class="lt-tb">${I.quote}</button><i class="lt-grow"></i><button data-act="shuf" class="lt-tb${R.shuffle ? ' on' : ''}">${I.shuffle}</button><button data-act="rep" class="lt-tb${rep ? ' on' : ''}">${repIcon}</button></div>`;
        if (!s) return `${tools}<div class="lt-empty">还没有歌<br><small>MENU → 搜索</small></div>`;
        const cv = s.cover || s._cov, cov = cv ? `<img src="${esc(smallCover(cv))}" alt="" referrerpolicy="no-referrer" onerror="this.outerHTML='<span class=lt-cov-ph>♪</span>'">` : '<span class="lt-cov-ph">♪</span>';
        return `${tools}<div class="lt-main"><div class="lt-cover">${cov}</div><div class="lt-info"><b>${esc(s.name)}</b><span>${esc(s.artist)}</span><span>${esc(s.album)}</span><em>${R.idx + 1} / ${R.queue.length}</em></div></div><div class="lt-tg" id="lt-tg">♫ 与 ${esc(nameOf(R.c))} 一起听 ${fmtDur(R.sessionSec)}</div><div class="lt-prog"><span id="lt-el">0:00</span><div class="lt-track" id="lt-track"><i class="lt-fill" id="lt-fill"></i><i class="lt-knob" id="lt-knob"></i></div><span id="lt-rm">-0:00</span></div>`;
    }
    function lyricsHTML() {
        const s = cur();
        const tools = `<div class="lt-tools"><button data-act="back" class="lt-tb">${I.back}</button><button data-act="lyr" class="lt-tb on">${I.quote}</button><i class="lt-grow"></i><span class="lt-lt">${esc(s ? s.name : '')}</span></div>`;
        if (!R.lyrics.length) return `${tools}<div class="lt-empty">${s ? '暂无歌词' : '还没有歌'}</div>`;
        return `${tools}<div class="lt-lyr" id="lt-lyr">${R.lyrics.map((l, i) => `<p data-i="${i}">${esc(l.text)}${l.tr ? `<small>${esc(l.tr)}</small>` : ''}</p>`).join('')}</div>`;
    }
    const inputHTML = d => `<div class="lt-form"><input id="lt-in" type="text" value="${esc(d.value)}" placeholder="${esc(d.ph)}" autocomplete="off" autocapitalize="off" enterkeyhint="done">${d.hint ? `<small>${esc(d.hint)}</small>` : ''}<button class="lt-btn" data-act="ok">确定</button></div>`;
    const docHTML = d => `<div class="lt-doc" id="lt-doc">${d.blocks.map(b => b.h ? `<h4>${esc(b.h)}</h4>` : (b.code ? `<code>${esc(b.code)}</code>` : `<p>${esc(b.p)}</p>`)).join('')}</div>`;
    function qrHTML() {
        const q = R.qr || {};
        return `<div class="lt-qr"><div class="lt-qr-box">${q.img ? `<img src="${esc(q.img)}" alt="">` : '<i class="lt-spin"></i>'}</div><p>${esc(q.msg || '')}</p><small>用网易云 App 扫一扫<br>同一台手机：截图后从相册扫</small></div>`;
    }
    function scrollSel() {
        const l = $('lt-list'); if (!l) return; const r = l.querySelector('.is-sel'); if (!r) return;
        const top = r.offsetTop, bot = top + r.offsetHeight;
        if (top < l.scrollTop) l.scrollTop = top; else if (bot > l.scrollTop + l.clientHeight) l.scrollTop = bot - l.clientHeight;
    }
    function updateProgress() {
        const a = R.audio; if (!a) return;
        const d = (isFinite(a.duration) && a.duration) || (cur() ? cur().dur / 1000 : 0) || 0, t = a.currentTime || 0, p = d ? Math.min(1, t / d) : 0;
        const f = $('lt-fill'); if (f) { f.style.width = `${p * 100}%`; $('lt-knob').style.left = `${p * 100}%`; $('lt-el').textContent = fmt(t); $('lt-rm').textContent = '-' + fmt(Math.max(0, d - t)); const g = $('lt-tg'); if (g && R.c) g.textContent = `♫ 与 ${nameOf(R.c)} 一起听 ${fmtDur(R.sessionSec)}`; }
        const m = new Date().getMinutes(); if (m !== R.clockMin) { R.clockMin = m; const c = $('lt-clock'); if (c) { const h = new Date().getHours(); c.textContent = `${h % 12 || 12}:${pad(m)}`; } }
    }
    function updateLyric(jump) {
        const l = $('lt-lyr'); if (!l) return;
        l.querySelectorAll('.on').forEach(x => x.classList.remove('on'));
        const p = l.querySelector(`p[data-i="${R.lyricIdx}"]`); if (!p) return;
        p.classList.add('on');
        const to = p.offsetTop - l.clientHeight / 2 + p.offsetHeight / 2;
        if (jump) l.scrollTop = to; else l.scrollTo({ top: to, behavior: 'smooth' });
    }
    function hud(text, ms) { R.hud = { text, until: Date.now() + (ms || 900) }; showHud(); }
    function showHud() {   // 画面重绘后提示不能丢，所以记下来再补显示
        const h = $('lt-hud'); if (!h || !R.hud) return;
        const left = R.hud.until - Date.now(); if (left <= 0) return;
        h.textContent = R.hud.text; h.classList.add('show'); clearTimeout(hud.t); hud.t = setTimeout(() => h.classList.remove('show'), left);
    }

    // ───────────────────────── 屏幕：交互 ─────────────────────────
    function activate(d, i) { const it = d.items && d.items[i]; if (it && it.run) { tick(); it.run(); } }
    function onScreenClick(e) {
        const d = curDesc(), act = e.target.closest('[data-act]');
        if (act) {
            const k = act.dataset.act;
            if (k === 'back') pop(); else if (k === 'lyr') { if (d.type === 'lyrics') pop(); else push({ type: 'lyrics' }); }
            else if (k === 'shuf') { R.shuffle = !R.shuffle; render(); } else if (k === 'rep') { R.repeat = (R.repeat + 1) % 3; render(); } else if (k === 'ok') submitInput();
            return;
        }
        const row = e.target.closest('.lt-row');
        if (row && d.type === 'list') { d.sel = +row.dataset.i; render(); activate(d, d.sel); }
    }
    function submitInput() { const d = curDesc(), v = ($('lt-in') || {}).value || ''; if (d.type !== 'input') return; R.stack.pop(); render(); try { d.ok && d.ok(v); } catch (e) { console.warn(e); } }
    function bindScreen(sc) {
        sc.addEventListener('click', onScreenClick);
        sc.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target && e.target.id === 'lt-in') { e.preventDefault(); submitInput(); } });
        let hold = null;
        sc.addEventListener('pointerdown', e => {
            const tr = e.target.closest('#lt-track'); if (tr) { startSeek(e, tr); return; }
            const row = e.target.closest('.lt-row'); if (!row) return;
            const d = curDesc(), it = d.items && d.items[+row.dataset.i]; if (!it || !it.hold) return;
            hold = setTimeout(() => { hold = null; row.dataset.held = '1'; tick(); it.hold(); }, 550);
        });
        const cancel = () => { if (hold) { clearTimeout(hold); hold = null; } };
        sc.addEventListener('pointerup', cancel); sc.addEventListener('pointercancel', cancel); sc.addEventListener('pointermove', e => { if (hold && Math.abs(e.movementY) > 2) cancel(); });
        sc.addEventListener('click', e => { const r = e.target.closest('.lt-row'); if (r && r.dataset.held) { delete r.dataset.held; e.stopImmediatePropagation(); } }, true);
        sc.addEventListener('wheel', e => { const d = curDesc(); if (d.type === 'list') { e.preventDefault(); scrollList(e.deltaY > 0 ? 1 : -1); } else if (d.type === 'doc') { e.preventDefault(); const el = $('lt-doc'); if (el) el.scrollTop += e.deltaY; } }, { passive: false });
        let ds = null;   // 教程页：手指 / 鼠标拖动滚动
        sc.addEventListener('pointerdown', e => { const el = e.target.closest('#lt-doc'); if (el) { ds = { el, y: e.clientY, top: el.scrollTop }; try { sc.setPointerCapture(e.pointerId); } catch (x) { } } });
        sc.addEventListener('pointermove', e => { if (ds) ds.el.scrollTop = ds.top - (e.clientY - ds.y); });
        const dsEnd = () => { ds = null; }; sc.addEventListener('pointerup', dsEnd); sc.addEventListener('pointercancel', dsEnd);
    }
    function startSeek(e, tr) {
        const a = audio(); if (!a.src) return;
        const dur = (isFinite(a.duration) && a.duration) || 0; if (!dur) return;
        const calc = ev => { const r = tr.getBoundingClientRect(); return Math.max(0, Math.min(1, (ev.clientX - r.left) / r.width)); };
        tr.setPointerCapture(e.pointerId);
        const show = p => { $('lt-fill').style.width = `${p * 100}%`; $('lt-knob').style.left = `${p * 100}%`; $('lt-el').textContent = fmt(p * dur); $('lt-rm').textContent = '-' + fmt((1 - p) * dur); };
        show(calc(e));
        const mv = ev => show(calc(ev));
        const up = ev => { tr.removeEventListener('pointermove', mv); tr.removeEventListener('pointerup', up); tr.removeEventListener('pointercancel', up); a.currentTime = calc(ev) * dur; };
        tr.addEventListener('pointermove', mv); tr.addEventListener('pointerup', up); tr.addEventListener('pointercancel', up);
    }
    function scrollList(dir) {
        const d = curDesc(); if (d.type !== 'list' || !d.items) return;
        const n = d.items.length; if (!n) return;
        const j = Math.max(0, Math.min(n - 1, d.sel + dir)); if (j === d.sel) return;
        d.sel = j; tick();
        const l = $('lt-list'); if (l) { l.querySelectorAll('.is-sel').forEach(x => x.classList.remove('is-sel')); const r = l.children[j]; if (r) r.classList.add('is-sel'); scrollSel(); }
    }

    // ───────────────────────── 转盘 ─────────────────────────
    let ac = null;
    function tick() {
        try { if (!R.c || !store(R.c).settings.click) return; } catch (e) { return; }
        try {
            ac = ac || new (window.AudioContext || window.webkitAudioContext)(); if (ac.state === 'suspended') ac.resume();
            const o = ac.createOscillator(), g = ac.createGain(), t = ac.currentTime;
            o.type = 'square'; o.frequency.value = 1900; g.gain.setValueAtTime(0.022, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.011);
            o.connect(g); g.connect(ac.destination); o.start(t); o.stop(t + 0.013);
        } catch (e) { }
        try { navigator.vibrate && navigator.vibrate(3); } catch (e) { }
    }
    function wheelTurn(dir) {
        const d = curDesc();
        if (d.type === 'list') scrollList(dir);
        else if (d.type === 'doc') { const el = $('lt-doc'); if (el) { el.scrollTop += dir * el.clientHeight * 0.2; tick(); } }
        else if (d.type === 'now' || d.type === 'lyrics') {
            const a = audio(); if (!a.src || !isFinite(a.duration)) return;
            a.currentTime = Math.max(0, Math.min(a.duration - 0.5, a.currentTime + dir * 3)); tick(); hud(`${fmt(a.currentTime)} / ${fmt(a.duration)}`);
        }
    }
    function wheelTap(region) { tick(); if (region === 'menu') pop(); else if (region === 'next') go(1); else if (region === 'prev') go(-1); else if (region === 'pp') togglePlay(); }
    function centerPress() {
        const d = curDesc(); tick();
        if (d.type === 'list') activate(d, d.sel); else if (d.type === 'now') push({ type: 'lyrics' }); else if (d.type === 'lyrics' || d.type === 'doc') pop();
        else if (d.type === 'input') submitInput(); else if (d.type === 'qr') qrStart();
    }
    function bindWheel(ring) {
        const center = $('lt-center'); let st = null;
        ring.addEventListener('pointerdown', e => {
            if (e.target.closest('#lt-center')) return;
            const r = ring.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
            const ang = Math.atan2(e.clientY - cy, e.clientX - cx) * 180 / Math.PI;
            const region = ang >= -135 && ang < -45 ? 'menu' : (ang >= -45 && ang < 45 ? 'next' : (ang >= 45 && ang < 135 ? 'pp' : 'prev'));
            st = { cx, cy, last: ang, acc: 0, trav: 0, region };
            ring.setPointerCapture(e.pointerId); e.preventDefault(); e.stopPropagation();
        });
        ring.addEventListener('pointermove', e => {
            if (!st) return;
            const ang = Math.atan2(e.clientY - st.cy, e.clientX - st.cx) * 180 / Math.PI;
            let dl = ang - st.last; if (dl > 180) dl -= 360; if (dl < -180) dl += 360;
            st.last = ang; st.acc += dl; st.trav += Math.abs(dl);
            while (Math.abs(st.acc) >= 20 && st.trav > 8) { const dir = st.acc > 0 ? 1 : -1; st.acc -= dir * 20; wheelTurn(dir); }
        });
        ring.addEventListener('pointerup', () => { if (!st) return; const s = st; st = null; if (s.trav < 8) wheelTap(s.region); });
        ring.addEventListener('pointercancel', () => { st = null; });
        let hold = null, held = false;
        center.addEventListener('pointerdown', e => {
            e.stopPropagation(); e.preventDefault(); held = false;
            hold = setTimeout(() => { held = true; const d = curDesc(), it = d.type === 'list' && d.items && d.items[d.sel]; if (it && it.hold) { tick(); it.hold(); } else if (d.type === 'now' && cur()) { tick(); songMenu(cur()); } }, 550);
        });
        center.addEventListener('pointerup', e => { e.stopPropagation(); clearTimeout(hold); if (!held) centerPress(); });
        center.addEventListener('pointerleave', () => clearTimeout(hold)); center.addEventListener('pointercancel', () => clearTimeout(hold));
    }

    // ───────────────────────── 浮动机身：位置 / 拖动 / 收起 ─────────────────────────
    function applySize() { const pod = $('lt-pod'); if (pod) { pod.style.setProperty('--lt-w', (SIZES[gcfg().size] || SIZES.m).w); place(); } }
    function place() {
        const pod = $('lt-pod'); if (!pod) return;
        const w = pod.offsetWidth, h = pod.offsetHeight, vw = window.innerWidth, vh = window.innerHeight, g = gcfg();
        let x = g.px, y = g.py;
        if (typeof x !== 'number' || typeof y !== 'number') { x = (vw - w) / 2; y = vh - h - 92; }   // 默认停在聊天输入框上方，不挡住它
        x = Math.max(0, Math.min(vw - w, x)); y = Math.max(4, Math.min(Math.max(4, vh - h - 2), y));
        pod.style.left = `${x}px`; pod.style.top = `${y}px`;
    }
    function bindDrag(pod) {
        let d = null;
        pod.addEventListener('pointerdown', e => {
            if (e.target.closest('.lt-screen,.lt-wheel,.lt-ibtn')) return;
            d = { sx: e.clientX, sy: e.clientY, x: pod.offsetLeft, y: pod.offsetTop };
            pod.setPointerCapture(e.pointerId); pod.classList.add('drag');
        });
        pod.addEventListener('pointermove', e => {
            if (!d) return; const g = gcfg();
            g.px = d.x + e.clientX - d.sx; g.py = d.y + e.clientY - d.sy; place();
            g.px = pod.offsetLeft; g.py = pod.offsetTop;
        });
        const end = () => { if (!d) return; d = null; pod.classList.remove('drag'); persist(); };
        pod.addEventListener('pointerup', end); pod.addEventListener('pointercancel', end);
        window.addEventListener('resize', () => { if (active()) place(); });
    }
    // ───────── 收起后的小窗：白色耳机线松松地绕着两个头像（一人一边耳机） ─────────
    const pickImg = (o, keys) => { for (const k of keys) { const v = o && o[k]; if (typeof v === 'string' && v.trim()) return v.trim(); } return ''; };
    const avatarHTML = (src, name, cls) => `<div class="lt-av ${cls}"><span>${esc([...String(name || '?')][0] || '?')}</span>${src ? `<img src="${esc(src)}" alt="" referrerpolicy="no-referrer" onerror="this.remove()">` : ''}</div>`;
    // 白色耳机线：一整条连续的线，从左耳机出发，沿左头像外侧往上，从两个头像「后面」绕过头顶，
    // 再从右边绕下来、横过两个头像的下缘，钻到左头像后面、从两头像相接处下方冒出来，垂到右耳机。
    // 线绕到头像后面的部分让头像自己遮住（BACK 层画在头像下面），所以看不到断头。
    // 路径坐标系 96×100，和头像、耳机同一个；想微调形状直接改下面的 d。
    // 单条连续耳机线：从左耳机出发，沿头像外侧绕过头顶，以单一圆弧自然落向右耳机；右上方不再做回勾。
    // 整条线先绘制在头像后面，由头像遮住中间部分，避免线条看起来断开或互相打结。
    const CABLE_PATH = 'M40 66 C39.2 62.2 37.8 58.4 34.2 55.5 C30.4 52.5 24.2 50.2 20.2 45.4 C16.2 40.6 14.4 34.4 15.8 28.5 C17.2 22.6 21.8 17.2 27.4 13.4 C34.2 7.8 42.1 4.2 50.4 4.2 C59.2 4.2 67.1 8.8 72.1 16.1 C76.1 22 77 29.1 74.1 35.2 C71.2 41.2 65.4 45.2 59.2 46 C55.8 46.4 52.3 45.8 49.5 47.5 C46.4 49.4 47.5 53.1 51.2 56.1 C55.3 59.4 60.7 62.6 63 66';
    const CABLE_W = [2.8, 1.7];   // [外描边, 白芯] 粗细
    const cableSVG = d => `<path d="${d}" fill="none" stroke="#b9b9c2" stroke-width="${CABLE_W[0]}" stroke-linecap="round" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="#fff" stroke-width="${CABLE_W[1]}" stroke-linecap="round" stroke-linejoin="round"/>`;
    function buildChip() {
        const ch = $('lt-chip'), c = R.c; if (!ch || !c) return;
        ch.dataset.cid = String(c.id);
        const meSrc = pickImg(c, AVATAR_KEYS.me) || (typeof db !== 'undefined' ? pickImg(db, AVATAR_KEYS.dbMe) : ''), taSrc = pickImg(c, AVATAR_KEYS.ta);
        const me = avatarHTML(meSrc, myNameOf(c), ''), ta = avatarHTML(taSrc, nameOf(c), '');
        const flip = !!gcfg().flip;   // 默认「男左女右」按 TA 左 / 我右；设置里可以对调
        const L = (flip ? me : ta).replace('class="lt-av ', 'class="lt-av lt-av-a'), Rt = (flip ? ta : me).replace('class="lt-av ', 'class="lt-av lt-av-b');
        const bud = (x, rot) => `<g transform="translate(${x} 66) rotate(${rot})"><rect x="-1.7" y="-1" width="3.4" height="11" rx="1.7" fill="#fff" stroke="#b9b9c2" stroke-width="1"/><ellipse cx="0" cy="14" rx="5.3" ry="4.7" fill="#fff" stroke="#b9b9c2" stroke-width="1"/><ellipse cx="0" cy="15.2" rx="2.6" ry="1.9" fill="#dcdce2"/></g>`;
        // 层次：后层的线（绕到头像后面的部分）→ 两个头像 → 前层的线 + 耳机
        // 光：光晕在头像下面；各头像的微光圆弧紧贴在自己头像上面（右头像再盖住左头像的圆弧，所以不会画到对方脸上）
        const halo = '<i class="lt-halo lt-halo-a"></i><i class="lt-halo lt-halo-b"></i>';
        const ring = k => `<svg class="lt-ring lt-ring-${k}" viewBox="0 0 40 40" aria-hidden="true"><g fill="none" stroke-linecap="round"><circle cx="20" cy="20" r="18.4" stroke="#8fb8d8" stroke-opacity="0.16" stroke-width="1.8" stroke-dasharray="46 69.6" stroke-dashoffset="0.0"/><circle cx="20" cy="20" r="18.4" stroke="#8fb8d8" stroke-opacity="0.26" stroke-width="1.8" stroke-dasharray="34 81.6" stroke-dashoffset="-12.0"/><circle cx="20" cy="20" r="18.4" stroke="#8fb8d8" stroke-opacity="0.4" stroke-width="1.8" stroke-dasharray="23 92.6" stroke-dashoffset="-23.0"/><circle cx="20" cy="20" r="18.4" stroke="#7aa3c4" stroke-opacity="0.45" stroke-width="2.4" stroke-dasharray="13 102.6" stroke-dashoffset="-33.0"/><circle cx="20" cy="20" r="18.4" stroke="#ffffff" stroke-opacity="0.95" stroke-width="1.4" stroke-dasharray="10 105.6" stroke-dashoffset="-36.0"/></g></svg>`;
        ch.innerHTML = `<svg class="lt-duo-svg" viewBox="0 0 96 100" aria-hidden="true">${cableSVG(CABLE_PATH)}</svg>` + halo + L + ring('a') + Rt + ring('b') +
            `<svg class="lt-duo-svg" viewBox="0 0 96 100" aria-hidden="true"><g class="lt-duo-buds" style="transform-origin:40px 66px">${bud(40, -8)}</g><g class="lt-duo-buds" style="transform-origin:63px 66px;animation-direction:alternate-reverse">${bud(63, 10)}</g></svg><i class="lt-note">♪</i>`;
    }
    function updateChip() {
        const ch = $('lt-chip'); if (!ch || !R.c) return;
        if (ch.dataset.cid !== String(R.c.id)) buildChip();
        ch.classList.toggle('is-playing', !!(R.audio && !R.audio.paused));
    }
    function placeChip() {
        const ch = $('lt-chip'), g = gcfg(); if (!ch || typeof g.chx !== 'number' || typeof g.chy !== 'number') return;
        const w = ch.offsetWidth || 96, h = ch.offsetHeight || 100;
        ch.style.left = `${Math.max(0, Math.min(window.innerWidth - w, g.chx))}px`; ch.style.top = `${Math.max(0, Math.min(window.innerHeight - h, g.chy))}px`;
        ch.style.right = 'auto'; ch.style.bottom = 'auto';
    }
    function bindChip(ch) {
        let d = null, moved = false;
        ch.addEventListener('pointerdown', e => { const r = ch.getBoundingClientRect(); d = { sx: e.clientX, sy: e.clientY, x: r.left, y: r.top }; moved = false; try { ch.setPointerCapture(e.pointerId); } catch (x) { } });
        ch.addEventListener('pointermove', e => {
            if (!d) return; const dx = e.clientX - d.sx, dy = e.clientY - d.sy;
            if (!moved && Math.hypot(dx, dy) < 6) return;
            moved = true; const g = gcfg(); g.chx = d.x + dx; g.chy = d.y + dy; placeChip();
        });
        const end = () => { if (!d) return; d = null; if (moved) persist(); };
        ch.addEventListener('pointerup', end); ch.addEventListener('pointercancel', end);
        ch.addEventListener('click', e => { if (moved) { moved = false; e.preventDefault(); return; } pullOut(); });
        window.addEventListener('resize', placeChip);
    }
    function pullOut() {
        const pod = $('lt-pod'), ch = $('lt-chip'); R.state = 'out';
        ch.classList.remove('show'); pod.classList.remove('away', 'gone'); place();
        pod.classList.remove('pull'); void pod.offsetWidth; pod.classList.add('pull');
        pod.setAttribute('aria-hidden', 'false'); render();
    }
    function tuck() {
        if (R.state !== 'out') return; R.state = 'tucked';
        const pod = $('lt-pod'); pod.classList.add('away'); updateChip(); $('lt-chip').classList.add('show'); placeChip();
        setTimeout(() => { if (R.state === 'tucked') pod.classList.add('gone'); }, 300);
        pod.setAttribute('aria-hidden', 'true'); persist();
    }

    // ───────────────────────── 浮层 ─────────────────────────
    function ensureUi() {
        if ($('lt-overlay')) return;
        // 收起态头像的光：呼吸光晕 + 沿边缘缓慢流动的银白微光。
        // 注意：光全部画在头像「外面」的独立元素上（光晕=透明圆的 box-shadow，只动 opacity；微光=SVG 圆弧，只做旋转），
        // 头像本身（有 overflow:hidden + 圆角）不加 filter / mask / animation —— 手机 Safari 在这种组合下会丢掉圆角裁切，变成方框。
        if (!$('lt-chip-avatar-fx')) {
            const fx = document.createElement('style');
            fx.id = 'lt-chip-avatar-fx';
            fx.textContent = `
                /* 小窗整体底下的阴影：调淡 */
                #lt-chip { filter: drop-shadow(0 3px 8px rgba(0,0,0,.10)) !important; }
                /* 去掉头像原本的白色圆框，只保留圆形裁切（头像自己不做任何动画 / 滤镜） */
                #lt-chip .lt-av { border: 0 !important; outline: 0 !important; box-shadow: none !important; background: transparent !important; animation: none !important; filter: none !important; }
                #lt-chip .lt-av img { border: 0 !important; outline: 0 !important; box-shadow: none !important; }
                /* 呼吸光晕：头像下面一个同尺寸的透明圆，光是它向外的 box-shadow；只变化 opacity */
                #lt-chip .lt-halo {
                    position: absolute; top: 12px; width: 36px; height: 36px; border-radius: 50%; pointer-events: none;
                    box-shadow: 0 0 0 1px rgba(143,184,216,.55), 0 0 6px 2px rgba(143,184,216,.55);
                    animation: ltHaloBreath 4.8s ease-in-out infinite;
                }
                #lt-chip .lt-halo-a { left: 18px; }
                #lt-chip .lt-halo-b { left: 42px; animation-delay: -2.4s; }
                /* 流动微光：头像上面一圈 SVG 圆弧（彗星状：亮头 + 淡尾），整个 SVG 缓慢旋转；SVG 本身透明，不会有方框 */
                #lt-chip .lt-ring { position: absolute; top: 10px; width: 40px; height: 40px; pointer-events: none; overflow: visible; animation: ltRingSpin 4.6s linear infinite; }
                #lt-chip .lt-ring-a { left: 16px; }
                #lt-chip .lt-ring-b { left: 40px; animation-delay: -2.3s; }
                @keyframes ltHaloBreath { 0%, 100% { opacity: .4; } 50% { opacity: 1; } }
                @keyframes ltRingSpin { to { transform: rotate(360deg); } }
                @media (prefers-reduced-motion: reduce) { #lt-chip .lt-halo, #lt-chip .lt-ring { animation: none !important; } }
            `;
            document.head.appendChild(fx);
        }
        document.body.insertAdjacentHTML('beforeend', `
<div class="lt-overlay" id="lt-overlay">
  <button class="lt-chip" id="lt-chip" aria-label="把 UPod 拿出来"></button>
  <div class="lt-pod gone" id="lt-pod" role="dialog" aria-label="${NAME}" aria-hidden="true">
    <div class="lt-screen" id="lt-screen"></div>
    <div class="lt-wheel" id="lt-wheel">
      <span class="lt-w lt-w-menu">MENU</span>
      <span class="lt-w lt-w-prev">${I.prev}</span><span class="lt-w lt-w-next">${I.next}</span><span class="lt-w lt-w-pp">${I.pp}</span>
      <button class="lt-center" id="lt-center" aria-label="选择"></button>
    </div>
  </div>
</div>`);
        const pod = $('lt-pod');
        bindScreen($('lt-screen')); bindWheel($('lt-wheel')); bindDrag(pod);
        // 点机身外面：正在播放 → 缩成小圆标；没在播放 → 直接结束
        document.addEventListener('pointerdown', e => {
            if (R.state !== 'out') return;
            if (e.target.closest && e.target.closest('#lt-pod,#lt-chip,#listen-together-btn,#chat-expansion-panel')) return;
            if (R.audio && !R.audio.paused) tuck(); else close();
        }, true);
        bindChip($('lt-chip')); placeChip();
        try { if (navigator.getBattery) navigator.getBattery().then(b => { R.battery = b.level; b.addEventListener('levelchange', () => { R.battery = b.level; }); }); } catch (e) { }
    }
    function closePanel() {
        try {
            const pn = $('chat-expansion-panel');
            if (pn) { pn.classList.add('no-transition'); if (typeof showPanel === 'function') showPanel('none'); setTimeout(() => pn.classList.remove('no-transition'), 120); }
        } catch (e) { }
    }
    function open() {
        const c = getChat();
        if (!c) { toast(`${NAME}目前只支持角色私聊。`); return; }
        closePanel(); ensureUi(); hookHost();
        if (active() && R.c && R.c.id !== c.id) close();
        if (active() && R.c && R.c.id === c.id) { if (R.state === 'tucked') pullOut(); return; }
        migrateOldBackup();
        const s = store(c), switched = R.c && R.c.id !== c.id;
        R.c = c;
        if (switched) { if (R.audio) R.audio.pause(); R.queue = []; R.idx = -1; R.local = []; }
        if (!R.queue.length && s.queue.length) { R.queue = s.queue.map(x => Object.assign({}, x)); R.idx = Math.min(s.queueIdx || 0, R.queue.length - 1); }
        R.session = []; R.sessionSec = 0; R.lastTick = 0; R.mine = null;
        R.stack = [rootDesc()]; if (cur()) R.stack.push({ type: 'now', sel: 0 });
        applySize(); pullOut(); updateChip();
        if (gcfg().cookie && hasNodes()) findNcm().then(b => { if (b) checkLogin(); }).catch(() => { });
    }
    function close() {
        if (!active()) return;
        const pod = $('lt-pod'); stopQr();
        if (R.audio && !R.audio.paused) R.audio.pause();
        R.state = 'closed'; flush(true);
        pod.classList.add('away'); $('lt-chip').classList.remove('show'); pod.setAttribute('aria-hidden', 'true');
        setTimeout(() => { if (R.state === 'closed') pod.classList.add('gone'); }, 300);
        syncFinal();
    }
    window.openListenTogether = open;

    // ───────────────────────── 聊天拓展面板入口 ─────────────────────────
    const ICON_TILE = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none"/><path fill="currentColor" d="M7 2a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2zm0 2h10v6H7zm5 8a4 4 0 0 1 4 4a4 4 0 0 1-4 4a4 4 0 0 1-4-4a4 4 0 0 1 4-4m0 2a2 2 0 0 0-2 2a2 2 0 0 0 2 2a2 2 0 0 0 2-2a2 2 0 0 0-2-2"/></svg>';
    function injectTile() {
        if ($('listen-together-btn')) return;
        const panel = $('chat-expansion-panel'); if (!panel) return;
        const tile = document.createElement('div');
        tile.className = 'expansion-item'; tile.id = 'listen-together-btn'; tile.setAttribute('role', 'button'); tile.tabIndex = 0;
        tile.innerHTML = `<div class="expansion-item-icon"><span style="display:flex;color:#555">${ICON_TILE}</span></div><span class="expansion-item-name">${NAME}</span>`;
        const anchor = ['task-buddy-btn', 'mood-stamp-btn', 'heart-letter-btn', 'offline-theater-btn'].map($).find(x => x && x.parentNode), grid = panel.querySelector('.expansion-grid');
        if (anchor) anchor.insertAdjacentElement('afterend', tile); else if (grid) grid.appendChild(tile); else return;
        tile.addEventListener('click', open);
        tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
        try {
            const L = db.expansionLayout;
            if (L && Array.isArray(L.order) && L.order.length && !L.order.includes('listen-together-btn')) {
                let i = L.order.indexOf('task-buddy-btn'); if (i < 0) i = L.order.indexOf('mood-stamp-btn');
                if (i >= 0) L.order.splice(i + 1, 0, 'listen-together-btn'); else L.order.push('listen-together-btn');
            }
        } catch (e) { }
    }
    let hooked = false;
    function boot() {
        injectTile(); try { hooked = hookHost(); } catch (e) { }
        if (!window.__ltTimer) window.__ltTimer = setInterval(() => { injectTile(); if (!hooked) { try { hooked = hookHost(); } catch (e) { } } }, 2500);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
