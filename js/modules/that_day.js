/* 那天：翻开 TA 当天的一天（当天 23:00 之后才能翻开；之前的日子随时可以）。入口在聊天拓展面板（慢慢旁边）。
 * 数据挂在角色身上（和戳章、慢慢一样，不需要升级数据库版本）：
 *   chat.thatDay = {
 *     v: 1, apiCalls: 0, ctxMsgId: null,
 *     settings: { sync: true },                       // sync：把这一天悄悄告诉聊天里的 TA，让 TA 记得自己那天做过什么
 *     days: { 'YYYY-MM-DD': {
 *       key, no, at,                                   // no = 收藏品编号（按生成先后递增，之后不会变）
 *       data: {
 *         weather:{text,temp}, mood:{label,score},
 *         timeline:[{time,title,text,place,mood,you}],
 *         people:[{name,rel,line,detail}],            // 「第 N 次出现」由 days 里的记录现算，不另存
 *         diary:{paras:[], about},
 *         collection:{name,kind,desc,origin},
 *         summary:{line,tags:[]}
 *       } } }
 *   }
 * API 调用：只有你点「展开这一天」或「重新生成」才会调用，一次 = 1 次 API。打开页面、翻日期、重放动画都不调用。
 * 动画：生成后按 时间线 → 社交圈 → 小日记 → 收藏品 → 今日一句 逐块聚光讲述，每讲完一块就飞进总排版，
 *       最后整页展开。已生成的日子再打开直接看总排版（可在「···」里重放）。
 */
(function () {
    'use strict';
    const NAME = '那天';   // 功能名称：想改名字只改这一行

    // ───────────────────────── 基础工具 ─────────────────────────
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const toast = m => { try { if (typeof showToast === 'function') showToast(m); } catch (e) { } };
    const persist = () => { try { return Promise.resolve(typeof saveData === 'function' ? saveData() : null); } catch (e) { return Promise.resolve(); } };
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const pad = n => String(n).padStart(2, '0');
    const getChat = () => (typeof currentChatId === 'undefined' || typeof currentChatType === 'undefined' || currentChatType !== 'private') ? null : (db.characters || []).find(c => c.id === currentChatId);
    const nameOf = c => c.remarkName || c.realName || 'TA';
    const myNameOf = c => c.myName || '我';
    const cleanBracket = s => String(s == null ? '' : s).replace(/[\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    const reduceMotion = () => !!(window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches);

    // ───────────────────────── 日期 ─────────────────────────
    const DAY = 86400000;
    const WD_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    const WD_ZH = ['日', '一', '二', '三', '四', '五', '六'];
    const keyOf = ts => { const d = new Date(ts); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    const parseKey = k => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
    const shiftKey = (k, n) => { const d = parseKey(k); d.setDate(d.getDate() + n); return keyOf(d); };
    const todayKey = () => keyOf(Date.now());
    const yesterdayKey = () => shiftKey(todayKey(), -1);
    const RANGE = 21;                                   // 刻度尺上共 21 天（含今天）
    const UNLOCK_HOUR = 23;                             // 当天要到 23:00 之后才能生成
    const earliestKey = () => shiftKey(todayKey(), -(RANGE - 1));
    const canGen = k => k < todayKey() || (k === todayKey() && new Date().getHours() >= UNLOCK_HOUR);
    const leftText = () => { const n = new Date(), t = new Date(n.getFullYear(), n.getMonth(), n.getDate(), UNLOCK_HOUR, 0, 0), m = Math.max(1, Math.ceil((t - n) / 60000)); return m >= 60 ? `${Math.floor(m / 60)} 小时 ${m % 60} 分` : `${m} 分钟`; };
    const zhDate = k => { const d = parseKey(k); return `${d.getMonth() + 1}月${d.getDate()}日`; };
    const dotDate = k => { const d = parseKey(k); return `${pad(d.getMonth() + 1)}.${pad(d.getDate())}`; };
    const relLabel = k => { const n = Math.round((parseKey(yesterdayKey()) - parseKey(k)) / DAY); return n === 0 ? 'Yesterday' : n === -1 ? 'Today' : `${n + 1} days ago`; };

    // ───────────────────────── 数据 ─────────────────────────
    function store(c) {
        if (!c.thatDay || typeof c.thatDay !== 'object') c.thatDay = {};
        const s = c.thatDay;
        s.v = 1;
        s.settings = Object.assign({ sync: true }, s.settings || {});
        if (typeof s.apiCalls !== 'number') s.apiCalls = 0;
        if (!s.days || typeof s.days !== 'object') s.days = {};
        return s;
    }
    const recOf = (c, k) => store(c).days[k] || null;
    const sortedKeys = c => Object.keys(store(c).days).sort();
    // 某人在 key 这一天是「第几次出现」（按 days 现算，重新生成也不会重复计数）
    function occurrence(c, name, key) {
        const days = store(c).days; let n = 0;
        for (const k of Object.keys(days).sort()) {
            if (k > key) break;
            if ((days[k].data.people || []).some(p => p.name === name)) n++;
        }
        return n;
    }
    // 已出现过的人物簿：名字 → {rel, line}（取最近一次），下次生成时让 AI 沿用
    function peopleBook(c, beforeKey) {
        const days = store(c).days, book = new Map();
        for (const k of Object.keys(days).sort()) {
            if (k === beforeKey) continue;
            (days[k].data.people || []).forEach(p => book.set(p.name, { rel: p.rel, line: p.line, n: (book.get(p.name) || { n: 0 }).n + 1 }));
        }
        return [...book.entries()].slice(-10);
    }

    // ───────────────────────── AI ─────────────────────────
    function apiFor(c) {
        const base = db.apiSettings || {};
        let r = { ...base };
        if (c && c.exclusiveApiEnabled && c.exclusiveApiPreset) {
            const p = (db.apiPresets || []).find(x => x.name === c.exclusiveApiPreset);
            if (p && p.data) r = { ...base, url: p.data.apiUrl || base.url, key: p.data.apiKey || base.key, model: p.data.model || base.model, provider: p.data.provider || base.provider, temperatureEnabled: p.data.temperatureEnabled ?? base.temperatureEnabled, temperature: p.data.temperature ?? base.temperature };
        }
        if (typeof resolveAuxiliaryApiConfig === 'function') r = resolveAuxiliaryApiConfig('thatDay', r);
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
    function parseJSON(raw) {
        const t = String(raw || '').replace(/```json|```/gi, '').trim();
        const a = t.indexOf('{'), b = t.lastIndexOf('}');
        if (a < 0 || b <= a) return null;
        try { return JSON.parse(t.slice(a, b + 1)); } catch (e) { return null; }
    }
    const plain = m => String(m.content == null ? '' : m.content).replace(/\[.*?的消息：([\s\S]+?)\]/, '$1').replace(/\s+/g, ' ').trim();

    function chatDigest(c, key) {
        const me = myNameOf(c), ta = c.realName || nameOf(c);
        const s = parseKey(key).getTime(), e = s + DAY;
        const ok = m => m && m.timestamp && m.timestamp < e && (m.role === 'user' || m.role === 'assistant');
        const usable = (c.history || []).filter(ok).map(m => ({ m, t: plain(m) })).filter(x => x.t && !/^\[(system|图|语音|表情)/i.test(x.t));
        let pick = usable.filter(x => x.m.timestamp >= s - 2 * DAY).slice(-28);
        if (!pick.length) pick = usable.slice(-12);
        if (!pick.length) return '（这几天你们几乎没有聊天记录）';
        return pick.map(({ m, t }) => {
            const d = new Date(m.timestamp), same = m.timestamp >= s;
            return `${same ? '当天' : zhDate(keyOf(m.timestamp))} ${pad(d.getHours())}:${pad(d.getMinutes())} ${m.role === 'user' ? me : ta}：${t.slice(0, 90)}`;
        }).join('\n');
    }
    function buildPrompt(c, key) {
        const me = c.myName || '对方', ta = c.realName || nameOf(c), st = store(c);
        const d = parseKey(key);
        const dateStr = `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 星期${WD_ZH[d.getDay()]}`;
        const prev = sortedKeys(c).filter(k => k < key).slice(-3).map(k => { const x = st.days[k].data; return `${zhDate(k)}：${x.summary.line}（心情：${x.mood.label}；收藏：${x.collection.name}）`; });
        const book = peopleBook(c, key).map(([n, v]) => `${n}（${v.rel}，出现过${v.n}次，上次：${v.line}）`);
        return `你正在扮演 ${ta}。请以第三方记录者 + 你本人日记的方式，写下「${dateStr}」这一整天你自己的生活。${me}看不到这一天，是TA之后翻开「${NAME}」才会读到——所以这是你不和${me}聊天的时候，真实过着的一天。

【你的人设】
${c.persona || '无'}

【${me}的人设】
${c.myPersona || '无'}

【那几天你和${me}的聊天（事实必须一致：聊过的行程、情绪、约定都不能矛盾）】
${chatDigest(c, key)}
${prev.length ? `\n【前几天的记录（保持生活连续，不要重复同样的事）】\n${prev.join('\n')}\n` : ''}${book.length ? `\n【你生活里已经出现过的人（再次出现时必须沿用原名和关系）】\n${book.join('\n')}\n` : ''}
${key === todayKey() ? '（现在是这一天的深夜，这一天已经基本过完，时间线写到睡前即可。）\n' : ''}只输出一个 JSON 对象，不要 markdown 代码块，不要任何解释。结构如下：
{
 "weather": {"text": "晴", "temp": 18},
 "mood": {"label": "安静", "score": 4},
 "timeline": [{"time": "07:30", "title": "被闹钟叫醒", "text": "30~70字，这一刻发生了什么、他在想什么", "place": "家", "mood": 3, "you": false}],
 "people": [{"name": "名字", "rel": "同事", "line": "一句话：今天和这个人发生了什么", "detail": "40~80字的细节"}],
 "diary": {"text": "250~450字，第一人称，用你平时的口吻写这一天的心事，用 \\n 分成 2~4 段", "about": "写一两句关于${me}的心事；没有就写空字符串"},
 "collection": {"name": "今天的收藏品", "kind": "实物", "desc": "30~70字，它是什么、怎么得到的、为什么留下", "origin": "来自哪里"},
 "summary": {"line": "24字以内，用一句话概括这一天", "tags": ["下雨", "加班"], "secret": "40~110字：这一天你心里最私密、最无法说出口的一段话。不会告诉任何人，包括${me}。要具体、克制、带一点脆弱，符合你的人设，不要写成表白或感叹"}
}
要求：
1. timeline 6~9 条，time 严格按 24 小时制递增，从早上起床写到睡前；mood 是 1~5 的整数（1 低落，5 开心），要有起伏，不要每条都一样。
2. 有一两件「具体的小事」（一句对话、一个意外、一个细节），不要写成流水账和空话；事情要符合人设的身份、所在地和生活条件，不要凭空编出与人设冲突的职业或家庭。
3. you 为 true 表示这一刻他想到了${me}、或做的事和${me}有关（比如看到某样东西想起了TA、因为TA说过的话去做了什么）。全天 1~3 处，自然具体，不要每处都甜，也不要凭空编造${me}没说过的事实。
4. people 写 1~4 个人（朋友、同事、家人、路人都可以，不包含${me}）；优先使用上面「已经出现过的人」，每天最多新增 1 个新人；也允许某天几乎没见到人，那就写 1 个或留空数组。
5. collection 是这一天得到或留下的东西，实物或虚的都可以（一张票根、一句话、一段旋律、一个念头），要有画面感，且不要和前几天重复。
6. 所有文字都要符合你的人设口吻：不要用人设和聊天里没出现过的语气词（如「哦」「呢」「啦」「呀」）、波浪号、颜文字；拿不准就用最朴素的句子；不要像客服，不要写「今天是美好的一天」这类空话。`;
    }

    // ── 把 AI 返回的 JSON 整理成固定结构（缺的字段给默认值，太长的截断；关键块不合格就当失败） ──
    const str = (v, n) => String(v == null ? '' : v).replace(/\s+/g, ' ').trim().slice(0, n);
    const num = (v, a, b, d) => { v = Number(v); return isFinite(v) ? Math.max(a, Math.min(b, Math.round(v))) : d; };
    function normalize(j) {
        if (!j || typeof j !== 'object') return null;
        const timeline = (Array.isArray(j.timeline) ? j.timeline : []).map(x => {
            if (!x) return null;
            const t = String(x.time || '').match(/(\d{1,2})\s*[:：]\s*(\d{2})/); if (!t) return null;
            const title = str(x.title, 18); if (!title) return null;
            return { time: `${pad(Math.min(23, +t[1]))}:${pad(Math.min(59, +t[2]))}`, title, text: str(x.text, 120), place: str(x.place, 12), mood: num(x.mood, 1, 5, 3), you: x.you === true || x.you === 'true' };
        }).filter(Boolean).sort((a, b) => a.time < b.time ? -1 : a.time > b.time ? 1 : 0).slice(0, 10);
        if (timeline.length < 3) return null;
        const dr = j.diary || {};
        const paras = String(dr.text || '').split(/\n+/).map(s => s.trim()).filter(Boolean).slice(0, 6).map(s => s.slice(0, 300));
        if (!paras.length) return null;
        const cl = j.collection || {};
        if (!str(cl.name, 20)) return null;
        const people = (Array.isArray(j.people) ? j.people : []).map(p => p && str(p.name, 10) ? { name: str(p.name, 10), rel: str(p.rel, 8), line: str(p.line, 50), detail: str(p.detail, 100) } : null).filter(Boolean).slice(0, 4);
        const sm = j.summary || {}, w = j.weather || {}, md = j.mood || {};
        return {
            weather: { text: str(w.text, 8) || '—', temp: w.temp === '' || w.temp == null || !isFinite(Number(w.temp)) ? null : num(w.temp, -30, 50, null) },
            mood: { label: str(md.label, 8) || '平静', score: num(md.score, 1, 5, 3) },
            timeline, people,
            diary: { paras, about: str(dr.about, 80) },
            collection: { name: str(cl.name, 20), kind: str(cl.kind, 6) || '收藏', desc: str(cl.desc, 90), origin: str(cl.origin, 24) },
            summary: { line: str(sm.line, 34) || '平常的一天', secret: str(sm.secret, 180), tags: (Array.isArray(sm.tags) ? sm.tags : []).map(t => str(String(t).replace(/^#/, ''), 8)).filter(Boolean).slice(0, 4) }
        };
    }
    const youCount = d => d.timeline.filter(x => x.you).length + (d.diary.about ? 1 : 0);

    // ───────────────────────── 聊天室联动 ─────────────────────────
    // 只放一条「给 AI 看」的隐藏上下文，且永远只留最新一条，不会刷屏
    function syncToChat(c, key) {
        const st = store(c);
        if (st.ctxMsgId) { const i = c.history.findIndex(m => m.id === st.ctxMsgId); if (i >= 0) c.history.splice(i, 1); st.ctxMsgId = null; }
        if (!st.settings.sync) return;
        const rec = st.days[key]; if (!rec) return; const x = rec.data;
        const me = cleanBracket(myNameOf(c));
        const tl = x.timeline.map(t => `${t.time} ${cleanBracket(t.title)}`).join('；');
        const ppl = x.people.map(p => `${cleanBracket(p.name)}（${cleanBracket(p.rel)}）`).join('、');
        const text = `[system: 这是你自己在${zhDate(key)}（${key === todayKey() ? '今天' : key === yesterdayKey() ? '昨天' : '前几天'}）真实过的一天：${tl}。${ppl ? `你见到的人：${ppl}。` : ''}那天你的心情是「${cleanBracket(x.mood.label)}」，你留下的收藏品是「${cleanBracket(x.collection.name)}」，一句话概括：${cleanBracket(x.summary.line)}。${me}可以在「${NAME}」里翻看你的这一天，所以${me}提起时你可以自然接话（可以有点不好意思），${me}没提起就不必主动讲。不要逐条复述。]`;
        const now = Date.now(), id = `msg_context_${now}_${Math.random().toString(36).slice(2, 6)}`;
        c.history.push({ id, role: 'user', content: text, parts: [{ type: 'text', text }], timestamp: now });
        st.ctxMsgId = id;
    }

    // ───────────────────────── 渲染 ─────────────────────────
    const MOOD_A = [.16, .34, .55, .78, 1];
    const avatarHTML = c => {
        const src = c && c.avatar, nm = c ? nameOf(c) : 'T';
        return src ? `<img class="td-av" src="${esc(src)}" alt="" referrerpolicy="no-referrer">` : `<span class="td-av td-av-ph">${esc(String(nm).slice(0, 1))}</span>`;
    };
    const head = (en, zh, n) => `<h3 class="td-h" data-n="${n || ''}"><i>${en}</i><span>${zh}</span></h3>`;
    const sentences = p => (String(p).match(/[^。！？!?…]+[。！？!?…]*[”」』）)]*/g) || [p]);

    function modHTML(k, c, rec) {
        const d = rec.data;
        if (k === 'tl') {
            return `<section class="td-mod td-tl" data-k="tl">${head('Timeline', '时间线', '01')}<div class="td-in"><ol class="td-tlist">${d.timeline.map(x => `
<li class="td-ti${x.mood >= 4 ? ' td-hi' : ''}" data-r data-d="560" style="--m:${MOOD_A[x.mood - 1]}"><span class="td-tt">${x.time}</span><span class="td-tdot"></span>
<div class="td-tb"><b>${esc(x.title)}</b>${x.place ? `<em>${esc(x.place)}</em>` : ''}<p>${esc(x.text)}${x.you ? '<u class="td-you">thinking of you</u>' : ''}</p></div></li>`).join('')}</ol></div></section>`;
        }
        if (k === 'sc') {
            const body = d.people.length ? d.people.map(p => {
                const n = occurrence(c, p.name, rec.key);
                return `<li class="td-pi${p.detail ? ' td-hd' : ''}" data-r data-d="900"><div class="td-pn"><b>${esc(p.name)}</b>${p.rel ? `<em>${esc(p.rel)}</em>` : ''}<span class="td-pc">${n <= 1 ? 'first seen' : `no.${n}`}</span></div><p class="td-pl">${esc(p.line)}</p>${p.detail ? `<p class="td-pd">${esc(p.detail)}</p>` : ''}</li>`;
            }).join('') : `<li class="td-pi td-none" data-r data-d="700"><p class="td-pl">这一天几乎没有见到别人。</p></li>`;
            return `<section class="td-mod td-sc" data-k="sc">${head('People', '社交圈', '02')}<div class="td-in"><ul class="td-plist">${body}</ul></div></section>`;
        }
        if (k === 'dy') {
            const you = youCount(d);
            return `<section class="td-mod td-dy" data-k="dy"><div class="td-dyh"><span class="td-avw">${avatarHTML(c)}</span><div>${head('Diary', '小日记', '03')}<p class="td-dm">${esc(d.mood.label)} · ${dotDate(rec.key)}</p></div></div>
<div class="td-in"><div class="td-dtext">${d.diary.paras.map(p => `<p>${sentences(p).map(s => `<span class="td-s">${esc(s)}</span>`).join('')}</p>`).join('')}</div>
${(d.diary.about || you) ? `<footer class="td-about" data-r data-d="700"><i>About you</i>${you ? `<span>Mentioned you · ${you} ${you > 1 ? 'times' : 'time'}</span>` : ''}${d.diary.about ? `<p>${esc(d.diary.about)}</p>` : ''}</footer>` : ''}</div></section>`;
        }
        if (k === 'cl') {
            const x = d.collection;
            return `<section class="td-mod td-cl" data-k="cl">${head('Collection', '收藏品', '04')}<div class="td-in"><div class="td-clbox"><svg class="td-frame" data-r data-d="1000" viewBox="0 0 100 100" aria-hidden="true"><rect x="1" y="1" width="98" height="98" pathLength="1"/></svg><div class="td-clno" data-r data-d="1100" data-no="${rec.no}">No.${String(rec.no).padStart(3, '0')}</div></div><b class="td-cln" data-r data-d="700">${esc(x.name)}</b><span class="td-ck" data-r data-d="600">${esc(x.kind)}</span><p class="td-cld" data-r data-d="700">${esc(x.desc)}</p>${x.origin ? `<small class="td-clo" data-r data-d="400">${esc(x.origin)}</small>` : ''}</div></section>`;
        }
        return `<section class="td-mod td-sm" data-k="sm">${head('Notes', '今日一句', '05')}<div class="td-in"><p class="td-line">${esc(d.summary.line)}</p>${d.summary.tags.length ? `<div class="td-tags" data-r data-d="400">${d.summary.tags.map(t => `<span>#${esc(t)}</span>`).join('')}</div>` : ''}</div>
<div class="td-secret">${head('Unsaid', '说不出口', '')}<div class="td-in"><p class="td-sx">${esc(d.summary.secret || '')}</p></div></div></section>`;
    }
    const ORDER = ['tl', 'sc', 'dy', 'cl', 'sm'];
    const finalHTML = (c, rec) => `<div class="td-grid">
<div class="td-r2">${modHTML('tl', c, rec)}${modHTML('sc', c, rec)}</div>
<div class="td-r1">${modHTML('dy', c, rec)}</div>
<div class="td-r2 td-r2b">${modHTML('cl', c, rec)}${modHTML('sm', c, rec)}</div></div>`;

    // ───────────────────────── 视图状态 ─────────────────────────
    let curId = null, view = { key: null, state: 'empty', err: '' }, busy = false, genKey = null, genChat = null, run = 0, capTimer = 0;
    const curChat = () => (db.characters || []).find(c => c.id === curId) || null;
    const isOpen = () => { const o = $('td-overlay'); return !!(o && o.classList.contains('is-open')); };

    // 刊头只建一次，之后只更新文字和刻度状态（这样在刻度上滑动选日期时，手指下的元素不会被换掉）
    function renderMast(c) {
        const k = view.key, rec = c ? recOf(c, k) : null, d = rec && rec.data, last = todayKey(), m = $('td-mast');
        if (m.dataset.last !== last) {
            let t = '';
            for (let i = RANGE - 1; i >= 0; i--) { const kk = shiftKey(last, -i); t += `<button type="button" class="td-tk" data-td="day" data-key="${kk}" aria-label="${zhDate(kk)}"><i></i></button>`; }
            $('td-ticks').innerHTML = t; m.dataset.last = last;
        }
        $('td-ticks').querySelectorAll('.td-tk').forEach(b => { b.classList.toggle('has', !!(c && recOf(c, b.dataset.key))); b.classList.toggle('on', b.dataset.key === k); });
        const dt = parseKey(k);
        $('td-md').innerHTML = `<i>${relLabel(k)}</i><b>${dotDate(k)}</b><i>${WD_EN[dt.getDay()]}</i>`;
        $('td-mw').innerHTML = d ? `${esc(d.weather.text)}${d.weather.temp != null ? ` · ${d.weather.temp}°C` : ''} · ${esc(d.mood.label)}` : '&nbsp;';
    }

    function setBody(html) { $('td-body').innerHTML = html; $('td-scroll').scrollTop = 0; }

    function leaveStage() { stageCtl.fast = true; if (stageCtl.tap) { const t = stageCtl.tap; stageCtl.tap = null; t(); } if (stageCtl.next) { const n = stageCtl.next; stageCtl.next = null; n(); } const st = $('td-stage'); if (st) st.remove(); }
    function showDay(c, k) {
        run++; clearInterval(capTimer); clearInterval(lockTimer); leaveStage();
        view = { key: k, state: 'empty', err: '' };
        const rec = recOf(c, k);
        renderMast(c);
        if (rec) { view.state = 'final'; setBody(`<div class="td-page">${finalHTML(c, rec)}</div>`); }
        else if (busy && genKey === k && genChat === c.id) renderLoading();
        else renderEmpty(c);
    }
    // 一进来就是当天（还没到 23:00 的话会看到锁定画面和倒计时，可以在刻度尺上往前翻）
    function defaultKey() { return todayKey(); }
    let lockTimer = 0;
    function renderEmpty(c) {
        view.state = 'empty'; clearInterval(lockTimer);
        if (!canGen(view.key)) {
            setBody(`<div class="td-empty"><i class="td-e1">Not yet.</i><p class="td-e2">今天还没有过完。</p><p class="td-e3">TA 的这一天要到 ${UNLOCK_HOUR}:00 之后才能翻开。<br>还有 <b id="td-left">${leftText()}</b></p></div>`);
            lockTimer = setInterval(() => { if (!isOpen() || view.state !== 'empty') return clearInterval(lockTimer); if (canGen(view.key)) { const cc = curChat(); if (cc) renderEmpty(cc); } else { const e = $('td-left'); if (e) e.textContent = leftText(); } }, 20000);
            return;
        }
        const first = !sortedKeys(c).length;
        setBody(`<div class="td-empty"><i class="td-e1">Nothing recorded yet.</i>
<p class="td-e2">${zhDate(view.key)}，还没有翻开。</p>
<p class="td-e3">${first ? '第一次翻开：TA 会按人设和你们最近的聊天，写下自己的这一天。' : 'TA 会写下这一天做了什么、见了谁、想了什么。'}<br>点了才会生成，不点不消耗 API。</p>
<button type="button" class="td-link" data-td="gen">展开这一天</button></div>`);
    }
    const CAPS = ['翻开那一天', '回想早上的事', '想起见过的人', '写下一点心事', '挑一件收藏'];
    function renderLoading() {
        view.state = 'loading';
        setBody(`<div class="td-load"><i class="td-l1">Putting the day together</i><span class="td-bar"></span><p class="td-cap" id="td-cap">${CAPS[0]}</p></div>`);
        let n = 0; clearInterval(capTimer);
        capTimer = setInterval(() => { const el = $('td-cap'); if (!el) return clearInterval(capTimer); n = (n + 1) % CAPS.length; el.classList.remove('is-in'); void el.offsetWidth; el.textContent = CAPS[n]; el.classList.add('is-in'); }, 2200);
    }
    function renderError(msg, replace) {
        clearInterval(capTimer); view.state = 'error';
        setBody(`<div class="td-empty"><i class="td-e1">Couldn't finish this day.</i><p class="td-e2">${esc(msg)}</p><p class="td-e3">${replace ? '原来的内容没有改动。' : '这次没有保存任何内容。'}</p><button type="button" class="td-link" data-td="gen">再试一次</button></div>`);
    }

    // ───────────────────────── 生成 ─────────────────────────
    async function generate(c, k, replace) {
        if (busy) return;
        if (!canGen(k)) { toast(`今天要到 ${UNLOCK_HOUR}:00 之后才能翻开`); return; }
        if (!apiReady(c)) { toast('请先在设置里配置 API'); return; }
        busy = true; genKey = k; genChat = c.id; run++;
        if (isOpen() && curId === c.id && view.key === k) renderLoading();
        try {
            const raw = await askAI(c, buildPrompt(c, k));
            const data = normalize(parseJSON(raw));
            if (!data) throw new Error('unparsed');
            const st = store(c), old = st.days[k];
            const no = old ? old.no : Object.values(st.days).reduce((m, x) => Math.max(m, x.no || 0), 0) + 1;
            st.days[k] = { key: k, no, at: Date.now(), data };
            const latest = sortedKeys(c).pop();
            if (latest === k) syncToChat(c, k);
            await persist();
            busy = false; genKey = genChat = null; refreshTile();
            if (isOpen() && curId === c.id && view.key === k && view.state === 'loading') playSequence(c, k);
            else toast(`${zhDate(k)}生成好了`);
        } catch (e) {
            busy = false; genKey = genChat = null; console.warn(`[${NAME}] 生成失败`, e);
            const m = (e && e.message === 'unparsed') ? 'TA 的回复格式不对，换个时间再试' : String((e && e.message) || '请求失败').slice(0, 60);
            if (isOpen() && curId === c.id && view.key === k && view.state === 'loading') renderError(m, !!replace); else toast(`${NAME}：没成功（${m}）`);
        }
    }

    // ───────────────────────── 动画：五块各一个全屏场景，每块都等你按 Next 才继续 ─────────────────────────
    // tl 画线展开 · sc 从中心向两边浮现 · dy 逐字打出 · cl 画框描线 + 编号滚动 · sm 逐字聚焦
    const STAGE_EN = { tl: 'Timeline', sc: 'People', dy: 'Diary', cl: 'Collection', sm: 'Notes' };
    // mode: auto = 自动播放中；step = 点一下出现一条；done = 这一块看完了，等你按 Continue
    const stageCtl = { fast: false, mode: 'auto', next: null, tap: null, manual: false };
    const clauseSpans = txt => (String(txt).match(/[^，。！？、；：…,.!?]+[，。！？、；：…,.!?]*[”」』）)]*|[，。！？、；：…,.!?]+/g) || [String(txt)]).map(t => `<span class="td-c">${esc(t)}</span>`).join('');
    const charSpans = (txt, cls) => [...txt].map(ch => `<span class="${cls}">${esc(ch)}</span>`).join('');
    function sceneHTML(k, c, rec) {
        return `<div class="td-scene td-sc-${k} is-scene">${k === 'sc' ? `<div class="td-hub">${avatarHTML(c)}</div>` : ''}${modHTML(k, c, rec)}</div>`;
    }
    function countUp(el, to, alive) {
        const t0 = performance.now(), dur = 1100;
        const f = n => { const p = Math.min(1, (n - t0) / dur); el.textContent = 'No.' + String(Math.round(to * (1 - Math.pow(1 - p, 3)))).padStart(3, '0'); if (p < 1 && alive()) requestAnimationFrame(f); };
        requestAnimationFrame(f);
    }
    function setCtl(mode, label) {
        stageCtl.mode = mode;
        const nb = $('td-nextb'), ab = $('td-allb');
        if (nb) { nb.textContent = label; nb.classList.toggle('is-dim', mode === 'auto'); }
        if (ab) ab.classList.toggle('is-dim', mode === 'done');
    }
    // 衔接：不画多余的线，每一块用自己的特色元素接到下一块
    //   tl→sc 时间线的竖轴滑到中央，变成社交圈的中线   sc→dy 中间的头像飞到日记左上角
    //   dy→cl 日记像墨水一样晕开散掉                    cl→sm 收藏品的画框缩成一个点
    //   sm→总排版 今日一句飞进它自己的格子，其余格子同时浮现
    const anim = (el, kf, o) => { try { return el.animate(kf, Object.assign({ fill: 'forwards' }, o)).finished.catch(() => { }); } catch (e) { return Promise.resolve(); } };
    const EASE = 'cubic-bezier(.65,0,.35,1)';
    async function bridge(from, to, prev, box, makeNext) {
        if (!prev) {
            const n = makeNext();
            await anim(n, [{ opacity: 0, transform: 'translateY(12px)' }, { opacity: 1, transform: 'none' }], { duration: 650, easing: 'ease-out' });
            return n;
        }
        const bb = box.getBoundingClientRect();
        if (from === 'tl' && to === 'sc') {
            const dot = prev.querySelector('.td-tdot'), cx = (dot ? dot.getBoundingClientRect().left + dot.offsetWidth / 2 : bb.left + 62) - bb.left;
            const th = document.createElement('i'); th.className = 'td-thread'; th.style.left = cx + 'px'; box.appendChild(th);
            await Promise.all([anim(th, [{ opacity: 0 }, { opacity: .45 }], { duration: 260 }), anim(prev, [{ opacity: 1 }, { opacity: 0 }], { duration: 520 })]);
            await anim(th, [{ transform: 'translateX(0)' }, { transform: `translateX(${bb.width / 2 - cx}px)` }], { duration: 850, easing: EASE });
            const n = makeNext(); n.style.opacity = 0;
            const f = anim(n, [{ opacity: 0 }, { opacity: 1 }], { duration: 700 });
            await anim(th, [{ transform: `translateX(${bb.width / 2 - cx}px)`, opacity: .45 }, { transform: `translateX(${bb.width / 2 - cx}px)`, opacity: 0 }], { duration: 700 });
            th.remove(); await f; return n;
        }
        if (from === 'sc' && to === 'dy') {
            const A = prev.querySelector('.td-hub .td-av'), ra = A.getBoundingClientRect();
            A.style.visibility = 'hidden';
            const n = makeNext(); n.style.opacity = 0;
            const B = n.querySelector('.td-av'), rb = B.getBoundingClientRect(); B.style.visibility = 'hidden';
            const clone = A.cloneNode(true); clone.style.cssText = `visibility:visible;position:fixed;left:${ra.left}px;top:${ra.top}px;width:${ra.width}px;height:${ra.height}px;margin:0;z-index:9;transform-origin:0 0;pointer-events:none`;
            $('td-stage').appendChild(clone);
            const fl = anim(clone, [{ transform: 'none' }, { transform: `translate(${rb.left - ra.left}px,${rb.top - ra.top}px) scale(${rb.width / ra.width})` }], { duration: 900, easing: EASE });
            anim(prev, [{ opacity: 1 }, { opacity: 0 }], { duration: 520 });
            anim(n, [{ opacity: 0 }, { opacity: 1 }], { duration: 650, delay: 380 });
            await fl; B.style.visibility = ''; clone.remove(); return n;
        }
        if (from === 'dy' && to === 'cl') {
            await anim(prev, [{ opacity: 1, filter: 'blur(0px)' }, { opacity: 0, filter: 'blur(12px)' }], { duration: 800, easing: 'ease-in' });
            const n = makeNext();
            await anim(n, [{ opacity: 0, filter: 'blur(12px)' }, { opacity: 1, filter: 'blur(0px)' }], { duration: 700, easing: 'ease-out' });
            return n;
        }
        if (from === 'cl' && to === 'sm') {
            const rest = [...prev.querySelectorAll('.td-h,.td-cln,.td-ck,.td-cld,.td-clo')], bx = prev.querySelector('.td-clbox');
            await Promise.all([...rest.map(x => anim(x, [{ opacity: 1 }, { opacity: 0 }], { duration: 420 })), bx ? anim(bx, [{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(.03)', opacity: 1, offset: .85 }, { transform: 'scale(.03)', opacity: 0 }], { duration: 850, easing: EASE }) : null]);
            const n = makeNext();
            await anim(n, [{ opacity: 0 }, { opacity: 1 }], { duration: 500 });
            return n;
        }
        await anim(prev, [{ opacity: 1 }, { opacity: 0 }], { duration: 400 });
        const n = makeNext(); await anim(n, [{ opacity: 0 }, { opacity: 1 }], { duration: 500 }); return n;
    }
    async function playSequence(c, k) {
        const rec = recOf(c, k); if (!rec) return;
        if (reduceMotion()) { showDay(c, k); return; }
        const token = ++run; clearInterval(capTimer); closeSheet(); leaveStage();
        view.state = 'stage'; renderMast(c); setBody('');
        document.querySelector('#td-overlay .td-panel').insertAdjacentHTML('beforeend', `<div class="td-stage" id="td-stage"><div class="td-stage-top"><span id="td-stn"></span><button type="button" class="td-skip2" data-td="skip">Skip</button></div><div class="td-scenebox" id="td-scenebox"></div><div class="td-stage-bot"><button type="button" class="td-link2" id="td-allb" data-td="all">Show all</button><button type="button" class="td-link2 is-dim" id="td-nextb" data-td="next">Next</button></div></div>`);
        const box = $('td-scenebox'), stn = $('td-stn');
        const alive = () => token === run && isOpen() && curId === c.id;
        stageCtl.next = null; stageCtl.tap = null;
        let prev = null, prevKey = null;
        for (let i = 0; i < ORDER.length; i++) {
            if (!alive()) return;
            const key = ORDER[i], last = i === ORDER.length - 1;
            stageCtl.fast = false; stageCtl.manual = false; stageCtl.tap = null; setCtl('auto', 'Next');
            stn.classList.remove('is-in'); void stn.offsetWidth; stn.innerHTML = `<i>${STAGE_EN[key]}</i> ${i + 1} / ${ORDER.length}`; stn.classList.add('is-in');
            const makeNext = () => {
                box.insertAdjacentHTML('beforeend', sceneHTML(key, c, rec));
                const sc = box.lastElementChild;
                sc.addEventListener('touchstart', () => { stageCtl.manual = true; }, { passive: true });
                sc.addEventListener('wheel', () => { stageCtl.manual = true; }, { passive: true });
                if (prevKey === 'tl' && key === 'sc') sc.classList.add('is-draw');
                // 先拆好再淡入：否则新场景一出现会闪一下全文
                if (key === 'dy') sc.querySelectorAll('.td-s').forEach(sp => { sp.innerHTML = clauseSpans(sp.textContent); });
                if (key === 'sm') { const ln = sc.querySelector('.td-line'); if (ln) ln.innerHTML = charSpans(ln.textContent, 'td-w'); }
                return sc;
            };
            const scene = await bridge(prevKey, key, prev, box, makeNext);
            if (prev) prev.remove();
            prev = scene; prevKey = key;
            if (!alive()) return;
            const h = {
                alive,
                wait: async ms => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (stageCtl.fast || !alive()) return; await sleep(30); } },
                // 先把屏幕填满，快到底了才滚，而且只滚刚好够的一点
                follow: el => { if (stageCtl.manual) return; const r = el.getBoundingClientRect(), s2 = scene.getBoundingClientRect(); const over = r.bottom - (s2.bottom - 26); if (over > 0) scene.scrollBy({ top: over, behavior: 'smooth' }); },
                items: async skipFn => { for (const it of scene.querySelectorAll('[data-r]')) { if (!alive()) return; it.classList.add('is-in'); if (skipFn) skipFn(it); h.follow(it); await h.wait(+it.dataset.d || 600); } },
                // 点一下出现一条：右下角 Next 或点屏幕空白处都可以
                steps: async () => {
                    const its = [...scene.querySelectorAll('[data-r]')];
                    for (let n = 0; n < its.length; n++) {
                        if (n > 0 && !stageCtl.fast) { setCtl('step', `Next ${n} / ${its.length}`); await new Promise(r => { stageCtl.tap = r; }); stageCtl.tap = null; }
                        if (!alive()) return;
                        its[n].classList.add('is-in');
                        setTimeout(() => h.follow(its[n]), 60);
                        if (n === 0 || stageCtl.fast) await h.wait(300);
                    }
                }
            };
            await REVEAL[key](scene, h, rec);
            if (!alive()) return;
            scene.querySelectorAll('[data-r]').forEach(x => x.classList.add('is-in'));
            setCtl('done', last ? 'Finish' : 'Continue');
            await new Promise(r => { stageCtl.next = r; });
            stageCtl.next = null;
        }
        if (!alive()) return;
        // 收尾：今日一句飞进它自己的格子，其余四格同时浮现
        const st = $('td-stage'); view.state = 'final'; renderMast(c);
        setBody(`<div class="td-page is-await">${finalHTML(c, rec)}</div>`);
        const page = $('td-body').firstElementChild, mod = prev && prev.querySelector('.td-mod'), cell = page.querySelector('.td-sm');
        if (st) st.classList.add('is-leaving');
        let fl = Promise.resolve();
        if (mod && cell) { const a = mod.getBoundingClientRect(), b = cell.getBoundingClientRect(); mod.style.transformOrigin = '0 0'; fl = anim(mod, [{ transform: 'none', opacity: 1 }, { transform: `translate(${b.left - a.left}px,${b.top - a.top}px) scale(${b.width / a.width},${b.height / a.height})`, opacity: 0 }], { duration: 900, easing: EASE }); }
        setTimeout(() => { if (token === run) page.classList.replace('is-await', 'is-arrive'); }, 350);
        await fl; await sleep(150);
        if (token === run && st) st.remove();
    }
    const REVEAL = {
        tl: async (scene, h) => { await h.wait(300); await h.steps(); },
        sc: async (scene, h) => { scene.classList.add('is-draw'); await h.wait(900); await h.steps(); },
        // 日记：点一下出现一整段（整段一起浮现），About you 也要再点一下
        dy: async (scene, h) => {
            const units = [...scene.querySelectorAll('.td-dtext p'), ...scene.querySelectorAll('.td-about')];
            await h.wait(450);
            for (let n = 0; n < units.length; n++) {
                if (n > 0 && !stageCtl.fast) { setCtl('step', `Next ${n} / ${units.length}`); await new Promise(r => { stageCtl.tap = r; }); stageCtl.tap = null; }
                if (!h.alive()) return;
                const u = units[n];
                u.querySelectorAll('.td-c').forEach(x => x.classList.add('on')); u.classList.add('is-in');
                setTimeout(() => h.follow(u), 80);
                if (n === 0 || stageCtl.fast) await h.wait(300);
            }
        },
        cl: async (scene, h, rec) => {
            const no = scene.querySelector('.td-clno'); no.textContent = 'No.000';
            await h.wait(300);
            await h.items(it => { if (it === no) countUp(no, rec.no, h.alive); });
            if (stageCtl.fast) no.textContent = 'No.' + String(rec.no).padStart(3, '0');
        },
        sm: async (scene, h) => {
            const ln = scene.querySelector('.td-line');
            await h.wait(500);
            for (const w of ln.querySelectorAll('.td-w')) { if (stageCtl.fast || !h.alive()) break; w.classList.add('on'); await sleep(130); }
            ln.querySelectorAll('.td-w').forEach(x => x.classList.add('on'));
            await h.wait(700); await h.items();
        }
    };
    function skipSequence() { const c = curChat(); if (c && view.state === 'stage') showDay(c, view.key); }

    // ───────────────────────── 今日一句 → 最说不出口的一段话（只在聚拢页，不进动画） ─────────────────────────
    let secretBusy = false;
    async function toggleSecret(c, cell) {
        const rec = recOf(c, view.key); if (!rec || secretBusy) return;
        if (cell.classList.contains('is-secret')) { cell.classList.remove('is-secret'); return; }
        const d = rec.data, box = cell.querySelector('.td-sx');
        if (d.summary.secret) { box.textContent = d.summary.secret; cell.classList.add('is-secret'); return; }
        // 这一天生成得比较早，当时还没有这一段：第一次点的时候补写（1 次 API，只补这一段）
        if (!apiReady(c)) { toast('请先在设置里配置 API'); return; }
        secretBusy = true; box.textContent = '……'; cell.classList.add('is-secret');
        const k = rec.key, myRun = run;
        try {
            const me = c.myName || '对方', ta = c.realName || nameOf(c);
            const brief = rec.data.timeline.map(t => `${t.time} ${t.title}`).join('；');
            const raw = await askAI(c, `你正在扮演 ${ta}。人设：${c.persona || '无'}\n这是你在${zhDate(k)}真实过的一天：${brief}。你的日记开头：${rec.data.diary.paras[0] || ''}\n请写下这一天你心里最私密、最无法说出口的一段话，不会告诉任何人，包括${me}。40~110字，具体、克制、带一点脆弱，符合你的人设口吻，不要写成表白或感叹。只输出这段话本身，不要引号和解释。`);
            const t = str(raw.replace(/^["“”「」]+|["“”「」]+$/g, ''), 180);
            if (!t) throw new Error('empty');
            rec.data.summary.secret = t; await persist();
            if (isOpen() && curId === c.id && view.key === k) { const b2 = document.querySelector('.td-sm .td-sx'); if (b2) b2.textContent = t; }
        } catch (e) {
            console.warn(`[${NAME}] 补写失败`, e);
            cell.classList.remove('is-secret'); toast('这一段没写成，稍后再点一次');
        }
        secretBusy = false;
    }

    // ───────────────────────── 更多菜单 / 图鉴 ─────────────────────────
    function openSheet(html) { const s = $('td-sheet'); s.innerHTML = `<div class="td-sheet-card">${html}</div>`; s.classList.add('is-open'); }
    function closeSheet() { const s = $('td-sheet'); if (s) s.classList.remove('is-open'); }
    function menuHTML(c) {
        const st = store(c), has = !!recOf(c, view.key);
        return `<div class="td-sh-t"><i>That Day</i><button type="button" class="td-x" data-td="sheet-close" aria-label="关闭">×</button></div>
<ul class="td-menu">
${has ? `<li><button type="button" data-td="replay"><span>重放这一天</span><em>不消耗 API</em></button></li>
<li><button type="button" data-td="regen"><span>重新生成这一天</span><em>消耗 1 次 API，会覆盖现在的内容</em></button></li>` : ''}
<li><button type="button" data-td="archive"><span>收藏品图鉴</span><em>共 ${Object.keys(st.days).length} 件</em></button></li>
<li><button type="button" data-td="toggle-sync"><span>让聊天里的 TA 记得这一天</span><em class="td-sw${st.settings.sync ? ' on' : ''}">${st.settings.sync ? 'On' : 'Off'}</em></button></li>
</ul>
<p class="td-sh-f">已记录 ${Object.keys(st.days).length} 天 · 累计调用 ${st.apiCalls} 次 API</p>`;
    }
    function archiveHTML(c) {
        const days = store(c).days, list = Object.values(days).sort((a, b) => b.no - a.no);
        return `<div class="td-sh-t"><button type="button" class="td-x td-back" data-td="menu" aria-label="返回">‹</button><i>Collection</i><button type="button" class="td-x" data-td="sheet-close" aria-label="关闭">×</button></div>
${list.length ? `<ul class="td-arch">${list.map(r => `<li><button type="button" data-td="day" data-key="${r.key}" data-close="1"><span class="td-an">No.${String(r.no).padStart(3, '0')}</span><span class="td-at"><b>${esc(r.data.collection.name)}</b><em>${esc(r.data.collection.kind)}</em></span><span class="td-ad">${dotDate(r.key)}</span></button></li>`).join('')}</ul>` : '<p class="td-sh-f">还没有收藏品。展开一天，就会有第一件。</p>'}`;
    }

    // ───────────────────────── 事件 ─────────────────────────
    function onClick(e) {
        const c = curChat(); if (!c) return;
        const t = e.target.closest('[data-td]');
        if (!t) {
            if (view.state === 'stage') {
                const pc = e.target.closest('.td-pi.td-hd.is-in'); if (pc) { pc.classList.toggle('is-open'); return; }   // 社交圈：点人物卡，小字详述才出现
                if (stageCtl.mode === 'step' && stageCtl.tap && e.target.closest('.td-scene')) { const f = stageCtl.tap; stageCtl.tap = null; f(); } return; }
            if (view.state === 'final') {   // 聚合页：点一下展开小描述（格子大小不变，只在格子里面滑动）
                const ti = e.target.closest('.td-ti'); if (ti) { ti.classList.toggle('is-open'); return; }
                const pi = e.target.closest('.td-pi'); if (pi) { pi.classList.toggle('is-open'); return; }
                const sm = e.target.closest('.td-sm'); if (sm) { toggleSecret(c, sm); return; }
            }
            if (e.target.id === 'td-sheet') closeSheet();
            return;
        }
        const a = t.dataset.td;
        if (a === 'back') close();
        else if (a === 'more') openSheet(menuHTML(c));
        else if (a === 'sheet-close') closeSheet();
        else if (a === 'menu') openSheet(menuHTML(c));
        else if (a === 'all') { stageCtl.fast = true; if (stageCtl.tap) { const f = stageCtl.tap; stageCtl.tap = null; f(); } }
        else if (a === 'next') {
            if (stageCtl.mode === 'step' && stageCtl.tap) { const f = stageCtl.tap; stageCtl.tap = null; f(); }
            else if (stageCtl.mode === 'done' && stageCtl.next) { const n = stageCtl.next; stageCtl.next = null; n(); }
        }
        else if (a === 'day') { if (t.dataset.close) closeSheet(); if (view.state === 'stage') return; if (t.dataset.key !== view.key || view.state !== 'final') showDay(c, t.dataset.key); }
        else if (a === 'gen') generate(c, view.key);
        else if (a === 'skip') skipSequence();
        else if (a === 'replay') { closeSheet(); playSequence(c, view.key); }
        else if (a === 'regen') { closeSheet(); generate(c, view.key, true); }
        else if (a === 'archive') openSheet(archiveHTML(c));
        else if (a === 'toggle-sync') {
            const st = store(c); st.settings.sync = !st.settings.sync;
            const latest = sortedKeys(c).pop(); if (latest) syncToChat(c, latest);
            persist(); openSheet(menuHTML(c));
        }
    }

    // ───────────────────────── 开屏动画：刻度尺一格一格升起，标题和日期淡入，然后幕布上抬露出页面 ─────────────────────────
    let splashTok = 0;
    function playSplash(c, key) {
        const sp = $('td-splash'); if (!sp || reduceMotion()) return;
        let t = '';
        for (let i = RANGE - 1; i >= 0; i--) { const kk = shiftKey(todayKey(), -i); t += `<i class="${kk === key ? 'cur' : recOf(c, kk) ? 'has' : ''}" style="--i:${RANGE - 1 - i}"></i>`; }
        const d = parseKey(key);
        sp.innerHTML = `<div class="td-sp-in"><div class="td-sp-rule"></div><div class="td-sp-ticks">${t}</div><div class="td-sp-t"><i>That Day</i></div><div class="td-sp-d">${dotDate(key)}<em>${WD_EN[d.getDay()]}</em></div><div class="td-sp-z">翻开 TA 的一天</div><div class="td-sp-rule b"></div></div>`;
        sp.className = 'td-splash is-play';
        const tk = ++splashTok;
        const out = () => { if (tk !== splashTok || sp.classList.contains('is-out')) return; sp.classList.add('is-out'); setTimeout(() => { if (tk === splashTok) { sp.className = 'td-splash'; sp.innerHTML = ''; } }, 750); };
        sp.onclick = out; setTimeout(out, 2500);
    }

    // ───────────────────────── 打开 / 关闭 ─────────────────────────
    function ensureUi() {
        if ($('td-overlay')) return;
        document.body.insertAdjacentHTML('beforeend', `
<div class="td-overlay" id="td-overlay" data-dmx aria-hidden="true">
  <section class="td-panel" role="dialog" aria-modal="true" aria-label="${NAME}">
    <header class="td-mast" id="td-mast">
      <div class="td-mrow">
        <button type="button" class="td-ib" data-td="back" aria-label="返回">‹</button>
        <div class="td-mc"><span class="td-md" id="td-md"></span><span class="td-mw" id="td-mw"></span></div>
        <button type="button" class="td-ib" data-td="more" aria-label="更多">···</button>
      </div>
      <div class="td-ticks" id="td-ticks" role="group" aria-label="选择日期"></div>
    </header>
    <main class="td-scroll" id="td-scroll"><div id="td-body"></div></main>
    <div class="td-sheet" id="td-sheet"></div>
    <div class="td-splash" id="td-splash" aria-hidden="true"></div>
  </section>
</div>`);
        const ov = $('td-overlay');
        ov.addEventListener('click', onClick);
        // 在刻度尺上滑动可以连续切换日期
        ov.addEventListener('touchmove', e => {
            if (!e.target.closest || !e.target.closest('.td-ticks') || view.state === 'stage') return;
            const t = e.touches[0], el = document.elementFromPoint(t.clientX, t.clientY), b = el && el.closest && el.closest('.td-tk'), c = curChat();
            if (b && c && b.dataset.key !== view.key) showDay(c, b.dataset.key);
        }, { passive: true });
        ov.addEventListener('keydown', e => { if (e.key === 'Escape') { const s = $('td-sheet'); if (s.classList.contains('is-open')) closeSheet(); else close(); } });
    }
    function open() {
        const c = getChat();
        if (!c) { toast(`${NAME}目前只支持角色私聊。`); return; }
        ensureUi(); curId = c.id;
        const o = $('td-overlay'); o.classList.add('is-open'); o.setAttribute('aria-hidden', 'false');
        closeSheet(); const k0 = defaultKey(c); showDay(c, k0); playSplash(c, k0);
    }
    function close() {
        const o = $('td-overlay'); if (!o) return;
        run++; clearInterval(capTimer); clearInterval(lockTimer); closeSheet(); leaveStage(); splashTok++;
        const spl = $('td-splash'); if (spl) { spl.className = 'td-splash'; spl.innerHTML = ''; }
        o.classList.remove('is-open'); o.setAttribute('aria-hidden', 'true');
        refreshTile();
    }
    window.openThatDay = open;

    // ───────────────────────── 聊天拓展面板入口（放在慢慢旁边） ─────────────────────────
    // 图标：沙漏（一天的流逝）
    const ICON_TILE = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none"/><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="M2.5 3h11m-11 18h3.25q2.25-4 4.5 0h3.25"/><path d="M4 3v2.5c0 3 4 4.5 4 6.5s-4 3.5-4 6.5V21m8-18v2.5c0 3-4 4.5-4 6.5s4 3.5 4 6.5V21m6 0l-2.75-2.75A2 2 0 0 1 18 15.5a2 2 0 0 1 2.75 2.75Z"/></g></svg>';
    function injectTile() {
        if ($('that-day-btn')) return;
        const panel = $('chat-expansion-panel'); if (!panel) return;
        const tile = document.createElement('div');
        tile.className = 'expansion-item'; tile.id = 'that-day-btn'; tile.setAttribute('role', 'button'); tile.tabIndex = 0;
        tile.innerHTML = `<div class="expansion-item-icon"><span style="display:flex;color:#555">${ICON_TILE}</span></div><span class="expansion-item-name">${NAME}</span>`;
        const anchor = ['task-buddy-btn', 'mood-stamp-btn', 'heart-letter-btn', 'offline-theater-btn'].map($).find(x => x && x.parentNode), grid = panel.querySelector('.expansion-grid');
        if (anchor) anchor.insertAdjacentElement('afterend', tile);
        else if (grid) grid.appendChild(tile);
        else return;
        tile.addEventListener('click', open);
        tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
        // 面板顺序被用户自定义过时，让新按钮跟在慢慢后面
        try {
            const L = db.expansionLayout;
            if (L && Array.isArray(L.order) && L.order.length && !L.order.includes('that-day-btn')) {
                let i = L.order.indexOf('task-buddy-btn'); if (i < 0) i = L.order.indexOf('mood-stamp-btn');
                if (i >= 0) L.order.splice(i + 1, 0, 'that-day-btn'); else L.order.push('that-day-btn');
            }
        } catch (e) { }
    }
    // 今天已经可以翻开、但还没翻开时，图标右上角冒一个小点（只是提醒，不会自动生成）
    function refreshTile() {
        const b = $('that-day-btn'); if (!b) return;
        let c = null; try { c = getChat(); } catch (e) { }
        const has = !!(c && !recOf(c, todayKey()) && canGen(todayKey()));
        const ic = b.querySelector('.expansion-item-icon'); let dot = b.querySelector('.td-dot');
        if (has && !dot && ic) ic.insertAdjacentHTML('beforeend', '<i class="td-dot"></i>');
        else if (!has && dot) dot.remove();
    }
    function boot() {
        injectTile(); refreshTile();
        if (!window.__tdTimer) window.__tdTimer = setInterval(() => { injectTile(); refreshTile(); }, 2500);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();
})();
