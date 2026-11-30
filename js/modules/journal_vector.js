// --- 回忆日记 · 向量记忆 (js/modules/journal_vector.js) ---
// 给回忆日记加一个「记忆模式」开关，随时可以在两种模式之间切换：
//   📖 日记模式（原来的做法）：只把你收藏（⭐）的日记带进对话。
//   ✨ 向量模式：根据正在聊的话题，自动挑出最相关的几篇日记带进对话，其余不带，省 token。
//
// 向量模式有两种「检索方式」：
//   · 本地检索：不需要任何 API，开箱即用（按字词重合度找，类似搜索引擎）。
//   · 在线向量：把日记转成 embedding 向量（需要支持 /v1/embeddings 或 Gemini embedContent 的 API），能懂「换了说法」。
//
// 这个文件是「外挂式」的：不改动 journal.js / journal_book.js / chat_ai_prompt.js 等任何原有文件。
// 做法是在发送消息前，先算出「这一轮该带哪几篇」，再让原本的提示词生成函数照常读取（临时把它们当作收藏）。
//
// 【备份】向量直接存在每篇日记自己身上（journal.vec），所以导出 / 导入 / 完整备份 / 存档都会自动带上，
//   日记还原到哪里，它的向量就跟到哪里，不会出现「日记和向量对不上」。
//   向量 API 的地址 / 密钥 / 模型存在 db.journalVectorApi，也会进备份（需要 db.js、storage.js 里各加一个名字，见说明）。
//
// 【自动转向量】在线向量模式下，新日记（自动总结 / 手动生成 / 合并 / 编辑）会在后台自动转成向量。
//   第一次需要你手动点一次「转成向量」（表示你同意把日记送去向量 API），之后才会自动。
(function () {
    'use strict';
    if (window.__journalVectorInit) return;
    window.__journalVectorInit = true;

    /* ============================================================
     * 小工具
     * ============================================================ */
    const $ = (sel, root) => (root || document).querySelector(sel);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const toast = m => { try { if (typeof showToast === 'function') showToast(m); } catch (e) { } };
    const persist = () => { try { return typeof saveData === 'function' ? Promise.resolve(saveData()) : Promise.resolve(); } catch (e) { return Promise.resolve(); } };
    const pad2 = n => String(n).padStart(2, '0');
    const fmtDate = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`; };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const D = 864e5;

    const findChat = (id, type) => {
        if (typeof db === 'undefined' || !db) return null;
        return type === 'group' ? (db.groups || []).find(g => g.id === id) : (db.characters || []).find(c => c.id === id);
    };
    const curChat = () => (typeof currentChatId !== 'undefined' ? findChat(currentChatId, currentChatType) : null);
    const isGroup = () => (typeof currentChatType !== 'undefined' && currentChatType === 'group');
    const tokOf = s => {
        if (typeof countTextTokens === 'function') { try { return countTextTokens(s); } catch (e) { } }
        return Math.ceil((s || '').length * 0.9);
    };

    /* ============================================================
     * 每个聊天自己的设置（保存在 chat.journalMemory，会跟着聊天一起备份）
     * ============================================================ */
    const DEF = { mode: 'diary', engine: 'local', topK: 4, recent: 1, includeFav: true, autoConvert: true, indexedModel: '' };
    const clampInt = (v, a, b, d) => { v = parseInt(v, 10); return Number.isFinite(v) ? Math.min(b, Math.max(a, v)) : d; };
    function cfgOf(chat) {
        const c = Object.assign({}, DEF, (chat && chat.journalMemory) || {});
        c.mode = c.mode === 'vector' ? 'vector' : 'diary';
        c.engine = c.engine === 'api' ? 'api' : 'local';
        c.topK = clampInt(c.topK, 0, 10, DEF.topK);
        c.recent = clampInt(c.recent, 0, 5, DEF.recent);
        c.includeFav = c.includeFav !== false;
        c.autoConvert = c.autoConvert !== false;
        c.indexedModel = String(c.indexedModel || '');
        c.lastIds = Array.isArray(c.lastIds) ? c.lastIds.filter(x => typeof x === 'string').slice(0, 20) : [];
        return c;
    }
    function setCfg(chat, patch) {
        chat.journalMemory = Object.assign({}, cfgOf(chat), patch);
        return persist();
    }
    const validJournals = chat => (chat && Array.isArray(chat.memoryJournals) ? chat.memoryJournals : [])
        .filter(j => j && j.id && typeof j.content === 'string' && j.content.trim());
    const isVectorOn = chat => !!chat && cfgOf(chat).mode === 'vector' && validJournals(chat).length > 0;

    /* ============================================================
     * 全局「向量 API」设置：存在 db.journalVectorApi（跟其他设置一样会进备份）
     * ============================================================ */
    const API_KEY = 'journalVectorApi';
    const DEF_API = { source: 'chat', provider: 'openai', url: '', key: '', model: '' };
    const apiFallback = Object.assign({}, DEF_API);       // db 还没读出来之前的暂存
    const CFG = {
        get api() {
            if (typeof db !== 'undefined' && db) {
                if (!db[API_KEY] || typeof db[API_KEY] !== 'object') db[API_KEY] = Object.assign({}, DEF_API, apiFallback);
                return db[API_KEY];
            }
            return apiFallback;
        }
    };
    // 如果没有更新 db.js，这里补上，让它至少能被保存（备份导出还需要改 storage.js）
    try { if (typeof globalSettingKeys !== 'undefined' && Array.isArray(globalSettingKeys) && !globalSettingKeys.includes(API_KEY)) globalSettingKeys.push(API_KEY); } catch (e) { }

    // 旧版（把设置存在独立小数据库里）的用户：自动搬过来
    let vdb = null;
    try {
        if (window.Dexie) {
            vdb = new Dexie('uwu_journal_vectors');
            vdb.version(1).stores({ vec: '&id, chatId', meta: '&key' });
            vdb.version(2).stores({ vec: null, meta: '&key' });
        }
    } catch (e) { vdb = null; }
    const cfgReady = (async () => {
        try {
            const r = vdb ? await vdb.meta.get('api') : null;
            const v = r && r.value;
            if (v && typeof v === 'object') {
                Object.assign(apiFallback, v);
                const cur = CFG.api;
                if (cur !== apiFallback && !cur.url && !cur.key && !cur.model) { Object.assign(cur, v); persist(); }
            }
        } catch (e) { }
    })();
    let saveApiTimer = null;
    const saveApiCfg = () => { clearTimeout(saveApiTimer); saveApiTimer = setTimeout(() => persist(), 350); };

    /* ---------- 向量 API 预设：把「地址 + 密钥 + 模型」存成一组，切换时一键带出 ---------- */
    const presetsOf = () => { const a = CFG.api; if (!Array.isArray(a.presets)) a.presets = []; return a.presets; };
    const curPreset = () => presetsOf().find(p => p.id === CFG.api.presetId) || null;
    // 选着某个预设时，你改的地址 / 密钥 / 模型会自动同步回这个预设
    function syncPreset() {
        const p = curPreset(), a = CFG.api;
        if (!p) return;
        p.provider = a.provider === 'gemini' ? 'gemini' : 'openai'; p.url = a.url || ''; p.key = a.key || ''; p.model = a.model || '';
    }
    function renderPresets() {
        const sel = document.getElementById('jv-preset');
        if (!sel) return;
        const list = presetsOf(), cur = CFG.api.presetId || '';
        sel.innerHTML = '<option value="">未存为预设（当前手填）</option>' + list.map(p => `<option value="${esc(p.id)}">${esc(p.name)} · ${p.provider === 'gemini' ? 'Gemini' : 'OpenAI 格式'}</option>`).join('');
        sel.value = list.some(p => p.id === cur) ? cur : '';
        const del = document.getElementById('jv-preset-del');
        if (del) del.disabled = !sel.value;
    }
    function applyPreset(id) {
        const a = CFG.api, p = presetsOf().find(x => x.id === id);
        if (!p) { a.presetId = ''; return; }
        a.presetId = p.id; a.source = 'custom';
        a.provider = p.provider === 'gemini' ? 'gemini' : 'openai'; a.url = p.url || ''; a.key = p.key || ''; a.model = p.model || '';
    }
    function savePresetAs() {
        const a = CFG.api;
        if (!a.url && !a.key && !a.model) { toast('先填好地址、密钥和模型，再存为预设'); return; }
        let host = ''; try { host = new URL(a.url).hostname.replace(/^(www|api)\./, ''); } catch (e) { }
        const def = (host || (a.provider === 'gemini' ? 'Gemini' : 'OpenAI')) + (a.model ? ' ' + a.model : '');
        const name = window.prompt('给这个预设起个名字：', def.slice(0, 30));
        if (name === null) return;
        const p = { id: 'p' + Date.now().toString(36), name: (name.trim() || def).slice(0, 30), provider: a.provider === 'gemini' ? 'gemini' : 'openai', url: a.url || '', key: a.key || '', model: a.model || '' };
        presetsOf().push(p); a.presetId = p.id; saveApiCfg(); toast('已存为预设');
    }
    function deleteCurPreset() {
        const p = curPreset();
        if (!p) return;
        if (!window.confirm(`删除预设「${p.name}」？（当前填的内容会保留，只是不再属于任何预设）`)) return;
        CFG.api.presets = presetsOf().filter(x => x.id !== p.id); CFG.api.presetId = ''; saveApiCfg();
    }

    /* ============================================================
     * 向量的存放格式（跟着日记走，进备份）
     *   journal.vec = { m: 'provider:model', h: 内容哈希, d: 维度, q: [ { s: 缩放, b: base64(int8) } … ] }
     * 为了让备份文件不要太大，向量压成 int8（体积约为 float32 的 1/4，检索结果几乎没有差别）。
     * ============================================================ */
    const b64enc = u8 => { let s = ''; for (let i = 0; i < u8.length; i += 0x8000) s += String.fromCharCode.apply(null, u8.subarray(i, i + 0x8000)); return btoa(s); };
    const b64dec = str => { const bin = atob(str), u8 = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u8[i] = bin.charCodeAt(i); return u8; };
    function packVec(f32) {
        let mx = 0;
        for (let i = 0; i < f32.length; i++) { const a = Math.abs(f32[i]); if (a > mx) mx = a; }
        const s = mx > 0 ? 127 / mx : 1, q = new Int8Array(f32.length);
        for (let i = 0; i < f32.length; i++) q[i] = Math.round(f32[i] * s);
        return { s: +(1 / s).toPrecision(7), b: b64enc(new Uint8Array(q.buffer)) };
    }
    function unpackVec(p) {
        const u8 = b64dec(p.b), q = new Int8Array(u8.buffer, u8.byteOffset, u8.length), f = new Float32Array(q.length);
        for (let i = 0; i < q.length; i++) f[i] = q[i] * p.s;
        return f;
    }
    const decoded = new WeakMap();      // vec 对象 -> 解码后的 Float32Array[]（只在内存里缓存）
    function vecsOf(j) {
        const v = j && j.vec;
        if (!v || !Array.isArray(v.q) || !v.q.length) return null;
        let d = decoded.get(v);
        if (!d) { try { d = v.q.map(unpackVec); } catch (e) { return null; } decoded.set(v, d); }
        return d;
    }

    /* ============================================================
     * 文字处理：日期、切块、哈希
     * ============================================================ */
    const jText = j => `${j.title || ''}\n${(j.content || '').trim()}`.trim();
    function hashStr(s) {
        let h1 = 5381, h2 = 52711;
        for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = ((h1 << 5) + h1) ^ c; h2 = ((h2 << 5) + h2) ^ c; h2 = (h2 * 33) | 0; }
        return (h1 >>> 0).toString(36) + (h2 >>> 0).toString(36) + s.length.toString(36);
    }
    function chunkText(s, size, overlap, maxChunks) {
        if (s.length <= size) return [s];
        const out = [];
        for (let i = 0; i < s.length && out.length < maxChunks; i += size - overlap) {
            out.push(s.slice(i, i + size));
            if (i + size >= s.length) break;
        }
        return out;
    }
    const cleanMsg = m => {
        let t = typeof m.content === 'string' ? m.content : '';
        t = t.replace(/<[^>]+>/g, ' ').replace(/^\s*\[[^\]：:]{0,40}?的消息[：:]\s*/, '').replace(/\]\s*$/, '').replace(/\s+/g, ' ').trim();
        return t.slice(0, 300);
    };
    function buildQuery(chat) {
        const h = Array.isArray(chat.history) ? chat.history : [];
        const out = [];
        for (let i = h.length - 1; i >= 0 && out.length < 4; i--) {
            const m = h[i];
            if (!m || m.isContextDisabled || (m.role !== 'user' && m.role !== 'assistant')) continue;
            const t = cleanMsg(m);
            if (t) out.push(t);
        }
        return { text: out.join('\n').slice(0, 700), recent: out.slice(0, 2).join(' ') };
    }

    /* ============================================================
     * 日记的「时间」：用它覆盖的聊天时间段，而不是生成日记的那一刻
     * ============================================================ */
    function intervalMap(chat, journals) {
        const ts = new Map();
        (Array.isArray(chat.history) ? chat.history : []).forEach(m => { if (m && m.id && m.timestamp) ts.set(m.id, m.timestamp); });
        const info = new Map();
        journals.forEach(j => {
            let a = ts.get(j.startMessageId), b = ts.get(j.endMessageId);
            const c = j.createdAt || 0;
            if (!a && !b) { a = b = c; } else { a = a || b; b = b || a; }
            if (b < a) { const t = a; a = b; b = t; }
            info.set(j.id, { start: a, end: b });
        });
        return info;
    }

    /* 听得懂「昨天 / 上周 / 三天前 / 去年…」，命中时给对应时期的日记加分 */
    function cnNum(s) {
        if (/^\d+$/.test(s)) return +s;
        const m = { 一: 1, 二: 2, 两: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8, 九: 9 };
        if (s === '十') return 10;
        if (s.includes('十')) { const [a, b] = s.split('十'); return (a ? m[a] || 0 : 1) * 10 + (b ? m[b] || 0 : 0); }
        return m[s] || 0;
    }
    function parseTimeHint(text, ref) {
        if (!text) return null;
        ref = ref || new Date();
        const t = String(text);
        const d0 = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate()).getTime();
        const W = (a, b, label, soft) => ({ from: a, to: b, label, soft: !!soft });
        let m;
        if (/前天|前日/.test(t)) return W(d0 - 2 * D, d0 - D - 1, '前天');
        if (/昨天|昨日|昨晚|昨夜/.test(t)) return W(d0 - D, d0 - 1, '昨天');
        if ((m = t.match(/([0-9一二两三四五六七八九十]+)\s*(?:天|日)(?:之)?前/))) {
            const n = cnNum(m[1]);
            if (n > 0 && n < 400) return W(d0 - (n + 1) * D, d0 - (n - 1) * D - 1, `${n}天前`);
        }
        if ((m = t.match(/([0-9一二两三四五六七八九十]+)\s*(?:周|週|个星期|個星期|星期|礼拜|禮拜)(?:之)?前/))) {
            const n = cnNum(m[1]);
            if (n > 0 && n < 100) return W(d0 - (n * 7 + 3) * D, d0 - (n * 7 - 3) * D - 1, `${n}周前`);
        }
        if ((m = t.match(/([0-9一二两三四五六七八九十]+)\s*(?:个月|個月|月)(?:之)?前/))) {
            const n = cnNum(m[1]);
            if (n > 0 && n < 60) return W(d0 - (n * 30 + 10) * D, d0 - (n * 30 - 10) * D - 1, `${n}个月前`);
        }
        const dow = (ref.getDay() + 6) % 7, mon = d0 - dow * D;
        if (/上(?:个|個)?(?:周|週|星期|礼拜|禮拜)/.test(t)) return W(mon - 7 * D, mon - 1, '上周');
        if (/(?:这|這|本)(?:个|個)?(?:周|週|星期|礼拜|禮拜)/.test(t)) return W(mon, mon + 7 * D - 1, '这周');
        const y = ref.getFullYear(), mo = ref.getMonth();
        if (/上(?:个|個)?月/.test(t)) return W(new Date(y, mo - 1, 1).getTime(), new Date(y, mo, 1).getTime() - 1, '上个月');
        if (/(?:这|這|本)(?:个|個)?月/.test(t)) return W(new Date(y, mo, 1).getTime(), new Date(y, mo + 1, 1).getTime() - 1, '这个月');
        if (/前年/.test(t)) return W(new Date(y - 2, 0, 1).getTime(), new Date(y - 1, 0, 1).getTime() - 1, '前年');
        if (/去年/.test(t)) return W(new Date(y - 1, 0, 1).getTime(), new Date(y, 0, 1).getTime() - 1, '去年');
        // 「今天 / 最近」太口语（比如「猫咪最近生病了」），只轻微加分，不会单靠它把日记拉进来；真正的「最近」已由「固定带入最近 N 篇」负责
        if (/今天|今日|今早|今晚|刚才|刚刚|剛才|剛剛/.test(t)) return W(d0, d0 + D - 1, '今天', true);
        if (/最近|这几天|這幾天|前几天|前幾天|这两天|這兩天|近来|近來/.test(t)) return W(d0 - 7 * D, d0 + D - 1, '最近', true);
        return null;
    }

    /* ============================================================
     * 引擎 A：本地检索（BM25：中文双字词 + 英文单词，免 API）
     * ============================================================ */
    const STOP = new Set('的了是我你他她它们这那就也都和与吗呢吧啊嘛哦呀么着过在有不很还又被把给让对从到说看想要会能可以'.split(''));
    function tokenize(s) {
        const out = new Map();
        const add = (t, n) => out.set(t, (out.get(t) || 0) + n);
        const re = /[\u3400-\u9fff]+|[a-z0-9]+/g;
        const str = String(s || '').toLowerCase();
        let m;
        while ((m = re.exec(str))) {
            const w = m[0];
            if (/^[a-z0-9]+$/.test(w)) { if (w.length >= 2) add(w, 1); continue; }
            for (let i = 0; i < w.length; i++) {
                const a = w[i];
                if (!STOP.has(a)) add('·' + a, 1);                       // 单字（权重低）
                if (i < w.length - 1) { const b = w[i + 1]; if (!(STOP.has(a) && STOP.has(b))) add(a + b, 1); }   // 双字词
            }
        }
        return out;
    }
    function scoreLocal(query, docs) {
        const res = new Map();
        const qt = tokenize(query);
        if (!qt.size || !docs.length) return res;
        const N = docs.length;
        const dts = docs.map(d => tokenize(d.title + ' ' + d.title + ' ' + d.text));
        const df = new Map();
        dts.forEach(m => m.forEach((_, t) => df.set(t, (df.get(t) || 0) + 1)));
        const dl = dts.map(m => { let s = 0; m.forEach(v => { s += v; }); return s; });
        const avg = (dl.reduce((a, b) => a + b, 0) / N) || 1;
        const k1 = 1.4, b = 0.75;
        let max = 0;
        docs.forEach((d, i) => {
            let sc = 0;
            const m = dts[i];
            qt.forEach((qtf, t) => {
                const f = m.get(t);
                if (!f) return;
                const n = df.get(t);
                const idf = Math.log(1 + (N - n + 0.5) / (n + 0.5));
                sc += (t[0] === '·' ? 0.35 : 1) * idf * (f * (k1 + 1)) / (f + k1 * (1 - b + b * dl[i] / avg)) * (1 + Math.log(qtf));
            });
            res.set(d.id, sc);
            if (sc > max) max = sc;
        });
        if (max < 0.6) return new Map();                 // 几乎没有字词重合：宁可不带
        res.forEach((v, k) => res.set(k, v / max));
        return res;
    }

    /* ============================================================
     * 引擎 B：在线向量（embedding API）
     * ============================================================ */
    function apiCfg() {
        const a = CFG.api;
        const base = (typeof db !== 'undefined' && db && db.apiSettings) || {};
        const useChat = a.source !== 'custom';
        const url = String((useChat ? base.url : a.url) || '').trim().replace(/\/+$/, '');
        const rawKey = String((useChat ? base.key : a.key) || '').trim();
        const key = typeof getRandomValue === 'function' ? getRandomValue(rawKey) : rawKey;
        const provider = (useChat ? base.provider : a.provider) === 'gemini' ? 'gemini' : 'openai';
        return { url, key, provider, model: String(a.model || '').trim(), useChat };
    }
    const GEMINI_DIMS = 768;      // Gemini 默认 3072 维，备份会很大；768 维是官方推荐的档位之一，足够用
const modelKey = c => `${c.provider}:${c.model}${c.provider === 'gemini' ? '@' + GEMINI_DIMS : ''}`;
    const openAiBase = url => url.replace(/\/chat\/completions$/, '').replace(/\/embeddings$/, '').replace(/\/+$/, '');

    async function fetchJson(endpoint, init, ms) {
        const ac = new AbortController();
        const timer = setTimeout(() => ac.abort(), ms || 30000);
        try {
            const r = await fetch(endpoint, Object.assign({}, init, { signal: ac.signal }));
            const txt = await r.text();
            if (!r.ok) throw new Error(`HTTP ${r.status} ${txt.slice(0, 160)}`);
            try { return JSON.parse(txt); } catch (e) { throw new Error('返回的不是 JSON：' + txt.slice(0, 80)); }
        } catch (e) {
            if (e && e.name === 'AbortError') throw new Error('请求超时');
            throw e;
        } finally { clearTimeout(timer); }
    }
    function normalize(arr) {
        const v = Float32Array.from(arr);
        let s = 0;
        for (let i = 0; i < v.length; i++) s += v[i] * v[i];
        s = Math.sqrt(s) || 1;
        for (let i = 0; i < v.length; i++) v[i] /= s;
        return v;
    }
    const RETRY_BASE = (typeof window.__JV_RETRY_MS === 'number') ? window.__JV_RETRY_MS : 1500;
    async function embedBatch(texts, ms, kind, retries) {
        let lastErr;
        for (let i = 0; i <= (retries || 0); i++) {
            try { return await embedBatchOnce(texts, ms, kind); }
            catch (e) {
                lastErr = e;
                if (i < (retries || 0) && /HTTP (429|5\d\d)/.test(String(e && e.message))) await sleep(RETRY_BASE * (i + 1)); else break;     // 限流 / 服务器忙：等一下再试
            }
        }
        throw lastErr;
    }
    async function embedBatchOnce(texts, ms, kind) {
        const c = apiCfg();
        if (!c.url || !c.key) throw new Error('还没有填写向量 API 的地址或密钥');
        if (!c.model) throw new Error('还没有填写向量模型名称');
        let vecs;
        if (c.provider === 'gemini') {
            const j = await fetchJson(`${c.url}/v1beta/models/${c.model}:batchEmbedContents?key=${encodeURIComponent(c.key)}`, {
                method: 'POST', headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ requests: texts.map(t => ({ model: `models/${c.model}`, content: { parts: [{ text: t }] }, taskType: kind === 'query' ? 'RETRIEVAL_QUERY' : 'RETRIEVAL_DOCUMENT', outputDimensionality: GEMINI_DIMS })) })
            }, ms);
            vecs = (j.embeddings || []).map(e => e && e.values);
        } else {
            const j = await fetchJson(`${openAiBase(c.url).endsWith('/v1') ? openAiBase(c.url) : openAiBase(c.url) + '/v1'}/embeddings`, {
                method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${c.key}` },
                body: JSON.stringify({ model: c.model, input: texts })
            }, ms);
            vecs = (j.data || []).slice().sort((a, b) => (a.index || 0) - (b.index || 0)).map(d => d && d.embedding);
        }
        if (vecs.length !== texts.length || vecs.some(v => !Array.isArray(v) || !v.length)) {
            throw new Error('这个 API 没有返回向量（可能不支持 embedding，或模型名不对）');
        }
        return vecs.map(normalize);
    }
    async function detectModels() {
        const c = apiCfg();
        if (!c.url || !c.key) throw new Error('请先填写地址和密钥');
        let j;
        if (c.provider === 'gemini') {
            j = await fetchJson(`${c.url}/v1beta/models?key=${encodeURIComponent(c.key)}`, { method: 'GET' }, 15000);
        } else {
            const b = openAiBase(c.url);
            j = await fetchJson(`${b.endsWith('/v1') ? b : b + '/v1'}/models`, { method: 'GET', headers: { Authorization: `Bearer ${c.key}` } }, 15000);
        }
        const all = (j.data || j.models || []).map(m => String(m.id || m.name || '').replace(/^models\//, '')).filter(Boolean);
        return { all, embed: all.filter(id => /embed|bge|m3e|gte|e5-|jina|nomic|voyage/i.test(id)) };
    }

    /* ---------- 日记 → 向量 ---------- */
    const EMB_CHUNK = 480, EMB_OVERLAP = 60, EMB_MAX_CHUNKS = 16, EMB_BATCH = 8;     // 480 字左右，兼容只吃 512 token 的向量模型
    const embedTextOf = (j, info) => `【${fmtDate(info.end)}】${jText(j)}`;
    const hashOf = (j, info, mk) => hashStr(embedTextOf(j, info) + '|' + mk);
    const isFresh = (j, info, mk) => !!(j && j.vec && j.vec.m === mk && j.vec.h === hashOf(j, info, mk) && Array.isArray(j.vec.q) && j.vec.q.length);

    async function syncIndex(chat, opt) {
        opt = opt || {};
        const c = apiCfg(), mk = modelKey(c);
        const journals = validJournals(chat);
        const info = intervalMap(chat, journals);

        let todo = journals.filter(j => opt.force || !isFresh(j, info.get(j.id), mk));
        todo.sort((a, b) => info.get(b.id).end - info.get(a.id).end);          // 新的优先
        if (opt.limit) todo = todo.slice(0, opt.limit);
        if (!todo.length) { if (opt.onProgress) opt.onProgress(0, 0); return { done: 0, total: 0 }; }

        const flat = [];
        todo.forEach(j => {
            const txt = embedTextOf(j, info.get(j.id));
            chunkText(txt, EMB_CHUNK, EMB_OVERLAP, EMB_MAX_CHUNKS).forEach((t, i) => flat.push({ j, i, t }));
        });
        const got = new Map();     // jid -> vecs[]
        const need = new Map();    // jid -> 还需要几块
        flat.forEach(f => need.set(f.j.id, (need.get(f.j.id) || 0) + 1));
        let done = 0, dirty = false;
        try {
            for (let k = 0; k < flat.length; k += EMB_BATCH) {
                const part = flat.slice(k, k + EMB_BATCH);
                const vecs = await embedBatch(part.map(p => p.t), 45000, 'doc', 2);
                part.forEach((p, idx) => {
                    const id = p.j.id;
                    if (!got.has(id)) got.set(id, []);
                    got.get(id)[p.i] = vecs[idx];
                    need.set(id, need.get(id) - 1);
                    if (need.get(id) === 0) {
                        const list = got.get(id).filter(Boolean);
                        p.j.vec = { m: mk, h: hashOf(p.j, info.get(id), mk), d: list[0].length, q: list.map(packVec) };
                        decoded.set(p.j.vec, list.map(v => Float32Array.from(v)));
                        done++; dirty = true;
                    }
                });
                if (opt.onProgress) opt.onProgress(done, todo.length);
            }
        } finally {
            if (dirty) await persist();            // 就算中途失败，已转好的部分也先存起来
        }
        return { done, total: todo.length };
    }
    const running = new Map();
    function syncOnce(chat, opt) {
        if (running.has(chat.id)) return running.get(chat.id);
        const p = syncIndex(chat, opt).finally(() => running.delete(chat.id));
        running.set(chat.id, p);
        return p;
    }
    async function clearIndex(chat) {
        let n = 0;
        (chat.memoryJournals || []).forEach(j => { if (j && j.vec) { delete j.vec; n++; } });
        if (n) await persist();
        return n;
    }
    function indexStatus(chat) {
        const c = apiCfg(), mk = modelKey(c);
        const journals = validJournals(chat);
        const info = intervalMap(chat, journals);
        let ok = 0, dim = 0, other = 0;
        const fresh = new Set();
        journals.forEach(j => {
            if (isFresh(j, info.get(j.id), mk)) { ok++; fresh.add(j.id); dim = j.vec.d || dim; }
            else if (j.vec && j.vec.m !== mk) other++;
        });
        return { total: journals.length, ok, fresh, dim, mk, other, configured: !!(c.url && c.key && c.model) };
    }
    const dot = (a, b) => { let s = 0; const n = Math.min(a.length, b.length); for (let i = 0; i < n; i++) s += a[i] * b[i]; return s; };

    const qvCache = new Map();      // 查询句 -> 向量（重新生成回复时同一句话不用再调 API）
    async function queryVec(text, mk) {
        const key = mk + '|' + text;
        if (qvCache.has(key)) return qvCache.get(key);
        const [v] = await embedBatch([text], 6000, 'query', 0);
        qvCache.set(key, v);
        if (qvCache.size > 30) qvCache.delete(qvCache.keys().next().value);
        return v;
    }
    async function scoreApi(chat, qText, pool) {
        const c = apiCfg(), mk = modelKey(c);
        const all = validJournals(chat);
        if (!all.some(j => j.vec && j.vec.m === mk)) throw new Error('日记还没有转成向量（请在面板里点「转成向量」）');
        const qv = await queryVec(qText, mk);
        const res = new Map();
        pool.forEach(j => {
            if (!j.vec || j.vec.m !== mk) return;
            const vs = vecsOf(j);
            if (!vs || vs[0].length !== qv.length) return;
            let best = -1;
            vs.forEach(v => { const s = dot(qv, v); if (s > best) best = s; });
            res.set(j.id, best);
        });
        return res;
    }

    /* ============================================================
     * 选出「这一轮」要带入的日记
     *   = 收藏（可选） + 最近 N 篇 + 与当前话题最相关的 K 篇（再叠加「昨天 / 上周」这类时间线索）
     * ============================================================ */
    const LAST = new Map();      // chatId -> 上一次的选择结果
    // 第一步：算出「固定要带的」和「候选池」
    function planSelection(chat, opt) {
        opt = opt || {};
        const cfg = cfgOf(chat);
        const journals = validJournals(chat);
        const info = intervalMap(chat, journals);
        const forced = new Map();
        if (!opt.noForced) {
            if (cfg.includeFav) journals.filter(j => j.isFavorited).forEach(j => forced.set(j.id, 'fav'));
            [...journals].sort((a, b) => info.get(b.id).end - info.get(a.id).end).slice(0, cfg.recent)
                .forEach(j => { if (!forced.has(j.id)) forced.set(j.id, 'recent'); });
        }
        const q = opt.query != null ? { text: String(opt.query), recent: String(opt.query) } : buildQuery(chat);
        const pool = journals.filter(j => !forced.has(j.id));
        const K = opt.k != null ? opt.k : cfg.topK;
        const out = { engine: cfg.engine, usedEngine: cfg.engine, error: null, query: q.text, hint: null, at: Date.now(), scale: 'rel', picked: [] };
        return { cfg, journals, info, forced, q, pool, K, out };
    }
    const localScores = ctx => scoreLocal(ctx.q.text, ctx.pool.map(j => ({ id: j.id, title: j.title || '', text: (j.content || '') })));
    // 第二步：拿到相关度分数后，挑出最终要带的日记（纯同步）
    function finishSelection(ctx, scores) {
        const { journals, info, forced, q, pool, K, out } = ctx;
        // 时间线索：只看最新的两条消息里有没有「昨天 / 上周…」
        const hint = parseTimeHint(q.recent);
        const bonus = new Map();
        if (hint) {
            pool.forEach(j => { const iv = info.get(j.id); if (iv.end >= hint.from && iv.start <= hint.to) bonus.set(j.id, hint.soft ? 0.04 : 0.3); });
            if (bonus.size && !hint.soft) out.hint = hint.label;
        }
        let topScore = 0;
        scores.forEach(v => { if (v > topScore) topScore = v; });
        const cand = [];
        pool.forEach(j => {
            const s = scores.get(j.id) || 0, b = bonus.get(j.id) || 0;
            const passRel = out.scale === 'cos' ? (s > 0.05 && s >= topScore * 0.5) : (s >= 0.15);
            const timeOnly = !passRel && b >= 0.3;       // 只有明确的时间线索（昨天、上周…）才能单靠时间入选
            if (!(passRel || timeOnly)) return;
            cand.push({ j, base: s, total: s + b, tag: passRel ? 'match' : 'time', timeHit: b >= 0.3 });
        });
        cand.sort((a, b) => b.total - a.total);
        const picked = K > 0 ? cand.slice(0, K) : [];
        journals.forEach(j => { if (forced.has(j.id)) picked.push({ j, base: 0, total: 0, tag: forced.get(j.id) }); });
        picked.sort((a, b) => info.get(a.j.id).end - info.get(b.j.id).end);
        out.picked = picked.map(p => ({ id: p.j.id, title: p.j.title || '（无标题）', date: info.get(p.j.id).end, tag: p.tag, score: p.base, timeHit: p.timeHit, snippet: (p.j.content || '').replace(/\s+/g, ' ').slice(0, 70) }));
        out.ids = new Set(picked.map(p => p.j.id));
        return out;
    }
    async function select(chat, opt) {
        const ctx = planSelection(chat, opt);
        const { cfg, q, pool, K, out } = ctx;
        let scores = new Map();
        if (q.text && pool.length && K > 0) {
            if (cfg.engine === 'api') {
                try { await cfgReady; scores = await scoreApi(chat, q.text, pool); out.scale = 'cos'; }
                catch (e) { out.error = (e && e.message) || String(e); out.usedEngine = 'local'; scores = new Map(); }
            }
            if (out.usedEngine === 'local') { scores = localScores(ctx); out.scale = 'rel'; }
        }
        return finishSelection(ctx, scores);
    }
    // 同步「预览」：给不能 await 的地方用（Token 占比、提示词生成、面板估算）。
    //   本地检索：用当前聊天内容实时算，结果和真正回复时一样；
    //   在线向量：沿用上一次回复实际用的结果（还没回复过就只有固定带的那些）。
    function previewSelection(chat) {
        const cfg = cfgOf(chat);
        if (cfg.engine === 'api') {
            const last = LAST.get(chat.id);
            if (last && last.ids) return last;
            const ctx = planSelection(chat, {});
            const out = finishSelection(ctx, new Map());
            // 重启后还没回复过：用「上一次回复找回的那几篇」当参考（它们还在的话）
            (cfg.lastIds || []).forEach(id => {
                const j = ctx.journals.find(x => x.id === id);
                if (!j || out.ids.has(id) || out.picked.filter(p => p.tag === 'match' || p.tag === 'time').length >= cfg.topK) return;
                out.ids.add(id);
                out.picked.push({ id, title: j.title || '（无标题）', date: ctx.info.get(id).end, tag: 'match', score: 0, snippet: '' });
            });
            out.fromSaved = out.picked.some(p => p.tag === 'match');
            return out;
        }
        const ctx = planSelection(chat, {});
        let scores = new Map();
        if (ctx.q.text && ctx.pool.length && ctx.K > 0) scores = localScores(ctx);
        return finishSelection(ctx, scores);
    }
    function forcedIdsSync(chat) {
        const cfg = cfgOf(chat), journals = validJournals(chat), info = intervalMap(chat, journals), ids = new Set();
        if (cfg.includeFav) journals.filter(j => j.isFavorited).forEach(j => ids.add(j.id));
        [...journals].sort((a, b) => info.get(b.id).end - info.get(a.id).end).slice(0, cfg.recent).forEach(j => ids.add(j.id));
        return ids;
    }

    /* ============================================================
     * 接入对话：不改原文件，只在外面包一层
     * ============================================================ */
    let lastWarn = 0;
    /* ---------- 自动转向量（后台） ---------- */
    let acBusy = false, acBackoff = 0, acTimer = null, lastAutoToast = 0, lastAutoWarn = 0;
    function autoOK(chat) {
        const c = cfgOf(chat), a = apiCfg();
        return c.mode === 'vector' && c.engine === 'api' && c.autoConvert && !!c.indexedModel && c.indexedModel === modelKey(a) && !!(a.url && a.key && a.model);
    }
    function autoConvertSoon(ms) { clearTimeout(acTimer); acTimer = setTimeout(autoConvertAll, ms == null ? 1200 : ms); }
    async function autoConvertAll() {
        if (acBusy || Date.now() < acBackoff) return;
        if (typeof db === 'undefined' || !db) return;
        acBusy = true;
        let changed = false;
        try {
            for (const chat of [...(db.characters || []), ...(db.groups || [])]) {
                if (!autoOK(chat)) continue;
                const st = indexStatus(chat);
                if (st.ok >= st.total) continue;
                try {
                    const r = await syncOnce(chat, { limit: 30 });
                    if (r && r.done) {
                        changed = true;
                        if (Date.now() - lastAutoToast > 20000) { lastAutoToast = Date.now(); toast(`新日记已自动转成向量（${r.done} 篇）`); }
                    }
                } catch (e) {
                    acBackoff = Date.now() + 5 * 60 * 1000;                 // 失败了就歇 5 分钟，别一直敲 API
                    if (Date.now() - lastAutoWarn > 10 * 60 * 1000) { lastAutoWarn = Date.now(); toast('自动转向量失败，稍后会再试'); }
                    console.warn('[journal_vector] 自动转向量失败：', e);
                    break;
                }
            }
        } finally { acBusy = false; }
        if (changed) { try { decorateCards(); if (UI.el && UI.el.classList.contains('open')) update(); } catch (e) { } }
    }

    async function prepare(chat) {
        const sel = await select(chat, {});
        LAST.set(chat.id, sel);
        try {                                         // 记下这次找回了哪几篇（随下一次保存一起存，不额外触发保存）
            const ids = sel.picked.filter(p => p.tag === 'match' || p.tag === 'time').map(p => p.id);
            if (chat.journalMemory && JSON.stringify(chat.journalMemory.lastIds || []) !== JSON.stringify(ids)) chat.journalMemory.lastIds = ids;
        } catch (e) { }
        autoConvertSoon(2500);                       // 顺手看看有没有改过 / 新增、还没转的日记（后台做，不耽误回复）
        if (sel.error && Date.now() - lastWarn > 10 * 60 * 1000) {
            lastWarn = Date.now();
            toast('向量服务暂时不可用，这次已改用本地检索');
            console.warn('[journal_vector] 在线向量失败，已改用本地检索：', sel.error);
        }
        return sel;
    }
    // 同步地「临时」把选中的日记当作收藏，让原来的提示词函数照常读取；用完立刻还原，所以不会改动你的数据。
    function withSelection(chat, fn) {
        if (!isVectorOn(chat)) return fn();
        const js = chat.memoryJournals;
        const ids = previewSelection(chat).ids;
        const saved = js.map(j => (j && Object.prototype.hasOwnProperty.call(j, 'isFavorited')) ? { has: true, v: j.isFavorited } : { has: false });
        try {
            js.forEach(j => { if (j) j.isFavorited = ids.has(j.id); });
            return fn();
        } finally {
            js.forEach((j, i) => { if (!j) return; if (saved[i].has) j.isFavorited = saved[i].v; else delete j.isFavorited; });
        }
    }
    function wrapSync(name, chatOf) {
        const orig = window[name];
        if (typeof orig !== 'function' || orig.__jv) return;
        const w = function () {
            let chat = null;
            try { chat = chatOf.apply(null, arguments); } catch (e) { }
            return withSelection(chat, () => orig.apply(this, arguments));
        };
        w.__jv = true;
        window[name] = w;
    }
    function hookAll() {
        wrapSync('generatePrivateSystemPrompt', a => a);
        wrapSync('generateGroupSystemPrompt', a => a);
        wrapSync('calculateTokenBreakdown', (id, type) => findChat(id, type || 'private'));
        const og = window.generateJournal;                // 自动总结 / 手动生成日记都会走这里
        if (typeof og === 'function' && !og.__jv) {
            const w = async function () {
                const r = await og.apply(this, arguments);
                try { autoConvertSoon(800); } catch (e) { }
                return r;
            };
            w.__jv = true;
            window.generateJournal = w;
        }
        const orig = window.getAiReply;
        if (typeof orig === 'function' && !orig.__jv) {
            const w = async function (chatId, chatType, isBackground) {
                try {
                    const busy = typeof isGenerating !== 'undefined' && isGenerating && !isBackground;
                    const chat = findChat(chatId, chatType);
                    if (!busy && isVectorOn(chat)) await prepare(chat);
                } catch (e) { console.warn('[journal_vector] 检索失败，沿用收藏日记：', e); }
                return orig.apply(this, arguments);
            };
            w.__jv = true;
            window.getAiReply = w;
        }
        const origRender = window.renderJournalList;
        if (typeof origRender === 'function' && !origRender.__jv) {
            const w = function () {
                const r = origRender.apply(this, arguments);
                try { decorateCards(); refreshButton(); autoConvertSoon(1500); } catch (e) { }
                return r;
            };
            w.__jv = true;
            window.renderJournalList = w;
        }
    }

    /* ============================================================
     * 界面
     * ============================================================ */
    const ICON = {
        net: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="24" height="24"><circle cx="6" cy="7" r="2"/><circle cx="18" cy="6" r="2"/><circle cx="12" cy="18" r="2"/><path d="M7.8 8.2l3 7.8M16.5 7.8l-3.5 8.4M8 7h8"/></svg>',
        book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5C6.5 4 9.5 4 12 5.5c2.5-1.5 5.5-1.5 8 0V19c-2.5-1.5-5.5-1.5-8 0-2.5-1.5-5.5-1.5-8 0z"/><path d="M12 5.5V19"/></svg>',
        spark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9z"/><path d="M18.5 15.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/></svg>',
        x: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>',
        search: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="11" cy="11" r="6.5"/><path d="M16 16l4 4"/></svg>'
    };
    const TAGS = { fav: '收藏', recent: '最近', match: '相关', time: '时间' };
    const UI = { el: null, busy: false, closing: false };

    function refreshButton() {
        const b = $('#journal-vector-btn');
        if (!b) return;
        const chat = curChat();
        const on = !!chat && cfgOf(chat).mode === 'vector';
        b.classList.toggle('jv-on', on);
        b.title = on ? '记忆模式：向量' : '记忆模式：日记';
    }
    function ensureButton() {
        const screen = document.getElementById('memory-journal-screen');
        if (!screen) return;
        const header = screen.querySelector('.app-header');
        if (!header) return;
        let b = document.getElementById('journal-vector-btn');
        if (!b) {
            b = document.createElement('button');
            b.className = 'action-btn';
            b.id = 'journal-vector-btn';
            b.innerHTML = ICON.net;
            b.setAttribute('aria-label', '记忆模式');
            b.addEventListener('click', e => { e.stopPropagation(); openPanel(); });
        }
        // 放在返回键旁边：右边的按钮已经很多，手机上会压到标题
        const back = header.querySelector('.back-btn');
        if (b.parentNode !== header || (back && b.previousElementSibling !== back)) {
            if (back && back.nextSibling) header.insertBefore(b, back.nextSibling); else header.appendChild(b);
        }
        refreshButton();
    }

    async function decorateCards() {
        const container = document.getElementById('journal-list-container');
        const chat = curChat();
        if (!container || !chat) return;
        container.querySelectorAll('.jv-badge').forEach(e => e.remove());
        const cfg = cfgOf(chat);
        if (cfg.mode !== 'vector' || cfg.engine !== 'api') return;
        const st = await indexStatus(chat);
        container.querySelectorAll('.journal-card[data-id]').forEach(card => {
            const foot = card.querySelector('.journal-card-footer');
            if (!foot || foot.querySelector('.jv-badge')) return;
            const ok = st.fresh.has(card.dataset.id);
            const span = document.createElement('span');
            span.className = 'jv-badge' + (ok ? ' ok' : '');
            span.textContent = ok ? '✦ 已向量化' : '待转换';
            foot.insertBefore(span, foot.lastElementChild);
        });
    }

    const SKELETON = `
<div class="jv-sheet" role="dialog" aria-modal="true" aria-label="记忆模式">
  <div class="jv-grab"></div>
  <header class="jv-head">
    <div class="jv-head-t"><h2>记忆模式</h2><p id="jv-sub"></p></div>
    <button class="jv-x" data-act="close" aria-label="关闭">${ICON.x}</button>
  </header>
  <div class="jv-body">
    <div class="jv-modes">
      <button class="jv-mode" data-act="mode" data-v="diary">
        <span class="jv-mode-ic">${ICON.book}</span>
        <b>日记模式</b>
        <small id="jv-m-diary">只带你打了 ⭐ 的日记。你收藏哪几篇，TA 就只记得哪几篇。</small>
      </button>
      <button class="jv-mode" data-act="mode" data-v="vector">
        <span class="jv-mode-ic">${ICON.spark}</span>
        <b>向量模式</b>
        <small>每次回复前，自动从所有日记里挑出和当前话题最有关的几篇带上，不用一篇篇手动收藏。</small>
      </button>
    </div>

    <div id="jv-vec" class="jv-vec">
      <div class="jv-stats">
        <div class="jv-stat"><em id="jv-s-all">-</em><span>全部日记</span></div>
        <div class="jv-stat"><em id="jv-s-diary">-</em><span>日记模式 每次</span></div>
        <div class="jv-stat jv-stat-hl"><em id="jv-s-vec">-</em><span>向量模式 每次</span></div>
      </div>
      <p class="jv-cap" id="jv-cap">数字是「每次回复会带进去的日记大概多少 token」（估算），越少越省。</p>
      <p class="jv-tip" id="jv-tip" hidden></p>
      <section class="jv-card">
        <h3>用哪种方式挑日记</h3>
        <div class="jv-seg">
          <button data-act="engine" data-v="local">本地检索</button>
          <button data-act="engine" data-v="api">在线向量</button>
        </div>
        <p class="jv-hint" id="jv-engine-hint"></p>
      </section>

      <section class="jv-card" id="jv-index-card">
        <h3>日记 → 向量</h3>
        <div class="jv-prog"><i id="jv-bar"></i></div>
        <div class="jv-prog-t"><span id="jv-idx-t">-</span><span id="jv-idx-m"></span></div>
        <div class="jv-btns">
          <button class="jv-btn jv-primary" data-act="convert" id="jv-convert">转成向量</button>
          <button class="jv-btn" data-act="rebuild">全部重建</button>
        </div>
        <p class="jv-msg" id="jv-idx-msg" hidden></p>
        <div class="jv-row jv-row-in"><div><b>新日记自动转向量</b><small id="jv-auto-hint">自动总结或手动生成日记后，在后台自动转成向量。</small></div>
          <button class="jv-sw" data-act="auto" id="jv-auto" aria-label="新日记自动转向量"><i></i></button></div>
      </section>

      <details class="jv-card jv-fold" id="jv-api-card">
        <summary>向量 API 设置 <span id="jv-api-sum"></span></summary>
        <div class="jv-fold-in">
          <div class="jv-seg jv-seg-s">
            <button data-act="src" data-v="chat">同聊天 API</button>
            <button data-act="src" data-v="custom">独立设置</button>
          </div>
          <div id="jv-custom">
            <label class="jv-f"><span>预设（Google / OpenRouter 等各存一组，切换不用重填）</span>
              <select id="jv-preset"></select></label>
            <div class="jv-btns jv-btns-s">
              <button class="jv-btn" data-act="preset-save">存为新预设</button>
              <button class="jv-btn" data-act="preset-del" id="jv-preset-del">删除这个预设</button>
            </div>
            <div class="jv-seg jv-seg-s" style="margin-top:12px">
              <button data-act="prov" data-v="openai">OpenAI 格式</button>
              <button data-act="prov" data-v="gemini">Gemini</button>
            </div>
            <label class="jv-f"><span>API 地址</span><input id="jv-url" type="text" placeholder="https://api.example.com/v1" autocomplete="off" spellcheck="false"></label>
            <label class="jv-f"><span>API 密钥</span><input id="jv-key" type="password" placeholder="sk-..." autocomplete="off" spellcheck="false"></label>
          </div>
          <label class="jv-f"><span>向量模型</span><input id="jv-model" type="text" list="jv-models" placeholder="例如 text-embedding-3-small" autocomplete="off" spellcheck="false"></label>
          <datalist id="jv-models"><option value="text-embedding-3-small"><option value="text-embedding-3-large"><option value="BAAI/bge-m3"><option value="bge-m3"><option value="gemini-embedding-001"></datalist>
          <p class="jv-hint" id="jv-src-hint"></p>
          <div class="jv-btns">
            <button class="jv-btn" data-act="detect">探测可用模型</button>
            <button class="jv-btn" data-act="testapi">测试连接</button>
          </div>
          <div class="jv-chips" id="jv-chips"></div>
          <p class="jv-msg" id="jv-api-msg" hidden></p>
        </div>
      </details>

      <section class="jv-card">
        <h3>每次带哪些日记</h3>
        <p class="jv-formula">每次带入 = ⭐ 收藏的 + 最近几篇 + 按话题找回的几篇<br>（重复的会自动合并，不会带两次）</p>
        <div class="jv-row"><div><b>按话题找回</b><small>从所有日记里挑最有关的几篇。设为 0 就不找回</small></div>
          <div class="jv-step"><button data-act="step" data-k="topK" data-d="-1">−</button><em id="jv-k">4</em><button data-act="step" data-k="topK" data-d="1">+</button></div></div>
        <div class="jv-row"><div><b>固定带最近</b><small>不管聊什么，一律带最新写的几篇，让 TA 记得近况</small></div>
          <div class="jv-step"><button data-act="step" data-k="recent" data-d="-1">−</button><em id="jv-r">1</em><button data-act="step" data-k="recent" data-d="1">+</button></div></div>
        <div class="jv-row"><div><b>⭐ 收藏的一律带</b><small>开：打了 ⭐ 的每次都带。关：⭐ 不再保证带入，只有和话题相关时才会被找回</small></div>
          <button class="jv-sw" data-act="fav" id="jv-fav" aria-label="收藏的一律带入"><i></i></button></div>
      </section>

      <section class="jv-card">
        <h3>试试看会翻出哪几篇</h3>
        <div class="jv-search"><input id="jv-q" type="text" placeholder="随便打一句话，例如：猫咪最近怎么样" autocomplete="off"><button data-act="search" aria-label="搜索">${ICON.search}</button></div>
        <div class="jv-results" id="jv-results"></div>
      </section>

      <section class="jv-card" id="jv-last-card">
        <h3>上一次回复带入了</h3>
        <div id="jv-last" class="jv-last"></div>
      </section>
    </div>
    <p class="jv-foot">向量只用来「挑选」要带入的日记，日记原文不会被修改。</p>
  </div>
</div>`;

    function buildPanel() {
        if (UI.el) return UI.el;
        const el = document.createElement('div');
        el.className = 'jv-overlay';
        el.id = 'jv-overlay';
        el.innerHTML = SKELETON;
        document.body.appendChild(el);
        el.addEventListener('click', onClick);
        el.addEventListener('input', onInput);
        el.querySelector('#jv-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); doSearch(); } });
        document.addEventListener('keydown', e => { if (e.key === 'Escape' && UI.el && UI.el.classList.contains('open')) closePanel(); });
        UI.el = el;
        return el;
    }
    function openPanel() {
        const chat = curChat();
        if (!chat) { toast('请先进入一个聊天'); return; }
        cfgReady.then(() => {
            const el = buildPanel();
            UI.closing = false;
            fillApiInputs();
            update();
            requestAnimationFrame(() => el.classList.add('open'));
            el.setAttribute('aria-hidden', 'false');
        });
    }
    function closePanel() {
        if (!UI.el) return;
        UI.el.classList.remove('open');
        UI.el.setAttribute('aria-hidden', 'true');
        clearTimeout(saveApiTimer);
        persist();                                     // 关闭时立刻存，避免刚填完就离开而丢失
        refreshButton();
        decorateCards();
    }

    const setT = (id, t) => { const e = document.getElementById(id); if (e) e.textContent = t; };
    function fillApiInputs() {
        const a = CFG.api;
        const set = (id, v) => { const e = document.getElementById(id); if (e && document.activeElement !== e) e.value = v || ''; };
        set('jv-url', a.url); set('jv-key', a.key); set('jv-model', a.model);
    }
    function showMsg(id, text, kind) {
        const e = document.getElementById(id);
        if (!e) return;
        e.hidden = !text;
        e.textContent = text || '';
        e.className = 'jv-msg' + (kind ? ' ' + kind : '');
    }

    function update() {
        if (!UI.el) return;
        const chat = curChat();
        if (!chat) return;
        const cfg = cfgOf(chat);
        const g = isGroup();
        const word = g ? '总结' : '日记';
        const journals = validJournals(chat);
        setT('jv-sub', `${g ? (chat.name || '群聊') : (chat.remarkName || chat.realName || chat.name || '当前聊天')} · ${journals.length} 篇${word}`);
        UI.el.querySelectorAll('[data-act="mode"]').forEach(b => b.classList.toggle('on', b.dataset.v === cfg.mode));
        setT('jv-m-diary', `只带入你收藏（⭐）的${word}，内容完全由你决定。`);
        const vec = document.getElementById('jv-vec');
        vec.classList.toggle('off', cfg.mode !== 'vector');
        UI.el.querySelectorAll('[data-act="engine"]').forEach(b => b.classList.toggle('on', b.dataset.v === cfg.engine));
        setT('jv-engine-hint', cfg.engine === 'local'
            ? '像搜索引擎：看你们聊的话和日记里有没有相同的词。不用设置、不用转换，现有日记马上就能用。缺点：用词不一样就找不到（聊「毛孩子」找不到写「猫咪」的日记）。'
            : '像「懂意思」的搜索：就算用词不同也能找到（聊「毛孩子」也能翻出写「猫咪」的日记）。需要先把日记转成向量，转换要用到一个「向量模型」API。');
        document.getElementById('jv-index-card').hidden = cfg.engine !== 'api';
        document.getElementById('jv-api-card').hidden = cfg.engine !== 'api';

        // 数字
        const fmtN = n => n >= 1000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n);
        const per = j => tokOf(`标题：${j.title}\n内容：${j.content}`);
        const allT = journals.reduce((s, j) => s + per(j), 0);
        const favJ = journals.filter(j => j.isFavorited);
        const favT = favJ.reduce((s, j) => s + per(j), 0);
        // 向量模式每次带多少：
        //   exactT  = 「现在就确定会带」的那几篇（和 App 的 Token 占比页看到的是同一批）
        //   projT   = 在线向量还没回复过时，「回复时才会知道」的找回部分，只能估（用中位数，避免被一两篇超长日记拉高）
        const pv = previewSelection(chat);
        const exactT = journals.filter(j => pv.ids.has(j.id)).reduce((s, j) => s + per(j), 0);
        let projT = 0;
        const projected = cfg.mode === 'vector' && cfg.engine === 'api' && !LAST.get(chat.id) && !pv.fromSaved && cfg.topK > 0;
        if (projected) {
            const rest = journals.filter(j => !pv.ids.has(j.id)).map(per).sort((a, b) => a - b);
            const med = rest.length ? rest[Math.floor(rest.length / 2)] : 0;
            projT = Math.round(med * Math.min(cfg.topK, rest.length));
        }
        const vecT = exactT + projT;
        setT('jv-s-all', '≈' + fmtN(allT));
        setT('jv-s-diary', '≈' + fmtN(favT));
        setT('jv-s-vec', '≈' + fmtN(vecT));
        setT('jv-cap', projT ? '在线向量要等你发消息时才知道会找回哪几篇，所以「向量模式」这一格是预估；回复过一次后就是实际数字。' : '数字是「每次回复会带进去的日记大概多少 token」（估算），越少越省。');
        const tip = document.getElementById('jv-tip');
        const showTip = cfg.mode === 'vector' && cfg.includeFav && favJ.length > 0 && favT >= 1000 && favT >= vecT * 0.5;
        tip.hidden = !showTip;
        if (showTip) tip.textContent = `你收藏了 ${favJ.length} 篇（约 ${fmtN(favT)}），向量模式下它们也会每次都带，所以省得不多。想真正省 token：关掉下面的「⭐ 收藏的一律带」，或取消一些 ⭐。`;
        setT('jv-k', String(cfg.topK));
        setT('jv-r', String(cfg.recent));
        document.getElementById('jv-fav').classList.toggle('on', cfg.includeFav);
        document.getElementById('jv-auto').classList.toggle('on', cfg.autoConvert);
        setT('jv-auto-hint', !cfg.autoConvert ? '已关闭：新日记不会自动转，需要时手动点「转成向量」。'
            : (cfg.indexedModel && cfg.indexedModel === modelKey(apiCfg()) ? '自动总结或手动生成日记后，会在后台自动转成向量。' : '先手动点一次「转成向量」（表示同意把日记送去向量 API），之后新日记才会自动转。'));

        // API 设置
        const a = CFG.api;
        renderPresets();
        UI.el.querySelectorAll('[data-act="src"]').forEach(b => b.classList.toggle('on', b.dataset.v === (a.source === 'custom' ? 'custom' : 'chat')));
        UI.el.querySelectorAll('[data-act="prov"]').forEach(b => b.classList.toggle('on', b.dataset.v === (a.provider === 'gemini' ? 'gemini' : 'openai')));
        document.getElementById('jv-custom').hidden = a.source !== 'custom';
        setT('jv-src-hint', a.source === 'custom'
            ? '使用这里单独填写的地址和密钥，不影响聊天用的 API。'
            : '沿用你在「api」里填的地址和密钥，只需要再填一个向量模型名。若聊天 API 不支持向量，请改用「独立设置」或「本地检索」。');
        const c = apiCfg();
        setT('jv-api-sum', c.model ? `· ${c.model}` : '· 未设置');
        if (cfg.engine === 'api' && !(c.url && c.key && c.model)) document.getElementById('jv-api-card').open = true;

        renderLast(chat);
        refreshIndex(chat);
        refreshButton();
    }

    async function refreshIndex(chat) {
        if (!UI.el || cfgOf(chat).engine !== 'api') return;
        const st = await indexStatus(chat);
        if (curChat() !== chat) return;
        const pct = st.total ? Math.round(st.ok / st.total * 100) : 0;
        document.getElementById('jv-bar').style.width = pct + '%';
        setT('jv-idx-t', `已转换 ${st.ok} / ${st.total} 篇`);
        setT('jv-idx-m', st.configured ? (st.dim ? `${CFG.api.model} · ${st.dim} 维` : CFG.api.model) : '先设置向量 API');
        if (!UI.busy) showMsg('jv-idx-msg', st.other ? `有 ${st.other} 篇是用别的向量模型转的，换了模型需要重新转换（点下面的按钮即可）。` : '', st.other ? '' : undefined);
        const btn = document.getElementById('jv-convert');
        btn.disabled = UI.busy;
        btn.textContent = UI.busy ? '转换中…' : (st.ok >= st.total && st.total ? '已是最新 ✓' : (st.ok ? `转换剩余 ${st.total - st.ok} 篇` : '转成向量'));
        document.getElementById('jv-index-card').classList.toggle('busy', UI.busy);
    }

    function relTime(ts) {
        const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
        if (s < 60) return '刚刚';
        if (s < 3600) return `${Math.floor(s / 60)} 分钟前`;
        if (s < 86400) return `${Math.floor(s / 3600)} 小时前`;
        return `${Math.floor(s / 86400)} 天前`;
    }
    function renderLast(chat) {
        const box = document.getElementById('jv-last');
        const last = LAST.get(chat.id);
        const card = document.getElementById('jv-last-card');
        if (!last) {
            box.innerHTML = '<p class="jv-empty">还没有记录。开启向量模式后，下一次让 TA 回复就会显示在这里。</p>';
            return;
        }
        let h = `<p class="jv-meta">${relTime(last.at)} · ${last.usedEngine === 'api' ? '在线向量' : '本地检索'}${last.hint ? ` · 识别到「${esc(last.hint)}」` : ''}</p>`;
        if (last.error) h += `<p class="jv-msg bad">在线向量失败，已改用本地检索：${esc(last.error).slice(0, 120)}</p>`;
        h += last.picked.length ? last.picked.map(p => `<span class="jv-chip t-${p.tag}"><i>${TAGS[p.tag] || ''}</i>${esc(p.title)}</span>`).join('') : '<p class="jv-empty">这次没有带入任何日记。</p>';
        box.innerHTML = h;
        card.hidden = false;
    }

    /* ---------- 事件 ---------- */
    function onInput(e) {
        const id = e.target && e.target.id;
        if (id === 'jv-preset') { applyPreset(e.target.value); saveApiCfg(); fillApiInputs(); update(); return; }
        if (id === 'jv-url') CFG.api.url = e.target.value.trim();
        else if (id === 'jv-key') CFG.api.key = e.target.value.trim();
        else if (id === 'jv-model') CFG.api.model = e.target.value.trim();
        else return;
        syncPreset();
        saveApiCfg();
        setT('jv-api-sum', CFG.api.model ? `· ${CFG.api.model}` : '· 未设置');
        const chat = curChat();
        if (chat) refreshIndex(chat);
    }
    async function onClick(e) {
        if (e.target === UI.el) { closePanel(); return; }
        const t = e.target.closest('[data-act]');
        if (!t) return;
        const chat = curChat();
        if (!chat) return;
        const act = t.dataset.act, v = t.dataset.v;
        if (act === 'close') return closePanel();
        if (act === 'mode') { await setCfg(chat, { mode: v }); update(); return; }
        if (act === 'engine') { await setCfg(chat, { engine: v }); update(); return; }
        if (act === 'src') { CFG.api.source = v; saveApiCfg(); update(); return; }
        if (act === 'prov') {
            CFG.api.provider = v; CFG.api.presetId = '';              // 手动切格式 = 不再属于某个预设（预设里的内容原样保留）
            if (v === 'gemini') {                                     // 选 Gemini 时帮你填好常用的默认值（地址/模型还是空，或明显是别家的才换）
                if (!CFG.api.url || !/googleapis\.com/.test(CFG.api.url)) CFG.api.url = 'https://generativelanguage.googleapis.com';
                if (!CFG.api.model || !/gemini/i.test(CFG.api.model)) CFG.api.model = 'gemini-embedding-001';
            }
            saveApiCfg(); fillApiInputs(); update(); return;
        }
        if (act === 'preset-save') { savePresetAs(); update(); return; }
        if (act === 'preset-del') { deleteCurPreset(); update(); return; }
        if (act === 'auto') { await setCfg(chat, { autoConvert: !cfgOf(chat).autoConvert }); update(); if (cfgOf(chat).autoConvert) autoConvertSoon(300); return; }
        if (act === 'fav') { await setCfg(chat, { includeFav: !cfgOf(chat).includeFav }); update(); return; }
        if (act === 'step') {
            const k = t.dataset.k, d = parseInt(t.dataset.d, 10);
            const cur = cfgOf(chat)[k];
            await setCfg(chat, { [k]: k === 'topK' ? clampInt(cur + d, 0, 10, cur) : clampInt(cur + d, 0, 5, cur) });
            update(); return;
        }
        if (act === 'convert') return doConvert(chat, false);
        if (act === 'rebuild') return doConvert(chat, true);
        if (act === 'detect') return doDetect();
        if (act === 'testapi') return doTestApi();
        if (act === 'search') return doSearch();
    }

    async function doConvert(chat, force) {
        if (UI.busy) return;
        if (force && !confirm('把这个聊天的所有日记全部重新转成向量？（会重新调用 API）')) return;
        UI.busy = true;
        showMsg('jv-idx-msg', '');
        refreshIndex(chat);
        try {
            const r = await syncOnce(chat, {
                force: !!force,
                onProgress: (d, tot) => { if (tot) { document.getElementById('jv-bar').style.width = Math.round(d / tot * 100) + '%'; setT('jv-idx-t', `转换中 ${d} / ${tot} 篇`); } }
            });
            if (indexStatus(chat).ok > 0) await setCfg(chat, { indexedModel: modelKey(apiCfg()) });      // 之后新日记才会自动转
            toast(r && r.total ? `已转成向量（${r.done} 篇）` : '都是最新的了');
        } catch (err) {
            showMsg('jv-idx-msg', `转换失败：${(err && err.message) || err}。如果这个 API 不支持向量，可以改用「本地检索」。`, 'bad');
        } finally {
            UI.busy = false;
            await refreshIndex(chat);
            decorateCards();
        }
    }
    async function doDetect() {
        const chips = document.getElementById('jv-chips');
        chips.innerHTML = '';
        showMsg('jv-api-msg', '正在探测…');
        try {
            const r = await detectModels();
            if (!r.embed.length) {
                showMsg('jv-api-msg', `这个 API 的 ${r.all.length} 个模型里没有看起来像「向量模型」的。它可能不支持 embedding，建议改用「独立设置」另接一个，或直接用「本地检索」。`, 'bad');
                return;
            }
            showMsg('jv-api-msg', '找到这些可能的向量模型，点一下即可选用：', 'ok');
            chips.innerHTML = r.embed.slice(0, 12).map(m => `<button class="jv-chip jv-pick" data-pick="${esc(m)}">${esc(m)}</button>`).join('');
            chips.querySelectorAll('[data-pick]').forEach(b => b.addEventListener('click', () => {
                CFG.api.model = b.dataset.pick; syncPreset(); saveApiCfg(); fillApiInputs(); const mi = document.getElementById('jv-model'); mi.value = CFG.api.model; update();
            }));
        } catch (err) {
            showMsg('jv-api-msg', `探测失败：${(err && err.message) || err}（有些 API 不开放模型列表，直接手填模型名也可以）`, 'bad');
        }
    }
    async function doTestApi() {
        showMsg('jv-api-msg', '正在测试…');
        try {
            const [v] = await embedBatch(['你好，这是一条测试'], 15000);
            showMsg('jv-api-msg', `连接成功 ✓ 向量维度 ${v.length}`, 'ok');
        } catch (err) {
            showMsg('jv-api-msg', `连接失败：${(err && err.message) || err}`, 'bad');
        }
    }
    async function doSearch() {
        const chat = curChat();
        const q = (document.getElementById('jv-q').value || '').trim();
        const box = document.getElementById('jv-results');
        if (!chat || !q) { box.innerHTML = ''; return; }
        box.innerHTML = '<p class="jv-empty">检索中…</p>';
        const sel = await select(chat, { query: q, noForced: true, sync: false, k: 8 });
        const rows = sel.picked.slice().sort((a, b) => b.score - a.score);
        let h = '';
        if (sel.error) h += `<p class="jv-msg bad">在线向量失败，改用本地检索：${esc(sel.error).slice(0, 100)}</p>`;
        if (sel.hint) h += `<p class="jv-meta">识别到时间线索「${esc(sel.hint)}」，会优先那段时间的日记</p>`;
        if (!rows.length) h += '<p class="jv-empty">没有找到明显相关的日记。</p>';
        const top = rows.length ? Math.max(rows[0].score, 1e-6) : 1;
        h += rows.map(p => {
            const pct = sel.scale === 'cos' ? Math.round(Math.max(0, p.score) * 100) : Math.round(p.score * 100);
            const w = Math.max(6, Math.round(p.score / top * 100));
            return `<div class="jv-res"><div class="jv-res-h"><b>${esc(p.title)}</b><span>${fmtDate(p.date)}</span></div><div class="jv-res-bar"><i style="width:${w}%"></i><u>${p.tag === 'time' ? '时间' : pct + '%'}</u></div><p>${esc(p.snippet)}…</p></div>`;
        }).join('');
        box.innerHTML = h;
    }

    /* ============================================================
     * 启动
     * ============================================================ */
    function init() {
        hookAll();
        ensureButton();
        const screen = document.getElementById('memory-journal-screen');
        if (screen) {
            new MutationObserver(() => { if (screen.classList.contains('active')) ensureButton(); })
                .observe(screen, { attributes: true, attributeFilter: ['class'] });
        }
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
    window.addEventListener('load', () => { hookAll(); autoConvertSoon(6000); });      // 个别模块晚一点才定义函数，再补一次
    setInterval(() => { if (!document.hidden) autoConvertAll(); }, 30000);           // 保险：合并 / 编辑 / 导入产生的新日记也会被发现

    window.JournalVector = { forgetLast: id => LAST.delete(id), autoConvert: autoConvertAll, select, parseTimeHint, tokenize, scoreLocal, syncIndex, indexStatus, getConfig: cfgOf, openPanel, last: id => LAST.get(id) };
})();
