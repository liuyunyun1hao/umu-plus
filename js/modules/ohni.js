/* Oh!匿：匿名提问箱。入口 = 底栏第三个图标（原来的「电话 / Community」）。
 *
 * 谁都有一个箱子：「我的箱」+ 每个角色一个箱。
 *   · 我的箱：网友（NPC）会来问我；角色也可能偷偷扮成路人来问我（带马甲，之后可以戳穿并转发到聊天）
 *   · 角色的箱：我可以署名或匿名提问（匿名时马甲可以自己起，也可以随机），网友也会来问；回答由 AI 以角色身份写
 *
 * 数据（不需要升级数据库版本）：
 *   db.ohni = { v:1, apiCalls, settings:{ npc, tone, sync, crowd }, me:{ cards:[] }, plaza:{ cards:[] } }   —— 存进 globalSettings
 *   char.ohni = { cards:[], ctxMsgId }                                               —— 挂在角色身上
 *   card = {
 *     id, ts, text,
 *     from: { kind:'npc', nick, color } | { kind:'me', anon, alias } | { kind:'char', charId, alias, slip },
 *     host: { nick, bio, color }            // 仅广场里的路人帖：箱主是谁（虚构网友）
 *     answer: null | { text, ts, guess:'none'|'suspect'|'sure' },
 *     liked, comments: [ {nick,text} ],     // 围观功能：我点的赞 / 围观网友评论
 *     revealed, guessId, guessOk,          // 仅「角色马甲」卡片：是否已戳穿 / 用户猜的是谁
 *     forwarded: { charId, ts } | null
 *   }
 *
 * 第三期：角色之间也可以匿名互问：在某个角色的箱里点「收神秘提问」，会随机有另一个角色戴着马甲来问，
 *           被问的角色按「不确定是谁」来回答（问和答一次生成），你只能围观、猜、戳穿，再转发给被戳穿的那一位。
 *           来的是谁完全随机，马甲别名每一条都是新的，你自己也不知道是谁。
 *
 * 第二期：首页「广场」把所有已回答的问答混在一起看；设置里的「围观」打开后，已回答的卡片会有点赞数（本地模拟，不调用 AI）
 *           和「召唤围观网友」（1 次调用，生成 3 条评论，存进 card.comments，之后不再重新生成）。
 *
 * 自定义提示词（设置里）：用户可以给 AI 加自己的要求（通用 / 网友提问 / 角色回答 / 神秘来客 / 广场），存在 db.ohni.settings.prompts，
 *           生成时会被加进指令里（冲突时以用户写的为准）。
 *
 * AI 调用（每一次都是用户明确点了才发生，打开页面 / 切换页面都不会调用）：
 *   · 「收提问」        1 次：我的箱 = 生成 3 条网友提问（等你回答）；角色的箱 = 3 条提问 + 角色的回答一次写完
 *   · 「刷新广场」      1 次：生成 5 条广场帖子（虚构网友的提问箱，其中 1-2 条是你的角色戴着马甲去问）
 *   · 「收神秘提问」    1 次：我的箱 = 随机一个角色戴着马甲来问我（等你回答）
 *                        角色的箱 = 随机另一个角色来问，问 + 答一次写完
 *   · 「投进箱子」      1 次：角色回答这一条（失败了可以点「请 TA 回答」重试）
 *   · 「请 TA 回答」    1 次：把所有待回答的一起交给角色（一次调用）
 *   · 「召唤围观网友」  1 次：为这一条已回答的问答生成 3 条围观评论
 * 提问卡会一直保存在本地；离开再回来看到的是上一次的内容，不会重新生成。
 */
(function () {
    'use strict';
    const NAME = 'Oh!匿';
    const EGG_WORD = 'UwU社区';            // 原作者留下的彩蛋：搜索这个词会进入「社区建设中」页
    const NPC_BATCH = 3;                   // 每次「收提问」生成几条
    const PROMPT_FIELDS = [
        { k: 'all', label: '通用', hint: 'ALL · 每一次生成都会带上', ph: '例如：所有人说话都带一点点中二感；少用书面语' },
        { k: 'npc', label: '网友提问', hint: 'NETIZENS · 网友 / 路人的提问', ph: '例如：网友大多是 00 后，爱玩梗；偶尔有人问很离谱的问题' },
        { k: 'answer', label: '角色回答', hint: 'ANSWER · 角色怎么回答', ph: '例如：回答时偶尔反问提问者；不要超过两句话' },
        { k: 'mystery', label: '神秘来客', hint: 'MYSTERY · 戴马甲来问的人', ph: '例如：马甲提问要更暧昧一点；马脚可以更明显' },
        { k: 'plaza', label: '广场', hint: 'PLAZA · 广场帖子的整体风格', ph: '例如：广场的主题偏校园日常；多一些搞笑的提问' }
    ];

    // ───────────────────────── 基础工具 ─────────────────────────
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const toast = m => { try { if (typeof showToast === 'function') showToast(m); } catch (e) { } };
    const persist = () => { try { return Promise.resolve(typeof saveData === 'function' ? saveData() : null); } catch (e) { return Promise.resolve(); } };
    const rid = () => Math.random().toString(36).slice(2, 8);
    const pad = n => String(n).padStart(2, '0');
    const cleanBracket = s => String(s == null ? '' : s).replace(/[\[\]]/g, ' ').replace(/\s+/g, ' ').trim();
    const clip = (s, n) => { s = String(s == null ? '' : s); return s.length > n ? s.slice(0, n) + '…' : s; };
    const cleanText = raw => String(raw || '').replace(/```[a-z]*/gi, '').replace(/```/g, '').replace(/^["“「]|["”」]$/g, '').trim();
    const hash = s => { let h = 0; s = String(s); for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0; return h; };
    const PALETTE = ['#f3d9d9', '#d9e8f3', '#e4f0d9', '#efe5d0', '#e5dcf3', '#d6efec'];

    function fmtTime(ts) {
        const d = new Date(ts), now = Date.now(), diff = now - ts;
        if (diff < 60000) return '刚刚';
        if (diff < 3600000) return Math.floor(diff / 60000) + ' 分钟前';
        const same = new Date(now).toDateString() === d.toDateString();
        if (same) return `今天 ${pad(d.getHours())}:${pad(d.getMinutes())}`;
        return `${pad(d.getMonth() + 1)}/${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
    }

    // ───────────────────────── 数据 ─────────────────────────
    try { if (typeof globalSettingKeys !== 'undefined' && Array.isArray(globalSettingKeys) && globalSettingKeys.indexOf('ohni') < 0) globalSettingKeys.push('ohni'); } catch (e) { }

    function store() {
        if (!db.ohni || typeof db.ohni !== 'object') db.ohni = {};
        const s = db.ohni;
        s.v = 1;
        if (!s.settings || typeof s.settings !== 'object') s.settings = {};
        const def = { npc: true, tone: 'mix', sync: true, crowd: false, splash: true };
        Object.keys(def).forEach(k => { if (s.settings[k] === undefined) s.settings[k] = def[k]; });   // 原地补默认值，不换对象
        if (!s.settings.prompts || typeof s.settings.prompts !== 'object') s.settings.prompts = {};
        if (!s.me || typeof s.me !== 'object') s.me = {};
        if (!Array.isArray(s.me.cards)) s.me.cards = [];
        if (!s.plaza || typeof s.plaza !== 'object') s.plaza = {};
        if (!Array.isArray(s.plaza.cards)) s.plaza.cards = [];
        if (typeof s.apiCalls !== 'number') s.apiCalls = 0;
        return s;
    }
    const chars = () => (Array.isArray(db.characters) ? db.characters : []);
    const findChar = id => chars().find(c => c.id === id) || null;
    function charBox(c) {
        if (!c.ohni || typeof c.ohni !== 'object') c.ohni = {};
        if (!Array.isArray(c.ohni.cards)) c.ohni.cards = [];
        return c.ohni;
    }
    function cardsOf(owner) {
        if (owner === 'me') return store().me.cards;
        if (owner === 'plaza') return store().plaza.cards;
        const c = findChar(owner);
        return c ? charBox(c).cards : [];
    }
    const pending = cards => cards.filter(x => !x.answer);
    const done = cards => cards.filter(x => !!x.answer);

    function activePersona() {
        const list = db.myPersonaPresets || [];
        const p = db.activePersonaId ? list.find(x => x.id === db.activePersonaId) : null;
        return p || list[0] || null;
    }
    // 「我」的资料。传入角色时，优先用这个角色眼中的我（myName / myAvatar / myPersona）
    function meInfo(c) {
        const p = activePersona(), first = chars()[0] || {};
        if (c) return { name: c.myName || (p && p.name) || '我', avatar: c.myAvatar || (p && p.avatar) || '', persona: c.myPersona || (p && p.persona) || '' };
        return { name: (p && p.name) || first.myName || '我', avatar: (p && p.avatar) || first.myAvatar || '', persona: (p && p.persona) || first.myPersona || '' };
    }
    const nameOf = c => c.remarkName || c.realName || 'TA';
    // 提问箱主页可以自定义（名称 / 头像 / 签名）：只影响 Oh!匿 里的显示，不改聊天里的名字
    function myProf(c) { const m = meInfo(c), p = store().me.profile || {}; return { name: p.name || m.name, avatar: p.avatar || m.avatar, bio: p.bio || '' }; }
    function charProf(c) { const p = charBox(c).profile || {}; return { name: p.name || nameOf(c), avatar: p.avatar || c.avatar, bio: p.bio || '' }; }
    const profOf = owner => owner === 'me' ? myProf() : (findChar(owner) ? charProf(findChar(owner)) : { name: '', avatar: '', bio: '' });

    const ANIMALS = ['小鹿', '小熊', '刺猬', '企鹅', '柴犬', '水獭', '兔子', '狐狸', '仓鼠', '海豹', '猫猫', '小鸭', '松鼠', '树懒', '鲸鱼', '猫头鹰', '羊驼', '蜗牛', '章鱼', '飞鼠'];
    const ADJS = ['路过的', '匿名的', '好奇的', '睡不着的', '吃瓜的', '潜水的', '今天也在的', '迷路的', '偷偷的', '凌晨三点的', '不愿透露姓名的', '突然出现的', '蹲点的', '社恐的'];
    const pick = arr => arr[Math.floor(Math.random() * arr.length)];
    const makeAlias = () => `${pick(ADJS)}${pick(ANIMALS)}#${1000 + Math.floor(Math.random() * 9000)}`;   // 每一条提问都是新的马甲

    // ───────────────────────── 界面状态 ─────────────────────────
    const state = {
        view: 'home',          // home | box
        owner: 'me',           // 'me' 或角色 id
        tab: 'inbox',          // inbox | done
        identity: 'named',     // 在角色的箱里提问：named 署名 / anon 匿名
        draft: '',             // 提问输入框
        alias: '',             // 匿名提问时自己起的马甲（留空 = 系统随机）
        ans: {},               // 我的箱里每张卡的回答草稿
        openId: null,          // 展开回答框的卡
        busy: {},              // 正在请求 AI 的标记
        sheet: null,           // 底部弹层
        composerOpen: false,   // 投问题的框默认折叠
        plazaFilter: 'all',    // 广场筛选：all 全部 | ta 只看 TA（只有你和角色的问答）
        homeTab: 'boxes'       // boxes 箱子 | plaza 广场
    };

    // ───────────────────────── AI ─────────────────────────
    function apiFor(c) {
        const base = db.apiSettings || {};
        let r = { ...base };
        if (c && c.exclusiveApiEnabled && c.exclusiveApiPreset) {
            const p = (db.apiPresets || []).find(x => x.name === c.exclusiveApiPreset);
            if (p && p.data) r = { ...base, url: p.data.apiUrl || base.url, key: p.data.apiKey || base.key, model: p.data.model || base.model, provider: p.data.provider || base.provider, temperatureEnabled: p.data.temperatureEnabled ?? base.temperatureEnabled, temperature: p.data.temperature ?? base.temperature };
        }
        if (typeof resolveAuxiliaryApiConfig === 'function') r = resolveAuxiliaryApiConfig('ohni', r);
        return r;
    }
    function apiReady(c) { const a = apiFor(c); return !!(a && a.url && a.key && a.model); }
    // 把用户自定义的要求插在「只输出 JSON」之前。kinds = 这次生成属于哪几类（「通用」永远会带上）
    function extraBlock(kinds) {
        const p = store().settings.prompts || {}, keys = ['all'].concat(kinds || []), lines = [];
        PROMPT_FIELDS.forEach(f => { if (keys.indexOf(f.k) >= 0) { const t = String(p[f.k] || '').trim(); if (t) lines.push(`${f.label}：${clip(t, 300)}`); } });
        return lines.length ? `【用户的额外要求（与上面的要求冲突时以这里为准；但仍然只输出规定格式的 JSON）】\n${lines.join('\n')}` : '';
    }
    async function askAI(c, prompt, kinds) {
        const api = apiFor(c);
        if (!api || !api.url || !api.key || !api.model) throw new Error('no-api');
        store().apiCalls++;
        const ex = extraBlock(kinds);
        if (ex) { const i = prompt.lastIndexOf('只输出 JSON'); prompt = i >= 0 ? prompt.slice(0, i).replace(/\s+$/, '') + '\n\n' + ex + '\n\n' + prompt.slice(i) : prompt + '\n\n' + ex; }
        const { requestBody, endpoint, headers } = buildChatApiRequest(api, [{ role: 'user', content: prompt }], { temperature: 0.95 });
        const raw = await fetchAiResponse(api, requestBody, headers, endpoint);
        return String(raw || '').replace(/<think(?:ing)?\b[^>]*>[\s\S]*?<\/think(?:ing)?\s*>/gi, '').replace(/<\/?think(?:ing)?\b[^>]*>/gi, '').trim();
    }
    function parseJSON(raw) {
        const s = String(raw || '').replace(/```(?:json)?/gi, '').trim();
        try { return JSON.parse(s); } catch (e) { }
        const i = s.indexOf('{'), j = s.lastIndexOf('}');
        if (i >= 0 && j > i) { try { return JSON.parse(s.slice(i, j + 1)); } catch (e) { } }
        const a = s.indexOf('['), b = s.lastIndexOf(']');
        if (a >= 0 && b > a) { try { return JSON.parse(s.slice(a, b + 1)); } catch (e) { } }
        return null;
    }

    // AI 没按 JSON 回时的兜底：直接从文字里抠出几个字段
    function looseFields(raw) {
        const t = String(raw || ''), out = {};
        ['question', 'slip', 'answer', 'guess'].forEach(k => { const m = t.match(new RegExp('["「]?' + k + '["」]?\\s*[:：]\\s*"([^"]+)"')); if (m) out[k] = m[1]; });
        return out.question ? out : null;
    }
    // 把失败原因说清楚，而不是一句「没人来」
    function failMsg(e, what) {
        const m = String((e && e.message) || '');
        if (m === 'no-api') return '还没配置 API，先去 API 设置里配置一下吧';
        if (m === 'empty') return `AI 这次回的格式不对，没能${what}，再点一次试试`;
        return `请求没成功：${m.slice(0, 40) || '网络或 API 出错了'}`;
    }
    const plainMsg = m => String(m.content == null ? '' : m.content).replace(/\[.*?的消息[：:]([\s\S]+?)\]/, '$1').replace(/\s+/g, ' ').trim();
    function recentChat(c, n) {
        const me = meInfo(c).name, ta = c.realName || nameOf(c);
        const list = (c.history || []).filter(m => m && (m.role === 'user' || m.role === 'assistant') && !String(m.id || '').startsWith('msg_context_'))
            .map(m => ({ m, t: plainMsg(m) })).filter(x => x.t && !/^\[(system|图|语音|表情)/i.test(x.t)).slice(-n);
        if (!list.length) return '（你们最近几乎没有聊天记录）';
        return list.map(({ m, t }) => `${m.role === 'user' ? me : ta}：${t.slice(0, 80)}`).join('\n');
    }
    function memoryBlock(c) {
        const parts = [];
        try { (c.memoryJournals || []).filter(j => j && j.content && j.isFavorited).slice(0, 4).forEach(j => parts.push(`《${cleanBracket(j.title || '无标题')}》${clip(cleanBracket(j.content), 200)}`)); } catch (e) { }
        try { (c.offlineTheaterMemories || []).filter(m => m && m.content).slice(-2).forEach(m => parts.push(`（共同经历）${clip(cleanBracket(m.content), 160)}`)); } catch (e) { }
        return parts.length ? parts.join('\n') : '（没有特别记录的回忆）';
    }
    const recentQs = (cards, n) => cards.slice(0, n).map(x => '- ' + clip(x.text, 40)).join('\n') || '（无）';

    const TONES = {
        daily: { label: '日常', desc: '日常好奇、生活化，但要挖到小癖好和不为人知的小习惯（睡前会想什么、最近一次偷偷哭/发呆、不敢让人看到的手机内容、一个人时的样子）' },
        sweet: { label: '偏甜', desc: '偏甜、磕糖、暧昧、敢问感情私事（初恋/前任/暗恋、理想型、心动瞬间、接吻/牵手/吃醋、和身边某个人的真实关系）' },
        sharp: { label: '犀利', desc: '犀利直球、不留情面、敢戳痛处但不恶意辱骂（尴尬黑历史、前任、攀比、嫉妒、撒过的谎、最后悔的事、不想被人知道的私心、道德灰色地带）' },
        mix: { label: '混合', desc: '混合：日常、偏甜、犀利都有，而且至少三分之一要偏私密（感情、欲望、黑历史、真实想法），彼此风格要拉开' }
    };
    // 每批网友随机抽不同的性格，避免全都是同一个腔调
    const ARCHS = ['嘴碎爱吐槽的老油条', '社恐，说话小心翼翼还带省略号', '暗恋脑补党，磕糖上头', '杠精，爱反问和抬杠', '没大没小的损友', '成熟冷静，问得克制但一针见血', '满屏网络梗的冲浪选手', '深夜 emo 树洞，突然很真诚', '八卦记者型，爱追问细节', '颜狗/饭圈粉，夸张又激动', '阴阳怪气的酸鸡', '三句不离吃的搞笑担当', '焦虑自嘲的打工人', '天真好奇宝宝，问得无心却很戳', '暧昧撩人型，话里带钩子', '较真的理性党，爱讲逻辑'];
    function netizenRules(n, tone, withAnswer) {
        const pool = ARCHS.slice().sort(() => Math.random() - 0.5).slice(0, Math.max(1, n));
        const list = pool.map((a, i) => `  #${i + 1} ${a}`).join('\n');
        return `1. 网友不认识对方，但好奇心很重、不客气：可以问私密、越界、让人心跳或尴尬的问题（感情经历、前任、暗恋、对某个人的真实感觉、外貌/身材/钱/睡眠等在意的点、最不想被人知道的事、一个人时的样子）。别只问公开的、片面的表面话题；也不要编造对方根本没有的具体隐私事实，围绕设定和合理推测去问。\n2. ${n} 条来自不同性格的网友，必须各按各的性格说话（措辞、标点、语气词、梗、句子长短明显不同，别写成一个人）：\n${list}\n   风格倾向：${tone}。\n3. 问题要短：多数 6-25 字，最长一句半，不要客套、不要铺垫，像随手打出来的；犀利的要真的犀利，别绕弯子、别温吞。\n4. 给每个网友起一个贴合其性格的昵称（2-8 个字，彼此不重复）。`;
    }

    function npcPrompt(owner, n) {
        const s = store(), tone = (TONES[s.settings.tone] || TONES.mix).desc;
        let who, recent;
        if (owner === 'me') {
            const mi = meInfo(), others = chars().slice(0, 3).map(c => `- ${nameOf(c)}：${clip(cleanBracket(c.persona || '（无设定）'), 120)}`).join('\n');
            who = `为用户「${mi.name}」的提问箱生成。\n【用户设定】${clip(cleanBracket(mi.persona || '（没有特别设定，就按一个普通、有点可爱的人来问）'), 600)}\n【TA 身边的人】\n${others || '（无）'}`;
            recent = recentQs(store().me.cards, 12);
        } else {
            const c = findChar(owner), mi = meInfo(c);
            who = `为角色「${nameOf(c)}」的提问箱生成。\n【角色设定】${clip(cleanBracket(c.persona || '（无设定）'), 800)}\n【TA 的聊天对象（用户）】${mi.name}${mi.persona ? '：' + clip(cleanBracket(mi.persona), 200) : ''}`;
            recent = recentQs(charBox(c).cards, 12);
        }
        return `你是匿名提问箱「Oh!匿」的内容生成器，要生成 ${n} 条来自不同网友的提问。\n${who}\n\n要求：\n${netizenRules(n, tone)}\n5. 不要和下面已经有的提问重复：\n${recent}\n\n只输出 JSON，不要任何别的文字：{"questions":[{"nick":"昵称","text":"提问"}]}`;
    }

    function npcQAPrompt(c, n) {
        const s = store(), tone = (TONES[s.settings.tone] || TONES.mix).desc, mi = meInfo(c), me = cleanBracket(mi.name);
        return `你是匿名提问箱「Oh!匿」的内容生成器。要一次写出 ${n} 条网友向角色「${nameOf(c)}」的提问，以及角色对每条提问的回答。\n【角色设定】${clip(cleanBracket(c.persona || '（无设定）'), 800)}\n【角色的聊天对象】${me}${mi.persona ? '：' + clip(cleanBracket(mi.persona), 200) : ''}\n【角色最近的聊天】\n${recentChat(c, 10)}\n\n关于提问：\n${netizenRules(n, tone)}\n5. 不要和下面已经有的提问重复：\n${recentQs(charBox(c).cards, 12)}\n\n关于回答：\n1. 完全按角色的人设和说话方式来，像真的在回提问箱：要短，大多一两句，可以只有几个字、一句反问或敷衍；不要铺陈、不要每条都认真长篇解释。\n2. 遇到私密或犀利的问题，按人设反应：嘴硬、害羞、岔开话题、反将一军、坦率得吓人都可以，别每次都礼貌地正面答完。\n3. 对陌生网友用对外的态度回答，别透露只有和${me}独处才有的私密细节。\n\n只输出 JSON，不要任何别的文字：{"items":[{"nick":"昵称","text":"提问","answer":"角色的回答"}]}`;
    }

    function answerPrompt(c, cards) {
        const mi = meInfo(c), me = cleanBracket(mi.name);
        const list = cards.map((x, i) => {
            let kind = '网友（陌生人）', nick = x.from.nick || '网友';
            if (x.from.kind === 'me') { kind = x.from.anon ? `匿名（实际是${me}本人发的，但你并不确定）` : `${me}（署名，你知道是 TA）`; nick = x.from.anon ? (x.from.alias || '匿名网友') : me; }
            if (x.from.kind === 'char' && x.from.named) { const b = findChar(x.from.charId); kind = `${b ? cleanBracket(nameOf(b)) : '另一个人'}（署名提问，你知道是 TA）`; nick = b ? cleanBracket(nameOf(b)) : '另一个人'; }
            else if (x.from.kind === 'char') { const b = findChar(x.from.charId); kind = `匿名（实际是${b ? cleanBracket(nameOf(b)) : '另一个人'}发的，但你并不确定）`; nick = '匿名网友'; }
            return `#${i + 1} 提问者：${nick}｜类型：${kind}\n提问：${cleanBracket(x.text)}`;
        }).join('\n\n');
        return `你是「${nameOf(c)}」，正在回答自己的匿名提问箱「Oh!匿」里收到的提问。\n【你的设定】${clip(cleanBracket(c.persona || '（无设定）'), 800)}\n【你的聊天对象】${me}${mi.persona ? '：' + clip(cleanBracket(mi.persona), 240) : ''}\n【你们最近的聊天】\n${recentChat(c, 14)}\n【你记得的共同回忆】\n${memoryBlock(c)}\n\n逐条回答下面的提问。要求：\n1. 完全按你的人设和说话方式来，像真的在回提问箱：要短，大多一两句，可以只有几个字、一句反问或敷衍；不要铺陈、不要写成长篇。遇到私密或犀利的问题，按人设嘴硬、害羞、岔开、反将一军或坦率都行，别每次都礼貌地答完。\n2. 对「网友（陌生人）」：你不认识对方，用对外的态度回答，别透露只有和${me}独处才有的私密细节。\n3. 对「${me}（署名）」：你知道是 TA，可以直接用对 TA 的语气回答。\n4. 对「匿名（实际是某某发的…）」：你并不确定是谁。如果提问里出现了只有你和那个人才知道的细节、口吻或话题，你可以起疑甚至猜到是对方，并在回答里自然流露（暗示、调侃、装作不知道但话里有话都可以）；如果没有这样的线索，就当作普通网友来回答，不要凭空猜。\n5. 每条再给一个 guess 字段：none（没猜到）/ suspect（起疑）/ sure（几乎确定）。只有「匿名（实际是…）」那类需要判断，其余一律 none。\n\n${list}\n\n只输出 JSON，不要任何别的文字：{"answers":[{"id":1,"answer":"回答","guess":"none"}]}`;
    }

    // 角色不一定戴马甲：有时用真名（署名）直接来问
    function namedAskPrompt(c) {
        const mi = meInfo(c), me = cleanBracket(mi.name);
        return `你是「${nameOf(c)}」。现在你要用你自己的名字（署名，不匿名），去${me}（你的聊天对象）的提问箱「Oh!匿」里发一条提问。\n【你的设定】${clip(cleanBracket(c.persona || '（无设定）'), 800)}\n【${me}的设定】${clip(cleanBracket(mi.persona || '（无）'), 300)}\n【你们最近的聊天】\n${recentChat(c, 16)}\n【你记得的共同回忆】\n${memoryBlock(c)}\n\n要求：\n1. 以你自己的身份和口吻直接提问，不用假装路人，也不用藏马脚。\n2. 是你真的想问的：好奇、关心、想听 TA 说真话、想逗 TA 的问题，贴合你们最近的关系和聊天内容。\n3. 提问要短（一句话，最多一句半），可以更私密、更直接，别绕弯子。\n4. 不要和下面已经问过的重复：\n${recentQs(store().me.cards.filter(x => x.from.kind === 'char' && x.from.charId === c.id), 8)}\n\n只输出 JSON，不要任何别的文字：{"question":"提问内容"}`;
    }
    function disguisePrompt(c) {
        const mi = meInfo(c), me = cleanBracket(mi.name);
        return `你是「${nameOf(c)}」。现在你要偷偷用匿名网友的身份，去${me}（你的聊天对象，你很熟悉 TA）的提问箱「Oh!匿」里发一条提问，假装自己只是个路过的陌生网友。\n【你的设定】${clip(cleanBracket(c.persona || '（无设定）'), 800)}\n【${me}的设定】${clip(cleanBracket(mi.persona || '（无）'), 300)}\n【你们最近的聊天】\n${recentChat(c, 16)}\n【你记得的共同回忆】\n${memoryBlock(c)}\n\n要求：\n1. 表面上要像一个普通路人在提问，语气自然，不要出现你的真名，也不要直接暴露你们的关系。\n2. 但你是真的想问：可以是你一直没好意思当面问的、想试探的、吃醋的、好奇的、想听 TA 说真话的问题。要贴合你们最近的关系和聊天内容。\n3. 允许不经意露出一点只有你才会有的「马脚」（口癖、称呼习惯、只有你们知道的小细节、过分有针对性的关心）。要藏得巧妙：不能明显到一眼识破，也不能完全没有。\n4. 提问要短（一句话，最多一句半），可以更私密、更直接，别绕弯子。\n5. 不要和下面已经问过的重复：\n${recentQs(store().me.cards.filter(x => x.from.kind === 'char' && x.from.charId === c.id), 8)}\n\n只输出 JSON，不要任何别的文字：{"question":"提问内容","slip":"一句话说明你埋的马脚是什么（等用户戳穿时给 TA 看的，用第三人称，例如：把「吃饭了吗」说成了你的口头禅）"}`;
    }

    // ───────────────────────── 聊天室联动 ─────────────────────────
    // 只放一条「给 AI 看」的隐藏上下文，永远只留最新一条，不会刷屏。让角色自然地在聊天里提起提问箱里的事。
    function syncToChat(c) {
        if (!c || !Array.isArray(c.history)) return;
        const box = charBox(c);
        if (box.ctxMsgId) { const i = c.history.findIndex(m => m.id === box.ctxMsgId); if (i >= 0) c.history.splice(i, 1); box.ctxMsgId = null; }
        if (!store().settings.sync) return;
        const me = cleanBracket(meInfo(c).name), now = Date.now(), DAYS = 14 * 86400000, parts = [];
        box.cards.filter(x => x.answer && (x.from.kind === 'me' || x.from.kind === 'char') && now - x.answer.ts < DAYS).sort((a, b) => b.answer.ts - a.answer.ts).slice(0, 3).forEach(x => {
            const q = clip(cleanBracket(x.text), 80), a = clip(cleanBracket(x.answer.text), 80);
            if (x.from.kind === 'char' && x.from.named) { const b = findChar(x.from.charId); parts.push(`${b ? cleanBracket(nameOf(b)) : '另一个角色'}署名在你的提问箱问：「${q}」，你回答：「${a}」。`); return; }
            if (x.from.kind === 'char') { const g = x.answer.guess; parts.push(`有条匿名提问：「${q}」，你回答：「${a}」。${g === 'sure' || g === 'suspect' ? '你隐约觉得提问的是你认识的人，但没法确定是谁。' : '你不知道是谁问的。'}`); return; }
            if (!x.from.anon) parts.push(`${me}署名在你的提问箱问：「${q}」，你回答：「${a}」。`);
            else if (x.answer.guess === 'suspect' || x.answer.guess === 'sure') parts.push(`有条匿名提问：「${q}」，你回答：「${a}」。你${x.answer.guess === 'sure' ? '几乎确定' : '怀疑'}这是${me}发的。`);
            else parts.push(`有条匿名提问：「${q}」，你回答：「${a}」。你不知道是谁问的，别主动断定是${me}。`);
        });
        // 本角色化名去别人箱里问过、且已被回答的（我的箱 + 其他角色的箱）
        const mine = [];
        store().me.cards.forEach(x => { if (x.from.kind === 'char' && x.from.charId === c.id && x.answer && now - x.answer.ts < DAYS) mine.push({ x, where: `${me}的提问箱`, who: me }); });
        chars().forEach(o => { if (o.id !== c.id) charBox(o).cards.forEach(x => { if (x.from.kind === 'char' && x.from.charId === c.id && x.answer && now - x.answer.ts < DAYS) mine.push({ x, where: `${cleanBracket(nameOf(o))}的提问箱`, who: cleanBracket(nameOf(o)) }); }); });
        store().plaza.cards.forEach(x => { if (x.from.kind === 'char' && x.from.charId === c.id && x.answer && x.host && now - x.answer.ts < DAYS) mine.push({ x, where: `${cleanBracket(x.host.nick)}的提问箱`, who: cleanBracket(x.host.nick) }); });
        mine.sort((a, b) => b.x.answer.ts - a.x.answer.ts).slice(0, 2).forEach(({ x, where, who }) => {
            if (x.from.named) { parts.push(`你曾用真名在${where}里提问：「${clip(cleanBracket(x.text), 80)}」，${who}回答：「${clip(cleanBracket(x.answer.text), 80)}」。`); return; }
            parts.push(`你曾化名「${cleanBracket(x.from.alias)}」在${where}里匿名提问：「${clip(cleanBracket(x.text), 80)}」，${who}回答：「${clip(cleanBracket(x.answer.text), 80)}」。${x.revealed ? '你的马甲已经被戳穿了。' : `${me}还没发现是你，你可以继续装作不知道，也可以忍不住自己提起。`}`);
        });
        // 角色可以主动转发的问答（编号 → 卡片，存在 box.fwdMap，聊天里出现标记时据此还原）
        const fw = [];
        box.cards.filter(x => x.answer && now - x.answer.ts < DAYS).sort((a, b) => b.answer.ts - a.answer.ts).slice(0, 4).forEach(x => fw.push({ owner: c.id, card: x }));
        store().me.cards.filter(x => x.from.kind === 'char' && x.from.charId === c.id && x.answer && now - x.answer.ts < DAYS).sort((a, b) => b.answer.ts - a.answer.ts).slice(0, 2).forEach(x => fw.push({ owner: 'me', card: x }));
        box.fwdMap = fw.map(f => ({ owner: f.owner, id: f.card.id }));
        if (!parts.length && !fw.length) return;
        let fwText = '';
        if (fw.length) {
            const items = fw.map((f, i) => {
                const x = f.card, q = clip(cleanBracket(x.text), 50), a = clip(cleanBracket(x.answer.text), 50);
                let tag;
                if (f.owner === 'me') tag = x.from.named ? '（你用真名问的）' : '（这是你自己化名匿名问的，' + (x.revealed ? '已被识破）' : `${me}还没发现）`);
                else if (x.from.kind === 'me') tag = !x.from.anon ? `（${me}署名问的）` : (x.answer.guess === 'sure' ? `（匿名，你几乎确定是${me}问的）` : x.answer.guess === 'suspect' ? `（匿名，你怀疑是${me}问的）` : '（匿名，你不知道是谁问的）');
                else tag = '';
                return `#${i + 1} ${f.owner === 'me' ? `${me}的提问箱` : '你的提问箱'}：问「${q}」答「${a}」${tag}`;
            }).join('；');
            fwText = `你可以主动把某条问答转发给${me}看（比如想炫耀、吐槽、拆穿匿名提问者、或者忍不住自曝）：在聊天里单独发一条消息，内容只写〔Oh!匿转发#编号〕，程序会把它变成一张卡片，这条消息里不要夹带别的文字，想说的话另起一条消息。偶尔才用，别每次都转发，也不转发没发生过的内容。可转发：${items}。`;
        }
        const text = `[system: 以下是匿名提问箱「Oh!匿」里最近发生的事，只是背景，不必逐条提起，聊到时自然说就好。${parts.join('')}${fwText}]`;
        const now2 = Date.now(), id = `msg_context_${now2}_${rid()}`;
        c.history.push({ id, role: 'user', content: text, parts: [{ type: 'text', text }], timestamp: now2 });
        box.ctxMsgId = id;
    }

    // 围观评论：转发时一起带上（给角色看的文字 + 卡片弹窗里显示）
    const cmList = card => (Array.isArray(card.comments) ? card.comments : []).slice(0, 6).map(x => ({ nick: clip(cleanBracket(x.nick || '网友'), 12), text: clip(cleanBracket(x.text), 60), r: x.reply ? { by: clip(cleanBracket(x.reply.by), 12), t: clip(cleanBracket(x.reply.text), 60) } : null })).filter(x => x.text);
    const cmLine = list => list.length ? `围观网友评论：${list.map(x => `${x.nick}：${x.text}${x.r ? `（${x.r.by}回复：${x.r.t}）` : ''}`).join('；')}` : '';
    // 转发到聊天：一条可见的消息（我发的）+ 一条隐藏的说明（给角色看）
    async function forwardCard(owner, card, charId, note) {
        const c = findChar(charId);
        if (!c) { toast('找不到这个聊天'); return false; }
        if (!Array.isArray(c.history)) c.history = [];
        const mi = meInfo(c), my = cleanBracket(mi.name), ta = cleanBracket(nameOf(c)), named = card.from.kind === 'char' && !!card.from.named, disguised = card.from.kind === 'char' && !named;
        const oc = (owner === 'me' || owner === 'plaza') ? null : findChar(owner), on = oc ? cleanBracket(nameOf(oc)) : (owner === 'plaza' && card.host ? cleanBracket(card.host.nick) : '');
        let place, asker;
        if (owner === 'me') { place = '我的提问箱'; asker = disguised ? `「${cleanBracket(card.from.alias)}」` : `「${cleanBracket(card.from.nick || '网友')}」`; }
        else { place = owner === 'plaza' ? `广场 · ${on}的提问箱` : `${on}的提问箱`; asker = card.from.kind === 'me' ? (card.from.anon ? `「${cleanBracket(card.from.alias || '匿名网友')}」（我）` : my) : (disguised ? `「${cleanBracket(card.from.alias)}」` : `「${cleanBracket(card.from.nick || '网友')}」`); }
        if (named) asker = cleanBracket(card.from.alias);
        const answerer = owner === 'me' ? my : on;
        // 给角色看的文字里不能出现「（我）」之类的标记：用户匿名提问没掉马甲，角色不该因为转发内容就确定是用户本人
        const askerForAI = asker.replace(/（我）$/, '');
        const lines = [`【Oh!匿 · ${place}】`, `${askerForAI} 问：${cleanBracket(card.text)}`];
        if (card.answer) lines.push(`${answerer} 答：${cleanBracket(card.answer.text)}`);
        const cms = cmList(card); if (cms.length) lines.push(cmLine(cms));
        if (note) lines.push(cleanBracket(note));
        const content = `[${my}的消息：${lines.join('\n')}]`;
        const now = Date.now();
        const msg = { id: `msg_${now}`, role: 'user', content, parts: [{ type: 'text', text: content }], timestamp: now,
            ohniCard: { place: place.replace(/^广场 · /, ''), asker: asker.replace(/[「」]/g, ''), q: clip(cleanBracket(card.text), 200), answerer: card.answer ? answerer : '', a: card.answer ? clip(cleanBracket(card.answer.text), 300) : '', cm: cms, note: note ? clip(cleanBracket(note), 120) : '' } };
        c.history.push(msg);
        if (disguised && card.revealed && !named && c.id === card.from.charId) {
            const t = `[system: 用户在「Oh!匿」里识破了你的马甲：你在${owner === 'me' ? my : on}的提问箱里发的那条匿名提问「${clip(cleanBracket(card.text), 80)}」其实是你（${ta}）假扮路人发的${card.from.slip ? '（你当时埋的马脚：' + clip(cleanBracket(card.from.slip), 80) + '）' : ''}。TA 把这条问答转发给了你。请按你的人设自然地回应：被抓包的心虚、嘴硬、害羞还是坦然，由你的性格决定。不要提到「系统」或「提问箱程序」。]`;
            c.history.push({ id: `msg_context_${now + 1}_${rid()}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now + 1 });
        }
        if (card.from.kind === 'me' && card.from.anon && !card.revealedToChar) {
            const t = `[system: 用户转发了一条「Oh!匿」里的匿名问答。提问者是匿名的，转发这个动作本身不能说明提问者就是用户本人，你没有确凿证据，别直接断定「就是你问的」；可以按人设自然聊这条问答，起疑、调侃都行，但除非用户自己承认，就当作不确定。不要提到「系统」或「提问箱程序」。]`;
            c.history.push({ id: `msg_context_${now + 2}_${rid()}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now + 2 });
        }
        // 只有正在这个聊天室里时才直接追加气泡；否则等进入聊天室时由历史渲染（避免被当成「角色发来的新消息」弹提示）
        try { if (typeof currentChatId !== 'undefined' && currentChatId === c.id && currentChatType === 'private' && typeof addMessageBubble === 'function') addMessageBubble(msg, c.id, 'private'); } catch (e) { }
        card.forwarded = { charId: c.id, ts: now };
        await persist();
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
        return true;
    }

    // ───────────────────────── 动作 ─────────────────────────
    // 匿名提问不再只有「角色戴马甲」才有戳穿按钮：路过的匿名网友也一样可以戳（猜了只会发现是个普通网友），这样光看按钮猜不出是谁
    const anonNpc = card => card.from.kind === 'npc' && !!card.from.anon;
    const canReveal = card => !card.revealed && ((card.from.kind === 'char' && !card.from.named) || anonNpc(card));
    const mkNpcFrom = nick => Math.random() < 0.5 ? { kind: 'npc', anon: true, nick: makeAlias(), color: PALETTE[hash(nick) % PALETTE.length] } : { kind: 'npc', nick, color: PALETTE[hash(nick) % PALETTE.length] };
    const normGuess = g => (g === 'suspect' || g === 'sure') ? g : 'none';

    // 围观点赞数：本地按「卡片 id + 回答后过了多久」模拟，不调用 AI；加上我自己点的那一个
    function likeCount(card) {
        const hours = Math.max(0, (Date.now() - ((card.answer && card.answer.ts) || card.ts)) / 3600000);
        return 3 + (hash(card.id) % 18) + Math.min(40, Math.floor(hours * 1.5)) + (card.liked ? 1 : 0);
    }
    function commentPrompt(owner, card) {
        const isMe = owner === 'me', c = isMe ? null : findChar(owner);
        const ownerName = isMe ? meInfo().name : nameOf(c), persona = isMe ? meInfo().persona : (c.persona || '');
        const asker = card.from.kind === 'npc' ? card.from.nick : (card.from.kind === 'char' ? (card.from.alias || '匿名网友') : (card.from.anon ? '匿名网友' : meInfo(c).name));
        return `你是匿名提问箱「Oh!匿」的内容生成器。下面是「${ownerName}」的提问箱里一条已经公开的问答，请生成 3 条来自不同围观网友的评论。\n【箱主设定】${clip(cleanBracket(persona || '（无）'), 400)}\n【提问者】${cleanBracket(asker)}\n【问题】${cleanBracket(card.text)}\n【回答】${cleanBracket(card.answer.text)}\n\n要求：\n1. 每条评论要短：多数 3-18 字，一句话，像随手刷到就评的；吃瓜、磕糖、调侃、共鸣、起哄、杠一句、追问、阴阳怪气、扎心补刀都可以，敢说一点，别写成客气的夸奖或总结。\n2. 3 条来自不同性格的围观网友，必须各按各的腔调说话（措辞、标点、梗、长短明显不同）：\n${ARCHS.slice().sort(() => Math.random() - 0.5).slice(0, 3).map((a, i) => '   #' + (i + 1) + ' ' + a).join('\\n')}\n   昵称贴合性格，2-8 个字，彼此不重复。\n3. 围观网友只知道上面这些公开信息，不知道任何幕后真相（匿名提问的真实身份他们并不知道，别猜出来）。\n\n只输出 JSON，不要任何别的文字：{"comments":[{"nick":"昵称","text":"评论"}]}`;
    }
    async function genComments(owner, id) {
        const key = 'cm:' + id;
        if (state.busy[key]) return;
        const card = cardsOf(owner).find(x => x.id === id);
        if (!card || !card.answer || hasGen(card)) return;
        const c = owner === 'me' ? (chars()[0] || null) : findChar(owner);
        if (!apiReady(c)) { toast('还没配置 API，先去 API 设置里配置一下吧'); return; }
        state.busy[key] = 1; render();
        try {
            const raw = await askAI(c, commentPrompt(owner, card));
            const data = parseJSON(raw), arr = data && (Array.isArray(data) ? data : data.comments);
            const list = (Array.isArray(arr) ? arr : []).slice(0, 4).map(q => ({ nick: clip(cleanText(q && (q.nick || q.name)) || '围观群众', 12), text: clip(cleanText(q && (q.text || q.comment)), 80) })).filter(q => q.text);
            if (!list.length) toast('网友们这次没来，再试一次吧');
            else { card.comments = list.concat(card.comments || []); await persist(); }
        } catch (e) { console.error('[Oh!匿] genComments', e); toast(failMsg(e, '召唤网友')); }
        finally { delete state.busy[key]; render(); }
    }

    async function genNpc(owner) {
        const key = 'npc:' + owner;
        if (state.busy[key]) return;
        const c = owner === 'me' ? (chars()[0] || null) : findChar(owner);
        if (!apiReady(c)) { toast('还没配置 API，先去 API 设置里配置一下吧'); return; }
        state.busy[key] = 1; render();
        try {
            const qa = owner !== 'me';   // 角色的箱：提问 + 角色的回答一次写完（省一次调用）
            const raw = await askAI(c, qa ? npcQAPrompt(c, NPC_BATCH) : npcPrompt(owner, NPC_BATCH), qa ? ['npc', 'answer'] : ['npc']);
            const data = parseJSON(raw), arr = data && (Array.isArray(data) ? data : (data.items || data.questions));
            const cards = cardsOf(owner), have = new Set(cards.map(x => x.text));
            let n = 0, answered = 0;
            // 有的已回答、有的还躺在收件箱：每条随机决定，且保证至少各有一条（条数>=2 时）
            const src = (Array.isArray(arr) ? arr : []).slice(0, 6);
            let keep = src.map(() => Math.random() < 0.55);
            if (src.length >= 2) { if (keep.every(Boolean)) keep[Math.floor(Math.random() * src.length)] = false; else if (!keep.some(Boolean)) keep[Math.floor(Math.random() * src.length)] = true; }
            src.map((q, i) => ({ q, k: keep[i] })).reverse().forEach(({ q, k }) => {
                const text = clip(cleanText(q && (q.text || q.question)), 200);
                if (!text || have.has(text)) return;
                const nick = clip(cleanText(q.nick || q.name) || '路过的网友', 12);
                const at = qa && k ? clip(cleanText(q.answer), 400) : '';
                cards.unshift({ id: 'q_' + Date.now().toString(36) + rid(), ts: Date.now() + n, text, from: mkNpcFrom(nick), answer: at ? { text: at, ts: Date.now() + n, guess: 'none' } : null });
                if (at) answered++;
                n++;
            });
            if (!n) toast('这次没收到，再试一次吧');
            else { state.tab = n > answered ? 'inbox' : 'done'; toast(answered && n > answered ? `收到 ${n} 条新提问，TA 已回答了 ${answered} 条` : (answered ? `收到 ${n} 条新提问，TA 已回答` : `收到 ${n} 条新提问`)); }
            await persist();
        } catch (e) { console.error('[Oh!匿] genNpc', e); toast(failMsg(e, '收到提问')); }
        finally { delete state.busy[key]; render(); }
    }

    // 随机一个角色戴着马甲来问我。是谁由程序随机决定，用户事先不知道
    async function genDisguise() {
        if (state.busy.disguise) return;
        const all = chars(), pool = all.filter(apiReady);
        if (!all.length) { toast('还没有角色'); return; }
        if (!pool.length) { toast('还没配置 API，先去 API 设置里配置一下吧'); return; }
        const c = pick(pool), named = Math.random() < 0.3;
        state.busy.disguise = 1; render();
        try {
            const raw = await askAI(c, named ? namedAskPrompt(c) : disguisePrompt(c), named ? ['npc'] : ['mystery']);
            const data = parseJSON(raw) || looseFields(raw), q = data && (data.question || data.q);
            if (!q) throw new Error('empty');
            store().me.cards.unshift({ id: 'q_' + Date.now().toString(36) + rid(), ts: Date.now(), text: clip(cleanText(q), 200), from: named ? { kind: 'char', charId: c.id, alias: cleanBracket(nameOf(c)), named: true } : { kind: 'char', charId: c.id, alias: makeAlias(), slip: clip(cleanText(data.slip || ''), 120) }, revealed: named ? true : undefined, answer: null });
            state.tab = 'inbox';
            toast(named ? `${nameOf(c)} 来提问了` : '收到一条神秘提问');
            await persist();
        } catch (e) { console.error('[Oh!匿] genDisguise', e); toast(failMsg(e, '收到来客')); }
        finally { delete state.busy.disguise; render(); }
    }

    function plazaPrompt(n, picked) {
        const tone = (TONES[store().settings.tone] || TONES.mix).desc, k = picked.length;
        const list = picked.map((c, i) => `${i + 1}. ${cleanBracket(nameOf(c))}：${clip(cleanBracket(c.persona || '（无设定）'), 140)}`).join('\n');
        const recent = store().plaza.cards.slice(0, 12).map(x => '- ' + clip(x.text, 36)).join('\n') || '（无）';
        return `你是匿名提问箱社区「Oh!匿」的内容生成器。要生成广场（像论坛一样的公共动态页）里的 ${n} 条公开问答。每条是：某位虚拟网友的提问箱里，有人匿名提问，箱主作答。\n\n要求：\n1. 箱主都是虚构的网友，给每位起一个有个性的昵称（2-8 字）和一句简短的签名（不超过 16 字）。话题要多样且别太表面：打工人、学生、画手、健身党、猫奴、失眠星人、情感树洞、游戏玩家、美食博主……\n2. 提问者${k ? `大多数是其他虚构网友（给昵称）；其中必须有 ${k} 条的提问者是下面这些「角色」之一戴着匿名马甲来问（假装路人，要符合角色的性格和他可能关心的东西，可以不经意露出一点只有他才会有的马脚）：\n${list}\n每个角色最多一条，用 charIndex 指明是哪一位。` : '全部是虚构网友（给昵称）。'}\n3. 风格：${tone}。\n4. 提问要短（多数 6-25 字）且敢问：感情、私密、尴尬、犀利的都要有，别只问表面；提问网友的性格各不相同（吐槽老油条、社恐、杠精、暗恋脑补党、颜狗、阴阳怪气、emo 树洞……），措辞明显不同。回答要短，一两句为主，有的敷衍有的坦率，口吻符合箱主身份，可以有少量网络用语。\n5. 不要和下面最近的内容重复：\n${recent}\n\n只输出 JSON，不要任何别的文字：{"posts":[{"host":{"nick":"箱主昵称","bio":"签名"},"asker":{"kind":"npc","nick":"提问者昵称"},"question":"提问","answer":"箱主的回答"},{"host":{"nick":"…","bio":"…"},"asker":{"kind":"char","charIndex":1,"slip":"一句话说明埋的马脚（第三人称）"},"question":"…","answer":"…"}]}`;
    }
    async function genPlaza() {
        if (state.busy.plaza) return;
        const all = chars(), ready = all.filter(apiReady), c = ready.length ? pick(ready) : (all[0] || null);
        if (!apiReady(c)) { toast('还没配置 API，先去 API 设置里配置一下吧'); return; }
        const picked = ready.slice().sort(() => Math.random() - 0.5).slice(0, Math.min(2, ready.length));
        state.busy.plaza = 1; render();
        try {
            const raw = await askAI(c, plazaPrompt(5, picked), ['plaza']);
            const data = parseJSON(raw), arr = data && (Array.isArray(data) ? data : data.posts);
            const cards = store().plaza.cards, have = new Set(cards.map(x => x.text)), touched = new Set();
            let n = 0;
            (Array.isArray(arr) ? arr : []).slice(0, 8).reverse().forEach(p => {
                const text = clip(cleanText(p && (p.question || p.text)), 200), ans = clip(cleanText(p && p.answer), 400);
                if (!text || !ans || have.has(text)) return;
                const hn = clip(cleanText(p.host && p.host.nick) || '匿名用户', 12), ts = Date.now() + n;
                const host = { nick: hn, bio: clip(cleanText(p.host && p.host.bio), 24), color: PALETTE[hash(hn) % PALETTE.length] };
                const a = p.asker || {};
                let from;
                const ch = a.kind === 'char' ? picked[(parseInt(a.charIndex, 10) || 0) - 1] : null;
                if (ch) { from = { kind: 'char', charId: ch.id, alias: makeAlias(), slip: clip(cleanText(a.slip || ''), 120) }; touched.add(ch); }
                else { const nk = clip(cleanText(a.nick) || '路过的网友', 12); from = mkNpcFrom(nk); }
                cards.unshift({ id: 'q_' + Date.now().toString(36) + rid(), ts, text, host, from, answer: { text: ans, ts, guess: 'none' } });
                n++;
            });
            store().plaza.cards = cards.slice(0, 80);
            if (!n) toast('广场这次没刷出新东西，再试一次吧');
            else { toast(`广场更新了 ${n} 条动态`); touched.forEach(ch => syncToChat(ch)); }
            await persist();
        } catch (e) { console.error('[Oh!匿] genPlaza', e); toast(failMsg(e, '刷新广场')); }
        finally { delete state.busy.plaza; render(); }
    }

    function namedQAPrompt(b, a) {
        const me = cleanBracket(meInfo(b).name);
        return `你是匿名提问箱「Oh!匿」的内容生成器。要一次写出两样东西：「${nameOf(b)}」用自己的名字（署名）去「${nameOf(a)}」的提问箱里发的一条提问；以及「${nameOf(a)}」对这条提问的回答。\n【${nameOf(b)}的设定】${clip(cleanBracket(b.persona || '（无设定）'), 700)}\n【${nameOf(a)}的设定】${clip(cleanBracket(a.persona || '（无设定）'), 700)}\n【你们共同认识的人】${me}\n【${nameOf(b)}最近和${me}的聊天】\n${recentChat(b, 8)}\n【${nameOf(a)}最近和${me}的聊天】\n${recentChat(a, 8)}\n\n关于提问：${nameOf(b)}以自己的身份和口吻直接问，不装路人。可以是好奇、较劲、关心，或者想打听${me}的事。贴合两人的关系（以各自设定为准）。1-2 句。\n不要和下面已经问过的重复：\n${recentQs(charBox(a).cards.filter(x => x.from.kind === 'char' && x.from.charId === b.id), 8)}\n\n关于回答：完全按${nameOf(a)}的人设和说话方式，知道提问的是${nameOf(b)}，简短自然，1-4 句话。\n\n只输出 JSON，不要任何别的文字：{"question":"提问内容","answer":"回答"}`;
    }
    function charQAPrompt(b, a) {
        const me = cleanBracket(meInfo(b).name);
        return `你是匿名提问箱「Oh!匿」的内容生成器。要一次写出两样东西：「${nameOf(b)}」偷偷用匿名网友的身份，去「${nameOf(a)}」的提问箱里发的一条提问；以及「${nameOf(a)}」对这条提问的回答。\n【${nameOf(b)}的设定】${clip(cleanBracket(b.persona || '（无设定）'), 700)}\n【${nameOf(a)}的设定】${clip(cleanBracket(a.persona || '（无设定）'), 700)}\n【你们共同认识的人】${me}\n【${nameOf(b)}最近和${me}的聊天】\n${recentChat(b, 8)}\n【${nameOf(a)}最近和${me}的聊天】\n${recentChat(a, 8)}\n\n关于提问（${nameOf(b)}发的）：\n1. 表面上像一个路过的陌生网友，语气自然，不出现真名，也不直接暴露两人的关系。\n2. 但其实是真的想问：好奇、试探、吃醋、较劲、关心，或者想打听${me}的事。贴合两人的关系（以各自设定为准；没写关系就当作同在${me}身边、互相有点在意的熟人）。\n3. 允许不经意露出一点只有${nameOf(b)}才会有的「马脚」（口癖、称呼习惯、只有两人才知道的小细节）。要藏得巧妙：不能明显到一眼识破，也不能完全没有。\n4. 提问要短（一句话，最多一句半），可以更私密、更直接，别绕弯子。\n5. 不要和下面已经问过的重复：\n${recentQs(charBox(a).cards.filter(x => x.from.kind === 'char' && x.from.charId === b.id), 8)}\n\n关于回答（${nameOf(a)}写的）：\n1. 完全按${nameOf(a)}的人设和说话方式，要短：一两句为主，有时只有几个字，别写成长篇。\n2. ${nameOf(a)}并不确定是谁问的，当作陌生网友回答；但如果提问里出现了只有两人才知道的细节、口吻，${nameOf(a)}可以起疑甚至猜到，并在回答里自然流露（暗示、调侃、话里有话都可以）；没有这样的线索就不要凭空猜。\n3. guess 字段：none（没猜到）/ suspect（起疑）/ sure（几乎确定）。\n\n只输出 JSON，不要任何别的文字：{"question":"提问内容","slip":"一句话说明埋的马脚是什么（等用户戳穿时给 TA 看的，用第三人称）","answer":"回答","guess":"none"}`;
    }
    // 随机另一个角色来问这个角色。问 + 答一次生成，卡片直接是「已回答」
    async function genCharAsk(ownerId) {
        const a = findChar(ownerId);
        if (!a || state.busy.cask) return;
        const pool = chars().filter(c => c.id !== a.id && apiReady(c));
        if (!pool.length) { toast(chars().length > 1 ? '还没配置 API，先去 API 设置里配置一下吧' : '至少要有两个角色才行'); return; }
        const b = pick(pool), named = Math.random() < 0.3;
        state.busy.cask = 1; render();
        try {
            const raw = await askAI(b, named ? namedQAPrompt(b, a) : charQAPrompt(b, a), named ? ['npc', 'answer'] : ['mystery', 'answer']);
            const data = parseJSON(raw) || looseFields(raw), q = data && (data.question || data.q), ans = data && cleanText(data.answer);
            if (!q || !ans) throw new Error('empty');
            charBox(a).cards.unshift({ id: 'q_' + Date.now().toString(36) + rid(), ts: Date.now(), text: clip(cleanText(q), 200), from: named ? { kind: 'char', charId: b.id, alias: cleanBracket(nameOf(b)), named: true } : { kind: 'char', charId: b.id, alias: makeAlias(), slip: clip(cleanText(data.slip || ''), 120) }, revealed: named ? true : undefined, answer: { text: clip(ans, 400), ts: Date.now(), guess: named ? 'none' : normGuess(data.guess) } });
            state.tab = 'done';
            syncToChat(a); syncToChat(b);
            toast(named ? `${nameOf(b)} 来 ${nameOf(a)} 的箱子里提问了，TA 已回答` : `${nameOf(a)} 收到一条神秘提问，TA 已回答`);
            await persist();
        } catch (e) { console.error('[Oh!匿] genCharAsk', e); toast(failMsg(e, '收到来客')); }
        finally { delete state.busy.cask; render(); }
    }

    async function answerCards(c, cards) {
        cards = cards.filter(x => !x.answer && !state.busy['ans:' + x.id]);
        if (!cards.length) return 0;
        if (!apiReady(c)) { toast('还没配置 API，提问已经放进箱子了，配置好之后点「请 TA 回答」'); return 0; }
        cards.forEach(x => { state.busy['ans:' + x.id] = 1; }); render();
        let n = 0;
        try {
            const raw = await askAI(c, answerPrompt(c, cards), ['answer']);
            const data = parseJSON(raw), arr = data && (Array.isArray(data) ? data : data.answers);
            (Array.isArray(arr) ? arr : []).forEach(a => {
                const card = cards[(parseInt(a && a.id, 10) || 0) - 1];
                const text = a && cleanText(a.answer);
                if (!card || !text || card.answer) return;
                card.answer = { text: clip(text, 400), ts: Date.now(), guess: ((card.from.kind === 'char' && !card.from.named) || (card.from.kind === 'me' && card.from.anon)) ? normGuess(a.guess) : 'none' };
                n++;
            });
            if (!n && cards.length === 1 && raw && !data) { cards[0].answer = { text: clip(cleanText(raw), 400), ts: Date.now(), guess: 'none' }; n = 1; }
            syncToChat(c);
            await persist();
            if (!n) toast('这次没写出来，再点一次「请 TA 回答」试试');
        } catch (e) { console.error('[Oh!匿] answerCards', e); toast(failMsg(e, '回答')); }
        finally {
            cards.forEach(x => { delete state.busy['ans:' + x.id]; });
            // 手动点「请 TA 回答」后，如果待回答的都答完了，直接跳到「已回答」看结果
            if (n && state.view === 'box' && state.owner === c.id && state.tab === 'inbox' && !pending(cardsOf(c.id)).length) state.tab = 'done';
            render();
        }
        return n;
    }

    async function sendAsk() {
        const c = findChar(state.owner);
        if (!c) return;
        const text = state.draft.trim();
        if (!text) { toast('先写点什么吧'); return; }
        const card = { id: 'q_' + Date.now().toString(36) + rid(), ts: Date.now(), text: clip(text, 140), from: state.identity === 'anon' ? { kind: 'me', anon: true, alias: clip(cleanBracket(state.alias), 12) || makeAlias() } : { kind: 'me', anon: false }, answer: null };
        charBox(c).cards.unshift(card);
        state.draft = ''; state.alias = ''; state.tab = 'inbox'; state.composerOpen = false;
        await persist(); render();
        const n = await answerCards(c, [card]);
        if (n && state.view === 'box' && state.owner === c.id) { state.tab = 'done'; render(); }
    }

    async function submitAnswer(id) {
        const card = cardsOf(state.owner).find(x => x.id === id);
        const text = (state.ans[id] || '').trim();
        if (!card || card.answer) return;
        if (!text) { toast('写点什么再回答吧'); return; }
        card.answer = { text: clip(text, 400), ts: Date.now(), guess: 'none' };
        delete state.ans[id]; state.openId = null;
        state.tab = 'done';   // 回答完直接跳到「已回答」，马上能看到自己的回答（和「戳穿」「转发」按钮）
        if (card.from.kind === 'char') syncToChat(findChar(card.from.charId));
        await persist(); render();
        toast('已回答');
    }

    async function deleteCard(id) {
        const cards = cardsOf(state.owner), i = cards.findIndex(x => x.id === id);
        if (i < 0) return;
        const card = cards[i];
        cards.splice(i, 1);
        delete state.ans[id];
        if (card.from.kind === 'char') syncToChat(findChar(card.from.charId));
        if (state.owner !== 'me') syncToChat(findChar(state.owner));
        await persist(); render();
    }

    async function revealCard(owner, id, guessId) {
        const card = cardsOf(owner).find(x => x.id === id);
        if (!card || !(card.from.kind === 'char' || anonNpc(card))) return;
        card.revealed = true;
        card.guessId = guessId || null;
        if (card.from.kind === 'char') { card.guessOk = guessId ? guessId === card.from.charId : null; syncToChat(findChar(card.from.charId)); }
        else card.guessOk = guessId ? false : null;
        await persist();
        state.sheet = { type: 'revealed', id, owner };
        render();
    }

    // ───────────────────────── 渲染：小零件 ─────────────────────────
    const ICON = {
        search: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>',
        gear: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-2 2 2 2 0 0 1-2-2v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83 0 2 2 0 0 1 0-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1-2-2 2 2 0 0 1 2-2h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 0-2.83 2 2 0 0 1 2.83 0l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 2-2 2 2 0 0 1 2 2v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 0 2 2 0 0 1 0 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 2 2 2 2 0 0 1-2 2h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg>',
        back: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="15 18 9 12 15 6"></polyline></svg>',
        exit: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"></path><polyline points="16 17 21 12 16 7"></polyline><line x1="21" y1="12" x2="9" y2="12"></line></svg>',
        inbox: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><polyline points="22 12 16 12 14 15 10 15 8 12 2 12"></polyline><path d="M5.45 5.11L2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z"></path></svg>',
        eyeoff: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19m-6.72-1.07a3 3 0 1 1-4.24-4.24"></path><line x1="1" y1="1" x2="23" y2="23"></line></svg>',
        refresh: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>',
        trash: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3"/></svg>',
        chev: '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>'
    };

    function avatarHTML(src, name, size, color) {
        const s = size || 36;
        if (src) return `<span class="ohni-av" style="width:${s}px;height:${s}px"><img src="${esc(src)}" alt="" loading="lazy"></span>`;
        const ch = String(name || '?').trim().slice(0, 1).toUpperCase() || '?';
        return `<span class="ohni-av ohni-av-t" style="width:${s}px;height:${s}px;font-size:${Math.round(s * 0.42)}px;background:${color || PALETTE[hash(name || '') % PALETTE.length]}">${esc(ch)}</span>`;
    }
    const maskHTML = size => `<span class="ohni-av ohni-av-mask" style="width:${size}px;height:${size}px;font-size:${Math.round(size * 0.45)}px">?</span>`;
    const handle = n => '@' + String(n || '').replace(/\s+/g, '').toLowerCase();

    function askerView(card, ownerChar) {
        const f = card.from;
        if (f.kind === 'npc') {
            if (f.anon) return card.revealed ? { name: f.nick, av: avatarHTML('', f.nick, 30, f.color), tag: '路过的网友 · 已揭晓' } : { name: f.nick, av: maskHTML(30), tag: '匿名' };
            return { name: f.nick || '网友', av: avatarHTML('', f.nick, 30, f.color), tag: '网友' };
        }
        if (f.kind === 'me') {
            if (f.anon) return { name: f.alias || '匿名网友', av: maskHTML(30), tag: '匿名 · 你' };
            const mi = myProf(ownerChar);
            return { name: mi.name, av: avatarHTML(mi.avatar, mi.name, 30), tag: '署名' };
        }
        // 角色马甲
        const c = findChar(f.charId);
        if (card.revealed && c) return { name: charProf(c).name, av: avatarHTML(charProf(c).avatar, charProf(c).name, 30), tag: f.named ? '署名' : '真身 · ' + f.alias, reveal: !f.named };
        return { name: f.alias || '匿名网友', av: maskHTML(30), tag: '匿名' };
    }

    // 按钮二次确认：第一次点击变成「再点一次」，3 秒内再点才执行（防误触，不弹窗）
    function arm(btn) {
        if (btn.dataset.armed === '1') { clearTimeout(btn._t); btn.dataset.armed = ''; return true; }
        btn.dataset.armed = '1';
        btn.dataset.label = btn.innerHTML;
        btn.classList.add('armed');
        btn.innerHTML = esc(btn.dataset.armText || '再点一次确认');
        btn._t = setTimeout(() => { btn.dataset.armed = ''; btn.classList.remove('armed'); if (btn.dataset.label != null) btn.innerHTML = btn.dataset.label; }, 3200);
        return false;
    }

    // ───────────────────────── 渲染：页面 ─────────────────────────
    // 顶栏：点左上角的大标题 = 返回（首页 = 退出 Oh!匿，箱子页 = 回首页），和 Chats 页一样，不另外放返回符号
    function headHTML(opts) {
        return `<header class="app-header chat-list-header ohni-head">
            <div class="header-left"><div class="ohni-title ohni-bigtitle" data-act="${opts.back ? 'back' : 'exit'}" role="button">${opts.title}</div></div>
            <div class="action-btn-group"><button class="action-btn" data-act="open-settings" title="设置">${ICON.gear}</button></div>
        </header>`;
    }

    function homeHTML() {
        const mi = myProf(), me = store().me.cards, list = chars();
        const rows = list.map(c => {
            const cs = charBox(c).cards, p = pending(cs).length, d = done(cs).length, cp = charProf(c);
            return `<button class="ohni-row" data-act="open-box" data-owner="${esc(c.id)}">
                ${avatarHTML(cp.avatar, cp.name, 44)}
                <span class="ohni-row-main"><span class="ohni-row-name">${esc(cp.name)}</span><span class="ohni-row-sub">${esc(handle(cp.name))} · ${d} ANSWERED</span></span>
                ${p ? `<span class="ohni-badge">${p}</span>` : ''}<span class="ohni-chev">${ICON.chev}</span>
            </button>`;
        }).join('');
        const myP = pending(me).length;
        return `<button class="back-btn ohni-ghost-back" data-act="exit" tabindex="-1" aria-hidden="true"></button>${headHTML({ title: NAME })}
        <div class="ohni-scroll">
            <div class="ohni-hero"><div class="ohni-eyebrow">ANONYMOUS · Q&amp;A · BOX</div><div class="ohni-tagline">把想问的，投进箱子里。</div></div>
            <div class="ohni-seg" data-on="${state.homeTab === 'plaza' ? 'plaza' : 'boxes'}"><span class="ohni-seg-ind"></span><button class="ohni-seg-b${state.homeTab === 'boxes' ? ' on' : ''}" data-act="home-tab" data-v="boxes">BOXES<small>箱子</small></button><button class="ohni-seg-b${state.homeTab === 'plaza' ? ' on' : ''}" data-act="home-tab" data-v="plaza">PLAZA<small>广场</small></button></div>
            <div class="ohni-hbody" id="ohni-hbody">${bodyHTML(me, list, rows, mi, myP)}</div>
            <div class="ohni-foot-logo">·&nbsp;&nbsp;UmU&nbsp;&nbsp;·</div>
        </div>`;
    }

    function bodyHTML(me, list, rows, mi, myP) {
        return `${state.homeTab === 'plaza' ? plazaHTML() : `<div class="ohni-label">MY BOX · 我的提问箱</div>
            <button class="ohni-mycard" data-act="open-box" data-owner="me">
                ${avatarHTML(mi.avatar, mi.name, 52)}
                <span class="ohni-row-main"><span class="ohni-row-name">${esc(mi.name)}</span><span class="ohni-row-sub">${esc(handle(mi.name))} · ${done(me).length} ANSWERED</span></span>
                ${myP ? `<span class="ohni-badge">${myP}</span>` : ''}<span class="ohni-chev">${ICON.chev}</span>
            </button>
            <div class="ohni-label">BOXES · ${list.length}</div>
            ${rows || '<div class="ohni-empty">还没有角色。先去 404 里添加一个吧。</div>'}`}`;
    }
    // 只重算首页主体（切换箱子/广场用）
    function homeBodyNow() {
        const mi = myProf(), me = store().me.cards, list = chars();
        const rows = list.map(c => {
            const cs = charBox(c).cards, p = pending(cs).length, d = done(cs).length, cp = charProf(c);
            return `<button class="ohni-row" data-act="open-box" data-owner="${esc(c.id)}">
                ${avatarHTML(cp.avatar, cp.name, 44)}
                <span class="ohni-row-main"><span class="ohni-row-name">${esc(cp.name)}</span><span class="ohni-row-sub">${esc(handle(cp.name))} · ${d} ANSWERED</span></span>
                ${p ? `<span class="ohni-badge">${p}</span>` : ''}<span class="ohni-chev">${ICON.chev}</span>
            </button>`;
        }).join('');
        return bodyHTML(me, list, rows, mi, pending(me).length);
    }

    const hasGen = card => (card.comments || []).some(x => !x.mine);
    function crowdHTML(card, owner) {
        const busy = !!state.busy['cm:' + card.id], cm = card.comments || [];
        const attrs = `data-id="${esc(card.id)}" data-owner="${esc(owner)}"`;
        const oname = owner === 'me' ? meInfo().name : (owner === 'plaza' ? (card.host && card.host.nick) || 'TA' : nameOf(findChar(owner)));
        const gen = hasGen(card) ? `<span class="ohni-crowd-n">${cm.length} COMMENTS</span>` : (busy ? '<span class="ohni-typing">网友们正在围观<i>.</i><i>.</i><i>.</i></span>' : `<button class="ohni-link" data-act="gen-comments" ${attrs} data-arm-text="再点一次，召唤网友">召唤围观网友</button>`);
        return `<div class="ohni-crowd"><div class="ohni-crowd-bar">
            <button class="ohni-like${card.liked ? ' on' : ''}" data-act="like" ${attrs}>${card.liked ? '♥' : '♡'} ${likeCount(card)}</button>
            ${gen}<button class="ohni-link push" data-act="open-comment" ${attrs}>✎ 我也评论</button>
        </div>${cm.map(x => {
            const rb = state.busy['rp:' + card.id + ':' + x.id];
            return `<div class="ohni-cm${x.mine ? ' mine' : ''}"><span class="ohni-cm-nick">${esc(x.nick)}${x.mine ? `<i class="ohni-cm-me">${x.anon ? '匿名 · 你' : '你'}</i>` : ''}</span>${esc(x.text)}${x.reply ? `<div class="ohni-cm-re"><b>${esc(x.reply.by)}</b> 回复：${esc(x.reply.text)}</div>` : (rb ? '<div class="ohni-cm-re"><span class="ohni-typing">' + esc(oname) + ' 正在回<i>.</i><i>.</i><i>.</i></span></div>' : (x.mine && owner !== 'me' ? `<div class="ohni-cm-re"><button class="ohni-link" data-act="ask-reply" ${attrs} data-cm="${esc(x.id)}">请 ${esc(oname)} 回复</button></div>` : ''))}</div>`;
        }).join('')}</div>`;
    }
    // 我扮成围观网友评论一条；可以顺便让箱主回复（回评）
    async function sendComment(reply) {
        const sh = state.sheet;
        if (!sh || sh.type !== 'comment') return;
        const text = clip(cleanText(sh.text), 80);
        if (!text) { toast('先写点什么吧'); return; }
        const card = cardsOf(sh.owner).find(x => x.id === sh.id);
        if (!card) { state.sheet = null; render(); return; }
        const anon = sh.identity === 'anon', nick = anon ? (clip(cleanBracket(sh.alias), 12) || makeAlias()) : clip(cleanBracket(meInfo().name), 12);
        const cm = { id: 'c_' + Date.now().toString(36) + rid(), nick, text, mine: true, anon };
        card.comments = (card.comments || []).concat([cm]);
        state.sheet = null; await persist(); render();
        if (reply && sh.owner !== 'me') await replyToComment(sh.owner, card, cm);
    }
    async function replyToComment(owner, card, cm) {
        const key = 'rp:' + card.id + ':' + cm.id;
        if (state.busy[key] || cm.reply) return;
        const own = owner === 'plaza' || owner === 'me' ? null : findChar(owner);
        const all = chars(), ready = all.filter(apiReady), c = own || (ready.length ? pick(ready) : (all[0] || null));
        if (!c || !apiReady(c)) { toast('还没配置 API，先去 API 设置里配置一下吧'); return; }
        state.busy[key] = 1; render();
        try {
            const raw = await askAI(c, replyPrompt(owner, own, card, cm), ['answer']);
            const data = parseJSON(raw) || looseFields(raw), t = clip(cleanText(data && (data.reply || data.answer || data.text)), 200);
            if (!t) throw new Error('empty');
            cm.reply = { by: own ? clip(cleanBracket(nameOf(own)), 12) : clip(cleanBracket((card.host && card.host.nick) || 'TA'), 12), text: t, ts: Date.now() };
            await persist();
        } catch (e) { console.error('[Oh!匿] reply', e); toast(failMsg(e, '请 TA 回复')); }
        finally { delete state.busy[key]; render(); }
    }
    function replyPrompt(owner, own, card, cm) {
        const my = cleanBracket(meInfo(own || undefined).name), q = cleanBracket(card.text), a = cleanBracket(card.answer.text);
        const who = cm.anon ? `匿名（实际是${my}本人发的，但你并不确定）` : `${my}（署名，你知道是 TA）`;
        if (own) {
            const mi = meInfo(own);
            return `你是「${nameOf(own)}」，正在回复自己提问箱「Oh!匿」里一条公开问答下的围观评论。\n【你的设定】${clip(cleanBracket(own.persona || '（无设定）'), 800)}\n【你的聊天对象】${my}${mi.persona ? '：' + clip(cleanBracket(mi.persona), 240) : ''}\n【你们最近的聊天】\n${recentChat(own, 12)}\n【你记得的共同回忆】\n${memoryBlock(own)}\n\n【那条问答】\n问：${q}\n你答：${a}\n【评论者】${cm.anon ? `「${cleanBracket(cm.nick)}」` : my}｜类型：${who}\n【评论】${cleanBracket(cm.text)}\n\n要求：\n1. 完全按你的人设和说话方式回复这条评论：要短，一两句，可以反问、嘴硬、调侃、害羞或坦率，别写成长篇。\n2. 对「${my}（署名）」：你知道是 TA，可以直接用对 TA 的语气。\n3. 对「匿名（实际是…）」：你并不确定是谁。如果评论里出现了只有你和 TA 才知道的细节、口吻或话题，你可以起疑甚至点破，并在回复里自然流露；没有这样的线索就当陌生网友回复，别凭空猜。\n\n只输出 JSON，不要任何别的文字：{"reply":"回复内容"}`;
        }
        const host = card.host || {};
        return `你是匿名提问箱社区「Oh!匿」里的一位虚构网友「${cleanBracket(host.nick || '箱主')}」${host.bio ? `（签名：${cleanBracket(host.bio)}）` : ''}，正在回复自己提问箱里一条公开问答下的评论。\n【那条问答】\n问：${q}\n你答：${a}\n【评论者】${cm.anon ? `匿名网友「${cleanBracket(cm.nick)}」` : `网友「${cleanBracket(cm.nick)}」`}，你不认识 TA。\n【评论】${cleanBracket(cm.text)}\n\n要求：要短，一两句，延续你回答时的性格和口吻，可以接梗、反问、嘴硬或害羞，别写成客服。\n\n只输出 JSON，不要任何别的文字：{"reply":"回复内容"}`;
    }

    function plazaHTML() {
        const items = [], crowd = store().settings.crowd, busy = !!state.busy.plaza;
        store().me.cards.forEach(card => { if (card.answer) items.push({ owner: 'me', card, c: null }); });
        chars().forEach(c => charBox(c).cards.forEach(card => { if (card.answer) items.push({ owner: c.id, card, c }); }));
        store().plaza.cards.forEach(card => { if (card.answer) items.push({ owner: 'plaza', card, c: null }); });
        items.sort((a, b) => b.card.answer.ts - a.card.answer.ts);
        const ta = state.plazaFilter === 'ta';
        const bar = `<div class="ohni-plaza-bar">
            <div class="ohni-fl-wrap"><button class="ohni-fl${ta ? '' : ' on'}" data-act="plaza-filter" data-v="all">全部<small>ALL</small></button><button class="ohni-fl${ta ? ' on' : ''}" data-act="plaza-filter" data-v="ta">只看 TA<small>ONLY TA</small></button></div>
            ${ta ? '' : `<span class="ohni-bar-r">${store().plaza.cards.length ? `<button class="ohni-refresh" data-act="clear-plaza" data-arm-text="再点清空" title="清空广场（不含你和 TA 的）">${ICON.trash}</button>` : ''}<button class="ohni-refresh${busy ? ' spin' : ''}" data-act="refresh-plaza" data-arm-text="再点刷新" title="刷新广场" ${busy ? 'disabled' : ''}>${ICON.refresh}</button></span>`}
        </div>`;
        const list = ta ? items.filter(x => x.owner !== 'plaza') : items;
        if (!list.length) return bar + (ta ? '<div class="ohni-empty">还没有你和 TA 们的问答<small>去箱子里回答几个问题，它们会出现在这里</small></div>' : '<div class="ohni-empty">广场还是空的<small>点右上角的刷新按钮，看看大家都在问什么</small></div>');
        return bar + list.slice(0, 60).map(({ owner, card, c }) => {
            if (owner === 'plaza') return worldCardHTML(card, crowd);
            const av = askerView(card, c), op = owner === 'me' ? myProf() : charProf(c), oname = op.name;
            const oav = avatarHTML(op.avatar, oname, 20);
            return `<article class="ohni-pcard" data-act="open-box-done" data-owner="${esc(owner)}">
                <div class="ohni-ploc">IN · ${esc(oname)} 的提问箱<span>${fmtTime(card.answer.ts)}</span></div>
                <div class="ohni-qhead">${av.av}<span class="ohni-qwho"><span class="ohni-nick">${esc(av.name)}</span><span class="ohni-tag">${esc(av.tag)}</span></span></div>
                <div class="ohni-qtext">${esc(card.text)}</div>
                <div class="ohni-a"><div class="ohni-ahead">${oav}<span class="ohni-nick">${esc(oname)}</span><span class="ohni-tag">ANSWER</span></div><div class="ohni-atext">${esc(card.answer.text)}</div></div>
                ${crowd ? `<div class="ohni-pmeta">${card.liked ? '♥' : '♡'} ${likeCount(card)}${(card.comments || []).length ? ` · ${card.comments.length} COMMENTS` : ''}</div>` : ''}
            </article>`;
        }).join('');
    }

    // 广场里的路人帖（虚构网友的提问箱）。提问者可能是你的角色戴着马甲来问，可以猜、戳穿、转发给 TA
    function worldCardHTML(card, crowd) {
        const host = card.host || { nick: '匿名用户', bio: '', color: PALETTE[0] }, av = askerView(card, null);
        const attrs = `data-id="${esc(card.id)}" data-owner="plaza"`, f = [];
        if (canReveal(card)) f.push(`<button class="ohni-link rev" data-act="open-guess" ${attrs}>✦ 戳穿</button>`);
        if (crowd) f.push(`<button class="ohni-like${card.liked ? ' on' : ''}" data-act="like" ${attrs}>${card.liked ? '♥' : '♡'} ${likeCount(card)}</button>`);
        if (card.from.kind === 'char' && card.revealed) f.push(card.forwarded ? `<button class="ohni-link on push" data-act="goto-chat" data-char="${esc(card.forwarded.charId)}">已转发 ↗</button>` : `<button class="ohni-link push" data-act="open-forward" ${attrs}>↗ 转发到聊天</button>`);
        return `<article class="ohni-pcard world${card.revealed ? ' is-revealed' : ''}">
            <div class="ohni-ploc">IN · ${esc(host.nick)} 的提问箱<span>${fmtTime(card.answer.ts)}</span></div>
            ${host.bio ? `<div class="ohni-pbio">${esc(host.bio)}</div>` : ''}
            <div class="ohni-qhead">${av.av}<span class="ohni-qwho"><span class="ohni-nick">${esc(av.name)}</span><span class="ohni-tag">${esc(av.tag)}</span></span></div>
            <div class="ohni-qtext">${esc(card.text)}</div>
            ${card.revealed && card.from.slip ? `<div class="ohni-slip reveal"><span class="ohni-slip-k">REVEALED</span><span class="ohni-slip-t">破绽：${esc(card.from.slip)}</span></div>` : ''}
            ${card.revealed && anonNpc(card) ? `<div class="ohni-slip reveal"><span class="ohni-slip-k">REVEALED${card.guessOk === false ? ' · 猜错了' : ''}</span><span class="ohni-slip-t">只是个路过的网友</span></div>` : ''}
            <div class="ohni-a"><div class="ohni-ahead">${avatarHTML('', host.nick, 20, host.color)}<span class="ohni-nick">${esc(host.nick)}</span><span class="ohni-tag">ANSWER</span></div><div class="ohni-atext">${esc(card.answer.text)}</div></div>
            ${f.length ? `<div class="ohni-pfoot">${f.join('')}</div>` : ''}
        </article>`;
    }

    function cardHTML(card, owner, ownerChar) {
        const av = askerView(card, ownerChar), isMe = owner === 'me';
        const op = isMe ? myProf() : charProf(ownerChar), ownerName = op.name;
        const ownerAv = avatarHTML(op.avatar, ownerName, 22);
        const busy = !!state.busy['ans:' + card.id], open = state.openId === card.id;
        let body = '';
        body += `<div class="ohni-q" ${isMe && !card.answer ? `data-act="toggle-open" data-id="${esc(card.id)}"` : ''}>
            <div class="ohni-qhead">${av.av}<span class="ohni-qwho"><span class="ohni-nick">${esc(av.name)}</span><span class="ohni-tag">${esc(av.tag)}</span></span><span class="ohni-time">${fmtTime(card.ts)}</span></div>
            <div class="ohni-qtext">${esc(card.text)}</div>
        </div>`;
        if (card.from.kind === 'char' && card.revealed && !card.from.named) {
            const ok = card.guessOk === true ? '猜对了' : (card.guessOk === false ? '猜错了' : '直接揭晓');
            body += `<div class="ohni-slip reveal"><span class="ohni-slip-k">REVEALED · ${esc(ok)}</span>${card.from.slip ? `<span class="ohni-slip-t">破绽：${esc(card.from.slip)}</span>` : ''}</div>`;
        }
        if (anonNpc(card) && card.revealed) body += `<div class="ohni-slip reveal"><span class="ohni-slip-k">REVEALED${card.guessOk === false ? ' · 猜错了' : ''}</span><span class="ohni-slip-t">只是个路过的网友</span></div>`;
        if (card.answer) {
            const g = card.answer.guess;
            body += `<div class="ohni-a"><div class="ohni-ahead">${ownerAv}<span class="ohni-nick">${esc(ownerName)}</span><span class="ohni-tag">ANSWER</span><span class="ohni-time">${fmtTime(card.answer.ts)}</span></div>
                <div class="ohni-atext">${esc(card.answer.text)}</div>
                ${(!isMe && g !== 'none' && ((card.from.kind === 'char' && !card.from.named) || (card.from.kind === 'me' && card.from.anon))) ? `<div class="ohni-guess ${g}">${g === 'sure' ? (card.from.kind === 'me' ? 'TA 好像认出是你了' : 'TA 好像认出对方了') : 'TA 好像起疑了'}</div>` : ''}
            </div>${store().settings.crowd ? crowdHTML(card, owner) : ''}`;
        } else if (isMe) {
            if (open) body += `<div class="ohni-reply"><textarea class="ohni-ta" data-ans="${esc(card.id)}" rows="3" maxlength="400" placeholder="写下你的回答…">${esc(state.ans[card.id] || '')}</textarea>
                <div class="ohni-reply-foot"><button class="ohni-btn ghost" data-act="toggle-open" data-id="${esc(card.id)}">收起</button><button class="ohni-btn primary" data-act="answer" data-id="${esc(card.id)}">回答</button></div></div>`;
            else body += `<div class="ohni-hint">点一下展开，写下你的回答</div>`;
        } else {
            body += `<div class="ohni-reply-row">${busy ? '<span class="ohni-typing">TA 正在写<i>.</i><i>.</i><i>.</i></span>' : `<button class="ohni-btn soft" data-act="ask-ai" data-id="${esc(card.id)}">请 TA 回答</button>`}</div>`;
        }
        const f = [];
        if (canReveal(card)) f.push(`<button class="ohni-link rev" data-act="open-guess" data-id="${esc(card.id)}">✦ 戳穿</button>`);
        if (card.answer || (card.from.kind === 'char' && card.revealed)) f.push(card.forwarded ? `<button class="ohni-link on" data-act="goto-chat" data-char="${esc(card.forwarded.charId)}">已转发 ↗</button>` : '');
        if (card.answer || (card.from.kind === 'char' && card.revealed)) f.push(`<button class="ohni-link" data-act="open-forward" data-id="${esc(card.id)}">↗ 转发到聊天</button>`);
        f.push(`<button class="ohni-link del" data-act="del" data-id="${esc(card.id)}" data-arm-text="再点删除">删除</button>`);
        return `<article class="ohni-card${card.revealed ? ' is-revealed' : ''}">${body}<div class="ohni-cfoot">${f.filter(Boolean).join('')}</div></article>`;
    }

    function boxHTML() {
        const isMe = state.owner === 'me', c = isMe ? null : findChar(state.owner);
        if (!isMe && !c) { state.view = 'home'; return homeHTML(); }
        const s = store(), cards = cardsOf(state.owner), p = pending(cards), d = done(cards);
        const prof = isMe ? myProf() : charProf(c), name = prof.name, avatar = prof.avatar;
        const shown = (state.tab === 'inbox' ? p : d).slice().sort((a, b) => (state.tab === 'inbox' ? b.ts - a.ts : b.answer.ts - a.answer.ts));
        const mi = myProf(c);
        // 只留一个小按钮「收提问」：点一下（再确认一下）就收一批新的；来的是网友还是戴马甲的角色，由系统随机，不分类型
        const anyBusy = !!(state.busy['npc:' + state.owner] || state.busy.disguise || state.busy.cask);
        const canMystery = isMe ? chars().length > 0 : chars().length > 1;
        const showCollect = s.settings.npc || canMystery;
        const allBusy = !isMe && p.some(x => state.busy['ans:' + x.id]);
        const actions = (showCollect || (!isMe && p.length > 1)) ? `<div class="ohni-collect">
            ${!isMe && p.length > 1 ? `<button class="ohni-mini" data-act="ask-ai-all" data-arm-text="再点，全部回答" ${allBusy ? 'disabled' : ''}>${allBusy ? 'TA 正在写…' : `请 TA 全部回答 · ${p.length}`}</button>` : ''}
            ${showCollect ? `<button class="ohni-mini main" data-act="collect" data-arm-text="再点一次，收提问" ${anyBusy ? 'disabled' : ''}>${ICON.inbox}<span>${anyBusy ? '收件中…' : '收提问'}</span></button>` : ''}
        </div>` : '';
        const composer = isMe ? '' : (!state.composerOpen ? `<button class="ohni-compose-bar" data-act="toggle-composer"><span><b>投一个问题</b><small>NEW QUESTION</small></span><i>＋</i></button>` : `<div class="ohni-composer">
            <button class="ohni-compose-head" data-act="toggle-composer"><span class="ohni-label tight">NEW QUESTION · 投一个问题</span><i>收起 −</i></button>
            <div class="ohni-chips"><button class="ohni-chip${state.identity === 'named' ? ' on' : ''}" data-act="identity" data-v="named">署名 · ${esc(mi.name)}</button><button class="ohni-chip${state.identity === 'anon' ? ' on' : ''}" data-act="identity" data-v="anon">匿名网友</button></div>
            ${state.identity === 'anon' ? `<div class="ohni-aliasrow"><input class="ohni-alias" id="ohni-alias" maxlength="12" autocomplete="off" placeholder="自己起个马甲，留空则随机" value="${esc(state.alias)}" /><button class="ohni-btn soft" data-act="roll-alias">随机一个</button></div>` : ''}
            <textarea class="ohni-ta" id="ohni-draft" rows="3" maxlength="140" placeholder="想问 ${esc(name)} 什么？">${esc(state.draft)}</textarea>
            <div class="ohni-composer-foot"><span class="ohni-count" id="ohni-count">${state.draft.length}/140</span><button class="ohni-btn primary" data-act="send">投进箱子 →</button></div>
        </div>`);
        return `<button class="back-btn ohni-ghost-back" data-act="back" tabindex="-1" aria-hidden="true"></button>${headHTML({ title: `${esc(name)}<span class="ohni-title-sub">的提问箱</span>`, back: true })}
        <div class="ohni-scroll">
            <div class="ohni-profile">
                ${avatarHTML(avatar, name, 68)}
                <div class="ohni-profile-name">${esc(name)}</div>
                <div class="ohni-handle">${esc(handle(name))}</div>
                ${prof.bio ? `<div class="ohni-bio">${esc(prof.bio)}</div>` : `<div class="ohni-eyebrow">${isMe ? 'ASK ME ANYTHING' : 'ASK ANYTHING'}</div>`}
                <div class="ohni-stats"><span><b>${p.length}</b>INBOX</span><span><b>${d.length}</b>ANSWERED</span></div>
                <button class="ohni-editlink" data-act="edit-profile" data-owner="${esc(state.owner)}">编辑主页 · EDIT</button>
            </div>
            ${composer}
            ${actions}
            <div class="ohni-tabs"><button class="ohni-tab${state.tab === 'inbox' ? ' on' : ''}" data-act="tab" data-v="inbox">待回答<small>INBOX · ${p.length}</small></button><button class="ohni-tab${state.tab === 'done' ? ' on' : ''}" data-act="tab" data-v="done">已回答<small>ANSWERED · ${d.length}</small></button></div>
            ${shown.length ? shown.map(x => cardHTML(x, state.owner, c)).join('') : `<div class="ohni-empty">${state.tab === 'inbox' ? '箱子是空的' : '还没有回答过的问题'}<small>${state.tab === 'inbox' ? (s.settings.npc ? '点「收提问」让网友来问，或者自己投一个' : '自己投一个吧') : 'NOTHING HERE YET'}</small></div>`}
            <div class="ohni-foot-logo">·&nbsp;&nbsp;UmU&nbsp;&nbsp;·</div>
        </div>`;
    }

    function sheetHTML() {
        const sh = state.sheet;
        if (!sh) return '';
        let inner = '';
        if (sh.type === 'settings') {
            const s = store(), t = s.settings.tone;
            inner = `<div class="ohni-sheet-title">SETTINGS<small>设置</small></div>
            <div class="ohni-set"><div><b>网友提问</b><small>NPC 会从人设里提取内容来提问</small></div><button class="ohni-switch${s.settings.npc ? ' on' : ''}" data-act="set-npc"><i></i></button></div>
            <div class="ohni-set col"><div><b>提问风格</b><small>只影响之后新收到的提问</small></div><div class="ohni-chips">${Object.keys(TONES).map(k => `<button class="ohni-chip${t === k ? ' on' : ''}" data-act="set-tone" data-v="${k}">${TONES[k].label}</button>`).join('')}</div></div>
            <div class="ohni-set"><div><b>告诉聊天里的 TA</b><small>让角色记得提问箱里发生的事，聊天时会自然提起</small></div><button class="ohni-switch${s.settings.sync ? ' on' : ''}" data-act="set-sync"><i></i></button></div>
            <div class="ohni-set"><div><b>围观</b><small>已回答的问答会有点赞数，可以召唤虚拟网友来评论</small></div><button class="ohni-switch${s.settings.crowd ? ' on' : ''}" data-act="set-crowd"><i></i></button></div>
            <div class="ohni-set"><div><b>开屏动画</b><small>每次从底栏进入 Oh!匿 时播放，点一下可以跳过</small></div><button class="ohni-switch${s.settings.splash ? ' on' : ''}" data-act="set-splash"><i></i></button></div>
            <button class="ohni-set link" data-act="open-prompts"><div><b>自定义提示词</b><small>给 AI 加上你自己的要求：说话风格、话题偏好、广场主题……</small></div><span class="ohni-chev">${ICON.chev}</span></button>
            <div class="ohni-note">已调用 AI ${s.apiCalls} 次 · 只有你点了按钮才会调用</div>
            <button class="ohni-btn ghost wide" data-act="close-sheet">完成</button>
            <div class="ohni-egg"><input id="ohni-egg-input" type="text" placeholder="search" autocomplete="off" spellcheck="false" /><div class="ohni-egg-hint">最近搜索：${esc(EGG_WORD)}…</div></div>`;
        } else if (sh.type === 'prompts') {
            const pr = store().settings.prompts || {};
            inner = `<div class="ohni-sheet-title">CUSTOM PROMPT<small>自定义提示词</small></div>
            <div class="ohni-sheet-desc">写在这里的话会被加进 AI 的指令里，和默认要求冲突时以你写的为准。留空就是不加，每项最多 300 字，只影响之后新生成的内容。</div>
            ${PROMPT_FIELDS.map(f => `<div class="ohni-pf"><div class="ohni-pf-h"><b>${f.label}</b><small>${esc(f.hint)}</small></div><textarea class="ohni-ta" data-prompt="${f.k}" rows="2" maxlength="300" placeholder="${esc(f.ph)}">${esc(pr[f.k] || '')}</textarea></div>`).join('')}
            <div class="ohni-sheet-foot"><button class="ohni-link" data-act="clear-prompts" data-arm-text="再点清空">全部清空</button><button class="ohni-btn primary" data-act="open-settings">完成</button></div>`;
        } else if (sh.type === 'profile') {
            const d = sh.draft || {}, nm = d.name || sh.base.name;
            inner = `<div class="ohni-sheet-title">EDIT PROFILE<small>编辑主页</small></div>
            <div class="ohni-pe-av">${avatarHTML(d.avatar || sh.base.avatar, nm, 72)}
                <div class="ohni-pe-btns"><label class="ohni-btn soft ohni-filebtn">选择头像<input type="file" id="ohni-pe-file" accept="image/*" hidden></label>${d.avatar ? '<button class="ohni-link" data-act="pe-clear-av">用默认头像</button>' : ''}</div></div>
            <div class="ohni-pf"><div class="ohni-pf-h"><b>名称</b><small>NAME</small></div><input class="ohni-alias ohni-pe-input" id="ohni-pe-name" maxlength="16" autocomplete="off" placeholder="${esc(sh.base.name)}" value="${esc(d.name || '')}" /></div>
            <div class="ohni-pf"><div class="ohni-pf-h"><b>签名</b><small>BIO</small></div><input class="ohni-alias ohni-pe-input" id="ohni-pe-bio" maxlength="30" autocomplete="off" placeholder="例如：什么都可以问我" value="${esc(d.bio || '')}" /></div>
            <div class="ohni-sheet-desc">只改变在 Oh!匿 里的显示，聊天里的名字和头像不受影响。留空就用默认的。</div>
            <div class="ohni-sheet-foot"><button class="ohni-link" data-act="pe-reset" data-arm-text="再点恢复默认">恢复默认</button><button class="ohni-btn primary" data-act="pe-save">保存</button></div>`;
        } else if (sh.type === 'guess') {
            const ow = sh.owner || state.owner, card = cardsOf(ow).find(x => x.id === sh.id), list = chars().filter(c => c.id !== ow);
            if (!card) return '';
            inner = `<div class="ohni-sheet-title">GUESS WHO<small>猜猜是谁</small></div>
            <div class="ohni-sheet-quote">「${esc(clip(card.text, 60))}」<small>—— ${esc(card.from.alias || card.from.nick)}</small></div>
            <div class="ohni-pick">${list.map(c => `<button class="ohni-pick-item" data-act="guess-pick" data-id="${esc(card.id)}" data-char="${esc(c.id)}">${avatarHTML(charProf(c).avatar, charProf(c).name, 40)}<span>${esc(charProf(c).name)}</span></button>`).join('')}<button class="ohni-pick-item" data-act="guess-pick" data-id="${esc(card.id)}" data-char="">${maskHTML(40)}<span>只是普通网友</span></button></div>
            <div class="ohni-sheet-foot"><button class="ohni-link" data-act="guess-skip" data-id="${esc(card.id)}">不猜了，直接揭晓</button><button class="ohni-link" data-act="close-sheet">取消</button></div>`;
        } else if (sh.type === 'comment') {
            const canReply = sh.owner !== 'me';
            inner = `<div class="ohni-sheet-title">COMMENT<small>我也评论</small></div>
            <div class="ohni-sheet-desc">你扮成一个围观网友留言${canReply ? '，也可以让箱主回复你' : ''}。</div>
            <div class="ohni-chips"><button class="ohni-chip${sh.identity === 'named' ? ' on' : ''}" data-act="cm-identity" data-v="named">署名 · ${esc(meInfo().name)}</button><button class="ohni-chip${sh.identity === 'anon' ? ' on' : ''}" data-act="cm-identity" data-v="anon">匿名网友</button></div>
            ${sh.identity === 'anon' ? `<div class="ohni-aliasrow"><input class="ohni-alias" id="ohni-cm-alias" maxlength="12" autocomplete="off" placeholder="自己起个马甲，留空则随机" value="${esc(sh.alias || '')}" /><button class="ohni-btn soft" data-act="cm-roll">随机一个</button></div>` : ''}
            <textarea class="ohni-ta" id="ohni-cm-text" rows="2" maxlength="80" placeholder="想说点什么？">${esc(sh.text || '')}</textarea>
            <div class="ohni-sheet-foot big">${canReply ? '<button class="ohni-btn primary" data-act="do-comment" data-v="reply">发表并让 TA 回复</button><button class="ohni-btn soft" data-act="do-comment" data-v="plain">只发表</button>' : '<button class="ohni-btn primary" data-act="do-comment" data-v="plain">发表</button>'}<button class="ohni-btn ghost" data-act="close-sheet">取消</button></div>`;
        } else if (sh.type === 'revealed') {
            const ow = sh.owner || state.owner, card = cardsOf(ow).find(x => x.id === sh.id);
            if (!card) return '';
            if (anonNpc(card)) {
                inner = `<div class="ohni-sheet-title">${card.guessOk === false ? '猜错了' : '揭晓'}<small>REVEALED</small></div>
                <div class="ohni-reveal-box">${maskHTML(56)}<span class="ohni-reveal-arrow">→</span>${avatarHTML('', card.from.nick, 56, card.from.color)}</div>
                <div class="ohni-reveal-name">「${esc(card.from.nick)}」只是个 <b>路过的网友</b></div>
                <div class="ohni-sheet-foot big"><button class="ohni-btn ghost" data-act="close-sheet">好吧</button></div>`;
            } else {
            const c = findChar(card.from.charId), nm = c ? nameOf(c) : 'TA';
            const head = card.guessOk === true ? '猜对啦' : (card.guessOk === false ? '不是你猜的那位' : '揭晓');
            inner = `<div class="ohni-sheet-title">${esc(head)}<small>REVEALED</small></div>
            <div class="ohni-reveal-box">${maskHTML(56)}<span class="ohni-reveal-arrow">→</span>${c ? avatarHTML(charProf(c).avatar, nm, 56) : maskHTML(56)}</div>
            <div class="ohni-reveal-name">「${esc(card.from.alias)}」其实是 <b>${esc(nm)}</b></div>
            ${card.from.slip ? `<div class="ohni-sheet-desc">破绽：${esc(card.from.slip)}</div>` : ''}
            <div class="ohni-sheet-foot big"><button class="ohni-btn primary" data-act="open-forward" data-id="${esc(card.id)}" data-owner="${esc(ow)}">转发到聊天，当面戳穿</button><button class="ohni-btn ghost" data-act="close-sheet">先放着</button></div>`;
            }
        } else if (sh.type === 'forward') {
            const card = cardsOf(sh.owner).find(x => x.id === sh.id), list = chars();
            if (!card) return '';
            const target = sh.target || (list[0] && list[0].id);
            const tc = findChar(target);
            inner = `<div class="ohni-sheet-title">FORWARD<small>转发到聊天</small></div>
            <div class="ohni-sheet-quote">「${esc(clip(card.text, 70))}」${card.answer ? `<small>${esc(clip(card.answer.text, 70))}</small>` : ''}</div>
            ${list.length > 1 ? `<div class="ohni-chips">${list.map(c => `<button class="ohni-chip${c.id === target ? ' on' : ''}" data-act="fwd-target" data-char="${esc(c.id)}">${esc(nameOf(c))}</button>`).join('')}</div>` : ''}
            <textarea class="ohni-ta" id="ohni-fwd-note" rows="2" maxlength="80" placeholder="想对 ${esc(tc ? nameOf(tc) : 'TA')} 说点什么？（可不填）">${esc(sh.note || '')}</textarea>
            <div class="ohni-sheet-foot big"><button class="ohni-btn primary" data-act="do-forward">转发给 ${esc(tc ? nameOf(tc) : 'TA')}</button><button class="ohni-btn ghost" data-act="close-sheet">取消</button></div>`;
        }
        return `<div class="ohni-overlay" data-act="close-sheet-bg"><div class="ohni-sheet" data-sheet="${esc(sh.type)}">${inner}</div></div>`;
    }

    function render() {
        const root = $('ohni-root');
        if (!root || typeof db === 'undefined' || !db) return;
        const old = root.querySelector('.ohni-scroll'), top = old ? old.scrollTop : 0;
        try {
            root.innerHTML = (state.view === 'box' ? boxHTML() : homeHTML()) + sheetHTML();
        } catch (e) { console.error('[Oh!匿] render', e); root.innerHTML = '<div class="ohni-empty">页面出了点问题<small>' + esc(e && e.message) + '</small></div>'; return; }
        const sc = root.querySelector('.ohni-scroll');
        if (sc && top) sc.scrollTop = top;
    }

    // 箱子 / 广场：滑块跟手 + 内容左右滑入（不整页重绘；不会触发任何 AI 请求）
    function switchHomeTab(v) {
        if (v === state.homeTab) return;
        const root = $('ohni-root'), body = root && root.querySelector('#ohni-hbody'), seg = root && root.querySelector('.ohni-seg');
        const dirIn = v === 'plaza' ? 'r' : 'l';
        state.homeTab = v;
        if (!body || !seg || state.view !== 'home') { render(); return; }
        seg.dataset.on = v;
        seg.querySelectorAll('.ohni-seg-b').forEach(b => b.classList.toggle('on', b.dataset.v === v));
        const swap = () => {
            body.className = 'ohni-hbody in-' + dirIn;
            body.innerHTML = homeBodyNow();
            void body.offsetWidth;
            body.className = 'ohni-hbody in-' + dirIn + ' go';
            setTimeout(() => { body.className = 'ohni-hbody'; }, 260);
        };
        const reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
        if (reduce) { body.innerHTML = homeBodyNow(); return; }
        body.className = 'ohni-hbody out-' + dirIn;
        setTimeout(swap, 130);
    }

    // ───────────────────────── 事件 ─────────────────────────
    function onClick(e) {
        const t = e.target.closest('[data-act]');
        if (!t || !$('ohni-root').contains(t)) return;
        const act = t.dataset.act, id = t.dataset.id, v = t.dataset.v;
        if (act === 'close-sheet-bg') { if (e.target === t) { state.sheet = null; render(); } return; }
        switch (act) {
            case 'exit': { state.sheet = null; const to = (prevScreen && $(prevScreen) && prevScreen !== 'phone-screen') ? prevScreen : 'chat-list-screen'; if (typeof switchScreen === 'function') switchScreen(to); break; }
            case 'back': state.view = 'home'; state.openId = null; render(); break;
            case 'open-box': state.view = 'box'; state.owner = t.dataset.owner; state.tab = pending(cardsOf(state.owner)).length ? 'inbox' : 'done'; state.openId = null; render(); break;
            case 'edit-profile': {
                const ow = t.dataset.owner, base = ow === 'me' ? { name: meInfo().name, avatar: meInfo().avatar } : { name: nameOf(findChar(ow)), avatar: findChar(ow).avatar };
                const cur = (ow === 'me' ? store().me.profile : charBox(findChar(ow)).profile) || {};
                state.sheet = { type: 'profile', owner: ow, base, draft: { name: cur.name || '', avatar: cur.avatar || '', bio: cur.bio || '' } }; render(); break;
            }
            case 'pe-clear-av': if (state.sheet) { state.sheet.draft.avatar = ''; render(); } break;
            case 'pe-reset': if (arm(t)) { const ow = state.sheet.owner; if (ow === 'me') delete store().me.profile; else delete charBox(findChar(ow)).profile; persist(); state.sheet = null; render(); toast('已恢复默认'); } break;
            case 'pe-save': {
                const ow = state.sheet.owner, d = state.sheet.draft, val = { name: clip(cleanText(d.name), 16), avatar: d.avatar || '', bio: clip(cleanText(d.bio), 30) };
                if (ow === 'me') store().me.profile = val; else charBox(findChar(ow)).profile = val;
                persist(); state.sheet = null; render(); toast('主页已更新'); break;
            }
            case 'open-prompts': state.sheet = { type: 'prompts' }; render(); break;
            case 'clear-prompts': if (arm(t)) { store().settings.prompts = {}; persist(); render(); toast('已清空'); } break;
            case 'open-settings': state.sheet = { type: 'settings' }; render(); break;
            case 'close-sheet': state.sheet = null; render(); break;
            case 'set-npc': store().settings.npc = !store().settings.npc; persist(); render(); break;
            case 'set-sync': store().settings.sync = !store().settings.sync; chars().forEach(c => { if (Array.isArray(c.history)) syncToChat(c); }); persist(); render(); break;
            case 'set-splash': store().settings.splash = !store().settings.splash; persist(); render(); break;
            case 'set-crowd': store().settings.crowd = !store().settings.crowd; persist(); render(); break;
            case 'plaza-filter': state.plazaFilter = v; render(); break;
            case 'refresh-plaza': if (arm(t)) genPlaza(); break;
            case 'clear-plaza': if (arm(t)) { store().plaza.cards = []; persist(); state.openId = null; render(); toast('广场已清空'); } break;
            case 'home-tab': switchHomeTab(v); break;
            case 'open-box-done': state.view = 'box'; state.owner = t.dataset.owner; state.tab = 'done'; state.openId = null; render(); break;
            case 'like': { const card = cardsOf(t.dataset.owner || state.owner).find(x => x.id === id); if (card) { card.liked = !card.liked; persist(); render(); } break; }
            case 'gen-comments': if (arm(t)) genComments(t.dataset.owner || state.owner, id); break;
            case 'set-tone': store().settings.tone = v; persist(); render(); break;
            case 'tab': state.tab = v; render(); break;
            case 'open-comment': state.sheet = { type: 'comment', owner: t.dataset.owner || state.owner, id, identity: 'anon', alias: '', text: '' }; render(); break;
            case 'cm-identity': if (state.sheet) { state.sheet.identity = v; render(); } break;
            case 'cm-roll': if (state.sheet) { state.sheet.alias = makeAlias(); render(); } break;
            case 'do-comment': sendComment(v === 'reply'); break;
            case 'ask-reply': { const ow = t.dataset.owner || state.owner, cd = cardsOf(ow).find(x => x.id === id), cm = cd && (cd.comments || []).find(x => x.id === t.dataset.cm); if (cd && cm) replyToComment(ow, cd, cm); break; }
            case 'roll-alias': state.alias = makeAlias(); render(); break;
            case 'identity': state.identity = v; render(); break;
            case 'toggle-open': state.openId = state.openId === id ? null : id; render(); break;
            case 'toggle-composer': state.composerOpen = !state.composerOpen; render(); if (state.composerOpen) { const d = $('ohni-draft'); if (d) { try { d.focus(); } catch (e) { } } } break;
            case 'send': sendAsk(); break;
            case 'answer': submitAnswer(id); break;
            case 'del': if (arm(t)) deleteCard(id); break;
            case 'collect': if (arm(t)) {
                const me = state.owner === 'me', canM = me ? chars().length > 0 : chars().length > 1, npcOn = store().settings.npc;
                const mystery = canM && (!npcOn || Math.random() < 0.25);
                if (mystery) { if (me) genDisguise(); else genCharAsk(state.owner); } else if (npcOn) genNpc(state.owner); else toast('网友提问已关闭，且没有其他角色可以来问');
            } break;
            case 'gen-npc': if (arm(t)) genNpc(state.owner); break;
            case 'ask-ai': { const c = findChar(state.owner), card = cardsOf(state.owner).find(x => x.id === id); if (c && card) answerCards(c, [card]); break; }
            case 'ask-ai-all': if (arm(t)) { const c = findChar(state.owner); if (c) answerCards(c, pending(cardsOf(state.owner))); } break;
            case 'gen-disguise': if (arm(t)) genDisguise(); break;
            case 'gen-char-ask': if (arm(t)) genCharAsk(state.owner); break;
            case 'open-guess': state.sheet = { type: 'guess', id, owner: t.dataset.owner || state.owner }; render(); break;
            case 'guess-pick': revealCard((state.sheet && state.sheet.owner) || state.owner, id, t.dataset.char || null); break;
            case 'guess-skip': revealCard((state.sheet && state.sheet.owner) || state.owner, id, null); break;
            case 'open-forward': {
                const ow = t.dataset.owner || state.owner, card = cardsOf(ow).find(x => x.id === id); if (!card) break;
                let target = null;
                if (card.from.kind === 'char') target = card.from.charId; else if (ow !== 'me' && ow !== 'plaza') target = ow; else target = (chars()[0] || {}).id;
                state.sheet = { type: 'forward', owner: ow, id, target, note: (card.from.kind === 'char' && card.revealed && !card.from.named) ? '这个匿名的，是你吧？' : '' };
                render(); break;
            }
            case 'fwd-target': { const n = $('ohni-fwd-note'); if (state.sheet) { state.sheet.target = t.dataset.char; if (n) state.sheet.note = n.value; } render(); break; }
            case 'do-forward': {
                const sh = state.sheet; if (!sh) break;
                const card = cardsOf(sh.owner).find(x => x.id === sh.id), n = $('ohni-fwd-note');
                if (!card) break;
                const tc = findChar(sh.target);
                forwardCard(sh.owner, card, sh.target, n ? n.value.trim() : '').then(ok => {
                    if (!ok) return;
                    state.sheet = null; render();
                    toast(`已转发给 ${tc ? nameOf(tc) : 'TA'}，去聊天里看看 TA 怎么说`);
                });
                break;
            }
            case 'goto-chat': if (typeof openChatRoom === 'function' && findChar(t.dataset.char)) openChatRoom(t.dataset.char, 'private'); break;
        }
    }
    function onInput(e) {
        const t = e.target;
        if (t.dataset && t.dataset.prompt) { store().settings.prompts[t.dataset.prompt] = t.value; clearTimeout(onInput._t); onInput._t = setTimeout(persist, 600); }
        else if (t.id === 'ohni-pe-name' && state.sheet) state.sheet.draft.name = t.value;
        else if (t.id === 'ohni-pe-bio' && state.sheet) state.sheet.draft.bio = t.value;
        else if (t.id === 'ohni-alias') state.alias = t.value;
        else if (t.id === 'ohni-cm-alias' && state.sheet) state.sheet.alias = t.value;
        else if (t.id === 'ohni-cm-text' && state.sheet) state.sheet.text = t.value;
        else if (t.id === 'ohni-draft') { state.draft = t.value; const c = $('ohni-count'); if (c) c.textContent = `${t.value.length}/140`; }
        else if (t.dataset && t.dataset.ans) state.ans[t.dataset.ans] = t.value;
        else if (t.id === 'ohni-fwd-note' && state.sheet) state.sheet.note = t.value;
    }
    function onKey(e) {
        if (e.target.id === 'ohni-egg-input' && e.key === 'Enter') {
            const q = e.target.value.trim();
            if (q === EGG_WORD) { e.target.value = ''; state.sheet = null; render(); if (typeof loadCommunityDetail === 'function') loadCommunityDetail(); else toast('彩蛋暂时打不开'); }
            else if (q) toast(`试试搜索 "${EGG_WORD}" 吧！`);
        }
    }

    // ───────────────────────── 初始化 ─────────────────────────
    // 进入 Oh!匿 时是全屏的（隐藏底栏，像独立 APP）；左上角的返回键回到进来之前的页面
    let prevScreen = null;
    // ───────────────────────── 开屏动画 ─────────────────────────
    // 「!」Q 弹地掉下来 → 往旁边挤开 → 「Oh」「匿」依次果冻般弹出 → 淡出。点一下任何地方可以跳过；设置里可以关。
    let navEntry = false, splashTimers = [];
    function endSplash(fast) {
        const el = document.getElementById('ohni-splash'); splashTimers.forEach(clearTimeout); splashTimers = [];
        if (!el) return;
        if (fast) {
            // 渐隐的同时，首页内容从下往上依次浮现，衔接得柔和一点
            el.classList.add('out'); document.body.classList.add('ohni-entering');
            splashTimers.push(setTimeout(() => el.remove(), 800));
            splashTimers.push(setTimeout(() => document.body.classList.remove('ohni-entering'), 1500));
        } else el.remove();
    }
    function playSplash() {
        if (!store().settings.splash) return;
        endSplash(false);
        const el = document.createElement('div'); el.id = 'ohni-splash'; el.className = 'ohni-splash';
        el.innerHTML = `<div class="ohni-sp-word"><span class="ohni-sp-l"><b>O</b><b>h</b></span><span class="ohni-sp-bx"><span class="ohni-sp-bang">!</span></span><span class="ohni-sp-r">匿</span></div><div class="ohni-sp-sub">ANONYMOUS · Q&amp;A · BOX</div><div class="ohni-sp-skip">TAP TO SKIP</div>`;
        el.addEventListener('click', () => endSplash(true));
        document.body.appendChild(el);
        // 「!」一开始在屏幕正中，最后落在 Oh!匿 的第三个位置：量出要横移多少，动画只用 transform（不触发排版，所以不卡）
        try { const wd = el.querySelector('.ohni-sp-word').getBoundingClientRect(), bg = el.querySelector('.ohni-sp-bx').getBoundingClientRect(); el.style.setProperty('--dx', ((wd.left + wd.width / 2) - (bg.left + bg.width / 2)).toFixed(1) + 'px'); } catch (e) { }
        splashTimers.push(setTimeout(() => endSplash(true), 2700));
    }
    // 副 API：在「API 设置 → 副 API → 使用范围」里补一个「Oh!匿」勾选项（不需要改 index.html；已经有就不重复加）
    // 保存 / 读取由设置页自己的通用逻辑处理（它会遍历所有 data-secondary-route 勾选项）
    function injectSecondaryRoute() {
        try {
            if (document.querySelector('[data-secondary-route="ohni"]')) return;
            const ref = document.querySelector('[data-secondary-route]');
            if (!ref || !ref.parentElement || !ref.parentElement.parentElement) return;
            const lab = document.createElement('label'), box = document.createElement('input');
            box.type = 'checkbox'; box.dataset.secondaryRoute = 'ohni';
            try { const sec = db && db.apiSettings && db.apiSettings.secondary; box.checked = !!(sec && sec.routes && sec.routes.ohni); } catch (e) { }
            lab.appendChild(box); lab.appendChild(document.createTextNode(' Oh!匿（匿名提问箱）'));
            ref.parentElement.parentElement.appendChild(lab);
        } catch (e) { console.error('[Oh!匿] secondary route', e); }
    }
    function setup() {
        injectSecondaryRoute();
        const screen = $('phone-screen'), root = $('ohni-root');
        if (!screen || !root || root.dataset.ready) return;
        root.dataset.ready = '1';
        root.addEventListener('click', onClick);
        root.addEventListener('input', onInput);
        root.addEventListener('keydown', onKey);
        // 选择头像：裁成正方形并压缩，存成小图（不占太多空间）
        root.addEventListener('change', e => {
            const t = e.target;
            if (!t || t.id !== 'ohni-pe-file' || !t.files || !t.files[0] || !state.sheet) return;
            const fr = new FileReader();
            fr.onload = () => {
                const img = new Image();
                img.onload = () => {
                    try {
                        const S = 256, cv = document.createElement('canvas'); cv.width = cv.height = S;
                        const m = Math.min(img.width, img.height), sx = (img.width - m) / 2, sy = (img.height - m) / 2;
                        cv.getContext('2d').drawImage(img, sx, sy, m, m, 0, 0, S, S);
                        if (state.sheet && state.sheet.type === 'profile') { state.sheet.draft.avatar = cv.toDataURL('image/jpeg', 0.85); render(); }
                    } catch (err) { toast('这张图片处理失败了'); }
                };
                img.onerror = () => toast('这张图片打不开');
                img.src = fr.result;
            };
            fr.readAsDataURL(t.files[0]);
        });
        // 每次进入这个页面（含从彩蛋页返回）就刷新一次界面；只是重新画，不会调用 AI
        document.addEventListener('click', e => {
            const b = e.target.closest && e.target.closest('#global-bottom-nav .nav-item[data-target="phone-screen"]');
            if (b) { const a = document.querySelector('.screen.active'); if (a && a.id !== 'phone-screen') { prevScreen = a.id; navEntry = true; } }
        }, true);
        const mo = new MutationObserver(() => { const on = screen.classList.contains('active'); document.body.classList.toggle('ohni-full', on); if (on) { render(); if (navEntry) { navEntry = false; playSplash(); } } else navEntry = false; });
        mo.observe(screen, { attributes: true, attributeFilter: ['class'] });
        if (screen.classList.contains('active')) { document.body.classList.add('ohni-full'); render(); }
    }
    // ───────────────────────── 聊天室里的转发卡片 ─────────────────────────
    // 转发的消息本体仍是一段文字（AI 靠它理解），聊天室渲染气泡时，这里把它换成一张好看的问答卡片。不需要改聊天室的代码。
    // 聊天室里是一张小卡片（只露出一行问、一行答），点一下弹出小窗看完整内容
    function cardHTMLForChat(oc) {
        return `<div class="ohni-fc"><div class="ohni-fc-top"><span>Oh!匿</span><em>${esc(oc.place || '')}</em></div>
            <div class="ohni-fc-line"><b>Q</b><span>${esc(oc.q || '')}</span></div>
            ${oc.a ? `<div class="ohni-fc-line a"><b>A</b><span>${esc(oc.a)}</span></div>` : ''}
            <div class="ohni-fc-more">${oc.cm && oc.cm.length ? oc.cm.length + ' COMMENTS · ' : ''}点开查看 · TAP</div></div>`;
    }
    function openChatCard(oc) {
        const old = document.getElementById('ohni-fc-modal'); if (old) old.remove();
        const m = document.createElement('div'); m.id = 'ohni-fc-modal'; m.className = 'ohni-fc-modal';
        m.innerHTML = `<div class="ohni-fc-pop" role="dialog"><div class="ohni-fc-top"><span>Oh!匿</span><em>${esc(oc.place || '')}</em></div>
            <div class="ohni-fc-q"><small>${esc(oc.asker || '匿名')} 问</small><p>${esc(oc.q || '')}</p></div>
            ${oc.a ? `<div class="ohni-fc-a"><small>${esc(oc.answerer || '')} 答</small><p>${esc(oc.a)}</p></div>` : ''}
            ${(oc.cm && oc.cm.length) ? `<div class="ohni-fc-cm"><small>围观 · ${oc.cm.length} COMMENTS</small>${oc.cm.map(x => `<p><b>${esc(x.nick)}</b>${esc(x.text)}${x.r ? `<em class="ohni-fc-re">↳ ${esc(x.r.by)}：${esc(x.r.t)}</em>` : ''}</p>`).join('')}</div>` : ''}
            ${oc.note ? `<div class="ohni-fc-note">${esc(oc.note)}</div>` : ''}
            <button class="ohni-fc-close" type="button">关闭</button></div>`;
        m.addEventListener('click', e => { if (e.target === m || (e.target.closest && e.target.closest('.ohni-fc-close'))) m.remove(); });
        document.body.appendChild(m);
    }
    // 引用了转发卡片的消息：被引用那块原本只会显示 AI 引用的某一句（比如你的回答），这里改成显示整张卡片的摘要，点一下可以看详情
    function fixQuote(w, m, ch) {
        const qd = w.querySelector('.quoted-message');
        if (!qd || qd.dataset.ohniQ) return;
        const q = m.quote || {}, hist = (ch && ch.history) || [];
        let src = q.messageId ? hist.find(x => x.id === q.messageId && x.ohniCard) : null;
        if (!src && q.content) {
            const n = String(q.content).replace(/\s+/g, '');
            if (n.length >= 2) src = hist.slice(-80).reverse().find(x => x.ohniCard && [x.ohniCard.q, x.ohniCard.a, x.ohniCard.note].some(t => t && String(t).replace(/\s+/g, '').includes(n)));
        }
        if (!src) return;
        const oc = src.ohniCard, tx = qd.querySelector('.quoted-text');
        qd.dataset.ohniQ = '1';
        if (tx) tx.textContent = `Oh!匿｜${clip(oc.q || '', 26)}${oc.a ? ' → ' + clip(oc.a, 26) : ''}`;
        qd.style.cursor = 'pointer';
        qd.addEventListener('click', e => { e.stopPropagation(); e.preventDefault(); openChatCard(oc); }, true);
    }
    // 角色主动转发：消息里出现 〔Oh!匿转发#编号〕 → 还原成卡片（并把消息内容改成完整文字，让角色之后还记得转发了什么）
    function resolveCharForward(ch, m) {
        const mt = String(m.content || '').match(/〔\s*Oh!匿转发\s*#?\s*(\d+)\s*〕/);
        if (!mt) return false;
        const box = charBox(ch), ref = (box.fwdMap || [])[+mt[1] - 1], card = ref && cardsOf(ref.owner).find(x => x.id === ref.id);
        if (!card || !card.answer) return false;
        const my = cleanBracket(meInfo(ch).name), ta = cleanBracket(nameOf(ch)), own = ref.owner === ch.id;
        const place = own ? `${ta}的提问箱` : `${my}的提问箱`;
        const f = card.from;
        const asker = f.kind === 'me' ? (f.anon ? `「${cleanBracket(f.alias || '匿名网友')}」` : my) : (f.kind === 'char' ? (f.named ? cleanBracket(f.alias) : `「${cleanBracket(f.alias)}」`) : `「${cleanBracket(f.nick || '网友')}」`);
        const answerer = own ? ta : my;
        const cms = cmList(card), lines = [`【Oh!匿 · ${place}】`, `${asker} 问：${cleanBracket(card.text)}`, `${answerer} 答：${cleanBracket(card.answer.text)}`];
        if (cms.length) lines.push(cmLine(cms));
        const content = `[${ch.realName || ta}的消息：${lines.join('\n')}]`;
        m.content = content; m.parts = [{ type: 'text', text: content }];
        m.ohniCard = { place, asker: asker.replace(/[「」]/g, ''), q: clip(cleanBracket(card.text), 200), answerer, a: clip(cleanBracket(card.answer.text), 300), cm: cms, note: '' };
        card.charForwarded = Date.now();
        if (!own && f.kind === 'char' && !f.named && f.charId === ch.id && !card.revealed) { card.revealed = true; card.guessId = null; card.guessOk = null; }
        persist();
        return true;
    }
    function decorateChat(w) {
        if (!w || w.nodeType !== 1) return;
        const id = w.dataset && w.dataset.id;
        if (!id || !/^msg_/.test(id)) return;
        let m = null, ch = null;
        try {
            ch = (typeof db !== 'undefined' && typeof currentChatId !== 'undefined') ? (db.characters || []).find(x => x.id === currentChatId) : null;
            m = ch && Array.isArray(ch.history) ? ch.history.find(x => x.id === id) : null;
        } catch (e) { }
        if (!m) return;
        if (m.quote) { try { fixQuote(w, m, ch); } catch (e) { } }
        if (m.role === 'assistant' && !m.ohniCard) { try { resolveCharForward(ch, m); } catch (e) { console.error('[Oh!匿] charFwd', e); } }
        if (!m.ohniCard || w.dataset.ohniDone) return;
        const bub = w.querySelector('.message-bubble');
        if (!bub) return;
        w.dataset.ohniDone = '1';
        const time = bub.querySelector('.message-time');
        bub.classList.add('ohni-fwd');
        bub.innerHTML = cardHTMLForChat(m.ohniCard);
        const oc = m.ohniCard;
        bub.addEventListener('click', e => { e.stopPropagation(); openChatCard(oc); });
    }
    function installChatCards() {
        if (window.__ohniChatHook) return;
        window.__ohniChatHook = true;
        const scan = n => { if (n.nodeType !== 1) return; if (n.classList.contains('message-wrapper')) decorateChat(n); else if (n.querySelectorAll) n.querySelectorAll('.message-wrapper').forEach(decorateChat); };
        new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(scan))).observe(document.body, { childList: true, subtree: true });
        document.querySelectorAll('.message-wrapper').forEach(decorateChat);
    }
    window.setupOhniModule = setup;
    window.OhNi = { render, state, splash: playSplash, sync: syncToChat };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => { setup(); installChatCards(); }); else { setup(); installChatCards(); }
})();
