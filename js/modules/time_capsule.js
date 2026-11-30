/* 时光胶囊：你和 TA 各写一封信，一起埋下，等到约定的那天，再一起按住打开。入口在聊天拓展面板（那天旁边）。
 * 数据挂在角色身上（和那天、戳章一样，不需要升级数据库版本）：
 *   chat.timeCapsule = {
 *     v: 1, apiCalls: 0, ctxMsgId: null,
 *     settings: { sync: true },            // sync：把「埋了胶囊 / 刚打开了胶囊」悄悄告诉聊天里的 TA
 *     draft: null | { text, mode:'rel'|'abs', n, unit:'d'|'m'|'y', absDate, openAt, style, ta:{text,openAt,at}|null },
 *     capsules: [ {
 *       id, style, sealedAt, openAt,           // openAt = 开启日 00:00（毫秒时间戳）
 *       me:{ text }, ta:{ text },        // 两封信，封存后界面里看不到，开启日才出现
 *       status: 'sealed' | 'opened', openedAt, notified,
 *       meName, taName, reaction:{ text, at } | null
 *     } ]
 *   }
 * API 调用：只有两处 ——「请 TA 写信」（点「写好了」时，1 次）和「听听 TA 怎么说」（打开之后，你点了才有，1 次）。
 *           打开页面、倒数、一起打开、重读都不调用。
 * 关于时间锁：它是界面上的锁，不是加密。数据在本机，调快系统时间也能提前打开，请当作你们之间的约定。
 */
(function () {
    'use strict';
    const NAME = '时光胶囊';   // 功能名称：想改名字只改这一行

    // ───────────────────────── 基础工具 ─────────────────────────
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const toast = m => { try { if (typeof showToast === 'function') showToast(m); } catch (e) { } };
    const persist = () => { try { return Promise.resolve(typeof saveData === 'function' ? saveData() : null); } catch (e) { return Promise.resolve(); } };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const pad = n => String(n).padStart(2, '0');
    const rid = () => Math.random().toString(36).slice(2, 7);
    const getChat = () => (typeof currentChatId === 'undefined' || typeof currentChatType === 'undefined' || currentChatType !== 'private') ? null : (db.characters || []).find(c => c.id === currentChatId);
    const nameOf = c => c.remarkName || c.realName || 'TA';
    const myNameOf = c => c.myName || '我';
    const cleanBracket = s => String(s == null ? '' : s).replace(/[\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    const reduceMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

    // ───────────────────────── 日期 ─────────────────────────
    const DAY = 86400000;
    const WD_ZH = ['日', '一', '二', '三', '四', '五', '六'];
    const sod = ts => { const d = new Date(ts); d.setHours(0, 0, 0, 0); return d.getTime(); };
    const zhFull = ts => { const d = new Date(ts); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日`; };
    const dotDate = ts => { const d = new Date(ts); return `${d.getFullYear()}.${pad(d.getMonth() + 1)}.${pad(d.getDate())}`; };
    const inputVal = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    const fromInput = v => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v || ''); return m ? new Date(+m[1], +m[2] - 1, +m[3]).getTime() : null; };
    const tomorrow = () => sod(Date.now()) + DAY;
    function addUnit(ts, n, u) {
        const d = new Date(ts);
        if (u === 'd') { d.setDate(d.getDate() + n); return d.getTime(); }
        const day = d.getDate(); d.setDate(1);
        if (u === 'm') d.setMonth(d.getMonth() + n); else d.setFullYear(d.getFullYear() + n);
        const last = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
        d.setDate(Math.min(day, last));
        return d.getTime();
    }
    // 两个时间点之间的跨度，写成「1年2个月」「3个月5天」「12天」
    function spanLabel(a, b) {
        const A = new Date(a), B = new Date(b);
        let y = B.getFullYear() - A.getFullYear(), m = B.getMonth() - A.getMonth(), d = B.getDate() - A.getDate();
        if (d < 0) { m--; d += new Date(B.getFullYear(), B.getMonth(), 0).getDate(); }
        if (m < 0) { y--; m += 12; }
        if (y > 0) return `${y}年${m ? `${m}个月` : ''}`;
        if (m > 0) return `${m}个月${d ? `${d}天` : ''}`;
        return `${Math.max(0, d)}天`;
    }
    const MAXN = { d: 3650, m: 600, y: 50 };
    const UNIT_ZH = { d: '日', m: '月', y: '年' };

    // ───────────────────────── 数据 ─────────────────────────
    function store(c) {
        if (!c.timeCapsule || typeof c.timeCapsule !== 'object') c.timeCapsule = {};
        const s = c.timeCapsule;
        s.v = 1;
        s.settings = Object.assign({ sync: true }, s.settings || {});
        if (typeof s.apiCalls !== 'number') s.apiCalls = 0;
        if (!Array.isArray(s.capsules)) s.capsules = [];
        if (s.draft === undefined) s.draft = null;
        return s;
    }
    const isDue = cap => !!cap && cap.status === 'sealed' && Date.now() >= cap.openAt;
    const capById = (c, id) => store(c).capsules.find(x => x.id === id) || null;
    const dueCount = c => store(c).capsules.filter(isDue).length;
    function newDraft() {
        return { text: '', mode: 'rel', n: 1, unit: 'y', absDate: '', openAt: 0, style: 'bottle', ta: null, at: Date.now() };
    }
    function calcOpenAt(d) {
        let t = null;
        if (d.mode === 'abs' && d.absDate) t = fromInput(d.absDate);
        if (t == null) t = addUnit(sod(Date.now()), Math.max(1, d.n | 0), d.unit);
        return Math.max(t, tomorrow());
    }

    // ───────────────────────── AI ─────────────────────────
    function apiFor(c) {
        const base = db.apiSettings || {};
        let r = { ...base };
        if (c && c.exclusiveApiEnabled && c.exclusiveApiPreset) {
            const p = (db.apiPresets || []).find(x => x.name === c.exclusiveApiPreset);
            if (p && p.data) r = { ...base, url: p.data.apiUrl || base.url, key: p.data.apiKey || base.key, model: p.data.model || base.model, provider: p.data.provider || base.provider, temperatureEnabled: p.data.temperatureEnabled ?? base.temperatureEnabled, temperature: p.data.temperature ?? base.temperature };
        }
        if (typeof resolveAuxiliaryApiConfig === 'function') r = resolveAuxiliaryApiConfig('timeCapsule', r);
        return r;
    }
    function apiReady(c) { const a = apiFor(c); return !!(a && a.url && a.key && a.model); }
    async function askAI(c, prompt) {
        const api = apiFor(c);
        if (!api || !api.url || !api.key || !api.model) throw new Error('no-api');
        store(c).apiCalls++;
        const { requestBody, endpoint, headers } = buildChatApiRequest(api, [{ role: 'user', content: prompt }], { temperature: 0.9 });
        const raw = await fetchAiResponse(api, requestBody, headers, endpoint);
        return String(raw || '').replace(/<think(?:ing)?\b[^>]*>[\s\S]*?<\/think(?:ing)?\s*>/gi, '').replace(/<\/?think(?:ing)?\b[^>]*>/gi, '').trim();
    }
    const cleanText = raw => String(raw || '').replace(/```[a-z]*/gi, '').replace(/```/g, '').trim();
    const plain = m => String(m.content == null ? '' : m.content).replace(/\[.*?的消息：([\s\S]+?)\]/, '$1').replace(/\s+/g, ' ').trim();
    function recentChat(c, n) {
        const me = myNameOf(c), ta = c.realName || nameOf(c);
        const list = (c.history || []).filter(m => m && (m.role === 'user' || m.role === 'assistant') && !String(m.id || '').startsWith('msg_context_'))
            .map(m => ({ m, t: plain(m) })).filter(x => x.t && !/^\[(system|图|语音|表情)/i.test(x.t)).slice(-n);
        if (!list.length) return '（你们最近几乎没有聊天记录）';
        return list.map(({ m, t }) => {
            const d = new Date(m.timestamp || Date.now());
            return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())} ${m.role === 'user' ? me : ta}：${t.slice(0, 90)}`;
        }).join('\n');
    }
    // 把 TA「记得的事」带进来：收藏的回忆日记 / 向量记忆找回的日记 / 相遇里确认带回线上的共同经历
    async function memoryBlock(c) {
        const parts = [];
        try {
            const js = (c.memoryJournals || []).filter(j => j && j.content);
            let picked = js.filter(j => j.isFavorited);
            const vec = window.JournalVector, mode = c.journalMemory && c.journalMemory.mode;
            if (vec && typeof vec.select === 'function' && mode === 'vector') {
                try {
                    const sel = await Promise.race([vec.select(c, {}), sleep(8000).then(() => null)]);
                    if (sel && Array.isArray(sel.picked)) { const ids = new Set(sel.picked.map(x => x.id)); picked = js.filter(j => ids.has(j.id)); }
                } catch (e) { }
            }
            picked.slice(0, 6).forEach(j => parts.push(`《${cleanBracket(j.title || '无标题')}》${cleanBracket(j.content).slice(0, 320)}`));
        } catch (e) { }
        try {
            (c.offlineTheaterMemories || []).filter(m => m && m.content).slice(-3).forEach(m => parts.push(`（相遇里的共同经历）${cleanBracket(m.content).slice(0, 220)}`));
        } catch (e) { }
        return parts.length ? `【你们之间发生过的事（来自你的记忆，事实必须一致）】\n${parts.join('\n---\n')}\n` : '';
    }
    function letterPrompt(c, openAt, mem) {
        const me = c.myName || '对方', ta = c.realName || nameOf(c), now = Date.now();
        const span = spanLabel(now, openAt);
        const d = new Date(now);
        return `你正在扮演${ta}。你和 ${me} 要一起埋下一个「时光胶囊」：你们各写一封信，封存后，要等到 ${span}后才能一起打开。今天是 ${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日。${me}看不到你写了什么，要到那天才会读到。

【你的人设】
${c.persona || '无'}

【${me}的人设】
${c.myPersona || '无'}

${mem ? mem + '\n' : ''}【最近你们的聊天（事实必须一致，聊过的事、约定、情绪都不能矛盾）】
${recentChat(c, 24)}

请写给「${span}后的你们」的一封信。
要求：
1. 150~350 字，第一人称，口吻严格按你的人设，像这个人真的会写下来的信，而不是情话模板。
2. 要有此刻真实的小事：最近聊过的某件事、你们之间发生过的一件往事（如果上面有）、你注意到的关于${me}的一个细节、你现在的状态；往事只挑一两件自然带到，不要罗列；再写一两个对未来具体的期待或问题，让 ${span}后打开的时候可以对照。
3. 不要写成客服或鸡汤，不要「愿你」「岁月静好」这类空话；不要凭空编造${me}没说过的事实。
4. 不要用人设和聊天里没出现过的语气词（如「哦」「呢」「啦」「呀」）、波浪号、颜文字；拿不准就用最朴素的句子。
5. 信里提到开启的时间时，只用「${span}后」这样的说法，不要写具体日期；不要提到你看过${me}的信（你们各写各的，互相看不到）。
6. 只输出信的正文：开头的称呼自拟，结尾署名，不要 markdown，不要任何解释。`;
    }
    function reactionPrompt(c, cap, mem) {
        const me = c.myName || '对方', ta = c.realName || nameOf(c);
        return `你正在扮演${ta}。${zhFull(cap.sealedAt)}，你和 ${me} 一起埋下了一个时光胶囊，今天（${zhFull(cap.openedAt || Date.now())}，隔了 ${spanLabel(cap.sealedAt, cap.openedAt || Date.now())}）你们一起把它打开了，刚读完两封信。

【你的人设】
${c.persona || '无'}

【${me}的人设】
${c.myPersona || '无'}

【当年你写的信】
${cap.ta.text}

【当年${me}写的信】
${cap.me.text}

${mem ? mem + '\n' : ''}【现在你们最近的聊天】
${recentChat(c, 10)}

请写你读完之后，想对${me}说的话。
要求：60~160 字，第一人称，口吻严格按人设；可以对照当年的信和现在的变化，说一句只有你们俩懂的话；不要复述信的内容，不要写成总结；不要用人设和聊天里没出现过的语气词、波浪号、颜文字。只输出正文，不要任何解释。`;
    }

    // ───────────────────────── 聊天室联动 ─────────────────────────
    // 只放一条「给 AI 看」的隐藏上下文，且永远只留最新一条，不会刷屏
    function syncToChat(c) {
        const st = store(c);
        if (!Array.isArray(c.history)) return;
        if (st.ctxMsgId) { const i = c.history.findIndex(m => m.id === st.ctxMsgId); if (i >= 0) c.history.splice(i, 1); st.ctxMsgId = null; }
        if (!st.settings.sync) return;
        const me = cleanBracket(myNameOf(c)), parts = [];
        const sealed = st.capsules.filter(x => x.status === 'sealed');
        if (sealed.length) {
            const due = sealed.filter(isDue).length;
            parts.push(`你和${me}一起埋了${sealed.length}个时光胶囊，开启日分别是：${sealed.map(x => zhFull(x.openAt)).join('、')}。你记得自己写过信，但信的内容在开启之前绝对不能透露，也不要编造内容，${me}问起就说到那天再看。${due ? `其中${due}个已经到期，在等你们一起按住打开。` : ''}`);
        }
        const last = st.capsules.filter(x => x.status === 'opened').sort((a, b) => (b.openedAt || 0) - (a.openedAt || 0))[0];
        if (last && Date.now() - (last.openedAt || 0) < 30 * DAY) {
            parts.push(`${zhFull(last.openedAt)}，你和${me}一起打开了${zhFull(last.sealedAt)}埋下的时光胶囊。你当年写的信：「${cleanBracket(last.ta.text).slice(0, 360)}」；${me}当年写的信：「${cleanBracket(last.me.text).slice(0, 360)}」。可以自然地提起这件事，${me}没提起就不必主动讲。`);
        }
        if (!parts.length) return;
        const text = `[system: ${parts.join('')}]`;
        const now = Date.now(), id = `msg_context_${now}_${Math.random().toString(36).slice(2, 6)}`;
        c.history.push({ id, role: 'user', content: text, parts: [{ type: 'text', text }], timestamp: now });
        st.ctxMsgId = id;
    }

    // ───────────────────────── 图形：胶囊 / 植物 ─────────────────────────
    const STYLES = [{ id: 'bottle', name: '玻璃瓶' }, { id: 'pill', name: '胶囊' }, { id: 'star', name: '星星' }];
    const starPts = (cx, cy, R, r) => { const p = []; for (let i = 0; i < 10; i++) { const a = -Math.PI / 2 + i * Math.PI / 5, rad = i % 2 ? r : R; p.push(`${(cx + Math.cos(a) * rad).toFixed(1)},${(cy + Math.sin(a) * rad).toFixed(1)}`); } return p.join(' '); };
    function capsuleSVG(style, o) {
        o = o || {};
        if (!STYLES.some(s => s.id === style)) style = 'bottle';
        const cls = ['tc-svg', 'st-' + style, o.lidUp ? 's-lidup' : '', o.noWax ? 's-nowax' : '', o.filled ? 's-filled' : '', o.glow ? 's-glow' : ''].filter(Boolean).join(' ');
        let body = '', lid = '', wx = 60, wy = 40, ey = 118;
        if (style === 'bottle') {
            body = '<path class="tc-glass" d="M47 38 L73 38 L73 46 C96 54 104 70 104 94 L104 146 C104 158 95 164 83 164 L37 164 C25 164 16 158 16 146 L16 94 C16 70 24 54 47 46 Z"/><path class="tc-shine" d="M28 98 C28 82 34 70 44 63"/>';
            lid = '<rect class="tc-gold" x="44" y="10" width="32" height="21" rx="5"/><rect class="tc-gold2" x="46" y="30" width="28" height="9" rx="2"/>';
            wx = 60; wy = 35; ey = 126;
        } else if (style === 'pill') {
            body = '<path class="tc-glass" d="M30 76 V124 A30 30 0 0 0 90 124 V76 Z"/><path class="tc-shine" d="M38 90 V122 C38 130 42 136 47 139"/>';
            lid = '<path class="tc-gold" d="M30 76 V46 A30 30 0 0 1 90 46 V76 Z"/><rect class="tc-gold2" x="28" y="72" width="64" height="7" rx="3"/><path class="tc-shine" d="M38 62 V48 C38 40 42 34 47 31"/>';
            wx = 60; wy = 76; ey = 116;
        } else {
            body = `<polygon class="tc-glass" points="${starPts(60, 94, 62, 28)}"/><path class="tc-shine" d="M44 80 L54 56"/>`;
            lid = '<circle class="tc-gold" cx="60" cy="25" r="9"/><circle class="tc-ring" cx="60" cy="13" r="6"/>';
            wx = 60; wy = 38; ey = 100;
        }
        const env = (x, y, a, k) => `<g transform="translate(${x} ${y}) rotate(${a})"><g class="tc-in ${k}"><rect x="-15" y="-10" width="30" height="20" rx="2"/><path d="M-15 -10 L0 3 L15 -10"/></g></g>`;
        const wax = `<g transform="translate(${wx} ${wy})"><g class="tc-wax"><path class="wh wl" d="M0 -9 A9 9 0 0 0 0 9 Z"/><path class="wh wr" d="M0 -9 A9 9 0 0 1 0 9 Z"/><path class="wheart" d="M0 4 C-5.4 -0.4 -4.6 -5.2 -1.9 -5.2 C-0.8 -5.2 0 -4.4 0 -3.5 C0 -4.4 0.8 -5.2 1.9 -5.2 C4.6 -5.2 5.4 -0.4 0 4Z"/><path class="wcrack" d="M-1 -9 L2 -4 L-2 0 L2 4 L0 9" pathLength="1"/></g></g>`;
        return `<svg class="${cls}" viewBox="0 0 120 172" xmlns="http://www.w3.org/2000/svg" aria-hidden="true"><g class="tc-ins">${env(52, ey, -12, 'me')}${env(68, ey + 4, 10, 'ta')}</g>${body}<g class="tc-lid">${lid}</g>${wax}</svg>`;
    }
    function plantSVG(stage) {
        const soil = '<ellipse class="tc-soil" cx="30" cy="27" rx="25" ry="5"/>';
        const leaf = (d) => `<path class="tc-leaf" d="${d}"/>`;
        let p = '';
        if (stage === 0) p = '<circle class="tc-seed" cx="30" cy="25" r="1.8"/>';
        if (stage === 1) p = `<path class="tc-stem" d="M30 26 L30 19"/>${leaf('M30 20 C26 15 22 16 21 17 C23 21 28 21 30 20Z')}`;
        if (stage === 2) p = `<path class="tc-stem" d="M30 26 C30 20 30 14 30 8"/>${leaf('M30 18 C25 13 21 14 20 15 C22 20 27 20 30 18Z')}${leaf('M30 13 C35 8 39 9 40 10 C38 15 33 15 30 13Z')}`;
        if (stage >= 3) p = `<path class="tc-stem" d="M30 26 C30 20 30 12 30 6"/>${leaf('M30 19 C25 14 21 15 20 16 C22 21 27 21 30 19Z')}${leaf('M30 15 C35 10 39 11 40 12 C38 17 33 17 30 15Z')}<g class="tc-flower"><circle cx="30" cy="1.6" r="2.6"/><circle cx="34" cy="4.6" r="2.6"/><circle cx="26" cy="4.6" r="2.6"/><circle cx="32.4" cy="8.6" r="2.6" /><circle cx="27.6" cy="8.6" r="2.6"/><circle class="c" cx="30" cy="5.4" r="2.3"/></g>`;
        return `<svg class="tc-plant" viewBox="0 -4 60 36" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">${soil}${p}</svg>`;
    }
    const HEART_D = 'M0 9 C-11 -1 -9.5 -11 -4 -11 C-1.6 -11 0 -9.2 0 -7.4 C0 -9.2 1.6 -11 4 -11 C9.5 -11 11 -1 0 9Z';

    // ───────────────────────── 文案渲染 ─────────────────────────
    const paras = txt => String(txt || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
    const clauseSpans = (txt, i0) => { let i = i0.v; const out = (String(txt).match(/[^，。！？、；：…,.!?]+[，。！？、；：…,.!?]*[”」』）)]*|[，。！？、；：…,.!?]+/g) || [String(txt)]).map(t => `<span class="tc-c" style="--i:${i++}">${esc(t)}</span>`).join(''); i0.v = i; return out; };
    function letterHTML(text, fast) {
        const i0 = { v: 0 };
        const html = paras(text).map(p => `<p>${fast ? esc(p) : clauseSpans(p, i0)}</p>`).join('');
        const step = Math.max(40, Math.min(150, 4200 / Math.max(1, i0.v)));
        return { html, step };
    }

    // ───────────────────────── 信纸字体：和「自定义」里的字体预设共用（db.fontPresets） ─────────────────────────
    const KAITI = '"Kaiti SC","STKaiti","KaiTi","楷体","Noto Serif SC","Songti SC",serif';
    const fontLoaded = new Set();
    function fontStack(c) {
        const f = c ? store(c).settings.font : '';
        if (!f) return KAITI;
        if (f === '__global') return 'var(--font-family, sans-serif)';
        const p = (db.fontPresets || []).find(x => x.name === f);
        if (!p) return KAITI;
        if (p.isCustom && p.fontFamily) {
            if (!fontLoaded.has(p.id) && typeof injectCustomFont === 'function') { fontLoaded.add(p.id); Promise.resolve(injectCustomFont(p)).catch(() => { }); }
            return `"${String(p.fontFamily).replace(/"/g, '')}", ${KAITI}`;
        }
        if (p.url) {
            const safe = String(p.id || p.name).replace(/[^a-zA-Z0-9_-]/g, '_'), fam = `TimeCapsule_${safe}`;
            if (!document.getElementById(`tc-font-${safe}`)) {
                const st = document.createElement('style'); st.id = `tc-font-${safe}`;
                st.textContent = `@font-face{font-family:"${fam}";src:url(${JSON.stringify(p.url)});font-display:swap}`;
                document.head.appendChild(st);
            }
            return `"${fam}", ${KAITI}`;
        }
        return `"${String(p.name).replace(/"/g, '')}", ${KAITI}`;
    }
    function applyFont(c) { const o = $('tc-overlay'); if (o) o.style.setProperty('--tc-hand', fontStack(c)); }

    // ───────────────────────── 视图状态 ─────────────────────────
    let curId = null, view = { name: 'shelf' }, run = 0, busy = false, noteTimer = 0;
    const curChat = () => (db.characters || []).find(c => c.id === curId) || null;
    const isOpen = () => { const o = $('tc-overlay'); return !!(o && o.classList.contains('is-open')); };
    const setBody = html => { $('tc-body').innerHTML = html; $('tc-scroll').scrollTop = 0; };
    const setView = (name, extra) => { view = Object.assign({ name }, extra || {}); const p = $('tc-panel'); if (p) p.dataset.view = name; };
    const step = async (tok, ms) => { await sleep(reduceMotion() ? Math.min(ms, 60) : ms); return tok === run && isOpen(); };
    function note(msg) {
        const el = $('tc-note'); if (!el || !isOpen()) { toast(msg); return; }
        el.textContent = msg; el.classList.add('show'); clearTimeout(noteTimer);
        noteTimer = setTimeout(() => el.classList.remove('show'), 2400);
    }
    function skyHTML() {
        const r = (a, b) => a + Math.random() * (b - a);
        const mk = n => { const o = []; for (let i = 0; i < n; i++) o.push(`${r(0, 100).toFixed(1)}vw ${r(0, 100).toFixed(1)}vh 0 0 rgba(255,244,214,${r(.35, .95).toFixed(2)})`); return o.join(','); };
        const sparks = Array.from({ length: 8 }, () => `<i class="tc-sk" style="left:${r(4, 94).toFixed(0)}%;top:${r(6, 78).toFixed(0)}%;--z:${r(7, 14).toFixed(0)}px;--d:${r(0, 6).toFixed(1)}s;--t:${r(3.4, 6.2).toFixed(1)}s"></i>`).join('');
        const motes = Array.from({ length: 12 }, () => `<i class="tc-mote" style="left:${r(2, 98).toFixed(0)}%;--s:${r(1.5, 3.2).toFixed(1)}px;--t:${r(14, 26).toFixed(0)}s;--d:${(-r(0, 24)).toFixed(0)}s;--dx:${r(-40, 40).toFixed(0)}px"></i>`).join('');
        return `<i class="tc-neb n1"></i><i class="tc-neb n2"></i><i class="tc-moon"></i>
<i class="tc-st a" style="box-shadow:${mk(40)}"></i><i class="tc-st b" style="box-shadow:${mk(26)}"></i><i class="tc-st c" style="box-shadow:${mk(14)}"></i><i class="tc-st d" style="box-shadow:${mk(18)}"></i>
${sparks}${motes}<i class="tc-shoot" style="left:${r(10, 40).toFixed(0)}%;top:${r(4, 16).toFixed(0)}%;--t:15s;--d:4s"></i><i class="tc-shoot" style="left:${r(45, 75).toFixed(0)}%;top:${r(14, 30).toFixed(0)}%;--t:21s;--d:12s"></i>`;
    }
    // 开屏：流星划过夜空，胶囊升起、封蠟落下，标题浮现，然后淡出（点一下可跳过）
    function splashHTML() {
        return `<div class="tc-splash" id="tc-splash" data-tc="skip-splash"><span class="tc-sp-shoot"></span><div class="tc-sp-stage"><i class="tc-sp-ring r1"></i><i class="tc-sp-ring r2"></i><div class="tc-sp-cap">${capsuleSVG('bottle', { filled: true })}</div></div><i class="tc-sp-t">Time Capsule</i><span class="tc-sp-s">时 光 胶 囊</span></div>`;
    }
    let splashTimer = 0;
    function playSplash(c) {
        const panel = $('tc-panel'); if (!panel) return;
        const old = $('tc-splash'); if (old) old.remove();
        run++; setView('splash'); setBody('');
        panel.classList.add('is-splash'); panel.insertAdjacentHTML('beforeend', splashHTML());
        clearTimeout(splashTimer); splashTimer = setTimeout(() => endSplash(), 3300);
    }
    function endSplash() {
        clearTimeout(splashTimer);
        const sp = $('tc-splash'), panel = $('tc-panel'), c = curChat();
        if (sp) { sp.classList.add('out'); setTimeout(() => sp.remove(), 650); }
        if (panel) panel.classList.remove('is-splash');
        if (c && isOpen() && view.name === 'splash') showShelf(c);
    }

    // ───────────────────────── 按住：你和 TA 一起 ─────────────────────────
    function holdHTML(label, taName) {
        const ring = (cls, x, nm) => `<g class="tc-ring ${cls}" transform="translate(${x} 55)"><circle class="bg" r="38"/><circle class="fg" r="38" pathLength="1"/><path class="hh" transform="scale(1.35) translate(0 .8)" d="${HEART_D}"/></g>`;
        return `<div class="tc-holdwrap"><button type="button" class="tc-hold" data-tc="hold" aria-label="${esc(label)}"><svg viewBox="0 0 220 110" aria-hidden="true">${ring('me', 55)}${ring('ta', 165)}<path class="tc-link-line" d="M96 55 H124"/></svg></button>
<p class="tc-hold-cap" id="tc-hold-cap">${esc(label)}</p><div class="tc-hold-names"><span>你</span><span>${esc(taName)}</span></div></div>`;
    }
    function bindHold(btn, taName, onDone) {
        if (!btn) return;
        const me = btn.querySelector('.tc-ring.me .fg'), ta = btn.querySelector('.tc-ring.ta .fg'), cap = $('tc-hold-cap');
        const idle = cap ? cap.textContent : '';
        const D = reduceMotion() ? 300 : 1700, LAG = reduceMotion() ? 60 : 450;
        let t = 0, last = 0, holding = false, raf = 0, done = false;
        const paint = () => {
            const pm = Math.min(1, t / D), pt = Math.max(0, Math.min(1, (t - LAG) / D));
            me.style.strokeDashoffset = String(1 - pm); ta.style.strokeDashoffset = String(1 - pt);
            btn.style.setProperty('--hp', pm.toFixed(3)); btn.style.setProperty('--hq', pt.toFixed(3));
            btn.classList.toggle('is-hold', holding);
            if (cap && !done) cap.textContent = holding ? (t < LAG ? '再按住一下……' : `${taName} 也把手放上来了`) : (t > 0 ? '别松手，就差一点' : idle);
        };
        const loop = ts => {
            if (!btn.isConnected || done) { raf = 0; return; }
            const dt = last ? Math.min(64, ts - last) : 16; last = ts;
            t += holding ? dt : -dt * 2.4;
            if (t <= 0) { t = 0; paint(); raf = 0; return; }
            if (t >= D + LAG) { t = D + LAG; done = true; holding = false; paint(); btn.classList.add('is-done'); if (cap) cap.textContent = '……'; try { navigator.vibrate && navigator.vibrate([16, 40, 16]); } catch (e) { } setTimeout(() => { if (btn.isConnected) onDone(); }, 420); raf = 0; return; }
            paint(); raf = requestAnimationFrame(loop);
        };
        const start = e => { if (done) return; if (e && e.cancelable) e.preventDefault(); holding = true; last = 0; try { if (e && e.pointerId != null) btn.setPointerCapture(e.pointerId); } catch (x) { } if (!raf) raf = requestAnimationFrame(loop); };
        const stop = () => { holding = false; if (!raf && t > 0 && !done) raf = requestAnimationFrame(loop); };
        btn.addEventListener('pointerdown', start);
        ['pointerup', 'pointercancel', 'lostpointercapture'].forEach(ev => btn.addEventListener(ev, stop));
        btn.addEventListener('contextmenu', e => e.preventDefault());
        btn.addEventListener('keydown', e => { if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) start(e); });
        btn.addEventListener('keyup', e => { if (e.key === ' ' || e.key === 'Enter') stop(); });
        paint();
    }

    // ───────────────────────── 书架（首页） ─────────────────────────
    const milestone = d => d > 0 && (d === 7 || d === 30 || d === 50 || d % 100 === 0 || d % 365 === 0);
    function cardHTML(cap) {
        const now = Date.now(), due = isDue(cap), opened = cap.status === 'opened';
        const p = opened ? 1 : Math.max(0, Math.min(1, (now - cap.sealedAt) / Math.max(1, cap.openAt - cap.sealedAt)));
        const stage = opened || due ? 3 : p < .2 ? 0 : p < .5 ? 1 : p < .85 ? 2 : 3;
        const left = Math.max(0, Math.ceil((cap.openAt - now) / DAY)), since = Math.max(0, Math.floor((now - cap.sealedAt) / DAY));
        let k, big, sub, foot;
        if (opened) { k = 'Opened'; big = `${zhFull(cap.sealedAt)} 的信`; sub = `已一起打开 · ${zhFull(cap.openedAt)}`; foot = '点开重读'; }
        else if (due) { k = 'Ready to open'; big = `${zhFull(cap.sealedAt)} 埋下`; sub = '到期了，TA 在等你'; foot = '点进去，准备一起打开 →'; }
        else { k = 'Sealed'; big = `还有 ${left} 天`; sub = `${zhFull(cap.openAt)} 开启`; foot = `已埋下 ${since} 天${milestone(since) ? ` · 今天是第 ${since} 天 ✦` : ''}`; }
        return `<button type="button" class="tc-card${due ? ' is-due' : ''}${opened ? ' is-opened' : ''}" data-tc="card" data-id="${esc(cap.id)}">
<div class="tc-mini">${capsuleSVG(cap.style, { filled: true, lidUp: opened, noWax: opened, glow: due })}${plantSVG(stage)}</div>
<div class="tc-ci"><i class="tc-c1">${k}</i><b class="tc-c2">${esc(big)}</b><span class="tc-c3">${esc(sub)}</span>${opened ? '' : `<span class="tc-bar2"><u style="width:${(p * 100).toFixed(1)}%"></u></span>`}<small class="tc-c4${milestone(since) && !opened && !due ? ' is-ms' : ''}">${esc(foot)}</small></div></button>`;
    }
    function showShelf(c) {
        run++; setView('shelf');
        const st = store(c), ta = nameOf(c);
        const caps = st.capsules.slice();
        const rank = x => isDue(x) ? 0 : x.status === 'sealed' ? 1 : 2;
        caps.sort((a, b) => rank(a) - rank(b) || (rank(a) === 2 ? (b.openedAt || 0) - (a.openedAt || 0) : a.openAt - b.openAt));
        const due = caps.filter(isDue).length;
        const d = st.draft && (st.draft.text || '').trim() ? st.draft : null;
        let list = '';
        if (due) list += `<p class="tc-banner">有 ${due} 个胶囊到期了。</p>`;
        if (d) list += `<button type="button" class="tc-card tc-draft" data-tc="draft"><div class="tc-mini">${capsuleSVG(d.style || 'bottle', { lidUp: true, noWax: true })}</div><div class="tc-ci"><i class="tc-c1">Draft</i><b class="tc-c2">还没封存的信</b><span class="tc-c3">${esc((d.text || '').trim().slice(0, 28))}…</span><small class="tc-c4">${d.ta ? `${esc(ta)}已经写好了 · 继续封存 →` : '继续写 →'}</small></div></button>`;
        list += caps.map(cardHTML).join('');
        const empty = !caps.length && !d;
        setBody(`<div class="tc-shelf${empty ? ' is-empty' : ''}">
${empty ? `<div class="tc-empty">${capsuleSVG('bottle', { lidUp: true, noWax: true })}<p class="tc-big">还没有埋下任何东西</p><p class="tc-sm">你写一封，${esc(ta)}也写一封，<br>一起封存，等到约定的那天，再一起打开。</p></div>` : `<div class="tc-list">${list}</div>`}
<button type="button" class="tc-btn" data-tc="new"${d ? ' data-fresh="1"' : ''}>${d ? '重新开始一个' : '埋下新的胶囊'}</button></div>`);
    }

    // ───────────────────────── 写信 ─────────────────────────
    function showWrite(c) {
        run++; setView('write');
        const st = store(c), ta = nameOf(c);
        if (!st.draft) st.draft = newDraft();
        const d = st.draft; d.openAt = calcOpenAt(d);
        setBody(`<div class="tc-write"><div class="tc-hd"><i>Write to the future</i><p>写给未来的你们</p></div>
<section class="tc-sec"><h4><em>01</em>什么时候一起打开</h4>
<div class="tc-when"><span class="tc-w0">埋</span>
<div class="tc-stepper"><button type="button" data-tc="n-" aria-label="减少">−</button><input id="tc-n" type="number" inputmode="numeric" min="1" max="${MAXN[d.unit]}" value="${d.n}" aria-label="数量"><button type="button" data-tc="n+" aria-label="增加">＋</button></div>
<div class="tc-seg" role="group" aria-label="单位">${['d', 'm', 'y'].map(u => `<button type="button" data-tc="unit" data-u="${u}">${UNIT_ZH[u]}</button>`).join('')}</div><span class="tc-w0">后</span></div>
<div class="tc-chips">${[[100, 'd', '100 天'], [6, 'm', '半年'], [1, 'y', '1 年'], [3, 'y', '3 年'], [5, 'y', '5 年']].map(([n, u, t]) => `<button type="button" data-tc="chip" data-n="${n}" data-u="${u}">${t}</button>`).join('')}</div>
<p class="tc-whendate" id="tc-whendate"></p>
<button type="button" class="tc-link2" data-tc="abs-toggle">或者，指定一个日期</button>
<input type="date" id="tc-abs" class="tc-abs" min="${inputVal(tomorrow())}" aria-label="指定开启日期"></section>
<section class="tc-sec"><h4><em>02</em>选一个容器</h4><div class="tc-styles">${STYLES.map(s => `<button type="button" data-tc="style" data-s="${s.id}"><span>${capsuleSVG(s.id, { filled: true })}</span><b>${s.name}</b></button>`).join('')}</div></section>
<section class="tc-sec"><h4><em>03</em>写信</h4>
<div class="tc-paper tc-compose"><textarea id="tc-text" maxlength="1500" placeholder="写给${esc(ta)}，也写给那时候的你们。&#10;&#10;现在的心情、最近的小事、想对未来问的一句话……" aria-label="信"></textarea><span class="tc-count" id="tc-count"></span></div>
<p class="tc-tip">封存后，你的信和${esc(ta)}的信都会被锁起来，谁也看不到，直到开启那天。</p></section>
<button type="button" class="tc-btn" data-tc="to-prep">写好了，请${esc(ta)}来写</button></div>`);
        $('tc-text').value = d.text || ''; $('tc-abs').value = d.absDate || '';
        refreshWhen(c); refreshCount(); autosize();
    }
    function autosize() { const t = $('tc-text'); if (t) { t.style.height = 'auto'; t.style.height = Math.max(256, t.scrollHeight) + 'px'; } }
    function refreshCount() { const t = $('tc-text'), el = $('tc-count'); if (t && el) el.textContent = `${t.value.length} / 1500`; }
    function refreshWhen(c) {
        const st = store(c), d = st.draft; if (!d) return;
        d.openAt = calcOpenAt(d);
        const el = $('tc-whendate'); if (el) el.innerHTML = `<b>${zhFull(d.openAt)}</b><span>周${WD_ZH[new Date(d.openAt).getDay()]} · ${spanLabel(Date.now(), d.openAt)}后</span>`;
        document.querySelectorAll('.tc-seg [data-u]').forEach(b => b.classList.toggle('on', d.mode === 'rel' && b.dataset.u === d.unit));
        document.querySelectorAll('.tc-chips [data-n]').forEach(b => b.classList.toggle('on', d.mode === 'rel' && +b.dataset.n === d.n && b.dataset.u === d.unit));
        document.querySelectorAll('.tc-styles [data-s]').forEach(b => b.classList.toggle('on', b.dataset.s === d.style));
        const n = $('tc-n'); if (n) { n.max = MAXN[d.unit]; if (document.activeElement !== n) n.value = d.n; n.classList.toggle('is-dim', d.mode === 'abs'); }
        const a = $('tc-abs'); if (a) { if (d.mode === 'abs') a.classList.add('show'); a.value = d.mode === 'abs' ? d.absDate : ''; }
    }
    let saveTimer = 0;
    const saveSoon = () => { clearTimeout(saveTimer); saveTimer = setTimeout(() => persist(), 600); };

    // ───────────────────────── 请 TA 写信 → 一起埋下 ─────────────────────────
    const taReady = d => !!(d && d.ta && d.ta.text && Math.abs((d.ta.openAt || 0) - d.openAt) <= 3 * DAY);
    async function showPrep(c) {
        const st = store(c), d = st.draft;
        if (!d) { showShelf(c); return; }
        run++; setView('prep'); d.openAt = calcOpenAt(d);
        if (taReady(d)) { renderPrepReady(c); return; }
        renderPrepLoading(c);
        if (busy) return;
        if (!apiReady(c)) { renderPrepError(c, '请先在设置里配置 API'); return; }
        busy = true; const at = d.openAt;
        try {
            const mem = await memoryBlock(c);
            const text = cleanText(await askAI(c, letterPrompt(c, at, mem)));
            if (text.length < 40) throw new Error('short');
            if (st.draft === d) d.ta = { text: text.slice(0, 1200), openAt: at, at: Date.now() };
            await persist(); busy = false;
            if (isOpen() && curId === c.id && view.name === 'prep') showPrep(c); else toast(`${nameOf(c)}的信写好了`);
        } catch (e) {
            busy = false; console.warn(`[${NAME}] 写信失败`, e);
            const m = (e && e.message === 'short') ? `${nameOf(c)}的回复太短了，再试一次` : (e && e.message === 'no-api') ? '请先在设置里配置 API' : String((e && e.message) || '请求失败').slice(0, 60);
            if (isOpen() && curId === c.id && view.name === 'prep') renderPrepError(c, m); else toast(`${NAME}：没成功（${m}）`);
        }
    }
    function renderPrepLoading(c) {
        setBody(`<div class="tc-stage tc-wait"><div class="tc-pen"><svg viewBox="0 0 64 64" aria-hidden="true"><path class="tc-line" d="M8 52 C16 46 20 56 28 50 S40 48 46 52" pathLength="1"/><g class="tc-quill"><path d="M52 6 C42 10 30 22 24 40 L26 42 C42 36 54 24 56 10 Z"/><path d="M24 40 L18 50"/></g></svg></div>
<i class="tc-k">Writing</i><p class="tc-big">${esc(nameOf(c))}正在写信</p><p class="tc-sm" id="tc-cap">TA 在想第一句怎么开头</p></div>`);
        const caps = ['TA 在想第一句怎么开头', '写到了最近发生的一件小事', '停下来，想了想以后', '把信纸对折，压平', '快好了'];
        let n = 0; const tok = run;
        const t = setInterval(() => { const el = $('tc-cap'); if (!el || tok !== run) return clearInterval(t); n = (n + 1) % caps.length; el.classList.remove('is-in'); void el.offsetWidth; el.textContent = caps[n]; el.classList.add('is-in'); }, 2400);
    }
    function renderPrepError(c, msg) {
        setBody(`<div class="tc-stage"><i class="tc-k">Couldn't finish</i><p class="tc-big">这次没写成</p><p class="tc-sm">${esc(msg)}<br>你的信还在，没有丢。</p><button type="button" class="tc-btn" data-tc="to-prep">再试一次</button><button type="button" class="tc-link2" data-tc="back-write">回去看看信</button></div>`);
    }
    function renderPrepReady(c) {
        const d = store(c).draft, ta = nameOf(c);
        setBody(`<div class="tc-stage tc-ready"><div class="tc-capbig">${capsuleSVG(d.style, { lidUp: true, noWax: true, filled: true })}</div>
<i class="tc-k">Both letters are ready</i><p class="tc-big">两封信都写好了</p>
<p class="tc-sm">${esc(ta)}的信已经封口，你看不到内容。<br>${zhFull(d.openAt)} 开启 · ${spanLabel(Date.now(), d.openAt)}后</p>
${holdHTML('按住，和 TA 一起埋下', ta)}<button type="button" class="tc-link2" data-tc="back-write">‹ 回去改信</button></div>`);
        bindHold(document.querySelector('.tc-hold'), ta, () => sealNow(c));
    }
    function sealNow(c) {
        const st = store(c), d = st.draft;
        if (!d || !taReady(d)) { showShelf(c); return; }
        const cap = { id: `tc_${Date.now().toString(36)}${rid()}`, style: d.style, sealedAt: Date.now(), openAt: d.openAt, me: { text: d.text.trim() }, ta: { text: d.ta.text }, status: 'sealed', openedAt: null, notified: false, meName: myNameOf(c), taName: nameOf(c), reaction: null };
        st.capsules.push(cap); st.draft = null;
        syncToChat(c); persist();
        playBury(c, cap);
    }
    async function playBury(c, cap) {
        const tok = ++run; setView('burying', { id: cap.id });
        const ta = nameOf(c);
        setBody(`<div class="tc-stage tc-bury"><div class="tc-capbig" id="tc-cb">${capsuleSVG(cap.style, { lidUp: true, noWax: true })}<span class="tc-env2 e1"></span><span class="tc-env2 e2"></span></div>
<div class="tc-lines"><p class="tc-big" id="tc-l1"></p><p class="tc-sm" id="tc-l2"></p></div>
<button type="button" class="tc-btn tc-hide" id="tc-done" data-tc="bury-done">好</button><button type="button" class="tc-skip" data-tc="skip">跳过</button></div>`);
        const cb = $('tc-cb'), svg = cb.querySelector('svg');
        if (!(await step(tok, 500))) return; cb.classList.add('env-in');
        if (!(await step(tok, 1300))) return; svg.classList.add('s-filled');
        if (!(await step(tok, 500))) return; svg.classList.remove('s-lidup');
        if (!(await step(tok, 650))) return; svg.classList.remove('s-nowax'); svg.classList.add('s-stamp');
        if (!(await step(tok, 900))) return; svg.classList.add('s-glow');
        $('tc-l1').textContent = '我们把这一刻，留给未来的我们。'; $('tc-l2').innerHTML = `${dotDate(cap.sealedAt)} &nbsp;→&nbsp; ${dotDate(cap.openAt)}<br>${esc(ta)}和你，一起等。`; $('tc-l1').classList.add('is-in'); $('tc-l2').classList.add('is-in');
        if (!(await step(tok, 2400))) return; cb.classList.add('fly');
        if (!(await step(tok, 1500))) return; $('tc-done').classList.remove('tc-hide');
    }

    // ───────────────────────── 到期：一起打开 ─────────────────────────
    function showWake(c, cap) {
        run++; setView('wake', { id: cap.id });
        const ta = nameOf(c);
        setBody(`<div class="tc-stage tc-wake"><div class="tc-capbig"><span class="tc-halo"></span>${capsuleSVG(cap.style, { filled: true, glow: true })}</div>
<i class="tc-k">It's time</i><p class="tc-big">它醒了</p>
<p class="tc-sm">${zhFull(cap.sealedAt)} 埋下 · 已经过去 ${spanLabel(cap.sealedAt, Date.now())}<br>${esc(ta)}也在等这一刻</p>
${holdHTML('按住，和 TA 一起打开', ta)}</div>`);
        bindHold(document.querySelector('.tc-hold'), ta, () => openCapsule(c, cap));
    }
    function openCapsule(c, cap) {
        if (!isDue(cap)) { showShelf(c); return; }
        cap.status = 'opened'; cap.openedAt = Date.now();
        syncToChat(c); persist();
        playOpen(c, cap);
    }
    async function playOpen(c, cap) {
        const tok = ++run; setView('opening', { id: cap.id });
        setBody(`<div class="tc-stage tc-open"><div class="tc-capbig" id="tc-cb">${capsuleSVG(cap.style, { filled: true, glow: true })}<span class="tc-beam"></span><span class="tc-sparks">${Array.from({ length: 16 }, (_, i) => `<i style="--x:${(8 + Math.random() * 84).toFixed(0)}%;--s:${(2 + Math.random() * 3).toFixed(1)}px;--t:${(2.6 + Math.random() * 2.6).toFixed(1)}s;--d:${(Math.random() * 3).toFixed(1)}s;--dx:${(Math.random() * 40 - 20).toFixed(0)}px"></i>`).join('')}</span><span class="tc-env2 e1"></span><span class="tc-env2 e2"></span></div>
<p class="tc-big" id="tc-l1"></p><button type="button" class="tc-btn tc-hide" id="tc-done" data-tc="read-start">拆开信</button><button type="button" class="tc-skip" data-tc="skip">跳过</button></div>`);
        const cb = $('tc-cb'), svg = cb.querySelector('svg');
        if (!(await step(tok, 500))) return; svg.classList.add('s-crack');
        if (!(await step(tok, 850))) return; svg.classList.add('s-split'); cb.classList.add('beam-on');
        if (!(await step(tok, 500))) return; svg.classList.add('s-lidup');
        if (!(await step(tok, 600))) return; cb.classList.add('env-out');
        if (!(await step(tok, 1200))) return; $('tc-l1').textContent = '两封信，都在。'; $('tc-l1').classList.add('is-in'); $('tc-done').classList.remove('tc-hide');
    }

    // ───────────────────────── 读信 ─────────────────────────
    function msgsBetween(c, a, b) {
        return (c.history || []).filter(m => m && (m.role === 'user' || m.role === 'assistant') && m.timestamp > a && m.timestamp <= b && !String(m.id || '').startsWith('msg_context_')).length;
    }
    function pageHTML(c, cap, i, fast) {
        const ta = cap.taName || nameOf(c), me = cap.meName || myNameOf(c);
        const paper = (text, from, sub, extra) => {
            const L = letterHTML(text, fast);
            return `<div class="tc-read"><div class="tc-rhd"><i>From ${esc(from)}</i><span>${esc(sub)}</span></div><article class="tc-paper tc-letter${fast ? ' all' : ''}" data-tc="all" style="--st:${L.step}ms"><span class="tc-postmark">${dotDate(cap.sealedAt)}</span>${L.html}${extra || ''}</article></div>`;
        };
        if (i === 0) return paper(cap.ta.text, ta, `${ta}写给未来的你们`);
        if (i === 1) return paper(cap.me.text, '你', '你写给未来的你们');
        if (i === 2) {
            const end = cap.openedAt || Date.now(), days = Math.max(0, Math.round((sod(end) - sod(cap.sealedAt)) / DAY)), n = msgsBetween(c, cap.sealedAt, end);
            return `<div class="tc-since"><i class="tc-k">Since then</i><div class="tc-numrow"><b class="tc-num" data-to="${days}">${fast ? days : 0}</b><span>天</span></div>
<p class="tc-sm">从 ${zhFull(cap.sealedAt)} 到 ${zhFull(end)}</p>${n > 0 ? `<div class="tc-numrow tc-n2"><span>这段时间，你们说了</span><b class="tc-num" data-to="${n}">${fast ? n : 0}</b><span>句话</span></div>` : ''}
<p class="tc-since-line">那时候的你们，写了信，把它埋了下去。<br>现在的你们，把它打开了。</p></div>`;
        }
        const re = cap.reaction;
        return `<div class="tc-end"><i class="tc-k">After reading</i>
${re ? `<div class="tc-paper tc-react"><i>${esc(ta)}看完之后</i>${paras(re.text).map(p => `<p>${esc(p)}</p>`).join('')}</div>` : `<p class="tc-big">读完了。</p><p class="tc-sm">想听听${esc(ta)}现在怎么想吗？</p><button type="button" class="tc-btn ghost" id="tc-react" data-tc="react">听听${esc(ta)}怎么说</button>`}
<div class="tc-endbtns"><button type="button" class="tc-btn" data-tc="to-shelf">收进回忆</button><button type="button" class="tc-link2" data-tc="new">再埋一个新的</button></div>
<button type="button" class="tc-del" data-tc="del" data-id="${esc(cap.id)}">删除这个胶囊</button></div>`;
    }
    function showReader(c, cap, i, fast) {
        const tok = ++run; i = Math.max(0, Math.min(3, i)); setView('read', { id: cap.id, idx: i, fast: !!fast });
        const last = i === 3;
        setBody(`${pageHTML(c, cap, i, fast)}<nav class="tc-rnav"><button type="button" class="tc-rp" data-tc="rprev" ${i === 0 ? 'disabled' : ''}>‹ 上一页</button><span class="tc-dots">${[0, 1, 2, 3].map(k => `<u class="${k === i ? 'on' : ''}"></u>`).join('')}</span>${last ? '<span class="tc-rp"></span>' : '<button type="button" class="tc-rn" data-tc="rnext">继续 ›</button>'}</nav>`);
        if (i === 2 && !fast) countUp(tok);
    }
    async function countUp(tok) {
        const els = [...document.querySelectorAll('.tc-num')];
        const dur = reduceMotion() ? 60 : 1400, t0 = performance.now();
        await new Promise(res => { const f = now => { if (tok !== run) return res(); const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3); els.forEach(el => { el.textContent = Math.round(+el.dataset.to * e).toLocaleString(); }); if (k < 1) requestAnimationFrame(f); else res(); }; requestAnimationFrame(f); });
    }
    async function genReaction(c, cap) {
        if (busy) return;
        if (!apiReady(c)) { note('请先在设置里配置 API'); return; }
        busy = true; const btn = $('tc-react'); if (btn) { btn.disabled = true; btn.textContent = `${nameOf(c)}在想……`; }
        try {
            const mem = await memoryBlock(c);
            const text = cleanText(await askAI(c, reactionPrompt(c, cap, mem)));
            if (text.length < 10) throw new Error('short');
            cap.reaction = { text: text.slice(0, 600), at: Date.now() };
            await persist(); busy = false;
            if (isOpen() && curId === c.id && view.name === 'read' && view.id === cap.id && view.idx === 3) showReader(c, cap, 3, true);
        } catch (e) {
            busy = false; console.warn(`[${NAME}] 回应失败`, e);
            if (btn && btn.isConnected) { btn.disabled = false; btn.textContent = `再试一次`; }
            note((e && e.message === 'short') ? 'TA 的回复太短了，再试一次' : String((e && e.message) || '请求失败').slice(0, 40));
        }
    }

    // ───────────────────────── 底部弹层 ─────────────────────────
    function openSheet(html) { const s = $('tc-sheet'); s.innerHTML = `<div class="tc-sheet-card">${html}</div>`; void s.offsetWidth; s.classList.add('is-open'); }
    function closeSheet() { const s = $('tc-sheet'); if (s) s.classList.remove('is-open'); }
    function menuHTML(c) {
        const st = store(c);
        return `<h4 class="tc-sh">${NAME}</h4>
<div class="tc-row"><div><b>让 TA 记得这件事</b><small>把「埋了胶囊 / 刚打开了胶囊」悄悄告诉聊天里的 TA。封存的信，TA 在开启前不会透露。</small></div><button type="button" class="tc-sw${st.settings.sync ? ' on' : ''}" data-tc="toggle-sync" role="switch" aria-checked="${st.settings.sync}"><i></i></button></div>
<div class="tc-row"><div><b>开屏动画</b><small>每次进入时的流星与胶囊升起。点一下可以跳过。</small></div><button type="button" class="tc-sw${st.settings.splash !== false ? ' on' : ''}" data-tc="toggle-splash" role="switch" aria-checked="${st.settings.splash !== false}"><i></i></button></div>
<div class="tc-row"><div><b>信纸字体</b><small>和「自定义」里的字体预设共用，只作用于信纸。</small></div><select id="tc-font" class="tc-sel"><option value=""${!st.settings.font ? ' selected' : ''}>默认（手写楷体）</option><option value="__global"${st.settings.font === '__global' ? ' selected' : ''}>跟随全局</option>${(db.fontPresets || []).map(p => `<option value="${esc(p.name)}"${st.settings.font === p.name ? ' selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
<p class="tc-fine">关于时间锁：它是界面上的锁，不是加密。数据存在这台设备里，调快系统时间也能提前打开，请把它当作你们之间的约定。</p>
<p class="tc-fine">API：只有「请 TA 写信」和「听听 TA 怎么说」会调用，各 1 次。已累计 ${st.apiCalls} 次。</p>
<button type="button" class="tc-link2" data-tc="sheet-close">关闭</button>`;
    }
    function lockedHTML(cap, c) {
        const now = Date.now(), left = Math.max(0, Math.ceil((cap.openAt - now) / DAY)), since = Math.max(0, Math.floor((now - cap.sealedAt) / DAY));
        return `<h4 class="tc-sh">还没到时候</h4><div class="tc-lock">${capsuleSVG(cap.style, { filled: true })}<div><p><b>${zhFull(cap.openAt)}</b> 开启</p><p>还有 ${left} 天（${spanLabel(now, cap.openAt)}）</p><p>已经陪你们 ${since} 天</p></div></div>
<p class="tc-fine">${esc(cap.taName || nameOf(c))} 的信和你的信都已封口。到那天，你们要一起按住它，才能打开。</p><button type="button" class="tc-link2" data-tc="sheet-close">好的，再等等</button>`;
    }

    // ───────────────────────── 事件 ─────────────────────────
    function back(c) {
        const n = view.name;
        if (n === 'splash') endSplash();
        else if (n === 'shelf') close();
        else if (n === 'prep') showWrite(c);
        else if (n === 'write') { persist(); showShelf(c); }
        else showShelf(c);
    }
    function onClick(e) {
        const t = e.target.closest && e.target.closest('[data-tc]'); if (!t) return;
        const a = t.dataset.tc, c = curChat(); if (!c) return;
        const st = store(c), d = st.draft;
        if (a === 'skip-splash') endSplash();
        else if (a === 'back') back(c);
        else if (a === 'more') openSheet(menuHTML(c));
        else if (a === 'sheet-close') closeSheet();
        else if (a === 'toggle-splash') { st.settings.splash = st.settings.splash === false; persist(); openSheet(menuHTML(c)); }
        else if (a === 'toggle-sync') { st.settings.sync = !st.settings.sync; syncToChat(c); persist(); openSheet(menuHTML(c)); }
        else if (a === 'new') { if (t.dataset.fresh || view.name === 'read' || !st.draft) st.draft = newDraft(); showWrite(c); }
        else if (a === 'draft') { if (d && taReady(d) && (d.text || '').trim().length >= 5) showPrep(c); else showWrite(c); }
        else if (a === 'card') {
            const cap = capById(c, t.dataset.id); if (!cap) return;
            if (cap.status === 'opened') showReader(c, cap, 0, true);
            else if (isDue(cap)) showWake(c, cap);
            else { t.classList.remove('is-shake'); void t.offsetWidth; t.classList.add('is-shake'); openSheet(lockedHTML(cap, c)); }
        }
        else if (a === 'n-' || a === 'n+') { if (!d) return; d.mode = 'rel'; d.n = Math.max(1, Math.min(MAXN[d.unit], (d.n | 0) + (a === 'n+' ? 1 : -1))); refreshWhen(c); saveSoon(); }
        else if (a === 'unit') { if (!d) return; d.mode = 'rel'; d.unit = t.dataset.u; d.n = Math.max(1, Math.min(MAXN[d.unit], d.n | 0)); refreshWhen(c); saveSoon(); }
        else if (a === 'chip') { if (!d) return; d.mode = 'rel'; d.n = +t.dataset.n; d.unit = t.dataset.u; refreshWhen(c); saveSoon(); }
        else if (a === 'abs-toggle') { const el = $('tc-abs'); if (el) { el.classList.toggle('show'); if (el.classList.contains('show')) { try { el.focus(); if (el.showPicker) el.showPicker(); } catch (x) { } } } }
        else if (a === 'style') { if (!d) return; d.style = t.dataset.s; refreshWhen(c); saveSoon(); }
        else if (a === 'to-prep') {
            if (!d) return;
            const len = (d.text || '').trim().length;
            if (len < 5) { note('先写几句吧，哪怕很短'); return; }
            persist(); showPrep(c);
        }
        else if (a === 'back-write') showWrite(c);
        else if (a === 'skip') { const cap = view.id && capById(c, view.id); if (view.name === 'opening' && cap) showReader(c, cap, 0, false); else showShelf(c); }
        else if (a === 'bury-done') showShelf(c);
        else if (a === 'read-start') { const cap = capById(c, view.id); if (cap) showReader(c, cap, 0, false); }
        else if (a === 'rnext') { const cap = capById(c, view.id); if (cap) showReader(c, cap, view.idx + 1, view.fast); }
        else if (a === 'rprev') { const cap = capById(c, view.id); if (cap) showReader(c, cap, view.idx - 1, view.fast); }
        else if (a === 'all') { t.classList.add('all'); }
        else if (a === 'react') { const cap = capById(c, view.id); if (cap) genReaction(c, cap); }
        else if (a === 'to-shelf') showShelf(c);
        else if (a === 'del') {
            if (!window.confirm('删除后，这两封信就找不回来了。确定吗？')) return;
            st.capsules = st.capsules.filter(x => x.id !== t.dataset.id); syncToChat(c); persist(); showShelf(c); note('已删除');
        }
    }
    function onInput(e) {
        const c = curChat(); if (!c) return;
        const id = e.target.id;
        if (id === 'tc-font') { store(c).settings.font = e.target.value; applyFont(c); persist(); return; }
        const d = store(c).draft; if (!d) return;
        if (id === 'tc-text') { d.text = e.target.value; autosize(); refreshCount(); saveSoon(); }
        else if (id === 'tc-n') { const v = parseInt(e.target.value, 10); if (isFinite(v) && v >= 1) { d.mode = 'rel'; d.n = Math.min(MAXN[d.unit], v); refreshWhen(c); saveSoon(); } }
        else if (id === 'tc-abs') { const t = fromInput(e.target.value); if (t != null) { d.mode = 'abs'; d.absDate = e.target.value; refreshWhen(c); saveSoon(); } }
    }

    // ───────────────────────── 打开 / 关闭 ─────────────────────────
    function ensureUi() {
        if ($('tc-overlay')) return;
        document.body.insertAdjacentHTML('beforeend', `
<div class="tc-overlay" id="tc-overlay" data-dmx aria-hidden="true">
  <section class="tc-panel" id="tc-panel" data-view="shelf" role="dialog" aria-modal="true" aria-label="${NAME}">
    <div class="tc-sky" aria-hidden="true">${skyHTML()}</div>
    <header class="tc-bar">
      <button type="button" class="tc-ib" data-tc="back" aria-label="返回">‹</button>
      <div class="tc-title"><i>Time Capsule</i><span>${NAME}</span></div>
      <button type="button" class="tc-ib tc-more" data-tc="more" aria-label="更多">···</button>
    </header>
    <main class="tc-scroll" id="tc-scroll"><div id="tc-body"></div></main>
    <div class="tc-sheet" id="tc-sheet"></div>
    <div class="tc-note" id="tc-note" role="status"></div>
  </section>
</div>`);
        const ov = $('tc-overlay');
        ov.addEventListener('click', e => { if (e.target.id === 'tc-sheet') { closeSheet(); return; } onClick(e); });
        ov.addEventListener('input', onInput);
        ov.addEventListener('change', onInput);
        ov.addEventListener('keydown', e => { if (e.key === 'Escape') { const s = $('tc-sheet'); if (s.classList.contains('is-open')) closeSheet(); else { const c = curChat(); if (c) back(c); else close(); } } });
    }
    function open() {
        const c = getChat();
        if (!c) { toast(`${NAME}目前只支持角色私聊。`); return; }
        ensureUi(); curId = c.id; store(c); applyFont(c);
        const o = $('tc-overlay'); o.classList.add('is-open'); o.setAttribute('aria-hidden', 'false');
        closeSheet();
        if (store(c).settings.splash !== false && !reduceMotion()) playSplash(c); else showShelf(c);
    }
    function close() {
        const o = $('tc-overlay'); if (!o) return;
        run++; closeSheet(); persist(); clearTimeout(splashTimer);
        const sp = $('tc-splash'); if (sp) sp.remove(); const pn = $('tc-panel'); if (pn) pn.classList.remove('is-splash');
        o.classList.remove('is-open'); o.setAttribute('aria-hidden', 'true');
        setBody('');
        refreshTile();
    }
    window.openTimeCapsule = open;

    // ───────────────────────── 聊天拓展面板入口（放在那天旁边） ─────────────────────────
    const ICON_TILE = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none"/><g fill="none"><path fill="currentColor" d="M11.76 22.24c-3.77 0-5.65 0-6.83-1.17S3.76 18 3.76 14.24V9.78c0-3.74 0-5.6 1.16-6.78c1.16-1.16 3.02-1.18 6.76-1.22l1.68-.02v6.8h6.76l.12 7.28l-2.18-1.69l-1.55 2.28l-2.88.73l1.94 3.02l-.4 2.06z" opacity=".2"/><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M20.12 11.17v-.04c0-1.66 0-2.5-.32-3.24c-.31-.75-.9-1.33-2.1-2.49l-.57-.55L16.3 4c-.96-.97-1.45-1.45-2.04-1.74l-.48-.2c-.62-.21-1.3-.21-2.67-.21c-3.13 0-4.7 0-5.78.83a4 4 0 0 0-.73.73c-.83 1.08-.83 2.65-.83 5.78v5.36c0 3.46 0 5.19 1 6.32l.36.36c1.13 1 2.86 1 6.32 1"/><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M13.16 2.37v2.45c0 1.89 0 2.83.58 3.42s1.53.58 3.42.58h2.45m-3.76 7.59l-.92.15c-.85.13-1.27.2-1.36.5c-.1.28.2.59.81 1.2l.66.65c.17.18.26.26.3.38s.02.24-.02.48l-.15.92c-.13.85-.2 1.27.05 1.45s.63-.01 1.4-.4l.82-.42c.22-.12.34-.17.46-.17s.23.05.45.17l.83.42c.76.39 1.14.58 1.39.4s.18-.6.05-1.45l-.15-.92c-.04-.24-.06-.37-.02-.48c.04-.12.13-.2.3-.38l.66-.66c.6-.6.9-.9.81-1.2c-.1-.3-.51-.36-1.36-.5l-.92-.14q-.34-.04-.46-.13c-.1-.07-.16-.18-.27-.4l-.42-.83c-.4-.76-.59-1.14-.9-1.14c-.3 0-.5.38-.89 1.14l-.42.83q-.14.31-.26.4c-.1.07-.23.1-.47.13"/></g></svg>';
    function injectTile() {
        if ($('time-capsule-btn')) return;
        const panel = $('chat-expansion-panel'); if (!panel) return;
        const tile = document.createElement('div');
        tile.className = 'expansion-item'; tile.id = 'time-capsule-btn'; tile.setAttribute('role', 'button'); tile.tabIndex = 0;
        tile.innerHTML = `<div class="expansion-item-icon"><span style="display:flex;color:#555">${ICON_TILE}</span></div><span class="expansion-item-name">${NAME}</span>`;
        const anchor = ['that-day-btn', 'task-buddy-btn', 'mood-stamp-btn', 'heart-letter-btn', 'offline-theater-btn'].map($).find(x => x && x.parentNode), grid = panel.querySelector('.expansion-grid');
        if (anchor) anchor.insertAdjacentElement('afterend', tile);
        else if (grid) grid.appendChild(tile);
        else return;
        tile.addEventListener('click', open);
        tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
        // 面板顺序被用户自定义过时，让新按钮跟在「那天」后面
        try {
            const L = db.expansionLayout;
            if (L && Array.isArray(L.order) && L.order.length && !L.order.includes('time-capsule-btn')) {
                let i = L.order.indexOf('that-day-btn'); if (i < 0) i = L.order.indexOf('task-buddy-btn'); if (i < 0) i = L.order.indexOf('mood-stamp-btn');
                if (i >= 0) L.order.splice(i + 1, 0, 'time-capsule-btn'); else L.order.push('time-capsule-btn');
            }
        } catch (e) { }
    }
    // 有胶囊到期时，图标右上角冒一个金色小点（只是提醒，不会自动打开）
    function refreshTile() {
        const b = $('time-capsule-btn'); if (!b) return;
        let c = null; try { c = getChat(); } catch (e) { }
        const has = !!(c && c.timeCapsule && dueCount(c) > 0);
        const ic = b.querySelector('.expansion-item-icon'); let dot = b.querySelector('.tc-dot');
        if (has && !dot && ic) ic.insertAdjacentHTML('beforeend', '<i class="tc-dot"></i>');
        else if (!has && dot) dot.remove();
    }
    // 到期的那一刻提醒一次（只提醒当前聊天里的 TA）
    function checkDue() {
        let c = null; try { c = getChat(); } catch (e) { }
        if (!c || !c.timeCapsule) return;
        const fresh = store(c).capsules.filter(x => isDue(x) && !x.notified);
        if (!fresh.length) return;
        fresh.forEach(x => { x.notified = true; });
        syncToChat(c); persist();
        if (isOpen() && curId === c.id && view.name === 'shelf') showShelf(c);
        else toast(`${NAME}到期了，可以和${nameOf(c)}一起打开`);
    }
    function boot() {
        injectTile(); refreshTile(); checkDue();
        if (!window.__tcTimer) window.__tcTimer = setInterval(() => { injectTile(); refreshTile(); checkDue(); }, 2500);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
