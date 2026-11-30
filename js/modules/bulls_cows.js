// 小游戏：1A2B 猜数字（Bulls and Cows）——像真人玩一样：谁出题谁判定，系统不替你们判。
// 4 位互不相同的数字（0-9）。A = 数字和位置都对，B = 数字对、位置不对。
//  · 我来猜：TA 在心里想一个数字（它会用隐藏指令让系统帮它记着，不会显示出来），我在窗口里猜，TA 在聊天里告诉我几A几B，
//           我把结果标在窗口里（只是记录）。
//  · TA 来猜：我出题，TA 猜（猜的数字记在窗口里，不出现在聊天里），我把几A几B标好后点「告诉 TA」。
// 一切都在游戏窗口里进行，窗口可以缩成悬浮条，继续聊天。
// 状态：chat.bcGame = { mode:'user'|'ai', status:'playing'|'over', aiSecret, mySecret, guesses:[{by,g,a,b,told}] }
(function () {
    'use strict';
    const ID = 'bc';
    const ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="1em" height="1em"><path fill="#52525b" d="M5.5 15v-4.5H4V9h3v6zM9 15v-3.5h3v-1H9V9h4.5v3.5h-3v1h3V15zm6 0v-1.5h3v-1h-2v-1h2v-1h-3V9h4.5v6z"/></svg>`;
    const NM = '[^\\[\\]:]{1,40}?';
    const SECRET_CMD_RE = new RegExp('\\[(' + NM + ')想好了[数數]字:\\s*(\\d{4})\\s*\\]', 'g');
    const JUDGE_CMD_RE = new RegExp('\\[(' + NM + ')判定\\s*1[Aa]2[Bb]:\\s*(\\d{4})\\s*[=→]\\s*(\\d)\\s*[Aa]\\s*(\\d)\\s*[Bb]\\s*\\]', 'g');
    const GUESS_CMD_RE = new RegExp('\\[(' + NM + ')猜[数數]字:\\s*(\\d{4})\\s*\\]', 'g');
    const STYLE_ID = 'bc-style';
    const getChat = () => (typeof currentChatId === 'undefined' || currentChatType !== 'private') ? null : (db.characters || []).find(c => c.id === currentChatId);
    const distinct = s => /^\d{4}$/.test(s) && new Set(s).size === 4;
    const me = chat => chat.myName || '我', you = chat => chat.realName || chat.remarkName || 'TA';
    function judge(secret, g) { let a = 0, b = 0; for (let i = 0; i < 4; i++) { if (g[i] === secret[i]) a++; else if (secret.includes(g[i])) b++; } return { a, b }; }

    function css() {
        if (document.getElementById(STYLE_ID)) return;
        const s = document.createElement('style'); s.id = STYLE_ID;
        s.textContent = `
        .bc-sub{font-size:12px;color:#999;line-height:1.8;margin:4px 0 12px;text-align:center;}
        .bc-sub b.ca,.bc-chips b.a{color:#6f9a84}.bc-sub b.cb,.bc-chips b.b{color:#a8926a}
        .bc-demo{display:flex;align-items:center;justify-content:center;gap:12px;margin:6px 0 4px;}
        .bc-chips{display:flex;gap:5px;}
        .bc-chips b{padding:2px 8px;border-radius:9px;font-size:12px;font-weight:600;animation:bc-chip 3.2s ease-in-out infinite;}
        .bc-chips b.a{background:#eef5f0}.bc-chips b.b{background:#f7f1e6;animation-delay:.3s}
        @keyframes bc-chip{0%,100%{opacity:1}50%{opacity:.55}}
        .bc-ts{display:inline-flex;gap:4px;}
        .bc-ts.big{gap:6px;}
        .bc-t{display:inline-flex;align-items:center;justify-content:center;width:24px;height:30px;border-radius:7px;background:#fff;border:1px solid #e4e4e9;font-style:normal;font-weight:600;font-size:15px;color:#2a2a2e;font-variant-numeric:tabular-nums;box-sizing:border-box;}
        .bc-t.big{width:38px;height:48px;border-radius:10px;font-size:22px;}
        .bc-t.dm{animation:bc-bob 2.6s ease-in-out infinite;animation-delay:calc(var(--k) * 120ms);}
        @keyframes bc-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-4px)}}
        .bc-mode{display:flex;align-items:center;gap:12px;padding:12px 14px;margin-top:10px;border-radius:14px;background:#fff;border:1px solid #ececef;cursor:pointer;user-select:none;-webkit-user-select:none;animation:bc-in .4s ease-out backwards;animation-delay:calc(var(--d) * 80ms + 60ms);transition:background .15s;}
        .bc-mode:active{background:#f7f7f9;}
        @keyframes bc-in{from{opacity:0;transform:translateY(8px)}}
        .bc-mi{width:36px;height:36px;border-radius:11px;background:#f3f3f5;color:#555;font-size:19px;display:flex;align-items:center;justify-content:center;flex:none;}
        .bc-mode b{display:block;font-size:14px;font-weight:600;color:#2a2a2e;}
        .bc-mode small{display:block;font-size:11px;color:#a0a0a6;margin-top:3px;}
        .bc-tips{display:flex;flex-wrap:wrap;gap:6px;margin:-2px 0 10px;}
        .bc-tips b{font-size:11px;font-weight:600;padding:3px 10px;border-radius:999px;}
        .bc-tips b.y{background:#eef5f0;color:#3d7a58}.bc-tips b.n{background:#f3f3f5;color:#8c8c93}
        .bc-note{display:flex;gap:8px;align-items:flex-start;font-size:12px;line-height:1.65;color:#8c8c93;background:#fafafb;border-radius:12px;padding:8px 11px;margin-bottom:10px;}
        .bc-ni{font-size:14px;color:#b0b0b6;flex:none;margin-top:2px;}
        .bc-note.ok .bc-ni{color:#555;}
        .bc-mine{letter-spacing:2px;color:#2a2a2e;font-variant-numeric:tabular-nums;}
        .bc-list{height:164px;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;border-radius:12px;background:#fff;border:1px solid #ececef;}
        .bc-empty{height:100%;display:flex;flex-direction:column;align-items:center;justify-content:center;font-size:13px;color:#b0b0b6;text-align:center;line-height:1.7;}
        .bc-empty small{font-size:11px;color:#c8c8cd;}
        .bc-row{display:flex;align-items:center;gap:6px;padding:0 10px;height:41px;box-sizing:border-box;min-width:0;font-size:13px;border-bottom:1px solid #f4f4f6;}
        .bc-who{flex:none;width:44px;margin-right:2px;color:#a0a0a6;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .bc-row .bc-ts{flex:none;}
        .bc-row.new{animation:bc-rowin .4s ease-out;}
        .bc-row.new .bc-t{animation:bc-flip .45s ease-out backwards;animation-delay:calc(var(--k) * 70ms + 100ms);}
        @keyframes bc-rowin{from{opacity:0;transform:translateY(8px)}}
        @keyframes bc-flip{from{transform:rotateX(80deg);opacity:0}}
        .bc-sel{-webkit-appearance:none;appearance:none;flex:none;width:36px;height:24px;border:0;border-radius:12px;text-align:center;text-align-last:center;font-size:12px;font-weight:600;padding:0;outline:none;}
        .bc-sel.a{background:#eef5f0;color:#3d7a58}.bc-sel.b{background:#f7f1e6;color:#9a7230}
        .bc-row.win .bc-t{background:#eef5f0;border-color:#b9d9c6;color:#3d7a58;}
        .bc-in{display:flex;gap:10px;align-items:center;margin-top:12px;}
        .bc-tw{position:relative;flex:1;display:flex;justify-content:center;}
        .bc-tiles{display:flex;gap:8px;}
        .bc-tw input{position:absolute;inset:0;width:100%;height:100%;opacity:0;font-size:16px;border:0;padding:0;}
        .bc-t.cur{border-color:#2a2a2e;}
        .bc-t.cur:empty::after{content:'';width:1.5px;height:22px;background:#2a2a2e;animation:bc-blink 1s steps(1) infinite;}
        @keyframes bc-blink{50%{opacity:0}}
        .bc-t.tap{animation:bc-tap .2s ease-out;}
        @keyframes bc-tap{0%{transform:scale(.88)}100%{transform:scale(1)}}
        .bc-t.pop{animation:bc-flip .5s ease-out backwards;animation-delay:calc(var(--k) * 90ms + 100ms);}
        .bc-btn{padding:10px 20px;border-radius:13px;background:#2a2a2e;color:#fff;font-size:14px;letter-spacing:1px;cursor:pointer;white-space:nowrap;user-select:none;-webkit-user-select:none;transition:transform .12s,opacity .12s;}
        .bc-btn:active{transform:scale(.96);opacity:.85;}
        .bc-btn.sm{padding:4px 10px;font-size:11px;border-radius:10px;letter-spacing:0;margin-left:auto;}
        .bc-btn.off{background:#f0f0f2;color:#b5b5ba;}
        .bc-link{font-size:12px;color:#b5b5ba;text-align:center;margin-top:12px;cursor:pointer;}
        .bc-result{text-align:center;padding:14px 0 12px;margin-bottom:8px;border-radius:14px;background:#fafafb;animation:bc-in .4s ease-out;}
        .bc-rt{font-size:15px;letter-spacing:2px;font-weight:600;color:#222;margin-bottom:10px;}
        .bc-rs{font-size:12px;color:#a0a0a6;margin-top:10px;}`;
        document.head.appendChild(s);
    }

    function pushHidden(chat, text) {
        const t = `[system: ${text}]`, now = Date.now();
        chat.history.push({ id: `msg_context_${now}_${Math.random()}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now });
    }
    const save = () => { try { return saveData(); } catch (e) { } };
    const game = chat => { if (chat) NAME = chat.remarkName || chat.realName || 'TA'; return chat && chat.bcGame; };
    // 窗口里的“TA”显示成角色的名字
    let NAME = 'TA';
    const T = s => String(s).replace(/TA/g, NAME);
    function localize(root) { const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT); let n; while ((n = w.nextNode())) if (n.nodeValue.indexOf('TA') >= 0) n.nodeValue = T(n.nodeValue); }

    // ---------- 流程 ----------
    async function start(chat, mode, mySecret) {
        chat.bcGame = { mode, status: 'playing', aiSecret: '', mySecret: mySecret || '', guesses: [] };
        if (mode === 'user') pushHidden(chat, `${me(chat)}想和你玩 1A2B 猜数字（Bulls and Cows），你来出题、${me(chat)}来猜。请在这次回复里心里想好一个 4 位互不相同的数字（每位 0-9），单独发一条消息 [${you(chat)}想好了数字：XXXX]（这条不会显示出来，系统会替你记着），再自然地回复。之后${me(chat)}每猜一次，你就按你的答案逐位核对，如实告诉${me(chat)}几A几B（A=数字和位置都对，B=数字对但位置不对），并且单独再发一条 [${you(chat)}判定1A2B：XXXX=nAmB]（例如 [${you(chat)}判定1A2B：1234=1A2B]，不会显示，会自动填进游戏窗口），不要泄露答案。`);
        else pushHidden(chat, `${me(chat)}想和你玩 1A2B 猜数字（Bulls and Cows），${me(chat)}出了一个 4 位互不相同的数字（每位 0-9）让你来猜。想猜时单独发一条消息 [${you(chat)}猜数字：XXXX]（这条不会显示出来，会记在游戏窗口里），再自然地说一句话。每次回复最多猜一次，${me(chat)}会告诉你几A几B，你根据结果推理，别重复猜过的数字。`);
        await save();
    }
    async function finish(chat, text, winner) {
        const g = game(chat); if (!g || g.status !== 'playing') return;
        g.status = 'over';
        if (typeof gameAddRecord === 'function') gameAddRecord(chat, '1A2B 猜数字', winner || '', g.mode === 'user' ? '我来猜' : T('TA 来猜'));
        pushHidden(chat, text);
        await save();
    }
    async function userGuess(chat, v) {
        const g = game(chat); if (!g || g.status !== 'playing' || g.mode !== 'user') return;
        if (!distinct(v)) { showToast('请输入 4 位互不相同的数字'); return; }
        if (g.guesses.some(x => x.by === 'user' && x.g === v)) { showToast('这个数字已经猜过了'); return; }
        g.guesses.push({ by: 'user', g: v, a: null, b: null });
        pushHidden(chat, `${me(chat)}猜了 1A2B 的数字：${v}。请按你心里的答案逐位核对，在聊天里如实告诉${me(chat)}这个猜测是几A几B，并单独再发一条 [${you(chat)}判定1A2B：${v}=nAmB]（不会显示，会自动填进游戏窗口）。`);
        await save();
    }
    async function mark(chat, idx, a, b) {
        const g = game(chat), x = g && g.guesses[idx]; if (!x) return;
        x.a = a; x.b = b;
        if (x.by === 'user' && a === 4) await finish(chat, `${me(chat)}猜对了！答案是 ${x.g}（共猜了 ${g.guesses.filter(y => y.by === 'user').length} 次）。游戏结束，可以自然回应。`, 'user');
        else await save();
    }
    async function tellAi(chat, idx) {
        const g = game(chat), x = g && g.guesses[idx]; if (!x || x.a == null) return;
        x.told = true;
        if (x.a === 4) await finish(chat, `${me(chat)}告诉你：你猜的 ${x.g} 是 4A，你猜对了！游戏结束（你共猜了 ${g.guesses.filter(y => y.by === 'ai').length} 次），可以自然回应。`, 'ai');
        else { pushHidden(chat, `${me(chat)}告诉你：你猜的 ${x.g} 结果是 ${x.a}A${x.b}B。`); await save(); }
    }

    // ---------- AI 指令（由 mini_games.js 的 gameHandleAiItem 转进来；返回 true = 已处理，不显示） ----------
    // 把 AI 的隐藏指令留一份在聊天记录里（平时不显示，“进入调试”里能看到），这样能看到 TA 想的数字和判定
    function record(chat, chatId, text) {
        const t = `[system: ${text}]`;
        const msg = { id: `msg_${Date.now()}_${Math.random()}`, role: 'assistant', content: t, parts: [{ type: 'text', text: t }], timestamp: Date.now() };
        chat.history.push(msg);
        try { addMessageBubble(msg, chatId, 'private'); } catch (e) { }
    }
    window.bcHandleAiItem = function (chat, text, chatId, chatType, item) {
        try {
            if (chatType !== 'private') return false;
            const orig = String(text || '');
            // 全角数字/冒号/等号等先逐字转成半角（长度不变），再匹配；繁体「數」也认
            const t = Array.from(orig).map(ch => { const n = ch.normalize('NFKC'); return n.length === 1 ? n : ch; }).join('');
            if (t.length !== orig.length) return false;
            const one = re => { re.lastIndex = 0; const m = re.exec(t); re.lastIndex = 0; return m; };
            const sm = one(SECRET_CMD_RE), gm = one(GUESS_CMD_RE), jm = one(JUDGE_CMD_RE);
            if (!sm && !gm && !jm) return false;
            // 指令夹在话里：去掉指令，话照常显示
            let rest = orig;
            [SECRET_CMD_RE, GUESS_CMD_RE, JUDGE_CMD_RE].forEach(re => { re.lastIndex = 0; const spans = []; let m; while ((m = re.exec(t))) spans.push([m.index, m.index + m[0].length]); re.lastIndex = 0; spans.reverse().forEach(([a, b]) => { rest = rest.slice(0, a) + rest.slice(b); }); });
            rest = rest.trim();
            const g = game(chat);
            const done = () => { if (rest && item && typeof item === 'object') { item.content = rest; return false; } return true; };
            if (!g || g.status !== 'playing') return done();
            const name = you(chat);
            if (sm && g.mode === 'user' && !g.aiSecret && distinct(sm[2])) {
                g.aiSecret = sm[2];
                record(chat, chatId, `${name}想好了 1A2B 的数字：${sm[2]}（只有 TA 和系统知道，不会显示给用户）`);
                if (typeof showToast === 'function') showToast(T('TA 想好数字了，可以开始猜'));
                notify();
            }
            if (jm && g.mode === 'user') {
                const gs = jm[2], a = Math.min(+jm[3], 4), b = Math.min(+jm[4], 4);
                const x = g.guesses.find(y => y.by === 'user' && y.g === gs && y.a == null) || g.guesses.find(y => y.by === 'user' && y.a == null);
                if (x) {
                    x.a = a; x.b = b;
                    record(chat, chatId, `${name}判定 ${x.g} 为 ${a}A${b}B`);
                    if (a === 4) finish(chat, `${me(chat)}猜对了！答案是 ${x.g}（共猜了 ${g.guesses.filter(y => y.by === 'user').length} 次）。游戏结束，可以自然回应。`, 'user');
                    notify();
                }
            }
            if (gm && g.mode === 'ai' && distinct(gm[2]) && !g.guesses.some(x => x.by === 'ai' && x.g === gm[2])) {
                const x = { by: 'ai', g: gm[2], a: null, b: null };
                if (g.mySecret) { const r = judge(g.mySecret, x.g); x.a = r.a; x.b = r.b; } // 填好了自己的数字就先帮你算好，你确认再告诉 TA
                g.guesses.push(x);
                record(chat, chatId, `${name}猜了 1A2B 的数字：${x.g}`);
                if (typeof showToast === 'function') showToast(T(`TA 猜了 ${x.g}`));
                notify();
            }
            if (typeof saveData === 'function') saveData();
            return done();
        } catch (e) { return false; }
    };
    function notify() {
        if (!window.GameWindow || !GameWindow.isOpen(ID)) return;
        GameWindow.update(ID);
        GameWindow.setBadge(ID, true);
    }

    // ---------- 提示词 ----------
    window.bcPromptText = function (character) {
        try {
            const g = character && character.bcGame;
            if (!g || g.status !== 'playing') return '';
            const M = character.myName || '对方', Y = character.realName;
            const fmt = x => `${x.g}${x.told && x.a != null ? ' → ' + x.a + 'A' + x.b + 'B' : '（' + M + '还没告诉你结果）'}`;
            if (g.mode === 'user') {
                const list = g.guesses.filter(x => x.by === 'user').map((x, i) => `${i + 1}. ${x.g}`).join('；');
                if (!g.aiSecret) return `[1A2B进行中·你出题、${M}猜] 你还没想好答案：这次回复里想一个 4 位互不相同的数字（每位 0-9），单独发一条 [${Y}想好了数字：XXXX]（不显示），再自然回复。\n\n`;
                return `[1A2B进行中·你出题、${M}猜] 你的答案是 ${g.aiSecret}（保密，别给数字提示）。${M}每猜一个数字，你逐位核对后在聊天里如实告诉${M}几A几B（A=数字位置都对，B=数字对位置不对），可顺便调侃鼓励，并单独再发一条 [${Y}判定1A2B：XXXX=nAmB]（不显示，自动填进游戏窗口）。${M}猜过的：${list || '暂无'}。猜出 4A 就恭喜并结束。\n\n`;
            }
            const list = g.guesses.filter(x => x.by === 'ai').map((x, i) => `${i + 1}. ${fmt(x)}`).join('；');
            return `[1A2B进行中·${M}出题、你来猜] ${M}出了一个 4 位互不相同的数字（每位 0-9）。想猜时单独发一条 [${Y}猜数字：XXXX]（不显示，记在游戏窗口），再自然说一句话。每次最多猜一次，别重复，根据结果推理。你猜过的：${list || '暂无'}。\n\n`;
        } catch (e) { return ''; }
    };

    // ---------- 窗口内容 ----------
    let inputBuf = '', setup = false, seenN = 0, prevStatus = '', showResult = false;
    const LOCK = `<svg viewBox="0 0 24 24" width="1em" height="1em"><rect x="5" y="11" width="14" height="9.5" rx="2.6" fill="currentColor"/><path d="M8 11V8.2a4 4 0 0 1 8 0V11" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`;
    const PEN = `<svg viewBox="0 0 24 24" width="1em" height="1em"><path d="M4 20l1.1-4.3L15.9 4.9a1.6 1.6 0 0 1 2.2 0l1 1a1.6 1.6 0 0 1 0 2.2L8.3 18.9z" fill="currentColor"/></svg>`;
    function selHtml(v, field, idx) { return `<select class="bc-sel ${field}" data-f="${field}" data-i="${idx}">${v === '' ? `<option value="" disabled selected>${field.toUpperCase()}</option>` : ''}${[0, 1, 2, 3, 4].map(n => `<option value="${n}" ${v === n ? 'selected' : ''}>${n}${field.toUpperCase()}</option>`).join('')}</select>`; }
    function rows(chat, g) {
        if (!g.guesses.length) return '<div class="bc-list"><div class="bc-empty">还没有猜测<br><small>先猜一个 4 位数字吧</small></div></div>';
        const last = g.guesses.length - 1;
        return '<div class="bc-list">' + g.guesses.map((x, i) => {
            const set = x.a != null, isNew = i >= seenN && i === last;
            const tell = x.by === 'ai' ? (x.told ? '<span class="bc-btn sm off">已告诉</span>' : `<span class="bc-btn sm ${set ? '' : 'off'}" data-bc="tell" data-i="${i}">告知</span>`) : '';
            return `<div class="bc-row ${x.a === 4 ? 'win' : ''} ${isNew ? 'new' : ''}"><span class="bc-who">${x.by === 'ai' ? 'TA' : '我'}</span><span class="bc-ts">${Array.from(x.g).map((d, k) => `<i class="bc-t" style="--k:${k}">${d}</i>`).join('')}</span>${selHtml(x.a == null ? '' : x.a, 'a', i)}${selHtml(x.b == null ? '' : x.b, 'b', i)}${tell}</div>`;
        }).join('') + '</div>';
    }
    const inputHtml = (ph, btn) => `<div class="bc-in"><div class="bc-tw"><div class="bc-tiles">${[0, 1, 2, 3].map(k => `<i class="bc-t big ${inputBuf[k] ? 'on' : ''}">${inputBuf[k] || ''}</i>`).join('')}</div><input type="tel" inputmode="numeric" maxlength="4" id="bc-input" autocomplete="off" value="${inputBuf}" aria-label="${ph}"></div>${btn}</div>`;
    function resultHtml(chat, g) {
        const myWin = g.mode === 'user' && g.guesses.some(x => x.by === 'user' && x.a === 4);
        const aiWin = g.mode === 'ai' && g.guesses.some(x => x.by === 'ai' && x.a === 4);
        const ans = g.mode === 'user' ? g.aiSecret : g.mySecret;
        const n = g.guesses.filter(x => x.by === (g.mode === 'user' ? 'user' : 'ai')).length;
        const title = myWin ? '猜对了' : aiWin ? 'TA 猜对了' : '本局结束';
        const sub = myWin ? `你猜了 ${n} 次` : aiWin ? `TA 猜了 ${n} 次` : (ans ? '答案揭晓' : '');
        return `<div class="bc-result ${myWin || aiWin ? 'win' : ''}"><div class="bc-rt">${title}</div>${ans ? `<div class="bc-ts big">${Array.from(ans).map((d, k) => `<i class="bc-t big on pop" style="--k:${k}">${d}</i>`).join('')}</div>` : ''}<div class="bc-rs">${sub}</div></div>`;
    }
    function render(body) {
        css();
        const chat = getChat(); if (!chat) { body.innerHTML = '<div class="bc-sub">1A2B 目前只支持私聊</div>'; return; }
        // 旧版本留下的残缺存档会让窗口渲染报错变成空白：发现就清掉
        if (chat.bcGame && (!Array.isArray(chat.bcGame.guesses) || (chat.bcGame.mode !== 'user' && chat.bcGame.mode !== 'ai'))) { chat.bcGame = null; save(); }
        const g = game(chat), playing = g && g.status === 'playing';
        const justOver = g && g.status === 'over' && prevStatus === 'playing';
        prevStatus = g ? g.status : '';
        // 刚结束的这一局才显示结算；重新打开窗口 / 开始新一局后，开始页上不再留着上一局的记录
        if (justOver) showResult = true; else if (playing) showResult = false;
        let h = '';
        if (playing && g.mode === 'user') {
            h = `<div class="bc-note ${g.aiSecret ? 'ok' : ''}"><span class="bc-ni">${LOCK}</span><span>${g.aiSecret ? 'TA 想好数字了，开始猜吧！TA 会在聊天里告诉你结果，并自动填进下面的 A / B（填错了可以改）。' : '已通知 TA 想数字：回到聊天点「获取回复」，TA 想好后这里会提示。'}</span></div>
                ${(g.tips && g.tips.length) ? `<div class="bc-tips">${g.tips.map(t => `<b class="${t.has ? 'y' : 'n'}">数字里${t.has ? '有' : '没有'} ${t.d}</b>`).join('')}</div>` : ''}
                ${rows(chat, g)}
                ${inputHtml('输入 4 位数字', '<span class="bc-btn" data-bc="guess">猜</span>')}
                <div class="bc-link" data-bc="end">${g.aiSecret ? '不猜了，看答案' : '结束这局'}</div>`;
        } else if (playing) {
            h = `<div class="bc-note ok"><span class="bc-ni">${LOCK}</span><span>你出的数字：<b class="bc-mine">${g.mySecret || '（没填）'}</b>。回到聊天点「获取回复」，TA 会猜一次；核对好 A / B（填了数字会自动算好）后点「告知」。</span></div>
                ${rows(chat, g)}
                <div class="bc-link" data-bc="end">结束这局</div>`;
        } else if (setup) {
            h = `<div class="gx-hero"><div class="gx-stage" style="min-height:54px;font-size:38px;color:var(--ac)">${LOCK}</div><div class="gx-h1">出一道题</div><div class="gx-p">输入你想的 4 位不重复数字，只有你自己知道。填了的话，TA 猜的时候会自动帮你算好 A / B，核对后再告诉 TA；不填也行，自己判断。</div></div>
                ${inputHtml('你出的数字（可不填）', '<span class="bc-btn" data-bc="ai-go">开始</span>')}<div class="bc-link" data-bc="back">返回</div>`;
        } else {
            const over = showResult && g && g.status === 'over' && g.guesses.length;
            h = `${over ? resultHtml(chat, g) : `<div class="gx-hero"><div class="gx-stage"><div class="bc-demo"><span class="bc-ts big">${['1', '2', '3', '4'].map((d, k) => `<i class="bc-t big on dm" style="--k:${k}">${d}</i>`).join('')}</span><span class="bc-chips"><b class="a">1A</b><b class="b">2B</b></span></div></div><div class="gx-h1">1A2B 猜数字</div><div class="gx-p">猜出对方心里的 4 位数字（0-9，不能重复）</div></div>`}
                <div class="gx-rules"><div class="gx-rule" style="--d:0"><i style="background:linear-gradient(145deg,#a9d3bf,#cfe6da);box-shadow:0 3px 8px rgba(169,211,191,.3);color:#3f5a4e">A</i><div><b>数字和位置都对</b><span>猜中 4A 就赢啦</span></div></div><div class="gx-rule" style="--d:1"><i style="background:linear-gradient(145deg,#e6cf9c,#f1e3c0);box-shadow:0 3px 8px rgba(230,207,156,.3);color:#5e5330">B</i><div><b>数字对了，位置不对</b><span>没有系统裁判，由出题的人亲口告诉你结果</span></div></div></div>
                <div class="gx-opts"><div class="gx-opt" data-bc="mode-user" style="--d:0"><span class="oi">${LOCK}</span><div><b>我来猜</b><small>TA 想数字，我来猜</small></div><span class="go">›</span></div>
                <div class="gx-opt" data-bc="mode-ai" style="--d:1"><span class="oi">${PEN}</span><div><b>TA 来猜</b><small>我想数字，TA 来猜</small></div><span class="go">›</span></div></div>
                <div class="gx-note">点右上角的缩小按钮，可以边玩边聊</div>`;
        }
        const oldL = body.querySelector('.bc-list'); const keep = oldL && (oldL.scrollHeight - oldL.scrollTop - oldL.clientHeight > 30) ? oldL.scrollTop : -1;
        body.innerHTML = h;
        localize(body);
        const bl = body.querySelector('.bc-list'); if (bl) { const toEnd = () => { bl.scrollTop = keep >= 0 ? keep : bl.scrollHeight; }; toEnd(); requestAnimationFrame(toEnd); setTimeout(toEnd, 80); setTimeout(toEnd, 300); }
        seenN = playing ? g.guesses.length : 0;
                const inp = body.querySelector('#bc-input'), tw = body.querySelector('.bc-tw');
        const paint = () => { const tl = body.querySelectorAll('.bc-tw .bc-t'); const v = inp.value; tl.forEach((el, k) => { const had = el.classList.contains('on'); el.textContent = v[k] || ''; el.classList.toggle('on', !!v[k]); el.classList.toggle('cur', tw.classList.contains('focus') && k === Math.min(v.length, 3)); if (v[k] && !had) { el.classList.remove('tap'); void el.offsetWidth; el.classList.add('tap'); } }); };
        if (inp) {
            inp.addEventListener('input', () => { inp.value = inp.value.replace(/\D/g, '').slice(0, 4); if (playing) inputBuf = inp.value; else if (setup) inputBuf = inp.value; paint(); });
            inp.addEventListener('focus', () => { tw.classList.add('focus'); paint(); });
            inp.addEventListener('blur', () => { tw.classList.remove('focus'); paint(); });
        }
        if (!body.dataset.boundBc) {
            body.dataset.boundBc = '1';
            body.addEventListener('click', async e => {
                const t = e.target.closest('[data-bc]'); if (!t) return;
                const chat = getChat(); if (!chat) return;
                const a = t.dataset.bc, inp = body.querySelector('#bc-input');
                if (a === 'mode-user') { await start(chat, 'user', ''); }
                else if (a === 'mode-ai') { setup = true; inputBuf = ''; }
                else if (a === 'back') { setup = false; inputBuf = ''; }
                else if (a === 'ai-go') {
                    const v = inp ? inp.value : '';
                    if (v && !distinct(v)) { showToast('请输入 4 位互不相同的数字，或留空'); return; }
                    setup = false; inputBuf = ''; await start(chat, 'ai', v);
                }
                else if (a === 'guess') { const v = inp ? inp.value : ''; if (distinct(v)) inputBuf = ''; await userGuess(chat, v); }
                else if (a === 'tell') { const x = game(chat).guesses[+t.dataset.i]; if (!x || x.a == null) { showToast('先标好几A几B'); return; } await tellAi(chat, +t.dataset.i); }
                else if (a === 'end') {
                    if (!confirm('结束这局？')) return;
                    const g = game(chat);
                    await finish(chat, g.mode === 'user' ? `${me(chat)}不猜了，结束了这局 1A2B（你的答案是 ${g.aiSecret || '还没想'}）。游戏结束，可以自然回应。` : `${me(chat)}结束了这局 1A2B${g.mySecret ? '，' + me(chat) + '出的数字是 ' + g.mySecret : ''}。游戏结束，可以自然回应。`, '');
                }
                GameWindow.update(ID);
            });
            body.addEventListener('change', async e => {
                const s = e.target.closest('select[data-f]'); if (!s) return;
                const chat = getChat(); if (!chat) return;
                const i = +s.dataset.i, x = game(chat).guesses[i]; if (!x) return;
                const a = s.dataset.f === 'a' ? +s.value : (x.a == null ? 0 : x.a), b = s.dataset.f === 'b' ? +s.value : (x.b == null ? 0 : x.b);
                await mark(chat, i, a, b);
                GameWindow.update(ID);
            });
        }
    }

    window.openBullsCows = function () {
        const chat = getChat();
        if (!chat) { if (typeof showToast === 'function') showToast('1A2B 目前只支持私聊'); return; }
        setup = false; inputBuf = ''; seenN = 0; prevStatus = ''; showResult = false;
        GameWindow.open({ id: ID, chatId: currentChatId, title: '1A2B 猜数字', icon: ICON, render,
            hintInfo: { help: '对方在聊天里告诉你：他的数字里有 1 个什么数字', ease: '对方在聊天里告诉你：他的数字里有 2 个什么数字' },
            hint: (kind) => {
                const c = getChat(), g = c && c.bcGame; if (!g || g.status !== 'playing') return null;
                const M = c.myName || '对方';
                if (g.mode !== 'user') return { no: '这一局是对方在猜，用不上提示' };
                if (!g.aiSecret) return { no: '对方还没想好数字' };
                g.hintUsed = g.hintUsed || {};
                if (g.hintUsed[kind]) return { no: '这一局已经用过了' };
                g.tips = g.tips || [];
                const known = new Set(g.tips.map(t => t.d));
                const pool = g.aiSecret.split('').filter(d => !known.has(d));
                if (!pool.length) return { no: '没有更多可提示的了' };
                const want = kind === 'ease' ? 2 : 1, got = [];
                while (got.length < want && pool.length) got.push(pool.splice(Math.floor(Math.random() * pool.length), 1)[0]);
                got.forEach(d => g.tips.push({ d, has: true }));
                g.hintUsed[kind] = true; save();
                const mine = g.guesses.filter(x => x.by !== 'ai').length;
                return `当前是${M}在猜你想好的 4 位数字，你的数字是 ${g.aiSecret}，${M}已经猜了 ${mine} 次。给${M}的线索：数字里有 ${got.join('、')}（共 ${got.length} 个，不告诉位置）。系统也已把这条线索显示在${M}的窗口里。`;
            }, canClose: () => { const c = getChat(); return !(c && c.bcGame && c.bcGame.status === 'playing'); } });
    };
})();
