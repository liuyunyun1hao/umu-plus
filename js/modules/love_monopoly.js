// 小游戏：恋爱大富翁——两个人玩的迷你版（20 格、两颗骰子、认领约会地点、收租、心动卡、小任务、道具卡）。可以边玩边聊。
// 两个主题包：日常·甜甜 / 深夜·微醺（18+ 确认；内容暧昧撩人但不露骨）。地点名称、小故事、小任务都可以自订。
// 流程：你的回合全部在窗口里点；轮到 char 时，系统在它回复之前替它掷骰、走格子、收租付租（结果写进提示词）；
//       只有“认领空地 / 布置地点”这类决定交给 char 自己：它在回复里发 [名字认领] / [名字放弃] / [名字布置] / [名字不布置]（和抽鬼牌的指令一样），
//       它没表态的话，下次回复前系统按默认规则替它决定。
// 结局：回合数用完（或有人心动值归零）比总资产，多的赢（没有许愿环节）。
// 状态：chat.monoGame
(function () {
    'use strict';
    const ID = 'mono', STYLE_ID = 'mn-style', CFG_KEY = 'uwu_mono_cfg', CUST_KEY = 'uwu_mono_cust', ADULT_KEY = 'uwu_mono_adult';
    const SALARY = 200, START_CASH = 1000, REST_GAIN = 40, TAX = 80;
    const CMD_RE = /\[[^\[\]]{0,40}?(不布置|布置|认领|放弃|送给你|买单|不买|撒娇|自己付|免租|不免|付租)\s*\]/;
    const ITEMS = { coax: '撒娇卡', remote: '遥控卡', soothe: '哄哄卡' };
    const ITEM_DESC = { coax: '付租金（≥40）时自动生效，免付一次', remote: '掷骰前使用，自己指定点数（2–12）', soothe: '被关进冷战角时可以直接离开；平时也能用来“哄 TA”（TA 心动值 +60；TA 在冷战角的话就一起和好）' };

    // ---------- 图标 ----------
    const SV = (b, f) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" ${f ? 'fill="currentColor"' : 'fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"'}>${b}</svg>`;
    const HEART = SV('<path d="M12 21s-8-5-8-11a4.5 4.5 0 0 1 8-2.8A4.5 4.5 0 0 1 20 10c0 6-8 11-8 11z"/>', 1);
    const SPARK = SV('<path d="M12 2c.8 5 3.4 7.600 9 8.500-5.600.9-8.200 3.500-9 8.500-.8-5-3.400-7.600-9-8.500C8.600 9.600 11.200 7 12 2z"/>', 1);
    const TICON = {
        start: SV('<path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z"/><path d="M9.500 20v-5.500h5V20"/>'),
        card: SV('<rect x="5" y="3.500" width="14" height="17" rx="3"/><path d="M12 15.500s-3.200-2-3.200-4.300a1.800 1.800 0 0 1 3.200-1.100 1.800 1.800 0 0 1 3.200 1.100c0 2.300-3.200 4.300-3.200 4.300z"/>'),
        task: SV('<path d="M12 3c.8 4.600 3.400 7.200 8 8-4.600.8-7.200 3.400-8 8-.8-4.600-3.400-7.200-8-8 4.600-.8 7.200-3.400 8-8z"/>'),
        tax: SV('<path d="M6 3.500h12v17l-3-2-3 2-3-2-3 2z"/><path d="M9 8h6M9 12h6"/>'),
        cold: SV('<path d="M7 17a4 4 0 0 1-.4-8A5.500 5.500 0 0 1 17 8.500 3.800 3.800 0 0 1 17 17z"/><path d="M12.500 11.500l-2 3h3l-2 3"/>'),
        rest: SV('<path d="M20 14.500A8 8 0 1 1 9.500 4a6.500 6.500 0 0 0 10.500 10.500z"/>')
    };
    const MONO_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none" /><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><path d="M4 11l8-7 8 7v8a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1z" /><path d="M12 17.200s-3-1.900-3-4a1.700 1.700 0 0 1 3-1 1.700 1.700 0 0 1 3 1c0 2.100-3 4-3 4z" /></g></svg>`;
    window.__gmIcons = Object.assign(window.__gmIcons || {}, { mono: MONO_ICON });

    // ---------- 地图 / 主题包 ----------
    const LAYOUT = ['start', 'p', 'p', 'card', 'p', 'task', 'p', 'p', 'tax', 'p', 'cold', 'p', 'card', 'p', 'p', 'rest', 'p', 'task', 'p', 'p'];
    const GRP = ['food', 'food', 'food', 'fun', 'fun', 'fun', 'rom', 'rom', 'rom', 'trip', 'trip', 'trip'];
    const PRICES = [100, 100, 120, 140, 140, 160, 180, 200, 200, 240, 260, 280];
    const GNAME = { food: '美食', fun: '玩乐', rom: '浪漫', trip: '旅行' };
    const PACKS = {
        day: {
            id: 'day', name: '日常·甜甜', cur: '心动值', wishHint: '甜一点',
            props: ['街角咖啡', '热辣火锅', '夜市小吃', '电影院', '游乐园', '水族馆', '海边漫步', '观星台', '摩天轮', '温泉民宿', '雪山木屋', '花田'],
            sp: { start: '家', card: '心动卡', task: '小任务', tax: '买单', cold: '冷战角', rest: '回忆长椅' },
            cards: [
                { t: '约会成功', d: '今天的约会超顺利', fx: { cash: 80 } },
                { t: '惊喜礼物', d: '一份藏了好久的小惊喜', fx: { take: 50 } },
                { t: '想你了', d: '突然好想马上见到对方', fx: { toPartner: 1 } },
                { t: '突然下雨', d: '躲进屋檐下，慢慢等雨停', fx: { skip: 1 } },
                { t: '牵手散步', d: '并肩走了一小段路，心情都变好了', fx: { both: 60 } },
                { t: '吵架啦', d: '一点小事闹了别扭', fx: { cold: 1 } },
                { t: '撒娇成功', d: '软软地说了一句就被原谅了', fx: { item: 'coax' } },
                { t: '乱买东西', d: '看到可爱的就忍不住', fx: { cash: -70 } },
                { t: '好心情', d: '脚步都变轻快了', fx: { moveBy: 3 } },
                { t: '迷路了', d: '走着走着拐错了路口', fx: { moveBy: -3 } },
                { t: '收到哄哄卡', d: '一张写着“对不起”的小卡片', fx: { item: 'soothe' } },
                { t: '收到遥控卡', d: '今天的好运可以自己决定', fx: { item: 'remote' } },
                { t: '纪念日', d: '值得好好庆祝的日子', fx: { cash: 120 } },
                { t: '请客买单', d: '说好了这顿我请', fx: { give: 60 } }
            ],
            tasks: ['夸对方三句，要具体一点', '叫一声只有你们才懂的昵称', '说一个最喜欢对方的瞬间', '给对方说一句晚安（文字描述语气也行）', '用三个词形容对方，每个词都要说理由', '说一件你们一起做过、最想再来一次的事', '对对方撒娇一分钟', '坦白一个可爱的小秘密', '讲讲第一次见面时你的心情', '说说下次约会你想去哪、做什么', '给对方一个想象中的抱抱，并描述它', '说一句只对对方说的情话'],
            wishes: []
        },
        night: {
            id: 'night', name: '深夜·微醺', cur: '悸动值', wishHint: '可以暧昧一点',
            props: ['小酒馆', '深夜拉面', '威士忌吧', '午夜电影', '爵士俱乐部', '霓虹街角', '天台夜景', '海边篝火', '深夜公路', '山间木屋', '海景套房', '私汤温泉'],
            sp: { start: '家', card: '悸动卡', task: '真心话', tax: '吃醋税', cold: '冷战角', rest: '沙发' },
            cards: [
                { t: '微醺来袭', d: '一杯下肚，心情刚刚好', fx: { cash: 80 } },
                { t: '偷偷塞给你', d: '指尖碰到的那一下，心跳漏了一拍', fx: { take: 50 } },
                { t: '想你想到睡不着', d: '干脆直接去找对方', fx: { toPartner: 1 } },
                { t: '夜里下雨', d: '窝在一起听雨，谁也不想动', fx: { skip: 1 } },
                { t: '月光下的拥抱', d: '安静得只听得见心跳', fx: { both: 60 } },
                { t: '吃醋了', d: '今晚闹了点小别扭，背对背坐着', fx: { cold: 1 } },
                { t: '撒娇成功', d: '凑近耳边轻轻说了一句', fx: { item: 'coax' } },
                { t: '失眠', d: '翻来覆去，越想越远', fx: { moveBy: -3 } },
                { t: '夜风吹来', d: '被风推着往前走', fx: { moveBy: 3 } },
                { t: '梦到你了', d: '醒来的时候嘴角还在笑', fx: { cash: 70 } },
                { t: '断片了', d: '喝多了，乱花了一笔', fx: { cash: -70 } },
                { t: '收到哄哄卡', d: '“别气了”，写在小卡片上', fx: { item: 'soothe' } },
                { t: '指尖的魔法', d: '今晚的好运可以自己决定', fx: { item: 'remote' } },
                { t: '被抓到偷看', d: '眼神对上的那一秒，只好认栽', fx: { give: 60 } },
                { t: '烟火', d: '天空亮起来的那一刻，谁都没说话', fx: { cash: 120 } }
            ],
            tasks: ['用最撩人的语气说一句晚安', '说出对方身上你最着迷的一处（不许说脸）', '描述你想和对方一起度过的完美雨夜', '坦白：最近一次因为对方心跳加速是什么时候', '说一件你想对对方做、却一直没好意思说的小事（拥抱、亲额头都算）', '用三个暧昧的词形容对方今晚的样子', '选一个你想亲吻的地方（额头、手背、指尖…）并说明原因', '形容一下对方的声音在耳边是什么感觉', '对对方说一句只能在深夜说的情话', '用文字描述一个 10 秒钟的想象拥抱和它的温度', '说出你今晚最想对方为你做的一件事', '模仿对方撒娇的样子来一段'],
            wishes: []
        }
    };

    const DAY_SAY = ['告诉 TA：今天的约会里你最喜欢的一个瞬间', '假装把一份小礼物递给 TA，并说说里面是什么', '对 TA 说一句：「我来找你了」', '和 TA 说说躲雨时你在想什么', '牵起 TA 的手，用文字描述一下此刻的心情', '说一句别扭的话，等 TA 来哄你', '对 TA 撒一个娇，看 TA 怎么回应', '给 TA 看看你买的小东西，说说为什么要买', '分享一件让你今天心情变好的小事', '向 TA 求助：「我迷路了，来接我好不好」', '对 TA 说一句「对不起，以后我会……」，想一个小承诺', '告诉 TA 你打算用好运去哪一格', '说说对你们来说最值得纪念的一天', '对 TA 说：「这顿我请，你想吃什么？」'];
    const NIGHT_SAY = ['用微醺的语气对 TA 说一句软软的话', '悄悄在 TA 耳边说一句只有 TA 能听到的话', '告诉 TA：你现在最想和 TA 做的一件小事', '窝进 TA 怀里（文字描述），说说你听见的雨声', '描述一个月光下的拥抱，和它的温度', '说一句带点醋味的话，等 TA 来哄', '凑到 TA 耳边撒一个娇', '告诉 TA：你睡不着时脑子里想的全是什么', '描述夜风里 TA 的样子', '讲讲你梦到 TA 时发生了什么（甜的版本）', '问 TA：「昨晚我有没有说什么奇怪的话？」', '低声对 TA 说：「别气了，好不好」', '用指尖的魔法许一个今晚的小愿望', '被抓包了，红着脸解释一下你在看什么', '对 TA 说一句在烟火下才敢说的话'];
    PACKS.day.cards.forEach((c, i) => { c.sy = DAY_SAY[i] || ''; });
    PACKS.night.cards.forEach((c, i) => { c.sy = NIGHT_SAY[i] || ''; });
    PACKS.day.spx = {
        start: { t: '回家啦', d: '推开门，是熟悉的灯光和味道', sy: '对 TA 说一句「我回来了」，看 TA 怎么回应' },
        rest: { t: '回忆长椅', d: '靠在长椅上，歇一歇', sy: '和 TA 分享最近的一件小开心' },
        cold: { t: '冷战角', d: '路过这个安静的角落', sy: '对 TA 说一句「我陪你」', rsy: '对 TA 说一句软话，把 TA 哄出来' },
        tax: { sy: '对 TA 说：「这顿我请，你想吃什么？」' },
        rent: { sy: '软软地对 TA 说：「路过一下，能不能给我打个折？」' }
    };
    PACKS.night.spx = {
        start: { t: '回家啦', d: '关上门，只剩两个人的呼吸声', sy: '凑近一点，对 TA 说一句想念的话' },
        rest: { t: '沙发', d: '陷进沙发里，谁都不想动', sy: '窝在 TA 身边，说一句今天没来得及说的话' },
        cold: { t: '冷战角', d: '路过这个背对背的角落', sy: '轻轻说一句「别一个人待着」', rsy: '凑到 TA 耳边，说一句软话，把 TA 哄出来' },
        tax: { sy: '软软地对 TA 说：「今晚让我请你」' },
        rent: { sy: '凑近一点，用撒娇的语气求 TA 免了今晚的租金' }
    };

    // ---------- 工具 ----------
    const getChat = () => (typeof currentChatId === 'undefined' || currentChatType !== 'private') ? null : (db.characters || []).find(c => c.id === currentChatId);
    const game = chat => chat && chat.monoGame;
    const me = chat => chat.myName || '我';
    const nm = chat => chat.remarkName || chat.realName || 'TA';
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const toast = t => { if (typeof showToast === 'function') showToast(t); };
    const save = () => { try { return saveData(); } catch (e) { } };
    const other = w => w === 'user' ? 'ai' : 'user';
    const rc = i => i <= 5 ? [0, i] : i <= 10 ? [i - 5, 5] : i <= 15 ? [5, 15 - i] : [20 - i, 0];
    const baseRent = p => Math.round(p * 0.25 / 5) * 5;
    const upgCost = p => Math.round(p * 0.6 / 10) * 10;
    function pushHidden(chat, text, show) {
        const t = `[system: ${text}]`, now = Date.now();
        const msg = { id: `msg_context_${now}_${Math.random()}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now };
        chat.history.push(msg);
        if (show) { try { addMessageBubble(msg, chat.id, 'private'); } catch (e) { } }
    }
    const lsGet = (k, d) => { try { const v = JSON.parse(localStorage.getItem(k) || 'null'); return v == null ? d : v; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } };
    let cfg = Object.assign({ pack: 'day', rounds: 12 }, lsGet(CFG_KEY, {}));
    const loadCust = () => lsGet(CUST_KEY, {});
    let screen = 'main', editPack = 'day', confirmNight = false, busy = false, replaying = false, token = 0, endAsk = false;

    // ---------- 局面 ----------
    function buildTiles(pack, cust) {
        let pi = 0;
        return LAYOUT.map((k, idx) => {
            if (k === 'p') { const i = pi++; return { k: 'p', idx, i, n: (cust.names && cust.names[i]) || pack.props[i], g: GRP[i], p: PRICES[i], memo: (cust.memos && cust.memos[i]) || '' }; }
            return { k, idx, n: pack.sp[k] };
        });
    }
    const lines = s => String(s || '').split('\n').map(x => x.trim()).filter(Boolean);
    function newGame(chat) {
        const pack = PACKS[cfg.pack], cust = loadCust()[cfg.pack] || {};
        const tasks = pack.tasks.concat(lines(cust.tasks));
        return {
            status: 'playing', pack: pack.id, rounds: cfg.rounds, tc: { user: 0, ai: 0 }, turn: 'user', phase: 'roll',
            tiles: buildTiles(pack, cust), pos: { user: 0, ai: 0 }, cash: { user: START_CASH, ai: START_CASH }, owner: Array(20).fill(null), lvl: Array(20).fill(0),
            items: { user: { coax: 0, remote: 0, soothe: 0 }, ai: { coax: 0, remote: 0, soothe: 0 } }, cold: { user: false, ai: false }, skip: { user: 0, ai: 0 }, shield: { user: false, ai: false },
            tasks, cdeck: shuffle(pack.cards.map((_, i) => i)), ci: 0, tdeck: shuffle(tasks.map((_, i) => i)), ti: 0, dice: [4, 3],
            pending: null, log: [], tn: [], hintUsed: {}, replay: null, aiNote: '', startAt: Date.now()
        };
    }
    const snap = g => ({ pos: Object.assign({}, g.pos), cash: Object.assign({}, g.cash), owner: g.owner.slice(), lvl: g.lvl.slice(), dice: g.dice.slice() });
    const E = (g, o) => Object.assign({ cash: [g.cash.user, g.cash.ai] }, o);
    const assets = (g, w) => g.cash[w] + g.tiles.reduce((s, t) => s + (t.k === 'p' && g.owner[t.idx] === w ? t.p + (g.lvl[t.idx] ? upgCost(t.p) : 0) : 0), 0);
    function rentOf(g, t) {
        let r = baseRent(t.p);
        if (g.tiles.filter(x => x.k === 'p' && x.g === t.g).every(x => g.owner[x.idx] === g.owner[t.idx])) r *= 2;
        if (g.lvl[t.idx]) r *= 2;
        return r;
    }
    function pay(g, who, amt, to) {
        const paid = Math.min(g.cash[who], amt); g.cash[who] -= paid; if (to) g.cash[to] += paid;
        if (paid < amt && !g.broke) g.broke = who;
        return paid;
    }
    function fxStr(fx, P) {
        const a = [];
        if (fx.cash > 0) a.push(`心动值 +${fx.cash}`); if (fx.cash < 0) a.push(`心动值 ${fx.cash}`);
        if (fx.both) a.push(`两个人各 +${fx.both}`); if (fx.give) a.push(`付给${P} ${fx.give}`); if (fx.take) a.push(`从${P}那里收到 ${fx.take}`);
        if (fx.item) a.push(`获得${ITEMS[fx.item]}`); if (fx.skip) a.push('下一回合停一次');
        if (fx.moveBy) a.push(fx.moveBy > 0 ? `前进 ${fx.moveBy} 格` : `后退 ${-fx.moveBy} 格`);
        if (fx.toPartner) a.push(`传送到${P}身边`); if (fx.cold) a.push('被送去冷战角');
        return a.join('，');
    }
    function labels(chat, persp) { return persp === 'ui' ? { user: '你', ai: nm(chat) } : { user: me(chat), ai: '你' }; }
    function narr(g, e, persp, chat) {
        const Lb = labels(chat, persp), W = e.who ? Lb[e.who] : '', P = e.who ? Lb[other(e.who)] : '';
        const hint = (e.sy && persp === 'ai') ? `（互动提示：${e.sy}）` : '';
        switch (e.t) {
            case 'roll': return `${W}掷出 ${e.d[0]}+${e.d[1]}=${e.d[0] + e.d[1]} 点，走到「${e.tname}」${e.memo ? `（这里有你们的回忆：${e.memo}）` : ''}`;
            case 'start': return `${W}路过「${g.tiles[0].n}」，领到 ${e.amt}`;
            case 'buy': return e.gift ? `${W}买下「${e.tname}」送给了${P}（${e.price}），当作礼物` : `${W}认领了「${e.tname}」（${e.price}）`;
            case 'pass': return `${W}放弃认领「${e.tname}」`;
            case 'upg': return `${W}把「${e.tname}」布置成了回忆（花了 ${e.cost}），租金翻倍`;
            case 'rent':
                if (e.stage === 'beg') return `${W}走到${P}的「${e.tname}」要付租金 ${e.amt}，向${P}撒娇求免租`;
                if (e.free === 'waive') return `${W}走到${P}的「${e.tname}」，${P}答应免了租金，${P}得到一张撒娇卡（${W}欠的人情）`;
                if (e.free) return `${W}走到${P}的「${e.tname}」，${e.free === 'coax' ? '撒娇卡生效' : '被手下留情'}，免付租金`;
                if (e.refused) return `${W}撒娇没成功，还是付了租金 ${e.amt}（${P}的「${e.tname}」）`;
                return `${W}走到${P}的「${e.tname}」，付给${P} ${e.amt}`;
            case 'tax':
                if (e.stage === 'beg') return `${W}走到「${e.tname}」要付 ${e.amt}，向${P}撒娇，想让${P}替${W}付`;
                if (e.by !== e.who) return `${W}走到「${e.tname}」，${Lb[e.by]}替${W}付了 ${e.amt}，得到一张撒娇卡（${W}欠的人情）`;
                return e.refused ? `${W}撒娇没成功，自己付了 ${e.amt}（${e.tname}）` : `${W}付了 ${e.amt}（${e.tname}）`;
            case 'rest': return `${W}在「${e.tname}」休息了一下，恢复 ${e.amt}${hint}`;
            case 'homecome': return `${W}回到「${g.tiles[0].n}」，团聚奖励 +${e.amt}${hint}`;
            case 'card': return `${W}抽到「${e.title}」：${fxStr(e.fx, P)}${hint}`;
            case 'task': return `${W}抽到「${e.sp}」：${e.text}${e.reward ? '（' + (e.reward.cash ? `完成后得到 ${e.reward.cash}` : `完成后获得${ITEMS[e.reward.item]}`) + '）' : ''}${hint}`;
            case 'judge': return persp === 'ui' ? (e.ok ? `你对${P}的完成很满意，奖励 +${e.amt}` : `你觉得${P}还差一点，这次没有奖励`) : '';
            case 'reward': return `${W}完成了任务，${e.reward.cash ? `得到 ${e.reward.cash}` : `获得${ITEMS[e.reward.item]}`}`;
            case 'rescue': return `${W}走进冷战角，把${P}哄好了，两个人各 +${e.amt}${hint}`;
            case 'soothe': return `${W}用哄哄卡哄了${P}，${e.mode === 'free' ? P + '离开了冷战角，两个人各 +' + e.amt : P + '心动值 +' + e.amt}`;
            case 'bonus': return persp === 'ui' ? `${W}互动加成 +${e.amt}` : '';
            case 'move': return e.mode === 'jump' ? `${W}被传送到「${e.tname}」` : `${W}${e.mode === 'hop' ? '前进' : '后退'}到了「${e.tname}」`;
            case 'skip': return `${W}这一回合被跳过`;
            case 'info': return `${W}${e.text}${hint}`;
            default: return '';
        }
    }

    // ---------- 规则引擎 ----------
    const START_LAND = 50, SAY_BONUS = 20, RESCUE_GAIN = 30, CHEER_GAIN = 60;
    const sayOf = (g, kind) => (PACKS[g.pack].spx[kind] || {});
    function doRoll(g, who, evs, total) {
        let d1 = 1 + Math.floor(Math.random() * 6), d2 = 1 + Math.floor(Math.random() * 6);
        if (total) { const lo = Math.max(1, total - 6), hi = Math.min(6, total - 1); d1 = lo + Math.floor(Math.random() * (hi - lo + 1)); d2 = total - d1; }
        const from = g.pos[who], n = d1 + d2, to = (from + n) % 20; g.pos[who] = to; g.dice = [d1, d2];
        const t = g.tiles[to];
        evs.push(E(g, { t: 'roll', who, d: [d1, d2], from, to, ti: to, tname: t.n, memo: t.k === 'p' ? t.memo : '' }));
        if (from + n >= 20) { g.cash[who] += SALARY; evs.push(E(g, { t: 'start', who, amt: SALARY })); }
        land(g, who, evs);
    }
    function rescue(g, who, evs) {
        const o = other(who); g.cold[o] = false; g.cash[who] += RESCUE_GAIN; g.cash[o] += RESCUE_GAIN;
        evs.push(E(g, { t: 'rescue', who, amt: RESCUE_GAIN, sy: sayOf(g, 'cold').rsy }));
    }
    function land(g, who, evs, noCard) {
        const t = g.tiles[g.pos[who]], o = other(who), user = who === 'user';
        if (t.k === 'p') {
            const ow = g.owner[t.idx];
            if (ow == null) { if (g.cash[who] >= t.p) g.pending = { type: 'buy', who, owner: who, ti: t.idx }; else evs.push(E(g, { t: 'info', who, text: '心动值不够，没法认领这里' })); }
            else if (ow === who) { if (!g.lvl[t.idx] && g.cash[who] >= upgCost(t.p)) g.pending = { type: 'upg', who, owner: who, ti: t.idx }; }
            else {
                const r = rentOf(g, t);
                if (r >= 40 && g.items[who].coax > 0) { g.items[who].coax--; evs.push(E(g, { t: 'rent', who, to: o, ti: t.idx, tname: t.n, amt: r, free: 'coax' })); }
                else if (g.shield[who]) { g.shield[who] = false; evs.push(E(g, { t: 'rent', who, to: o, ti: t.idx, tname: t.n, amt: r, free: 'shield' })); }
                else if (r >= 40) g.pending = { type: user ? 'rent' : 'rentai', who, owner: who, ti: t.idx, amt: r, tname: t.n };
                else { pay(g, who, r, o); evs.push(E(g, { t: 'rent', who, to: o, ti: t.idx, tname: t.n, amt: r })); }
            }
        } else if (t.k === 'tax') { g.pending = { type: user ? 'tax' : 'taxai', who, owner: who, amt: TAX, tname: t.n }; }
        else if (t.k === 'rest') {
            const x = sayOf(g, 'rest'); g.cash[who] += REST_GAIN;
            evs.push(E(g, { t: 'rest', who, amt: REST_GAIN, tname: t.n, title: x.t, d: x.d, sy: x.sy }));
            if (user) g.pending = { type: 'say', who, owner: who, ic: 'rest', title: x.t, d: x.d, fxs: `心动值 +${REST_GAIN}`, sy: x.sy };
        }
        else if (t.k === 'card' && !noCard) { if (user) g.pending = { type: 'draw', who, owner: who }; else drawCard(g, who, evs); }
        else if (t.k === 'task') drawTask(g, who, evs);
        else if (t.k === 'cold') {
            if (g.cold[o]) {
                if (user) g.pending = { type: 'rescue', who, owner: who };
                else if (Math.random() < 0.6) rescue(g, who, evs);
                else evs.push(E(g, { t: 'info', who, text: '路过冷战角，犹豫了一下，没有进去' }));
            } else {
                const x = sayOf(g, 'cold'); evs.push(E(g, { t: 'info', who, text: '路过冷战角，探望了一下', sy: x.sy }));
                if (user) g.pending = { type: 'say', who, owner: who, ic: 'cold', title: x.t, d: x.d, fxs: '', sy: x.sy };
            }
        }
        else if (t.k === 'start') {
            const x = sayOf(g, 'start'); g.cash[who] += START_LAND;
            evs.push(E(g, { t: 'homecome', who, amt: START_LAND, title: x.t, d: x.d, sy: x.sy }));
            if (user) g.pending = { type: 'say', who, owner: who, ic: 'start', title: x.t, d: x.d, fxs: `心动值 +${START_LAND}`, sy: x.sy };
        }
    }
    function drawCard(g, who, evs) {
        const pack = PACKS[g.pack], c = pack.cards[g.cdeck[g.ci++ % g.cdeck.length]], fx = c.fx, o = other(who);
        if (fx.cash > 0) g.cash[who] += fx.cash; else if (fx.cash < 0) pay(g, who, -fx.cash, null);
        if (fx.both) { g.cash.user += fx.both; g.cash.ai += fx.both; }
        if (fx.give) pay(g, who, fx.give, o);
        if (fx.take) pay(g, o, fx.take, who);
        if (fx.item) g.items[who][fx.item]++;
        if (fx.skip) g.skip[who] += fx.skip;
        evs.push(E(g, { t: 'card', who, title: c.t, d: c.d, fx, sy: c.sy, sp: g.tiles[g.pos[who]].n }));
        if (fx.cold) { const from = g.pos[who]; g.pos[who] = 10; g.cold[who] = true; evs.push(E(g, { t: 'move', who, from, to: 10, mode: 'jump', tname: g.tiles[10].n })); }
        else if (fx.toPartner) { const from = g.pos[who], to = g.pos[o]; g.pos[who] = to; evs.push(E(g, { t: 'move', who, from, to, mode: 'jump', tname: g.tiles[to].n })); land(g, who, evs, true); }
        else if (fx.moveBy) {
            const from = g.pos[who], to = ((from + fx.moveBy) % 20 + 20) % 20; g.pos[who] = to;
            evs.push(E(g, { t: 'move', who, from, to, mode: fx.moveBy > 0 ? 'hop' : 'back', tname: g.tiles[to].n }));
            if (fx.moveBy > 0 && from + fx.moveBy >= 20) { g.cash[who] += SALARY; evs.push(E(g, { t: 'start', who, amt: SALARY })); }
            land(g, who, evs, true);
        }
    }
    const rewardOf = () => Math.random() < 0.5 ? { cash: 50 } : { item: pick(['coax', 'remote', 'soothe']) };
    function giveReward(g, who, r) { if (r.cash) g.cash[who] += r.cash; else g.items[who][r.item]++; }
    function drawTask(g, who, evs) {
        const text = g.tasks[g.tdeck[g.ti++ % g.tdeck.length]], sp = g.tiles[g.pos[who]].n;
        if (who === 'user') { g.pending = { type: 'task', who, owner: who, text, swaps: 0 }; evs.push(E(g, { t: 'task', who, text, sp })); }
        else { g.pending = { type: 'taskjudge', who: 'user', owner: 'ai', text, sp }; evs.push(E(g, { t: 'task', who, text, sp, sy: '请在这次回复里完成这个小任务（可以害羞、撒娇推脱，但要有诚意），之后由对方验收' })); }
    }
    function finish(g, chat, evs) {
        g.status = 'over'; g.pending = null;
        const au = assets(g, 'user'), aa = assets(g, 'ai');
        const w = g.broke ? other(g.broke) : au > aa ? 'user' : aa > au ? 'ai' : '';
        g.winner = w; g.final = { user: au, ai: aa }; g.endAt = Date.now();
        g.endNote = `${me(chat)}的总资产 ${au}，你的总资产 ${aa}${g.broke ? '（' + (g.broke === 'user' ? me(chat) : '你') + '的心动值归零了）' : ''}，${w === 'user' ? me(chat) + '赢了' : w === 'ai' ? '你赢了' : '平局'}`;
        g.log.push(`游戏结束：你 ${au}，${nm(chat)} ${aa}，${w === 'user' ? '你赢了！' : w === 'ai' ? nm(chat) + '赢了。' : '平局。'}`);
        if (typeof gameAddRecord === 'function') gameAddRecord(chat, '恋爱大富翁', w, `${au}:${aa}`);
        pushHidden(chat, `恋爱大富翁结束：${g.endNote}。可以自然地回应这个结果（比如这局里的有趣瞬间、谁的运气更好），不需要提任何奖惩要求。`);
        if (evs) evs.push(E(g, { t: 'end' }));
    }
    function endTurn(g, who, evs, chat) {
        g.pending = null; g.tc[who]++;
        if (g.broke || (g.tc.user >= g.rounds && g.tc.ai >= g.rounds)) { finish(g, chat, evs); return; }
        let next = other(who), guard = 0;
        while (guard++ < 4) {
            if (g.tc[next] >= g.rounds) { next = other(next); continue; }
            if (g.skip[next] > 0) {
                g.skip[next]--; g.tc[next]++; evs.push(E(g, { t: 'skip', who: next }));
                if (g.tc.user >= g.rounds && g.tc.ai >= g.rounds) { finish(g, chat, evs); return; }
                next = other(next); continue;
            }
            break;
        }
        g.turn = next; g.phase = next === 'user' ? (g.cold.user ? 'cold' : 'roll') : 'wait';
    }
    // 把这批事件记进日志（界面视角）和“给 char 看的回合小结”（char 视角）
    function commit(chat, g, evs) {
        evs.forEach(e => { const u = narr(g, e, 'ui', chat); if (u) g.log.push(u); const a = narr(g, e, 'ai', chat); if (a) g.tn.push(a); });
        while (g.log.length > 80) g.log.shift();
    }
    function flushUserTurn(chat, g) {
        if (g.status === 'playing' && !g.pending && g.turn === 'ai' && g.tn.length) {
            pushHidden(chat, `${me(chat)}这一轮：${g.tn.join('；')}。现在：${me(chat)}心动值 ${g.cash.user}，你心动值 ${g.cash.ai}。轮到你了——掷骰、走格子由系统在你回复时替你完成，需要你决定的事我会告诉你。自然聊天，并对${me(chat)}刚才的动作反应一下就行（如果有“互动提示”，也请顺着它回应）。`);
        }
        if (!g.pending) g.tn = [];
    }

    // ---------- 你的行动 ----------
    function userRoll(chat, total) {
        const g = game(chat); if (!(g && g.status === 'playing' && g.turn === 'user' && g.phase === 'roll' && !g.pending)) return null;
        if (total && g.items.user.remote < 1) return null;
        const before = snap(g), evs = []; if (total) { g.items.user.remote--; evs.push(E(g, { t: 'info', who: 'user', text: `用遥控卡指定了 ${total} 点` })); }
        doRoll(g, 'user', evs, total);
        if (!g.pending) endTurn(g, 'user', evs, chat);
        commit(chat, g, evs); flushUserTurn(chat, g); save();
        return { evs, before };
    }
    function revealCard(chat, g, evs) {
        g.pending = null; drawCard(g, 'user', evs);
        const nxt = g.pending, ce = evs.find(e => e.t === 'card');
        g.pending = { type: 'say', who: 'user', owner: 'user', ic: 'card', title: ce.title, d: ce.d, fxs: fxStr(ce.fx, nm(chat)), sy: ce.sy, next: nxt };
    }
    function userDecide(chat, kind) {
        const g = game(chat), pd = g && g.pending; if (!(g && g.status === 'playing' && pd && pd.who === 'user')) return null;
        const before = snap(g), evs = [], owner = pd.owner || pd.who; let keep = false;
        switch (pd.type) {
            case 'buy': { const t = g.tiles[pd.ti]; if ((kind === 'yes' || kind === 'gift') && g.cash.user >= t.p) { const gift = kind === 'gift'; g.cash.user -= t.p; g.owner[t.idx] = gift ? 'ai' : 'user'; evs.push(E(g, { t: 'buy', who: 'user', owner: gift ? 'ai' : 'user', gift, ti: t.idx, tname: t.n, price: t.p })); } else evs.push(E(g, { t: 'pass', who: 'user', ti: t.idx, tname: t.n })); break; }
            case 'upg': { const t = g.tiles[pd.ti], c = upgCost(t.p); if (kind === 'yes' && g.cash.user >= c) { g.cash.user -= c; g.lvl[t.idx] = 1; evs.push(E(g, { t: 'upg', who: 'user', ti: t.idx, tname: t.n, cost: c })); } break; }
            case 'task':
                if (kind === 'swap') { if (pd.swaps >= 1) return null; pd.swaps++; const old = pd.text; pd.text = g.tasks[g.tdeck[g.ti++ % g.tdeck.length]]; const fix = arr => { for (let i = arr.length - 1; i >= 0; i--) if (arr[i].includes(old)) { arr[i] = arr[i].split(old).join(pd.text); break; } }; fix(g.tn); fix(g.log); save(); return { evs: [], before, swapped: true }; }
                if (kind === 'done') { const r = rewardOf(); giveReward(g, 'user', r); evs.push(E(g, { t: 'reward', who: 'user', reward: r })); }
                break;
            case 'draw': if (kind !== 'flip') return null; revealCard(chat, g, evs); keep = true; break;
            case 'say':
                if (kind === 'saydone') { g.cash.user += SAY_BONUS; evs.push(E(g, { t: 'bonus', who: 'user', amt: SAY_BONUS })); }
                g.pending = pd.next || null; keep = !!g.pending; break;
            case 'tax':
                if (kind === 'pay') { pay(g, 'user', pd.amt, null); evs.push(E(g, { t: 'tax', who: 'user', amt: pd.amt, tname: pd.tname, by: 'user' })); }
                else {
                    evs.push(E(g, { t: 'tax', who: 'user', amt: pd.amt, tname: pd.tname, stage: 'beg' })); commit(chat, g, evs);
                    pushHidden(chat, `${me(chat)}走到了「${pd.tname}」，要付 ${pd.amt}，ta 向你撒娇，想让你替 ta 付。你要不要帮 ta？（系统会在你回复时告诉你怎么表态）`);
                    g.pending = { type: 'taxreq', who: 'ai', owner: 'user', amt: pd.amt, tname: pd.tname, hl: chat.history.length }; save(); return { evs, before };
                }
                break;
            case 'taxhelp':
                if (kind === 'help' && g.cash.user >= pd.amt) { pay(g, 'user', pd.amt, null); g.items.user.coax++; evs.push(E(g, { t: 'tax', who: 'ai', amt: pd.amt, tname: pd.tname, by: 'user' })); }
                else { pay(g, 'ai', pd.amt, null); evs.push(E(g, { t: 'tax', who: 'ai', amt: pd.amt, tname: pd.tname, by: 'ai', refused: true })); }
                break;
            case 'rescue': if (kind === 'rescue') rescue(g, 'user', evs); break;
            case 'rent':
                if (kind === 'pay') { pay(g, 'user', pd.amt, 'ai'); evs.push(E(g, { t: 'rent', who: 'user', to: 'ai', ti: pd.ti, tname: pd.tname, amt: pd.amt })); }
                else {
                    evs.push(E(g, { t: 'rent', who: 'user', to: 'ai', ti: pd.ti, tname: pd.tname, amt: pd.amt, stage: 'beg' })); commit(chat, g, evs);
                    pushHidden(chat, `${me(chat)}走到了你的「${pd.tname}」，要付租金 ${pd.amt}，ta 向你撒娇，想让你免了。你要不要答应？（系统会在你回复时告诉你怎么表态）`);
                    g.pending = { type: 'rentreq', who: 'ai', owner: 'user', ti: pd.ti, amt: pd.amt, tname: pd.tname, hl: chat.history.length }; save(); return { evs, before };
                }
                break;
            case 'renthelp':
                if (kind === 'help') { g.items.user.coax++; evs.push(E(g, { t: 'rent', who: 'ai', to: 'user', ti: pd.ti, tname: pd.tname, amt: pd.amt, free: 'waive' })); }
                else { pay(g, 'ai', pd.amt, 'user'); evs.push(E(g, { t: 'rent', who: 'ai', to: 'user', ti: pd.ti, tname: pd.tname, amt: pd.amt, refused: true })); }
                break;
            case 'taskjudge': {
                const ok = kind === 'judgeyes'; if (ok) g.cash.ai += 50;
                evs.push(E(g, { t: 'judge', who: 'user', ok, amt: ok ? 50 : 0 }));
                pushHidden(chat, `${me(chat)}验收了你刚才的小任务「${pd.text}」：${ok ? '很满意，奖励你 +50' : '不太满意，这次没有奖励'}。可以自然回应一下（害羞、得意、撒娇、不服气都行）。`);
                break;
            }
            default: return null;
        }
        if (!keep) endTurn(g, owner, evs, chat);
        commit(chat, g, evs); flushUserTurn(chat, g); save();
        return { evs, before };
    }
    function userCold(chat, kind) {
        const g = game(chat); if (!(g && g.status === 'playing' && g.turn === 'user' && g.phase === 'cold')) return null;
        const before = snap(g), evs = [];
        if (kind === 'pay') { if (g.cash.user < 100) return null; pay(g, 'user', 100, null); g.cold.user = false; g.phase = 'roll'; evs.push(E(g, { t: 'info', who: 'user', text: '付了 100 道歉，离开了冷战角' })); }
        else if (kind === 'soothe') { if (g.items.user.soothe < 1) return null; g.items.user.soothe--; g.cold.user = false; g.phase = 'roll'; evs.push(E(g, { t: 'info', who: 'user', text: '用哄哄卡离开了冷战角' })); }
        else { g.cold.user = false; evs.push(E(g, { t: 'info', who: 'user', text: '在冷战角待了一回合' })); endTurn(g, 'user', evs, chat); }
        commit(chat, g, evs); flushUserTurn(chat, g); save();
        return { evs, before };
    }
    // 道具：哄哄卡既能自己离开冷战角，也能“哄 TA”（TA 在冷战角就一起和好，否则 TA 心动值 +60）
    function userSoothe(chat, mode) {
        const g = game(chat); if (!(g && g.status === 'playing' && g.turn === 'user' && !g.pending && (g.phase === 'roll' || g.phase === 'cold') && g.items.user.soothe > 0)) return null;
        const before = snap(g), evs = []; g.items.user.soothe--;
        if (mode === 'self' && g.cold.user) { g.cold.user = false; g.phase = 'roll'; evs.push(E(g, { t: 'info', who: 'user', text: '用哄哄卡离开了冷战角' })); }
        else if (g.cold.ai) { g.cold.ai = false; g.cash.user += RESCUE_GAIN; g.cash.ai += RESCUE_GAIN; evs.push(E(g, { t: 'soothe', who: 'user', mode: 'free', amt: RESCUE_GAIN })); }
        else { g.cash.ai += CHEER_GAIN; evs.push(E(g, { t: 'soothe', who: 'user', mode: 'cheer', amt: CHEER_GAIN })); }
        commit(chat, g, evs); save();
        return { evs, before };
    }

    // ---------- TA 的回合：系统替它掷骰、走格子；认领 / 布置 / 买单这类决定交给它 ----------
    function pickRemote(g) {
        if (g.items.ai.remote < 1 || Math.random() < 0.4) return 0;
        const ts = shuffle([2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
        for (const t of ts) { const tile = g.tiles[(g.pos.ai + t) % 20]; if (tile.k === 'p' && g.owner[tile.idx] == null && g.cash.ai >= tile.p + 150) return t; }
        return 0;
    }
    function touchWindow() { try { if (window.GameWindow && GameWindow.isOpen(ID)) { GameWindow.update(ID); if (GameWindow.setBadge) GameWindow.setBadge(ID, true); } } catch (e) { } }
    function setAiNote(chat, g, evs) { g.aiNote = evs.map(e => narr(g, e, 'ai', chat)).filter(Boolean).join('；'); }
    function aiTurn(chat) {
        const g = game(chat); if (!g || g.status !== 'playing' || g.turn !== 'ai' || g.phase !== 'wait' || g.pending) return false;
        const before = snap(g), evs = [];
        let endedEarly = false;
        if (g.cold.ai) {
            if (g.items.ai.soothe > 0) { g.items.ai.soothe--; g.cold.ai = false; evs.push(E(g, { t: 'info', who: 'ai', text: '用哄哄卡离开了冷战角' })); }
            else if (g.cash.ai >= 300) { pay(g, 'ai', 100, null); g.cold.ai = false; evs.push(E(g, { t: 'info', who: 'ai', text: '付了 100 道歉，离开了冷战角' })); }
            else { g.cold.ai = false; evs.push(E(g, { t: 'info', who: 'ai', text: '在冷战角待了一回合' })); endedEarly = true; }
        }
        if (endedEarly) endTurn(g, 'ai', evs, chat);
        else {
            const total = pickRemote(g); if (total) { g.items.ai.remote--; evs.push(E(g, { t: 'info', who: 'ai', text: `用遥控卡指定了 ${total} 点` })); }
            doRoll(g, 'ai', evs, total);
            if (!g.pending) endTurn(g, 'ai', evs, chat);
        }
        // 互动加成：TA 抽到卡片 / 走到特殊格时，会按提示和你互动，自动 +20
        if (evs.some(e => e.sy && e.who === 'ai' && (e.t === 'card' || e.t === 'rest' || e.t === 'homecome'))) { g.cash.ai += SAY_BONUS; evs.push(E(g, { t: 'bonus', who: 'ai', amt: SAY_BONUS })); }
        const lg0 = g.log.length; evs.forEach(e => { const u = narr(g, e, 'ui', chat); if (u) g.log.push(u); }); g.tn = [];
        g.replay = { before, ev: evs, lg: lg0 }; setAiNote(chat, g, evs);
        pushHidden(chat, `系统执行了你的回合：${g.aiNote}。${g.pending && g.pending.who === 'ai' ? '这里需要你做决定。' : g.pending ? '等' + me(chat) + '验收你的任务。' : g.status === 'over' ? '游戏结束。' : '现在轮到' + me(chat) + '。'}`, true);
        if (g.pending) g.pending.hl = chat.history.length;
        save(); touchWindow();
        return true;
    }
    function defaultChoice(g) {
        const pd = g.pending, t = g.tiles[pd.ti];
        switch (pd.type) {
            case 'buy': return g.cash.ai >= t.p + 200 ? 'yes' : 'no';
            case 'upg': return g.cash.ai >= upgCost(t.p) + 300 ? 'yes' : 'no';
            case 'taxreq': return g.cash.ai >= pd.amt + 200 ? 'yes' : 'no';
            case 'rentreq': return pd.amt <= 60 ? 'yes' : 'no';
            default: return 'pay';
        }
    }
    function aiDecide(chat, choice) {
        const g = game(chat), pd = g && g.pending; if (!(g && g.status === 'playing' && pd && pd.who === 'ai')) return false;
        const before = snap(g), evs = [], owner = pd.owner || pd.who, t = pd.ti != null ? g.tiles[pd.ti] : null; let keep = false;
        if (pd.type === 'buy') { if ((choice === 'yes' || choice === 'gift') && g.cash.ai >= t.p) { const gift = choice === 'gift'; g.cash.ai -= t.p; g.owner[t.idx] = gift ? 'user' : 'ai'; evs.push(E(g, { t: 'buy', who: 'ai', owner: gift ? 'user' : 'ai', gift, ti: t.idx, tname: t.n, price: t.p })); } else evs.push(E(g, { t: 'pass', who: 'ai', ti: t.idx, tname: t.n })); }
        else if (pd.type === 'upg') { const c = upgCost(t.p); if (choice === 'yes' && g.cash.ai >= c) { g.cash.ai -= c; g.lvl[t.idx] = 1; evs.push(E(g, { t: 'upg', who: 'ai', ti: t.idx, tname: t.n, cost: c })); } }
        else if (pd.type === 'taxreq') {
            if (choice === 'yes' && g.cash.ai >= pd.amt) { pay(g, 'ai', pd.amt, null); g.items.ai.coax++; evs.push(E(g, { t: 'tax', who: 'user', amt: pd.amt, tname: pd.tname, by: 'ai' })); }
            else { pay(g, 'user', pd.amt, null); evs.push(E(g, { t: 'tax', who: 'user', amt: pd.amt, tname: pd.tname, by: 'user', refused: true })); }
        } else if (pd.type === 'rentreq') {
            if (choice === 'yes') { g.items.ai.coax++; evs.push(E(g, { t: 'rent', who: 'user', to: 'ai', ti: pd.ti, tname: pd.tname, amt: pd.amt, free: 'waive' })); }
            else { pay(g, 'user', pd.amt, 'ai'); evs.push(E(g, { t: 'rent', who: 'user', to: 'ai', ti: pd.ti, tname: pd.tname, amt: pd.amt, refused: true })); }
        } else if (pd.type === 'rentai') {
            if (choice === 'beg') { g.pending = { type: 'renthelp', who: 'user', owner: 'ai', ti: pd.ti, amt: pd.amt, tname: pd.tname }; evs.push(E(g, { t: 'rent', who: 'ai', to: 'user', ti: pd.ti, tname: pd.tname, amt: pd.amt, stage: 'beg' })); keep = true; }
            else { pay(g, 'ai', pd.amt, 'user'); evs.push(E(g, { t: 'rent', who: 'ai', to: 'user', ti: pd.ti, tname: pd.tname, amt: pd.amt })); }
        } else if (pd.type === 'taxai') {
            if (choice === 'beg' && g.cash.user >= pd.amt) { g.pending = { type: 'taxhelp', who: 'user', owner: 'ai', amt: pd.amt, tname: pd.tname }; evs.push(E(g, { t: 'tax', who: 'ai', amt: pd.amt, tname: pd.tname, stage: 'beg' })); keep = true; }
            else { pay(g, 'ai', pd.amt, null); evs.push(E(g, { t: 'tax', who: 'ai', amt: pd.amt, tname: pd.tname, by: 'ai' })); }
        }
        if (!keep) endTurn(g, owner, evs, chat);
        const lg1 = g.log.length; evs.forEach(e => { const u = narr(g, e, 'ui', chat); if (u) g.log.push(u); });
        if (g.replay) { g.replay.ev = g.replay.ev.concat(evs); } else g.replay = { before, ev: evs, lg: lg1 };
        const txt = evs.map(e => narr(g, e, 'ai', chat)).filter(Boolean).join('；');
        g.aiNote = (g.aiNote ? g.aiNote + '；' : '') + txt;
        pushHidden(chat, `系统执行了你的决定：${txt}。${g.status === 'over' ? '游戏结束。' : keep ? '接下来看' + me(chat) + '怎么回应。' : '现在轮到' + me(chat) + '。'}`, true);
        if (owner === 'user' && !keep) flushUserTurn(chat, g);
        save(); touchWindow();
        return true;
    }
    // 由 chat_ai.js 经 gameHandleAiItem 调用：[名字认领]/[名字放弃]（空地），[名字布置]/[名字不布置]，[名字买单]/[名字不买]（帮你付买单），[名字自己付]/[名字撒娇]（轮到它买单）
    const CMD_MAP = { '认领': { buy: 'yes' }, '放弃': { buy: 'no', upg: 'no' }, '送给你': { buy: 'gift' }, '布置': { upg: 'yes' }, '不布置': { upg: 'no' }, '买单': { taxreq: 'yes' }, '不买': { taxreq: 'no' }, '撒娇': { taxai: 'beg', rentai: 'beg' }, '自己付': { taxai: 'pay' }, '免租': { rentreq: 'yes' }, '不免': { rentreq: 'no' }, '付租': { rentai: 'pay' } };
    window.monoHandleAiItem = function (chat, text, chatId, chatType, item) {
        try {
            if (chatType !== 'private') return false;
            const raw = String(text || ''), m = raw.match(CMD_RE); if (!m) return false;
            const g = game(chat); if (!g) return false;
            const pd = g.pending, choice = pd && (CMD_MAP[m[1]] || {})[pd.type];
            if (!(g.status === 'playing' && pd && pd.who === 'ai' && choice)) return false;
            aiDecide(chat, choice);
            const rest = raw.replace(CMD_RE, '').trim();
            if (rest && item && typeof item === 'object') { item.content = rest; return false; }
            return !rest;
        } catch (e) { return false; }
    };

    // ---------- 提示词 ----------
    window.monoPromptText = function (character) {
        try {
            const g = character && character.monoGame; if (!g) return '';
            const M = character.myName || '对方', pk = PACKS[g.pack] || PACKS.day, CN = character.realName || character.remarkName || '你';
            if (g.status === 'playing') {
                const pd = g.pending;
                if (pd && pd.who === 'ai' && pd.hl != null && character.history.slice(pd.hl).some(m => m.role === 'assistant')) {
                    aiDecide(character, defaultChoice(g));
                    g.aiNote = '（上一次你没有表态，系统按默认规则替你做了决定）' + g.aiNote;
                }
                if (g.turn === 'ai' && g.phase === 'wait' && !g.pending) aiTurn(character);
            }
            const own = w => g.tiles.filter(t => t.k === 'p' && g.owner[t.idx] === w).map(t => t.n + (g.lvl[t.idx] ? '(已布置)' : '')).join('、') || '暂无';
            if (g.status === 'over') {
                if (!(g.endAt && Date.now() - g.endAt < 1800000)) return '';
                return `[恋爱大富翁刚刚结束] ${g.aiNote && g.replay ? g.aiNote + '。' : ''}${g.endNote}。请自然地回应这个结果（比如这局里的有趣瞬间、谁的运气更好），不需要提任何奖惩要求。\n\n`;
            }
            const pd = g.pending, tone = g.pack === 'night' ? '这是深夜版：气氛暧昧微醺，你可以更主动、更撩一点，但保持温柔有分寸，不要写露骨的内容。' : '气氛甜甜的，像情侣一起玩游戏那样自然互动、互相逗一逗。';
            let t = `[恋爱大富翁·${pk.name}进行中] 规则：双方轮流掷两颗骰子走 20 格约会地图；空地可认领（花${pk.cur}），别人走到你的地盘付租金（同色凑齐翻倍，布置过再翻倍）；路过「${g.tiles[0].n}」领 ${SALARY}；另有${g.tiles[3].n}、${g.tiles[5].n}、买单、冷战角和道具卡。${g.rounds} 个回合后比总资产（${pk.cur}+地盘价值），多者赢。`;
            t += `当前：${M}的${pk.cur} ${g.cash.user}，地盘：${own('user')}，在「${g.tiles[g.pos.user].n}」；你的${pk.cur} ${g.cash.ai}，地盘：${own('ai')}，在「${g.tiles[g.pos.ai].n}」。回合进度：${M} ${g.tc.user}/${g.rounds}，你 ${g.tc.ai}/${g.rounds}。`;
            if (g.aiNote) t += `刚刚发生的事：${g.aiNote}。`;
            if (pd && pd.who === 'ai') {
                const tile = pd.ti != null ? g.tiles[pd.ti] : null;
                if (pd.type === 'buy') t += `【需要你做决定】你停在了空地「${tile.n}」（价格 ${tile.p}，你现在有 ${g.cash.ai}）。请在这次回复里单独发一条指令：[${CN}认领]（自己买）、[${CN}放弃]、[${CN}送给你]（买下送给${M}当礼物），再自然聊天。`;
                else if (pd.type === 'upg') t += `【需要你做决定】你停在了自己的「${tile.n}」，可以花 ${upgCost(tile.p)} 把它布置成你们的小回忆（租金翻倍）。请在这次回复里单独发一条指令：[${CN}布置] 或 [${CN}不布置]，再自然聊天。`;
                else if (pd.type === 'taxreq') t += `【需要你做决定】${M}走到了「${pd.tname}」要付 ${pd.amt}，在向你撒娇，想让你替 ta 付；帮的话你付 ${pd.amt}，并得到 ta 欠你的一个人情（一张撒娇卡）。请单独发一条指令：[${CN}买单]（帮 ta 付）或 [${CN}不买]（不帮），再按性格回应撒娇。`;
                else if (pd.type === 'rentreq') t += `【需要你做决定】${M}走到了你的「${pd.tname}」，要付你租金 ${pd.amt}，ta 在向你撒娇求免租；免了你收不到这笔钱，但得到 ta 欠你的一个人情（一张撒娇卡）。请单独发一条指令：[${CN}免租]（答应）或 [${CN}不免]（照收），再按性格回应撒娇。`;
                else if (pd.type === 'rentai') t += `【需要你做决定】你走到了${M}的「${pd.tname}」，要付租金 ${pd.amt}。你可以付，也可以向${M}撒娇求免租（${M}不一定答应）。请单独发一条指令：[${CN}付租] 或 [${CN}撒娇]，选撒娇就在话里真的撒个娇。`;
                else if (pd.type === 'taxai') t += `【需要你做决定】你走到了「${pd.tname}」，要付 ${pd.amt}。你可以自己付，也可以向${M}撒娇让 ta 替你付（${M}不一定答应）。请单独发一条指令：[${CN}自己付] 或 [${CN}撒娇]，选撒娇就在话里真的撒个娇。`;
            } else if (pd && pd.who === 'user') {
                const tile = pd.ti != null ? g.tiles[pd.ti] : g.tiles[g.pos.user];
                if (pd.type === 'task') t += `${M}抽到了${g.tiles[g.pos.user].n}任务：「${pd.text}」，ta 可能会在聊天里完成它，你可以配合、期待、起哄。`;
                else if (pd.type === 'buy') t += `${M}正停在空地「${tile.n}」，正在考虑要不要认领。`;
                else if (pd.type === 'upg') t += `${M}正考虑要不要布置自己的「${tile.n}」。`;
                else if (pd.type === 'draw') t += `${M}走到了${tile.n}，正准备翻开一张卡。`;
                else if (pd.type === 'say') t += `${M}抽到/走到了「${pd.title}」${pd.fxs ? '（' + pd.fxs + '）' : ''}，系统给 ta 的互动提示是：「${pd.sy}」，ta 可能会按这个和你互动，你可以配合、回应。`;
                else if (pd.type === 'tax') t += `${M}走到了「${pd.tname}」，正在选择自己付还是撒娇让你付。`;
                else if (pd.type === 'taxhelp') t += `你向${M}撒娇让 ta 帮你付 ${pd.amt}，${M}正在决定帮不帮你。`;
                else if (pd.type === 'rescue') t += `${M}走到冷战角，看到你被关在里面，正在考虑要不要去哄你。`;
                else if (pd.type === 'rent') t += `${M}走到了你的「${pd.tname}」，在选择老实付租金 ${pd.amt} 还是撒娇求你免租。`;
                else if (pd.type === 'renthelp') t += `你向${M}撒娇求免租 ${pd.amt}，${M}正在决定答不答应。`;
                else if (pd.type === 'taskjudge') t += `你抽到的小任务「${pd.text}」正在等${M}验收，你可以趁机讨好、撒娇、追问 ta 满不满意。`;
            }
            if (g.cold.user) t += `${M}被送进了冷战角，在等你们和好。`;
            if (g.cold.ai) t += `你被关在冷战角里，在等${M}来哄你，或者自己付钱道歉离开。`;
            t += `${tone}掷骰、走格子、收租付租都由系统完成，别自己编点数或结果；只有需要你做决定时才发指令。看到“互动提示”就顺着它和${M}互动一下（自然、按性格，别照念）。像真人一起玩那样边玩边聊。\n\n`;
            return t;
        } catch (e) { return ''; }
    };

    // ---------- 样式 ----------
    function css() {
        if (document.getElementById(STYLE_ID)) return;
        const s = document.createElement('style'); s.id = STYLE_ID;
        s.textContent = `
        #gw-overlay .mn-sub{font-size:12px;color:#999;line-height:1.8;margin:4px 0 4px;text-align:center;}
        #gw-overlay .mn-sec{font-size:12px;color:#9a9aa1;letter-spacing:1px;margin:14px 0 8px;display:flex;justify-content:space-between;align-items:baseline;}
        #gw-overlay .mn-sec small{font-size:11px;color:#b5b5ba;letter-spacing:0;}
        #gw-overlay .mn-opts{display:flex;gap:8px;}
        #gw-overlay .mn-o{flex:1;text-align:center;padding:9px 0;border-radius:12px;background:#f4f4f6;color:#6c6c74;font-size:13px;cursor:pointer;user-select:none;-webkit-user-select:none;transition:background .15s,color .15s,transform .12s;-webkit-tap-highlight-color:transparent;}
        #gw-overlay .mn-o:active{transform:scale(.97);}
        #gw-overlay .mn-o.on{background:#2a2a2e;color:#fff;}
        #gw-overlay .mn-packs{display:flex;gap:10px;margin-top:8px;}
        #gw-overlay .mn-pk{flex:1;position:relative;overflow:hidden;border-radius:18px;padding:13px 12px;min-height:132px;cursor:pointer;border:2px solid transparent;transition:transform .15s,border-color .2s,box-shadow .2s;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;box-sizing:border-box;}
        #gw-overlay .mn-pk:active{transform:scale(.97);}
        #gw-overlay .mn-pk.day{background:linear-gradient(160deg,#fbf5f3,#f8f2f5 55%,#f3f2f9);color:#5c4a55;}
        #gw-overlay .mn-pk.night{background:linear-gradient(160deg,#25243a,#2f2c44 55%,#262439);color:#ece6ff;}
        #gw-overlay .mn-pk.day.on{border-color:#e8bccb;box-shadow:0 8px 20px rgba(232,188,203,.25);}
        #gw-overlay .mn-pk.night.on{border-color:#a9a3d6;box-shadow:0 8px 20px rgba(150,140,210,.28);}
        #gw-overlay .mn-pk b{display:block;font-size:15px;font-weight:600;letter-spacing:.5px;}
        #gw-overlay .mn-pk small{display:block;margin-top:5px;font-size:11px;line-height:1.55;opacity:.72;}
        #gw-overlay .mn-pk .dots{position:absolute;left:12px;bottom:12px;display:flex;gap:5px;}
        #gw-overlay .mn-pk .dots i{width:9px;height:9px;border-radius:3px;display:block;}
        #gw-overlay .mn-pk .hh{position:absolute;right:10px;bottom:8px;width:34px;height:34px;opacity:.9;animation:mn-beat 2.4s ease-in-out infinite;}
        #gw-overlay .mn-pk.day .hh{color:#e6b9c8;}#gw-overlay .mn-pk.night .hh{color:#d9a5bb;}
        #gw-overlay .mn-pk .tag{position:absolute;right:10px;top:10px;font-size:9.5px;padding:1px 6px;border-radius:8px;background:rgba(255,255,255,.14);letter-spacing:.5px;}
        @keyframes mn-beat{0%,100%{transform:scale(1)}50%{transform:scale(1.14)}}
        #gw-overlay .mn-btn{display:block;text-align:center;padding:12px 0;border-radius:14px;background:#2a2a2e;color:#fff;font-size:14px;letter-spacing:1px;margin-top:16px;cursor:pointer;user-select:none;-webkit-user-select:none;transition:transform .12s,opacity .12s;}
        #gw-overlay .mn-btn:active{transform:scale(.98);opacity:.85;}
        #gw-overlay .mn-btn.soft{background:#f0f0f4;color:#3a3a42;margin-top:12px;}
        #gw-overlay .mn-link{font-size:12px;color:#b5b5ba;text-align:center;margin-top:12px;cursor:pointer;}
        #gw-overlay .mn-note{font-size:12px;color:#a0a0a6;text-align:center;margin-top:10px;line-height:1.6;}
        #gw-overlay .mn-mask{position:absolute;inset:0;z-index:20;background:rgba(255,255,255,.88);backdrop-filter:blur(6px);-webkit-backdrop-filter:blur(6px);display:flex;align-items:center;justify-content:center;padding:24px;animation:mn-fade .25s ease both;}
        #gw-overlay .mn-mask .bx{background:#fff;border-radius:20px;padding:20px 18px;box-shadow:0 12px 36px rgba(40,30,80,.18);text-align:center;font-size:13px;line-height:1.7;color:#555;}
        @keyframes mn-fade{from{opacity:0}}
        #gw-overlay .mn-er{display:flex;gap:6px;align-items:center;margin-bottom:6px;}
        #gw-overlay .mn-er .dt{width:8px;height:26px;border-radius:4px;flex:none;}
        #gw-overlay .mn-in,#gw-overlay .mn-ta{width:100%;box-sizing:border-box;border:1px solid #ececf0;background:#fafafb;border-radius:10px;padding:8px 10px;font-size:12.5px;color:#333;outline:none;font-family:inherit;}
        #gw-overlay .mn-in:focus,#gw-overlay .mn-ta:focus{border-color:#c9c3ee;background:#fff;}
        #gw-overlay .mn-er .mn-in:first-of-type{width:34%;flex:none;}
        #gw-overlay .mn-ta{min-height:76px;resize:vertical;line-height:1.6;}

        #gw-overlay .mn-stage{position:relative;border-radius:22px;padding:12px 12px 14px;overflow:hidden;background:var(--bg);color:var(--tx);isolation:isolate;}
        #gw-overlay .mn-day{--bg:linear-gradient(160deg,#fbf5f3 0%,#f8f2f5 55%,#f3f2f9 100%);--tx:#665a62;--mut:#b3a9b0;--tile:rgba(255,255,255,.88);--tileb:rgba(255,255,255,.98);--sh:0 2px 6px rgba(120,100,110,.07);--sub:rgba(255,255,255,.68);--u:#a3b0d8;--a:#e2b0c0;--ug:rgba(163,176,216,.22);--ag:rgba(226,176,192,.24);--btn:#d9cbd3;--btnt:#5a4a54;--bsh:rgba(120,100,110,.12);--card:#fffcfc;--g-food:#ecd3c3;--g-fun:#c3d4e8;--g-rom:#e9cbd6;--g-trip:#c6dfd0;}
        #gw-overlay .mn-night{--bg:linear-gradient(160deg,#25243a 0%,#2f2c44 55%,#262439 100%);--tx:#e6e3f0;--mut:#9d9ab4;--tile:rgba(255,255,255,.07);--tileb:rgba(255,255,255,.13);--sh:0 3px 8px rgba(0,0,0,.28);--sub:rgba(255,255,255,.07);--u:#9fb0d8;--a:#d9a5bb;--ug:rgba(159,176,216,.2);--ag:rgba(217,165,187,.22);--btn:#cfc0d6;--btnt:#403750;--bsh:rgba(0,0,0,.2);--card:#2e2b44;--g-food:#d6b3a2;--g-fun:#a3b8d8;--g-rom:#d6aabd;--g-trip:#a6cfbd;}
        #gw-overlay .mn-night::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background-image:radial-gradient(1.4px 1.4px at 12% 14%,#fff 50%,transparent),radial-gradient(1px 1px at 78% 9%,#fff 50%,transparent),radial-gradient(1.2px 1.2px at 90% 38%,#cfc4ff 50%,transparent),radial-gradient(1px 1px at 6% 52%,#fff 50%,transparent),radial-gradient(1.3px 1.3px at 40% 6%,#ffd9ec 50%,transparent),radial-gradient(1px 1px at 64% 92%,#fff 50%,transparent),radial-gradient(1.2px 1.2px at 20% 88%,#cfc4ff 50%,transparent),radial-gradient(1px 1px at 94% 80%,#fff 50%,transparent);animation:mn-tw 4.5s ease-in-out infinite alternate;}
        #gw-overlay .mn-day::before{content:"";position:absolute;inset:0;z-index:-1;pointer-events:none;background:radial-gradient(circle at 12% 8%,rgba(240,200,214,.16),transparent 38%),radial-gradient(circle at 92% 94%,rgba(190,196,236,.14),transparent 40%);}
        @keyframes mn-tw{from{opacity:.35}to{opacity:.95}}
        #gw-overlay .mn-hud{display:flex;gap:8px;margin-bottom:10px;}
        #gw-overlay .mn-pl{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:8px 10px;border-radius:16px;background:var(--sub);border:1px solid var(--tileb);transition:box-shadow .25s,border-color .25s,transform .25s;}
        #gw-overlay .mn-pl.u{--c:var(--u);--cg:var(--ug);}#gw-overlay .mn-pl.a{--c:var(--a);--cg:var(--ag);}
        #gw-overlay .mn-pl.on{border-color:var(--c);box-shadow:0 0 0 1px var(--c),0 6px 18px var(--cg);}
        #gw-overlay .mn-av{width:28px;height:28px;border-radius:50%;background:var(--c);color:#fff;font-size:12px;font-weight:600;display:flex;align-items:center;justify-content:center;flex:none;}
        #gw-overlay .mn-pl .w{min-width:0;}
        #gw-overlay .mn-pl b{display:block;font-size:11px;font-weight:500;opacity:.78;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        #gw-overlay .mn-pl em{display:flex;align-items:center;gap:3px;font-style:normal;font-size:17px;font-weight:700;line-height:1.15;}
        #gw-overlay .mn-pl em svg{width:11px;height:11px;color:var(--c);flex:none;}
        #gw-overlay .mn-fl{position:absolute;z-index:30;pointer-events:none;font-size:15px;font-weight:700;color:var(--c,#ff6fa8);text-shadow:0 2px 8px rgba(0,0,0,.18);animation:mn-float 1.3s ease-out both;}
        @keyframes mn-float{0%{opacity:0;transform:translateY(8px) scale(.8)}20%{opacity:1}100%{opacity:0;transform:translateY(-30px) scale(1.1)}}
        #gw-overlay .mn-board{position:relative;display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:4px;}
        #gw-overlay .mn-t{position:relative;aspect-ratio:1;border-radius:11px;background:var(--tile);border:1px solid var(--tileb);box-shadow:var(--sh);overflow:hidden;display:flex;flex-direction:column;align-items:center;justify-content:flex-end;padding:0 2px 4px;text-align:center;box-sizing:border-box;transition:background .35s,border-color .35s;}
        #gw-overlay .mn-t .bd{position:absolute;left:0;right:0;top:0;height:7px;background:var(--gc);}
        #gw-overlay .mn-t .nm{font-size:9.5px;line-height:1.18;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;word-break:break-all;}
        #gw-overlay .mn-t .pr{font-size:8.5px;color:var(--mut);margin-top:1px;}
        #gw-overlay .mn-t .ow{position:absolute;right:3px;top:9px;width:11px;height:11px;color:var(--oc);}
        #gw-overlay .mn-t .lv{position:absolute;left:3px;top:9px;width:10px;height:10px;color:#dcc48e;}
        #gw-overlay .mn-t .ow svg,#gw-overlay .mn-t .lv svg{display:block;width:100%;height:100%;}
        #gw-overlay .mn-t.own-u{background:var(--ug);border-color:var(--u);--oc:var(--u);}
        #gw-overlay .mn-t.own-a{background:var(--ag);border-color:var(--a);--oc:var(--a);}
        #gw-overlay .mn-t.sp .ic{flex:1;display:flex;align-items:center;justify-content:center;color:var(--mut);}
        #gw-overlay .mn-t.sp .ic svg{width:21px;height:21px;}
        #gw-overlay .mn-t.sp.k-start .ic{color:var(--a);}
        #gw-overlay .mn-t.sp .nm{font-size:9px;color:var(--mut);}
        #gw-overlay .mn-t.pulse{animation:mn-pulse .7s ease;}
        @keyframes mn-pulse{0%{transform:scale(1)}35%{transform:scale(1.12);box-shadow:0 0 0 3px var(--c,rgba(255,150,190,.6)),0 8px 18px rgba(0,0,0,.2);z-index:6}100%{transform:scale(1)}}
        #gw-overlay .mn-t.stamp .ow{animation:mn-stamp .6s cubic-bezier(.2,1.6,.4,1) both;}
        @keyframes mn-stamp{0%{transform:scale(3);opacity:0}100%{transform:scale(1);opacity:1}}
        #gw-overlay .mn-tok{position:absolute;z-index:5;width:20px;height:20px;margin:-10px 0 0 -10px;border-radius:50%;background:var(--c);color:#fff;font-size:10px;font-weight:700;display:flex;align-items:center;justify-content:center;border:2px solid #fff;box-shadow:0 3px 8px rgba(0,0,0,.28);transition:left .2s ease,top .2s ease,opacity .25s;box-sizing:border-box;}
        #gw-overlay .mn-tok.u{--c:var(--u);transform:translate(-8px,-5px);}#gw-overlay .mn-tok.a{--c:var(--a);transform:translate(8px,-5px);}
        #gw-overlay .mn-tok.hop{animation:mn-hop .2s ease;}
        @keyframes mn-hop{50%{translate:0 -9px}}
        #gw-overlay .mn-tok.on::after{content:"";position:absolute;inset:-5px;border-radius:50%;border:2px solid var(--c);opacity:.5;animation:mn-ring 1.6s ease-out infinite;}
        @keyframes mn-ring{from{transform:scale(.7);opacity:.7}to{transform:scale(1.35);opacity:0}}
        #gw-overlay .mn-c{grid-area:2/2/6/6;position:relative;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px;text-align:center;border-radius:14px;}
        #gw-overlay .mn-rd{font-size:10px;letter-spacing:2px;color:var(--mut);}
        #gw-overlay .mn-dice{display:flex;gap:16px;height:56px;align-items:center;justify-content:center;perspective:320px;-webkit-perspective:320px;}
        #gw-overlay .mn-dw{width:38px;height:38px;}
        #gw-overlay .mn-die{position:relative;width:38px;height:38px;transform-style:preserve-3d;-webkit-transform-style:preserve-3d;}
        #gw-overlay .mn-die .f{position:absolute;inset:0;border-radius:9px;background:linear-gradient(145deg,#fff,#eceaf3);border:1px solid rgba(0,0,0,.08);display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);padding:6px;box-sizing:border-box;backface-visibility:hidden;-webkit-backface-visibility:hidden;}
        #gw-overlay .mn-die .f i{width:6px;height:6px;border-radius:50%;background:#4d4357;place-self:center;opacity:0;}
        #gw-overlay .mn-die .f1 i:nth-child(5),#gw-overlay .mn-die .f2 i:nth-child(1),#gw-overlay .mn-die .f2 i:nth-child(9),#gw-overlay .mn-die .f3 i:nth-child(1),#gw-overlay .mn-die .f3 i:nth-child(5),#gw-overlay .mn-die .f3 i:nth-child(9),#gw-overlay .mn-die .f4 i:nth-child(1),#gw-overlay .mn-die .f4 i:nth-child(3),#gw-overlay .mn-die .f4 i:nth-child(7),#gw-overlay .mn-die .f4 i:nth-child(9),#gw-overlay .mn-die .f5 i:nth-child(1),#gw-overlay .mn-die .f5 i:nth-child(3),#gw-overlay .mn-die .f5 i:nth-child(5),#gw-overlay .mn-die .f5 i:nth-child(7),#gw-overlay .mn-die .f5 i:nth-child(9),#gw-overlay .mn-die .f6 i:nth-child(1),#gw-overlay .mn-die .f6 i:nth-child(3),#gw-overlay .mn-die .f6 i:nth-child(4),#gw-overlay .mn-die .f6 i:nth-child(6),#gw-overlay .mn-die .f6 i:nth-child(7),#gw-overlay .mn-die .f6 i:nth-child(9){opacity:1;}
        #gw-overlay .mn-die .f1{transform:translateZ(19px);}#gw-overlay .mn-die .f6{transform:rotateY(180deg) translateZ(19px);}
        #gw-overlay .mn-die .f2{transform:rotateY(90deg) translateZ(19px);}#gw-overlay .mn-die .f5{transform:rotateY(-90deg) translateZ(19px);}
        #gw-overlay .mn-die .f3{transform:rotateX(90deg) translateZ(19px);}#gw-overlay .mn-die .f4{transform:rotateX(-90deg) translateZ(19px);}
        #gw-overlay .mn-msg .mt{text-align:center;max-width:100%;}
        #gw-overlay .mn-msg{min-height:30px;font-size:11.5px;line-height:1.55;padding:0 8px;color:var(--tx);opacity:.92;display:flex;align-items:center;justify-content:center;}
        #gw-overlay .mn-evc{position:absolute;inset:3px;z-index:8;border-radius:16px;background:var(--card);border:1px solid var(--tileb);box-shadow:0 10px 26px rgba(0,0,0,.18);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:5px;padding:10px 12px;opacity:0;pointer-events:none;transform:scale(.86) rotateY(50deg);transition:opacity .2s;}
        #gw-overlay .mn-evc.show{opacity:1;pointer-events:auto;animation:mn-flipin .55s cubic-bezier(.2,1.25,.4,1) both;}
        @keyframes mn-flipin{from{opacity:0;transform:scale(.8) rotateY(70deg)}to{opacity:1;transform:none}}
        #gw-overlay .mn-evc .ic{width:26px;height:26px;color:var(--a);}
        #gw-overlay .mn-evc .ic svg{width:100%;height:100%;display:block;}
        #gw-overlay .mn-evc .tt{font-size:13.5px;font-weight:600;letter-spacing:.5px;}
        #gw-overlay .mn-evc .dd{font-size:11.5px;line-height:1.55;opacity:.85;}
        #gw-overlay .mn-evc .rs{margin-top:2px;padding:3px 10px;border-radius:10px;background:var(--sub);border:1px solid var(--tileb);font-size:11px;color:var(--tx);}
        #gw-overlay .mn-evc .gc{display:inline-block;width:10px;height:10px;border-radius:3px;margin-right:5px;vertical-align:-1px;}
        #gw-overlay .mn-act{margin-top:12px;display:flex;flex-direction:column;gap:8px;}
        #gw-overlay .mn-row{display:flex;gap:8px;}
        #gw-overlay .mn-b{flex:1;text-align:center;padding:11px 8px;border-radius:14px;background:var(--btn);color:var(--btnt);font-size:13.5px;font-weight:500;letter-spacing:.5px;cursor:pointer;user-select:none;-webkit-user-select:none;transition:transform .12s,opacity .12s;box-shadow:0 6px 14px var(--bsh);-webkit-tap-highlight-color:transparent;}
        #gw-overlay .mn-b:active{transform:scale(.97);opacity:.88;}
        #gw-overlay .mn-b.alt{background:var(--sub);color:var(--tx);box-shadow:none;border:1px solid var(--tileb);}
        #gw-overlay .mn-b.off{opacity:.4;pointer-events:none;}
        #gw-overlay .mn-b.big{padding:14px 8px;font-size:15px;letter-spacing:2px;animation:mn-glow 2.2s ease-in-out infinite;}
        @keyframes mn-glow{50%{box-shadow:0 8px 22px var(--bsh),0 0 0 4px var(--ag)}}
        #gw-overlay .mn-hint{font-size:11.5px;color:var(--mut);text-align:center;line-height:1.6;}
        #gw-overlay .mn-chips{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;}
        #gw-overlay .mn-chip{padding:5px 10px;border-radius:12px;background:var(--sub);border:1px solid var(--tileb);font-size:11.5px;color:var(--tx);cursor:pointer;user-select:none;-webkit-user-select:none;}
        #gw-overlay .mn-chip.dis{opacity:.45;pointer-events:none;}
        #gw-overlay .mn-chip.on{background:var(--btn);color:var(--btnt);}
        #gw-overlay .mn-dots i{display:inline-block;width:3px;height:3px;border-radius:50%;background:currentColor;margin-left:3px;animation:mn-dot 1.2s ease-in-out infinite;opacity:.4;}
        #gw-overlay .mn-dots i:nth-child(2){animation-delay:.18s}#gw-overlay .mn-dots i:nth-child(3){animation-delay:.36s}
        @keyframes mn-dot{0%,80%,100%{opacity:.25}40%{opacity:1}}
        #gw-overlay .mn-av{overflow:hidden;position:relative;}
        #gw-overlay .mn-av.big{width:44px;height:44px;font-size:16px;margin-bottom:4px;}
        #gw-overlay .mn-av.big.a{--c:var(--a);}
        #gw-overlay .mn-av img,#gw-overlay .mn-tok img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;border-radius:50%;display:block;}
        #gw-overlay .mn-evc .sy{margin-top:3px;padding:6px 9px;border-radius:11px;background:var(--sub);border:1px dashed var(--tileb);font-size:11px;line-height:1.5;text-align:left;width:100%;box-sizing:border-box;}
        #gw-overlay .mn-evc .sy b{display:block;font-size:9.5px;letter-spacing:1px;opacity:.6;margin-bottom:2px;font-weight:500;}
        #gw-overlay .mn-btn.off{opacity:.5;pointer-events:none;}
        #gw-overlay .mn-log{margin-top:12px;background:#fafafb;border-radius:12px;padding:0 10px;font-size:12px;color:#a0a0a6;line-height:20px;height:60px;overflow-y:auto;-webkit-overflow-scrolling:touch;box-sizing:content-box;}
        #gw-overlay .mn-log div:last-child{color:#333;}
        #gw-overlay .mn-log::before,#gw-overlay .mn-log::after{content:"";display:block;height:6px;}
        #gw-overlay .mn-res{position:relative;text-align:center;padding:26px 14px 20px;}
        #gw-overlay .mn-res h3{margin:0;font-size:23px;font-weight:600;letter-spacing:4px;animation:mn-pop .7s cubic-bezier(.2,1.4,.4,1) both;}
        #gw-overlay .mn-res .sc{display:flex;align-items:center;justify-content:center;gap:18px;margin:16px 0 4px;font-size:12px;opacity:.9;}
        #gw-overlay .mn-res .sc div{display:flex;flex-direction:column;align-items:center;gap:4px;}
        #gw-overlay .mn-res .sc em{font-style:normal;font-size:30px;font-weight:700;line-height:1;}
        #gw-overlay .mn-res .sc span{font-size:20px;opacity:.5;}
        @keyframes mn-pop{from{opacity:0;transform:scale(.6)}}
        #gw-overlay .mn-res .cf{position:absolute;top:-8px;width:7px;height:7px;border-radius:2px;opacity:0;animation:mn-fall 2.4s ease-in var(--d) both;}
        @keyframes mn-fall{0%{opacity:0;transform:translateY(0) rotate(0)}12%{opacity:1}100%{opacity:0;transform:translateY(230px) rotate(320deg)}}
        #gw-overlay .mn-wish{margin-top:14px;text-align:left;}
        #gw-overlay .mn-wish .ti{font-size:12px;letter-spacing:1px;opacity:.8;margin-bottom:8px;text-align:center;}
        #gw-overlay .mn-wish .mn-in{background:rgba(255,255,255,.9);border-color:rgba(0,0,0,.06);margin-top:8px;}`;
        document.head.appendChild(s);
    }

    // ---------- 视图 ----------
    const DIE_ROT = { 1: [0, 0], 6: [0, 180], 2: [0, -90], 5: [0, 90], 3: [-90, 0], 4: [90, 0] };
    const dieHtml = v => `<div class="mn-dw"><div class="mn-die" data-v="${v}" style="transform:rotateX(${DIE_ROT[v][0]}deg) rotateY(${DIE_ROT[v][1]}deg)">${[1, 6, 2, 5, 3, 4].map(n => `<div class="f f${n}">${'<i></i>'.repeat(9)}</div>`).join('')}</div></div>`;
    const avImg = (url, ini) => `${esc(ini)}${url ? `<img src="${esc(url)}" alt="" draggable="false" onerror="this.remove()">` : ''}`;
    const avOf = (who, chat) => who === 'user' ? avImg(chat.myAvatar, '我') : avImg(chat.avatar, Array.from(nm(chat))[0] || 'T');
    const tileHtml = (g, t, vis) => {
        const [r, c] = rc(t.idx), ar = `grid-area:${r + 1}/${c + 1}`;
        if (t.k === 'p') {
            const ow = vis.owner[t.idx], lv = vis.lvl[t.idx];
            return `<div class="mn-t p${ow ? ' own-' + (ow === 'user' ? 'u' : 'a') : ''}" data-t="${t.idx}" style="${ar};--gc:var(--g-${t.g})"><i class="bd"></i><span class="ow">${ow ? HEART : ''}</span><span class="lv">${lv ? SPARK : ''}</span><span class="nm">${esc(t.n)}</span><span class="pr">${t.p}</span></div>`;
        }
        return `<div class="mn-t sp k-${t.k}" data-t="${t.idx}" style="${ar}"><span class="ic">${TICON[t.k]}</span><span class="nm">${esc(t.n)}</span></div>`;
    };
    const tokHtml = (who, idx, chat, on) => { const [r, c] = rc(idx); return `<div class="mn-tok ${who === 'user' ? 'u' : 'a'}${on ? ' on' : ''}" style="left:${(c + .5) / 6 * 100}%;top:${(r + .5) / 6 * 100}%">${avOf(who, chat)}</div>`; };
    const plHtml = (who, chat, g, cash, on) => `<div class="mn-pl ${who === 'user' ? 'u' : 'a'}${on ? ' on' : ''}"><span class="mn-av">${avOf(who, chat)}</span><div class="w"><b>${who === 'user' ? '你' : esc(nm(chat))}</b><em data-cash="${who}">${HEART}<span>${cash}</span></em></div></div>`;
    const syBox = s => s ? `<div class="sy"><b>和 TA 互动</b>${esc(s)}</div>` : '';
    let picking = false, itemSheet = null, genBusy = false, genDraft = {};
    function evCardHtml(g, chat) {
        const N = esc(nm(chat)), pd = g.pending;
        if (itemSheet && !pd && g.turn === 'user' && (g.phase === 'roll' || g.phase === 'cold') && g.items.user[itemSheet] > 0) return `<div class="ic">${SPARK}</div><div class="tt">${ITEMS[itemSheet]} ×${g.items.user[itemSheet]}</div><div class="dd">${esc(ITEM_DESC[itemSheet])}</div>`;
        if (!pd) return '';
        if (pd.who === 'ai') {
            if (pd.type === 'taxreq') return `<div class="ic">${TICON.tax}</div><div class="tt">${esc(pd.tname)}</div><div class="dd">你撒娇让${N}替你付 ${pd.amt}<br>等${N}回应…</div>`;
            if (pd.type === 'rentreq') return `<div class="ic">${SPARK}</div><div class="tt">${esc(pd.tname)}</div><div class="dd">你撒娇求${N}免租 ${pd.amt}<br>等${N}回应…</div>`;
            return '';
        }
        if (pd.type === 'task') return `<div class="ic">${TICON.task}</div><div class="tt">${esc(g.tiles[g.pos.user].n)}</div><div class="dd">${esc(pd.text)}</div><div class="rs">做到了有奖励 · 可换一次</div>`;
        if (pd.type === 'draw') return `<div class="ic">${TICON.card}</div><div class="tt">${esc(g.tiles[g.pos.user].n)}</div><div class="dd">翻开一张看看吧</div>`;
        if (pd.type === 'say') return `<div class="ic">${TICON[pd.ic === 'card' ? 'card' : pd.ic]}</div><div class="tt">${esc(pd.title)}</div><div class="dd">${esc(pd.d)}</div>${pd.fxs ? `<div class="rs">${esc(pd.fxs)}</div>` : ''}${syBox(pd.sy)}`;
        if (pd.type === 'tax') return `<div class="ic">${TICON.tax}</div><div class="tt">${esc(pd.tname)}</div><div class="dd">这一站要付 ${pd.amt}<br>自己付，或者撒娇让${N}买单</div>${syBox(sayOf(g, 'tax').sy)}`;
        if (pd.type === 'taxhelp') return `<div class="ic">${TICON.tax}</div><div class="tt">${N}在撒娇</div><div class="dd">${N}想让你替 ta 付 ${pd.amt}</div><div class="rs">帮 ta 付，ta 欠你一个人情（得撒娇卡）</div>`;
        if (pd.type === 'rent') return `<div class="tt">${esc(pd.tname)}</div><div class="dd">这是${N}的地盘<br>租金 ${pd.amt}</div>${syBox(sayOf(g, 'rent').sy)}`;
        if (pd.type === 'renthelp') return `<div class="ic">${SPARK}</div><div class="tt">${N}在撒娇</div><div class="dd">${N}走到你的「${esc(pd.tname)}」，想让你免了 ${pd.amt} 租金</div><div class="rs">免了的话 ta 欠你一个人情（得撒娇卡）</div>`;
        if (pd.type === 'taskjudge') return `<div class="ic">${TICON.task}</div><div class="tt">${N}的小任务</div><div class="dd">${esc(pd.text)}</div><div class="rs">看${N}完成得怎么样，由你验收</div>`;
        if (pd.type === 'rescue') return `<div class="ic">${TICON.cold}</div><div class="tt">${N}被关在冷战角</div><div class="dd">要去哄哄 ta 吗？</div><div class="rs">和好后两个人各 +${RESCUE_GAIN}</div>${syBox(sayOf(g, 'cold').rsy)}`;
        const t = g.tiles[pd.ti];
        if (pd.type === 'buy') return `<div class="tt"><i class="gc" style="background:var(--g-${t.g})"></i>${esc(t.n)}</div><div class="dd">${GNAME[t.g]}区 · 空地<br>价格 ${t.p} ｜ 租金 ${baseRent(t.p)}</div><div class="rs">同色凑齐 租金×2</div>`;
        return `<div class="ic">${SPARK}</div><div class="tt">${esc(t.n)}</div><div class="dd">布置成你们的小回忆<br>花费 ${upgCost(t.p)}，租金翻倍</div>`;
    }
    function msgText(g, chat) {
        const N = esc(nm(chat)), dots = '<span class="mn-dots"><i></i><i></i><i></i></span>';
        if (g.replay) return `${N}正在行动${dots}`;
        const pd = g.pending;
        if (pd && pd.who === 'ai') return `${N}在考虑${pd.type === 'buy' ? '要不要认领这里' : pd.type === 'upg' ? '要不要布置' : pd.type === 'taxreq' ? '要不要帮你买单' : pd.type === 'rentreq' ? '要不要免你的租' : '怎么付这笔钱'}${dots}`;
        if (pd && pd.who === 'user') return { task: '完成任务，或者换一个', buy: '要认领这里吗？', upg: '要布置一下吗？', draw: '点一下，翻开它', say: '照着提示和 TA 互动一下吧', tax: '怎么付这笔钱呢？', taxhelp: `${N}在向你撒娇…`, rescue: `${N}被关在里面了…`, rent: '怎么付租金呢？', renthelp: `${N}在向你撒娇求免租…`, taskjudge: `看看${N}完成得怎么样` }[pd.type] || '';
        if (g.turn === 'user') return g.phase === 'cold' ? '在冷战角里……怎么办呢' : '轮到你了，掷骰子吧';
        return `等${N}行动${dots}`;
    }
    function itemSheetActs(g, chat) {
        const N = esc(nm(chat)), k = itemSheet, cold = g.phase === 'cold';
        if (k === 'remote') return `<div class="mn-row"><div class="mn-b" data-mn="pick">指定点数掷骰</div><div class="mn-b alt" data-mn="itemclose">先留着</div></div>`;
        if (k === 'soothe') return `<div class="mn-row">${cold ? '<div class="mn-b" data-mn="soothe_self">用它离开冷战角</div>' : ''}<div class="mn-b${cold ? ' alt' : ''}" data-mn="soothe_partner">哄哄${N}</div><div class="mn-b alt" data-mn="itemclose">先留着</div></div><div class="mn-hint">${g.cold.ai ? N + '正被关着，哄一哄就和好了' : N + '心动值 +' + CHEER_GAIN + '，ta 会回应你'}</div>`;
        return `<div class="mn-row"><div class="mn-b alt" data-mn="itemclose">知道了</div></div>`;
    }
    function actHtml(g, chat) {
        if (g.replay) return `<div class="mn-hint">${esc(nm(chat))}正在行动…</div>`;
        const pd = g.pending, N = esc(nm(chat));
        if (pd && pd.who === 'user') {
            switch (pd.type) {
                case 'buy': { const t = g.tiles[pd.ti]; return `<div class="mn-row"><div class="mn-b" data-mn="yes">认领 ${t.p}</div><div class="mn-b alt" data-mn="no">放弃</div></div><div class="mn-row"><div class="mn-b alt" data-mn="gift">买下送给${N}</div></div>`; }
                case 'upg': { const t = g.tiles[pd.ti]; return `<div class="mn-row"><div class="mn-b" data-mn="yes">布置 ${upgCost(t.p)}</div><div class="mn-b alt" data-mn="no">不了</div></div>`; }
                case 'task': return `<div class="mn-row"><div class="mn-b" data-mn="done">做到了</div><div class="mn-b alt${pd.swaps >= 1 ? ' off' : ''}" data-mn="swap">换一个</div><div class="mn-b alt" data-mn="skip">跳过</div></div><div class="mn-hint">可以在聊天里完成它，${N}会配合你</div>`;
                case 'draw': return `<div class="mn-row"><div class="mn-b big" data-mn="flip">翻开${esc(g.tiles[g.pos.user].n)}</div></div>`;
                case 'say': return `<div class="mn-row"><div class="mn-b" data-mn="saydone">说好了 +${SAY_BONUS}</div><div class="mn-b alt" data-mn="saynext">继续</div></div><div class="mn-hint">可以去聊天里互动，回来再点“说好了”</div>`;
                case 'tax': return `<div class="mn-row"><div class="mn-b alt${g.cash.user >= pd.amt ? '' : ' off'}" data-mn="pay">自己付 ${pd.amt}</div><div class="mn-b" data-mn="beg">撒娇让${N}买单</div></div>`;
                case 'taxhelp': return `<div class="mn-row"><div class="mn-b" data-mn="help">帮${N}付 ${pd.amt}</div><div class="mn-b alt" data-mn="nohelp">不帮，让它自己付</div></div>`;
                case 'rent': return `<div class="mn-row"><div class="mn-b alt" data-mn="pay">付租金 ${pd.amt}</div><div class="mn-b" data-mn="beg">撒娇求免租</div></div>`;
                case 'renthelp': return `<div class="mn-row"><div class="mn-b" data-mn="help">免了吧</div><div class="mn-b alt" data-mn="nohelp">照收不误</div></div>`;
                case 'taskjudge': return `<div class="mn-row"><div class="mn-b" data-mn="judgeyes">满意，奖励 +50</div><div class="mn-b alt" data-mn="judgeno">还差一点</div></div><div class="mn-hint">先去聊天里看看${N}的表现</div>`;
                case 'rescue': return `<div class="mn-row"><div class="mn-b" data-mn="rescue">去哄哄${N}</div><div class="mn-b alt" data-mn="pass">路过</div></div>`;
            }
        }
        if (pd && pd.who === 'ai') return `<div class="mn-row"><div class="mn-b" data-mn="ask">请${N}回应</div><div class="mn-b alt" data-mn="sysdecide">系统代${N}决定</div></div><div class="mn-hint">也可以回聊天点发送，${N}回复时会表态</div>`;
        if (g.turn === 'ai') return `<div class="mn-row"><div class="mn-b" data-mn="ask">请${N}行动</div></div><div class="mn-hint">也可以直接回聊天点发送，${N}回复时系统会替它走好</div>`;
        const it = g.items.user;
        if (itemSheet && it[itemSheet] > 0) return itemSheetActs(g, chat);
        if (g.phase === 'cold') return `<div class="mn-hint">冷战中……要不要先和好？</div><div class="mn-row"><div class="mn-b${g.cash.user >= 100 ? '' : ' off'}" data-mn="coldpay">付 100 道歉</div><div class="mn-b alt${it.soothe ? '' : ' off'}" data-mn="coldsoothe">哄哄卡 ×${it.soothe}</div><div class="mn-b alt" data-mn="coldwait">等一回合</div></div>`;
        if (picking) return `<div class="mn-hint">指定这一回合的点数</div><div class="mn-chips">${[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map(n => `<div class="mn-chip" data-mn="rollto" data-n="${n}">${n}</div>`).join('')}</div><div class="mn-row"><div class="mn-b alt" data-mn="unpick">取消</div></div>`;
        let h = `<div class="mn-row"><div class="mn-b big" data-mn="roll">掷骰子</div></div>`;
        if (it.remote || it.coax || it.soothe) h += `<div class="mn-chips">${['remote', 'coax', 'soothe'].filter(k => it[k]).map(k => `<div class="mn-chip" data-mn="item" data-k="${k}">${ITEMS[k]} ×${it[k]}</div>`).join('')}</div><div class="mn-hint">点一下道具看看怎么用</div>`;
        return h;
    }
    function renderSetup(body, chat) {
        const adult = !!lsGet(ADULT_KEY, false), sw = c => ['food', 'fun', 'rom', 'trip'].map(k => `<i style="background:${c[k]}"></i>`).join('');
        const dayC = { food: '#ecd3c3', fun: '#c3d4e8', rom: '#e9cbd6', trip: '#c6dfd0' }, nightC = { food: '#d6b3a2', fun: '#a3b8d8', rom: '#d6aabd', trip: '#a6cfbd' };
        body.innerHTML = `<div class="gx-hero" style="padding:16px 14px 14px"><div class="gx-h1" style="margin-top:0">恋爱大富翁</div><div class="gx-p">在你们的约会地图上走一圈：认领地点、收租、抽卡、做小任务。<br>回合结束比总资产，谁的多谁赢。</div></div>
            <div class="mn-sec">选一个版本</div>
            <div class="mn-packs">
              <div class="mn-pk day${cfg.pack === 'day' ? ' on' : ''}" data-mn="pack" data-v="day"><b>日常·甜甜</b><small>暖暖的约会地图<br>牵手、夸夸、撒娇</small><div class="dots">${sw(dayC)}</div><div class="hh">${HEART}</div></div>
              <div class="mn-pk night${cfg.pack === 'night' ? ' on' : ''}" data-mn="pack" data-v="night"><b>深夜·微醺</b><small>夜色里更暧昧一点<br>撩人的小任务</small><span class="tag">18+</span><div class="dots">${sw(nightC)}</div><div class="hh">${HEART}</div></div>
            </div>
            <div class="mn-sec">回合数<small>每人走这么多回合</small></div>
            <div class="mn-opts">${[8, 12, 16].map(n => `<div class="mn-o${cfg.rounds === n ? ' on' : ''}" data-mn="rounds" data-v="${n}">${n} 回合</div>`).join('')}</div>
            <div class="mn-btn soft" data-mn="edit">自订地点、小故事和小任务 ›</div>
            <div class="mn-btn" data-mn="start">开始游戏</div>
            <div class="mn-note">${esc(nm(chat))}会在聊天里和你一起玩，认领地点这类决定由它自己说了算。</div>
            ${confirmNight && !adult ? `<div class="mn-mask"><div class="bx"><b style="font-size:15px;color:#333;">深夜版 · 18+</b><br>这个版本有暧昧、撩人的内容，<br>仅限已满 18 岁的玩家。<div class="mn-btn" data-mn="adultyes" style="margin-top:14px;">我已满 18 岁</div><div class="mn-link" data-mn="adultno">返回日常版</div></div></div>` : ''}`;
    }
    function renderEdit(body, chat) {
        const pk = PACKS[editPack], c = genDraft[editPack] || loadCust()[editPack] || {}, gc = ['#ecd3c3', '#c3d4e8', '#e9cbd6', '#c6dfd0'], N = esc(nm(chat));
        body.innerHTML = `<div class="mn-sub"><b style="color:#555;">自订 · ${pk.name}</b><br>留空就用默认。小故事会在走到那一格时告诉${N}，它会顺着聊起你们的回忆。</div>
            <div class="mn-opts" style="margin:10px 0 6px;">${['day', 'night'].map(k => `<div class="mn-o${editPack === k ? ' on' : ''}" data-mn="editpack" data-v="${k}">${PACKS[k].name}</div>`).join('')}</div>
            <div class="mn-btn soft${genBusy ? ' off' : ''}" data-mn="gen" style="margin-top:8px;">${genBusy ? N + '正在想你们的专属地图…' : '让' + N + '帮你生成专属地图 ✦'}</div>
            ${genDraft[editPack] ? '<div class="mn-note" style="margin-top:6px;">已生成，可以直接改，满意了点保存</div>' : ''}
            <div class="mn-sec">12 个地点<small>名字（最多 8 字）｜ 小故事</small></div>
            ${pk.props.map((n, i) => `<div class="mn-er"><i class="dt" style="background:${gc[Math.floor(i / 3)]}"></i><input class="mn-in" data-k="n" data-i="${i}" maxlength="8" placeholder="${esc(n)}" value="${esc((c.names && c.names[i]) || '')}"><input class="mn-in" data-k="m" data-i="${i}" maxlength="40" placeholder="只有你们知道的小故事（可不填）" value="${esc((c.memos && c.memos[i]) || '')}"></div>`).join('')}
            <div class="mn-sec">额外的小任务<small>一行一条，会加进任务池</small></div><textarea class="mn-ta" data-k="tasks" placeholder="例如：说出我们第一次牵手的天气">${esc(c.tasks || '')}</textarea>
            <div class="mn-btn" data-mn="editsave">保存</div><div class="mn-link" data-mn="editreset">恢复这个版本的默认</div><div class="mn-link" data-mn="editback" style="margin-top:6px;">返回</div>`;
    }
    function renderPlay(body, chat, g) {
        const vis = g.replay ? g.replay.before : { pos: g.pos, cash: g.cash, owner: g.owner, lvl: g.lvl, dice: g.dice };
        const on = g.status === 'playing' ? (g.replay ? 'ai' : g.turn) : '', rd = g.replay ? Math.max(1, Math.min(g.rounds, g.tc.user)) : Math.min(g.rounds, Math.min(g.tc.user, g.tc.ai) + 1);
        const evc = g.replay ? '' : evCardHtml(g, chat), dice = vis.dice || [4, 3];
        body.innerHTML = `<div class="mn-stage mn-${g.pack}">
            <div class="mn-hud">${plHtml('user', chat, g, vis.cash.user, on === 'user')}${plHtml('ai', chat, g, vis.cash.ai, on === 'ai')}</div>
            <div class="mn-board">${g.tiles.map(t => tileHtml(g, t, vis)).join('')}
              <div class="mn-c"><div class="mn-rd">第 ${rd} / ${g.rounds} 回合</div><div class="mn-dice">${dieHtml(dice[0])}${dieHtml(dice[1])}</div><div class="mn-msg"><div class="mt">${msgText(g, chat)}</div></div><div class="mn-evc${evc ? ' show' : ''}">${evc}</div></div>
              ${tokHtml('user', vis.pos.user, chat, on === 'user')}${tokHtml('ai', vis.pos.ai, chat, on === 'ai')}
            </div><div class="mn-act">${g.status === 'playing' ? actHtml(g, chat) : ''}</div></div>
            <div class="mn-log">${(g.replay && g.replay.lg != null ? g.log.slice(0, g.replay.lg) : g.log).map(t => `<div>${esc(t)}</div>`).join('')}</div>${g.status === 'playing' ? `<div class="mn-link" data-mn="end">${endAsk ? '再点一次确认结束' : '结束这局'}</div>` : ''}`;
        const lg = body.querySelector('.mn-log'), toEnd = () => { if (lg) lg.scrollTop = lg.scrollHeight; };
        toEnd(); setTimeout(toEnd, 30); setTimeout(toEnd, 200);
        if (g.replay) setTimeout(() => tryReplay(body), 150);
    }
    function renderResult(body, chat, g) {
        const w = g.winner, N = esc(nm(chat)), cols = ['#ead0d8', '#efe2bd', '#cfdcec', '#cfe3d4', '#ddd3ee'];
        const cf = w === 'user' ? Array.from({ length: 18 }, (_, i) => `<i class="cf" style="left:${4 + i * 5.4}%;background:${cols[i % 5]};--d:${(i % 6) * .12}s"></i>`).join('') : '';
        body.innerHTML = `<div class="mn-stage mn-${g.pack}"><div class="mn-res">${cf}<h3>${w === 'user' ? '你赢了' : w === 'ai' ? N + '赢了' : '平局'}</h3>
            <div class="sc"><div><span class="mn-av big">${avOf('user', chat)}</span><em>${g.final ? g.final.user : 0}</em>你的总资产</div><span>:</span><div><span class="mn-av big a">${avOf('ai', chat)}</span><em>${g.final ? g.final.ai : 0}</em>${N}的总资产</div></div></div></div>
            <div class="mn-btn" data-mn="again">再来一局</div>`;
        if (!g.resultShown) { g.resultShown = true; save(); }   // 结算页看过之后，下次再打开就回到开局页
    }

    // ---------- 动画 ----------
    function rollDice(body, d) { body.querySelectorAll('.mn-die').forEach((el, i) => { const [tx, ty] = DIE_ROT[d[i]]; el.style.transform = `rotateX(${tx}deg) rotateY(${ty}deg)`; }); }
    function placeTok(body, who, idx, hop) {
        const tok = body.querySelector('.mn-tok.' + (who === 'user' ? 'u' : 'a')); if (!tok) return;
        const [r, c] = rc(idx); tok.style.left = (c + .5) / 6 * 100 + '%'; tok.style.top = (r + .5) / 6 * 100 + '%';
        if (hop) { tok.classList.remove('hop'); void tok.offsetWidth; tok.classList.add('hop'); }
    }
    async function hop(body, who, from, to, live, dir) { placeTok(body, who, to, false); await sleep(150); }
    function pulse(body, idx, who) { const t = body.querySelector(`.mn-t[data-t="${idx}"]`); if (!t) return; t.style.setProperty('--c', who === 'user' ? 'var(--u)' : 'var(--a)'); t.classList.remove('pulse'); void t.offsetWidth; t.classList.add('pulse'); }
    const msgSet = (body, h) => { const m = body.querySelector('.mn-msg'); if (m) m.innerHTML = `<div class="mt">${h}</div>`; };
    function tween(el, from, to) { el.textContent = to; }
    function cashTo(body, cash) { ['user', 'ai'].forEach((w, i) => { const el = body.querySelector(`[data-cash="${w}"] span`); if (!el) return; const cur = parseInt(el.textContent, 10) || 0; if (cur !== cash[i]) tween(el, cur, cash[i]); }); }
    function floatTxt(body, who, txt) {
        return;   // 已取消飘字动画
        const pl = body.querySelector('.mn-pl.' + (who === 'user' ? 'u' : 'a')), st = body.querySelector('.mn-stage'); if (!pl || !st) return;
        const r = pl.getBoundingClientRect(), sr = st.getBoundingClientRect(), el = document.createElement('span');
        el.className = 'mn-fl'; el.textContent = txt; el.style.setProperty('--c', who === 'user' ? 'var(--u)' : 'var(--a)'); el.style.left = (r.left - sr.left + r.width * .45) + 'px'; el.style.top = (r.top - sr.top + 4) + 'px';
        st.appendChild(el); setTimeout(() => el.remove(), 1400);
    }
    async function showCard(body, html, ms) { const c = body.querySelector('.mn-evc'); if (!c) return; c.innerHTML = html; c.classList.remove('show'); void c.offsetWidth; c.classList.add('show'); if (ms < 0) return; await sleep(ms); c.classList.remove('show'); }
    function hideCard(body) { const c = body.querySelector('.mn-evc'); if (c) c.classList.remove('show'); }
    function ownTile(body, idx, who, lvl) {
        const t = body.querySelector(`.mn-t[data-t="${idx}"]`); if (!t) return;
        t.classList.remove('own-u', 'own-a', 'stamp'); t.classList.add(who === 'user' ? 'own-u' : 'own-a'); void t.offsetWidth; t.classList.add('stamp');
        t.querySelector('.ow').innerHTML = HEART; if (lvl) t.querySelector('.lv').innerHTML = SPARK;
    }
    async function playEv(body, e, live, g, chat) {
        const sc = who => (who === 'user' ? '你' : esc(nm(chat))), N = esc(nm(chat));
        const syb = s => s ? `<div class="sy"><b>和 TA 互动</b>${esc(s)}</div>` : '';
        switch (e.t) {
            case 'roll': msgSet(body, `${sc(e.who)}掷骰子…`); rollDice(body, e.d); await sleep(350); if (!live()) return; await hop(body, e.who, e.from, e.to, live, 1); pulse(body, e.to, e.who); msgSet(body, `走到「${esc(e.tname)}」`); if (e.memo) await showCard(body, `<div class="ic">${HEART}</div><div class="tt">${esc(e.tname)}</div><div class="dd">${esc(e.memo)}</div><div class="rs">你们的回忆</div>`, 2800); else await sleep(450); break;
            case 'start': floatTxt(body, e.who, '+' + e.amt); cashTo(body, e.cash); msgSet(body, `路过「${esc(g.tiles[0].n)}」，领到 ${e.amt}`); await sleep(750); break;
            case 'buy': hideCard(body); ownTile(body, e.ti, e.owner || e.who, 0); floatTxt(body, e.who, '-' + e.price); cashTo(body, e.cash); msgSet(body, e.gift ? `${sc(e.who)}买下「${esc(e.tname)}」，送给了${e.owner === 'user' ? '你' : N} ♥` : `${sc(e.who)}认领了「${esc(e.tname)}」`); await sleep(e.gift ? 1300 : 900); break;
            case 'pass': hideCard(body); msgSet(body, `${sc(e.who)}放弃了「${esc(e.tname)}」`); await sleep(600); break;
            case 'upg': hideCard(body); ownTile(body, e.ti, e.who, 1); floatTxt(body, e.who, '-' + e.cost); cashTo(body, e.cash); msgSet(body, `「${esc(e.tname)}」布置好了 ✦`); await sleep(900); break;
            case 'rent':
                hideCard(body); pulse(body, e.ti, e.to);
                if (e.stage === 'beg') { msgSet(body, `${sc(e.who)}撒娇：求${e.who === 'user' ? N : '你'}免了租金`); await sleep(1100); break; }
                if (e.free === 'waive') { msgSet(body, `${sc(e.to)}答应免租，得到一张撒娇卡 ♥`); await sleep(1200); break; }
                if (e.free) { msgSet(body, `${e.free === 'coax' ? '撒娇卡生效' : '被手下留情'}，免付租金 ♥`); await sleep(1000); break; }
                floatTxt(body, e.who, '-' + e.amt); floatTxt(body, e.to, '+' + e.amt); cashTo(body, e.cash);
                msgSet(body, e.refused ? `没成功，${sc(e.who)}还是付了租金 ${e.amt}` : `${sc(e.who)}付了租金 ${e.amt}`); await sleep(1000); break;
            case 'judge': hideCard(body); if (e.ok) { floatTxt(body, 'ai', '+' + e.amt); cashTo(body, e.cash); } msgSet(body, e.ok ? `验收通过，奖励 ${N} +${e.amt} ♥` : `${N}还要再努力一下`); await sleep(1000); break;
            case 'tax':
                hideCard(body);
                if (e.stage === 'beg') { msgSet(body, `${sc(e.who)}撒娇：想让${e.who === 'user' ? N : '你'}替${e.who === 'user' ? '你' : 'ta'}买单`); await sleep(1100); break; }
                floatTxt(body, e.by, '-' + e.amt); cashTo(body, e.cash);
                msgSet(body, e.by !== e.who ? `${sc(e.by)}替${sc(e.who)}付了 ${e.amt}，得到一张撒娇卡 ♥` : e.refused ? `没人帮忙，${sc(e.who)}自己付了 ${e.amt}` : `${sc(e.who)}付了 ${e.amt}`); await sleep(1200); break;
            case 'rest': floatTxt(body, e.who, '+' + e.amt); cashTo(body, e.cash); if (e.who === 'ai') await showCard(body, `<div class="ic">${TICON.rest}</div><div class="tt">${esc(e.title)}</div><div class="dd">${esc(e.d)}</div><div class="rs">心动值 +${e.amt}</div>${syb(e.sy)}`, 2600); else { msgSet(body, `休息一下，恢复 ${e.amt}`); await sleep(700); } break;
            case 'homecome': floatTxt(body, e.who, '+' + e.amt); cashTo(body, e.cash); if (e.who === 'ai') await showCard(body, `<div class="ic">${TICON.start}</div><div class="tt">${esc(e.title)}</div><div class="dd">${esc(e.d)}</div><div class="rs">团聚奖励 +${e.amt}</div>${syb(e.sy)}`, 2600); else { msgSet(body, `回到家了，团聚奖励 +${e.amt}`); await sleep(700); } break;
            case 'card': {
                const fxs = fxStr(e.fx, e.who === 'user' ? N : '你');
                await showCard(body, `<div class="ic">${TICON.card}</div><div class="tt">${esc(e.title)}</div><div class="dd">${esc(e.d)}</div><div class="rs">${esc(fxs)}</div>${syb(e.sy)}`, e.who === 'user' ? -1 : 2800);
                cashTo(body, e.cash); if (e.who === 'user') await sleep(1500); break;
            }
            case 'task': if (e.who === 'ai') { await showCard(body, `<div class="ic">${TICON.task}</div><div class="tt">${esc(e.sp)}</div><div class="dd">${esc(e.text)}</div>`, 2300); } else await sleep(150); break;
            case 'reward': floatTxt(body, e.who, e.reward.cash ? '+' + e.reward.cash : ITEMS[e.reward.item]); cashTo(body, e.cash); hideCard(body); msgSet(body, `任务完成 ♥`); await sleep(800); break;
            case 'rescue': hideCard(body); floatTxt(body, 'user', '+' + e.amt); floatTxt(body, 'ai', '+' + e.amt); cashTo(body, e.cash); msgSet(body, `${sc(e.who)}把${e.who === 'user' ? N : '你'}从冷战角哄出来了，和好啦 ♥`); await sleep(1300); break;
            case 'soothe': floatTxt(body, 'ai', '+' + e.amt); if (e.mode === 'free') floatTxt(body, 'user', '+' + e.amt); cashTo(body, e.cash); msgSet(body, e.mode === 'free' ? `哄哄卡生效，${N}离开了冷战角 ♥` : `哄了哄${N}，${N}心动值 +${e.amt}`); await sleep(1200); break;
            case 'bonus': floatTxt(body, e.who, '+' + e.amt + ' 互动'); cashTo(body, e.cash); await sleep(500); break;
            case 'move': hideCard(body); msgSet(body, e.mode === 'jump' ? `被传送到「${esc(e.tname)}」` : `${e.mode === 'hop' ? '前进' : '后退'}到「${esc(e.tname)}」`);
                if (e.mode === 'jump') { const tok = body.querySelector('.mn-tok.' + (e.who === 'user' ? 'u' : 'a')); if (tok) tok.style.opacity = 0; await sleep(260); placeTok(body, e.who, e.to, false); if (tok) tok.style.opacity = 1; await sleep(300); }
                else { await hop(body, e.who, e.from, e.to, live, e.mode === 'hop' ? 1 : -1); } pulse(body, e.to, e.who); await sleep(350); break;
            case 'skip': msgSet(body, `${sc(e.who)}这一回合被跳过`); await sleep(700); break;
            case 'info': msgSet(body, `${sc(e.who)}${esc(e.text)}`); await sleep(750); break;
            default: break;
        }
    }
    async function play(body, evs, g, chat) {
        const my = ++token, live = () => my === token && body.isConnected; busy = true;
        try { for (const e of evs) { if (!live()) break; await playEv(body, e, live, g, chat); } await sleep(200); } finally { if (my === token) busy = false; }
        return my === token;
    }
    function tryReplay(body) {
        const chat = getChat(), g = game(chat); if (!g || !g.replay || replaying) return;
        const ov = document.getElementById('gw-overlay'); if (!ov || !ov.classList.contains('show') || !body.isConnected) return;
        replaying = true;
        const evs = g.replay.ev;
        play(body, evs, g, chat).then(ok => { replaying = false; if (!ok) return; const gg = game(getChat()); if (gg) { gg.replay = null; save(); } try { if (window.GameWindow && GameWindow.isOpen(ID)) GameWindow.update(ID); } catch (e) { } });
    }

    // ---------- 让 char 生成专属地图 ----------
    function apiFor(c) {
        const base = db.apiSettings || {}; let r = Object.assign({}, base);
        if (c && c.exclusiveApiEnabled && c.exclusiveApiPreset) {
            const p = (db.apiPresets || []).find(x => x.name === c.exclusiveApiPreset);
            if (p && p.data) r = Object.assign({}, base, { url: p.data.apiUrl || base.url, key: p.data.apiKey || base.key, model: p.data.model || base.model, provider: p.data.provider || base.provider, temperatureEnabled: p.data.temperatureEnabled != null ? p.data.temperatureEnabled : base.temperatureEnabled, temperature: p.data.temperature != null ? p.data.temperature : base.temperature });
        }
        if (typeof resolveAuxiliaryApiConfig === 'function') r = resolveAuxiliaryApiConfig('monopoly', r);
        return r;
    }
    async function genMap(chat, packId) {
        const api = apiFor(chat);
        if (!api || !api.url || !api.key || !api.model) throw new Error('请先在设置里配置好 API');
        if (typeof buildChatApiRequest !== 'function' || typeof fetchAiResponse !== 'function') throw new Error('找不到 API 调用函数');
        const pk = PACKS[packId], night = packId === 'night', M = chat.myName || '对方';
        const recent = (chat.history || []).slice(-30).map(m => {
            const t = String(m.content == null ? '' : m.content).replace(/\[.*?的消息：([\s\S]+?)\]/, '$1').replace(/\s+/g, ' ').trim();
            if (!t || /^\[system/i.test(t)) return '';
            return `${m.role === 'user' ? (chat.myName || '用户') : chat.realName}: ${t.slice(0, 200)}`;
        }).filter(Boolean).join('\n');
        const prompt = `你正在扮演 ${chat.realName}。\n\n【角色人设】\n${chat.persona || '无'}\n\n【对方（${M}）的人设】\n${chat.myPersona || '无'}\n\n【最近的对话】\n${recent || '（还没有聊过）'}\n\n现在，请你为你和${M}设计一张专属的“恋爱大富翁”约会地图（${pk.name}）。要求：\n- 12 个地点，按顺序分四组，每组 3 个：美食（1-3）、玩乐（4-6）、浪漫（7-9）、旅行（10-12）；\n- 每个地点给出 name（地点名，2 到 6 个字，要具体，贴合你们真实聊过的经历、共同喜好或你们的设定，不要泛泛的“咖啡店”这种）和 memo（只有你们俩懂的小故事，不超过 30 个字，用你的口吻，像在回忆）；\n- 另外写 tasks：6 条给对方的小任务（每条一句话，${night ? '气氛暧昧撩人，但不要露骨' : '甜甜的小互动'}）；\n- ${night ? '这是深夜微醺版，整体氛围暧昧，但不要有露骨的性描写。' : '这是日常版，整体氛围甜甜的。'}\n- 只输出一个 JSON，不要任何别的文字，格式：{"places":[{"name":"","memo":""}（共 12 个）],"tasks":["",""]}`;
        const { requestBody, endpoint, headers } = buildChatApiRequest(api, [{ role: 'user', content: prompt }], { temperature: 0.9 });
        let raw = String(await fetchAiResponse(api, requestBody, headers, endpoint) || '');
        raw = raw.replace(/<think(?:ing)?\b[^>]*>[\s\S]*?<\/think(?:ing)?\s*>/gi, '').replace(/```json|```/gi, '');
        const a = raw.indexOf('{'), b = raw.lastIndexOf('}'); if (a < 0 || b <= a) throw new Error('没有生成出有效内容，再试一次');
        let obj; try { obj = JSON.parse(raw.slice(a, b + 1)); } catch (e) { throw new Error('生成的格式不对，再试一次'); }
        const pl = Array.isArray(obj.places) ? obj.places : []; if (pl.length < 6) throw new Error('生成的地点太少，再试一次');
        const clean = s => String(s || '').replace(/[\r\n]+/g, ' ').trim(), names = [], memos = [];
        for (let i = 0; i < 12; i++) { const p = pl[i] || {}; names[i] = clean(p.name).slice(0, 8); memos[i] = clean(p.memo).slice(0, 40); }
        const arr = x => (Array.isArray(x) ? x : []).map(clean).filter(Boolean);
        return { names, memos, tasks: arr(obj.tasks).slice(0, 8).join('\n') };
    }

    // ---------- 交互 ----------
    async function start(chat) {
        if (cfg.pack === 'night' && !lsGet(ADULT_KEY, false)) { confirmNight = true; return; }
        busy = false; replaying = false; token++; endAsk = false; picking = false; itemSheet = null;
        const g = newGame(chat); chat.monoGame = g; const pk = PACKS[g.pack];
        g.log.push(`地图已摆好：${pk.name}，每人 ${g.rounds} 回合，每人 ${START_CASH} ${pk.cur}。你先掷骰子。`);
        pushHidden(chat, `${me(chat)}想和你玩恋爱大富翁（${pk.name}），系统已摆好 20 格的约会地图：认领地点、收租、抽${g.tiles[3].n}、做${g.tiles[5].n}。每人 ${g.rounds} 回合，起始 ${START_CASH} ${pk.cur}。先由${me(chat)}掷骰子，你的每一回合系统会在你回复前替你走好；只有认领/布置/买单这类决定需要你自己说。抽到卡片或走到特殊格时会有“互动提示”，请顺着它和${me(chat)}互动。自然地开始这局游戏吧。`);
        await save();
    }
    const ACT_KINDS = ['roll', 'rollto', 'yes', 'no', 'gift', 'judgeyes', 'judgeno', 'done', 'swap', 'skip', 'flip', 'saydone', 'saynext', 'pay', 'beg', 'help', 'nohelp', 'rescue', 'pass', 'coldpay', 'coldsoothe', 'coldwait', 'soothe_self', 'soothe_partner'];
    function bind(body) {
        if (body.dataset.boundMn) return; body.dataset.boundMn = '1';
        body.addEventListener('click', async e => {
            const t = e.target.closest('[data-mn]'); if (!t) return;
            const chat = getChat(); if (!chat) return; const a = t.dataset.mn, g = game(chat);
            const upd = () => { try { GameWindow.update(ID); } catch (er) { } };
            const act = async r => { if (!r) return; if (r.swapped) { upd(); return; } const st = await play(body, r.evs, game(getChat()), chat); if (st) upd(); };
            if (busy && ACT_KINDS.includes(a)) return;
            switch (a) {
                case 'pack': { const v = t.dataset.v; if (v === 'night' && !lsGet(ADULT_KEY, false)) { confirmNight = true; } else cfg.pack = v; lsSet(CFG_KEY, cfg); return upd(); }
                case 'adultyes': lsSet(ADULT_KEY, true); confirmNight = false; cfg.pack = 'night'; lsSet(CFG_KEY, cfg); return upd();
                case 'adultno': confirmNight = false; cfg.pack = 'day'; lsSet(CFG_KEY, cfg); return upd();
                case 'rounds': cfg.rounds = +t.dataset.v; lsSet(CFG_KEY, cfg); return upd();
                case 'edit': screen = 'edit'; editPack = cfg.pack; genDraft = {}; return upd();
                case 'editpack': editPack = t.dataset.v; return upd();
                case 'editback': screen = 'main'; genDraft = {}; return upd();
                case 'editsave': {
                    const cu = loadCust(), c = { names: [], memos: [], tasks: '' };
                    body.querySelectorAll('.mn-in[data-k="n"]').forEach(el => { c.names[+el.dataset.i] = el.value.trim(); });
                    body.querySelectorAll('.mn-in[data-k="m"]').forEach(el => { c.memos[+el.dataset.i] = el.value.trim(); });
                    c.tasks = (body.querySelector('.mn-ta[data-k="tasks"]') || {}).value || '';
                    cu[editPack] = c; if (lsSet(CUST_KEY, cu)) { toast('已保存，下一局生效'); screen = 'main'; delete genDraft[editPack]; } else toast('保存失败'); return upd();
                }
                case 'editreset': { const cu = loadCust(); delete cu[editPack]; delete genDraft[editPack]; lsSet(CUST_KEY, cu); toast('已恢复默认'); return upd(); }
                case 'gen': {
                    if (genBusy) return; genBusy = true; const pk = editPack; upd();
                    try { genDraft[pk] = await genMap(chat, pk); toast('生成好了，可以改一改再保存'); } catch (er) { toast('生成失败：' + ((er && er.message) || '再试一次')); }
                    genBusy = false; return upd();
                }
                case 'start': await start(chat); return upd();
                case 'roll': return act(userRoll(chat));
                case 'item': itemSheet = t.dataset.k; picking = false; return upd();
                case 'itemclose': itemSheet = null; return upd();
                case 'pick': itemSheet = null; picking = true; return upd();
                case 'unpick': picking = false; return upd();
                case 'rollto': picking = false; return act(userRoll(chat, +t.dataset.n));
                case 'soothe_self': itemSheet = null; return act(userSoothe(chat, 'self'));
                case 'soothe_partner': itemSheet = null; return act(userSoothe(chat, 'partner'));
                case 'yes': case 'no': case 'gift': case 'judgeyes': case 'judgeno': case 'done': case 'swap': case 'skip': case 'flip': case 'saydone': case 'saynext': case 'pay': case 'beg': case 'help': case 'nohelp': case 'rescue': case 'pass':
                    return act(userDecide(chat, a));
                case 'coldpay': return act(userCold(chat, 'pay'));
                case 'coldsoothe': return act(userCold(chat, 'soothe'));
                case 'coldwait': return act(userCold(chat, 'wait'));
                case 'ask': {
                    if (typeof isGenerating !== 'undefined' && isGenerating) { toast('对方正在回复，稍后再试'); return; }
                    const chatId = chat.id; GameWindow.minimize();
                    if (typeof getAiReply === 'function') { try { await getAiReply(chatId, 'private'); } catch (er) { console.warn('[mono] ask', er); } }
                    return;
                }
                case 'sysdecide': if (g && g.pending && g.pending.who === 'ai') aiDecide(chat, defaultChoice(g)); return;
                case 'end': {
                    if (!endAsk) { endAsk = true; return upd(); } endAsk = false;
                    if (g && g.status === 'playing') {
                        g.status = 'over'; g.winner = ''; g.dismissed = true; g.replay = null; g.pending = null; g.endNote = '';
                        if (typeof gameAddRecord === 'function') gameAddRecord(chat, '恋爱大富翁', '', '中途结束');
                        pushHidden(chat, `${me(chat)}中途结束了这局恋爱大富翁。游戏结束，可以自然回应。`); await save();
                    }
                    return upd();
                }
                case 'again': if (g) { g.dismissed = true; g.resultShown = true; await save(); } return upd();
                default: return;
            }
        });
    }
    function render(body) {
        css();
        const chat = getChat(); if (!chat) { body.innerHTML = '<div class="mn-sub" style="margin:18px 0;">恋爱大富翁目前只支持私聊</div>'; return; }
        if (replaying) return;
        bind(body);
        const g = game(chat);
        if (screen === 'edit') return renderEdit(body, chat);
        if (!g || (g.status === 'over' && g.dismissed)) return renderSetup(body, chat);
        if (g.status === 'over' && !g.replay) return renderResult(body, chat, g);
        renderPlay(body, chat, g);
    }

    window.openLoveMonopoly = function () {
        const chat = getChat();
        if (!chat) { toast('恋爱大富翁目前只支持私聊'); return; }
        busy = false; replaying = false; token++; endAsk = false; picking = false; itemSheet = null; screen = 'main'; confirmNight = false; cfg = Object.assign({ pack: 'day', rounds: 12 }, lsGet(CFG_KEY, {}));
        const og = game(chat); if (og && og.status === 'over' && og.resultShown && !og.dismissed) { og.dismissed = true; save(); }   // 上次的结算页已经看过，直接回到开局页
        GameWindow.open({
            id: ID, chatId: currentChatId, title: '恋爱大富翁', icon: MONO_ICON, render,
            hintInfo: { help: '对方偷偷告诉你下一张心动卡是什么', ease: '对方放水：你下一次要付的租金免掉' },
            hint: kind => {
                const c = getChat(), g = c && c.monoGame; if (!g || g.status !== 'playing') return null;
                const M = c.myName || '对方'; g.hintUsed = g.hintUsed || {};
                if (g.hintUsed[kind]) return { no: '这一局已经用过了' };
                if (kind === 'help') {
                    const cd = PACKS[g.pack].cards[g.cdeck[g.ci % g.cdeck.length]]; g.hintUsed.help = true; save();
                    return `下一张${g.tiles[3].n}是「${cd.t}」（${fxStr(cd.fx, M)}）。请你用自己的口吻把这个提示透露给${M}，可以暗示、也可以直接说，别提其他内容。`;
                }
                g.shield.user = true; g.hintUsed.ease = true; save();
                return `已按放水处理：${M}下一次要付给你的租金会被免掉。请你在聊天里表示你手下留情了（用你自己的口吻）。`;
            },
            canClose: () => { const c = getChat(); return !(c && c.monoGame && c.monoGame.status === 'playing'); }
        });
    };
})();
