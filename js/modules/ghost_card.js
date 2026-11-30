// 小游戏：抽鬼牌（Old Maid）——两个人玩。牌由系统发、系统管（手牌是真实的，TA 看得到自己的牌，看不到你的）。
// 牌：A-K 每个点数 2 张（♥♠）+ 1 张鬼牌，共 27 张。同点数的两张自动配对弃掉，最后手里剩鬼牌的人输。
// 流程：你先抽 TA 的牌（点 TA 的一张牌背，再点「抽这张」），系统把结果告诉 TA；轮到 TA 时，TA 发隐藏指令 [名字抽牌：第N张] 选你的第几张，系统执行。
// 状态：chat.ghostGame = { status:'playing'|'over', turn:'user'|'ai', userHand:[], aiHand:[], pairs:{user,ai}, log:[], loser }
(function () {
    'use strict';
    const ID = 'ghost', STYLE_ID = 'gh-style';
    // 宽松一点：[名字抽牌：第3张] / [名字抽第3张] / [名字抽牌：3]，也允许夹在一段话里
    const CMD_RE = /\[[^\[\]]{0,40}?抽牌?\s*[：:]?\s*第?\s*(\d{1,2})\s*[张張]?\s*\]/;
    const RANKS = ['A', '2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K'];
    const getChat = () => (typeof currentChatId === 'undefined' || currentChatType !== 'private') ? null : (db.characters || []).find(c => c.id === currentChatId);
    const me = chat => chat.myName || '我', you = chat => chat.realName || chat.remarkName || 'TA';
    const game = chat => { if (chat) NAME = chat.remarkName || chat.realName || 'TA'; return chat && chat.ghostGame; };
    // 窗口里的“TA”显示成角色的名字
    let NAME = 'TA';
    const T = s => String(s).replace(/TA/g, NAME);
    function localize(root) { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.nodeValue.indexOf('TA') >= 0) n.nodeValue = T(n.nodeValue); }
    const rankOf = id => id === 'JK' ? 'JK' : id.slice(0, -1);
    const cardTxt = id => id === 'JK' ? '鬼牌' : (id.slice(-1) === 'H' ? '♥' : '♠') + rankOf(id);
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    // 弃掉手里能配对的牌，返回弃了几对
    function dropPairs(hand) {
        let n = 0;
        for (let i = 0; i < hand.length; i++) {
            if (hand[i] === 'JK') continue;
            const j = hand.findIndex((c, k) => k !== i && rankOf(c) === rankOf(hand[i]));
            if (j >= 0) { const hi = Math.max(i, j), lo = Math.min(i, j); hand.splice(hi, 1); hand.splice(lo, 1); n++; i = -1; }
        }
        return n;
    }
    function pushHidden(chat, text) {
        const t = `[system: ${text}]`, now = Date.now();
        chat.history.push({ id: `msg_context_${now}_${Math.random()}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now });
    }
    function record(chat, chatId, text) {
        const t = `[system: ${text}]`;
        const msg = { id: `msg_${Date.now()}_${Math.random()}`, role: 'assistant', content: t, parts: [{ type: 'text', text: t }], timestamp: Date.now() };
        chat.history.push(msg);
        try { addMessageBubble(msg, chatId, 'private'); } catch (e) { }
    }
    const save = () => { try { return saveData(); } catch (e) { } };
    const addLog = (g, t) => { g.log.push(T(t)); if (g.log.length > 60) g.log.shift(); };

    // ---------- 流程 ----------
    async function start(chat) {
        const deck = ['JK'];
        RANKS.forEach(r => { deck.push(r + 'H', r + 'S'); });
        shuffle(deck);
        const g = { status: 'playing', turn: 'user', userHand: [], aiHand: [], pairs: { user: 0, ai: 0 }, log: [], loser: '' };
        deck.forEach((c, i) => (i % 2 ? g.aiHand : g.userHand).push(c));
        g.pairs.user = dropPairs(g.userHand); g.pairs.ai = dropPairs(g.aiHand);
        shuffle(g.userHand); shuffle(g.aiHand);
        addLog(g, `发牌完成，配对的牌已自动弃掉。你 ${g.userHand.length} 张，TA ${g.aiHand.length} 张。你先抽。`);
        chat.ghostGame = g;
        pushHidden(chat, `${me(chat)}想和你玩抽鬼牌，系统已发好牌（A-K 各 2 张 + 1 张鬼牌，同点数自动配对弃掉，最后手里剩鬼牌的人输）。你的手牌系统会在提示里告诉你，${me(chat)}看不到；先由${me(chat)}抽你的牌，自然地开始这局游戏就好，不要透露你有没有鬼牌。`);
        checkEnd(chat);
        await save();
    }
    // 有人手牌抽空就结束，另一个人（手里只剩鬼牌）输
    function checkEnd(chat) {
        const g = game(chat); if (!g || g.status !== 'playing') return false;
        let loser = '';
        if (!g.userHand.length) loser = 'ai'; else if (!g.aiHand.length) loser = 'user';
        if (!loser) return false;
        g.status = 'over'; g.loser = loser; g.endAt = Date.now();
        g.endNote = loser === 'ai' ? `${me(chat)}先出完牌赢了，你手里剩鬼牌，你输了` : `你先出完牌赢了，${me(chat)}手里剩鬼牌，${me(chat)}输了`;
        if (typeof gameAddRecord === 'function') gameAddRecord(chat, '抽鬼牌', loser === 'ai' ? 'user' : 'ai', '');
        addLog(g, loser === 'ai' ? `你的牌出完了，你赢了！TA 输给了鬼牌。` : `TA 的牌出完了，TA 赢了。你拿着鬼牌输了。`);
        pushHidden(chat, loser === 'ai' ? `抽鬼牌结束：${me(chat)}先出完牌赢了，你最后手里剩鬼牌，你输了。可以自然回应（愿赌服输、撒娇耍赖都行）。` : `抽鬼牌结束：你先出完牌赢了，${me(chat)}最后手里剩鬼牌，${me(chat)}输了。可以自然回应。`);
        return true;
    }
    async function userDraw(chat, idx) {
        const g = game(chat); if (!g || g.status !== 'playing' || g.turn !== 'user') return;
        if (!(idx >= 0 && idx < g.aiHand.length)) return;
        const c = g.aiHand.splice(idx, 1)[0];
        g.userHand.push(c);
        const paired = c !== 'JK' && dropPairs(g.userHand) > 0;
        if (paired) g.pairs.user++;
        addLog(g, `你抽走了 TA 的第 ${idx + 1} 张：${cardTxt(c)}${c === 'JK' ? '（是鬼牌！）' : paired ? '，配成一对弃掉' : ''}`);
        shuffle(g.aiHand);
        g.turn = 'ai'; g.aiNote = `${me(chat)}刚抽走了你的第 ${idx + 1} 张牌（${cardTxt(c)}）${c === 'JK' ? '，是鬼牌，现在鬼牌在' + me(chat) + '手里' : paired ? '，' + me(chat) + '配成一对弃掉' : ''}`;
        pushHidden(chat, `${me(chat)}抽走了你的第 ${idx + 1} 张牌（${cardTxt(c)}）${c === 'JK' ? '——是鬼牌' : ''}，${paired ? me(chat) + '配成了一对弃掉' : me(chat) + '没配成对'}。你的手牌已重新洗乱。${checkEnd(chat) ? '' : '现在轮到你抽' + me(chat) + '的牌了。'}`);
        await save();
    }
    function aiDraw(chat, chatId, n) {
        const g = game(chat); if (!g || g.status !== 'playing' || g.turn !== 'ai') return;
        let idx = n - 1;
        g.markJk = false;
        if (!(idx >= 0 && idx < g.userHand.length)) idx = Math.floor(Math.random() * g.userHand.length);
        const c = g.userHand.splice(idx, 1)[0];
        g.aiHand.push(c);
        const paired = c !== 'JK' && dropPairs(g.aiHand) > 0;
        if (paired) g.pairs.ai++;
        addLog(g, `TA 抽走了你的第 ${idx + 1} 张：${cardTxt(c)}${c === 'JK' ? '（你把鬼牌给 TA 了）' : paired ? '，配成一对弃掉' : ''}`);
        shuffle(g.aiHand);
        g.turn = 'user'; g.aiNote = `你刚抽走了${me(chat)}的第 ${idx + 1} 张牌（${cardTxt(c)}）${c === 'JK' ? '，是鬼牌！现在鬼牌在你手里' : paired ? '，配成一对弃掉了' : '，没配成对'}`;
        const ended = checkEnd(chat);
        // 在聊天记录里留一条结果（调试里可见）
        const t = `[system: 系统执行了你的抽牌：你抽走了${me(chat)}的第 ${idx + 1} 张牌（${cardTxt(c)}），${c === 'JK' ? '是鬼牌，现在鬼牌在你手里' : paired ? '配成了一对，已弃掉' : '没配成对'}。${ended ? (g.loser === 'ai' ? me(chat) + '的牌出完了，游戏结束，你手里剩鬼牌，你输了' : '你的牌出完了，游戏结束，你赢了') + '。' : '现在轮到' + me(chat) + '抽你的牌。'}]`, now = Date.now();
        const msg = { id: `msg_context_${now}_${Math.random()}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now };
        chat.history.push(msg);
        try { addMessageBubble(msg, chatId, 'private'); } catch (e) { }
        try { if (window.GameWindow && GameWindow.isOpen(ID)) { GameWindow.update(ID); GameWindow.setBadge(ID, true); } save(); } catch (e) { }
    }

    // ---------- AI 指令 ----------
    window.ghostHandleAiItem = function (chat, text, chatId, chatType, item) {
        try {
            if (chatType !== 'private') return false;
            const raw = String(text || '');
            const m = raw.match(CMD_RE);
            if (!m) return false;
            const rest = raw.replace(CMD_RE, '').trim();
            const g = game(chat);
            if (!g || g.status !== 'playing' || g.turn !== 'ai') return true;
            aiDraw(chat, chatId, +m[1]);
            if (typeof showToast === 'function') showToast(T('TA 抽了你一张牌'));
            if (window.GameWindow && GameWindow.isOpen(ID)) { GameWindow.update(ID); GameWindow.setBadge(ID, true); }
            if (typeof saveData === 'function') saveData();
            if (rest && item && typeof item === 'object') { item.content = rest; return false; } // 指令夹在话里：去掉指令，话照常显示
            return true;
        } catch (e) { return false; }
    };

    // ---------- 提示词（只在游戏进行中才发） ----------
    window.ghostPromptText = function (character) {
        try {
            const g = character && character.ghostGame;
            if (!g) return '';
            const M = character.myName || '对方', Y = character.realName;
            // 轮到 TA 抽牌：在这次调用前由系统替 TA 随机抽好（TA 看不到你的牌，选哪张没有策略差别），这样 TA 一次回复里就能直接对结果做出反应
            if (g.status === 'playing' && g.turn === 'ai') aiDraw(character, character.id, 0);
            if (g.status === 'over') {
                if (g.endAt && Date.now() - g.endAt < 600000 && g.endNote) return `[抽鬼牌刚刚结束] ${g.aiNote ? g.aiNote + '。' : ''}${g.endNote}。请自然地回应这个结果。\n\n`;
                return '';
            }
            const hand = g.aiHand.map((c, i) => `${i + 1}.${cardTxt(c)}`).join(' ');
            const base = `[抽鬼牌进行中] ${g.aiNote ? '刚刚发生的事：' + g.aiNote + '。' : ''}规则：A-K 各 2 张+1 张鬼牌，同点数自动配对弃掉，最后剩鬼牌的人输。你的手牌（${M}看不到，别直接报牌）：${hand}。【事实】鬼牌目前在${g.aiHand.includes('JK') ? `你自己手里（你处于不利，${M}是安全的一方）` : g.userHand.includes('JK') ? `${M}手里（你有利，${M}被鬼牌压着）` : '无人手里'}，以此为准，别说反局势。你有 ${g.aiHand.length} 张牌，${M}有 ${g.userHand.length} 张牌。像真人随意玩牌那样聊天，按性格自然就好，别反复放狠话、强调“还没结束”。抽牌由系统替你完成，结果在“刚刚发生的事”里，你不能发抽牌指令，直接对结果反应。${M}问起牌的事怎么答由你定，但别编造系统没发生的结果。`;
            const hint = g.aiHand.length === 1 ? `注意：你只剩 1 张牌，${M}抽走它你就出完牌赢了。` : '';
            return base + hint + `现在轮到${M}抽你的牌，自然聊天即可。\n\n`;
        } catch (e) { return ''; }
    };

    // ---------- 窗口 ----------
    function css() {
        if (document.getElementById(STYLE_ID)) return;
        const s = document.createElement('style'); s.id = STYLE_ID;
        s.textContent = `
        .gh-sub{font-size:12px;color:#999;line-height:1.8;margin:4px 0 12px;text-align:center;}
        .gh-intro{text-align:center;padding:4px 0 2px;}
        .gh-intro .gh-demo{height:92px;position:relative;margin:2px auto 4px;width:180px;}
        .gh-intro .gh-demo .gh-c{position:absolute;left:50%;top:14px;margin:0 0 0 -21px;animation:gh-demo 3.6s ease-in-out infinite;}
        .gh-intro .gh-demo .gh-c:nth-child(1){--r:-14deg;--x:-34px;animation-delay:0s}.gh-intro .gh-demo .gh-c:nth-child(2){--r:0deg;--x:0px;animation-delay:.15s}.gh-intro .gh-demo .gh-c:nth-child(3){--r:14deg;--x:34px;animation-delay:.3s}
        @keyframes gh-demo{0%,100%{transform:translateX(var(--x)) rotate(var(--r)) translateY(0)}50%{transform:translateX(calc(var(--x) * 1.18)) rotate(calc(var(--r) * 1.3)) translateY(-8px)}}
        .gh-table{position:relative;border-radius:16px;padding:10px 8px 8px;background:#f6f6f8;border:1px solid #ececef;overflow:hidden;}
        .gh-who{position:relative;display:flex;align-items:center;gap:6px;font-size:11px;color:#8c8c93;padding:0 4px;height:22px;}
        .gh-av{width:19px;height:19px;border-radius:50%;background:#e6e6ea;color:#555;display:flex;align-items:center;justify-content:center;font-size:10px;font-weight:600;}
        .gh-who i{font-style:normal;color:#9a9aa1;font-size:11px;}
        .gh-who .gh-gap{flex:1;}
        .gh-fan{position:relative;display:flex;justify-content:center;align-items:flex-start;min-height:76px;padding:6px 0 4px;}
        .gh-fan.ai{padding-bottom:10px;}
        .gh-fan.ai .gh-c.back.mk::after{content:'';position:absolute;left:50%;top:50%;width:8px;height:8px;margin:-4px 0 0 -4px;border-radius:50%;background:#fff;box-shadow:0 0 0 4px rgba(255,255,255,.22);animation:gh-mk 1.6s ease-in-out infinite;}
        @keyframes gh-mk{50%{opacity:.35}}
        .gh-c{position:relative;flex:none;width:42px;height:60px;border-radius:6px;box-sizing:border-box;margin-left:var(--ml,-20px);transform:translateY(var(--y,0)) rotate(var(--r,0deg));transition:translate .2s cubic-bezier(.3,1.3,.5,1),scale .2s,box-shadow .2s;box-shadow:0 1px 4px rgba(0,0,0,.16);user-select:none;-webkit-user-select:none;}
        .gh-fan .gh-c:first-child{margin-left:0;}
        .gh-c.face{background:#fff;border:1px solid #e3e3e8;color:#2a2a2e;}
        .gh-c.face.red{color:#b9736e;}
        .gh-c.face b{position:absolute;left:4px;top:2px;font-size:11px;line-height:1.1;font-weight:600;}
        .gh-c.face s{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:21px;text-decoration:none;padding-top:6px;}
        .gh-c.face em{position:absolute;right:4px;bottom:2px;font-size:11px;line-height:1.1;font-weight:600;font-style:normal;transform:rotate(180deg);}
        .gh-c.joker{background:#2a2a2e;border:1px solid #2a2a2e;color:#fff;}
        .gh-c.joker svg{position:absolute;left:50%;top:50%;margin:-14px 0 0 -14px;width:28px;height:28px;}
        .gh-c.back{background:repeating-linear-gradient(45deg,rgba(255,255,255,.07) 0 1px,transparent 1px 6px),#34363d;border:1px solid #34363d;box-shadow:inset 0 0 0 3px #34363d,inset 0 0 0 4px rgba(255,255,255,.28),0 1px 4px rgba(0,0,0,.2);}
        .gh-fan.ai .gh-c.back.can{cursor:pointer;}
        .gh-fan.ai .gh-c.back.can:active{scale:.96;}
        .gh-fan.ai .gh-c.back.sel{translate:0 10px;box-shadow:inset 0 0 0 3px #34363d,inset 0 0 0 4px rgba(255,255,255,.28),0 0 0 2px #fff,0 0 0 3px #2a2a2e,0 6px 12px rgba(0,0,0,.25);z-index:5;}
        .gh-c.deal{animation:gh-deal .45s cubic-bezier(.2,.9,.3,1) backwards;animation-delay:calc(var(--i,0) * 35ms);}
        @keyframes gh-deal{from{opacity:0;translate:0 -50px;scale:.7}}
        .gh-c.new{animation:gh-new .35s ease-out .5s backwards;}
        @keyframes gh-new{from{opacity:0;scale:.7}}
        .gh-mid{position:relative;display:flex;justify-content:center;margin:2px 0;min-height:24px;align-items:center;}
        .gh-pill{background:#fff;border:1px solid #e8e8ec;border-radius:14px;padding:3px 13px;font-size:12px;color:#8c8c93;letter-spacing:.5px;}
        .gh-pill.me{background:#2a2a2e;border-color:#2a2a2e;color:#fff;animation:gh-in .35s ease-out;}
        @keyframes gh-in{from{opacity:0;transform:translateY(4px)}}
        .gh-dots i{display:inline-block;width:3px;height:3px;border-radius:50%;background:#aaa;margin-left:3px;animation:gh-dot 1.2s ease-in-out infinite;}
        .gh-dots i:nth-child(2){animation-delay:.18s}.gh-dots i:nth-child(3){animation-delay:.36s}
        @keyframes gh-dot{0%,80%,100%{opacity:.3}40%{opacity:1}}
        .gh-log{margin-top:10px;background:#fafafb;border-radius:12px;padding:6px 10px;font-size:12px;color:#a0a0a6;line-height:20px;height:80px;overflow-y:auto;-webkit-overflow-scrolling:touch;box-sizing:content-box;}
        .gh-log div:last-child{color:#333;}
        .gh-btn{display:block;text-align:center;padding:11px 0;border-radius:14px;background:#2a2a2e;color:#fff;font-size:14px;letter-spacing:1px;margin-top:10px;cursor:pointer;user-select:none;-webkit-user-select:none;transition:transform .12s,opacity .12s;}
        .gh-btn:active{transform:scale(.98);opacity:.85;}
        .gh-btn.off{background:#f0f0f2;color:#b5b5ba;}
        .gh-link{font-size:12px;color:#b5b5ba;text-align:center;margin-top:10px;cursor:pointer;}
        .gh-note{font-size:12px;color:#a0a0a6;text-align:center;margin-top:10px;line-height:1.6;}
        .gh-fly{position:fixed;z-index:9800;pointer-events:none;width:42px;height:60px;border-radius:6px;margin:0;}
        .gh-burst{position:absolute;left:50%;z-index:6;pointer-events:none;font-size:12px;color:#666;letter-spacing:1px;white-space:nowrap;background:#fff;border-radius:10px;padding:2px 10px;box-shadow:0 1px 6px rgba(0,0,0,.1);animation:gh-burst 1.1s ease-out forwards;}
        .gh-burst.t{top:34px}.gh-burst.b{bottom:36px}
        @keyframes gh-burst{0%{opacity:0;transform:translate(-50%,6px)}25%{opacity:1;transform:translate(-50%,0)}75%{opacity:1}100%{opacity:0;transform:translate(-50%,-10px)}}
        .gh-table.joker-hit{animation:gh-shake .45s;}
        @keyframes gh-shake{0%,100%{transform:none}20%{transform:translateX(-4px)}40%{transform:translateX(4px)}60%{transform:translateX(-2px)}80%{transform:translateX(2px)}}
        .gh-res{position:relative;z-index:7;text-align:center;font-size:15px;letter-spacing:2px;font-weight:600;color:#222;animation:gh-in .5s ease-out;}`;
        document.head.appendChild(s);
    }
    let sel = -1, lastLogLen = -1, endAsk = false, snap = null, pendingFly = null, dealFresh = false;
    const suitOf = c => c.slice(-1) === 'H' ? '♥' : '♠';
    const faceHtml = (c, st) => c === 'JK'
        ? `<div class="gh-c face joker ${st.cls || ''}" data-id="JK" style="${st.style || ''}">${(window.__gmIcons || {}).ghost || ''}</div>`
        : `<div class="gh-c face ${c.slice(-1) === 'H' ? 'red' : ''} ${st.cls || ''}" data-id="${c}" style="${st.style || ''}"><b>${rankOf(c)}</b><s>${suitOf(c)}</s><em>${rankOf(c)}</em></div>`;
    // 扇形摆牌：n 张牌铺成一把弧形的扇子
    function fanStyle(n, i, inv) {
        const avail = 276, w = 42, step = n <= 1 ? 0 : Math.min(w - 14, (avail - w) / (n - 1));
        const t = n <= 1 ? 0 : (i - (n - 1) / 2) / ((n - 1) / 2);
        const r = (inv ? -1 : 1) * t * 9, y = (inv ? -1 : 1) * -(1 - t * t) * 0 + (inv ? -(t * t) * 5 : (t * t) * 5);
        return `--ml:${(step - w).toFixed(1)}px;--r:${r.toFixed(1)}deg;--y:${y.toFixed(1)}px;--i:${i};`;
    }
    let wasPlaying = false, resultMode = false, skipResult = false;

    // 一张牌从 A 飞到 B（用一张临时的牌，原有的牌不动）
    function flyer(from, to, back, delay) {
        return;   // 已取消飞牌动画
        if (!from || !to || !from.width || !to.width) return;
        const el = document.createElement('div');
        el.className = 'gh-fly gh-c ' + (back ? 'back' : 'face');
        el.style.left = from.left + 'px'; el.style.top = from.top + 'px'; el.style.boxShadow = '0 8px 18px rgba(40,80,60,.35)';
        document.body.appendChild(el);
        const dx = to.left + to.width / 2 - from.left - from.width / 2, dy = to.top + to.height / 2 - from.top - from.height / 2;
        const a = el.animate([{ transform: 'translate(0,0) scale(1) rotate(0)', opacity: 1 }, { transform: `translate(${dx * .5}px,${dy * .5 - 26}px) scale(1.18) rotate(${dx > 0 ? 8 : -8}deg)`, opacity: 1, offset: .5 }, { transform: `translate(${dx}px,${dy}px) scale(1) rotate(0)`, opacity: .95 }], { duration: 640, delay: delay || 0, easing: 'cubic-bezier(.3,.8,.35,1)', fill: 'both' });
        a.onfinish = () => el.remove(); setTimeout(() => el.remove(), 1600);
    }
    function burst(table, side, text) {
        const lab = document.createElement('div'); lab.className = 'gh-burst ' + (side === 'ai' ? 't' : 'b'); lab.textContent = text; table.appendChild(lab);
        setTimeout(() => lab.remove(), 1200);
    }
    function afterRender(body, g, prev, fly) {
        const table = body.querySelector('.gh-table'); if (!table) return;
        const mineFan = body.querySelector('.gh-fan.mine'), aiFan = body.querySelector('.gh-fan.ai');
        const rect = el => el ? el.getBoundingClientRect() : null;
        if (fly && fly.from) {
            const kept = prev && g.userHand.length > prev.mine.length;
            const dest = kept && mineFan.lastElementChild ? rect(mineFan.lastElementChild) : rect(mineFan);
            flyer(fly.from, dest, !kept);
        } else if (prev && g.status && prev.mine.length > g.userHand.length) {
            const gone = prev.mine.filter(id => !g.userHand.includes(id));
            // 你的牌少了 → TA 抽走了一张（配对弃掉的是 TA 自己的牌，不影响你的手牌数）
            if (gone.length === 1 && prev.rects[gone[0]]) flyer(prev.rects[gone[0]], rect(aiFan && aiFan.lastElementChild) || rect(aiFan), true);
        }
        if (prev) {
            if (g.pairs.user > prev.pu) setTimeout(() => burst(table, 'me', '配对成功'), 520);
            if (g.pairs.ai > prev.pa) setTimeout(() => burst(table, 'ai', '配对'), 560);
            const last = g.log[g.log.length - 1] || '';
            if (g.log.length !== prev.logLen && /鬼牌！|把鬼牌给/.test(last)) { table.classList.add('joker-hit'); setTimeout(() => table.classList.remove('joker-hit'), 1000); }
        }
    }
    function render(body) {
        css();
        const chat = getChat(); if (!chat) { body.innerHTML = '<div class="gh-sub">抽鬼牌目前只支持私聊</div>'; return; }
        const g = game(chat), playing = g && g.status === 'playing';
        if (!body.dataset.boundGh) {
            body.dataset.boundGh = '1';
            body.addEventListener('click', async e => {
                const t = e.target.closest('[data-gh]'); if (!t) return;
                const chat = getChat(); if (!chat) return;
                const a = t.dataset.gh, g = game(chat);
                if (a === 'start') { sel = -1; lastLogLen = -1; resultMode = false; wasPlaying = false; snap = null; pendingFly = null; dealFresh = true; await start(chat); }
                else if (a === 'pick') { if (g && g.status === 'playing' && g.turn === 'ai') { if (typeof showToast === 'function') showToast(T('现在轮到 TA 抽牌，回聊天点发送')); } else if (g && g.status === 'playing') sel = (sel === +t.dataset.i ? -1 : +t.dataset.i); }
                else if (a === 'draw') { if (sel < 0) return; const i = sel; sel = -1; const el = body.querySelector(`.gh-fan.ai .gh-c[data-i="${i}"]`); pendingFly = { from: el ? el.getBoundingClientRect() : null }; await userDraw(chat, i); }
                else if (a === 'end') {
                    if (!endAsk) { endAsk = true; GameWindow.update(ID); return; }
                    endAsk = false;
                    g.status = 'over'; g.loser = ''; addLog(g, '这局已结束。'); skipResult = true; if (typeof gameAddRecord === 'function') gameAddRecord(chat, '抽鬼牌', '', '中途结束');
                    pushHidden(chat, `${me(chat)}中途结束了这局抽鬼牌。游戏结束，可以自然回应。`); await save();
                }
                GameWindow.update(ID);
            });
        }
        if (playing) wasPlaying = true;
        else if (g && g.status === 'over' && wasPlaying) { wasPlaying = false; resultMode = !skipResult; skipResult = false; }
        if (!g || (g.status === 'over' && !resultMode)) {
            snap = null;
            const demo = ['AH', 'QS'].map(c => faceHtml(c, { style: '' })).join('') + faceHtml('JK', { style: '' });
            body.innerHTML = `<div class="gx-hero"><div class="gx-stage"><div class="gh-intro"><div class="gh-demo">${demo}</div></div></div><div class="gx-h1">抽鬼牌</div><div class="gx-p">轮流抽对方的牌，别让鬼牌留在手里</div></div>
                <div class="gx-rules"><div class="gx-rule" style="--d:0"><i>1</i><div><b>配对弃牌</b><span>A-K 各 2 张 + 1 张鬼牌，同点数的两张自动配对弃掉</span></div></div><div class="gx-rule" style="--d:1"><i>2</i><div><b>轮流抽牌</b><span>从对方手里抽一张，最后手里剩鬼牌的人输</span></div></div><div class="gx-rule" style="--d:2"><i>3</i><div><b>暗牌对决</b><span>牌由系统发，TA 看得到自己的牌，看不到你的</span></div></div></div>
                <div class="gx-cta" data-gh="start">开始游戏</div>`;
            localize(body);
            return;
        }
        const myTurn = playing && g.turn === 'user';
        if (sel >= g.aiHand.length) sel = -1;
        const nameCh = Array.from(NAME)[0] || 'T';
        const aiCards = g.aiHand.map((c, i) => `<div class="gh-c back ${g.markJk && myTurn && c === 'JK' ? 'mk' : ''} ${myTurn ? 'can' : ''} ${myTurn && sel === i ? 'sel' : ''} ${dealFresh ? 'deal' : ''}" data-gh="pick" data-i="${i}" style="${fanStyle(g.aiHand.length, i, true)}"></div>`).join('');
        const mine = g.userHand.map((c, i) => faceHtml(c, { cls: dealFresh ? 'deal' : '', style: fanStyle(g.userHand.length, i, false) })).join('');
        const fresh = g.log.length !== lastLogLen; lastLogLen = g.log.length;
        let mid = '';
        if (playing) mid = myTurn ? `<span class="gh-pill me">轮到你抽牌</span>` : `<span class="gh-pill">等 TA 抽你的牌<span class="gh-dots"><i></i><i></i><i></i></span></span>`;
        else if (g.status === 'over') mid = `<div class="gh-res ${g.loser === 'ai' ? 'win' : g.loser === 'user' ? 'lose' : ''}">${g.loser === 'ai' ? '你赢了' : g.loser === 'user' ? '鬼牌在你手里' : '本局已结束'}</div>`;
        let foot = '';
        if (playing) foot = myTurn ? `<div class="gh-btn ${sel < 0 ? 'off' : ''}" data-gh="draw">${sel < 0 ? '点上面 TA 的一张牌' : '抽这张（第 ' + (sel + 1) + ' 张）'}</div>` : `<div class="gh-note">回聊天点发送，TA 回复时系统会替它抽好，这里会更新。</div>`;
        else foot = `<div class="gh-btn" data-gh="start">再来一局</div>`;
        body.innerHTML = `<div class="gh-table">
            <div class="gh-who"><span class="gh-av">${nameCh}</span>TA<i>${g.aiHand.length} 张</i><span class="gh-gap"></span><i>配对 ${g.pairs.ai}</i></div>
            <div class="gh-fan ai">${aiCards || (playing ? '<span class="gh-pill">没牌了</span>' : '')}</div>
            <div class="gh-mid">${mid}</div>
            <div class="gh-fan mine">${mine || (playing ? '<span class="gh-pill">没牌了</span>' : '')}</div>
            <div class="gh-who"><span class="gh-av">我</span>你<i>${g.userHand.length} 张</i><span class="gh-gap"></span><i>配对 ${g.pairs.user}</i></div>
        </div>
        <div class="gh-log">${g.log.map(t => `<div>${t}</div>`).join('')}</div>${foot}${playing ? `<div class="gh-link" data-gh="end">${endAsk ? '再点一次确认结束' : '结束这局'}</div>` : ''}`;
        localize(body);
        dealFresh = false;
        const toEnd = () => { const lg = body.querySelector('.gh-log'); if (lg) lg.scrollTop = lg.scrollHeight; };
        toEnd(); setTimeout(toEnd, 30); setTimeout(toEnd, 200); // 窗口刚展开时还没排版好，稍后再滚一次
        if (fresh && snap) { const last = body.querySelector('.gh-fan.mine')?.lastElementChild; if (last && g.userHand.length > snap.mine.length) last.classList.add('new'); }
        const fly = pendingFly; pendingFly = null;
        if (fresh) afterRender(body, g, snap, fly);
        const rects = {}; body.querySelectorAll('.gh-fan.mine .gh-c[data-id]').forEach(el => { rects[el.dataset.id] = el.getBoundingClientRect(); });
        snap = { mine: g.userHand.slice(), pu: g.pairs.user, pa: g.pairs.ai, logLen: g.log.length, rects };
    }

    window.openGhostCard = function () {
        const chat = getChat();
        if (!chat) { if (typeof showToast === 'function') showToast('抽鬼牌目前只支持私聊'); return; }
        sel = -1; lastLogLen = -1; endAsk = false; wasPlaying = false; resultMode = false; skipResult = false; snap = null; pendingFly = null; dealFresh = false;
        GameWindow.open({ id: ID, chatId: currentChatId, title: '抽鬼牌', icon: (window.__gmIcons || {}).ghost || '', render,
            hintInfo: { help: '对方告诉你他手里鬼牌在第几张，窗口里也会在那张牌上亮一个白点', ease: '对方立刻把你手里的鬼牌接过去（你手里没有鬼牌就用不了）' },
            hint: (kind) => {
                const c = getChat(), g = c && c.ghostGame; if (!g || g.status !== 'playing') return null;
                const M = c.myName || '对方', jk = g.aiHand.indexOf('JK');
                g.hintUsed = g.hintUsed || {};
                if (g.hintUsed[kind]) return { no: '这一局已经用过了' };
                if (kind === 'help') {
                    if (jk < 0) return { no: '鬼牌现在不在对方手里，没什么可提示的' };
                    g.markJk = true; g.hintUsed.help = true; save();
                    return `${M}手里还有 ${g.userHand.length} 张牌；你手里还有 ${g.aiHand.length} 张牌。鬼牌在你手里的第 ${jk + 1} 张。系统已在${M}的窗口里把你手里的鬼牌标了出来。`;
                }
                const ui = g.userHand.indexOf('JK');
                if (ui < 0) return { no: '你手里没有鬼牌，用不上' };
                g.userHand.splice(ui, 1); g.aiHand.push('JK'); shuffle(g.aiHand);
                g.hintUsed.ease = true; g.markJk = false;
                addLog(g, 'TA 手下留情，把你手里的鬼牌接了过去');
                const ended = checkEnd(c); save();
                return `已按放水处理：系统已把${M}手里的鬼牌转到了你手里，现在鬼牌在你这。${ended ? `${M}因此已经先出完牌，赢了。` : `${M}手里还有 ${g.userHand.length} 张牌，你手里还有 ${g.aiHand.length} 张牌。`}`;
            }, canClose: () => { const c = getChat(); return !(c && c.ghostGame && c.ghostGame.status === 'playing'); } });
    };
})();
