/* 心情戳章簿：情侣之间「每天一格」的心情印章。
 * 数据挂在角色身上（和心笺一样，不需要升级数据库版本）：
 *   chat.moodStamp = {
 *     v: 1,
 *     settings: { aiEnabled, aiTime:'22:30', notify },
 *     custom:   { user:[{id,name,img,ink,mood,title}], char:[…] },     // 自定义印章（可放 QQ 头像）
 *     days:     { 'YYYY-MM-DD': { user:{sid,reason,ts,edited?,snap?}, char:{sid,reason,ts,auto?,snap?} } },
 *     summarySeen: 'YYYY-MM', unseenChar: false
 *   }
 * 互动方式：
 *   - 我盖章 / 改章 → 聊天室出现一条系统提示（可见）+ 一条给 AI 看的上下文
 *   - TA 到了约好的时间（默认 22:30）会自己盖，也可以点「马上让 TA 盖」
 *   - 月底小结：最常盖、默契日、糖度、抱抱日……
 */
(function () {
    'use strict';

    // ───────────────────────── 基础工具 ─────────────────────────
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const pad = n => String(n).padStart(2, '0');
    const dayKey = t => { const d = t instanceof Date ? t : new Date(t || Date.now()); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    const todayKey = () => dayKey(new Date());
    const WK = '日一二三四五六';
    const toast = m => { try { if (typeof showToast === 'function') showToast(m); } catch (e) { } };
    const persist = () => { try { return Promise.resolve(typeof saveData === 'function' ? saveData() : null); } catch (e) { return Promise.resolve(); } };
    const hash = str => { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
    const rotFor = (key, who) => (hash(key + who) % 15) - 7;
    const getChat = () => (typeof currentChatId === 'undefined' || typeof currentChatType === 'undefined' || currentChatType !== 'private') ? null : (db.characters || []).find(c => c.id === currentChatId);
    const nameOf = c => c.remarkName || c.realName || 'TA';
    const myNameOf = c => c.myName || '我';
    const cleanBracket = s => String(s == null ? '' : s).replace(/[\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    const fmtTime = ts => { const d = new Date(ts); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };
    const dateLabel = key => { if (key === todayKey()) return '今天'; const p = key.split('-').map(Number); return `${p[1]}月${p[2]}日`; };

    // ───────────────────────── 内置印章 ─────────────────────────
    // 每个章都是单色线稿 + 一圈齿边，像真的橡皮章一样只有一种墨色。
    const RING = '<circle cx="24" cy="24" r="22.2" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-width="1.8"/><circle cx="24" cy="24" r="18.8" fill="none" stroke="currentColor" stroke-width=".9" stroke-dasharray="1.7 2.7" stroke-linecap="round"/>';
    const BUILTIN = [
        {
            id: 'happy', name: '开心', ink: '#e5a02f', mood: 'up', title: '开心小太阳', hint: '今天心情不错',
            chips: ['今天超顺利', '吃到好吃的了', '和你聊天好开心'],
            face: '<path d="M15.5 21.5q2.5-3.6 5 0M27.5 21.5q2.5-3.6 5 0"/><path d="M17.5 27.5q6.5 8 13 0z" fill="currentColor" fill-opacity=".22"/><ellipse cx="13.6" cy="27" rx="2.1" ry="1.3" fill="currentColor" fill-opacity=".3" stroke="none"/><ellipse cx="34.4" cy="27" rx="2.1" ry="1.3" fill="currentColor" fill-opacity=".3" stroke="none"/>'
        },
        {
            id: 'love', name: '爱你', ink: '#e0607e', mood: 'up', title: '爱意满格', hint: '很爱对方、心里软软的',
            chips: ['想到你就心软', '你今天好可爱', '被你偏爱了'],
            face: '<path d="M24 35C11.5 26.5 14.8 15.6 20.6 17.6c1.7.6 3 2.2 3.4 3.4.4-1.2 1.7-2.8 3.4-3.4C33.2 15.6 36.5 26.5 24 35z" fill="currentColor" fill-opacity=".2"/><path d="M34.5 11.5v4M32.5 13.5h4M12.5 31v3M11 32.5h3" stroke-width="1.6"/>'
        },
        {
            id: 'miss', name: '想你', ink: '#7c8fe0', mood: 'calm', title: '想念收藏家', hint: '有点想念对方',
            chips: ['突然好想见你', '看到一样东西就想到你', '今晚也在想你'],
            face: '<path d="M32.5 10.5a4.6 4.6 0 1 0 5 6.2a3.6 3.6 0 0 1-5-6.2z" fill="currentColor" fill-opacity=".2" stroke-width="1.6"/><circle cx="19" cy="25" r="1.7" fill="currentColor" stroke="none"/><circle cx="29" cy="25" r="1.7" fill="currentColor" stroke="none"/><path d="M21.8 31.5q2.2 1.8 4.4 0"/><path d="M14 17.5l.6 1.5 1.5.6-1.5.6-.6 1.5-.6-1.5-1.5-.6 1.5-.6z" stroke-width="1" fill="currentColor"/>'
        },
        {
            id: 'angry', name: '生气', ink: '#d9553f', mood: 'down', title: '冒烟小火山', hint: '有点生气、需要被哄',
            chips: ['有点被气到了', '需要你哄哄', '但还是想你'],
            face: '<path d="M14.5 18.2l7 3.3M33.5 18.2l-7 3.3"/><circle cx="19" cy="25.5" r="1.7" fill="currentColor" stroke="none"/><circle cx="29" cy="25.5" r="1.7" fill="currentColor" stroke="none"/><path d="M19.5 32.5q4.5-3.4 9 0"/><path d="M33.5 10.5l4 4M37.5 10.5l-4 4" stroke-width="1.6"/>'
        },
        {
            id: 'wronged', name: '委屈', ink: '#4f9bd6', mood: 'down', title: '委屈小河豚', hint: '有点委屈、想被抱抱',
            chips: ['想被抱抱', '今天有点不被理解', '偷偷难过了一下'],
            face: '<path d="M14.5 21l6-2.6M33.5 21l-6-2.6"/><circle cx="19" cy="26" r="2.3" fill="currentColor" fill-opacity=".25"/><circle cx="29" cy="26" r="2.3" fill="currentColor" fill-opacity=".25"/><path d="M19 30q-1.5 2.6 0 4.2q1.5-1.6 0-4.2z" fill="currentColor" fill-opacity=".3" stroke-width="1.2"/><path d="M20 37q2-2.2 4 0t4 0"/>'
        },
        {
            id: 'tired', name: '累了', ink: '#8a85a8', mood: 'down', title: '电量告急', hint: '很累、想休息',
            chips: ['今天好累呀', '想躺平', '需要充电'],
            face: '<path d="M15.5 25h6M26.5 25h6"/><path d="M17 28q2 1.8 4 0M27 28q2 1.8 4 0" stroke-width="1.3"/><path d="M21.5 33.5h5"/><path d="M27.5 11.5h5.5l-5.5 6.5h5.5M34.5 9h3.4l-3.4 4h3.4" stroke-width="1.7"/>'
        },
        {
            id: 'excited', name: '兴奋', ink: '#3fb6a8', mood: 'up', title: '快乐烟花', hint: '兴奋、期待',
            chips: ['有好消息', '超级期待', '开心到转圈'],
            face: '<path d="M19 17.5l1.3 2.8 3 .4-2.2 2.1.6 3L19 24.3l-2.7 1.5.6-3-2.2-2.1 3-.4zM29 17.5l1.3 2.8 3 .4-2.2 2.1.6 3L29 24.3l-2.7 1.5.6-3-2.2-2.1 3-.4z" fill="currentColor" stroke-width="1"/><path d="M17.5 28.5h13q-.8 7.5-6.5 7.5t-6.5-7.5z" fill="currentColor" fill-opacity=".22"/>'
        },
        {
            id: 'calm', name: '平静', ink: '#5fae7f', mood: 'calm', title: '云朵本人', hint: '平平静静、没什么波澜',
            chips: ['平平淡淡也很好', '安安静静的一天', '心里很踏实'],
            face: '<path d="M15.5 22.5q2.5 3.2 5 0M27.5 22.5q2.5 3.2 5 0"/><path d="M20.5 30q3.5 2.6 7 0"/><path d="M31.5 15.5q4.5-6.5 9-2.6q-2.8 6.4-9 2.6z" fill="currentColor" fill-opacity=".2" stroke-width="1.5"/>'
        },
        {
            id: 'shy', name: '害羞', ink: '#c76bd0', mood: 'up', title: '脸红预备役', hint: '被撩到、不好意思',
            chips: ['被你说得脸红了', '不好意思说出口', '心跳漏了一拍'],
            face: '<path d="M16 22q2.2-2.8 4.4 0M27.6 22q2.2-2.8 4.4 0"/><path d="M12.8 27.5l2-2.2M15.6 28l2-2.2M30.4 28l2-2.2M33.2 27.5l2-2.2" stroke-width="1.5"/><path d="M21.8 31q2.2 2 4.4 0"/>'
        },
        {
            id: 'sad', name: '难过', ink: '#5b78b5', mood: 'down', title: '小雨云', hint: '难过、不太想说话',
            chips: ['有点想哭', '不太想说话', '今天不太好'],
            face: '<path d="M15 20.6l5 1.8M33 20.6l-5 1.8"/><circle cx="19" cy="26" r="1.7" fill="currentColor" stroke="none"/><circle cx="29" cy="26" r="1.7" fill="currentColor" stroke="none"/><path d="M19 34.5q5-4.8 10 0"/><path d="M30.6 29q-1.6 3 0 4.6q1.6-1.6 0-4.6z" fill="currentColor" fill-opacity=".3" stroke-width="1.2"/>'
        }
    ];
    const BUILTIN_MAP = {};
    BUILTIN.forEach(b => { BUILTIN_MAP[b.id] = b; });
    const MOOD_LABEL = { up: '开心类', calm: '平静类', down: '需要抱抱' };
    const MOOD_HINT = { up: '偏开心的心情', calm: '比较平静的心情', down: '有点低落、需要抱抱的心情' };
    const INKS = ['#e0607e', '#e5a02f', '#4fae87', '#4f86d6', '#9378d8', '#c76bd0', '#3fb6a8', '#8a7f86'];
    const MAX_CUSTOM = 16;

    function faceSVG(def) {
        const face = def.face || BUILTIN_MAP.calm.face;
        return `<svg viewBox="0 0 48 48" aria-hidden="true">${RING}<g fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${face}</g></svg>`;
    }
    // fresh：刚盖下去的章，播一次「咚」的动画
    let fresh = null;
    function stampHTML(def, o) {
        o = o || {};
        const size = o.size ? `width:${o.size}px;height:${o.size}px;` : '';
        const isFresh = fresh && o.who && fresh.who === o.who && fresh.key === o.key;
        const inner = def.img ? `<img src="${esc(def.img)}" alt="" draggable="false" referrerpolicy="no-referrer">` : faceSVG(def);
        return `<span class="ms-stamp${def.img ? ' is-img' : ''}${o.cls ? ' ' + o.cls : ''}${isFresh ? ' ms-fresh' : ''}" style="--ink:${esc(def.ink || '#8a7f86')};--rot:${o.rot || 0}deg;${size}">${inner}</span>`;
    }

    // ───────────────────────── 数据 ─────────────────────────
    function store(c) {
        if (!c.moodStamp || typeof c.moodStamp !== 'object') c.moodStamp = {};
        const s = c.moodStamp;
        s.v = 1;
        s.settings = Object.assign({ aiEnabled: true, aiTime: '22:30', notify: true }, s.settings || {});
        if (!s.custom || typeof s.custom !== 'object') s.custom = {};
        ['user', 'char'].forEach(k => { if (!Array.isArray(s.custom[k])) s.custom[k] = []; });
        if (!s.days || typeof s.days !== 'object') s.days = {};
        return s;
    }
    function allStamps(c, who) {
        return BUILTIN.concat((store(c).custom[who] || []).map(x => Object.assign({ custom: true }, x)));
    }
    // 把一条记录还原成印章定义：内置 → 当前自定义 → 删除时留下的快照 → 兜底
    function defOf(c, who, rec) {
        if (!rec) return null;
        if (BUILTIN_MAP[rec.sid]) return BUILTIN_MAP[rec.sid];
        const cu = (store(c).custom[who] || []).find(x => x.id === rec.sid);
        if (cu) return cu;
        if (rec.snap) return Object.assign({ id: rec.sid }, rec.snap);
        return { id: rec.sid, name: '旧印章', ink: '#9b8f98', mood: 'calm', title: '旧印章' };
    }
    const titleOf = d => d.title || `「${d.name}」常驻选手`;

    // ───────────────────────── 聊天室通知 ─────────────────────────
    // 和共享日历一样：一条可见的系统提示 + 一条只给 AI 看的上下文
    function notifyBoth(chat, displayText, contextText) {
        const now = Date.now();
        const disp = { id: `msg_ms_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'system', content: `[system-display:${displayText}]`, timestamp: now, isContextDisabled: true };
        chat.history.push(disp);
        if (contextText) {
            const t = `[system: ${contextText}]`;
            chat.history.push({ id: `msg_context_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now + 1 });
        }
        try { if (typeof currentChatId !== 'undefined' && currentChatId === chat.id && typeof addMessageBubble === 'function') addMessageBubble(disp, chat.id, 'private'); } catch (e) { }
    }
    function notifyStamp(c, who, key, rec, kind) {
        const s = store(c);
        if (s.settings.notify === false) return;
        const def = defOf(c, who, rec);
        const me = cleanBracket(myNameOf(c)), ta = cleanBracket(nameOf(c));
        const nm = who === 'user' ? me : ta, dl = dateLabel(key), rs = cleanBracket(rec.reason);
        const act = kind === 'edit' ? `把${dl}的章改成了「${def.name}」`
            : kind === 'late' ? `补盖了${dl}的「${def.name}」章`
                : `盖了${dl}的心情章「${def.name}」`;
        const disp = `${nm} 在心情戳章簿${act}${rs ? '：' + rs : ''}`;
        const ctx = who === 'user'
            ? `${me}在你们的心情戳章簿里${act}${rs ? '，原因是：' + rs : '，没有写原因'}。这是你们之间的情侣互动小游戏，可以在聊天里自然地回应一下（关心、撒娇、接话都行），不用逐字复述。`
            : `你（${ta}）在你们的心情戳章簿里${act}${rs ? '，原因是：' + rs : ''}。`;
        notifyBoth(c, disp, ctx);
    }

    // ───────────────────────── TA 自己盖章（AI） ─────────────────────────
    const busy = new Set();
    function apiFor(c) {
        const base = db.apiSettings || {};
        let r = { ...base };
        if (c && c.exclusiveApiEnabled && c.exclusiveApiPreset) {
            const p = (db.apiPresets || []).find(x => x.name === c.exclusiveApiPreset);
            if (p && p.data) r = { ...base, url: p.data.apiUrl || base.url, key: p.data.apiKey || base.key, model: p.data.model || base.model, provider: p.data.provider || base.provider, temperatureEnabled: p.data.temperatureEnabled ?? base.temperatureEnabled, temperature: p.data.temperature ?? base.temperature };
        }
        if (typeof resolveAuxiliaryApiConfig === 'function') r = resolveAuxiliaryApiConfig('moodStamp', r);
        return r;
    }
    function buildPrompt(c, key) {
        const s = store(c), me = c.myName || '用户', ta = c.realName || nameOf(c);
        const dw = key === todayKey() ? '今天' : '昨天';
        const list = allStamps(c, 'char');
        const menu = list.map((d, i) => `${i + 1}. ${d.name}（${d.hint || MOOD_HINT[d.mood] || ''}）`).join('\n');
        const recent = (c.history || []).slice(-30).map(m => {
            let t = String(m.content == null ? '' : m.content).replace(/\[.*?的消息：([\s\S]+?)\]/, '$1').replace(/\s+/g, ' ').trim();
            if (!t || /^\[system/i.test(t)) return '';
            return `${m.role === 'user' ? me : ta}: ${t.slice(0, 200)}`;
        }).filter(Boolean).join('\n');
        const today = s.days[key] || {};
        const userLine = today.user
            ? `${me}${dw}盖的是「${defOf(c, 'user', today.user).name}」${today.user.reason ? '，原因：' + today.user.reason : ''}。`
            : `${me}${dw}还没有盖章。`;
        const past = Object.keys(s.days).sort().filter(k => k !== key && s.days[k].char).slice(-6)
            .map(k => `· ${k} 「${defOf(c, 'char', s.days[k].char).name}」${s.days[k].char.reason || ''}`).join('\n');
        return `你正在扮演 ${ta}。你和${me}是一对情侣，你们有一本「心情戳章簿」：每天各盖一枚代表今天心情的印章，并写一句原因。

【角色人设】
${c.persona || '无'}

【对方（${me}）的人设】
${c.myPersona || '无'}

【最近的对话】
${recent || '（还没有聊过）'}

【${dw}的情况】
${userLine}
${past ? `\n【你之前盖过的章，这次尽量不要重复同样的理由】\n${past}\n` : ''}
【你可以选择的印章】
${menu}

现在，请按你此刻真实的心情，给${dw}盖一枚章，并写一句原因。要求：
- 符合你的人设和最近聊天的氛围，不必迎合对方，也不一定要和对方盖一样的章；
- 原因不超过 30 个字，口吻自然，像情侣之间小声说的话，不要称呼开头，不要署名；
- 只输出一行，格式为：章名|原因（章名必须从上面的列表里原样选一个）；
- 不要输出任何别的文字、引号、序号或标记。`;
    }
    function parseStampReply(raw, list) {
        let t = String(raw || '')
            .replace(/<think(?:ing)?\b[^>]*>[\s\S]*?<\/think(?:ing)?\s*>/gi, '')
            .replace(/<\/?think(?:ing)?\b[^>]*>/gi, '').trim();
        t = t.split('\n').map(x => x.trim()).filter(Boolean)[0] || '';
        t = t.replace(/^[\s"'“”「」『』\[(（]+/, '').replace(/[\s"'“”「」『』\])）]+$/, '');
        if (!t) return null;
        const k = Math.max(t.indexOf('|'), t.indexOf('｜'));
        let namePart = k >= 0 ? t.slice(0, k) : t, reason = k >= 0 ? t.slice(k + 1) : '';
        namePart = namePart.replace(/^\s*\d+[.、)）]\s*/, '').replace(/[「」『』"“”'\s]/g, '');
        reason = reason.replace(/^[\s"'“”「」『』]+|[\s"'“”「」『』]+$/g, '').slice(0, 40);
        let def = list.find(d => d.name === namePart)
            || list.find(d => namePart && (namePart.includes(d.name) || d.name.includes(namePart)));
        if (!def && /^\d+$/.test(namePart)) def = list[Number(namePart) - 1];
        if (!def) def = list.find(d => t.includes(d.name));
        return def ? { def, reason } : null;
    }
    const failToasted = new Set();
    function reportFail(c, key, manual, msg) {
        if (manual) { toast(msg); return; }
        try { const st = store(c); st.lastAuto = { key, ok: false, ts: Date.now(), msg }; persist(); } catch (e) { }
        const tag = c.id + key;
        if (!failToasted.has(tag)) { failToasted.add(tag); toast(`${nameOf(c)} 想去盖章，但没成功：${msg}`); }
    }
    async function charStamp(chatId, key, manual) {
        const c = (db.characters || []).find(x => x.id === chatId);
        if (!c || busy.has(chatId)) return false;
        const api = apiFor(c);
        if (!api || !api.url || !api.key || !api.model) { reportFail(c, key, manual, manual ? '请先在设置里配置好 API' : 'API 没有配置好'); return false; }
        busy.add(chatId); renderLive(chatId);
        try {
            const list = allStamps(c, 'char');
            const { requestBody, endpoint, headers } = buildChatApiRequest(api, [{ role: 'user', content: buildPrompt(c, key) }], { temperature: 0.9 });
            const raw = await fetchAiResponse(api, requestBody, headers, endpoint);
            const parsed = parseStampReply(raw, list);
            if (!parsed) throw new Error('unparsed');
            const chat = (db.characters || []).find(x => x.id === chatId); if (!chat) return false;
            const s = store(chat), day = s.days[key] || (s.days[key] = {});
            const rec = { sid: parsed.def.id, reason: parsed.reason, ts: Date.now() };
            if (!manual) { rec.auto = true; s.lastAuto = { key, ok: true, ts: Date.now() }; }
            day.char = rec;
            s.unseenChar = !(isOpenFor(chat.id));
            fresh = { who: 'char', key };
            await persist();
            notifyStamp(chat, 'char', key, rec, 'new');
            await persist();
            busy.delete(chatId);
            if (isOpenFor(chat.id)) { refreshView(); setTimeout(() => { fresh = null; }, 900); }
            else toast(`${nameOf(chat)} 在心情戳章簿盖了「${parsed.def.name}」章`);
            refreshTile();
            return true;
        } catch (e) {
            console.warn('[心情戳章簿] TA 盖章失败', e);
            const msg = (e && e.message === 'unparsed') ? '回复格式不对' : String((e && e.message) || '请求失败').slice(0, 50);
            reportFail(c, key, manual, manual ? `TA 这次没盖成：${msg === '回复格式不对' ? '回复格式不对，再试一次吧' : msg}` : msg);
            return false;
        } finally {
            busy.delete(chatId); renderLive(chatId);
        }
    }
    // 定时：网页在后台时没法计时，所以「回到应用」「打开戳章簿」「每 30 秒」都会检查一次，
    // 到点没盖的就补上；凌晨 5 点前回来，还会补上昨晚没盖成的（算作睡前那一次）。
    const attempts = new Map();
    let ticking = false;
    function dueAt(s) {
        const p = String((s.settings && s.settings.aiTime) || '22:30').split(':');
        const d = new Date(); d.setHours(Number(p[0]) || 22, Number(p[1]) || 0, 0, 0); return d.getTime();
    }
    async function tick() {
        if (ticking || typeof db === 'undefined' || !Array.isArray(db.characters)) return;
        ticking = true;
        try {
            const now = new Date(), ms = now.getTime(), today = dayKey(now), yd = dayKey(new Date(ms - 864e5));
            for (const c of db.characters) {
                const s = c.moodStamp;
                if (!s || !s.settings || s.settings.aiEnabled === false) continue;
                const days = s.days || {}, keys = [];
                if (now.getHours() < 5 && !(days[yd] && days[yd].char)) keys.push(yd);
                if (!(days[today] && days[today].char) && ms >= dueAt(s)) keys.push(today);
                for (const key of keys) {
                    const tag = c.id + key, m = attempts.get(tag);
                    if (m && (m.n >= 3 || ms - m.t < 3 * 60 * 1000)) continue;
                    attempts.set(tag, { n: (m ? m.n : 0) + 1, t: ms });
                    await charStamp(c.id, key, false);
                }
            }
        } catch (e) { console.warn('[心情戳章簿] tick', e); }
        finally { ticking = false; }
    }

    // ───────────────────────── 月度统计 ─────────────────────────
    function monthStats(c, y, m) {
        const s = store(c), pre = `${y}-${pad(m + 1)}-`, dim = new Date(y, m + 1, 0).getDate();
        const st = { u: 0, t: 0, both: 0, freq: { user: {}, char: {} }, same: [], sameMood: [], streak: 0, up: 0, down: 0, total: 0, hug: [], quote: null, any: 0 };
        let run = 0;
        for (let d = 1; d <= dim; d++) {
            const key = pre + pad(d), day = s.days[key];
            if (!day || (!day.user && !day.char)) { run = 0; continue; }
            st.any++;
            const u = day.user ? defOf(c, 'user', day.user) : null, t = day.char ? defOf(c, 'char', day.char) : null;
            if (u) { st.u++; bump(st.freq.user, u, key); }
            if (t) { st.t++; bump(st.freq.char, t, key); }
            [u, t].forEach(x => { if (!x) return; st.total++; if (x.mood === 'up') st.up++; if (x.mood === 'down') st.down++; });
            if (u && t) {
                st.both++; run++; st.streak = Math.max(st.streak, run);
                if (u.name === t.name) st.same.push({ key, u, t });
                else if (u.mood === t.mood) st.sameMood.push({ key, u, t });
            } else run = 0;
            const downWho = [];
            if (u && u.mood === 'down') downWho.push('你');
            if (t && t.mood === 'down') downWho.push('TA');
            if (downWho.length) st.hug.push({ key, who: downWho.join('和') });
            ['user', 'char'].forEach(w => {
                const r = day[w]; if (!r || !r.reason || r.reason.length < 6) return;
                if (!st.quote || r.reason.length > st.quote.text.length) st.quote = { who: w, key, text: r.reason, def: w === 'user' ? u : t };
            });
        }
        return st;
    }
    function bump(map, def, key) {
        const e = map[def.name] || (map[def.name] = { def, n: 0, last: '' });
        e.n++; if (key > e.last) { e.last = key; e.def = def; }
    }
    const topOf = map => Object.values(map).sort((a, b) => b.n - a.n || (a.last < b.last ? 1 : -1))[0] || null;
    function sweetOf(st) {
        if (!st.total) return { pct: 0, text: '还没有数据' };
        const pct = Math.round(st.up / st.total * 100);
        if (st.down / st.total >= 0.4) return { pct, text: '这个月需要多抱抱' };
        if (pct >= 70) return { pct, text: '甜到冒泡' };
        if (pct >= 45) return { pct, text: '甜度刚好' };
        if (pct >= 20) return { pct, text: '微糖' };
        return { pct, text: '清淡又温柔' };
    }

    // ───────────────────────── 界面骨架 ─────────────────────────
    const ICON_TILE = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none"/><path d="M9.6 3.5h4.8l-.7 6.3h-3.4z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M6 13a2.5 2.5 0 0 1 2.5-2.5h7A2.5 2.5 0 0 1 18 13v2.3H6z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M4.5 20.5h15M5.5 18h13" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg>';
    const SHAPES = `
      <symbol id="ms-s-star" viewBox="0 0 24 24"><path d="M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></symbol>
      <symbol id="ms-s-heart" viewBox="0 0 24 24"><path d="M12 20C4.5 14.8 6.4 8.2 9.9 9.4c1 .4 1.8 1.3 2.1 2 .3-.7 1.1-1.6 2.1-2 3.5-1.2 5.4 5.4-2.1 10.6z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></symbol>
      <symbol id="ms-s-cloud" viewBox="0 0 24 24"><path d="M7 18a4 4 0 0 1-.6-7.9A5.5 5.5 0 0 1 17 9.3 4.4 4.4 0 0 1 17.5 18z" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/></symbol>
      <symbol id="ms-s-paw" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="12" cy="16" rx="4.2" ry="3.4"/><circle cx="6.2" cy="11" r="1.7"/><circle cx="9.6" cy="7.2" r="1.7"/><circle cx="14.4" cy="7.2" r="1.7"/><circle cx="17.8" cy="11" r="1.7"/></g></symbol>
      <symbol id="ms-s-flower" viewBox="0 0 24 24"><g fill="none" stroke="currentColor" stroke-width="1.5"><circle cx="12" cy="12" r="2.2"/><circle cx="12" cy="6.2" r="2.8"/><circle cx="17.6" cy="10.2" r="2.8"/><circle cx="15.5" cy="16.8" r="2.8"/><circle cx="8.5" cy="16.8" r="2.8"/><circle cx="6.4" cy="10.2" r="2.8"/></g></symbol>
      <symbol id="ms-s-seal" viewBox="0 0 24 24"><circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="1.5"/><circle cx="12" cy="12" r="6.8" fill="none" stroke="currentColor" stroke-width="1" stroke-dasharray="1.2 2"/></symbol>`;
    // 散落在背景里的淡淡印章装饰：[符号, 左%, 上%, 大小px, 旋转°, 墨色]
    const SCATTER = [
        ['star', 6, 9, 30, -14, '#e5a02f'], ['heart', 86, 7, 26, 12, '#e0607e'], ['cloud', 70, 19, 40, -6, '#7c8fe0'],
        ['seal', 12, 30, 44, 18, '#c76bd0'], ['paw', 88, 36, 28, -18, '#4f9bd6'], ['flower', 5, 52, 34, 10, '#3fb6a8'],
        ['star', 84, 58, 24, 20, '#c76bd0'], ['heart', 14, 72, 24, -12, '#e0607e'], ['seal', 80, 80, 40, -10, '#5fae7f'],
        ['cloud', 8, 90, 36, 8, '#4f9bd6'], ['paw', 60, 92, 26, 16, '#e5a02f'], ['flower', 92, 94, 30, -8, '#e0607e']
    ];
    function scatterHTML() {
        return SCATTER.map(x => `<svg class="ms-sc" style="left:${x[1]}%;top:${x[2]}%;width:${x[3]}px;height:${x[3]}px;transform:rotate(${x[4]}deg);color:${x[5]}"><use href="#ms-s-${x[0]}"/></svg>`).join('');
    }
    function ensureUi() {
        if ($('ms-overlay')) return;
        const scatter = scatterHTML();
        document.body.insertAdjacentHTML('beforeend', `
<div class="ms-overlay" id="ms-overlay" aria-hidden="true">
  <svg width="0" height="0" style="position:absolute" aria-hidden="true"><defs>
    <filter id="ms-ink" x="-6%" y="-6%" width="112%" height="112%"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="1.4"/></filter>
    ${SHAPES}
  </defs></svg>
  <section class="ms-panel" role="dialog" aria-modal="true" aria-label="心情戳章簿">
    <div class="ms-scatter" aria-hidden="true">${scatter}</div>
    <header class="ms-head">
      <button type="button" class="ms-icon-btn" data-ms="close" aria-label="返回">‹</button>
      <div class="ms-title"><h2>心情戳章簿</h2><p id="ms-sub"></p></div>
      <button type="button" class="ms-icon-btn" data-ms="settings" aria-label="设置"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg></button>
    </header>
    <main class="ms-scroll" id="ms-scroll">
      <div id="ms-banner"></div>
      <section class="ms-month" id="ms-month"></section>
      <section class="ms-summary" id="ms-summary"></section>
    </main>
    <div class="ms-sheet" id="ms-sheet" aria-hidden="true"></div>
  </section>
</div>`);
        const ov = $('ms-overlay');
        ov.addEventListener('click', onClick);
        ov.addEventListener('change', onChange);
        ov.addEventListener('input', onInput);
    }
    const isOpenFor = id => { const ov = $('ms-overlay'); return !!(ov && ov.classList.contains('is-open') && curId === id); };
    let curId = null, view = { y: 0, m: 0 };

    function avatarHTML(src, name) {
        return src ? `<img class="ms-av" src="${esc(src)}" alt="" referrerpolicy="no-referrer">` : `<span class="ms-av ms-av-ph">${esc(String(name || '?').slice(0, 1))}</span>`;
    }

    // ───────────────────────── 渲染：月历 ─────────────────────────
    function renderMonth(c) {
        const s = store(c), y = view.y, m = view.m, today = todayKey();
        const first = new Date(y, m, 1), dim = new Date(y, m + 1, 0).getDate(), lead = first.getDay();
        const nowD = new Date(), isCur = y === nowD.getFullYear() && m === nowD.getMonth();
        let u = 0, t = 0;
        let cells = '';
        for (let i = 0; i < lead; i++) cells += '<span class="ms-cell is-void"></span>';
        for (let d = 1; d <= dim; d++) {
            const key = `${y}-${pad(m + 1)}-${pad(d)}`, rec = s.days[key] || {}, future = key > today;
            if (rec.user) u++; if (rec.char) t++;
            const ud = rec.user ? defOf(c, 'user', rec.user) : null, td = rec.char ? defOf(c, 'char', rec.char) : null;
            const match = ud && td && ud.name === td.name;
            cells += `<button type="button" class="ms-cell${key === today ? ' is-today' : ''}${future ? ' is-future' : ''}${match ? ' is-match' : ''}" data-ms="detail" data-key="${key}" ${future ? 'disabled' : ''} aria-label="${m + 1}月${d}日">
                <b class="ms-d">${d}</b>
                ${ud ? `<span class="ms-cs ms-cs-u">${stampHTML(ud, { rot: rotFor(key, 'user'), who: 'user', key })}</span>` : ''}
                ${td ? `<span class="ms-cs ms-cs-c">${stampHTML(td, { rot: rotFor(key, 'char'), who: 'char', key })}</span>` : ''}
                ${key === today && !ud ? '<i class="ms-ghost"></i>' : ''}
                ${match ? '<i class="ms-match" aria-hidden="true">♥</i>' : ''}
              </button>`;
        }
        $('ms-month').innerHTML = `
          <div class="ms-month-head">
            <button type="button" class="ms-nav" data-ms="prev" aria-label="上个月">‹</button>
            <div class="ms-month-title"><b>${y}年${m + 1}月</b><small>你 ${u} 天 · TA ${t} 天</small></div>
            <button type="button" class="ms-nav" data-ms="next" aria-label="下个月" ${isCur ? 'disabled' : ''}>›</button>
          </div>
          <div class="ms-week">${[...WK].map(w => `<span>${w}</span>`).join('')}</div>
          <div class="ms-grid">${cells}</div>
          ${(u || t) ? '' : '<p class="ms-hint">点一下格子，就能盖章或看详情</p>'}`;
    }

    // ───────────────────────── 渲染：月度小结 ─────────────────────────
    function renderSummary(c) {
        const y = view.y, m = view.m, st = monthStats(c, y, m), nowD = new Date();
        const isCur = y === nowD.getFullYear() && m === nowD.getMonth();
        const el = $('ms-summary');
        if (!st.any) {
            el.innerHTML = `<div class="ms-sum-card ms-sum-empty"><h3>${m + 1}月小结</h3><p>这个月还空着，从第一枚章开始吧。</p></div>`;
            return;
        }
        const tu = topOf(st.freq.user), tt = topOf(st.freq.char), sw = sweetOf(st);
        const top = (who, e, nm, av) => e
            ? `<div class="ms-top">${avatarHTML(av, nm)}<small>${esc(nm)}最常盖</small>${stampHTML(e.def, { size: 64, rot: rotFor('top', who) })}<b>「${esc(e.def.name)}」× ${e.n}</b><em>${esc(titleOf(e.def))}</em></div>`
            : `<div class="ms-top is-none">${avatarHTML(av, nm)}<small>${esc(nm)}最常盖</small><span class="ms-ring-empty">—</span><b>这个月没盖</b></div>`;
        const hearts = st.both ? Math.round(st.same.length / st.both * 5) : 0;
        const heartRow = [0, 1, 2, 3, 4].map(i => `<svg viewBox="0 0 24 24" class="${i < hearts ? 'is-on' : ''}"><use href="#ms-s-heart"/></svg>`).join('');
        const sameCells = st.same.slice(0, 4).map(x => `<div class="ms-mini">${stampHTML(x.u, { size: 34, rot: -6 })}${stampHTML(x.t, { size: 34, rot: 6 })}<small>${Number(x.key.slice(8))}日</small></div>`).join('');
        const matchSub = !st.both ? '这个月还没有两个人都盖章的日子'
            : !st.same.length ? `一起盖章的 ${st.both} 天里，还没撞过章，下个月继续对暗号`
                : `一起盖章的 ${st.both} 天里，有 ${st.same.length} 天盖了同一个章`;
        const hugList = st.hug.slice(0, 3).map(x => `${Number(x.key.slice(5, 7))}/${Number(x.key.slice(8))}（${x.who}）`).join('、');
        const q = st.quote;
        el.innerHTML = `
          <div class="ms-sum-card">
            <div class="ms-sum-head"><h3>${m + 1}月小结</h3><span>${isCur ? '进行中 · 月底会更完整' : '已收进簿子里'}</span></div>
            <p class="ms-sum-line">这个月你们一共盖了 <b>${st.any}</b> 天，其中 <b>${st.both}</b> 天是两个人一起。</p>
            <div class="ms-tops">${top('user', tu, myNameOf(c), c.myAvatar)}${top('char', tt, nameOf(c), c.avatar)}</div>
            <div class="ms-match-card">
              <div class="ms-match-main"><div><small>默契日</small><strong>${st.same.length}<span>天</span></strong></div><div class="ms-hearts" aria-label="默契指数">${heartRow}</div></div>
              <p>${matchSub}</p>
              ${sameCells ? `<div class="ms-minis">${sameCells}${st.same.length > 4 ? `<span class="ms-more">还有 ${st.same.length - 4} 天</span>` : ''}</div>` : ''}
              ${st.sameMood.length ? `<p class="ms-sub-note">另外有 ${st.sameMood.length} 天虽然章不一样，但心情是同频的</p>` : ''}
            </div>
            <div class="ms-chip-row">
              <div class="ms-stat"><strong>${st.streak}<span>天</span></strong><small>最长连续一起盖章</small></div>
              <div class="ms-stat"><strong>${sw.pct}<span>%</span></strong><small>糖度 · ${esc(sw.text)}</small></div>
              <div class="ms-stat"><strong>${st.hug.length}<span>天</span></strong><small>需要抱抱的日子</small></div>
            </div>
            ${st.hug.length ? `<p class="ms-sub-note">${esc(hugList)}${st.hug.length > 3 ? ' …' : ''} 这些天多抱一下吧。</p>` : ''}
            ${q ? `<blockquote class="ms-quote"><span>这个月最长的一句心里话</span>${esc(q.text)}<cite>${q.who === 'user' ? esc(myNameOf(c)) : esc(nameOf(c))} · ${Number(q.key.slice(5, 7))}月${Number(q.key.slice(8))}日 · 「${esc(q.def.name)}」</cite></blockquote>` : ''}
          </div>`;
    }

    // 上个月的小结还没看过 → 顶部提示
    function renderBanner(c) {
        const s = store(c), nd = new Date(), pd = new Date(nd.getFullYear(), nd.getMonth() - 1, 1);
        const pk = `${pd.getFullYear()}-${pad(pd.getMonth() + 1)}`;
        const el = $('ms-banner');
        const has = Object.keys(s.days).some(k => k.startsWith(pk + '-'));
        if (!has || s.summarySeen === pk) { el.innerHTML = ''; return; }
        el.innerHTML = `<button type="button" class="ms-banner" data-ms="open-prev" data-y="${pd.getFullYear()}" data-m="${pd.getMonth()}"><span>${pd.getMonth() + 1}月的小结出炉啦</span><i>去看看 ›</i></button>`;
    }

    function renderAll() {
        const c = (db.characters || []).find(x => x.id === curId); if (!c) return;
        $('ms-sub').textContent = `${myNameOf(c)} & ${nameOf(c)}`;
        renderBanner(c); renderMonth(c); renderSummary(c);
    }
    // 弹层里正开着某天的详情时，一起刷新（TA 盖章完成、忙碌状态变化）
    function refreshView() { renderAll(); if (sheetKind === 'detail' && detailKey) openDetail(detailKey); }
    function renderLive(chatId) { if (isOpenFor(chatId) && sheetKind === 'detail' && detailKey) openDetail(detailKey); }

    // ───────────────────────── 底部弹层 ─────────────────────────
    let sheetKind = '', detailKey = '';
    function sheet(html, kind) {
        const sh = $('ms-sheet'); sheetKind = kind || '';
        const wasOpen = sh.classList.contains('is-open');
        sh.innerHTML = `<div class="ms-sheet-bg" data-ms="sheet-close"></div><div class="ms-sheet-card${wasOpen ? ' no-anim' : ''}" role="dialog" aria-modal="true"><i class="ms-grab" aria-hidden="true"></i>${html}</div>`;
        sh.setAttribute('aria-hidden', 'false');
        requestAnimationFrame(() => sh.classList.add('is-open'));
    }
    function closeSheet() {
        const sh = $('ms-sheet'); if (!sh) return;
        sh.classList.remove('is-open'); sh.setAttribute('aria-hidden', 'true'); sheetKind = ''; detailKey = '';
        setTimeout(() => { if (!sh.classList.contains('is-open')) sh.innerHTML = ''; }, 260);
    }

    // —— 详情 ——
    function openDetail(key, keepScroll) {
        const c = (db.characters || []).find(x => x.id === curId); if (!c) return;
        detailKey = key;
        const s = store(c), rec = s.days[key] || {}, isToday = key === todayKey();
        // 今天和昨天都可以让 TA 盖 / 重盖（过了午夜，昨晚的章还能补）
        const canTa = isToday || key === dayKey(new Date(Date.now() - 864e5));
        const p = key.split('-').map(Number), dow = new Date(p[0], p[1] - 1, p[2]).getDay();
        const card = who => {
            const r = rec[who], nm = who === 'user' ? myNameOf(c) : nameOf(c), av = avatarHTML(who === 'user' ? c.myAvatar : c.avatar, nm);
            if (!r) {
                const waiting = who === 'char' && busy.has(c.id) && canTa;
                const note = who === 'user' ? (isToday ? '今天还没盖章' : '这天没有盖章')
                    : (waiting ? '正在拿印章…' : (isToday ? (s.settings.aiEnabled === false ? 'TA 今天还没盖' : `TA 还没盖 · 约好 ${esc(s.settings.aiTime)}`) : '这天 TA 没有盖章（也许睡着了）'));
                const ring = waiting ? '<i class="ms-dots"><b></b><b></b><b></b></i>' : (who === 'user' ? '空' : 'zZ');
                return `<article class="ms-dcard is-empty"><header>${av}<b>${esc(nm)}</b></header><span class="ms-ring-empty">${ring}</span><p class="ms-dempty">${note}</p></article>`;
            }
            const d = defOf(c, who, r);
            return `<article class="ms-dcard"><header>${av}<b>${esc(nm)}</b></header>${stampHTML(d, { size: 92, rot: rotFor(key, who), who, key })}<h4>「${esc(d.name)}」</h4><small class="ms-dtitle">${esc(titleOf(d))}</small><blockquote>${r.reason ? esc(r.reason) : '<i>没有写原因</i>'}</blockquote><time>${fmtTime(r.ts)}${r.edited ? ' · 改过' : ''}${r.auto ? ' · 自己来盖的' : ''}</time></article>`;
        };
        const ud = rec.user && defOf(c, 'user', rec.user), td = rec.char && defOf(c, 'char', rec.char);
        let note = '';
        if (ud && td) {
            if (ud.name === td.name) note = '<p class="ms-dnote is-match">♥ 默契！这天你们盖了同一个章</p>';
            else if (ud.mood === 'down' && td.mood === 'down') note = '<p class="ms-dnote is-hug">两个人都不太好，抱一抱吧</p>';
            else if (ud.mood === td.mood) note = '<p class="ms-dnote">章不一样，但心情是同频的</p>';
        }
        const myLabel = rec.user ? '改章' : (isToday ? '盖章' : '补盖');
        const taBtn = canTa ? `<button type="button" class="ms-btn is-soft" data-ms="ta-now" data-key="${key}" ${busy.has(c.id) ? 'disabled' : ''}>${busy.has(c.id) ? 'TA 正在写…' : (rec.char ? '让 TA 重新盖' : '马上让 TA 盖')}</button>` : '';
        const tip = isToday ? `<p class="ms-tip">${s.settings.aiEnabled === false ? 'TA 主动盖章已关闭，可在右上角设置里打开' : `TA 每晚 ${esc(s.settings.aiTime)} 左右会来盖章，也可以点上面按钮催一催`}</p>` : '';
        sheet(`
          <h3 class="ms-sh-title">${p[1]}月${p[2]}日 周${WK[dow]}${isToday ? ' · 今天' : ''}</h3>
          <div class="ms-dpair">${card('user')}${card('char')}</div>
          ${note}
          <div class="ms-sh-actions">
            <button type="button" class="ms-btn is-primary" data-ms="pick-open" data-key="${key}">${myLabel}</button>
            ${taBtn}
          </div>
          ${tip}
          ${rec.user ? `<button type="button" class="ms-link" data-ms="del-mine" data-key="${key}">撤回这枚章</button>` : ''}`, 'detail');
    }

    // —— 选章 / 留原因 ——
    let pick = { key: '', sid: '', reason: '' };
    function openPicker(key) {
        const c = (db.characters || []).find(x => x.id === curId); if (!c) return;
        const s = store(c), cur = (s.days[key] || {}).user;
        pick = { key, sid: cur ? cur.sid : '', reason: cur ? (cur.reason || '') : '' };
        const list = allStamps(c, 'user');
        sheet(`
          <h3 class="ms-sh-title">${dateLabel(key)} 盖哪枚章？</h3>
          <p class="ms-sh-sub">${cur ? '已经盖过啦，可以换一个章或改改原因' : '选一枚章，再留一句原因（不写也可以）'}</p>
          <div class="ms-pick-grid">${list.map(d => `<button type="button" class="ms-pick${d.id === pick.sid ? ' is-on' : ''}" data-ms="pick" data-sid="${esc(d.id)}">${stampHTML(d, {})}<span>${esc(d.name)}</span></button>`).join('')}
            <button type="button" class="ms-pick ms-pick-add" data-ms="custom-add" data-who="user"><i>+</i><span>自定义</span></button></div>
          <div class="ms-chips" id="ms-chips"></div>
          <textarea id="ms-reason" maxlength="60" rows="2" placeholder="为什么是这个章？一句话就好">${esc(pick.reason)}</textarea>
          <div class="ms-sh-actions"><button type="button" class="ms-btn is-ghost" data-ms="sheet-close">取消</button><button type="button" class="ms-btn is-primary" data-ms="commit">盖下去</button></div>`, 'picker');
        refreshChips();
    }
    function refreshChips() {
        const box = $('ms-chips'); if (!box) return;
        const b = BUILTIN_MAP[pick.sid];
        box.innerHTML = b ? b.chips.map(t => `<button type="button" class="ms-chip" data-ms="chip" data-text="${esc(t)}">${esc(t)}</button>`).join('') : '';
    }
    async function commitUser() {
        const c = (db.characters || []).find(x => x.id === curId); if (!c) return;
        if (!pick.sid) { toast('先选一枚章吧'); return; }
        const reasonEl = $('ms-reason'); const reason = (reasonEl ? reasonEl.value : pick.reason).trim().slice(0, 60);
        const s = store(c), key = pick.key, day = s.days[key] || (s.days[key] = {});
        const prev = day.user;
        if (prev && prev.sid === pick.sid && (prev.reason || '') === reason) { closeSheet(); return; }
        const rec = { sid: pick.sid, reason, ts: Date.now() };
        if (prev) rec.edited = true;
        day.user = rec;
        const kind = prev ? 'edit' : (key !== todayKey() ? 'late' : 'new');
        fresh = { who: 'user', key };
        try { if (navigator.vibrate) navigator.vibrate(16); } catch (e) { }
        renderAll(); openDetail(key); refreshTile();
        setTimeout(() => { fresh = null; }, 900);
        await persist();
        notifyStamp(c, 'user', key, rec, kind);
        await persist();
    }
    async function deleteMine(key) {
        const c = (db.characters || []).find(x => x.id === curId); if (!c) return;
        if (!confirm('撤回之后这天你的章就空了，确定吗？')) return;
        const s = store(c), day = s.days[key];
        if (day) { delete day.user; if (!day.user && !day.char) delete s.days[key]; }
        await persist(); closeSheet(); renderAll();
    }
    async function charNow(key) {
        const c = (db.characters || []).find(x => x.id === curId); if (!c) return;
        key = key || todayKey();
        const s = store(c);
        if (s.days[key] && s.days[key].char && !confirm(`${nameOf(c)}${dateLabel(key) === '今天' ? '今天' : dateLabel(key)}已经盖过章了，要让 TA 重新盖一次吗？`)) return;
        await charStamp(c.id, key, true);
    }

    // —— 设置 ——
    function customGrid(c, who) {
        const list = store(c).custom[who];
        return `<div class="ms-cu-grid">${list.map(d => `<div class="ms-cu"><button type="button" class="ms-cu-x" data-ms="custom-del" data-who="${who}" data-id="${esc(d.id)}" aria-label="删除">×</button>${stampHTML(d, {})}<span>${esc(d.name)}</span></div>`).join('')}
          ${list.length < MAX_CUSTOM ? `<button type="button" class="ms-cu ms-cu-add" data-ms="custom-add" data-who="${who}"><i>+</i><span>添加</span></button>` : ''}</div>`;
    }
    function openSettings() {
        const c = (db.characters || []).find(x => x.id === curId); if (!c) return;
        const s = store(c), st = s.settings, la = s.lastAuto;
        const autoNote = la ? `上次自动盖章：${esc(dateLabel(la.key))} ${fmtTime(la.ts)} ${la.ok ? '成功' : '没成功（' + esc(la.msg || '未知原因') + '）'}` : '还没有自动盖章记录';
        sheet(`
          <h3 class="ms-sh-title">戳章簿设置</h3>
          <div class="ms-set-block">
            <div class="ms-row"><div><b>让 ${esc(nameOf(c))} 主动盖章</b><small>每天到点，TA 会根据当天的心情自己盖一枚，并写下原因。</small></div><label class="ms-switch"><input type="checkbox" data-set="aiEnabled" ${st.aiEnabled !== false ? 'checked' : ''}><i></i></label></div>
            <div class="ms-row"><div><b>盖章时间</b><small>一般是睡前。网页在后台没法计时，回到应用后会马上补盖；凌晨 5 点前回来，会补上昨晚那一次。</small></div><input type="time" class="ms-time" data-set="aiTime" value="${esc(st.aiTime)}"></div>
            <div class="ms-quick">${['21:00', '22:30', '23:30'].map(t => `<button type="button" class="ms-chip" data-ms="time" data-t="${t}">${t}</button>`).join('')}</div>
            <p class="ms-auto">${autoNote}</p>
            <div class="ms-row"><div><b>现在就让 TA 盖</b><small>不用等到约好的时间，会调用一次 AI。</small></div><button type="button" class="ms-btn is-soft is-sm" data-ms="ta-now">马上盖</button></div>
          </div>
          <div class="ms-set-block">
            <div class="ms-row"><div><b>盖章时在聊天里互相通知</b><small>你盖章、TA 盖章，聊天室里都会出现一条提示，TA 也会知道。</small></div><label class="ms-switch"><input type="checkbox" data-set="notify" ${st.notify !== false ? 'checked' : ''}><i></i></label></div>
          </div>
          <div class="ms-set-block">
            <div class="ms-row"><div><b>开屏动画</b><small>每次打开戳章簿时的小小仪式，点一下可以跳过。</small></div><label class="ms-switch"><input type="checkbox" data-set="splash" ${st.splash !== false ? 'checked' : ''}><i></i></label></div>
          </div>
          <div class="ms-set-block"><b class="ms-set-h">我的印章</b><small>除了内置的 10 枚，可以加上自己的，比如喜欢的 QQ 头像。</small>${customGrid(c, 'user')}</div>
          <div class="ms-set-block"><b class="ms-set-h">${esc(nameOf(c))} 的印章</b><small>TA 盖章时会从这些章里选，可以放 TA 的头像或表情。</small>${customGrid(c, 'char')}</div>
          <div class="ms-sh-actions"><button type="button" class="ms-btn is-primary" data-ms="sheet-close">完成</button></div>`, 'settings');
    }

    // —— 自定义印章 ——
    let form = null;
    function openForm(who, back) {
        form = { who, img: '', name: '', ink: INKS[0], mood: 'calm', back };
        sheet(`
          <h3 class="ms-sh-title">新增${who === 'user' ? '我' : 'TA'}的印章</h3>
          <div class="ms-form-prev" id="ms-form-prev"></div>
          <label class="ms-field"><span>章名（最多 6 个字）</span><input type="text" id="ms-f-name" maxlength="6" placeholder="例如：撒娇"></label>
          <div class="ms-field"><span>图片</span>
            <div class="ms-file-row"><label class="ms-btn is-soft is-sm ms-file">选择图片<input type="file" id="ms-f-file" accept="image/*" hidden></label><input type="url" id="ms-f-url" placeholder="或粘贴图片链接"></div></div>
          <div class="ms-field"><span>印章颜色</span><div class="ms-inks">${INKS.map((k, i) => `<button type="button" class="ms-ink${i === 0 ? ' is-on' : ''}" data-ms="ink" data-ink="${k}" style="--c:${k}" aria-label="颜色"></button>`).join('')}</div></div>
          <div class="ms-field"><span>这枚章代表的心情</span><div class="ms-seg">${['up', 'calm', 'down'].map(k => `<button type="button" class="${k === 'calm' ? 'is-on' : ''}" data-ms="mood" data-mood="${k}">${MOOD_LABEL[k]}</button>`).join('')}</div><small>用来算月底的「糖度」和「抱抱日」。</small></div>
          <div class="ms-sh-actions"><button type="button" class="ms-btn is-ghost" data-ms="form-cancel">取消</button><button type="button" class="ms-btn is-primary" data-ms="form-save">保存</button></div>`, 'form');
        refreshFormPrev();
    }
    function refreshFormPrev() {
        const box = $('ms-form-prev'); if (!box || !form) return;
        box.innerHTML = form.img
            ? `${stampHTML({ name: form.name, img: form.img, ink: form.ink }, { size: 96, rot: -4 })}<em>${esc(form.name || '章名')}</em>`
            : '<span class="ms-ring-empty" style="--sz:96px">预览</span>';
    }
    async function saveForm() {
        const c = (db.characters || []).find(x => x.id === curId); if (!c || !form) return;
        const name = form.name.trim();
        if (!name) { toast('给这枚章起个名字吧'); return; }
        if (!form.img) { toast('还没有选图片'); return; }
        const s = store(c);
        if (s.custom[form.who].length >= MAX_CUSTOM) { toast(`每个人最多 ${MAX_CUSTOM} 枚自定义章`); return; }
        s.custom[form.who].push({ id: 'cu_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), name, img: form.img, ink: form.ink, mood: form.mood, title: `「${name}」常驻选手` });
        await persist(); toast('新印章已加入');
        const back = form.back; form = null; if (back) back(); else closeSheet();
    }
    async function deleteCustom(who, id) {
        const c = (db.characters || []).find(x => x.id === curId); if (!c) return;
        const s = store(c), d = s.custom[who].find(x => x.id === id); if (!d) return;
        if (!confirm(`删除印章「${d.name}」？已经盖过的记录会保留。`)) return;
        // 已经盖过的记录先留一份快照，删了章也不会让历史变空
        Object.keys(s.days).forEach(k => { const r = s.days[k][who]; if (r && r.sid === id && !r.snap) r.snap = { name: d.name, img: d.img, ink: d.ink, mood: d.mood, title: d.title }; });
        s.custom[who] = s.custom[who].filter(x => x.id !== id);
        await persist(); openSettings();
    }

    // ───────────────────────── 事件 ─────────────────────────
    async function onClick(e) {
        const t = e.target.closest('[data-ms]'); if (!t) return;
        const a = t.dataset.ms, c = (db.characters || []).find(x => x.id === curId);
        switch (a) {
            case 'close': close(); break;
            case 'settings': openSettings(); break;
            case 'sheet-close': closeSheet(); break;
            case 'prev': { const d = new Date(view.y, view.m - 1, 1); view = { y: d.getFullYear(), m: d.getMonth() }; renderMonth(c); renderSummary(c); markSeen(c); break; }
            case 'next': { const d = new Date(view.y, view.m + 1, 1), n = new Date(); if (d > new Date(n.getFullYear(), n.getMonth(), 1)) break; view = { y: d.getFullYear(), m: d.getMonth() }; renderMonth(c); renderSummary(c); markSeen(c); break; }
            case 'detail': openDetail(t.dataset.key); break;
            case 'stamp-my': openPicker(todayKey()); break;
            case 'pick-open': openPicker(t.dataset.key); break;
            case 'pick': {
                pick.sid = t.dataset.sid; const box = $('ms-reason'); if (box) pick.reason = box.value;
                t.closest('.ms-pick-grid').querySelectorAll('.ms-pick').forEach(x => x.classList.toggle('is-on', x === t));
                refreshChips(); break;
            }
            case 'chip': { const box = $('ms-reason'); if (box) { box.value = t.dataset.text; box.focus(); } break; }
            case 'commit': commitUser(); break;
            case 'del-mine': deleteMine(t.dataset.key); break;
            case 'ta-now': charNow(t.dataset.key); break;
            case 'time': { const inp = ov().querySelector('[data-set="aiTime"]'); if (inp) { inp.value = t.dataset.t; inp.dispatchEvent(new Event('change', { bubbles: true })); } break; }
            case 'open-prev': { view = { y: Number(t.dataset.y), m: Number(t.dataset.m) }; renderMonth(c); renderSummary(c); markSeen(c); const el = $('ms-summary'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' }); break; }
            case 'custom-add': { const who = t.dataset.who, from = sheetKind, key = pick.key; openForm(who, () => { if (from === 'picker') openPicker(key); else openSettings(); }); break; }
            case 'custom-del': deleteCustom(t.dataset.who, t.dataset.id); break;
            case 'ink': { if (!form) break; form.ink = t.dataset.ink; t.parentNode.querySelectorAll('.ms-ink').forEach(x => x.classList.toggle('is-on', x === t)); refreshFormPrev(); break; }
            case 'mood': { if (!form) break; form.mood = t.dataset.mood; t.parentNode.querySelectorAll('button').forEach(x => x.classList.toggle('is-on', x === t)); break; }
            case 'form-cancel': { const back = form && form.back; form = null; if (back) back(); else closeSheet(); break; }
            case 'form-save': saveForm(); break;
        }
    }
    const ov = () => $('ms-overlay');
    async function onChange(e) {
        const t = e.target, c = (db.characters || []).find(x => x.id === curId); if (!c) return;
        if (t.dataset && t.dataset.set) {
            const s = store(c);
            if (t.dataset.set === 'aiEnabled') s.settings.aiEnabled = t.checked;
            else if (t.dataset.set === 'notify') s.settings.notify = t.checked;
            else if (t.dataset.set === 'splash') s.settings.splash = t.checked;
            else if (t.dataset.set === 'aiTime') {
                if (!/^\d{1,2}:\d{2}$/.test(t.value)) return; s.settings.aiTime = t.value;
                for (const k of [...attempts.keys()]) if (k.startsWith(c.id)) attempts.delete(k);
            }
            await persist(); setTimeout(tick, 300);
        } else if (t.id === 'ms-f-file' && form) {
            const f = t.files && t.files[0]; if (!f) return;
            try {
                form.img = typeof compressImage === 'function' ? await compressImage(f, { maxWidth: 160, maxHeight: 160, quality: 0.85 }) : await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsDataURL(f); });
                const u = $('ms-f-url'); if (u) u.value = '';
                refreshFormPrev();
            } catch (err) { toast('图片读取失败，换一张试试'); }
        } else if (t.id === 'ms-f-url' && form) {
            const v = t.value.trim(); if (v) { form.img = v; refreshFormPrev(); }
        }
    }
    function onInput(e) {
        const t = e.target;
        if (t.id === 'ms-f-name' && form) { form.name = t.value; const em = $('ms-form-prev') && $('ms-form-prev').querySelector('em'); if (em) em.textContent = t.value || '章名'; }
        if (t.id === 'ms-reason') pick.reason = t.value;
    }
    function markSeen(c) {
        if (!c) return;
        const s = store(c), nd = new Date(), pd = new Date(nd.getFullYear(), nd.getMonth() - 1, 1), pk = `${pd.getFullYear()}-${pad(pd.getMonth() + 1)}`;
        if (view.y === pd.getFullYear() && view.m === pd.getMonth() && s.summarySeen !== pk) { s.summarySeen = pk; persist(); renderBanner(c); }
    }

    // ───────────────────────── 开屏动画 ─────────────────────────
    // 封面上「咚、咚」盖下两枚章（一枚你的、一枚 TA 的），再盖上本月邮戳，然后翻开。点一下可跳过。
    function showSplash(c) {
        const o = ov(), old = $('ms-splash'); if (old) old.remove();
        if (store(c).settings.splash === false) return;
        try { if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return; } catch (e) { }
        const love = BUILTIN_MAP.love, miss = BUILTIN_MAP.miss, mo = new Date().getMonth() + 1;
        const title = [...'心情戳章簿'].map((ch, i) => `<span style="animation-delay:${1.3 + i * 0.07}s">${ch}</span>`).join('');
        const el = document.createElement('div');
        el.className = 'ms-splash'; el.id = 'ms-splash';
        el.innerHTML = `
          <div class="ms-scatter" aria-hidden="true">${scatterHTML()}</div>
          <div class="ms-sp-card">
            <span class="ms-sp-s ms-sp-s1" style="--ink:${love.ink};--d:.75s">${stampHTML(love, { rot: -8 })}</span>
            <span class="ms-sp-s ms-sp-s2" style="--ink:${miss.ink};--d:1.1s">${stampHTML(miss, { rot: 7 })}</span>
            <svg class="ms-sp-postmark" viewBox="0 0 90 40" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><circle cx="66" cy="20" r="16"/><circle cx="66" cy="20" r="12.5" stroke-width=".8" stroke-dasharray="1.6 2.4"/><path d="M4 11q6-4 12 0t12 0t12 0M4 20q6-4 12 0t12 0t12 0M4 29q6-4 12 0t12 0t12 0"/></g><text x="66" y="24.5" text-anchor="middle" font-size="11" font-weight="700" fill="currentColor">${mo}月</text></svg>
          </div>
          <h1 class="ms-sp-title" aria-label="心情戳章簿">${title}</h1>
          <p class="ms-sp-sub">${esc(myNameOf(c))} &amp; ${esc(nameOf(c))}</p>`;
        o.appendChild(el);
        const kill = () => { if (el.parentNode) el.remove(); };
        el.addEventListener('click', () => { el.classList.add('is-skip'); setTimeout(kill, 320); });
        setTimeout(kill, 4300);
    }

    // ───────────────────────── 打开 / 关闭 ─────────────────────────
    function open() {
        const c = getChat();
        if (!c) { toast('心情戳章簿目前只支持角色私聊。'); return; }
        ensureUi();
        const s = store(c); curId = c.id;
        const n = new Date(); view = { y: n.getFullYear(), m: n.getMonth() };
        if (s.unseenChar) { s.unseenChar = false; persist(); }
        const o = ov(); o.classList.add('is-open'); o.setAttribute('aria-hidden', 'false');
        renderAll(); refreshTile();
        const sc = $('ms-scroll'); if (sc) sc.scrollTop = 0;
        showSplash(c);
        persist();
        setTimeout(tick, 800);
    }
    function close() {
        const o = ov(); if (!o) return;
        closeSheet(); form = null;
        o.classList.remove('is-open'); o.setAttribute('aria-hidden', 'true'); fresh = null;
        refreshTile();
    }
    window.openMoodStamp = open;

    // ───────────────────────── 聊天拓展面板入口（放在心笺旁边） ─────────────────────────
    function injectTile() {
        if ($('mood-stamp-btn')) return;
        const panel = $('chat-expansion-panel'); if (!panel) return;
        const tile = document.createElement('div');
        tile.className = 'expansion-item'; tile.id = 'mood-stamp-btn'; tile.setAttribute('role', 'button'); tile.tabIndex = 0;
        tile.innerHTML = `<div class="expansion-item-icon"><span style="display:flex;color:#555">${ICON_TILE}</span></div><span class="expansion-item-name">戳章</span>`;
        const heart = $('heart-letter-btn'), offline = $('offline-theater-btn'), grid = panel.querySelector('.expansion-grid');
        if (heart && heart.parentNode) heart.insertAdjacentElement('afterend', tile);
        else if (offline && offline.parentNode) offline.insertAdjacentElement('afterend', tile);
        else if (grid) grid.appendChild(tile);
        else return;
        tile.addEventListener('click', open);
        tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
        // 面板顺序被用户自定义过时，让新按钮跟在心笺后面
        try {
            const L = db.expansionLayout;
            if (L && Array.isArray(L.order) && L.order.length && !L.order.includes('mood-stamp-btn')) {
                const i = L.order.indexOf('heart-letter-btn');
                if (i >= 0) L.order.splice(i + 1, 0, 'mood-stamp-btn'); else L.order.push('mood-stamp-btn');
            }
        } catch (e) { }
    }
    function refreshTile() {
        const b = $('mood-stamp-btn'); if (!b) return;
        let c = null; try { c = getChat(); } catch (e) { }
        const has = !!(c && c.moodStamp && c.moodStamp.unseenChar);
        const ic = b.querySelector('.expansion-item-icon'); let dot = b.querySelector('.ms-dot');
        if (has && !dot && ic) ic.insertAdjacentHTML('beforeend', '<i class="ms-dot"></i>');
        else if (!has && dot) dot.remove();
    }

    // 启动：入口注入 + 定时检查
    function boot() {
        injectTile(); refreshTile();
        if (!window.__msTimer) window.__msTimer = setInterval(() => { injectTile(); refreshTile(); }, 2500);
        if (!window.__msTick) window.__msTick = setInterval(tick, 30000);
        const wake = () => setTimeout(tick, 1500);
        document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') wake(); });
        window.addEventListener('focus', wake);
        window.addEventListener('pageshow', wake);
        window.addEventListener('online', wake);
        setTimeout(tick, 3000);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
