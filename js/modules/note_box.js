// 留言纸条：char 偶尔留下的一张“平时不太说出口的话”。入口在聊天拓展面板（私聊）。
// · char 通过一条隐藏指令留纸条：[名字留下纸条：内容|心情]（不显示在聊天里，不额外调用 API）；
//   一天最多一张，而且只有“幸运日”的提示词里才会提到这个功能，所以不会每天都有。
// · 点开入口 = 梦幻的开屏动画，纸条像飘在空中一样散落，点一张就展开来读。
// · 设置里可以选择“有新纸条时是否在聊天页上方通知”。不通知就当作小惊喜，久久进来看一次。
// 数据在角色身上：chat.notes=[{id,text,mood,ts,read,fav}]、chat.noteLastDay、chat.noteNotify(默认开)、chat.noteAiEnabled(默认开)
(function () {
    'use strict';
    const STYLE_ID = 'nb-style';
    const PLANE = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none" /><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m9.474 16l9.181 3.284a1.1 1.1 0 0 0 1.462-.887L21.99 4.239c.114-.862-.779-1.505-1.567-1.13L2.624 11.605c-.88.42-.814 1.69.106 2.017l2.44.868l1.33.467M13 17.26l-1.99 3.326c-.65.808-1.959.351-1.959-.683V17.24a2 2 0 0 1 .53-1.356l3.871-4.2" /></svg>`;
    const HEART = on => `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 32 32"><path d="M0 0h32v32H0z" fill="none" />${on ? '<path fill="currentColor" d="M22.45 6a5.47 5.47 0 0 1 3.91 1.64a5.7 5.7 0 0 1 0 8L16 26.13L5.64 15.64a5.7 5.7 0 0 1 0-8a5.48 5.48 0 0 1 7.82 0l2.54 2.6l2.53-2.58A5.44 5.44 0 0 1 22.45 6z" />' : ''}<path fill="currentColor" d="M22.45 6a5.47 5.47 0 0 1 3.91 1.64a5.7 5.7 0 0 1 0 8L16 26.13L5.64 15.64a5.7 5.7 0 0 1 0-8a5.48 5.48 0 0 1 7.82 0l2.54 2.6l2.53-2.58A5.44 5.44 0 0 1 22.45 6m0-2a7.47 7.47 0 0 0-5.34 2.24L16 7.36l-1.11-1.12a7.49 7.49 0 0 0-10.68 0a7.72 7.72 0 0 0 0 10.82L16 29l11.79-11.94a7.72 7.72 0 0 0 0-10.82A7.5 7.5 0 0 0 22.45 4" /></svg>`;
    const COLORS = ['#fff0f3', '#fff6dc', '#e6f3ff', '#f0eaff', '#e8f8ec', '#ffeaf6', '#fff0e2'];
    const CMD_RE = /\[([^\[\]：:]{1,40}?)(?:留下了?|留了|写下了?|寫下了?|留言)(?:一[张張])?[纸紙][条條][：:]\s*([^\[\]]{1,300}?)\s*\]/;
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const pad = n => String(n).padStart(2, '0');
    const dayKey = (t) => { const d = new Date(t || Date.now()); return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`; };
    const getChat = () => (typeof currentChatId === 'undefined' || currentChatType !== 'private') ? null : (db.characters || []).find(c => c.id === currentChatId);
    const nameOf = c => c.remarkName || c.realName || 'TA';
    const hash = str => { let h = 2166136261; for (const ch of String(str)) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
    const rnd = (seed, k) => { let x = (seed + k * 2654435761) >>> 0; x ^= x << 13; x >>>= 0; x ^= x >>> 17; x ^= x << 5; x >>>= 0; return (x % 10000) / 10000; };
    const notes = c => { if (!Array.isArray(c.notes)) c.notes = []; return c.notes; };
    const unread = c => notes(c).filter(n => !n.read);

    // ---------- AI 指令 / 提示词 ----------
    window.noteHandleAiItem = function (chat, text, chatId, chatType, item) {
        try {
            if (chatType !== 'private') return false;
            const raw = String(text || '');
            const m = raw.match(CMD_RE); if (!m) return false;
            const rest = raw.replace(CMD_RE, '').trim();
            if (chat.noteAiEnabled !== false && chat.noteLastDay !== dayKey()) {
                let body = m[2].trim(), mood = '';
                const k = Math.max(body.lastIndexOf('|'), body.lastIndexOf('｜'));
                if (k > 0 && body.length - k - 1 <= 8) { mood = body.slice(k + 1).trim(); body = body.slice(0, k).trim(); }
                body = body.slice(0, 120);
                if (body) {
                    const n = { id: 'nt_' + Date.now() + Math.random().toString(36).slice(2, 5), text: body, mood, ts: Date.now(), read: false };
                    notes(chat).unshift(n);
                    chat.noteLastDay = dayKey();
                    const t = `[system: ${nameOf(chat)}悄悄留下了一张纸条：${body}${mood ? '（' + mood + '）' : ''}]`;
                    chat.history.push({ id: `msg_${Date.now()}_${Math.random()}`, role: 'assistant', content: t, parts: [{ type: 'text', text: t }], timestamp: Date.now() });
                    if (typeof saveData === 'function') saveData();
                    refreshUi();
                }
            }
            if (rest && item && typeof item === 'object') { item.content = rest; return false; }
            return true;
        } catch (e) { return false; }
    };
    window.notePromptText = function (character) {
        try {
            if (!character || character.noteAiEnabled === false) return '';
            const today = dayKey();
            if (character.noteLastDay === today) return '';
            const chance = (typeof character.noteChance === 'number') ? Math.min(Math.max(character.noteChance, 0), 100) : 45;
            if (hash(character.id + today) % 100 >= chance) return ''; // 不是每天都有机会（频率可在纸条设置里自定义）
            const M = character.myName || '对方', Y = character.realName;
            return `[纸条] 偶尔可给${M}偷偷留一张小纸条，写一句平时说不出口的心里话（情绪不限正负）；今天还没留过，有感觉才留。单独一条消息：[${Y}留下纸条：内容|心情]，内容60字内、第一人称、不重复刚说过的话，心情2-4字。不显示在聊天里，${M}会自己发现，除非对方问起，别主动提。\n\n`;
        } catch (e) { return ''; }
    };

    // ---------- 样式 ----------
    function css() {
        if (document.getElementById(STYLE_ID)) return;
        const s = document.createElement('style'); s.id = STYLE_ID;
        s.textContent = `
        #nb-overlay{--nb-font:inherit;position:fixed;inset:0;z-index:9100;display:none;overflow:hidden;background:linear-gradient(160deg,#fdeef5 0%,#eef0ff 48%,#e6f6f3 100%);color:#5a5266;}
        #nb-overlay.show{display:block;animation:nb-fade .5s ease both;}
        @keyframes nb-fade{from{opacity:0}to{opacity:1}}
        #nb-overlay .nb-orb{position:absolute;border-radius:50%;filter:blur(38px);opacity:.55;animation:nb-drift 14s ease-in-out infinite alternate;pointer-events:none;}
        @keyframes nb-drift{from{transform:translate(0,0) scale(1)}to{transform:translate(40px,-30px) scale(1.18)}}
        #nb-overlay .nb-spark{position:absolute;width:5px;height:5px;border-radius:50%;background:#fff;box-shadow:0 0 8px 2px rgba(255,255,255,.9);animation:nb-tw 3.2s ease-in-out infinite;pointer-events:none;}
        @keyframes nb-tw{0%,100%{opacity:.15;transform:scale(.6)}50%{opacity:1;transform:scale(1.2)}}
        #nb-overlay .nb-head{position:absolute;top:0;left:0;right:0;display:flex;align-items:center;gap:8px;padding:calc(env(safe-area-inset-top,0px) + 12px) 14px 8px;z-index:5;opacity:0;transition:opacity .6s;}
        #nb-overlay.scene .nb-head{opacity:1;}
        #nb-overlay .nb-hb{width:34px;height:34px;display:flex;align-items:center;justify-content:center;font-size:22px;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;}
        #nb-overlay .nb-ttl{flex:1;font-size:16px;font-weight:600;letter-spacing:2px;text-align:center;}
        #nb-overlay .nb-intro{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;z-index:6;transition:opacity .7s;}
        #nb-overlay .nb-intro.out{opacity:0;pointer-events:none;}
        #nb-overlay .nb-plane{font-size:64px;color:#e58ab0;animation:nb-fly 2.1s cubic-bezier(.3,.7,.3,1) both;filter:drop-shadow(0 6px 10px rgba(229,138,176,.4));}
        @keyframes nb-fly{0%{transform:translate(-130px,90px) rotate(-18deg) scale(.5);opacity:0}30%{opacity:1}60%{transform:translate(0,0) rotate(-4deg) scale(1)}100%{transform:translate(30px,-8px) rotate(6deg) scale(1);opacity:1}}
        #nb-overlay .nb-introt{font-size:22px;letter-spacing:8px;animation:nb-up 1.2s .5s ease both;}
        #nb-overlay .nb-intros{font-size:12px;color:#9a90a8;letter-spacing:2px;animation:nb-up 1.2s .9s ease both;}
        @keyframes nb-up{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:none}}
        #nb-overlay .nb-scroll{visibility:hidden;position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;padding-top:calc(env(safe-area-inset-top,0px) + 56px);}
        #nb-overlay .nb-field{position:relative;width:100%;}
        #nb-overlay .nb-note{position:absolute;}
        #nb-overlay.scene .nb-scroll{visibility:visible;}
        #nb-overlay.scene .nb-note{animation:nb-in .9s cubic-bezier(.2,.9,.3,1.15) backwards;}
        @keyframes nb-in{from{opacity:0;transform:translate(var(--fx),var(--fy)) scale(.4) rotate(var(--fr))}}
        #nb-overlay .nb-paper{font-family:var(--nb-hand) !important;position:relative;box-sizing:border-box;border-radius:6px 6px 8px 6px;padding:12px 11px 10px;font-size:12px;line-height:1.5;color:#6a6072;cursor:pointer;box-shadow:0 6px 16px rgba(120,100,140,.18),0 1px 0 rgba(255,255,255,.8) inset;transform:rotate(var(--r));animation:nb-float var(--dur) ease-in-out var(--dl) infinite;-webkit-tap-highlight-color:transparent;}
        @keyframes nb-float{0%,100%{transform:translate(0,0) rotate(var(--r))}50%{transform:translate(var(--dx),var(--dy)) rotate(calc(var(--r) + var(--dr)))}}
        #nb-overlay .nb-paper::before{content:'';position:absolute;top:-6px;left:50%;width:34px;height:12px;margin-left:-17px;background:rgba(255,255,255,.7);border-radius:2px;box-shadow:0 1px 3px rgba(0,0,0,.08);transform:rotate(-3deg);}
        #nb-overlay .nb-paper .nb-pm{font-size:10px;color:#b49bb8;margin-bottom:3px;}
        #nb-overlay .nb-paper .nb-pt{overflow:hidden;display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;word-break:break-all;}
        #nb-overlay .nb-pf{position:absolute;right:7px;bottom:5px;font-size:14px;line-height:1;display:flex;color:#f08aa8;}
        #nb-overlay .nb-paper.new .nb-pt{letter-spacing:2px;font-size:11px;color:#d98bb0;text-align:center;padding:6px 0 4px;}
        #nb-overlay .nb-empty{font-family:var(--nb-hand) !important;position:absolute;left:0;right:0;top:36%;text-align:center;font-size:13px;color:#9a90a8;line-height:2;opacity:0;transition:opacity 1s .4s;}
        #nb-overlay.scene .nb-empty{opacity:1;}
        #nb-overlay .nb-empty .nb-eplane{font-size:42px;color:#e8b4cc;display:block;animation:nb-float2 4s ease-in-out infinite;}
        @keyframes nb-float2{0%,100%{transform:translateY(0) rotate(-4deg)}50%{transform:translateY(-10px) rotate(4deg)}}
        #nb-overlay .nb-read{position:absolute;inset:0;z-index:8;background:rgba(80,60,100,.28);backdrop-filter:blur(3px);display:none;align-items:center;justify-content:center;padding:26px;}
        #nb-overlay .nb-read.show{display:flex;animation:nb-fade .3s ease both;}
        #nb-overlay .nb-card{position:relative;width:100%;max-width:330px;box-sizing:border-box;border-radius:8px;padding:30px 24px 18px;background:#fffdf8;box-shadow:0 18px 50px rgba(80,50,100,.3);transform-origin:50% 0;animation:nb-unfold .55s cubic-bezier(.2,.9,.3,1.1) both;}
        @keyframes nb-unfold{from{opacity:0;transform:perspective(600px) rotateX(-70deg) scale(.7)}to{opacity:1;transform:none}}
        #nb-overlay .nb-card::before{content:'';position:absolute;top:-9px;left:50%;width:56px;height:18px;margin-left:-28px;background:rgba(255,200,220,.75);border-radius:3px;transform:rotate(-2deg);}
        #nb-overlay .nb-ctext{font-family:var(--nb-hand) !important;font-size:17px;line-height:28px;color:#5d5266;white-space:pre-wrap;word-break:break-all;min-height:84px;background:repeating-linear-gradient(transparent 0 27px,rgba(200,170,190,.3) 27px 28px);}
        #nb-overlay .nb-cmeta{display:flex;align-items:center;justify-content:space-between;margin-top:14px;font-size:11px;color:#b3a5b9;}
        #nb-overlay .nb-cmood{background:#fde4ee;color:#d27ba0;border-radius:10px;padding:2px 9px;}
        #nb-overlay .nb-card{max-height:82vh;overflow-y:auto;-webkit-overflow-scrolling:touch;}
        #nb-overlay .nb-lined{background:repeating-linear-gradient(transparent 0 27px,rgba(200,170,190,.3) 27px 28px);}
        #nb-overlay .nb-lined .nb-ctext{background:none;}
        #nb-overlay .nb-rps{display:flex;flex-direction:column;}
        #nb-overlay .nb-rp{font-family:var(--nb-hand) !important;text-align:right;font-size:16px;line-height:28px;color:#b95f86;word-break:break-all;white-space:pre-wrap;padding-left:36px;position:relative;animation:nb-rpin .5s ease backwards;}
        #nb-overlay .nb-rp span{display:inline-block;transform:rotate(-1deg);transform-origin:100% 50%;}
        #nb-overlay .nb-rp{-webkit-touch-callout:none;user-select:none;-webkit-user-select:none;}
        @keyframes nb-rpin{from{opacity:0;transform:translateY(6px)}}
        #nb-overlay .nb-rin{display:flex;gap:10px;align-items:center;margin-top:12px;}
        #nb-overlay .nb-rin input{font-family:var(--nb-hand) !important;flex:1;min-width:0;border:0;border-bottom:1px dashed #dcc8d4;border-radius:0;padding:5px 2px;font-size:15px;background:transparent;outline:none;color:#b95f86;}
        #nb-overlay .nb-rin input::placeholder{color:#ccbac6;}
        #nb-overlay .nb-rin span{flex:none;padding:3px 4px;font-size:13px;color:#c0628f;cursor:pointer;user-select:none;-webkit-user-select:none;letter-spacing:1px;}
        #nb-overlay .nb-cbtns{display:flex;gap:10px;margin-top:14px;}
        #nb-overlay .nb-cbtn{flex:1;text-align:center;padding:8px 0;border-radius:12px;background:#f4eef6;color:#7d6f86;font-size:13px;cursor:pointer;user-select:none;-webkit-user-select:none;}
        #nb-overlay .nb-cbtn.favb{flex:none;padding:8px 16px;font-size:16px;line-height:1;display:flex;align-items:center;color:#b9a9c0;}
        #nb-overlay .nb-cbtn.favb.on{color:#f06b95;background:#ffe9f1;}
        #nb-overlay .nb-cbtn.del{flex:none;padding:8px 14px;background:#fff;color:#d98;border:1px solid #f1dede;}
        #nb-overlay .nb-set{position:absolute;inset:0;z-index:9;background:rgba(80,60,100,.28);display:none;align-items:flex-end;justify-content:center;}
        #nb-overlay .nb-set.show{display:flex;animation:nb-fade .25s ease both;}
        #nb-overlay .nb-sheet{width:100%;max-width:420px;box-sizing:border-box;background:#fff;border-radius:18px 18px 0 0;padding:16px 18px calc(env(safe-area-inset-bottom,0px) + 18px);}
        #nb-overlay .nb-sheet h4{margin:0 0 6px;font-size:15px;color:#555;}
        #nb-overlay .nb-row{display:flex;align-items:center;justify-content:space-between;gap:10px;padding:10px 0;border-bottom:1px solid #f4f4f4;font-size:14px;color:#444;}
        #nb-overlay .nb-row small{display:block;font-size:11px;color:#aaa;margin-top:2px;line-height:1.5;}
        #nb-banner{position:fixed;top:calc(max(env(safe-area-inset-top,0px),44px) + 10px);left:50%;transform:translate(-50%,-190%) scale(.8);opacity:0;z-index:99990;padding:0;border-radius:20px;cursor:pointer;max-width:86vw;transition:transform .7s cubic-bezier(.2,1.2,.3,1),opacity .4s;-webkit-tap-highlight-color:transparent;}
        #nb-banner.show{transform:translate(-50%,0) scale(1);opacity:1;}
        #nb-banner .nb-bin{display:flex;align-items:center;gap:7px;padding:7px 13px 7px 11px;border-radius:20px;background:linear-gradient(120deg,rgba(255,255,255,.96),rgba(255,240,247,.96));border:1px solid rgba(255,182,212,.7);font-size:11.5px;letter-spacing:1px;color:#8a6a82;white-space:nowrap;backdrop-filter:blur(8px);-webkit-backdrop-filter:blur(8px);animation:nb-bob 3.4s ease-in-out infinite,nb-glow 2.6s ease-in-out infinite;}
        @keyframes nb-bob{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
        @keyframes nb-glow{0%,100%{box-shadow:0 4px 16px rgba(229,138,176,.25)}50%{box-shadow:0 6px 24px rgba(229,138,176,.5)}}
        #nb-banner .nb-bi{font-size:14px;color:#e58ab0;display:flex;animation:nb-wig 2.2s ease-in-out infinite;}
        @keyframes nb-wig{0%,100%{transform:translate(0,0) rotate(0)}30%{transform:translate(2px,-2px) rotate(10deg)}60%{transform:translate(-1px,1px) rotate(-6deg)}}
        #nb-banner .nb-bs{color:#f3a6c4;font-size:9px;animation:nb-tw 1.8s ease-in-out infinite;}
        #nb-banner .nb-bx{color:#cdbfc9;padding-left:4px;font-size:11px;}
        #note-btn .nb-dot{position:absolute;top:6px;right:6px;width:9px;height:9px;border-radius:50%;background:#ff6b8b;box-shadow:0 0 0 2px #fff;}
        #note-btn .expansion-item-icon{position:relative;}`;
        document.head.appendChild(s);
    }

    // ---------- 窗口 ----------
    let ov = null, introTimer = null, curId = null, favOnly = false, openedAt = 0;
    function build() {
        css();
        if (ov) return;
        document.body.insertAdjacentHTML('beforeend', `<div id="nb-overlay">
            <i class="nb-orb" style="width:240px;height:240px;left:-60px;top:6%;background:#ffc9de;"></i>
            <i class="nb-orb" style="width:280px;height:280px;right:-90px;top:38%;background:#cfd8ff;animation-delay:-5s;"></i>
            <i class="nb-orb" style="width:220px;height:220px;left:18%;bottom:-70px;background:#c4efe4;animation-delay:-9s;"></i>
            <div class="nb-sparks"></div>
            <div class="nb-head"><span class="nb-hb" data-nb="close"><svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none" /><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m11 5l-7 7l7 7m-7-7h16" /></svg></span><span class="nb-ttl"></span><span class="nb-hb" data-nb="fav">${HEART(false)}</span><span class="nb-hb" data-nb="set"><svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 1024 1024"><path d="M0 0h1024v1024H0z" fill="none" /><path fill="currentColor" d="M600.7 64a32 32 0 0 1 30.5 22.2l35.2 109.4a348 348 0 0 1 42.4 24.5l112.4-24.2a32 32 0 0 1 34.4 15.4l88.7 153.5a32 32 0 0 1-4 37.5l-77.1 85.1a357 357 0 0 1 0 49l77 85.3a32 32 0 0 1 4.1 37.5l-88.7 153.6a32 32 0 0 1-34.4 15.3l-112.4-24.2q-20.2 13.6-42.4 24.5l-35.2 109.4a32 32 0 0 1-30.5 22.2H423.3a32 32 0 0 1-30.5-22.2l-35.1-109.3a352 352 0 0 1-42.6-24.7l-112.3 24.3a32 32 0 0 1-34.4-15.4L79.7 659.2a32 32 0 0 1 4-37.5l77.1-85.3a357 357 0 0 1 0-48.8l-77-85.3a32 32 0 0 1-4.1-37.5l88.7-153.6a32 32 0 0 1 34.4-15.3l112.3 24.3a355 355 0 0 1 42.6-24.7l35.2-109.3A32 32 0 0 1 423.2 64zm-23.4 64H446.7l-36.3 113l-24.5 12a294 294 0 0 0-34.9 20.2l-22.6 15.3l-116.2-25l-65.3 113l79.7 88.3l-2 27.1a293 293 0 0 0 0 40.2l2 27.1l-79.8 88.2L212 760.6l116.2-25l22.7 15.2a294 294 0 0 0 34.8 20.1l24.5 12L446.7 896h130.7L614 782.8l24.4-11.9a288 288 0 0 0 34.8-20l22.6-15.3l116.3 25l65.2-113.2l-79.7-88.2l2-27.1a293 293 0 0 0 0-40.3l-2-27.1l79.8-88.1L812 263.4l-116.3 25l-22.6-15.2a288 288 0 0 0-34.8-20.1L614 241zM512 320a192 192 0 1 1 0 384a192 192 0 0 1 0-384m0 64a128 128 0 1 0 0 256a128 128 0 0 0 0-256" /></svg></span></div>
            <div class="nb-scroll"><div class="nb-field"></div></div>
            <div class="nb-empty"><span class="nb-eplane">${PLANE}</span><span class="nb-etext">还没有纸条<br>TA 想说的时候，会悄悄留在这里</span></div>
            <div class="nb-intro"><div class="nb-plane">${PLANE}</div><div class="nb-introt">留言纸条</div><div class="nb-intros"></div></div>
            <div class="nb-read"><div class="nb-card"></div></div>
            <div class="nb-set"><div class="nb-sheet"></div></div>
        </div>
        <div id="nb-banner"><div class="nb-bin"><span class="nb-bi">${PLANE}</span><span class="nb-bt"></span><span class="nb-bs">✦</span><span class="nb-bx" data-x="1">✕</span></div></div>`);
        ov = document.getElementById('nb-overlay');
        const sp = ov.querySelector('.nb-sparks');
        for (let i = 0; i < 18; i++) sp.insertAdjacentHTML('beforeend', `<i class="nb-spark" style="left:${(Math.random() * 96 + 2).toFixed(1)}%;top:${(Math.random() * 96 + 2).toFixed(1)}%;animation-delay:${(Math.random() * 3).toFixed(2)}s;animation-duration:${(2.4 + Math.random() * 2.4).toFixed(2)}s;"></i>`);
        let lpT = null;
        const lpStop = () => { if (lpT) { clearTimeout(lpT); lpT = null; } };
        ov.addEventListener('pointerdown', e => {
            const r = e.target.closest('.nb-rp'); if (!r) return;
            lpStop();
            lpT = setTimeout(() => { lpT = null; if (confirm('删除这条留言？')) delReply(r.dataset.rid); }, 550);
        });
        ['pointerup', 'pointercancel', 'pointermove', 'pointerleave'].forEach(t => ov.addEventListener(t, lpStop));
        ov.addEventListener('contextmenu', e => { if (e.target.closest('.nb-rp')) e.preventDefault(); });
        ov.addEventListener('click', e => {
            const intro = e.target.closest('.nb-intro'); if (intro) { if (Date.now() - openedAt > 900) skipIntro(); return; }   // 刚打开的瞬间忽略点击（从通知点进来时，同一次点击不要把开屏动画跳掉）
            const a = e.target.closest('[data-nb]');
            if (a) {
                const v = a.dataset.nb;
                if (v === 'close') close();
                else if (v === 'set') openSet();
                else if (v === 'fav') { favOnly = !favOnly; paintFav(); layoutNoAnim(); ov.querySelector('.nb-scroll').scrollTop = 0; }
                else if (v === 'card-fav') toggleFav();
                else if (v === 'rsend') sendReply();
                else if (v === 'unread-off') { }
                else if (v === 'card-close') closeCard();
                else if (v === 'card-del') delNote();
                return;
            }
            const paper = e.target.closest('.nb-note');
            if (paper) { openCard(paper.dataset.id); return; }
            if (e.target.classList.contains('nb-read')) closeCard();
            if (e.target.classList.contains('nb-set')) e.target.classList.remove('show');
        });
        ov.addEventListener('input', e => { if (e.target.id === 'nb-chance') { const v = ov.querySelector('#nb-chance-v'); if (v) v.textContent = e.target.value + '%'; } });
        ov.addEventListener('change', e => {
            const c = getChat(); if (!c) return;
            if (e.target.id === 'nb-sw-notify') { c.noteNotify = e.target.checked; saveData(); refreshUi(); }
            if (e.target.id === 'nb-sw-ai') { c.noteAiEnabled = e.target.checked; saveData(); }
            if (e.target.id === 'nb-chance') { c.noteChance = +e.target.value; saveData(); }
            if (e.target.id === 'nb-font') { c.noteFont = e.target.value; saveData(); applyFont(); }
        });
    }
    function skipIntro() { clearTimeout(introTimer); if (!ov) return; ov.querySelector('.nb-intro').classList.add('out'); ov.classList.add('scene'); }
    function layout() {
        const c = getChat(); if (!c || !ov) return;
        const field = ov.querySelector('.nb-field'), list = favOnly ? notes(c).filter(n => n.fav) : notes(c);
        const W = ov.clientWidth || 360, cell = W / 2, ROW = 158;
        field.style.height = (Math.max(1, Math.ceil(list.length / 2)) * ROW + 90) + 'px';
        const em = ov.querySelector('.nb-empty'); em.style.display = list.length ? 'none' : '';
        em.querySelector('.nb-etext').innerHTML = favOnly ? '还没有收藏的纸条<br>读到喜欢的，点纸条里的爱心收藏起来' : '还没有纸条<br>TA 想说的时候，会悄悄留在这里';
        field.innerHTML = list.map((n, i) => {
            const h = hash(n.id), w = 116 + Math.floor(rnd(h, 1) * 30), col = i % 2, row = Math.floor(i / 2);
            const slack = Math.max(0, cell - w) / 2;
            let x = col * cell + slack + (rnd(h, 2) - .5) * (slack * 1.6 + 26);
            x = Math.min(Math.max(6, x), W - w - 6);
            const y = row * ROW + 16 + (rnd(h, 3) - .5) * 40 + (col ? 26 : 0);
            const r = ((rnd(h, 4) - .5) * 28).toFixed(1);
            const fx = ((rnd(h, 5) - .5) * 360).toFixed(0) + 'px', fy = ((rnd(h, 6) - .2) * 420).toFixed(0) + 'px', fr = ((rnd(h, 7) - .5) * 140).toFixed(0) + 'deg';
            const col2 = COLORS[h % COLORS.length];
            const preview = n.read ? esc(n.text) : '✦ 新纸条 ✦';
            return `<div class="nb-note" data-id="${esc(n.id)}" style="left:${x.toFixed(0)}px;top:${y.toFixed(0)}px;width:${w}px;animation-delay:${i * 110 + 100}ms;--fx:${fx};--fy:${fy};--fr:${fr};">
                <div class="nb-paper ${n.read ? '' : 'new'}" style="background:${col2};--r:${r}deg;--dx:${((rnd(h, 8) - .5) * 14).toFixed(1)}px;--dy:${((rnd(h, 9) - .5) * 18).toFixed(1)}px;--dr:${((rnd(h, 10) - .5) * 6).toFixed(1)}deg;--dur:${(4.5 + rnd(h, 11) * 3.5).toFixed(1)}s;--dl:-${(rnd(h, 12) * 5).toFixed(1)}s;">
                    ${n.mood && n.read ? `<div class="nb-pm">${esc(n.mood)}</div>` : ''}<div class="nb-pt">${preview}</div>${n.fav ? `<span class="nb-pf">${HEART(true)}</span>` : ''}</div></div>`;
        }).join('');
    }
    function fmt(ts) { const d = new Date(ts); return `${d.getMonth() + 1}月${d.getDate()}日 ${pad(d.getHours())}:${pad(d.getMinutes())}`; }
    function openCard(id, keepAnim) {
        const c = getChat(); if (!c) return;
        const n = notes(c).find(x => x.id === id); if (!n) return;
        curId = id;
        ov.querySelector('.nb-card').innerHTML = `<div class="nb-lined"><div class="nb-ctext">${esc(n.text)}</div><div class="nb-rps">${(n.replies || []).map(x => `<div class="nb-rp" data-rid="${esc(x.id)}"><span>${esc(x.text)}</span></div>`).join('')}</div></div>
            <div class="nb-cmeta"><span>${esc(nameOf(c))} · ${fmt(n.ts)}</span>${n.mood ? `<span class="nb-cmood">${esc(n.mood)}</span>` : '<span></span>'}</div>
            <div class="nb-rin"><input id="nb-rin" type="text" maxlength="100" placeholder="回一句…"><span data-nb="rsend">寄回</span></div>
            <div class="nb-cbtns"><span class="nb-cbtn" data-nb="card-close">收起</span><span class="nb-cbtn favb ${n.fav ? 'on' : ''}" data-nb="card-fav">${HEART(!!n.fav)}</span><span class="nb-cbtn del" data-nb="card-del">撕掉</span></div>`;
        const rd = ov.querySelector('.nb-read'); if (!keepAnim) { rd.classList.remove('show'); void rd.offsetWidth; } rd.classList.add('show');
        if (!n.read) { n.read = true; saveData(); refreshUi(); }
    }
    function closeCard() { ov.querySelector('.nb-read').classList.remove('show'); curId = null; const keep = ov.querySelector('.nb-scroll').scrollTop; layoutNoAnim(); ov.querySelector('.nb-scroll').scrollTop = keep; }
    function layoutNoAnim() { ov.classList.remove('scene'); layout(); void ov.offsetWidth; ov.querySelectorAll('.nb-note').forEach(el => { el.style.animation = 'none'; }); ov.classList.add('scene'); ov.querySelectorAll('.nb-note').forEach(el => { el.style.animation = 'none'; }); }
    function snippet(t) { t = String(t || '').replace(/\s+/g, ' '); return t.length > 24 ? t.slice(0, 24) + '…' : t; }
    function sendReply() {
        const c = getChat(); if (!c || !curId) return;
        const n = notes(c).find(x => x.id === curId); if (!n) return;
        const inp = ov.querySelector('#nb-rin'); const text = (inp && inp.value || '').trim(); if (!text) return;
        (n.replies = n.replies || []).push({ id: 'rp_' + Date.now() + Math.random().toString(36).slice(2, 4), text: text.slice(0, 100), ts: Date.now() });
        // 悄悄告诉 TA：下次聊天时它就知道你在纸条上留言了（不额外调用 API）
        const me = c.myName || '我', t = `[system: ${me}在你留下的纸条「${snippet(n.text)}」下面留言：${text.slice(0, 100)}。这是纸条上的留言，之后聊天时可以自然地回应，不必刻意。]`, now = Date.now();
        if (!Array.isArray(c.history)) c.history = [];
        c.history.push({ id: `msg_context_${now}_${Math.random().toString(36).slice(2, 5)}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now });
        saveData(); const id = curId; openCard(id, true);
        if (typeof showToast === 'function') showToast('已留言');
    }
    function delReply(rid) {
        const c = getChat(); if (!c || !curId) return;
        const n = notes(c).find(x => x.id === curId); if (!n) return;
        n.replies = (n.replies || []).filter(x => x.id !== rid); saveData(); openCard(curId, true);
    }
    function toggleFav() {
        const c = getChat(); if (!c || !curId) return;
        const n = notes(c).find(x => x.id === curId); if (!n) return;
        n.fav = !n.fav; saveData();
        const b = ov.querySelector('.nb-cbtn.favb'); if (b) { b.classList.toggle('on', n.fav); b.innerHTML = HEART(n.fav); }
        if (typeof showToast === 'function') showToast(n.fav ? '已收藏' : '已取消收藏');
    }
    function paintFav() {
        const b = ov.querySelector('[data-nb=fav]'); if (!b) return;
        b.innerHTML = HEART(favOnly); b.style.color = favOnly ? '#f06b95' : '';
    }
    function delNote() {
        const c = getChat(); if (!c || !curId) return;
        if (!confirm('撕掉这张纸条？撕掉就找不回来了。')) return;
        c.notes = notes(c).filter(x => x.id !== curId); saveData(); refreshUi(); closeCard();
    }
    const chanceOf = c => (typeof c.noteChance === 'number') ? Math.min(Math.max(Math.round(c.noteChance), 0), 100) : 45;
    // 字体：和全局共用同一批字体预设（db.fontPresets），这里选了就优先于全局，只作用于纸条
    const KAITI = '"Kaiti SC","STKaiti","KaiTi","BiauKai",serif';
    const fontLoaded = new Set();
    function fontStack(c) {
        const name = c && c.noteFont;
        if (name) {
            const p = (db.fontPresets || []).find(x => x.name === name);
            if (p) {
                if (p.isCustom && p.fontFamily) {
                    // 本地上传的字体：确保已经注册到页面里
                    if (!fontLoaded.has(p.id) && typeof injectCustomFont === 'function') { fontLoaded.add(p.id); Promise.resolve(injectCustomFont(p)).then(() => applyFont()).catch(() => { }); }
                    return `'${String(p.fontFamily).replace(/'/g, '')}', ${KAITI}`;
                }
                if (p.url) {
                    const fam = 'NbFont_' + hash(p.url).toString(36);
                    if (!fontLoaded.has(fam)) {
                        fontLoaded.add(fam);
                        let st = document.getElementById('nb-font-style');
                        if (!st) { st = document.createElement('style'); st.id = 'nb-font-style'; document.head.appendChild(st); }
                        st.textContent += `@font-face{font-family:'${fam}';src:url('${String(p.url).replace(/'/g, '%27')}');font-display:swap;}\n`;
                        try { const ff = new FontFace(fam, `url("${String(p.url).replace(/"/g, '%22')}")`); ff.load().then(f => { document.fonts.add(f); applyFont(); }).catch(() => { }); } catch (e) { }
                    }
                    return `'${fam}', ${KAITI}`;
                }
            }
        }
        return db.fontUrl ? 'var(--font-family)' : KAITI; // 跟随全局：全局设了字体就用全局的，没设就用默认的手写感楷体
    }
    function applyFont() { const c = getChat(); if (ov && c) { ov.style.setProperty('--nb-hand', fontStack(c)); const pv = ov.querySelector('#nb-font-pv'); if (pv) pv.style.fontFamily = fontStack(c); } }
    function openSet() {
        const c = getChat(); if (!c) return;
        const sh = ov.querySelector('.nb-sheet');
        sh.innerHTML = `<h4>纸条设置</h4>
            <div class="nb-row"><div>有新纸条时在聊天页通知<small>开启后，纸条一出现，聊天页上方会弹出小通知，点一下直接进来。关闭就当作小惊喜，想起来再进来看。</small></div><label class="kkt-switch"><input type="checkbox" id="nb-sw-notify" ${c.noteNotify === false ? '' : 'checked'}><span class="kkt-slider"></span></label></div>
            <div class="nb-row" style="flex-direction:column;align-items:stretch;gap:6px;"><div style="display:flex;justify-content:space-between;align-items:center;">留纸条的频率<span id="nb-chance-v" style="color:#d27ba0;font-weight:600;">${chanceOf(c)}%</span></div>
                <input type="range" id="nb-chance" min="0" max="100" step="5" value="${chanceOf(c)}" style="width:100%;accent-color:#e58ab0;"><small>每天有这么大的机会让 TA 想起留纸条这件事（想不想留最终由 TA 决定，每天最多一张）。100% = 每天都有机会，0% = 不留。</small></div>
            <div class="nb-row"><div>纸条字体<small>和全局字体设置共用同一批预设。这里选了会优先于全局，只作用于纸条。</small></div><select id="nb-font" style="border:1px solid #eee;border-radius:8px;padding:5px 6px;font-size:13px;max-width:130px;background:#fff;"><option value="">跟随全局</option>${(db.fontPresets || []).map(p => `<option value="${esc(p.name)}" ${c.noteFont === p.name ? 'selected' : ''}>${esc(p.name)}</option>`).join('')}</select></div>
            <div id="nb-font-pv" style="font-family:var(--nb-hand) !important;font-size:16px;line-height:1.7;color:#6d5a73;padding:8px 2px 10px;border-bottom:1px solid #f3eef0;">这是纸条上的字，今天也有想你 ✿ Aa 123</div>
            <div class="nb-row" style="border:0;"><div>让 ${esc(nameOf(c))} 留纸条<small>一天最多一张，也不一定每天都有。关闭后 TA 不会再留。</small></div><label class="kkt-switch"><input type="checkbox" id="nb-sw-ai" ${c.noteAiEnabled === false ? '' : 'checked'}><span class="kkt-slider"></span></label></div>`;
        const nowRow = document.createElement('div');
        nowRow.className = 'nb-row';
        nowRow.innerHTML = `<div>立即发送<small>不用等，让 ${esc(nameOf(c))} 现在就写一张给你（不占用每天的次数，会调用一次 AI）。</small></div><button type="button" id="nb-send-now" style="border:0;background:#f7d6e4;color:#a8527a;border-radius:14px;padding:7px 14px;font-size:13px;cursor:pointer;flex:none;font-family:inherit;">立即发送</button>`;
        sh.insertBefore(nowRow, sh.lastElementChild);
        nowRow.querySelector('#nb-send-now').addEventListener('click', sendNow);
        ov.querySelector('.nb-set').classList.add('show');
        applyFont();
    }
    let sending = false;
    // 立即让 char 写一张纸条：单独调用一次 AI，写完直接放进纸条箱（不受“每天一张/幸运日”限制）
    async function sendNow() {
        const c = getChat(); if (!c || sending) return;
        const btn = ov && ov.querySelector('#nb-send-now');
        const toast = m => { if (typeof showToast === 'function') showToast(m); };
        const apiConfig = resolveAuxiliaryApiConfig('note');
        if (!apiConfig || !apiConfig.url || !apiConfig.key || !apiConfig.model) { toast('请先在设置里配置好 API'); return; }
        sending = true;
        if (btn) { btn.disabled = true; btn.textContent = '正在写…'; btn.style.opacity = '.6'; }
        const chatId = c.id;
        try {
            const recent = (c.history || []).slice(-30).map(m => {
                let t = String(m.content == null ? '' : m.content).replace(/\[.*?的消息：([\s\S]+?)\]/, '$1').replace(/\s+/g, ' ').trim();
                if (!t || /^\[system/i.test(t)) return '';
                return `${m.role === 'user' ? (c.myName || '用户') : c.realName}: ${t.slice(0, 200)}`;
            }).filter(Boolean).join('\n');
            const old = notes(c).slice(0, 5).map(n => '· ' + n.text).join('\n');
            const prompt = `你正在扮演 ${c.realName}。

【角色人设】
${c.persona || '无'}

【对方（${c.myName || '用户'}）的人设】
${c.myPersona || '无'}

【最近的对话】
${recent || '（还没有聊过）'}

${old ? `【之前留过的纸条，这次不要重复】\n${old}\n\n` : ''}现在，请你给${c.myName || '对方'}偷偷留一张小纸条，写一句平时不太说得出口的心里话。要求：
- 符合你的人设和最近的氛围，口吻自然，不限于正面的情绪；
- 不超过 60 个字，不要称呼开头，也不要署名；
- 只输出一行，格式为：纸条内容|心情（心情用 2~4 个字概括，例如：想念、别扭、温柔、不安）；
- 不要输出任何别的文字、引号或标记。`;
            const { requestBody, endpoint, headers } = buildChatApiRequest(apiConfig, [{ role: 'user', content: prompt }], { temperature: 0.9 });
            let raw = String(await fetchAiResponse(apiConfig, requestBody, headers, endpoint) || '').trim();
            raw = raw.replace(/<think>[\s\S]*?<\/think>/gi, '').replace(/^[\s"'“”「」『』\[]+|[\s"'“”「」『』\]]+$/g, '').split('\n').map(x => x.trim()).filter(Boolean)[0] || '';
            let body = raw, mood = '';
            const k = Math.max(raw.lastIndexOf('|'), raw.lastIndexOf('｜'));
            if (k > 0 && raw.length - k - 1 <= 8) { mood = raw.slice(k + 1).trim(); body = raw.slice(0, k).trim(); }
            body = body.replace(/^[\s"'“”「」『』]+|[\s"'“”「」『』]+$/g, '').slice(0, 120);
            if (!body) throw new Error('empty');
            const chat = (db.characters || []).find(x => x.id === chatId); if (!chat) return;
            const n = { id: 'nt_' + Date.now() + Math.random().toString(36).slice(2, 5), text: body, mood, ts: Date.now(), read: false };
            notes(chat).unshift(n);
            const t = `[system: ${nameOf(chat)}悄悄留下了一张纸条：${body}${mood ? '（' + mood + '）' : ''}]`;
            chat.history.push({ id: `msg_${Date.now()}_${Math.random()}`, role: 'assistant', content: t, parts: [{ type: 'text', text: t }], timestamp: Date.now() });
            if (typeof saveData === 'function') await saveData();
            if (ov) { const set = ov.querySelector('.nb-set'); if (set) set.classList.remove('show'); }
            refreshUi();
            toast(`${nameOf(chat)} 留下了一张纸条`);
        } catch (e) {
            console.warn('note sendNow', e);
            toast('这次没写成，稍后再试一次');
        } finally {
            sending = false;
            const b2 = ov && ov.querySelector('#nb-send-now');
            if (b2) { b2.disabled = false; b2.textContent = '立即发送'; b2.style.opacity = ''; }
        }
    }
    function open() {
        const c = getChat(); if (!c) { if (typeof showToast === 'function') showToast('纸条目前只支持私聊'); return; }
        build(); favOnly = false; paintFav(); applyFont();
        try { if (typeof showPanel === 'function') showPanel('none'); } catch (e) { }
        hideBanner();
        ov.classList.remove('scene');
        // 每次都换一个全新的开屏节点：动画一定从头播放（从通知点进来也一样）
        const oldIntro = ov.querySelector('.nb-intro');
        const intro = oldIntro.cloneNode(true); intro.classList.remove('out'); intro.removeAttribute('style');
        oldIntro.replaceWith(intro);
        intro.querySelector('.nb-intros').textContent = `${nameOf(c)} 悄悄留下的话`;
        ov.querySelector('.nb-read').classList.remove('show'); ov.querySelector('.nb-set').classList.remove('show');
        ov.querySelector('.nb-scroll').scrollTop = 0;
        openedAt = Date.now();
        layout();
        ov.classList.add('show');
        clearTimeout(introTimer); introTimer = setTimeout(skipIntro, 2300);
    }
    function close() { clearTimeout(introTimer); if (ov) { ov.classList.remove('show', 'scene'); } refreshUi(); }

    // ---------- 通知 / 入口红点 ----------
    const shown = new Set();
    let bannerTimer = null;
    function hideBanner() { const b = document.getElementById('nb-banner'); if (b) b.classList.remove('show'); clearTimeout(bannerTimer); }
    function showBanner(c, n) {
        build();
        const b = document.getElementById('nb-banner');
        const cnt = unread(c).length; b.querySelector('.nb-bt').textContent = cnt > 1 ? `你收到了 ${cnt} 则新纸条` : '你收到了一则新纸条';
        b.dataset.id = n.id;
        void b.offsetWidth; b.classList.add('show');
    }
    function refreshUi() {
        const c = getChat();
        const btn = document.getElementById('note-btn');
        if (btn) {
            const ic = btn.querySelector('.expansion-item-icon'); let dot = btn.querySelector('.nb-dot');
            const has = !!(c && c.noteNotify !== false && unread(c).length);
            if (has && !dot && ic) ic.insertAdjacentHTML('beforeend', '<i class="nb-dot"></i>'); else if (!has && dot) dot.remove();
        }
        if (ov && ov.classList.contains('show')) { const keep = ov.querySelector('.nb-scroll').scrollTop; if (!ov.querySelector('.nb-read.show')) { layoutNoAnim(); ov.querySelector('.nb-scroll').scrollTop = keep; } }
        tick();
    }
    const dismissed = new Set();
    // 有没读的新纸条，就一直挂着通知，直到点进去或点 ✕（不会自己消失）
    function tick() {
        try {
            const c = getChat(); const scr = document.getElementById('chat-room-screen');
            if (!c || (scr && !scr.classList.contains('active')) || (ov && ov.classList.contains('show')) || c.noteNotify === false) { hideBanner(); return; }
            const us = unread(c).filter(n => !dismissed.has(n.id));
            if (!us.length) { hideBanner(); return; }
            const b = document.getElementById('nb-banner');
            if (b && b.classList.contains('show')) { const cnt = unread(c).length; const t = cnt > 1 ? `你收到了 ${cnt} 则新纸条` : '你收到了一则新纸条'; const el = b.querySelector('.nb-bt'); if (el && el.textContent !== t) el.textContent = t; return; }
            showBanner(c, us[0]);
        } catch (e) { }
    }

    window.setupNoteBox = function () {
        css();
        const grid = document.querySelector('#chat-expansion-panel .expansion-grid');
        if (grid && !document.getElementById('note-btn')) {
            grid.insertAdjacentHTML('beforeend', `<div class="expansion-item" id="note-btn"><div class="expansion-item-icon"><span style="color:#555;display:flex;">${PLANE}</span></div><span class="expansion-item-name">纸条</span></div>`);
            const btn = document.getElementById('note-btn'), g = grid.querySelector('#games-btn');
            if (g && g.nextSibling) grid.insertBefore(btn, g.nextSibling);
        }
        const nbBtn = document.getElementById('note-btn');
        if (nbBtn && !nbBtn.dataset.nbBound) { nbBtn.dataset.nbBound = '1'; nbBtn.addEventListener('click', open); }
        if (!window.__nbDocBound) {
            window.__nbDocBound = true;
            document.addEventListener('click', e => {
                const b = e.target.closest && e.target.closest('#nb-banner'); if (!b) return;
                if (e.target.closest('[data-x]')) { const c = getChat(); if (c) unread(c).forEach(n => dismissed.add(n.id)); hideBanner(); return; }
                hideBanner(); open();
            });
        }
        if (!window.__nbTimer) window.__nbTimer = setInterval(() => { refreshUiLite(); tick(); }, 2500);
    };
    function refreshUiLite() { const c = getChat(); const btn = document.getElementById('note-btn'); if (btn && c) { const ic = btn.querySelector('.expansion-item-icon'); const dot = btn.querySelector('.nb-dot'); const has = c.noteNotify !== false && unread(c).length > 0; if (has && !dot && ic) ic.insertAdjacentHTML('beforeend', '<i class="nb-dot"></i>'); else if (!has && dot) dot.remove(); } tick(); }
})();
