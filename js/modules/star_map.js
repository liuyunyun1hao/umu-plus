// 星图：聊天设置顶部的头像区 ↔ 星图（js/modules/star_map.js）
// 数据：character.starMap = { together:'YYYY-MM-DD', meet:'YYYY-MM-DD'(自订相遇日，空=按第一条消息),  stars:[], pending:[], consts:[], declined:[], invite:true }
//   stars   = [{ id, title, date, note, by:'me'|'char', kind:'star'|'together', ts, wasFuture?, litShown? }]
//   pending = CHAR 发来、等用户点亮的邀请（同 stars 结构）
//   consts  = 星座 [{ id, name, ids:[starId...] }]
// 接入方式（不需要改 chat_ai.js / chat_ai_prompt.js）：
//   1) 包装 collectFeaturePrompts：把「星图说明 + 邀请格式」塞进互动功能区
//   2) 包装 calendarApplyAiCommands：先解析 [xx邀请点亮星星：标题|日期|一句话]
//   3) 包装 loadSettingsToSidebar：每次打开聊天设置时挂载 / 重置
(function () {
    'use strict';
    if (window.__starMapLoaded) return;
    window.__starMapLoaded = true;

    const DAY = 86400000;
    const RM = !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);   // 系统设了「减少动态效果」就不放流星/涟漪/闪光
    const $ = (s, r) => (r || document).querySelector(s);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const toast = m => { try { (window.showToast || alert)(m); } catch (e) { } };
    const uid = p => p + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const save = () => { try { return saveData(); } catch (e) { } };
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const parseYmd = s => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || ''); if (!m) return null; const d = new Date(+m[1], +m[2] - 1, +m[3]); return ymd(d) === s ? d : null; };
    const today0 = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
    const dayDiff = (a, b) => Math.round((a - b) / DAY);
    const fmtNum = n => Number(n || 0).toLocaleString('en-US');
    const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) >>> 0; return h; };
    const curChat = () => {
        try { return (db.characters || []).find(c => c.id === currentChatId) || null; } catch (e) { return null; }
    };
    const cname = chat => chat.remarkName || chat.realName || 'TA';

    function normDate(t) {
        t = String(t || '').trim(); let m, r = '';
        if ((m = t.match(/(\d{4})\s*[-/.年]\s*(\d{1,2})\s*[-/.月]\s*(\d{1,2})/))) r = `${m[1]}-${pad(+m[2])}-${pad(+m[3])}`;
        else if ((m = t.match(/(\d{1,2})\s*[月/]\s*(\d{1,2})/))) r = `${new Date().getFullYear()}-${pad(+m[1])}-${pad(+m[2])}`;
        return parseYmd(r) ? r : '';
    }
    function sm(chat) {
        if (!chat.starMap || typeof chat.starMap !== 'object') chat.starMap = {};
        const m = chat.starMap;
        m.together = m.together || '';
        m.meet = m.meet || '';
        ['stars', 'pending', 'consts', 'declined'].forEach(k => { if (!Array.isArray(m[k])) m[k] = []; });
        return m;
    }

    // 星图数据跟着角色走，不跟着聊天存档分支走
    try { if (typeof CHAT_ARCHIVE_META_KEYS !== 'undefined') CHAT_ARCHIVE_META_KEYS.add('starMap'); } catch (e) { }

    // ---------- 聊天数据统计 ----------
    function stats(chat) {
        let me = 0, ta = 0, first = 0;
        for (const m of chat.history || []) {
            if (!m || m.isThinking || m.role === 'system') continue;
            const c = typeof m.content === 'string' ? m.content : '';
            if (/^\s*\[system(-display)?:/.test(c)) continue;
            if (m.role === 'user') me++; else if (m.role === 'assistant') ta++; else continue;
            if (m.timestamp && (!first || m.timestamp < first)) first = m.timestamp;
        }
        return { me, ta, total: me + ta, first };
    }
    function startInfo(chat, st) {
        const map = sm(chat);
        const includeFirstDay = map.includeFirstDay !== false;
        const t = parseYmd(map.together);
        if (t) return { date: t, label: '在一起', word: '在一起', includeFirstDay };
        const mt = parseYmd(map.meet);
        if (mt) return { date: mt, label: '相遇', word: '相遇', includeFirstDay };
        if (st.first) { const d = new Date(st.first); d.setHours(0, 0, 0, 0); return { date: d, label: '相遇', word: '相遇', includeFirstDay }; }
        return null;
    }
    function elapsedDays(date, start) {
        return dayDiff(date, start.date) + (start.includeFirstDay ? 1 : 0);
    }
    function relText(dateStr, start) {
        const d = parseYmd(dateStr); if (!d || !start) return '';
        const diff = dayDiff(d, start.date);
        if (diff < 0) return `${start.word}前 ${-diff} 天`;
        if (diff === 0 && !start.includeFirstDay) return `${start.word}当天`;
        return `${start.word}第 ${diff + (start.includeFirstDay ? 1 : 0)} 天`;
    }

    // ---------- 运行时状态 ----------
    const S = {
        open: false, chat: null, raf: 0, rot: 0, vel: 0, drag: null, items: [], hits: [], pos: {},
        sel: null, linking: null, focusConst: null, focusUntil: 0, w: 300, h: 300, ry: 0.5, rx: -0.28, vy: 0, vx: 0,
        rt: new Map(), birth: new Set(), seen: false, dust: [], sprite: null, el: {}, darkModeBeforeMap: null, stat: { total: 0, me: 0, ta: 0, first: 0 }, start: null
    };
    // 星圖只限制橫向溢出與拖動，設定頁仍保留正常的上下捲動。
    let horizontalPanLock = null;
    function lockHorizontalPan() {
        if (horizontalPanLock) return;
        const html = document.documentElement, body = document.body;
        const content = $('#chat-settings-screen .content');
        const saveStyle = el => el && ({ el, overflowX: el.style.overflowX, touchAction: el.style.touchAction });
        horizontalPanLock = { html: saveStyle(html), body: saveStyle(body), content: saveStyle(content) };
        [html, body, content].filter(Boolean).forEach(el => {
            el.style.overflowX = 'hidden';
            el.style.touchAction = 'pan-y pinch-zoom';
        });
    }
    function unlockHorizontalPan() {
        if (!horizontalPanLock) return;
        [horizontalPanLock.html, horizontalPanLock.body, horizontalPanLock.content].filter(Boolean).forEach(s => {
            if (!s.el.isConnected && s.el !== document.documentElement && s.el !== document.body) return;
            s.el.style.overflowX = s.overflowX;
            s.el.style.touchAction = s.touchAction;
        });
        horizontalPanLock = null;
    }
    // 3D：每颗星是球体里的一个点，拖动时整个球一起转（yaw 左右 / pitch 上下，不限角度）
    const rng = seed => { let a = seed >>> 0; return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }; };
    function placeStar(seed, taken) {
        const r = rng(hash(seed) + 17); let best = null, bs = -9;
        for (let i = 0; i < 28; i++) {
            const z = r() * 2 - 1, ph = r() * 6.2832, q = Math.sqrt(1 - z * z), d = [q * Math.cos(ph), z, q * Math.sin(ph)], rad = 0.55 + 0.45 * r();
            let mx = -1;
            taken.forEach(t => { const n = Math.hypot(t[0], t[1], t[2]) || 1; const dot = (d[0] * t[0] + d[1] * t[1] + d[2] * t[2]) / n; if (dot > mx) mx = dot; });
            if (-mx > bs) { bs = -mx; best = [d[0] * rad, d[1] * rad, d[2] * rad]; }
        }
        return best.map(v => Math.round(v * 1000) / 1000);
    }
    function rrect(ctx, x, y, w, h, r) {
        ctx.moveTo(x + r, y); ctx.lineTo(x + w - r, y); ctx.quadraticCurveTo(x + w, y, x + w, y + r); ctx.lineTo(x + w, y + h - r);
        ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h); ctx.lineTo(x + r, y + h); ctx.quadraticCurveTo(x, y + h, x, y + h - r);
        ctx.lineTo(x, y + r); ctx.quadraticCurveTo(x, y, x + r, y);
    }

    // ---------- 构建 items（环、角度） ----------
    function buildItems() {
        const chat = S.chat, map = sm(chat), st = stats(chat), tod = ymd(today0());
        const taken = []; let dirty = false;
        map.stars.concat(map.pending).forEach(x => { if (Array.isArray(x.p)) taken.push(x.p); });
        const meetD = parseYmd(map.meet), hasAuto = !!(meetD || st.first);
        if (Array.isArray(map.autoP)) taken.push(map.autoP);
        if (hasAuto && !Array.isArray(map.autoP)) { map.autoP = placeStar('auto_first', taken); taken.push(map.autoP); dirty = true; }
        map.stars.concat(map.pending).forEach(x => { if (!Array.isArray(x.p)) { x.p = placeStar(x.id, taken); taken.push(x.p); dirty = true; } });
        if (dirty) save();
        const list = [];
        if (hasAuto) list.push({ id: 'auto_first', title: meetD ? '相遇' : '第一次说话', date: meetD ? map.meet : ymd(new Date(st.first)), note: '故事开始的地方', auto: true, meet: !!meetD, by: 'sys', p: map.autoP });
        map.stars.forEach(x => list.push({ ...x }));
        map.pending.forEach(x => list.push({ ...x, pending: true }));
        list.forEach(x => { x.future = !x.pending && x.date > tod; });
        S.items = list; S.stat = st; S.start = startInfo(chat, st);
    }

    // ---------- 通知聊天 ----------
    function notify(chat, display, context) {
        const now = Date.now();
        const disp = { id: `msg_star_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'system', content: `[system-display:${display}]`, timestamp: now, isContextDisabled: true };
        chat.history.push(disp);
        if (context) {
            const c = `[system: ${context}]`;
            chat.history.push({ id: `msg_starctx_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'user', content: c, parts: [{ type: 'text', text: c }], timestamp: now + 1 });
        }
        try { if (typeof currentChatId !== 'undefined' && currentChatId === chat.id && typeof addMessageBubble === 'function') addMessageBubble(disp, chat.id, 'private'); } catch (e) { }
    }

    // ---------- 提示词 / AI 指令 ----------
    function promptText(character) {
        try {
            const map = character.starMap || {};
            if (map.invite === false) return '';
            const my = character.myName || '用户';
            const rn = character.realName || cname(character);
            const stars = (map.stars || []).slice().sort((a, b) => b.date.localeCompare(a.date)).slice(0, 12).map(s => `- ${s.date} ${s.title}`);
            const pend = (map.pending || []).map(p => p.title);
            const dec = (map.declined || []).slice(-6);
            let t = `[星图·你们的共享星星]\n你和${my}的聊天设置页有一张「星图」，每颗星星是一个值得记住的瞬间（纪念日、第一次、甜蜜的话……）。今天是 ${ymd(new Date())}。\n`;
            if (map.meet) t += `你们相遇的日子：${map.meet}\n`;
            if (map.together) t += `在一起的日子：${map.together}\n`;
            if (stars.length) t += `已点亮的星星：\n${stars.join('\n')}\n`;
            if (pend.length) t += `等${my}确认的邀请：${pend.join('、')}（不要重复邀请）\n`;
            if (dec.length) t += `${my}婉拒过：${dec.join('、')}（别再邀请类似的）\n`;
            t += `当聊天里出现真正值得纪念的瞬间时，你可以偶尔邀请${my}把它点亮成一颗新星：[${rn}邀请点亮星星：标题|YYYY-MM-DD|一句话]。标题 12 字以内，一句话 40 字以内，用你自己的口吻写；日期是事情发生的日子，约定好的未来纪念日可以写未来的日期。要很克制，不要每轮都发，不要重复已有的星星。看到 [system: …点亮了…星…] 是${my}自己点亮的，自然回应即可。`;
            return t;
        } catch (e) { return ''; }
    }
    const INVITE_RE = /[\[【][^\[\]【】]*?邀[请請][^\[\]【】：:|]{0,8}?[点點]亮[^\[\]【】：:|]{0,6}?星[^\[\]【】：:|]{0,3}\s*[：:]\s*([^|\]】]+?)\s*(?:\|\s*([^|\]】]*?)\s*)?(?:\|\s*([^|\]】]*?)\s*)?[\]】]/g;
    function applyAi(chat, text) {
        if (!chat || typeof text !== 'string' || !/[点點]亮/.test(text)) return text;
        const map = sm(chat);
        if (map.invite === false) return text.replace(INVITE_RE, '').replace(/\n{3,}/g, '\n\n');
        let added = [];
        text = text.replace(INVITE_RE, (all, a, b, c) => {
            let title = String(a || '').trim().slice(0, 20), date = '', note = '';
            if (normDate(b)) { date = normDate(b); note = c || ''; }
            else if (normDate(c)) { date = normDate(c); note = b || ''; }
            else { date = ymd(new Date()); note = b || c || ''; }
            if (!title) return '';
            const dup = [...map.stars, ...map.pending].some(s => s.title === title || (s.date === date && (s.title.includes(title) || title.includes(s.title))));
            if (dup || map.pending.length >= 5) return '';
            const p = { id: uid('st_'), title, date, note: String(note).trim().slice(0, 80), by: 'char', kind: 'star', ts: Date.now() };
            map.pending.push(p); added.push(p);
            return '';
        });
        if (added.length) {
            added.forEach(p => notify(chat, `✦ ${cname(chat)}想把「${p.title}」记成一颗星星，去星图点亮吧`, null));
            save();
            toast(`✦ ${cname(chat)}邀请你点亮一颗新星`);
            if (S.chat && S.chat.id === chat.id) { buildItems(); renderAll(); }
        }
        return text.replace(/\n{3,}/g, '\n\n');
    }
    function hook() {
        try {
            if (typeof collectFeaturePrompts === 'function' && !collectFeaturePrompts.__sm) {
                const o = collectFeaturePrompts;
                const w = function (character) {
                    let r = o.apply(this, arguments);
                    try {
                        const t = promptText(character);
                        if (t) r = /<\/互动功能>/.test(r) ? r.replace('</互动功能>', () => t + '\n\n</互动功能>') : '<互动功能>\n' + t + '\n</互动功能>\n\n' + r;
                    } catch (e) { }
                    return r;
                };
                w.__sm = true; window.collectFeaturePrompts = w;
            }
        } catch (e) { console.warn('[星图] prompt hook', e); }
        try {
            const o = window.calendarApplyAiCommands;
            if (!o || !o.__sm) {
                const w = function (chat, text) {
                    try { text = applyAi(chat, text); } catch (e) { console.warn('[星图] ai cmd', e); }
                    return typeof o === 'function' ? o.call(this, chat, text) : text;
                };
                w.__sm = true; window.calendarApplyAiCommands = w;
            }
        } catch (e) { console.warn('[星图] cmd hook', e); }
        try {
            if (typeof loadSettingsToSidebar === 'function' && !loadSettingsToSidebar.__sm) {
                const o = loadSettingsToSidebar;
                const w = function () {
                    const r = o.apply(this, arguments);
                    try { mount(); reset(); } catch (e) { console.warn('[星图] mount', e); }
                    return r;
                };
                w.__sm = true; window.loadSettingsToSidebar = w;
            }
        } catch (e) { console.warn('[星图] settings hook', e); }
    }

    // ---------- 增删改 ----------
    function addOrEdit(data, editId) {
        const chat = S.chat, map = sm(chat);
        const { title, date, note, kind } = data;
        let star = editId ? map.stars.find(s => s.id === editId) : null;
        const wasTogether = star && star.kind === 'together';
        if (kind === 'together') map.stars.forEach(s => { if (s.kind === 'together' && s !== star) s.kind = 'star'; });
        if (star) { Object.assign(star, { title, date, note, kind }); }
        else {
            star = { id: uid('st_'), title, date, note, by: 'me', kind, ts: Date.now(), wasFuture: date > ymd(today0()) };
            map.stars.push(star); S.birth.add(star.id);
            notify(chat, `✦ ${chat.myName || '你'}点亮了一颗星星「${title}」`, `${chat.myName || '用户'}在你们的星图里点亮了一颗新星：「${title}」（${date}）${note ? '，写着：' + note : ''}`);
        }
        if (kind === 'together') map.together = date; else if (wasTogether) map.together = '';
        save(); buildItems(); renderAll();
    }
    function removeStar(id) {
        const chat = S.chat, map = sm(chat);
        const s = map.stars.find(x => x.id === id);
        if (s && s.kind === 'together') map.together = '';
        map.stars = map.stars.filter(x => x.id !== id);
        map.consts.forEach(c => { c.ids = c.ids.filter(i => i !== id); });
        map.consts = map.consts.filter(c => c.ids.length >= 2);
        S.rt.delete(id);
        save(); buildItems(); renderAll();
    }
    function lightPending(id) {
        const chat = S.chat, map = sm(chat);
        const p = map.pending.find(x => x.id === id); if (!p) return;
        map.pending = map.pending.filter(x => x.id !== id);
        map.stars.push({ id: p.id, title: p.title, date: p.date, note: p.note, by: 'char', kind: 'star', ts: Date.now(), wasFuture: p.date > ymd(today0()) });
        S.birth.add(p.id);
        notify(chat, `✦ ${chat.myName || '你'}点亮了「${p.title}」`, `${chat.myName || '用户'}接受了你的邀请，点亮了星图里的新星：「${p.title}」（${p.date}）`);
        save(); buildItems(); renderAll();
    }
    function declinePending(id) {
        const chat = S.chat, map = sm(chat);
        const p = map.pending.find(x => x.id === id); if (!p) return;
        map.pending = map.pending.filter(x => x.id !== id);
        map.declined.push(p.title); map.declined = map.declined.slice(-12);
        save(); buildItems(); renderAll();
    }

    // ---------- DOM ----------
    const ICON_STAR = '<svg viewBox="0 0 24 24" width="18" height="18"><path d="M12 2C12.8 7.5 16.5 11.2 22 12C16.5 12.8 12.8 16.5 12 22C11.2 16.5 7.5 12.8 2 12C7.5 11.2 11.2 7.5 12 2Z" fill="currentColor"/></svg>';
    const ICON_X = '<svg viewBox="0 0 24 24" width="16" height="16"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/></svg>';

    function mount() {
        const sec = $('#chat-settings-screen .kkt-profile-section');
        if (!sec) return false;
        if (sec.querySelector('.smap-stage')) return true;
        sec.classList.add('smap-host');
        const btn = document.createElement('button');
        btn.type = 'button'; btn.className = 'smap-toggle'; btn.setAttribute('aria-label', '星图 Stargaze');
        btn.innerHTML = '<span class="smap-tl">Stargaze</span><i class="smap-dot" hidden></i>';
        const stage = document.createElement('div');
        stage.className = 'smap-stage'; stage.hidden = true;
        stage.innerHTML = `
            <div class="smap-bg"></div>
            <canvas class="smap-canvas"></canvas>
            <img class="smap-core" alt="">
            <div class="smap-banner" hidden></div>
            <div class="smap-info"><div class="smap-days"></div><div class="smap-chips"></div></div>
            <div class="smap-card" hidden></div>
            <div class="smap-sheet" hidden></div>`;
        const bar = document.createElement('div');
        bar.className = 'smap-bar';
        bar.innerHTML = `<button type="button" class="smap-fab" data-a="menu" aria-label="星图功能">Starlight</button>
            <div class="smap-menu" hidden>
                <button type="button" data-a="add"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3c.6 5 4 8.4 9 9-5 .6-8.4 4-9 9-.6-5-4-8.4-9-9 5-.6 8.4-4 9-9z"/></svg>点亮新星</button>
                <button type="button" data-a="stars"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.6l2.5 5.2 5.7.8-4.1 4 1 5.7-5.1-2.7-5.1 2.7 1-5.7-4.1-4 5.7-.8z"/></svg>我们的星星</button>
                <button type="button" data-a="consts"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5.5 17.5L10 8l8 4.5"/><circle cx="5.5" cy="17.5" r="1.7"/><circle cx="10" cy="8" r="1.7"/><circle cx="18" cy="12.5" r="1.7"/></svg>我们的星座</button>
                <button type="button" data-a="meet"><svg viewBox="0 0 24 24" aria-hidden="true"><rect x="4" y="5.5" width="16" height="14.5" rx="3.5"/><path d="M4 10.5h16M8.5 3.5v4M15.5 3.5v4"/></svg>设定相遇日</button>
                <button type="button" class="smap-menu-setting" data-a="toggle-first-day" role="switch" aria-checked="true"><span>包含首日</span><i class="smap-menu-switch" aria-hidden="true"></i></button>
                <button type="button" class="smap-menu-setting" data-a="toggle-auto-night" role="switch" aria-checked="true"><span>自动夜间</span><i class="smap-menu-switch" aria-hidden="true"></i></button>
            </div>`;
        bar.appendChild(btn);
        sec.appendChild(bar); sec.appendChild(stage);
        S.el = { sec, btn, stage, cv: $('.smap-canvas', stage), core: $('.smap-core', stage), banner: $('.smap-banner', stage), days: $('.smap-days', stage), chips: $('.smap-chips', stage), card: $('.smap-card', stage), menu: $('.smap-menu', bar), sheet: $('.smap-sheet', stage), dot: $('.smap-dot', btn) };
        btn.addEventListener('click', () => S.open ? closeStage() : openStage());
        stage.addEventListener('click', onStageClick);
        bar.addEventListener('click', onStageClick);
        stage.addEventListener('change', e => {
            const t = e.target;
            if (t && t.classList && t.classList.contains('smap-f-invite') && S.chat) { sm(S.chat).invite = t.checked; save(); }
        });
        bindCanvas(S.el.cv);
        applyTheme(); watchTheme();
        return true;
    }
    // 判断页面当前是日间还是夜间：沿着父级往上找第一个不透明的背景色，算亮度
    function isDark(el) {
        try {
            for (let n = el; n && n.nodeType === 1; n = n.parentElement) {
                const m = getComputedStyle(n).backgroundColor.match(/rgba?\(([^)]+)\)/);
                if (!m) continue;
                const p = m[1].split(/[ ,\/]+/).filter(Boolean).map(parseFloat);
                if ((p.length > 3 ? p[3] : 1) > 0.5) return (0.299 * p[0] + 0.587 * p[1] + 0.114 * p[2]) < 140;
            }
            return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
        } catch (e) { return false; }
    }
    function applyTheme() { if (S.el.sec) S.el.sec.setAttribute('data-smap-theme', isDark(S.el.sec) ? 'dark' : 'light'); }
    function currentDarkMode() {
        const valid = ['off', 'on', 'auto'];
        if (typeof db !== 'undefined' && valid.includes(db.darkMode)) return db.darkMode;
        try { const mode = localStorage.getItem('uwu_dark_mode'); if (valid.includes(mode)) return mode; } catch (_) { }
        return 'off';
    }
    function enableMapNight(chat) {
        if (!chat || sm(chat).autoNight === false) return;
        if (S.darkModeBeforeMap === null) S.darkModeBeforeMap = currentDarkMode();
        if (typeof window.applyDarkMode === 'function') window.applyDarkMode('on');
        else document.documentElement.setAttribute('data-ui', 'dark');
        applyTheme();
    }
    function restoreMapNight() {
        if (S.darkModeBeforeMap === null) return;
        const previous = S.darkModeBeforeMap; S.darkModeBeforeMap = null;
        if (typeof window.applyDarkMode === 'function') window.applyDarkMode(previous);
        else document.documentElement.setAttribute('data-ui', previous === 'on' ? 'dark' : 'light');
        applyTheme();
    }
    function watchTheme() {
        if (window.__smapThemeWatch) return; window.__smapThemeWatch = true;
        try {
            const mo = new MutationObserver(() => applyTheme());
            [document.documentElement, document.body].forEach(n => n && mo.observe(n, { attributes: true, attributeFilter: ['class', 'style', 'data-theme', 'data-mode'] }));
            if (window.matchMedia) matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
        } catch (e) { }
    }
    function reset() {
        S.chat = curChat();
        closeStage(true);
        if (S.chat) { buildItems(); refreshDot(); }
    }
    function refreshDot() {
        if (!S.el.dot || !S.chat) return;
        S.el.dot.hidden = sm(S.chat).pending.length === 0;
    }
    function openStage() {
        const chat = curChat(); if (!chat) return;
        if (S.closeTimer) { clearTimeout(S.closeTimer); S.closeTimer = 0; }
        lockHorizontalPan();
        applyTheme();
        S.chat = chat; enableMapNight(chat);
        S.nextMeteor = 0; S.meteor = null;
        S.open = true; S.seen = false; S.rt.clear(); S.linking = null; S.sel = null; S.ry = 0.5; S.rx = -0.28; S.vy = 0.012; S.vx = 0;
        const { sec, stage, btn, core } = S.el;
        const av = $('#setting-char-avatar-preview'); if (av) core.src = av.src;
        stage.classList.remove('smap-closing');
        sec.classList.add('smap-open'); stage.hidden = false; btn.innerHTML = '<span class="smap-tl">Return</span><i class="smap-dot" hidden></i>'; S.el.dot = $('.smap-dot', btn);
        resize();
        buildItems(); checkLit(); renderAll(true);
        if (!S.raf) S.raf = requestAnimationFrame(frame);
        clearInterval(S.tickT); S.tickT = setInterval(tick, 1000);
    }
    function closeStage(silent) {
        S.open = false;
        restoreMapNight();
        unlockHorizontalPan();
        const { sec, stage, btn } = S.el; if (!sec) return;
        if (S.closeTimer) { clearTimeout(S.closeTimer); S.closeTimer = 0; }
        if (silent) {
            sec.classList.remove('smap-open', 'smap-closing');
            stage.hidden = true;
        } else {
            stage.hidden = false;
            stage.classList.add('smap-closing');
            S.closeTimer = setTimeout(() => {
                S.closeTimer = 0;
                if (!S.open) {
                    stage.hidden = true;
                    stage.classList.remove('smap-closing');
                    sec.classList.remove('smap-open');
                }
            }, RM ? 0 : 340);
        }
        btn.innerHTML = '<span class="smap-tl">Stargaze</span><i class="smap-dot" hidden></i>'; S.el.dot = $('.smap-dot', btn);
        S.linking = null; closeCard(); closeSheet(); closeMenu();
        if (S.raf) { cancelAnimationFrame(S.raf); S.raf = 0; }
        clearInterval(S.tickT); S.tickT = 0;
        if (!silent) refreshDot();
    }
    function checkLit() {
        const map = sm(S.chat), tod = ymd(today0()); let changed = false;
        map.stars.forEach(s => {
            if (s.wasFuture && !s.litShown && s.date <= tod) { s.litShown = true; S.birth.add(s.id); changed = true; toast(`✦「${s.title}」今天亮起来啦`); }
        });
        if (changed) save();
    }

    // ---------- 渲染 UI 文字区 ----------
    function countUp(el, to) {
        const t0 = performance.now(), dur = 900;
        const step = now => { const p = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - p, 3); el.textContent = fmtNum(Math.round(to * e)); if (p < 1 && S.open) requestAnimationFrame(step); };
        requestAnimationFrame(step);
    }
    function renderAll(animate) {
        if (!S.open) { refreshDot(); return; }
        const chat = S.chat, map = sm(chat), st = S.stat, start = S.start;
        const days = start ? elapsedDays(today0(), start) : 0;
        const lit = map.stars.length + ((st.first || parseYmd(map.meet)) ? 1 : 0);
        S.el.days.innerHTML = start && days >= 0
            ? `<div class="smap-days-t">我们已经${start.word === '在一起' ? '在一起' : '相遇'}</div><div class="smap-days-n"><b data-n="${days}">${animate ? 0 : fmtNum(days)}</b><span>天</span><em class="smap-hms"><i data-u="h">${pad(new Date().getHours())}</i>时<i data-u="m">${pad(new Date().getMinutes())}</i>分<i data-u="s">${pad(new Date().getSeconds())}</i>秒</em></div>`
            : `<div class="smap-days-t">点右下角 ✦ 设定相遇的日子</div>`;
        S.el.chips.innerHTML = `<span>💬 <b data-n="${st.total}">${animate ? 0 : fmtNum(st.total)}</b> 句悄悄话</span><span>你 <b data-n="${st.me}">${animate ? 0 : fmtNum(st.me)}</b> · TA <b data-n="${st.ta}">${animate ? 0 : fmtNum(st.ta)}</b></span><span>✦ <b>${lit}</b> 颗星</span>`;
        if (animate) S.el.stage.querySelectorAll('b[data-n]').forEach(b => countUp(b, +b.dataset.n));
        renderBanner();
        if (S.sel) { if (S.items.some(i => i.id === S.sel)) openCard(S.sel); else closeCard(); }
        refreshDot();
    }
    function tick() {
        if (!S.open || !S.start) return;
        const el = S.el.days, n = new Date(), set = (u, v) => { const x = el.querySelector(`[data-u="${u}"]`); if (x) x.textContent = pad(v); };
        set('h', n.getHours()); set('m', n.getMinutes()); set('s', n.getSeconds());
        const b = el.querySelector('b[data-n]');
        if (b && +b.dataset.n !== elapsedDays(today0(), S.start)) { buildItems(); renderAll(); }
    }
    function renderBanner() {
        const b = S.el.banner, map = sm(S.chat);
        if (S.linking) {
            b.hidden = false; b.className = 'smap-banner smap-linking';
            b.innerHTML = `<span>连线中 · 已选 ${S.linking.ids.length} 颗</span>${S.linking.ids.length ? '<button type="button" class="smap-mini" data-a="link-undo">撤销</button>' : ''}<button type="button" class="smap-mini" data-a="link-done">完成</button><button type="button" class="smap-mini" data-a="link-cancel">取消</button>`;
        } else if (map.pending.length) {
            b.hidden = false; b.className = 'smap-banner smap-invite';
            b.innerHTML = `<i class="smap-pulse"></i><span>${esc(cname(S.chat))} 邀请你点亮 ${map.pending.length} 颗新星</span><button type="button" class="smap-mini" data-a="view-pending">查看</button>`;
        } else b.hidden = true;
    }

    // ---------- 卡片 ----------
    function openCard(id) {
        const it = S.items.find(x => x.id === id); if (!it) return closeCard();
        S.sel = id;
        const chat = S.chat; let sub, who = '';
        const rel = S.start ? ' · ' + relText(it.date, S.start) : '';
        if (it.pending) sub = `${it.date}${rel}${dayDiff(parseYmd(it.date), today0()) > 0 ? ' · 还有 ' + dayDiff(parseYmd(it.date), today0()) + ' 天' : ''}`;
        else if (it.future) sub = `${it.date} · 还有 ${dayDiff(parseYmd(it.date), today0())} 天，到那天会亮起来`;
        else sub = `${it.date}${S.start ? ' · ' + relText(it.date, S.start) : ''}`;
        if (it.pending) who = `${esc(cname(chat))} 想把这一刻记成一颗星星`;
        else if (it.by === 'char') who = `${esc(cname(chat))} 邀请 · 你点亮`;
        else if (it.by === 'me') who = it.kind === 'together' ? '在一起的日子 · 计时的起点' : '你点亮的';
        else if (it.auto) who = it.meet ? '相遇的日子 · 你设定的' : '自动点亮 · 第一条聊天记录';
        const acts = it.pending
            ? `<button type="button" class="smap-btn pri" data-a="light" data-id="${it.id}">点亮 ✦</button><button type="button" class="smap-btn" data-a="decline" data-id="${it.id}">先不了</button>`
            : `<button type="button" class="smap-btn" data-a="link-start" data-id="${it.id}">连线</button>` +
              (sm(chat).consts.some(c => c.ids.includes(it.id)) ? `<button type="button" class="smap-btn" data-a="unlink" data-id="${it.id}">取消连线</button>` : '') +
              (it.auto ? '' : `<button type="button" class="smap-btn" data-a="edit" data-id="${it.id}">编辑</button><button type="button" class="smap-btn danger" data-a="del" data-id="${it.id}">删除</button>`);
        S.el.card.innerHTML = `<button type="button" class="smap-x" data-a="close-card" aria-label="关闭">✕</button><div class="smap-card-t">${esc(it.title)}</div><div class="smap-card-s">${sub}</div>${it.note ? `<div class="smap-card-n">${esc(it.note)}</div>` : ''}${who ? `<div class="smap-card-w">${who}</div>` : ''}<div class="smap-card-a">${acts}</div>`;
        S.el.card.hidden = false;
        S.el.stage.classList.add('smap-card-open');
    }
    function closeMenu() { if (S.el.menu) S.el.menu.hidden = true; }
    function closeCard() { S.sel = null; if (S.el.card) { S.el.card.hidden = true; S.el.stage.classList.remove('smap-card-open'); } }

    // ---------- 表单 / 星座 sheet ----------
    function showSheet(html) { S.el.sheet.innerHTML = html; S.el.sheet.hidden = false; S.el.stage.classList.add('smap-sheet-open'); }
    function closeSheet() { if (S.el.sheet) { S.el.sheet.hidden = true; S.el.sheet.innerHTML = ''; S.el.stage.classList.remove('smap-sheet-open'); } }
    function openForm(editId) {
        const map = sm(S.chat), s = editId ? map.stars.find(x => x.id === editId) : null;
        const v = s || { title: '', date: ymd(new Date()), note: '', kind: 'star' };
        closeCard();
        showSheet(`<div class="smap-sheet-t">${s ? '编辑星星' : '点亮一颗新星'}</div>
            <input class="smap-f-title" maxlength="20" placeholder="这颗星叫什么？" value="${esc(v.title)}">
            <div class="smap-r2">
                <input class="smap-f-date" type="date" value="${esc(v.date)}">
                <select class="smap-f-kind"><option value="star" ${v.kind !== 'together' ? 'selected' : ''}>普通星星</option><option value="together" ${v.kind === 'together' ? 'selected' : ''}>在一起纪念日</option></select>
            </div>
            <textarea class="smap-f-note" rows="2" maxlength="80" placeholder="想对这一天说的一句话（可不写）">${esc(v.note)}</textarea>
            <div class="smap-sheet-hint">选未来的日子会是颗空心星，到那天自己亮起来</div>
            <div class="smap-sheet-a"><button type="button" class="smap-btn" data-a="sheet-cancel">取消</button><button type="button" class="smap-btn pri" data-a="form-save" data-id="${esc(editId || '')}">点亮 ✦</button></div>
            <label class="smap-switch"><input type="checkbox" class="smap-f-invite" ${map.invite === false ? '' : 'checked'}><span>允许 ${esc(cname(S.chat))} 偶尔邀请我点亮新星</span></label>`);
    }
    function saveForm(editId) {
        const q = c => $(c, S.el.sheet);
        const title = q('.smap-f-title').value.trim(), date = q('.smap-f-date').value, note = q('.smap-f-note').value.trim(), kind = q('.smap-f-kind').value;
        if (!title) return toast('给这颗星起个名字吧');
        if (!parseYmd(date)) return toast('请选一个日期');
        closeSheet();
        addOrEdit({ title, date, note, kind }, editId || null);
    }
    function openStars() {
        const list = S.items.slice().sort((a, b) => b.date.localeCompare(a.date) || (b.ts || 0) - (a.ts || 0));
        const tag = it => it.pending ? '待点亮' : it.future ? '未到' : it.kind === 'together' ? '在一起' : it.meet ? '相遇' : '';
        const rows = list.length ? list.map(it => {
            const rel = S.start ? ' · ' + relText(it.date, S.start) : '', tg = tag(it);
            return `<div class="smap-row" data-a="star-open" data-id="${esc(it.id)}"><div><b>${esc(it.title)}</b><small>${esc(it.date)}${esc(rel)}</small></div>${tg ? `<span class="smap-tag">${tg}</span>` : ''}</div>`;
        }).join('') : `<div class="smap-empty">还没有星星。从 Starlight 菜单里「点亮新星」开始吧。</div>`;
        closeCard();
        showSheet(`<div class="smap-sheet-t">我们的星星 · ${list.length}</div><div class="smap-rows tall">${rows}</div>
            <div class="smap-sheet-a"><button type="button" class="smap-btn pri" data-a="sheet-cancel">好了</button></div>`);
    }
    function openConsts() {
        const map = sm(S.chat), names = id => (S.items.find(i => i.id === id) || {}).title || '?';
        const rows = map.consts.length ? map.consts.map(c => `<div class="smap-row" data-a="const-focus" data-id="${c.id}"><div><b>${esc(c.name)}</b><small>${c.ids.map(names).map(esc).join(' → ')}</small></div><button type="button" class="smap-x2" data-a="const-del" data-id="${c.id}" aria-label="取消连线">取消连线</button></div>`).join('')
            : `<div class="smap-empty">还没有星座。点任意一颗星 →「连线」，把几颗星连成属于你们的星座。</div>`;
        showSheet(`<div class="smap-sheet-t">我们的星座</div><div class="smap-rows">${rows}</div>
            <div class="smap-sheet-a"><button type="button" class="smap-btn pri" data-a="sheet-cancel">好了</button></div>`);
    }
    function openMeetSheet() {
        const map = sm(S.chat), st = S.stat, tod = ymd(new Date());
        const cur = map.meet || (st.first ? ymd(new Date(st.first)) : tod);
        closeCard();
        showSheet(`<div class="smap-sheet-t">我们是哪天相遇的？</div>
            <input class="smap-f-meet" type="date" max="${tod}" value="${esc(cur)}">
            <div class="smap-sheet-hint">${map.together ? '你设了「在一起」的日子，天数会按那天算；相遇日仍会记成一颗星' : (map.meet ? '已自订相遇日，不再按第一条聊天记录算' : '不设定的话，默认从第一条聊天记录算起')}</div>
            <div class="smap-sheet-a">${map.meet ? '<button type="button" class="smap-btn" data-a="meet-reset">恢复自动</button>' : '<button type="button" class="smap-btn" data-a="sheet-cancel">取消</button>'}<button type="button" class="smap-btn pri" data-a="meet-save">确定</button></div>`);
    }
    function openNameSheet() {
        showSheet(`<div class="smap-sheet-t">给这个星座取名</div><input class="smap-f-name" maxlength="14" placeholder="例如：我们的第一个冬天"><div class="smap-sheet-a"><button type="button" class="smap-btn" data-a="sheet-cancel-link">返回</button><button type="button" class="smap-btn pri" data-a="const-save">保存 ✦</button></div>`);
        setTimeout(() => { const i = $('.smap-f-name', S.el.sheet); if (i) i.focus(); }, 60);
    }

    // ---------- 点击分发 ----------
    function onStageClick(e) {
        const t = e.target.closest('[data-a]'); if (!t) return;
        const a = t.dataset.a, id = t.dataset.id, map = sm(S.chat);
        e.stopPropagation();
        if (a === 'menu') {
            S.el.menu.hidden = !S.el.menu.hidden;
            const option = $('[data-a="toggle-first-day"]', S.el.menu);
            const nightOption = $('[data-a="toggle-auto-night"]', S.el.menu);
            if (nightOption) { const enabled = sm(S.chat).autoNight !== false; nightOption.setAttribute('aria-checked', String(enabled)); nightOption.classList.toggle('is-on', enabled); }
            if (option) {
                const enabled = sm(S.chat).includeFirstDay !== false;
                option.setAttribute('aria-checked', String(enabled));
                option.classList.toggle('is-on', enabled);
            }
            return;
        }
        closeMenu();
        switch (a) {
            case 'toggle-first-day':
                map.includeFirstDay = map.includeFirstDay === false;
                save(); buildItems(); renderAll(); break;
            case 'toggle-auto-night':
                map.autoNight = map.autoNight === false;
                save();
                if (map.autoNight) enableMapNight(S.chat); else restoreMapNight();
                break;
            case 'add': openForm(null); break;
            case 'meet': openMeetSheet(); break;
            case 'meet-save': {
                const v = ($('.smap-f-meet', S.el.sheet) || {}).value;
                if (!parseYmd(v)) return toast('请选一个日期');
                if (v > ymd(today0())) return toast('相遇日不能是未来哦');
                map.meet = v; save(); closeSheet(); buildItems(); renderAll(true); break;
            }
            case 'meet-reset': map.meet = ''; save(); closeSheet(); buildItems(); renderAll(true); break;
            case 'consts': closeCard(); openConsts(); break;
            case 'stars': openStars(); break;
            case 'star-open': closeSheet(); openCard(id); break;
            case 'close-card': closeCard(); break;
            case 'edit': openForm(id); break;
            case 'del': if (confirm('确定要熄灭这颗星星吗？')) { closeCard(); removeStar(id); } break;
            case 'light': lightPending(id); closeCard(); break;
            case 'decline': declinePending(id); closeCard(); break;
            case 'view-pending': { const p = map.pending[0]; if (p) openCard(p.id); break; }
            case 'form-save': saveForm(id); break;
            case 'sheet-cancel': { const inv = $('.smap-f-invite', S.el.sheet); if (inv) { map.invite = inv.checked; save(); } closeSheet(); break; }
            case 'unlink': {
                map.consts.forEach(c => { c.ids = c.ids.filter(i => i !== id); });
                map.consts = map.consts.filter(c => c.ids.length >= 2);
                save(); openCard(id); toast('已取消连线'); break;
            }
            case 'link-start': S.linking = { ids: [id] }; closeCard(); renderBanner(); break;
            case 'link-undo': if (S.linking) { S.linking.ids.pop(); renderBanner(); } break;
            case 'link-cancel': S.linking = null; renderBanner(); break;
            case 'link-done': if (S.linking.ids.length < 2) toast('至少选 2 颗星才能连成星座'); else openNameSheet(); break;
            case 'sheet-cancel-link': closeSheet(); break;
            case 'const-save': {
                const name = ($('.smap-f-name', S.el.sheet).value || '').trim(); if (!name) return toast('给星座取个名字吧');
                map.consts.push({ id: uid('cn_'), name, ids: S.linking.ids.slice() });
                S.linking = null; closeSheet(); save(); renderAll(); toast(`星座「${name}」诞生了 ✦`); break;
            }
            case 'const-focus': { const c = map.consts.find(x => x.id === id); if (c) { S.focusConst = id; S.focusUntil = performance.now() + 3500; closeSheet(); } break; }
            case 'const-del': { e.preventDefault(); if (confirm('取消这个星座的连线？（星星会保留）')) { map.consts = map.consts.filter(x => x.id !== id); save(); openConsts(); } break; }
        }
    }

    // ---------- 画布：交互 ----------
    function bindCanvas(cv) {
        cv.addEventListener('pointerdown', e => { try { cv.setPointerCapture(e.pointerId); } catch (_) { } S.drag = { x: e.clientX, y: e.clientY, lx: e.clientX, ly: e.clientY, t: performance.now() }; S.vy = S.vx = 0; });
        cv.addEventListener('pointermove', e => {
            if (!S.drag) return;
            const dx = e.clientX - S.drag.lx, dy = e.clientY - S.drag.ly; S.drag.lx = e.clientX; S.drag.ly = e.clientY;
            S.ry += dx * 0.009; S.rx -= dy * 0.009; S.vy = dx * 0.006; S.vx = -dy * 0.006;
        });
        const up = e => {
            const d = S.drag; S.drag = null; if (!d) return;
            if (e.type === 'pointerup' && Math.hypot(e.clientX - d.x, e.clientY - d.y) < 7 && performance.now() - d.t < 500) tap(e.clientX, e.clientY);
        };
        cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
    }
    function tap(cx, cy) {
        closeMenu();
        const r = S.el.cv.getBoundingClientRect(), x = cx - r.left, y = cy - r.top;
        let best = null, bd = 1e9;
        S.hits.forEach(h => { const d = Math.hypot(h.x - x, h.y - y); if (d < h.r && d - h.depth * 6 < bd) { bd = d - h.depth * 6; best = h; } });
        if (!best) { if (!S.linking) closeCard(); return; }
        if (S.linking) {
            const ids = S.linking.ids, i = ids.indexOf(best.id);
            if (i >= 0) ids.splice(i, 1); else ids.push(best.id);
            renderBanner();
        } else { closeSheet(); openCard(best.id); }
    }

    // ---------- 画布：绘制 ----------
    function resize() {
        const cv = S.el.cv; if (!cv) return;
        const w = cv.clientWidth || 300, h = cv.clientHeight || 300, dpr = Math.min(window.devicePixelRatio || 1, 2.5);
        S.w = w; S.h = h; cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
        cv.getContext('2d').setTransform(dpr, 0, 0, dpr, 0, 0);
        if (!S.dust.length) {
            const r = rng(7);
            S.dust = Array.from({ length: 260 }, () => { const z = r() * 2 - 1, ph = r() * 6.2832, q = Math.sqrt(1 - z * z), rad = 0.3 + 0.85 * Math.cbrt(r()); return { p: [q * Math.cos(ph) * rad, z * rad, q * Math.sin(ph) * rad], s: 0.45 + r() * 0.9, ph: r() * 6.28, sp: 0.6 + r() * 1.5 }; });
        }
        if (!S.sprite) {
            const c = document.createElement('canvas'); c.width = c.height = 64;
            const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
            gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.18, 'rgba(255,255,255,.55)'); gr.addColorStop(0.5, 'rgba(255,255,255,.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
            g.fillStyle = gr; g.fillRect(0, 0, 64, 64); S.sprite = c;
        }
    }
    window.addEventListener('resize', () => { if (S.open) resize(); });

    function frame(now) {
        S.raf = 0;
        if (!S.open || !S.el.stage || !S.el.stage.offsetParent) return;
        const cv = S.el.cv, ctx = cv.getContext('2d'), w = S.w, h = S.h, cx = w / 2, cy = Math.min(150, h * 0.4), R = Math.min(w * 0.42, 128), t = now / 1000;
        if (!S.drag) { S.ry += S.vy + 0.0012; S.rx += S.vx; S.vy *= 0.95; S.vx *= 0.95; }
        const cyw = Math.cos(S.ry), syw = Math.sin(S.ry), cxp = Math.cos(S.rx), sxp = Math.sin(S.rx);
        const proj = p => {
            const x1 = p[0] * cyw + p[2] * syw, z1 = -p[0] * syw + p[2] * cyw;
            const y2 = p[1] * cxp - z1 * sxp, z2 = p[1] * sxp + z1 * cxp, k = 1 / (1 - z2 * 0.28);
            return { x: cx + x1 * R * k, y: cy + y2 * R * k, z: z2, k, d: Math.min(1, Math.max(0, (z2 + 1) / 2)) };
        };
        ctx.clearRect(0, 0, w, h);

        // 中心光晕
        ctx.globalAlpha = 0.5 + 0.15 * Math.sin(t * 1.2); ctx.drawImage(S.sprite, cx - 78, cy - 78, 156, 156);

        // 背景星尘（球体后半先画，前半最后画）
        const dustFront = [];
        S.dust.forEach((d, i) => {
            const q = proj(d.p), tw = 0.28 + 0.72 * Math.pow((Math.sin(t * d.sp + d.ph) + 1) / 2, 2.2);
            const item = { x: q.x, y: q.y, r: d.s * (0.55 + 0.55 * q.d), a: (0.09 + 0.36 * q.d) * tw };
            const drawDust = () => {
                ctx.save(); ctx.translate(item.x, item.y); ctx.rotate(d.ph * 0.25);
                ctx.globalAlpha = item.a; ctx.fillStyle = '#fff';
                const r = item.r * (i % 5 === 0 ? 2.25 : 1.75);
                if (i % 5 === 0) {
                    // 少量五角微星，打破星塵的單調排列。
                    const inner = r * 0.46, pts = [];
                    for (let n = 0; n < 10; n++) { const a = n * Math.PI / 5 - Math.PI / 2, rr = n % 2 ? inner : r; pts.push([Math.cos(a) * rr, Math.sin(a) * rr]); }
                    ctx.beginPath(); ctx.moveTo(pts[0][0], pts[0][1]);
                    for (let n = 1; n < pts.length; n++) ctx.lineTo(pts[n][0], pts[n][1]);
                    ctx.closePath(); ctx.fill();
                } else {
                    // 其餘微星採短而收尖的四芒光形，不再用圓點代替星星。
                    const wide = r * (0.22 + (i % 3) * 0.035), long = r;
                    ctx.beginPath(); ctx.moveTo(0, -long);
                    ctx.quadraticCurveTo(wide * 0.45, -wide * 0.35, long * 0.72, 0);
                    ctx.quadraticCurveTo(wide * 0.45, wide * 0.35, 0, long);
                    ctx.quadraticCurveTo(-wide * 0.45, wide * 0.35, -long * 0.72, 0);
                    ctx.quadraticCurveTo(-wide * 0.45, -wide * 0.35, 0, -long); ctx.fill();
                }
                ctx.restore();
            };
            if (q.z >= 0) dustFront.push({ ...item, draw: drawDust }); else drawDust();
        });

        // 计算星星位置
        S.hits = []; S.pos = {};
        const live = [];
        S.items.forEach(it => {
            let r = S.rt.get(it.id); if (!r) { r = { born: 0 }; S.rt.set(it.id, r); }
            if (S.birth.has(it.id)) { r.born = now; S.birth.delete(it.id); }
            const q = proj(it.p || [0, 0, 1]); const o = { it, r, x: q.x, y: q.y, z: q.z, d: q.d, k: q.k };
            S.pos[it.id] = o; live.push(o);
        });
        S.seen = true;

        // 星座连线
        const map = sm(S.chat), focusOn = S.focusConst && now < S.focusUntil;
        const drawPath = (ids, alpha, lw, dash) => {
            const pts = ids.map(i => S.pos[i]).filter(Boolean); if (pts.length < 2) return null;
            ctx.strokeStyle = '#fff'; ctx.lineWidth = lw; ctx.setLineDash(dash || []);
            for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; ctx.globalAlpha = alpha * (0.25 + 0.75 * (a.d + b.d) / 2); ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
            ctx.setLineDash([]); return pts;
        };
        map.consts.forEach(c => {
            const f = focusOn && S.focusConst === c.id;
            const pts = drawPath(c.ids, f ? 1 : 0.4 + 0.08 * Math.sin(t * 1.5), f ? 1.6 : 0.9);
            if (pts) {
                const front = pts.reduce((m, p) => p.d > m.d ? p : m, pts[0]);
                ctx.globalAlpha = (f ? 0.95 : 0.55) * (0.3 + 0.7 * front.d); ctx.fillStyle = '#fff'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center'; ctx.fillText(c.name, front.x, front.y - 9);
            }
        });
        if (S.linking) drawPath(S.linking.ids, 0.9, 1.2, [4, 4]);

        // 头像（球心）+ 星星，按深度由后往前
        const AS = 46, draw = live.slice(); draw.push({ avatar: true, z: 0 });
        draw.sort((a, b) => a.z - b.z).forEach(p => {
            if (p.avatar) {
                ctx.globalAlpha = 1; ctx.save(); ctx.shadowColor = 'rgba(255,255,255,.7)'; ctx.shadowBlur = 20; ctx.fillStyle = '#d9d3e8';
                ctx.beginPath(); rrect(ctx, cx - AS / 2, cy - AS / 2, AS, AS, AS * 0.42); ctx.fill(); ctx.restore();
                ctx.save(); ctx.beginPath(); rrect(ctx, cx - AS / 2, cy - AS / 2, AS, AS, AS * 0.42); ctx.clip();
                const av = S.el.core; if (av && av.complete && av.naturalWidth) { const sc = Math.max(AS / av.naturalWidth, AS / av.naturalHeight); ctx.drawImage(av, cx - av.naturalWidth * sc / 2, cy - av.naturalHeight * sc / 2, av.naturalWidth * sc, av.naturalHeight * sc); }
                ctx.restore(); ctx.strokeStyle = 'rgba(255,255,255,.85)'; ctx.lineWidth = 1.4; ctx.beginPath(); rrect(ctx, cx - AS / 2, cy - AS / 2, AS, AS, AS * 0.42); ctx.stroke();
                return;
            }
            const it = p.it, base = it.kind === 'together' ? 5 : 3.5;
            let size = base * (0.62 + 0.6 * p.d) * (0.85 + 0.15 * p.k), alpha = 0.4 + 0.6 * p.d;
            const ph = hash(it.id) % 100, tw = 0.8 + 0.2 * Math.sin(t * 1.6 + ph);
            const bt = p.r.born ? (now - p.r.born) / 1500 : 1;
            if (bt < 1) { const e = 1 - bt; size *= 1 + 2.2 * e * e; ctx.globalAlpha = (1 - bt) * 0.9; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.arc(p.x, p.y, size * (1.5 + 7 * bt), 0, 6.283); ctx.stroke(); }
            ctx.save(); ctx.translate(p.x, p.y);
            if (it.pending) {
                const pu = (t * 0.9 + ph) % 1;
                ctx.globalAlpha = alpha * 0.9 * (0.5 + 0.5 * Math.sin(t * 3 + ph)); ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
                ctx.beginPath(); ctx.arc(0, 0, size * (1.1 + 0.2 * pu), 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
                ctx.globalAlpha = (1 - pu) * 0.5; ctx.beginPath(); ctx.arc(0, 0, size * (1.2 + 2.2 * pu), 0, 6.283); ctx.stroke();
                ctx.globalAlpha = alpha * 0.8; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, size * 0.22, 0, 6.283); ctx.fill();
            } else if (it.future) {
                ctx.globalAlpha = alpha * 0.75 * tw; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1; ctx.setLineDash([2, 3]);
                ctx.beginPath(); ctx.arc(0, 0, size * 0.95, 0, 6.283); ctx.stroke(); ctx.setLineDash([]);
                ctx.globalAlpha = alpha * 0.45; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(0, 0, size * 0.2, 0, 6.283); ctx.fill();
            } else {
                ctx.globalAlpha = alpha * tw * 0.85; ctx.drawImage(S.sprite, -size * 3.2, -size * 3.2, size * 6.4, size * 6.4);
                // 五角星剪影加柔化尖角，讓星星有明確星形，同時避免長十字感。
                const together = it.kind === 'together';
                const outer = size * (together ? 1.72 : 1.5), inner = outer * 0.48;
                ctx.rotate(-Math.PI / 2 + (ph / 100) * 0.32);
                ctx.globalAlpha = alpha * tw * (together ? 0.94 : 0.84); ctx.fillStyle = '#fff';
                ctx.shadowColor = 'rgba(255,255,255,.78)'; ctx.shadowBlur = size * (together ? 1.05 : 0.72);
                const pts = [];
                for (let i = 0; i < 10; i++) { const a = i * Math.PI / 5, r = i % 2 ? inner : outer; pts.push([Math.cos(a) * r, Math.sin(a) * r]); }
                ctx.beginPath(); ctx.moveTo((pts[0][0] + pts[9][0]) / 2, (pts[0][1] + pts[9][1]) / 2);
                for (let i = 0; i < 10; i++) { const p = pts[i], n = pts[(i + 1) % 10]; ctx.quadraticCurveTo(p[0], p[1], (p[0] + n[0]) / 2, (p[1] + n[1]) / 2); }
                ctx.closePath(); ctx.fill(); ctx.shadowBlur = 0;
                ctx.globalAlpha = Math.min(1, alpha * tw + (together ? 0.2 : 0.1)); ctx.beginPath(); ctx.arc(0, 0, size * (together ? 0.32 : 0.24), 0, 6.283); ctx.fill();
            }
            const picked = S.sel === it.id || (S.linking && S.linking.ids.includes(it.id));
            if (picked) { ctx.globalAlpha = 0.95; ctx.strokeStyle = '#fff'; ctx.lineWidth = 1.2; ctx.setLineDash(S.linking ? [3, 3] : []); ctx.beginPath(); ctx.arc(0, 0, size * 2.3 + 1.5 * Math.sin(t * 4), 0, 6.283); ctx.stroke(); ctx.setLineDash([]); }
            ctx.restore();
            S.hits.push({ id: it.id, x: p.x, y: p.y, r: Math.max(18, size * 3.6), depth: p.d });
        });

        // 流星：偶尔划过，最上层
        if (!RM) {
            if (!S.nextMeteor) S.nextMeteor = now + 1200 + Math.random() * 1400;
            if (!S.meteor && now > S.nextMeteor) {
                const ang = 0.4 + Math.random() * 0.25;
                S.meteor = { t0: now, dur: 800 + Math.random() * 350, x: w * (0.24 + Math.random() * 0.52), y: h * (0.12 + Math.random() * 0.2), dx: (Math.random() < 0.5 ? -1 : 1) * Math.cos(ang), dy: Math.sin(ang), len: 110 + Math.random() * 60 };
            }
            const mt = S.meteor;
            if (mt) {
                const mp = (now - mt.t0) / mt.dur;
                if (mp >= 1) { S.meteor = null; S.nextMeteor = now + 3500 + Math.random() * 5000; }
                else {
                    const e = 1 - Math.pow(1 - mp, 2), hx = mt.x + mt.dx * mt.len * e, hy = mt.y + mt.dy * mt.len * e, tl = 8 + 46 * Math.sin(Math.PI * mp);
                    const tx = hx - mt.dx * tl, ty = hy - mt.dy * tl, a = Math.sin(Math.PI * mp);
                    const gr = ctx.createLinearGradient(tx, ty, hx, hy); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(1, 'rgba(255,255,255,.95)');
                    ctx.globalAlpha = a; ctx.strokeStyle = gr; ctx.lineWidth = 1.3; ctx.lineCap = 'round';
                    ctx.beginPath(); ctx.moveTo(tx, ty); ctx.lineTo(hx, hy); ctx.stroke(); ctx.lineCap = 'butt';
                    ctx.globalAlpha = a * 0.9; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(hx, hy, 1.4, 0, 6.283); ctx.fill();
                }
            }
        }

        dustFront.forEach(d => d.draw());
        ctx.globalAlpha = 1;
        S.raf = requestAnimationFrame(frame);
    }

    // ---------- 启动 ----------
    hook();
    const boot = () => { hook(); try { if (mount()) { /* 首次进入设置页前也先挂好 */ } } catch (e) { } };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
    window.addEventListener('load', () => setTimeout(boot, 600));   // 万一 calendar.js 比本文件晚加载，再包一次
    window.StarMap = { open: openStage, close: closeStage, applyAi, promptText };
})();






