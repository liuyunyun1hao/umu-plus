// 小游戏：女巫的毒药——两个人玩。桌上有 4×4 或 5×5 块小饼干，两人各自秘密选一块当“毒药”，然后轮流吃饼干。
// 毒药对谁都有效：谁先吃到任何一块毒药（包括自己选的那块），谁就输。两人选到同一块也行。
// TA 的毒药由系统随机选好并只告诉 TA（在提示词里）；轮到 TA 吃时由系统在发请求前替它吃一块（会避开自己的毒药，并按人的习惯猜你的毒药在哪，尽量避开），
// TA 一次回复就能对结果做出反应，不额外调用 API。
// 状态：chat.witchGame = { status:'pick'|'playing'|'over', n, cookies:[样式], eaten:[下标], userPoison, aiPoison, turn, log:[], loser, aiNote, endNote, endAt }
(function () {
    'use strict';
    const ID = 'witch', STYLE_ID = 'wp-style';
    const getChat = () => (typeof currentChatId === 'undefined' || currentChatType !== 'private') ? null : (db.characters || []).find(c => c.id === currentChatId);
    const me = chat => chat.myName || '我', you = chat => chat.realName || chat.remarkName || 'TA';
    let NAME = 'TA';
    const game = chat => { if (chat) NAME = chat.remarkName || chat.realName || 'TA'; return chat && chat.witchGame; };
    const T = s => String(s).replace(/TA/g, NAME);
    function localize(root) { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.nodeValue.indexOf('TA') >= 0) n.nodeValue = T(n.nodeValue); }
    const rnd = n => Math.floor(Math.random() * n);
    const save = () => { try { return saveData(); } catch (e) { } };
    const addLog = (g, t) => { g.log.push(T(t)); if (g.log.length > 40) g.log.shift(); };
    const left = g => Array.from({ length: g.n }, (_, i) => i).filter(i => !g.eaten.includes(i));
    const colsOf = g => Math.round(Math.sqrt(g.n));
    const nums = arr => arr.map(i => i + 1).join('、') || '无';
    function pushHidden(chat, text) {
        const t = `[system: ${text}]`, now = Date.now();
        chat.history.push({ id: `msg_context_${now}_${Math.random()}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now });
    }
    function record(chat, text) {
        const t = `[system: ${text}]`;
        const msg = { id: `msg_${Date.now()}_${Math.random()}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: Date.now() };
        chat.history.push(msg);
        try { addMessageBubble(msg, chat.id, 'private'); } catch (e) { }
    }

    // ---------- 流程 ----------
    async function start(chat, n) {
        n = n === 25 ? 25 : 16;
        const g = { status: 'pick', n, cookies: Array.from({ length: n }, () => rnd(6)), eaten: [], userPoison: -1, aiPoison: rnd(n), turn: 'user', log: [], loser: '' };
        addLog(g, `桌上有 ${n} 块小饼干。先各自偷偷选一块当毒药。`);
        chat.witchGame = g;
        pushHidden(chat, `${me(chat)}想和你玩「女巫的毒药」：桌上有 ${n} 块小饼干（${Math.sqrt(n)}×${Math.sqrt(n)}），你和${me(chat)}各自秘密选一块作毒药，然后轮流吃饼干，谁先吃到毒药（任何一块毒药，包括自己选的）谁就输。系统已替你选好了毒药，会在提示里告诉你，别说破；${me(chat)}正在选ta的毒药。自然地开始这局游戏就好。`);
        await save();
    }
    async function confirmPoison(chat, i) {
        const g = game(chat); if (!g || g.status !== 'pick' || !(i >= 0 && i < g.n)) return;
        g.userPoison = i; g.status = 'playing'; g.turn = 'user';
        addLog(g, '毒药选好了。你先吃。');
        pushHidden(chat, `${me(chat)}也选好毒药了，游戏正式开始，由${me(chat)}先吃。`);
        await save();
    }
    function finish(chat, loser, idx) {
        const g = game(chat); if (!g || g.status === 'over') return;
        g.status = 'over'; g.loser = loser; g.endAt = Date.now();
        const mp = g.userPoison + 1, ap = g.aiPoison + 1;
        g.endNote = (loser === 'user' ? `${me(chat)}吃到了毒药（第 ${idx + 1} 块），${me(chat)}输了，你赢了` : `你吃到了毒药（第 ${idx + 1} 块），你输了，${me(chat)}赢了`) + `（${me(chat)}选的毒药是第 ${mp} 块，你选的是第 ${ap} 块）`;
        if (typeof gameAddRecord === 'function') gameAddRecord(chat, '女巫的毒药', loser === 'user' ? 'ai' : 'user', `${Math.sqrt(g.n)}×${Math.sqrt(g.n)}`);
        addLog(g, loser === 'user' ? '你中毒了，TA 赢了。' : 'TA 中毒了，你赢了！');
    }
    async function userEat(chat, i) {
        const g = game(chat); if (!g || g.status !== 'playing' || g.turn !== 'user' || g.eaten.includes(i)) return;
        g.eaten.push(i);
        const poison = i === g.aiPoison || i === g.userPoison;
        addLog(g, `你吃掉了第 ${i + 1} 块${poison ? (i === g.userPoison && i !== g.aiPoison ? '——是你自己选的毒药！' : '——是毒药！') : '，没事'}`);
        if (poison) { finish(chat, 'user', i); pushHidden(chat, `${me(chat)}吃掉了第 ${i + 1} 块饼干，那是${i === g.aiPoison ? '你选的毒药' : me(chat) + '自己选的毒药'}——${me(chat)}中毒了，你赢了！可以自然回应。${g.endNote}。`); }
        else { g.turn = 'ai'; g.aiNote = `${me(chat)}刚吃掉了第 ${i + 1} 块饼干，没中毒`; pushHidden(chat, `${me(chat)}吃掉了第 ${i + 1} 块饼干，不是毒药，${me(chat)}没事。现在轮到你吃。`); }
        await save();
    }
    // 轮到 TA：系统在请求前替它吃一块。它知道自己的毒药所以一定避开；你的毒药它不知道，
    // 就按人通常的习惯猜：中间、四个角更容易被选成“藏毒药”的位置，所以少碰这些，多吃边上的。
    function aiEat(chat) {
        const g = game(chat); if (!g || g.status !== 'playing' || g.turn !== 'ai') return;
        const rest = left(g); if (!rest.length) return;
        const c = colsOf(g), cand = rest.filter(i => i !== g.aiPoison), pool = cand.length ? cand : rest;
        const susp = i => { const r = Math.floor(i / c), k = i % c, mid = (c - 1) / 2, edgeR = r === 0 || r === c - 1, edgeC = k === 0 || k === c - 1; if (edgeR && edgeC) return 2; if (Math.abs(r - mid) <= .5 && Math.abs(k - mid) <= .5) return 2.6; if (edgeR || edgeC) return 1; return 1.5; };
        const w = pool.map(i => 1 / susp(i)), tot = w.reduce((a, b) => a + b, 0);
        let x = Math.random() * tot, i = pool[pool.length - 1];
        for (let k = 0; k < pool.length; k++) { x -= w[k]; if (x <= 0) { i = pool[k]; break; } }
        if (g.ease && g.eaten.indexOf(g.userPoison) < 0) i = g.userPoison;
        g.ease = false;
        g.eaten.push(i);
        const poison = i === g.userPoison || i === g.aiPoison;
        addLog(g, `TA 吃掉了第 ${i + 1} 块${poison ? '——是毒药！' : '，没事'}`);
        let note;
        if (poison) { finish(chat, 'ai', i); note = `你吃掉了第 ${i + 1} 块饼干，那是${i === g.userPoison ? me(chat) + '选的毒药' : '毒药'}——你中毒了，输了`; }
        else { g.turn = 'user'; note = `你吃掉了第 ${i + 1} 块饼干（避开了自己的毒药），没中毒`; }
        g.aiNote = note;
        record(chat, `系统执行了你的吃饼干：${note}。`);
    }

    // ---------- 提示词（只在游戏进行中才发） ----------
    window.witchPromptText = function (character) {
        try {
            const g = character && character.witchGame;
            if (!g) return '';
            const M = character.myName || '对方';
            if (g.status === 'over') {
                if (g.endAt && Date.now() - g.endAt < 600000 && g.endNote) return `[女巫的毒药刚刚结束] ${g.aiNote ? g.aiNote + '。' : ''}${g.endNote}。请自然地回应这个结果。\n\n`;
                return '';
            }
            const rule = `规则：桌上有 ${g.n} 块小饼干（编号 1~${g.n}，每行 ${colsOf(g)} 块，从左到右、从上到下），你和${M}各秘密选一块当“毒药”，谁先吃到任何一块毒药（含自己选的）谁输。你的毒药是第 ${g.aiPoison + 1} 块——保密、别暗示，你不会去吃它；${M}选的哪块你不知道，根据${M}的话和习惯推理试探，尽量别吃到。`;
            if (g.status === 'pick') return `[女巫的毒药·准备中] ${rule}${M}正在选ta的毒药，选好后游戏开始，由${M}先吃。自然聊天即可。\n\n`;
            if (g.turn === 'ai') aiEat(character);
            const g2 = character.witchGame;
            if (g2.status === 'over') return `[女巫的毒药刚刚结束] ${g2.aiNote}。${g2.endNote}。请自然地回应这个结果。\n\n`;
            return `[女巫的毒药进行中] ${rule}已吃掉：${nums(g2.eaten)}；还剩：${nums(left(g2))}。${g2.aiNote ? '刚刚发生的事：' + g2.aiNote + '。' : ''}现在轮到${M}吃，自然聊天即可（可以紧张、试探、猜${M}的毒药大概在哪，但不要泄露你的毒药）。\n\n`;
        } catch (e) { return ''; }
    };

    // ---------- 小饼干 ----------
    // 6 种表情；中毒（揭晓时）的饼干换成晕乎乎的紫色
    const MOUTH = [
        '<path d="M26 39q6 6 12 0" fill="none" stroke="#5b3a22" stroke-width="2" stroke-linecap="round"/>',
        '<path d="M26 38q3 4 6 0q3 4 6 0" fill="none" stroke="#5b3a22" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>',
        '<ellipse cx="32" cy="40" rx="2.6" ry="3" fill="#5b3a22"/>',
        '<path d="M27 38q5 7 10 0z" fill="#5b3a22"/>',
        '<path d="M26 39q6 6 12 0" fill="none" stroke="#5b3a22" stroke-width="2" stroke-linecap="round"/><path d="M33 42q2 3 3.4 0" fill="#f2a1a8" stroke="none"/>',
        '<path d="M28 40h8" stroke="#5b3a22" stroke-width="2" stroke-linecap="round"/>'
    ];
    const EYES = [
        '<circle cx="24" cy="31" r="2.3" fill="#5b3a22"/><circle cx="40" cy="31" r="2.3" fill="#5b3a22"/>',
        '<circle cx="24" cy="31" r="2.3" fill="#5b3a22"/><circle cx="40" cy="31" r="2.3" fill="#5b3a22"/>',
        '<circle cx="24" cy="31" r="2.6" fill="#5b3a22"/><circle cx="40" cy="31" r="2.6" fill="#5b3a22"/><circle cx="25" cy="30" r=".8" fill="#fff"/><circle cx="41" cy="30" r=".8" fill="#fff"/>',
        '<path d="M21.5 31q2.5-3.4 5 0M37.5 31q2.5-3.4 5 0" fill="none" stroke="#5b3a22" stroke-width="2" stroke-linecap="round"/>',
        '<circle cx="24" cy="31" r="2.3" fill="#5b3a22"/><path d="M37.5 31h5" stroke="#5b3a22" stroke-width="2" stroke-linecap="round"/>',
        '<circle cx="24" cy="31" r="2.3" fill="#5b3a22"/><circle cx="40" cy="31" r="2.3" fill="#5b3a22"/>'
    ];
    const CHIPS = [
        [[18, 20, 0], [42, 16, 40], [48, 36, 10], [14, 42, 70], [34, 50, 20]],
        [[22, 17, 20], [46, 22, 60], [16, 38, 0], [44, 47, 30], [31, 51, 80]],
        [[30, 15, 10], [49, 29, 50], [15, 28, 30], [24, 49, 0], [45, 46, 70]],
        [[16, 24, 60], [38, 14, 0], [50, 40, 20], [20, 47, 40], [36, 52, 10]],
        [[26, 16, 30], [47, 18, 70], [13, 35, 10], [49, 45, 0], [28, 51, 50]],
        [[19, 18, 10], [43, 15, 30], [51, 31, 60], [17, 44, 20], [40, 51, 40]]
    ];
    function cookie(v, dead) {
        const base = dead ? '#cdbbe9' : '#ebc88f', edge = dead ? '#a994cf' : '#d3a46a', chip = dead ? '#6b5a92' : '#7b4e2e';
        const chips = CHIPS[v].map(([x, y, r]) => `<ellipse cx="${x}" cy="${y}" rx="3.2" ry="2.3" transform="rotate(${r} ${x} ${y})" fill="${chip}"/>`).join('');
        const eyes = dead ? '<path d="M21.5 28.5l5 5m0-5l-5 5M37.5 28.5l5 5m0-5l-5 5" stroke="#4a3d6b" stroke-width="2" stroke-linecap="round"/>' : EYES[v];
        const mouth = dead ? '<path d="M26 41q2.5-3 5 0t5 0" fill="none" stroke="#4a3d6b" stroke-width="2" stroke-linecap="round"/>' : MOUTH[v];
        return `<svg viewBox="0 0 64 64" width="100%" height="100%"><ellipse cx="32" cy="58" rx="20" ry="3" fill="rgba(0,0,0,.08)"/><circle cx="32" cy="32" r="27" fill="${base}" stroke="${edge}" stroke-width="2"/>${chips}${eyes}<circle cx="19" cy="37" r="3.4" fill="#f4a6a6" opacity=".45"/><circle cx="45" cy="37" r="3.4" fill="#f4a6a6" opacity=".45"/>${mouth}</svg>`;
    }

    // ---------- 窗口 ----------
    function css() {
        if (document.getElementById(STYLE_ID)) return;
        const s = document.createElement('style'); s.id = STYLE_ID;
        s.textContent = `
        .wp-sub{font-size:12px;color:#999;line-height:1.8;margin:4px 0 12px;text-align:center;}
        .wp-demo{display:flex;justify-content:center;gap:10px;margin:6px 0 4px;}
        .wp-demo i{display:block;width:42px;height:42px;animation:wp-bob 2.8s ease-in-out infinite;}
        .wp-demo i:nth-child(2){animation-delay:.25s}.wp-demo i:nth-child(3){animation-delay:.5s}
        @keyframes wp-bob{0%,100%{transform:translateY(0) rotate(-3deg)}50%{transform:translateY(-6px) rotate(3deg)}}
        .wp-table{border-radius:16px;padding:10px 10px 8px;background:#f6f6f8;border:1px solid #ececef;}
        .wp-pill{display:block;width:max-content;margin:0 auto 10px;background:#fff;border:1px solid #e8e8ec;border-radius:14px;padding:3px 14px;font-size:12px;color:#8c8c93;letter-spacing:.5px;}
        .wp-pill.me{background:#2a2a2e;border-color:#2a2a2e;color:#fff;animation:wp-in .35s ease-out;}
        @keyframes wp-in{from{opacity:0;transform:translateY(4px)}}
        .wp-dots i{display:inline-block;width:3px;height:3px;border-radius:50%;background:#aaa;margin-left:3px;animation:wp-dot 1.2s ease-in-out infinite;}
        .wp-dots i:nth-child(2){animation-delay:.18s}.wp-dots i:nth-child(3){animation-delay:.36s}
        @keyframes wp-dot{0%,80%,100%{opacity:.3}40%{opacity:1}}
        .wp-grid{display:grid;grid-template-columns:repeat(var(--c),var(--sz));gap:6px;justify-content:center;margin:0 auto;}
        .wp-ck{position:relative;width:var(--sz);height:var(--sz);border-radius:50%;cursor:default;-webkit-tap-highlight-color:transparent;transition:transform .2s cubic-bezier(.3,1.3,.5,1);}
        .wp-sf{position:absolute;right:-3px;top:-3px;width:16px;height:16px;border-radius:50%;background:#fff;border:1.5px solid #8fc4a2;color:#3d7a58;font-size:10px;font-style:normal;font-weight:700;display:flex;align-items:center;justify-content:center;pointer-events:none;}
        .wp-ck.can{cursor:pointer;}
        .wp-ck.can:active{transform:scale(.94);}
        .wp-ck.in{animation:wp-pop .5s cubic-bezier(.2,1.2,.3,1) backwards;animation-delay:calc(var(--i) * 50ms);}
        @keyframes wp-pop{from{opacity:0;transform:scale(.4) translateY(-14px)}}
        .wp-ck.sel{transform:translateY(-5px) scale(1.08);filter:drop-shadow(0 7px 7px rgba(0,0,0,.18));}
        .wp-ck.sel::after{content:'';position:absolute;inset:-3px;border-radius:50%;border:2px solid #2a2a2e;animation:wp-in .25s ease-out;}
        .wp-ck.mine::before{content:'';position:absolute;inset:-4px;border-radius:50%;border:1.5px dashed #7a6aa8;pointer-events:none;}
        .wp-ck.gone{opacity:1;}
        .wp-ck.gone::before{content:'';position:absolute;inset:14%;border-radius:50%;border:1.5px dashed #d8d8de;}
        .wp-ck.bite{animation:wp-bite .75s ease-in forwards;pointer-events:none;}
        @keyframes wp-bite{0%{transform:scale(1)}25%{transform:scale(1.14) rotate(-6deg)}100%{transform:scale(.1) rotate(25deg) translateY(-30px);opacity:0}}
        .wp-ck.hit{animation:wp-shake .6s;}
        @keyframes wp-shake{0%,100%{transform:none}20%{transform:translateX(-5px) rotate(-4deg)}40%{transform:translateX(5px) rotate(4deg)}60%{transform:translateX(-3px)}80%{transform:translateX(3px)}}
        .wp-tag{position:absolute;left:50%;bottom:-8px;transform:translateX(-50%);font-size:9px;color:#fff;background:#7a6aa8;border-radius:8px;padding:0 6px;white-space:nowrap;line-height:15px;}
        .wp-crumb{position:absolute;z-index:3;width:5px;height:5px;border-radius:50%;background:#c99a5c;pointer-events:none;animation:wp-crumb .7s ease-out forwards;}
        @keyframes wp-crumb{from{opacity:1;transform:translate(0,0)}to{opacity:0;transform:translate(var(--dx),var(--dy))}}
        .wp-res{text-align:center;font-size:15px;letter-spacing:2px;font-weight:600;color:#222;margin:12px 0 0;animation:wp-in .5s ease-out;}
        .wp-log{margin-top:10px;background:#fafafb;border-radius:12px;padding:6px 10px;font-size:12px;color:#a0a0a6;line-height:20px;height:40px;overflow-y:auto;-webkit-overflow-scrolling:touch;box-sizing:content-box;}
        .wp-log div:last-child{color:#333;}
        .wp-btn{display:block;text-align:center;padding:10px 0;border-radius:14px;background:#2a2a2e;color:#fff;font-size:14px;letter-spacing:1px;margin-top:10px;cursor:pointer;user-select:none;-webkit-user-select:none;transition:transform .12s,opacity .12s;}
        .wp-btn:active{transform:scale(.98);opacity:.85;}
        .wp-btn.off{background:#f0f0f2;color:#b5b5ba;}
        .wp-sizes{display:flex;gap:10px;margin-top:12px;}.wp-sizes .wp-btn{flex:1;margin-top:0;}
        .wp-link{font-size:12px;color:#b5b5ba;text-align:center;margin-top:10px;cursor:pointer;}
        .wp-note{font-size:12px;color:#a0a0a6;text-align:center;margin-top:10px;line-height:1.6;}`;
        document.head.appendChild(s);
    }
    let sel = -1, snap = null, endAsk = false, wasPlaying = false, resultMode = false, skipResult = false, popIn = false;
    function render(body) {
        css();
        const chat = getChat(); if (!chat) { body.innerHTML = '<div class="wp-sub">女巫的毒药目前只支持私聊</div>'; return; }
        const g = game(chat), active = g && (g.status === 'pick' || g.status === 'playing');
        if (!body.dataset.boundWp) {
            body.dataset.boundWp = '1';
            body.addEventListener('click', async e => {
                const t = e.target.closest('[data-wp]'); if (!t) return;
                const chat = getChat(); if (!chat) return;
                const a = t.dataset.wp, g = game(chat);
                if (a === 'start') { sel = -1; snap = null; resultMode = false; wasPlaying = false; popIn = true; await start(chat, +t.dataset.n); }
                else if (a === 'pick') {
                    if (!g || g.eaten.includes(+t.dataset.i)) return;
                    if (g.status === 'playing' && g.turn === 'ai') { if (typeof showToast === 'function') showToast(T('现在轮到 TA 吃，回聊天点发送')); }
                    else sel = (sel === +t.dataset.i ? -1 : +t.dataset.i);
                }
                else if (a === 'go') {
                    if (sel < 0 || !g) return; const i = sel; sel = -1;
                    if (g.status === 'pick') { popIn = false; await confirmPoison(chat, i); }
                    else if (g.status === 'playing') { const el = body.querySelector(`.wp-ck[data-i="${i}"]`); snap = Object.assign({}, snap || {}, { eatenAt: i }); await userEat(chat, i); }
                }
                else if (a === 'end') {
                    if (!endAsk) { endAsk = true; GameWindow.update(ID); return; }
                    endAsk = false;
                    g.status = 'over'; g.loser = ''; skipResult = true; addLog(g, '这局已结束。'); if (typeof gameAddRecord === 'function') gameAddRecord(chat, '女巫的毒药', '', '中途结束');
                    pushHidden(chat, `${me(chat)}中途结束了这局女巫的毒药。游戏结束，可以自然回应。`); await save();
                }
                GameWindow.update(ID);
            });
        }
        if (active) wasPlaying = true;
        else if (g && g.status === 'over' && wasPlaying) { wasPlaying = false; resultMode = !skipResult; skipResult = false; }
        if (!g || (g.status === 'over' && !resultMode)) {
            snap = null;
            const gridIco = n => `<svg viewBox="0 0 24 24" width="1em" height="1em" fill="currentColor">${Array.from({ length: n * n }, (_, k) => `<circle cx="${(k % n + .5) * 24 / n}" cy="${(Math.floor(k / n) + .5) * 24 / n}" r="${n === 4 ? 2.3 : 1.9}"/>`).join('')}</svg>`;
            body.innerHTML = `<div class="gx-hero"><div class="gx-stage"><div class="wp-demo">${[0, 3, 2].map(v => `<i>${cookie(v)}</i>`).join('')}</div></div><div class="gx-h1">女巫的毒药</div><div class="gx-p">桌上有一排排小饼干，小心别吃到毒药</div></div>
                <div class="gx-rules"><div class="gx-rule" style="--d:0"><i>1</i><div><b>偷偷选毒药</b><span>两个人各自偷偷选一块饼干当毒药，然后轮流吃饼干</span></div></div><div class="gx-rule" style="--d:1"><i>2</i><div><b>毒药对谁都有效</b><span>谁先吃到任何一块毒药（包括自己选的），谁就输</span></div></div><div class="gx-rule" style="--d:2"><i>3</i><div><b>TA 的毒药由系统选</b><span>系统替它选好，只有 TA 知道</span></div></div></div>
                <div class="gx-sec">选一个桌面</div>
                <div class="gx-opts two"><div class="gx-opt" data-wp="start" data-n="16" style="--d:0"><span class="oi">${gridIco(4)}</span><div><b>4 × 4</b><small>16 块饼干 · 快速局</small></div></div><div class="gx-opt" data-wp="start" data-n="25" style="--d:1"><span class="oi">${gridIco(5)}</span><div><b>5 × 5</b><small>25 块饼干 · 标准局</small></div></div></div>`;
            localize(body); return;
        }
        const over = g.status === 'over', myTurn = g.status === 'playing' && g.turn === 'user', picking = g.status === 'pick';
        if (sel >= 0 && (g.eaten.includes(sel) || (!picking && !myTurn))) sel = -1;
        const prevEaten = snap ? snap.eaten : [];
        const newly = g.eaten.filter(i => !prevEaten.includes(i));
        const cells = g.cookies.map((v, i) => {
            const eaten = g.eaten.includes(i), isNew = newly.includes(i) && snap;
            const reveal = over && (i === g.aiPoison || i === g.userPoison);
            const can = !over && !eaten && (picking || myTurn);
            const cls = ['wp-ck', eaten && !isNew ? 'gone' : '', isNew ? 'bite' : '', can ? 'can' : '', sel === i ? 'sel' : '', i === g.userPoison && !(eaten && !isNew) ? 'mine' : '', popIn || !snap ? 'in' : '', over && g.loser && reveal && eaten && isNew && false ? 'hit' : ''].filter(Boolean).join(' ');
            const tag = reveal ? `<span class="wp-tag">${i === g.userPoison && i === g.aiPoison ? '共同的毒药' : i === g.userPoison ? '你的毒药' : 'TA 的毒药'}</span>` : '';
            const sf = (g.safe && g.safe.indexOf(i) >= 0 && !eaten) ? '<b class="wp-sf">✓</b>' : '';
            return `<div class="${cls}" data-wp="pick" data-i="${i}" style="--i:${i}">${eaten && !isNew && !reveal ? '' : cookie(v, reveal)}${tag}${sf}</div>`;
        }).join('');
        let pill = '';
        if (picking) pill = `<span class="wp-pill me">选一块作为你的毒药</span>`;
        else if (myTurn) pill = `<span class="wp-pill me">轮到你吃饼干</span>`;
        else if (!over) pill = `<span class="wp-pill">等 TA 吃饼干<span class="wp-dots"><i></i><i></i><i></i></span></span>`;
        let foot = '';
        if (picking) foot = `<div class="wp-btn ${sel < 0 ? 'off' : ''}" data-wp="go">${sel < 0 ? '点一块饼干' : '就选这块（第 ' + (sel + 1) + ' 块）'}</div>`;
        else if (myTurn) foot = `<div class="wp-btn ${sel < 0 ? 'off' : ''}" data-wp="go">${sel < 0 ? '点一块想吃的饼干' : (sel === g.userPoison ? '吃掉这块（这是你选的毒药！）' : '吃掉这块（第 ' + (sel + 1) + ' 块）')}</div>`;
        else if (!over) foot = `<div class="wp-note">回聊天点发送，TA 回复时系统会替它吃好，这里会更新。</div>`;
        else foot = `<div class="wp-sizes"><div class="wp-btn" data-wp="start" data-n="16">再来 4 × 4</div><div class="wp-btn" data-wp="start" data-n="25">再来 5 × 5</div></div>`;
        const res = over ? `<div class="wp-res">${g.loser === 'ai' ? 'TA 中毒了，你赢了' : g.loser === 'user' ? '你中毒了' : '本局已结束'}</div>` : '';
        body.innerHTML = `<div class="wp-table">${pill}<div class="wp-grid" style="--c:${colsOf(g)};--sz:${g.n > 16 ? 46 : 56}px">${cells}</div>${res}</div>
            <div class="wp-log">${g.log.map(t => `<div>${t}</div>`).join('')}</div>${foot}${active ? `<div class="wp-link" data-wp="end">${endAsk ? '再点一次确认结束' : '结束这局'}</div>` : ''}${active && g.userPoison >= 0 ? '<div class="wp-note" style="margin-top:6px;">虚线圈是你选的毒药</div>' : ''}`;
        localize(body);
        popIn = false;
        const toEnd = () => { const lg = body.querySelector('.wp-log'); if (lg) lg.scrollTop = lg.scrollHeight; };
        toEnd(); setTimeout(toEnd, 40); setTimeout(toEnd, 220);
        // 碎屑 + 中毒抖动
        newly.forEach(i => {
            const el = body.querySelector(`.wp-ck[data-i="${i}"]`); if (!el || !snap) return;
            for (let k = 0; k < 7; k++) { const c = document.createElement('i'); c.className = 'wp-crumb'; const ang = Math.random() * Math.PI * 2, d = 20 + Math.random() * 22; c.style.cssText = `left:50%;top:50%;--dx:${Math.cos(ang) * d}px;--dy:${Math.sin(ang) * d}px;animation-delay:${k * 18}ms;`; el.appendChild(c); setTimeout(() => c.remove(), 900); }
        });
        snap = { eaten: g.eaten.slice() };
    }
    window.openWitchPoison = function () {
        const chat = getChat();
        if (!chat) { if (typeof showToast === 'function') showToast('女巫的毒药目前只支持私聊'); return; }
        sel = -1; snap = null; endAsk = false; wasPlaying = false; resultMode = false; skipResult = false; popIn = false;
        GameWindow.open({ id: ID, chatId: currentChatId, title: '女巫的毒药', icon: (window.__gmIcons || {}).witch || '', render,
            hintInfo: { help: '对方告诉你一块安全的饼干，窗口里会在它上面打一个 ✓', ease: '对方下次吃饼干时会吃到你的毒药，直接让你赢' },
            hint: (kind) => {
                const c = getChat(), g = c && c.witchGame; if (!g || g.status !== 'playing') return null;
                const M = c.myName || '对方';
                g.hintUsed = g.hintUsed || {};
                if (g.hintUsed[kind]) return { no: '这一局已经用过了' };
                const base = `桌上共 ${g.n} 块饼干（按从左到右、从上到下编号 1~${g.n}）。你选的毒药是第 ${nums([g.aiPoison])} 块；已吃掉的是：${nums(g.eaten)}。`;
                if (kind === 'help') {
                    g.safe = g.safe || [];
                    const pool = left(g).filter(i => i !== g.aiPoison && i !== g.userPoison && g.safe.indexOf(i) < 0);
                    if (!pool.length) return { no: '没有更多可提示的了' };
                    const i = pool[Math.floor(Math.random() * pool.length)];
                    g.safe.push(i); g.hintUsed.help = true; save();
                    return `${base}系统已在${M}的窗口里把第 ${i + 1} 块标成了安全（它不是任何一方的毒药）。`;
                }
                if (g.eaten.indexOf(g.userPoison) >= 0) return { no: '现在用不上' };
                g.ease = true; g.hintUsed.ease = true; save();
                return `${base}已按放水处理：你下一次吃饼干时，会“不小心”吃到${M}选的毒药（第 ${nums([g.userPoison])} 块）。`;
            }, canClose: () => { const c = getChat(); return !(c && c.witchGame && (c.witchGame.status === 'pick' || c.witchGame.status === 'playing')); } });
    };
})();
