/* 慢慢：把一件想做的事交给 TA，TA 用对话气泡一步一步带你做。
 * 入口在聊天拓展面板（戳章旁边）。数据挂在角色身上（和戳章、心笺一样，不需要升级数据库版本）：
 *   chat.taskBuddy = {
 *     v: 1, apiCalls: 0,
 *     settings: { notify, stepNotify, aiCheer },
 *     tasks: [{
 *       id, title, note, status:'active'|'done'|'dropped', paused, createdAt, doneAt, ctxMsgId, calls,
 *       steps: [{ id, text, mins, status:'todo'|'done'|'skipped', doneAt }],
 *       log:   [{ id, who:'char'|'user'|'sys', kind:'text'|'step', text, stepId, ts }]
 *     }]
 *   }
 * API 调用：你点一次，TA 就按人设回应一次（=1 次 API）：开新事 / 做完了 / 拆小一点 / 休息 / 回来 / 跳过 / 放下 / 发一句话。
 *   加一步、回列表、改设置不调用。设置里可以关掉「每次点击都让 TA 回应」来省 API（关掉后只有 开新事 / 拆小 / 发一句话 会调用）
 * 界面：每个步骤一页。第一页含开场对话，之后每次 TA 发出新的步骤卡片就翻到新的一页；
 *   点顶部的圆点（或左右滑动）可以回看每一步当时的样子（只读）。
 * 和聊天室的联动：
 *   - 开始 / 完成 / 放下 → 聊天室出现一条系统提示（可见）+ 一条给 AI 看的上下文
 *   - 每做完一步 → 只更新一条「给 AI 看的进度」（不可见、同一件事只留最新一条，不会刷屏）
 */
(function () {
    'use strict';
    const NAME = '慢慢';   // 功能名称：想改名字只改这一行

    // ───────────────────────── 基础工具 ─────────────────────────
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const toast = m => { try { if (typeof showToast === 'function') showToast(m); } catch (e) { } };
    const persist = () => { try { return Promise.resolve(typeof saveData === 'function' ? saveData() : null); } catch (e) { return Promise.resolve(); } };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const uid = p => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const hash = str => { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const getChat = () => (typeof currentChatId === 'undefined' || typeof currentChatType === 'undefined' || currentChatType !== 'private') ? null : (db.characters || []).find(c => c.id === currentChatId);
    const nameOf = c => c.remarkName || c.realName || 'TA';
    const myNameOf = c => c.myName || '我';
    const cleanBracket = s => String(s == null ? '' : s).replace(/[\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    const pad = n => String(n).padStart(2, '0');
    const fmtDate = ts => { const d = new Date(ts); return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`; };

    // ───────────────────────── 数据 ─────────────────────────
    function store(c) {
        if (!c.taskBuddy || typeof c.taskBuddy !== 'object') c.taskBuddy = {};
        const s = c.taskBuddy;
        s.v = 1;
        s.settings = Object.assign({ notify: true, stepNotify: true, aiCheer: true }, s.settings || {});
        if (typeof s.apiCalls !== 'number') s.apiCalls = 0;
        if (!Array.isArray(s.tasks)) s.tasks = [];
        return s;
    }
    const findTask = (c, id) => store(c).tasks.find(t => t.id === id);
    const curStep = t => (t.steps || []).find(x => x.status === 'todo') || null;
    const doneCount = t => (t.steps || []).filter(x => x.status === 'done' || x.status === 'skipped').length;
    const activeTasks = c => store(c).tasks.filter(t => t.status === 'active').sort((a, b) => b.createdAt - a.createdAt);
    const pastTasks = c => store(c).tasks.filter(t => t.status !== 'active').sort((a, b) => (b.doneAt || b.createdAt) - (a.doneAt || a.createdAt));

    // ───────────────────────── 聊天室通知 ─────────────────────────
    function pushChat(chat, displayText, contextText) {
        const now = Date.now();
        if (displayText) {
            const disp = { id: `msg_tb_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'system', content: `[system-display:${displayText}]`, timestamp: now, isContextDisabled: true };
            chat.history.push(disp);
            try { if (typeof currentChatId !== 'undefined' && currentChatId === chat.id && typeof addMessageBubble === 'function') addMessageBubble(disp, chat.id, 'private'); } catch (e) { }
        }
        if (contextText) {
            const t = `[system: ${contextText}]`;
            const id = `msg_context_${now}_${Math.random().toString(36).slice(2, 6)}`;
            chat.history.push({ id, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now + 1 });
            return id;
        }
        return null;
    }
    function dropCtx(chat, t) { if (t.ctxMsgId) { const i = chat.history.findIndex(m => m.id === t.ctxMsgId); if (i >= 0) chat.history.splice(i, 1); t.ctxMsgId = null; } }
    // 进度上下文：同一件事只保留最新一条，免得聊天记录被塞满
    function pushProgress(chat, t, text) { dropCtx(chat, t); t.ctxMsgId = pushChat(chat, null, text); }
    function progressText(c, t) {
        const me = cleanBracket(myNameOf(c)), title = cleanBracket(t.title), n = t.steps.length, k = doneCount(t), cs = curStep(t);
        return `${me}正在「${NAME}」里做「${title}」，进度 ${k}/${n}。${cs ? `现在这一步是：「${cleanBracket(cs.text)}」。` : ''}${t.paused ? '（TA 现在先休息一下，还没继续。）' : ''}${t.lastSay ? `TA 刚在「${NAME}」里对你说：「${cleanBracket(t.lastSay.text).slice(0, 60)}」。` : ''}你可以在聊天里自然地问问进度、给一点鼓励，不用逐字复述这条信息。`;
    }
    function notifyStart(c, t) {
        if (store(c).settings.notify === false) return;
        const me = cleanBracket(myNameOf(c)), cs = curStep(t);
        dropCtx(c, t);
        t.ctxMsgId = pushChat(c, `${me} 在${NAME}里开始了「${cleanBracket(t.title)}」`,
            `${me}在你们的「${NAME}」（一步步陪对方做事的小功能）里开始做一件事：「${cleanBracket(t.title)}」${t.note ? `（TA 补充：${cleanBracket(t.note)}）` : ''}，已经拆成 ${t.steps.length} 步${cs ? `，第一步是「${cleanBracket(cs.text)}」` : ''}。你正在陪TA一步步做，聊天里可以自然地关心进度、鼓励TA，不用逐字复述。`);
    }
    function notifyDone(c, t) {
        if (store(c).settings.notify === false) return;
        const me = cleanBracket(myNameOf(c)); dropCtx(c, t);
        t.ctxMsgId = pushChat(c, `${me} 在${NAME}里完成了「${cleanBracket(t.title)}」`,
            `${me}刚刚在「${NAME}」里把「${cleanBracket(t.title)}」全部做完了（共 ${t.steps.length} 步）。这是一件值得认可的小事，可以在聊天里自然地夸夸TA、问问感觉怎么样。`);
    }
    function notifyDrop(c, t) {
        if (store(c).settings.notify === false) return;
        const me = cleanBracket(myNameOf(c)); dropCtx(c, t);
        t.ctxMsgId = pushChat(c, `${me} 在${NAME}里先放下了「${cleanBracket(t.title)}」`,
            `${me}先把「${NAME}」里的「${cleanBracket(t.title)}」放下了（做到 ${doneCount(t)}/${t.steps.length} 步）。不要责怪或催促，温和地接住TA就好。`);
    }

    // ───────────────────────── AI ─────────────────────────
    function apiFor(c) {
        const base = db.apiSettings || {};
        let r = { ...base };
        if (c && c.exclusiveApiEnabled && c.exclusiveApiPreset) {
            const p = (db.apiPresets || []).find(x => x.name === c.exclusiveApiPreset);
            if (p && p.data) r = { ...base, url: p.data.apiUrl || base.url, key: p.data.apiKey || base.key, model: p.data.model || base.model, provider: p.data.provider || base.provider, temperatureEnabled: p.data.temperatureEnabled ?? base.temperatureEnabled, temperature: p.data.temperature ?? base.temperature };
        }
        if (typeof resolveAuxiliaryApiConfig === 'function') r = resolveAuxiliaryApiConfig('taskBuddy', r);
        return r;
    }
    function apiReady(c) { const a = apiFor(c); return !!(a && a.url && a.key && a.model); }
    async function askAI(c, t, prompt, temperature) {
        const api = apiFor(c);
        if (!api || !api.url || !api.key || !api.model) throw new Error('no-api');
        const s = store(c); s.apiCalls++; if (t) t.calls = (t.calls || 0) + 1;
        const { requestBody, endpoint, headers } = buildChatApiRequest(api, [{ role: 'user', content: prompt }], { temperature: temperature == null ? 0.8 : temperature });
        const raw = await fetchAiResponse(api, requestBody, headers, endpoint);
        return String(raw || '').replace(/<think(?:ing)?\b[^>]*>[\s\S]*?<\/think(?:ing)?\s*>/gi, '').replace(/<\/?think(?:ing)?\b[^>]*>/gi, '').trim();
    }
    // AI 失败时提示一下原因（同一段时间只提示一次），不然用户不知道为什么变成了内置小话
    let lastWarn = 0;
    function warn(what, e) {
        console.warn(`[${NAME}] ${what}`, e);
        const now = Date.now(); if (now - lastWarn < 30000) return; lastWarn = now;
        const m = (e && e.message === 'unparsed') ? 'TA 的回复格式不对' : String((e && e.message) || '请求失败').slice(0, 40);
        toast(`${NAME}：${what}没成功（${m}），先用简单的办法`);
    }
    function parseJSON(raw) {
        const t = String(raw || '').replace(/```json|```/gi, '').trim();
        const a = t.indexOf('{'), b = t.lastIndexOf('}');
        if (a < 0 || b <= a) return null;
        try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
    }
    // 平时说话的样子：取 TA 最近几句，让 AI 照着说；同时据此去掉「人设里没出现过」的语气词
    function charSamples(c) {
        const ta = c.realName || nameOf(c);
        return (c.history || []).filter(m => m.role === 'assistant').slice(-8).map(m => {
            const t = String(m.content == null ? '' : m.content).replace(/\[.*?的消息：([\s\S]+?)\]/, '$1').replace(/\s+/g, ' ').trim();
            return (!t || /^\[/.test(t)) ? '' : t.slice(0, 70);
        }).filter(Boolean).slice(-6);
    }
    function sanitize(c, text) {
        const ref = String(c.persona || '') + charSamples(c).join('');
        let t = String(text || '');
        if (!/[～~]/.test(ref)) t = t.replace(/[～~]+/g, '');
        if (!/[哦喔啦呀]/.test(ref)) t = t.replace(/[哦喔啦呀]+(?=[。！!？?…，,]*$)/g, '');
        return t.trim();
    }
    function cleanLines(c, v, max) {
        const arr = Array.isArray(v) ? v : String(v || '').split('\n');
        return arr.map(x => sanitize(c, String(x || '').replace(/^[\s\-•·\d.、)）]+/, '').replace(/^[\s"'“”「」『』]+|[\s"'“”「」『』]+$/g, ''))).filter(Boolean).slice(0, max || 3).map(x => x.slice(0, 60));
    }
    function cleanSteps(v, max) {
        if (!Array.isArray(v)) return [];
        return v.map(x => {
            const text = String(typeof x === 'string' ? x : (x && x.text) || '').replace(/^[\s\d.、)）\-•·]+/, '').trim().slice(0, 50);
            let mins = Number(x && x.mins); if (!isFinite(mins) || mins <= 0) mins = 10; mins = Math.max(1, Math.min(60, Math.round(mins)));
            return text ? { id: uid('s'), text, mins, status: 'todo' } : null;
        }).filter(Boolean).slice(0, max || 8);
    }
    function head(c) {
        const me = c.myName || '用户', ta = c.realName || nameOf(c);
        const recent = (c.history || []).slice(-10).map(m => {
            const t = String(m.content == null ? '' : m.content).replace(/\[.*?的消息：([\s\S]+?)\]/, '$1').replace(/\s+/g, ' ').trim();
            if (!t || /^\[system/i.test(t)) return '';
            return `${m.role === 'user' ? me : ta}: ${t.slice(0, 120)}`;
        }).filter(Boolean).join('\n');
        const sm = charSamples(c);
        return `你正在扮演 ${ta}。${me}把一件想做的事交给你，你正通过「${NAME}」这个小功能，用聊天气泡一步一步陪TA做完。\n\n【角色人设】\n${c.persona || '无'}\n\n【对方（${me}）的人设】\n${c.myPersona || '无'}\n${sm.length ? `\n【你平时在聊天里说话的样子（认真模仿口吻、句长和用词）】\n${sm.join('\n')}\n` : ''}\n【最近的对话】\n${recent || '（还没有聊过）'}\n`;
    }
    const STYLE = '说话必须完全符合你的人设和上面「说话的样子」：不要用人设和聊天记录里没出现过的语气词（如「哦」「呢」「啦」「呀」）、波浪号、颜文字或叠词；拿不准时就用最朴素、简短的句子；不说「加油」「你最棒」这类空话，要点到具体做了什么；不要像客服。';

    async function aiPlan(c, t) {
        const prompt = `${head(c)}
【${c.myName || '用户'}想做的事】${t.title}
${t.note ? `【TA 补充】${t.note}\n` : ''}
请把这件事拆成 3~8 个小步骤，并先说一两句开场话。要求：
- 每一步都是具体、马上能动手的小动作，每步 5~15 分钟能完成，写成不超过 24 个字的一句话；
- 第一步要特别小（5 分钟内、门槛极低），帮TA顺利开始；
- ${STYLE}开场话 1~2 句，每句不超过 30 个字，不要复述任务；
- 只输出 JSON，不要任何别的文字或代码块标记，格式：
{"say":["开场话1","开场话2"],"steps":[{"text":"步骤","mins":5}]}`;
        const j = parseJSON(await askAI(c, t, prompt, 0.8));
        const steps = j && cleanSteps(j.steps, 8);
        if (!steps || steps.length < 1) throw new Error('unparsed');
        return { say: cleanLines(c, j.say, 2), steps };
    }
    async function aiCheer(c, t, step, next) {
        const last = !next;
        const done = t.steps.filter(x => x.status === 'done').map(x => x.text).slice(-4).join('；');
        const prompt = `${head(c)}
【任务】${t.title}（进度 ${doneCount(t)}/${t.steps.length}）
【${c.myName || '用户'}刚刚做完的这一步】${step.text}
${done ? `【之前已完成】${done}\n` : ''}${next ? `【接下来的一步】${next.text}` : '【这是最后一步，整件事都做完了】'}

请回应TA刚完成这一步。要求：
- ${STYLE}
- 输出 ${last ? '2~3' : '1~2'} 行，每行是一个独立的小气泡，每行不超过 28 个字；
- ${last ? '认可这整件事做完了，可以问问TA现在感觉怎么样；' : '先具体地认可刚做完的这一步，再自然地带出要去做下一步（下一步的具体内容会单独显示，不用重复）；'}
- 只输出这几行文字，不要序号、引号、署名。`;
        const lines = cleanLines(c, await askAI(c, t, prompt, 0.85), last ? 3 : 2);
        if (!lines.length) throw new Error('unparsed');
        return lines;
    }
    async function aiShrink(c, t, step) {
        const prompt = `${head(c)}
【任务】${t.title}
【${c.myName || '用户'}觉得太难 / 卡住的这一步】${step.text}

请把这一步拆成 2~3 个更小的步骤，并先用一两句话接住TA。要求：
- 每个小步骤 1~5 分钟能做完，门槛极低，写成不超过 24 个字的一句话，要和这件事本身相关；
- ${STYLE}接住的话 1~2 句，每句不超过 30 个字，不要责备，让TA觉得卡住很正常；
- 只输出 JSON，不要别的文字，格式：
{"say":["接住的话"],"steps":[{"text":"更小的步骤","mins":3}]}`;
        const j = parseJSON(await askAI(c, t, prompt, 0.8));
        const steps = j && cleanSteps(j.steps, 3);
        if (!steps || !steps.length) throw new Error('unparsed');
        return { say: cleanLines(c, j.say, 2), steps };
    }

    function eventDesc(c, t, kind, extra) {
        const me = c.myName || '用户', cs = curStep(t), prog = `进度 ${doneCount(t)}/${t.steps.length}`;
        switch (kind) {
            case 'rest': return { d: `${me}说想先休息一下（${prog}）。`, r: '让TA放心休息，不催促，不说教。' };
            case 'back': return { d: `${me}休息回来了，准备继续做。${cs ? `接下来这一步是：${cs.text}` : ''}`, r: '简短，不用太热情，自然地接上就好；下一步的具体内容会单独显示，不用重复。' };
            case 'skip': return { d: `${me}想先跳过这一步：「${extra.text}」。${cs ? `之后是：${cs.text}` : '这已经是最后一步了。'}`, r: '不追问原因，轻轻带过。' };
            case 'drop': return { d: `${me}决定先放下这件事了（${prog}）。`, r: '不挽留、不责备，接住TA就好。' };
            case 'manual': return { d: `${me}自己写好了步骤：${extra.lines.join('；')}。`, r: '简短确认一下，表示会陪着做。' };
        }
        return { d: '', r: '' };
    }
    async function aiReact(c, t, kind, extra) {
        const ev = eventDesc(c, t, kind, extra);
        const prompt = `${head(c)}
【任务】${t.title}
【刚刚发生的事】${ev.d}

请回应TA。要求：
- ${STYLE}
- ${ev.r}
- 输出 1~2 行，每行是一个独立的小气泡，每行不超过 28 个字；
- 只输出这几行文字，不要序号、引号、署名。`;
        const lines = cleanLines(c, await askAI(c, t, prompt, 0.85), 2);
        if (!lines.length) throw new Error('unparsed');
        return lines;
    }
    async function aiSay(c, t, step, text) {
        const talk = t.log.slice(-6).map(l => l.kind === 'step' ? `（现在这一步：${(t.steps.find(x => x.id === l.stepId) || {}).text || ''}）` : `${l.who === 'user' ? (c.myName || '用户') : (c.realName || nameOf(c))}: ${String(l.text).slice(0, 80)}`).join('\n');
        const prompt = `${head(c)}
【任务】${t.title}（进度 ${doneCount(t)}/${t.steps.length}）
【现在这一步】${step.text}
【刚才在「${NAME}」里的对话】
${talk}

${c.myName || '用户'}对你说了一句话（多半是在说明卡在哪、或者现在的状态）：「${text}」
请先认真回应这句话。如果TA是因为这一步太难 / 太大 / 不知道怎么开始而卡住，可以把「现在这一步」换成 2~3 个更小的步骤（每个 1~5 分钟、不超过 24 个字）；如果不需要换，steps 给空数组。
- ${STYLE}
- 回应 1~2 句，每句不超过 30 个字；
- 只输出 JSON，不要别的文字，格式：{"say":["回应"],"steps":[]}`;
        const raw = await askAI(c, t, prompt, 0.85), j = parseJSON(raw);
        if (j) return { say: cleanLines(c, j.say, 2), steps: cleanSteps(j.steps, 3) };
        const lines = cleanLines(c, raw, 2);       // 模型没按 JSON 回：当作纯文字回应，不换步骤
        if (!lines.length) throw new Error('unparsed');
        return { say: lines, steps: [] };
    }

    // 没有 API / 请求失败 / 关掉 AI 鼓励时用的内置话：刻意写得朴素中性，不带语气词和波浪号
    const CANNED = {
        open: ['收到。我陪你做。', '一步一步来。'],
        noapi: ['还没有配置 API，我先不拆了。', '你自己写几步，我陪你做。'],
        fail: ['这次没能拆出步骤。你先自己写几步，我陪你做。'],
        done: ['好，这一步过了。', '做完了，继续。', '嗯，我看到了。'],
        last: ['全部做完了。', '辛苦了。'],
        shrink: ['卡住很正常。我们把它缩小。'],
        rest: ['好，先休息。我在这里。', '先歇一会，回来再继续。'],
        back: ['回来了，接着做。'],
        skip: ['好，这步先放着。'],
        drop: ['可以，先放下。想做的时候再说。'],
        heard: ['嗯，我听到了。'],
        manual: ['好，记下了。']
    };
    const cut = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + '…' : s; };
    const shrinkFallback = step => [
        { id: uid('s'), text: cut(`先做 2 分钟就停：${step.text}`, 50), mins: 2, status: 'todo' },
        { id: uid('s'), text: cut(`接着把它做完：${step.text}`, 50), mins: Math.max(3, step.mins || 8), status: 'todo' }
    ];

    // ───────────────────────── 状态 ─────────────────────────
    let curId = null;          // 当前打开的角色
    let roomId = null;         // 当前房间（任务）
    let screen = 'home';       // 'home' | 'room'
    let busy = false;          // TA 正在说话 / 想事情（忙的时候存的是任务 id）
    let lastSig = '';          // 上一次渲染的房间页面签名：内容没变就不重建 DOM（免得把翻页动画打断）
    let typingNow = false;     // 「…」是否应该显示
    let view = { idx: 0, follow: true };   // 当前看的是第几页；follow=true 表示跟着最新一页走
    let manual = false;        // 没拆出步骤时，让用户自己写
    const fresh = new Set();   // 刚出现的气泡（播一次弹出动画）
    const isOpen = () => { const o = $('tb-overlay'); return !!(o && o.classList.contains('is-open')); };
    const inRoom = id => isOpen() && screen === 'room' && roomId === id;
    // 动作结束后刷新：还在这个房间就刷新房间；已经退到首页就刷新首页；其它情况什么都不做（不要把人拽回来）
    function refresh(c, t) {
        if (!isOpen()) return;
        if (screen === 'room' && roomId === t.id) renderRoom(c, t);
        else if (screen === 'home' && curId === c.id) renderHome(c);
    }

    // ───────────────────────── 对话：气泡一个个弹出 ─────────────────────────
    function addLog(t, who, text, extra) {
        const e = Object.assign({ id: uid('l'), who, kind: 'text', text: text || '', ts: Date.now() }, extra || {});
        t.log.push(e);
        return e;
    }
    // 「…」输入中：房间里永远只有一个固定的位置，开 / 关而不是反复创建，避免重复和错位
    function setTyping(on) {
        typingNow = !!on;
        const el = $('tb-typing'); if (!el) return;
        el.hidden = !on;
        if (on) scrollEnd();
    }
    function scrollEnd() { const s = $('tb-scroll'); if (s) requestAnimationFrame(() => { s.scrollTop = s.scrollHeight; }); }
    // TA 依次说几句话：每句前先出现「…」，再弹出气泡
    async function say(c, t, lines, skipFirst) {
        let first = true;
        for (const line of (lines || []).filter(Boolean)) {
            if (inRoom(t.id) && !(skipFirst && first)) { setTyping(true); await sleep(Math.min(1100, 320 + String(line).length * 30)); setTyping(false); }
            first = false;
            const e = addLog(t, 'char', line);
            if (inRoom(t.id)) { fresh.add(e.id); appendBubble(c, t, e); }
        }
        await persist();
    }
    async function announceStep(c, t) {
        const st = curStep(t); if (!st) return;
        const first = !t.log.some(l => l.kind === 'step');
        if (inRoom(t.id)) { if (!first && view.follow) await sleep(700); setTyping(true); await sleep(380); setTyping(false); }   // 先让人看完上一页 TA 说的话，再翻页
        const e = addLog(t, 'char', '', { kind: 'step', stepId: st.id, snap: { text: st.text, mins: st.mins }, idx: t.steps.indexOf(st) + 1 });
        if (inRoom(t.id)) { fresh.add(e.id); appendBubble(c, t, e); }
        await persist();
    }
    // 打开一个房间时：如果「现在这一步」还没被 TA 说出来（比如中途关掉了），补上
    async function syncRoom(c, t) {
        if (busy || t.status !== 'active' || t.paused || !t.steps.length) return;
        const st = curStep(t); if (!st) return;
        const lastStep = [...t.log].reverse().find(l => l.kind === 'step');
        if (!lastStep || lastStep.stepId !== st.id) { busy = t.id; renderActions(); try { await announceStep(c, t); } finally { busy = false; refresh(c, t); } }
    }

    // ───────────────────────── 动作 ─────────────────────────
    const aiEnabled = c => store(c).settings.aiCheer !== false && apiReady(c);
    // 点一次按钮 → 让 TA 按人设回应一次（AI 失败 / 关闭时用内置的朴素短句）
    async function reactSay(c, t, kind, extra, canned) {
        let lines = null;
        if (aiEnabled(c)) { setTyping(true); try { lines = await aiReact(c, t, kind, extra); } catch (er) { warn('回应', er); } finally { setTyping(false); } }
        await say(c, t, lines || canned, !!lines);
    }
    async function startTask(title, note) {
        const c = getChat(); if (!c || busy) return;
        title = String(title || '').trim().slice(0, 60); note = String(note || '').trim().slice(0, 200);
        if (!title) { toast('先写下想做的事吧'); return; }
        const t = { id: uid('t'), title, note, status: 'active', paused: false, createdAt: Date.now(), steps: [], log: [], calls: 0 };
        store(c).tasks.push(t);
        addLog(t, 'user', note ? `我想做：${title}\n（${note}）` : `我想做：${title}`);
        manual = false; busy = t.id; roomId = t.id; view = { idx: 0, follow: true };
        closeSheet(); renderRoom(c, t);
        await persist();
        try {
            let plan = null;
            if (apiReady(c)) {
                setTyping(true);
                try { plan = await aiPlan(c, t); } catch (e) { warn('拆步骤', e); } finally { setTyping(false); }
            }
            if (plan) {
                t.steps = plan.steps;
                await say(c, t, plan.say.length ? plan.say : CANNED.open, !!plan.say.length);
                notifyStart(c, t);
                await announceStep(c, t);
            } else {
                manual = true;
                await say(c, t, apiReady(c) ? CANNED.fail : CANNED.noapi);
            }
        } finally { busy = false; await persist(); refresh(c, t); refreshTile(); }
    }
    async function addManualSteps(text) {
        const c = getChat(), t = c && findTask(c, roomId); if (!t || busy) return;
        const lines = String(text || '').split('\n').map(x => x.trim()).filter(Boolean).slice(0, 12);
        if (!lines.length) { toast('每行写一步'); return; }
        busy = t.id;
        const first = !t.log.some(l => l.kind === 'step');
        t.steps = t.steps.concat(lines.map(x => ({ id: uid('s'), text: x.slice(0, 50), mins: 10, status: 'todo' })));
        manual = false;
        const e = addLog(t, 'user', `我的步骤：\n${lines.map((x, i) => `${i + 1}. ${x}`).join('\n')}`); fresh.add(e.id);
        renderRoom(c, t);
        try {
            await reactSay(c, t, 'manual', { lines }, CANNED.manual);
            if (first) notifyStart(c, t);
            await announceStep(c, t);
        } finally { busy = false; await persist(); refresh(c, t); refreshTile(); }
    }
    async function actDone() {
        const c = getChat(), t = c && findTask(c, roomId); if (!t || busy) return;
        const st = curStep(t); if (!st) return;
        busy = t.id; st.status = 'done'; st.doneAt = Date.now(); t.paused = false;
        const e = addLog(t, 'user', '做完了'); fresh.add(e.id);
        renderRoom(c, t);
        const next = curStep(t);
        try {
            let lines = null;
            if (aiEnabled(c)) {
                setTyping(true);
                try { lines = await aiCheer(c, t, st, next); } catch (er) { warn('回应', er); } finally { setTyping(false); }
            }
            const fromAI = !!lines;
            if (!lines) lines = next ? [pick(CANNED.done)] : CANNED.last;
            t.lastSay = null;
            await say(c, t, lines, fromAI);
            if (next) {
                if (store(c).settings.stepNotify !== false) pushProgress(c, t, progressText(c, t));
                await announceStep(c, t);
            } else await finishTask(c, t);
        } finally { busy = false; await persist(); refresh(c, t); refreshTile(); }
    }
    async function finishTask(c, t) {
        t.status = 'done'; t.doneAt = Date.now(); t.paused = false;
        const e = addLog(t, 'sys', `「${t.title}」完成了`); fresh.add(e.id);
        notifyDone(c, t);
        await persist();
        if (inRoom(t.id)) { renderRoom(c, t); confetti(); }
    }
    async function actShrink() {
        const c = getChat(), t = c && findTask(c, roomId); if (!t || busy) return;
        const st = curStep(t); if (!st) return;
        busy = t.id; t.paused = false;
        const e = addLog(t, 'user', '有点难，想拆小一点'); fresh.add(e.id);
        renderRoom(c, t);
        try {
            let r = null;
            if (apiReady(c)) { setTyping(true); try { r = await aiShrink(c, t, st); } catch (er) { warn('拆小', er); } finally { setTyping(false); } }
            t.steps.splice(t.steps.indexOf(st), 1, ...(r ? r.steps : shrinkFallback(st)));
            await say(c, t, r && r.say.length ? r.say : CANNED.shrink, !!(r && r.say.length));
            if (store(c).settings.stepNotify !== false) pushProgress(c, t, progressText(c, t));
            await announceStep(c, t);
        } finally { busy = false; await persist(); refresh(c, t); }
    }
    async function actRest() {
        const c = getChat(), t = c && findTask(c, roomId); if (!t || busy) return;
        busy = t.id; t.paused = true;
        const e = addLog(t, 'user', '想先休息一下'); fresh.add(e.id);
        renderRoom(c, t);
        try {
            await reactSay(c, t, 'rest', null, [pick(CANNED.rest)]);
            if (store(c).settings.stepNotify !== false) pushProgress(c, t, progressText(c, t));
        } finally { busy = false; await persist(); refresh(c, t); }
    }
    async function actBack() {
        const c = getChat(), t = c && findTask(c, roomId); if (!t || busy) return;
        busy = t.id; t.paused = false;
        const e = addLog(t, 'user', '我回来了'); fresh.add(e.id);
        renderRoom(c, t);
        try {
            await reactSay(c, t, 'back', null, [pick(CANNED.back)]);
            if (store(c).settings.stepNotify !== false) pushProgress(c, t, progressText(c, t));
        } finally { busy = false; await persist(); refresh(c, t); }
    }
    async function actSkip() {
        const c = getChat(), t = c && findTask(c, roomId); if (!t || busy) return;
        const st = curStep(t); if (!st) return;
        busy = t.id; st.status = 'skipped'; st.doneAt = Date.now();
        const e = addLog(t, 'user', '这步先跳过'); fresh.add(e.id);
        renderRoom(c, t);
        try {
            await reactSay(c, t, 'skip', { text: st.text }, [pick(CANNED.skip)]);
            if (curStep(t)) { if (store(c).settings.stepNotify !== false) pushProgress(c, t, progressText(c, t)); await announceStep(c, t); }
            else await finishTask(c, t);
        } finally { busy = false; await persist(); refresh(c, t); refreshTile(); }
    }
    async function actDrop() {
        const c = getChat(), t = c && findTask(c, roomId); if (!t || busy) return;
        if (!confirm(`先放下「${t.title}」吗？进度会留在记录里。`)) return;
        busy = t.id; t.status = 'dropped'; t.doneAt = Date.now();
        const e = addLog(t, 'sys', '先放下了，随时可以重新开始'); fresh.add(e.id);
        notifyDrop(c, t);
        renderRoom(c, t);
        try { await reactSay(c, t, 'drop', null, [pick(CANNED.drop)]); } finally { busy = false; await persist(); refresh(c, t); refreshTile(); }
    }
    // 跟 TA 说一句：多半是卡住时说明原因。TA 先回应，必要时顺手把这一步换成更小的几步
    async function actSay(text) {
        const c = getChat(), t = c && findTask(c, roomId); if (!t || busy) return;
        text = String(text || '').trim().slice(0, 120); if (!text) return;
        const st = curStep(t); if (!st) return;
        busy = t.id; t.paused = false; t.lastSay = { text, ts: Date.now() };
        const e = addLog(t, 'user', text); fresh.add(e.id);
        renderRoom(c, t);
        try {
            let r = null;
            if (apiReady(c)) { setTyping(true); try { r = await aiSay(c, t, st, text); } catch (er) { warn('回应', er); } finally { setTyping(false); } }
            const swap = !!(r && r.steps.length);
            if (swap) t.steps.splice(t.steps.indexOf(st), 1, ...r.steps);
            await say(c, t, r && r.say.length ? r.say : CANNED.heard, !!(r && r.say.length));
            if (store(c).settings.stepNotify !== false) pushProgress(c, t, progressText(c, t));
            if (swap) await announceStep(c, t);
        } finally { busy = false; await persist(); refresh(c, t); }
    }
    async function actDelete(id) {
        const c = getChat(); if (!c) return;
        const t = findTask(c, id); if (!t) return;
        if (!confirm(`删除「${t.title}」的记录？删掉就找不回来了。`)) return;
        dropCtx(c, t);
        const s = store(c); s.tasks = s.tasks.filter(x => x.id !== id);
        await persist(); renderHome(c); refreshTile();
    }
    function addStepSheet() {
        const c = getChat(), t = c && findTask(c, roomId); if (!t || t.status !== 'active') return;
        openSheet(`<h3>加一步</h3><p class="tb-hint">会加在最后面。</p><input id="tb-add-in" class="tb-input" maxlength="50" placeholder="比如：检查一遍有没有漏掉">
            <div class="tb-sheet-btns"><button class="tb-btn is-ghost" data-tb="sheet-close">取消</button><button class="tb-btn is-primary" data-tb="add-step-ok">加进去</button></div>`);
    }
    async function addStepOk() {
        const c = getChat(), t = c && findTask(c, roomId), v = ($('tb-add-in') || {}).value;
        if (!t || !String(v || '').trim()) return;
        const hadNext = !!curStep(t);
        t.steps.push({ id: uid('s'), text: String(v).trim().slice(0, 50), mins: 10, status: 'todo' });
        closeSheet(); await persist(); renderRoom(c, t);
        if (!hadNext) await syncRoom(c, t);
    }

    // ───────────────────────── 渲染 ─────────────────────────
    // who: 'user' 用我的头像，其余用 TA 的头像
    function avatarHTML(c, who) {
        const me = who === 'user', src = c && (me ? c.myAvatar : c.avatar), nm = c ? (me ? myNameOf(c) : nameOf(c)) : 'T';
        return src ? `<img class="tb-av" src="${esc(src)}" alt="" referrerpolicy="no-referrer">` : `<span class="tb-av tb-av-ph">${esc(String(nm).slice(0, 1))}</span>`;
    }
    const rotOf = id => ((hash(id) % 21) - 10) / 10;               // 只有步骤小卡片歪：-1 ~ 1 度；普通气泡都是正的

    // ── 分页：每个步骤一页 ──
    function pagesOf(t) {
        const pages = []; let pre = [];
        for (const e of t.log) {
            if (e.kind === 'step') {
                const p = { head: e, entries: [] };
                if (!pages.length) { p.entries = pre; pre = []; }
                p.entries.push(e); pages.push(p);
            } else if (pages.length) pages[pages.length - 1].entries.push(e);
            else pre.push(e);
        }
        if (!pages.length) pages.push({ head: null, entries: pre });
        return pages;
    }
    // 步骤卡片当时的样子：步骤还在就取实时状态；被「拆小」换掉了就用发出卡片时存下的快照
    function stepInfo(t, e) {
        const step = t.steps.find(x => x.id === e.stepId);
        if (step) return { text: step.text, mins: step.mins, idx: t.steps.indexOf(step) + 1, state: step.status };
        const sn = e.snap || {};
        return { text: sn.text || '', mins: sn.mins || 0, idx: e.idx || 0, state: 'swap' };
    }
    function stepCardHTML(t, e) {
        const si = stepInfo(t, e);
        if (!si.text) return `<div class="tb-bubble">（这一步被换掉了）</div>`;
        const mark = si.state === 'done' ? '✓' : si.state === 'skipped' ? '→' : si.state === 'swap' ? '拆' : '';
        const tail = si.state === 'skipped' ? ' · 已跳过' : si.state === 'swap' ? ' · 已拆小' : '';
        return `<div class="tb-bubble is-step is-${si.state}" style="--r:${rotOf(e.id)}deg"><small>第 ${si.idx} 步 · 约 ${si.mins} 分钟${tail}</small><b><i class="tb-check">${mark}</i><span>${esc(si.text)}</span></b></div>`;
    }
    function bubbleHTML(c, t, e, prev) {
        if (e.who === 'sys') return `<div class="tb-sys${fresh.has(e.id) ? ' is-fresh' : ''}"><span>${esc(e.text)}</span></div>`;
        const who = e.who, grouped = prev && prev.who === who && prev.kind !== 'sys' && e.kind !== 'step' && prev.kind !== 'step';
        const cls = `tb-row is-${who}${fresh.has(e.id) ? ' is-fresh' : ''}${grouped ? ' is-grouped' : ''}`;
        const inner = e.kind === 'step' ? stepCardHTML(t, e) : `<div class="tb-bubble">${esc(e.text).replace(/\n/g, '<br>')}</div>`;
        const av = grouped ? '<span class="tb-av tb-av-gap"></span>' : avatarHTML(c, who);
        return `<div class="${cls}" data-id="${esc(e.id)}">${who === 'char' ? av : ''}${inner}${who === 'user' ? av : ''}</div>`;
    }
    function appendBubble(c, t, e) {
        const pages = pagesOf(t), pi = pages.findIndex(p => p.entries.includes(e));
        if (pi < 0) return;
        if (pi === view.idx && $('tb-log')) {
            const box = $('tb-log'), ents = pages[pi].entries, i = ents.indexOf(e);
            const tmp = document.createElement('div'); tmp.innerHTML = bubbleHTML(c, t, e, i > 0 ? ents[i - 1] : null);
            const el = tmp.firstElementChild; if (!el) return;
            const typing = $('tb-typing'); if (typing) box.insertBefore(el, typing); else box.appendChild(el);
            refreshStepBubbles(t); scrollEnd(); renderProgress(t);
        } else if (pi > view.idx && view.follow) {        // 新的一页：翻过去
            view.idx = pi; renderRoom(c, t, 'next');
        } else renderProgress(t);                            // 正在回看旧页：不打扰，只更新圆点
    }
    function refreshStepBubbles(t) {
        const box = $('tb-log'); if (!box) return;
        box.querySelectorAll('.tb-bubble.is-step').forEach(b => {
            const row = b.closest('.tb-row'); const e = t.log.find(l => l.id === row.dataset.id); if (!e) return;
            const tmp = document.createElement('div'); tmp.innerHTML = stepCardHTML(t, e);
            const nb = tmp.firstElementChild; if (!nb || !nb.classList.contains('is-step')) return;
            if (nb.className !== b.className) b.className = nb.className;
            const s1 = b.querySelector('small'), s2 = nb.querySelector('small'); if (s1 && s2 && s1.textContent !== s2.textContent) s1.textContent = s2.textContent;
            const c1 = b.querySelector('.tb-check'), c2 = nb.querySelector('.tb-check'); if (c1 && c2 && c1.textContent !== c2.textContent) c1.textContent = c2.textContent;
        });
    }
    // 顶部圆点 = 页面：点一下就翻到那一页；还没到的步骤是淡淡的点，点不了
    function renderProgress(t) {
        const el = $('tb-progress'); if (!el) return;
        const n = t.steps.length, k = doneCount(t);
        if (!n) { el.innerHTML = ''; return; }
        const pages = pagesOf(t).filter(p => p.head), shown = new Set(pages.map(p => p.head.stepId)), cs = curStep(t);
        const dots = pages.map((p, i) => {
            const si = stepInfo(t, p.head);
            const cls = si.state === 'done' ? 'on' : si.state === 'skipped' ? 'skip' : si.state === 'swap' ? 'swap' : (cs && cs.id === p.head.stepId ? 'cur' : '');
            return `<button type="button" class="tb-dot-b${i === view.idx ? ' is-view' : ''}" data-tb="page" data-i="${i}" aria-label="第 ${i + 1} 页"><i class="${cls}"></i></button>`;
        }).join('');
        const pend = t.steps.filter(x => x.status === 'todo' && !shown.has(x.id)).map(() => '<span class="tb-dot-b is-next"><i></i></span>').join('');
        el.innerHTML = `<div class="tb-dots">${dots}${pend}</div><span class="tb-prog-txt">${k} / ${n}</span>`;
    }
    function goPage(i) {
        const c = getChat(), t = c && roomId && findTask(c, roomId); if (!t) return;
        const last = pagesOf(t).length - 1;
        i = Math.max(0, Math.min(last, i)); if (i === view.idx) return;
        const dir = i > view.idx ? 'next' : 'prev';
        view.idx = i; view.follow = (i === last);
        renderRoom(c, t, dir);
    }
    function renderHome(c) {
        screen = 'home'; roomId = null; lastSig = '';
        $('tb-overlay').dataset.screen = 'home';
        $('tb-title').textContent = NAME;
        $('tb-sub').textContent = `${nameOf(c)} 陪着你`;
        $('tb-more').style.visibility = 'visible';
        $('tb-actions').innerHTML = ''; $('tb-progress').innerHTML = '';
        const act = activeTasks(c), past = pastTasks(c);
        const hello = act.length ? `还有 ${act.length} 件事在等你。` : (past.length ? '今天想做点什么？' : '有想做、但一直没开始的事吗？写下来，我陪你一步一步做。');
        let h = `<div class="tb-home"><div class="tb-row is-char tb-hello">${avatarHTML(c)}<div class="tb-bubble" style="--r:-.5deg">${esc(hello)}</div></div>`;
        h += `<button class="tb-new" data-tb="new"><span>＋</span>开一件新的事</button>`;
        if (act.length) h += `<h4 class="tb-h">进行中</h4>` + act.map(t => taskCard(t)).join('');
        if (past.length) h += `<h4 class="tb-h">回看记录<small>${past.length}</small></h4>` + past.map(t => taskCard(t, true)).join('');
        $('tb-scroll').innerHTML = h + '</div>';
        $('tb-scroll').scrollTop = 0;
    }
    function taskCard(t, past) {
        const n = t.steps.length, k = doneCount(t), pct = n ? Math.round(k / n * 100) : 0;
        const tag = t.status === 'done' ? '<em class="is-ok">已完成</em>' : t.status === 'dropped' ? '<em class="is-off">放下了</em>' : (t.paused ? '<em class="is-rest">休息中</em>' : '');
        const sub = past ? fmtDate(t.doneAt || t.createdAt) : (curStep(t) ? `现在：${curStep(t).text}` : (n ? '' : '还没有步骤'));
        return `<div class="tb-card${past ? ' is-past' : ''}" data-tb="open" data-id="${esc(t.id)}" role="button" tabindex="0">
            <div class="tb-card-top"><b>${esc(t.title)}</b>${tag}</div>
            ${sub ? `<p>${esc(sub)}</p>` : ''}
            <div class="tb-bar"><i style="width:${pct}%"></i></div><small>${k} / ${n || '?'} 步</small>
            ${past ? `<button class="tb-card-del" data-tb="del" data-id="${esc(t.id)}" aria-label="删除">删除</button>` : ''}
        </div>`;
    }
    function renderRoom(c, t, dir) {
        screen = 'room'; roomId = t.id;
        const pages = pagesOf(t), last = pages.length - 1;
        if (view.follow || view.idx > last || view.idx < 0) { view.idx = last; view.follow = true; }
        const pi = view.idx, isLast = pi === last, page = pages[pi];
        $('tb-overlay').dataset.screen = 'room';
        $('tb-title').textContent = t.title.length > 14 ? t.title.slice(0, 14) + '…' : t.title;
        $('tb-sub').textContent = !isLast ? `回看第 ${pi + 1} 步` : (t.status === 'done' ? '已完成' : t.status === 'dropped' ? '已放下' : `${nameOf(c)} 陪着你`);
        $('tb-more').style.visibility = t.status === 'active' ? 'visible' : 'hidden';
        const sc = $('tb-scroll');
        const sig = `${t.id}|${pi}|${isLast}|${page.entries.map(e => e.id).join(',')}`;
        if (!dir && sig === lastSig && $('tb-log')) { refreshStepBubbles(t); renderProgress(t); renderActions(); return; }
        lastSig = sig;
        const rows = page.entries.map((e, i) => bubbleHTML(c, t, e, page.entries[i - 1])).join('');
        const slot = isLast ? `<div class="tb-row is-char" id="tb-typing" hidden>${avatarHTML(c)}<div class="tb-bubble is-typing"><i></i><i></i><i></i></div></div>` : '';
        sc.innerHTML = `<div class="tb-room"><div class="tb-page${dir ? ' is-in-' + dir : ''}"><div class="tb-log" id="tb-log">${rows}${slot}</div></div></div>`;
        if (typingNow && busy === t.id && isLast) setTyping(true);
        renderProgress(t); renderActions();
        sc.scrollTop = isLast ? sc.scrollHeight : 0;
        fresh.clear();
    }
    // 底部操作区：TA 说话时按钮只是变淡不可点（不再另外写「在说话…」，气泡里已经有「…」了）
    function renderActions() {
        const box = $('tb-actions'); if (!box) return;
        const c = getChat(), t = c && roomId && findTask(c, roomId);
        if (!t || screen !== 'room') { box.innerHTML = ''; return; }
        const d = busy ? ' disabled' : '';
        if (t.status !== 'active') {
            box.innerHTML = `<div class="tb-act-row"><button class="tb-btn is-soft" data-tb="home"${d}>回到列表</button><button class="tb-btn is-primary" data-tb="new"${d}>再开一件新的</button></div>`; return;
        }
        if (view.idx < pagesOf(t).length - 1) {
            box.innerHTML = `<div class="tb-hist"><span>正在回看第 ${view.idx + 1} 步</span><button class="tb-btn is-primary" data-tb="to-now">回到当前这一步</button></div>`; return;
        }
        if (manual || (!t.steps.length && !busy)) {
            box.innerHTML = `<textarea id="tb-manual" class="tb-input" rows="3" placeholder="一行写一步，比如：&#10;打开文档&#10;写第一段"${d}></textarea><div class="tb-act-row"><button class="tb-btn is-primary" data-tb="manual-ok"${d}>就这样开始</button></div>`; return;
        }
        if (t.paused) { box.innerHTML = `<div class="tb-act-row"><button class="tb-btn is-primary" data-tb="back"${d}>我回来了，继续</button></div>`; return; }
        if (t.steps.length && !curStep(t)) { box.innerHTML = `<div class="tb-act-row"><button class="tb-btn is-primary" data-tb="add-step"${d}>还有一步要做</button></div>`; return; }
        box.innerHTML = `<div class="tb-say"><input id="tb-say" class="tb-say-in" maxlength="120" placeholder="跟 TA 说一句，比如卡在哪…" autocomplete="off"${d}><button type="button" class="tb-say-ok" data-tb="say-ok" aria-label="发送"${d}><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 19V5M5 12l7-7 7 7"/></svg></button></div>
            <div class="tb-act-row"><button class="tb-btn is-primary" data-tb="done"${d}>做完了</button></div>
            <div class="tb-act-row is-sub"><button class="tb-btn is-soft" data-tb="shrink"${d}>拆小一点</button><button class="tb-btn is-soft" data-tb="rest"${d}>休息一下</button><button class="tb-btn is-soft" data-tb="skip"${d}>先跳过</button></div>`;
    }
    function confetti() {
        const ov = $('tb-overlay'); if (!ov) return;
        const colors = ['#9fb8c8', '#b5ccbd', '#e0d2a6', '#c8d6dd', '#a6c2b8', '#d9c9b4'];
        const wrap = document.createElement('div'); wrap.className = 'tb-confetti';
        let h = ''; for (let i = 0; i < 22; i++) h += `<i style="left:${Math.random() * 100}%;background:${pick(colors)};animation-delay:${(Math.random() * .5).toFixed(2)}s;animation-duration:${(1.5 + Math.random() * 1.1).toFixed(2)}s;--sw:${Math.round(Math.random() * 60 - 30)}px;border-radius:${Math.random() > .5 ? '50%' : '2px'}"></i>`;
        wrap.innerHTML = h; ov.appendChild(wrap); setTimeout(() => wrap.remove(), 3000);
    }

    // ───────────────────────── 开屏动画：小人沿着台阶一步步跳上去 ─────────────────────────
    function showSplash(c) {
        const ov = $('tb-overlay'); if (!ov) return;
        const old = $('tb-splash'); if (old) old.remove();
        const el = document.createElement('div'); el.id = 'tb-splash'; el.className = 'tb-splash';
        el.innerHTML = `<div class="tb-sp-stage"><i class="tb-sp-s" style="--i:0"></i><i class="tb-sp-s" style="--i:1"></i><i class="tb-sp-s" style="--i:2"></i><i class="tb-sp-s" style="--i:3"></i>
            <span class="tb-sp-hop">${avatarHTML(c)}</span><svg class="tb-sp-flag" viewBox="0 0 20 24" width="20" height="24"><path d="M3 22V3" stroke="currentColor" stroke-width="2" stroke-linecap="round" fill="none"/><path d="M3 4h13l-3 4.2 3 4.2H3z" fill="currentColor"/></svg></div>
            <h1 class="tb-sp-title">${esc(NAME)}</h1><p class="tb-sp-sub">一步一步来</p>`;
        ov.appendChild(el);
        const kill = () => { if (el.parentNode) el.remove(); };
        el.addEventListener('click', () => { el.classList.add('is-skip'); setTimeout(kill, 260); });
        setTimeout(() => el.classList.add('is-skip'), 2500);
        setTimeout(kill, 2800);
    }

    // ───────────────────────── 弹出层（新事 / 设置 / 加一步） ─────────────────────────
    function openSheet(html) { const s = $('tb-sheet'); s.innerHTML = `<div class="tb-sheet-card">${html}</div>`; s.classList.add('is-open'); setTimeout(() => { const i = s.querySelector('input,textarea'); if (i) i.focus(); }, 280); }
    function closeSheet() { const s = $('tb-sheet'); if (s) s.classList.remove('is-open'); }
    function newSheet() {
        if (busy) return;
        openSheet(`<h3>想做什么？</h3>
            <input id="tb-new-title" class="tb-input" maxlength="60" placeholder="比如：写完报告、整理房间、背 20 个单词">
            <textarea id="tb-new-note" class="tb-input" rows="2" maxlength="200" placeholder="想先告诉 TA 的话（选填）：期限、卡在哪…"></textarea>
            <div class="tb-sheet-btns"><button class="tb-btn is-ghost" data-tb="sheet-close">再想想</button><button class="tb-btn is-primary" data-tb="new-ok">开始</button></div>`);
    }
    function settingsSheet() {
        const c = getChat(); if (!c) return; const s = store(c), st = s.settings, t = roomId && findTask(c, roomId);
        const sw = (k, label, sub) => `<label class="tb-sw"><span><b>${label}</b><small>${sub}</small></span><input type="checkbox" data-tb-set="${k}" ${st[k] !== false ? 'checked' : ''}><i></i></label>`;
        openSheet(`<h3>${NAME}设置</h3>
            ${sw('notify', '开始 / 完成时告诉聊天室', '聊天里会出现一条提示，TA 也会知道你做完了')}
            ${sw('stepNotify', '同步每一步的进度给 TA', '不会刷屏，TA 在聊天时就知道你做到哪了')}
            ${sw('aiCheer', '每次点击都让 TA 亲口回应', '符合人设，每次 1 次 API；关掉后只有开新事、拆小、发一句话会调用，其余用内置短句')}
            <p class="tb-usage">API 调用：你点一次按钮，TA 回应一次，就算 1 次（开新事、做完了、拆小、休息、回来、跳过、放下、发一句话）。加一步、回列表、改设置不算。<br>${t ? `这件事已调用 ${t.calls || 0} 次，` : ''}和 ${esc(nameOf(c))} 的${NAME}累计 ${s.apiCalls || 0} 次。</p>
            <div class="tb-sheet-btns"><button class="tb-btn is-primary" data-tb="sheet-close">好了</button></div>`);
    }
    function roomMenu() {
        const c = getChat(), t = c && findTask(c, roomId); if (!t) return;
        openSheet(`<h3>${esc(t.title)}</h3><div class="tb-menu">
            <button class="tb-btn is-soft" data-tb="add-step">加一步</button>
            <button class="tb-btn is-soft" data-tb="settings">${NAME}设置</button>
            <button class="tb-btn is-ghost" data-tb="drop">先放下这件事</button></div>
            <div class="tb-sheet-btns"><button class="tb-btn is-ghost" data-tb="sheet-close">关闭</button></div>`);
    }

    // ───────────────────────── 事件 ─────────────────────────
    function onClick(e) {
        const el = e.target.closest('[data-tb]'); if (!el) { if (e.target.id === 'tb-sheet') closeSheet(); return; }
        if (el.disabled) return;
        const act = el.dataset.tb, c = getChat();
        if (act === 'del') { e.stopPropagation(); actDelete(el.dataset.id); return; }
        if (!c) return;
        switch (act) {
            case 'back': actBack(); break;
            case 'back-nav': goBack(); break;
            case 'home': renderHome(c); break;
            case 'new': newSheet(); break;
            case 'new-ok': startTask(($('tb-new-title') || {}).value, ($('tb-new-note') || {}).value); break;
            case 'open': { const t = findTask(c, el.dataset.id); if (t) { manual = false; view = { idx: 0, follow: true }; renderRoom(c, t); syncRoom(c, t); } break; }
            case 'page': goPage(Number(el.dataset.i)); break;
            case 'to-now': { const t = findTask(c, roomId); if (t) goPage(pagesOf(t).length - 1); break; }
            case 'done': actDone(); break;
            case 'shrink': actShrink(); break;
            case 'rest': actRest(); break;
            case 'skip': actSkip(); break;
            case 'say-ok': actSay(($('tb-say') || {}).value); break;
            case 'manual-ok': addManualSteps(($('tb-manual') || {}).value); break;
            case 'more': screen === 'room' ? roomMenu() : settingsSheet(); break;
            case 'add-step': addStepSheet(); break;
            case 'add-step-ok': addStepOk(); break;
            case 'drop': closeSheet(); actDrop(); break;
            case 'settings': settingsSheet(); break;
            case 'sheet-close': closeSheet(); break;
        }
    }
    function onChange(e) {
        const k = e.target && e.target.dataset && e.target.dataset.tbSet; if (!k) return;
        const c = getChat(); if (!c) return; store(c).settings[k] = !!e.target.checked; persist();
    }
    function goBack() {
        const c = getChat();
        if ($('tb-sheet').classList.contains('is-open')) { closeSheet(); return; }
        if (screen === 'room' && c) { renderHome(c); return; }
        close();
    }

    // ───────────────────────── 打开 / 关闭 ─────────────────────────
    function ensureUi() {
        if ($('tb-overlay')) return;
        document.body.insertAdjacentHTML('beforeend', `
<div class="tb-overlay" id="tb-overlay" aria-hidden="true" data-screen="home">
  <section class="tb-panel" role="dialog" aria-modal="true" aria-label="${NAME}">
    <div class="tb-bg" aria-hidden="true">
      <span class="tb-blob b1"></span><span class="tb-blob b2"></span>
      <span class="tb-cloud c1"></span><span class="tb-cloud c2"></span><span class="tb-cloud c3"></span>
      <span class="tb-spark" style="left:12%;top:16%;--d:0s;--z:12px"></span><span class="tb-spark" style="left:82%;top:12%;--d:1.2s;--z:9px"></span>
      <span class="tb-spark" style="left:66%;top:30%;--d:2.1s;--z:11px"></span><span class="tb-spark" style="left:26%;top:38%;--d:.7s;--z:8px"></span>
      <span class="tb-spark" style="left:90%;top:46%;--d:1.7s;--z:10px"></span><span class="tb-spark" style="left:8%;top:60%;--d:2.6s;--z:9px"></span>
      <span class="tb-spark" style="left:48%;top:20%;--d:3.1s;--z:7px"></span>
      <span class="tb-hill h2"></span><span class="tb-hill h1"></span><span class="tb-ground"></span>
      <svg class="tb-snail" viewBox="0 0 48 34" width="58" height="41">
        <g class="sn-body"><rect x="3" y="23" width="40" height="9" rx="4.5"/><circle cx="41" cy="24" r="5.5"/></g>
        <g class="sn-st sn-st1"><path d="M40 20 L38.5 11"/><circle cx="38.3" cy="10" r="1.7"/></g>
        <g class="sn-st sn-st2"><path d="M44 20 L46 11.5"/><circle cx="46.2" cy="10.5" r="1.7"/></g>
        <g class="sn-shell"><circle cx="21" cy="17" r="12"/><path d="M21 17c0-1.6 1.8-2.4 3-1.5 1.7 1.2 1.2 3.8-.8 4.7-3 1.3-6.2-.9-6.2-4.2 0-4 3.8-6.4 7.5-5.2 4.7 1.5 6.1 7.6 2.6 11"/></g>
      </svg>
    </div>
    <header class="tb-head">
      <button type="button" class="tb-icon-btn" id="tb-back-ic" data-tb="back-nav" aria-label="返回">‹</button>
      <div class="tb-titlebox"><h2 id="tb-title">${NAME}</h2><p id="tb-sub"></p></div>
      <button type="button" class="tb-icon-btn" id="tb-more" data-tb="more" aria-label="更多"><svg viewBox="0 0 24 24" width="20" height="20" fill="currentColor"><circle cx="5" cy="12" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="19" cy="12" r="1.6"/></svg></button>
    </header>
    <div class="tb-progress" id="tb-progress"></div>
    <main class="tb-scroll" id="tb-scroll"></main>
    <footer class="tb-actions" id="tb-actions"></footer>
    <div class="tb-sheet" id="tb-sheet"></div>
  </section>
</div>`);
        const ov = $('tb-overlay');
        const actBox = $('tb-actions'), syncAct = () => ov.style.setProperty('--tb-act-h', actBox.offsetHeight + 'px');
        if (window.ResizeObserver) new ResizeObserver(syncAct).observe(actBox); syncAct();
        ov.addEventListener('click', onClick);
        // 左右滑动翻页（从屏幕最左边缘开始的滑动留给「右滑返回」）
        const sc = $('tb-scroll'); let sx = 0, sy = 0, ok = false;
        sc.addEventListener('touchstart', e => { ok = screen === 'room' && e.touches.length === 1 && e.touches[0].clientX > 28; if (ok) { sx = e.touches[0].clientX; sy = e.touches[0].clientY; } }, { passive: true });
        sc.addEventListener('touchend', e => { if (!ok) return; ok = false; const p = e.changedTouches[0], dx = p.clientX - sx, dy = p.clientY - sy; if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.6) goPage(view.idx + (dx < 0 ? 1 : -1)); }, { passive: true });
        ov.addEventListener('change', onChange);
        ov.addEventListener('keydown', e => { if ((e.key === 'Enter' || e.key === ' ') && e.target.matches && e.target.matches('.tb-card')) { e.preventDefault(); e.target.click(); } if (e.key === 'Escape') goBack(); if (e.key === 'Enter' && e.target.id === 'tb-say' && !e.isComposing) { e.preventDefault(); actSay(e.target.value); } });
    }
    // 每次打开都回到首页（不会直接掉进某一件事里面）
    function open() {
        const c = getChat();
        if (!c) { toast(`${NAME}目前只支持角色私聊。`); return; }
        ensureUi(); curId = c.id; manual = false; fresh.clear();
        const o = $('tb-overlay'); o.classList.add('is-open'); o.setAttribute('aria-hidden', 'false');
        closeSheet(); renderHome(c); showSplash(c);
    }
    function close() {
        const o = $('tb-overlay'); if (!o) return;
        closeSheet(); setTyping(false);
        o.classList.remove('is-open'); o.setAttribute('aria-hidden', 'true');
        refreshTile();
    }
    window.openTaskBuddy = open;

    // ───────────────────────── 聊天拓展面板入口（放在戳章旁边） ─────────────────────────
    const ICON_TILE = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none"/><path d="M3.5 20.5h5v-4h5v-4h5v-4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.5 20.5h17" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/><path d="M18.5 8.5V3.2l3.2 1.5-3.2 1.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>';
    function injectTile() {
        if ($('task-buddy-btn')) return;
        const panel = $('chat-expansion-panel'); if (!panel) return;
        const tile = document.createElement('div');
        tile.className = 'expansion-item'; tile.id = 'task-buddy-btn'; tile.setAttribute('role', 'button'); tile.tabIndex = 0;
        tile.innerHTML = `<div class="expansion-item-icon"><span style="display:flex;color:#555">${ICON_TILE}</span></div><span class="expansion-item-name">${NAME}</span>`;
        const stamp = $('mood-stamp-btn'), heart = $('heart-letter-btn'), offline = $('offline-theater-btn'), grid = panel.querySelector('.expansion-grid');
        const anchor = [stamp, heart, offline].find(x => x && x.parentNode);
        if (anchor) anchor.insertAdjacentElement('afterend', tile);
        else if (grid) grid.appendChild(tile);
        else return;
        tile.addEventListener('click', open);
        tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
        // 面板顺序被用户自定义过时，让新按钮跟在戳章后面
        try {
            const L = db.expansionLayout;
            if (L && Array.isArray(L.order) && L.order.length && !L.order.includes('task-buddy-btn')) {
                let i = L.order.indexOf('mood-stamp-btn'); if (i < 0) i = L.order.indexOf('heart-letter-btn');
                if (i >= 0) L.order.splice(i + 1, 0, 'task-buddy-btn'); else L.order.push('task-buddy-btn');
            }
        } catch (e) { }
    }
    // 有进行中的事时，图标右上角冒一个小点
    function refreshTile() {
        const b = $('task-buddy-btn'); if (!b) return;
        let c = null; try { c = getChat(); } catch (e) { }
        const has = !!(c && c.taskBuddy && Array.isArray(c.taskBuddy.tasks) && c.taskBuddy.tasks.some(t => t.status === 'active'));
        const ic = b.querySelector('.expansion-item-icon'); let dot = b.querySelector('.tb-dot');
        if (has && !dot && ic) ic.insertAdjacentHTML('beforeend', '<i class="tb-dot"></i>');
        else if (!has && dot) dot.remove();
    }
    function boot() {
        injectTile(); refreshTile();
        if (!window.__tbTimer) window.__tbTimer = setInterval(() => { injectTile(); refreshTile(); }, 2500);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
