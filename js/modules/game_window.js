// 小游戏窗口：所有“双人小游戏”共用的窗口。展开时是居中的弹窗，点「—」或点窗外就缩成一个可拖动的小悬浮条，
// 缩小后可以继续在聊天里说话，点悬浮条再展开。游戏进度由各游戏自己保存，窗口只负责外壳。
// 用法：GameWindow.open({ id, chatId, title, icon, render(body, api) })；游戏数据变了就 GameWindow.update(id)；
// 有新动静时 GameWindow.setBadge(id, true)（缩小状态下悬浮条上会亮红点）。
(function () {
    'use strict';
    const STYLE_ID = 'gw-style', POS_KEY = 'uwu_gw_pos';
    // 所有小游戏的悬浮条统一用这个游戏图标，以后加新游戏不用再做图标
    const CHIP_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" style="color:#555;"><path d="M0 0h24v24H0z" fill="none" /><g fill="none"><path fill="currentColor" d="M22.28 16.68q.1-.26.1-.54v-.67c0-4.1 0-6.15-.96-7.63a6 6 0 0 0-1.79-1.8C18.15 5.1 16.1 5.1 12 5.1s-6.15 0-7.63.96a6 6 0 0 0-1.79 1.79c-.96 1.48-.96 3.53-.96 7.63v.46q0 .49.24.92l.23.43a3.1 3.1 0 0 0 4.8.83l.47-.42c.29-.26.43-.39.59-.5a4 4 0 0 1 1.98-.75c.19-.02.38-.02.77-.02h1.9c.81 0 1.22 0 1.6.08a4 4 0 0 1 .8.25c.37.16.7.39 1.37.85l.83.58c.57.4 1.25.6 1.94.6h.15a3.2 3.2 0 0 0 3-2.1" opacity=".2" /><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M6.28 10.83h4.26M8.4 12.96V8.7" /><path fill="currentColor" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M15.4 12.31a.42.42 0 1 1-.85 0a.42.42 0 0 1 .84 0m2.33-2.96a.42.42 0 1 1-.84 0a.42.42 0 0 1 .84 0" /><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M19.25 19.04a2.84 2.84 0 0 0 2.82-3.11l-.21-2.22c-.31-3.17-.47-4.75-1.2-5.94a6 6 0 0 0-2.45-2.22c-1.25-.62-2.85-.62-6.03-.62h-.35c-3.18 0-4.77 0-6.03.62a6 6 0 0 0-2.44 2.21c-.74 1.19-.9 2.77-1.2 5.94l-.23 2.19a2.87 2.87 0 0 0 4.89 2.32l.45-.45c.41-.4.62-.61.85-.77a3 3 0 0 1 1.13-.46c.27-.06.56-.06 1.15-.06h3.26c.58 0 .87 0 1.15.06a3 3 0 0 1 1.12.46c.23.16.44.36.85.77l.47.46c.53.53 1.25.82 2 .82" /></g></svg>`;
    const MIN_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 20 20"><path d="M0 0h20v20H0z" fill="none" /><path fill="currentColor" d="M12 3.332a.5.5 0 0 1 1 0v3.667h3.667a.5.5 0 1 1 0 1H12.5a.5.5 0 0 1-.5-.5z" /><path fill="currentColor" d="M17.146 2.146a.5.5 0 0 1 .707.707l-5 5l-.707-.707zM7 16.667V13H3.333a.5.5 0 0 1 0-1H7.5a.5.5 0 0 1 .5.5v4.167a.5.5 0 0 1-1 0" /><path fill="currentColor" d="m7.853 12.854l-5 5a.5.5 0 1 1-.707-.707l5-5z" /></svg>`;
    const HINT_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.6 10.8c.6.5 1 1.2 1 2V16h5.2v-.2c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/></svg>`;
    let cur = null; // { id, chatId, title, icon, render, minimized, badge }
    let overlay = null, chip = null, timer = null;
    let lastTouchAt = 0, expandedAt = 0; // 防「幽灵点击」：手机点一下会先触发 touch，随后又补发一次 mouse/click

    function css() {
        if (document.getElementById(STYLE_ID)) return;
        const s = document.createElement('style'); s.id = STYLE_ID;
        s.textContent = `
        /* ===== 外壳：磨砂背景 + 悬浮卡片，每个游戏一个主色（和小游戏菜单的卡片同色系） ===== */
        #gw-overlay{position:fixed;inset:0;z-index:9000;background:radial-gradient(120% 90% at 50% 28%,rgba(34,30,58,.34),rgba(8,8,18,.64));-webkit-backdrop-filter:blur(14px) saturate(1.15);backdrop-filter:blur(14px) saturate(1.15);display:none;align-items:center;justify-content:center;padding:16px;box-sizing:border-box;}
        #gw-overlay.show{display:flex;animation:gw-fade .28s ease-out;}
        @keyframes gw-fade{from{opacity:0}}
        #gw-overlay .gw-win,#gw-chip{--ac:#c8c8d2;--ac2:#e2e2ea;--soft:#f5f5f8;--glow:rgba(200,200,210,.2);--on:#4a4a58;}
        #gw-overlay .gw-win[data-game="dice"],#gw-chip[data-game="dice"]{--ac:#a9b3e0;--ac2:#d0d6f1;--soft:#f4f5fb;--glow:rgba(169,179,224,.20);--on:#454963;}
        #gw-overlay .gw-win[data-game="bc"],#gw-chip[data-game="bc"]{--ac:#e0baa6;--ac2:#f0d8cb;--soft:#fbf5f0;--glow:rgba(224,186,166,.22);--on:#5b473d;}
        #gw-overlay .gw-win[data-game="ghost"],#gw-chip[data-game="ghost"]{--ac:#b9abdc;--ac2:#d9d1f0;--soft:#f6f3fb;--glow:rgba(185,171,220,.20);--on:#4d4663;}
        #gw-overlay .gw-win[data-game="witch"],#gw-chip[data-game="witch"]{--ac:#aad1bf;--ac2:#d0e7db;--soft:#f1f8f4;--glow:rgba(170,209,191,.22);--on:#3f5a4e;}
        #gw-overlay .gw-win[data-game="flip"],#gw-chip[data-game="flip"]{--ac:#e4d19a;--ac2:#f2e8c6;--soft:#faf7ec;--glow:rgba(228,209,154,.24);--on:#5e5532;}
        #gw-overlay .gw-win[data-game="mono"],#gw-chip[data-game="mono"]{--ac:#e6b6c5;--ac2:#f2d6df;--soft:#fbf1f4;--glow:rgba(230,182,197,.22);--on:#62414e;}
        #gw-overlay .gw-win{position:relative;width:min(100%,332px);max-height:80vh;background:linear-gradient(180deg,#fff 0%,#fbfbfe 100%);border-radius:28px;box-shadow:0 26px 70px rgba(20,18,44,.42),0 10px 28px rgba(20,18,44,.16),inset 0 0 0 1px rgba(255,255,255,.95);display:flex;flex-direction:column;overflow:hidden;animation:gw-pop .42s cubic-bezier(.2,1.1,.3,1);}
        @keyframes gw-pop{from{opacity:0;transform:translateY(20px) scale(.9)}}
        #gw-overlay.out{animation:gw-fadeout .22s ease-in forwards;}
        #gw-overlay.out .gw-win{animation:gw-popout .22s ease-in forwards;}
        @keyframes gw-fadeout{to{opacity:0}}
        @keyframes gw-popout{to{opacity:0;transform:translateY(12px) scale(.92)}}
        #gw-overlay .gw-win::before{content:"";position:absolute;left:-30%;right:-30%;top:-120px;height:300px;background:radial-gradient(52% 100% at 50% 0%,var(--glow),transparent 72%);pointer-events:none;opacity:.9;}
        #gw-overlay .gw-head{position:relative;display:flex;align-items:center;gap:10px;padding:12px 12px 4px;}
        #gw-overlay .gw-back,#gw-overlay .gw-hb{width:30px;height:30px;border-radius:50%;background:rgba(28,28,52,.05);display:flex;align-items:center;justify-content:center;font-size:18px;color:#7e7e8c;cursor:pointer;user-select:none;-webkit-user-select:none;transition:background .15s,transform .15s;-webkit-tap-highlight-color:transparent;flex:none;}
        #gw-overlay .gw-back{margin-left:-2px;font-size:19px;}
        #gw-overlay .gw-back:active,#gw-overlay .gw-hb:active{background:rgba(28,28,52,.1);transform:scale(.92);}
        #gw-overlay .gw-ico{flex:none;width:32px;height:32px;border-radius:12px;background:linear-gradient(145deg,#fff,var(--soft));box-shadow:inset 0 0 0 1px rgba(255,255,255,.95),0 5px 12px var(--glow);font-size:19px;display:flex;align-items:center;justify-content:center;color:#444;}
        #gw-overlay .gw-title{flex:1;min-width:0;font-size:15.5px;font-weight:650;letter-spacing:.8px;color:#1e1e28;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        #gw-overlay .gw-hint{display:none;}
        #gw-overlay .gw-pop{position:absolute;top:50px;right:12px;z-index:3;width:228px;box-sizing:border-box;padding:7px;background:rgba(255,255,255,.94);-webkit-backdrop-filter:blur(16px);backdrop-filter:blur(16px);border:1px solid rgba(28,28,52,.06);border-radius:20px;box-shadow:0 18px 44px rgba(20,18,44,.2);display:none;}
        #gw-overlay .gw-pop.show{display:block;animation:gw-pop2 .22s cubic-bezier(.2,1.2,.4,1);}
        @keyframes gw-pop2{from{opacity:0;transform:translateY(-6px) scale(.96)}}
        #gw-overlay .gw-pop-i{padding:11px 13px;border-radius:14px;font-size:14px;font-weight:600;color:#2a2a35;cursor:pointer;user-select:none;-webkit-user-select:none;}
        #gw-overlay .gw-pop-i small{display:block;margin-top:3px;font-size:11px;font-weight:400;line-height:1.5;color:#a0a0ac;}
        #gw-overlay .gw-pop-i:active{background:var(--soft);}
        #gw-overlay .gw-pop-t{padding:5px 13px 7px;font-size:11px;color:#b4b4be;line-height:1.5;}
        #gw-overlay .gw-body{position:relative;padding:6px 14px 16px;overflow-y:auto;-webkit-overflow-scrolling:touch;color:#333;scrollbar-width:none;}
        #gw-overlay .gw-body::-webkit-scrollbar{display:none;}
        #gw-chip{position:fixed;z-index:9500;display:none;align-items:center;justify-content:center;width:48px;height:48px;border-radius:50%;background:linear-gradient(145deg,#fff,var(--soft));border:0;box-shadow:0 8px 22px rgba(20,18,44,.24),0 0 0 2px #fff,0 0 0 3.5px var(--ac2);font-size:13px;color:#555;cursor:pointer;user-select:none;-webkit-user-select:none;touch-action:none;}
        #gw-chip.show{display:flex;animation:gw-chipin .35s cubic-bezier(.2,1.3,.4,1);}
        @keyframes gw-chipin{from{opacity:0;transform:scale(.5)}}
        #gw-chip .gw-ico{font-size:27px;display:flex;align-items:center;width:auto;height:auto;background:none;box-shadow:none;}
        #gw-chip .gw-dot{position:absolute;top:3px;right:3px;width:11px;height:11px;border-radius:50%;background:#ff4d4f;box-shadow:0 0 0 2px #fff;display:none;}
        #gw-chip.badge .gw-dot{display:block;}

        /* ===== 共用设计元件：各游戏的入口页、设置页都用这一套 ===== */
        .gx-hero{position:relative;border-radius:26px;padding:20px 14px 18px;margin:4px 0 14px;overflow:hidden;background:linear-gradient(155deg,var(--soft),#fff 88%);box-shadow:inset 0 0 0 1px rgba(255,255,255,.95),0 1px 0 rgba(28,28,52,.04);display:flex;flex-direction:column;align-items:center;}
        .gx-hero::before{content:"";position:absolute;width:240px;height:240px;border-radius:50%;left:50%;top:-96px;margin-left:-120px;background:radial-gradient(circle,var(--glow),transparent 66%);pointer-events:none;}
        .gx-hero::after{content:"";position:absolute;inset:0;border-radius:inherit;background-image:radial-gradient(1.2px 1.2px at 14% 22%,rgba(255,255,255,.95) 50%,transparent),radial-gradient(1px 1px at 86% 30%,rgba(255,255,255,.9) 50%,transparent),radial-gradient(1.4px 1.4px at 72% 84%,rgba(255,255,255,.9) 50%,transparent),radial-gradient(1px 1px at 22% 80%,rgba(255,255,255,.9) 50%,transparent);pointer-events:none;animation:gx-twk 4.4s ease-in-out infinite alternate;}
        @keyframes gx-twk{from{opacity:.4}to{opacity:1}}
        .gx-hero>*{position:relative;z-index:1;}
        .gx-stage{display:flex;align-items:center;justify-content:center;min-height:96px;width:100%;}
        .gx-h1{margin:8px 0 0;font-size:19px;font-weight:700;letter-spacing:1.5px;color:#1e1e28;text-align:center;}
        .gx-p{margin:6px 6px 0;font-size:12.5px;line-height:1.75;color:#8c8c9a;text-align:center;}
        .gx-p b{font-weight:650;}
        .gx-sec{display:flex;align-items:baseline;justify-content:space-between;margin:16px 2px 9px;font-size:12px;font-weight:600;letter-spacing:1.5px;color:#9a9aa8;}
        .gx-sec small{font-size:11px;font-weight:400;letter-spacing:0;color:#bcbcc6;}
        .gx-rules{display:flex;flex-direction:column;gap:8px;margin:0 0 14px;}
        .gx-rule{display:flex;gap:12px;align-items:flex-start;padding:11px 13px;border-radius:18px;background:#fff;box-shadow:0 1px 0 rgba(28,28,52,.035),inset 0 0 0 1px rgba(28,28,52,.055);animation:gx-in .5s cubic-bezier(.2,.9,.3,1) backwards;animation-delay:calc(var(--d,0) * 70ms + 80ms);}
        @keyframes gx-in{from{opacity:0;transform:translateY(10px)}}
        .gx-rule i{flex:none;width:26px;height:26px;border-radius:10px;background:linear-gradient(145deg,var(--ac),var(--ac2));color:#fff;font-style:normal;font-size:12.5px;font-weight:700;display:flex;align-items:center;justify-content:center;box-shadow:0 5px 12px var(--glow);}
        .gx-rule b{display:block;font-size:13.5px;font-weight:650;color:#2a2a35;line-height:1.4;}
        .gx-rule span{display:block;margin-top:2px;font-size:11.5px;line-height:1.6;color:#9a9aa8;}
        .gx-cta{position:relative;display:block;text-align:center;padding:15px 0;border-radius:20px;background:linear-gradient(135deg,var(--ac),var(--ac2));color:#fff;font-size:15.5px;font-weight:650;letter-spacing:2.5px;cursor:pointer;overflow:hidden;box-shadow:0 12px 26px var(--glow),inset 0 1px 0 rgba(255,255,255,.4);transition:transform .15s,box-shadow .15s,opacity .15s;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;}
        .gx-cta::after{content:"";position:absolute;top:0;bottom:0;width:70px;left:-90px;background:linear-gradient(100deg,transparent,rgba(255,255,255,.55),transparent);transform:skewX(-20deg);animation:gx-shine 4s ease-in-out infinite;}
        @keyframes gx-shine{0%,55%{left:-90px}100%{left:130%}}
        .gx-cta:active{transform:scale(.975);opacity:.93;}
        .gx-opts{display:flex;flex-direction:column;gap:10px;margin-bottom:4px;}
        .gx-opts.two{flex-direction:row;}.gx-opts.two .gx-opt{flex:1;flex-direction:column;align-items:flex-start;gap:10px;}
        .gx-opt{position:relative;display:flex;align-items:center;gap:13px;padding:13px 14px;border-radius:20px;background:#fff;box-shadow:inset 0 0 0 1px rgba(28,28,52,.06),0 8px 18px rgba(28,28,52,.04);cursor:pointer;transition:transform .15s,box-shadow .2s;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;animation:gx-in .5s cubic-bezier(.2,.9,.3,1) backwards;animation-delay:calc(var(--d,0) * 80ms + 120ms);}
        .gx-opt:active{transform:scale(.978);}
        .gx-opt .oi{flex:none;width:44px;height:44px;border-radius:15px;background:linear-gradient(145deg,var(--soft),#fff);box-shadow:inset 0 0 0 1px rgba(255,255,255,.95),0 5px 12px var(--glow);color:var(--ac);font-size:22px;display:flex;align-items:center;justify-content:center;}
        .gx-opt b{display:block;font-size:14.5px;font-weight:650;color:#23232d;}
        .gx-opt small{display:block;margin-top:3px;font-size:11.5px;line-height:1.5;color:#9a9aa8;}
        .gx-opt .go{margin-left:auto;color:#c6c6d0;font-size:18px;flex:none;}
        .gx-set{display:flex;align-items:center;gap:14px;padding:13px 15px;margin-top:12px;border-radius:20px;background:#fff;box-shadow:inset 0 0 0 1px rgba(28,28,52,.06);}
        .gx-set b{display:block;font-size:13.5px;font-weight:650;color:#2a2a35;}
        .gx-set small{display:block;margin-top:3px;font-size:11.5px;line-height:1.55;color:#a0a0ac;}
        .gx-set>div{flex:1;min-width:0;}
        .gx-sw{position:relative;flex:none;width:50px;height:30px;display:block;cursor:pointer;-webkit-tap-highlight-color:transparent;}
        .gx-sw input{position:absolute;opacity:0;width:0;height:0;}
        .gx-sw span{position:absolute;inset:0;border-radius:999px;background:#e4e4ec;transition:background .25s;box-shadow:inset 0 1px 3px rgba(28,28,52,.12);}
        .gx-sw span::after{content:"";position:absolute;left:3px;top:3px;width:24px;height:24px;border-radius:50%;background:#fff;box-shadow:0 2px 6px rgba(28,28,52,.28);transition:transform .28s cubic-bezier(.3,1.4,.5,1);}
        .gx-sw input:checked+span{background:linear-gradient(135deg,var(--ac),var(--ac2));}
        .gx-sw input:checked+span::after{transform:translateX(20px);}
        .gx-note{font-size:11.5px;line-height:1.65;color:#a4a4b0;text-align:center;margin-top:12px;}
        /* 骰子（入口页的 3D 小骰子） */
        .gx-dicewrap{position:relative;width:100%;height:112px;display:flex;align-items:center;justify-content:center;perspective:520px;-webkit-perspective:520px;}
        .gx-dicewrap::after{content:"";position:absolute;left:50%;bottom:6px;width:70px;height:12px;margin-left:-35px;border-radius:50%;background:rgba(28,28,52,.16);filter:blur(5px);animation:gx-shadow 4.5s ease-in-out infinite;}
        @keyframes gx-shadow{0%,100%{transform:scale(1);opacity:.9}50%{transform:scale(.8);opacity:.6}}
        .gx-cube{position:relative;width:62px;height:62px;transform-style:preserve-3d;-webkit-transform-style:preserve-3d;animation:gx-spin 10s linear infinite;}
        @keyframes gx-spin{from{transform:translateY(0) rotateX(-26deg) rotateY(0)}50%{transform:translateY(-8px) rotateX(-26deg) rotateY(180deg)}to{transform:translateY(0) rotateX(-26deg) rotateY(360deg)}}
        .gx-cube .f{position:absolute;inset:0;border-radius:15px;background:linear-gradient(145deg,#fff,#e8ebfd);box-shadow:inset 0 0 0 1px rgba(107,127,232,.2),inset 0 -6px 12px rgba(107,127,232,.1);display:grid;grid-template:repeat(3,1fr)/repeat(3,1fr);padding:11px;box-sizing:border-box;backface-visibility:hidden;-webkit-backface-visibility:hidden;}
        .gx-cube .f i{width:9px;height:9px;border-radius:50%;background:var(--ac);place-self:center;opacity:0;}
        .gx-cube .f1 i:nth-child(5),.gx-cube .f2 i:nth-child(1),.gx-cube .f2 i:nth-child(9),.gx-cube .f3 i:nth-child(1),.gx-cube .f3 i:nth-child(5),.gx-cube .f3 i:nth-child(9),.gx-cube .f4 i:nth-child(1),.gx-cube .f4 i:nth-child(3),.gx-cube .f4 i:nth-child(7),.gx-cube .f4 i:nth-child(9),.gx-cube .f5 i:nth-child(1),.gx-cube .f5 i:nth-child(3),.gx-cube .f5 i:nth-child(5),.gx-cube .f5 i:nth-child(7),.gx-cube .f5 i:nth-child(9),.gx-cube .f6 i:nth-child(1),.gx-cube .f6 i:nth-child(3),.gx-cube .f6 i:nth-child(4),.gx-cube .f6 i:nth-child(6),.gx-cube .f6 i:nth-child(7),.gx-cube .f6 i:nth-child(9){opacity:1;}
        .gx-cube .f1{transform:translateZ(31px);}.gx-cube .f6{transform:rotateY(180deg) translateZ(31px);}
        .gx-cube .f2{transform:rotateY(90deg) translateZ(31px);}.gx-cube .f5{transform:rotateY(-90deg) translateZ(31px);}
        .gx-cube .f3{transform:rotateX(90deg) translateZ(31px);}.gx-cube .f4{transform:rotateX(-90deg) translateZ(31px);}

        /* ===== 把各游戏里原来的按钮、容器统一成同一种质感（用更高的优先级盖过各游戏自己的样式） ===== */
        #gw-overlay .gw-win .gh-btn,#gw-overlay .gw-win .wp-btn,#gw-overlay .gw-win .bc-btn,#gw-overlay .gw-win .fm-btn,#gw-overlay .gw-win .mn-btn{background:linear-gradient(135deg,var(--ac),var(--ac2));color:#fff;border-radius:18px;font-weight:650;letter-spacing:1.5px;box-shadow:0 10px 22px var(--glow),inset 0 1px 0 rgba(255,255,255,.38);}
        #gw-overlay .gw-win .gh-btn.off,#gw-overlay .gw-win .wp-btn.off,#gw-overlay .gw-win .bc-btn.off{background:#f1f1f6;color:#b6b6c0;box-shadow:none;}
        #gw-overlay .gw-win .fm-btn.off,#gw-overlay .gw-win .mn-btn.off{background:#f1f1f6;color:#b6b6c0;box-shadow:none;}
        #gw-overlay .gw-win .fm-btn.soft,#gw-overlay .gw-win .mn-btn.soft{background:#fff;color:#3a3a46;box-shadow:inset 0 0 0 1px rgba(28,28,52,.08);font-weight:600;}
        #gw-overlay .gw-win .bc-btn.sm{border-radius:11px;box-shadow:0 5px 12px var(--glow);}
        #gw-overlay .gw-win .fm-o,#gw-overlay .gw-win .mn-o{background:#f2f2f7;border-radius:14px;font-weight:550;}
        #gw-overlay .gw-win .fm-o.on,#gw-overlay .gw-win .mn-o.on{background:linear-gradient(135deg,var(--ac),var(--ac2));color:#fff;box-shadow:0 8px 16px var(--glow);}
        #gw-overlay .gw-win .gh-pill.me,#gw-overlay .gw-win .wp-pill.me,#gw-overlay .gw-win .fm-pill.me{background:linear-gradient(135deg,var(--ac),var(--ac2));border-color:transparent;box-shadow:0 5px 12px var(--glow);}
        #gw-overlay .gw-win .gh-pill,#gw-overlay .gw-win .wp-pill,#gw-overlay .gw-win .fm-pill{border-color:rgba(28,28,52,.07);}
        #gw-overlay .gw-win .gh-table,#gw-overlay .gw-win .wp-table{background:linear-gradient(160deg,var(--soft),#fff 92%);border:0;border-radius:24px;box-shadow:inset 0 0 0 1px rgba(255,255,255,.9),0 1px 0 rgba(28,28,52,.04);}
        #gw-overlay .gw-win .gh-log,#gw-overlay .gw-win .wp-log,#gw-overlay .gw-win .fm-log,#gw-overlay .gw-win .mn-log{background:linear-gradient(180deg,#fafafd,#f4f4f9);border-radius:16px;box-shadow:inset 0 0 0 1px rgba(28,28,52,.04);}
        #gw-overlay .gw-win .fm-chip{border-radius:16px;}
        #gw-overlay .gw-win .fm-chip.on{border-color:var(--ac);box-shadow:0 6px 16px var(--glow);}
        #gw-overlay .gw-win .bc-list{border-radius:18px;border:0;box-shadow:inset 0 0 0 1px rgba(28,28,52,.06);}
        #gw-overlay .gw-win .bc-note{background:linear-gradient(180deg,#fafafd,#f5f5fa);border-radius:14px;}
        #gw-overlay .gw-win .bc-result{background:linear-gradient(160deg,var(--soft),#fff);border-radius:20px;}
        #gw-overlay .gw-win .bc-t{background:linear-gradient(180deg,#fff,#f6f6fb);border:0;box-shadow:inset 0 0 0 1px rgba(28,28,52,.09),0 2px 0 rgba(28,28,52,.04);}
        #gw-overlay .gw-win .bc-t.cur{box-shadow:inset 0 0 0 1.5px var(--ac),0 6px 14px var(--glow);}
        #gw-overlay .gw-win .bc-t.big{border-radius:13px;}
        #gw-overlay .gw-win .gh-sub,#gw-overlay .gw-win .wp-sub,#gw-overlay .gw-win .bc-sub,#gw-overlay .gw-win .fm-sub,#gw-overlay .gw-win .mn-sub{color:#8c8c9a;line-height:1.8;}
        /* ===== 低饱和：整体换成很淡的色调，按钮用浅色底 + 深灰字 ===== */
        #gw-overlay .gw-win::before{opacity:.7;}
        .gx-rule i,#gw-overlay .gw-win .gx-opt .oi{color:var(--on);}
        .gx-rule i{box-shadow:0 3px 8px var(--glow);}
        .gx-cta{color:var(--on);box-shadow:0 8px 18px var(--glow),inset 0 1px 0 rgba(255,255,255,.65);}
        .gx-cta::after{display:none;}
        #gw-overlay .gw-win .gh-btn,#gw-overlay .gw-win .wp-btn,#gw-overlay .gw-win .bc-btn,#gw-overlay .gw-win .fm-btn,#gw-overlay .gw-win .mn-btn{color:var(--on);box-shadow:0 6px 14px var(--glow),inset 0 1px 0 rgba(255,255,255,.65);}
        #gw-overlay .gw-win .gh-btn.off,#gw-overlay .gw-win .wp-btn.off,#gw-overlay .gw-win .bc-btn.off,#gw-overlay .gw-win .fm-btn.off,#gw-overlay .gw-win .mn-btn.off{background:#f1f1f6;color:#b6b6c0;box-shadow:none;}
        #gw-overlay .gw-win .fm-btn.soft,#gw-overlay .gw-win .mn-btn.soft{background:#fff;color:#3a3a46;box-shadow:inset 0 0 0 1px rgba(28,28,52,.08);}
        #gw-overlay .gw-win .fm-o.on,#gw-overlay .gw-win .mn-o.on{color:var(--on);box-shadow:0 4px 10px var(--glow);}
        #gw-overlay .gw-win .gh-pill.me,#gw-overlay .gw-win .wp-pill.me,#gw-overlay .gw-win .fm-pill.me{color:var(--on);box-shadow:0 3px 8px var(--glow);}
        #gw-overlay .gw-win .bc-sub b.ca,#gw-overlay .gw-win .bc-chips b.a{color:#6f9a84;}
        #gw-overlay .gw-win .bc-sub b.cb,#gw-overlay .gw-win .bc-chips b.b{color:#a8926a;}
        #gw-overlay .fm-face svg,.fm-fly svg{filter:saturate(.42);}
        #gw-overlay .wp-ck svg,#gw-overlay .wp-demo svg{filter:saturate(.6);}
        #gw-overlay .gh-c.face{filter:saturate(.7);}

        /* ===== 弹窗里的字整体缩小一点（所有小游戏一起变；想再小改 .88，想大一点改 .94） ===== */
        #gw-overlay .gw-body{zoom:.88;}
        /* ===== 顶部三个按钮：返回 / 提示 / 缩小，跟随每个游戏的主色，做成有一点光泽的小圆角方块 ===== */
        #gw-overlay .gw-back,#gw-overlay .gw-hb{width:30px;height:30px;border-radius:11px;margin-left:0;background:linear-gradient(145deg,#fff,var(--ac2));color:var(--on);font-size:16px;box-shadow:0 3px 8px var(--glow),inset 0 0 0 1px rgba(255,255,255,.9),inset 0 -2px 4px rgba(28,28,52,.04);}
        #gw-overlay .gw-back:active,#gw-overlay .gw-hb:active{background:linear-gradient(145deg,var(--ac2),var(--ac));transform:scale(.9);}
        #gw-overlay .gw-ico{width:30px;height:30px;border-radius:11px;background:linear-gradient(145deg,#fff,var(--ac2));color:var(--on);font-size:18px;box-shadow:0 3px 8px var(--glow),inset 0 0 0 1px rgba(255,255,255,.9),inset 0 -2px 4px rgba(28,28,52,.04);}
        #gw-overlay .gw-ico svg{max-width:1em;max-height:1em;}
        html[data-ui="dark"] #gw-overlay .gw-ico{background:linear-gradient(145deg,rgba(255,255,255,.12),rgba(255,255,255,.05));color:var(--ac2);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12),0 3px 8px rgba(0,0,0,.25);}
        #gw-overlay .gw-back svg{width:1.05em;height:1.05em;}
        #gw-overlay .gw-hb svg{width:1.05em;height:1.05em;}
        html[data-ui="dark"] #gw-overlay .gw-back,html[data-ui="dark"] #gw-overlay .gw-hb{background:linear-gradient(145deg,rgba(255,255,255,.12),rgba(255,255,255,.05));color:var(--ac2);box-shadow:inset 0 0 0 1px rgba(255,255,255,.12),0 3px 8px rgba(0,0,0,.25);}
        /* ===== 无动画：弹窗里所有动画、过渡一律关掉，需要靠动画才能显示出来的元素在这里补成静态 ===== */
        /* 窗口本身的弹出 / 收起动画（#gw-overlay、.gw-win、#gw-chip）保留，作为打开小游戏时的过渡；窗口里面的元素仍然不放动画 */
        #gw-overlay .gw-win *,#gw-overlay .gw-win *::before,#gw-overlay .gw-win *::after,#gw-chip *,.fm-fly,.gh-fly{animation:none !important;transition:none !important;}
        #gw-overlay .gx-cube{transform:rotateX(-24deg) rotateY(-34deg) !important;}
        #gw-overlay .gh-intro .gh-demo .gh-c{transform:translateX(var(--x,0px)) rotate(var(--r,0deg)) !important;}
        #gw-overlay .gh-burst,#gw-overlay .wp-crumb,#gw-overlay .mn-fl{display:none !important;}
        #gw-overlay .wp-ck.bite{opacity:0;}
        #gw-overlay .fm-c.done .fm-in{opacity:0;}
        #gw-overlay .mn-evc.show{transform:none;}`;
        
        document.head.appendChild(s);
    }
    function build() {
        css();
        if (!overlay) {
            document.body.insertAdjacentHTML('beforeend', `<div id="gw-overlay"><div class="gw-win"><div class="gw-head"><span class="gw-back" data-gw="back" title="返回小游戏菜单"><svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m15 5l-7 7l7 7"/></svg></span><span class="gw-ico"></span><span class="gw-title"></span><span class="gw-hb gw-hint" data-gw="hint" title="求提示">${HINT_ICON}</span><span class="gw-hb" data-gw="min" title="缩小">${MIN_ICON}</span></div><div class="gw-pop"><div class="gw-pop-i" data-gw="hint-help">帮帮我<small data-gw-info="help">请对方给一点提示</small></div><div class="gw-pop-i" data-gw="hint-ease">手下留情<small data-gw-info="ease">请对方放放水</small></div><div class="gw-pop-t">每种每局只能用一次。点了会通知对方，并请对方回复一次</div></div><div class="gw-body"></div></div></div><div id="gw-chip"><span class="gw-ico"></span><i class="gw-dot"></i></div>`);
            overlay = document.getElementById('gw-overlay'); chip = document.getElementById('gw-chip');
            overlay.addEventListener('click', e => {
                if (e.target === overlay) { if (Date.now() - expandedAt < 500) return; api.minimize(); return; }
                const pop = overlay.querySelector('.gw-pop');
                const b = e.target.closest('[data-gw]');
                if (b && b.dataset.gw === 'hint') { pop.classList.toggle('show'); return; }
                if (b && (b.dataset.gw === 'hint-help' || b.dataset.gw === 'hint-ease')) { pop.classList.remove('show'); sendHint(b.dataset.gw === 'hint-help' ? 'help' : 'ease'); return; }
                pop.classList.remove('show');
                if (!b) return;
                if (b.dataset.gw === 'min') api.minimize(); else if (b.dataset.gw === 'back') { api.close(); if (typeof openGamesMenu === 'function') openGamesMenu(); } else api.close();
            });
            // 悬浮条：点一下展开，按住拖动
            let sx = 0, sy = 0, ox = 0, oy = 0, moved = false, down = false;
            const pt = e => (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e;
            const start = e => {
                if (e.type === 'touchstart') lastTouchAt = Date.now();
                else if (Date.now() - lastTouchAt < 800) return;   // 触摸后补发的 mousedown，忽略
                const p = pt(e), r = chip.getBoundingClientRect(); down = true; moved = false; sx = p.clientX; sy = p.clientY; ox = r.left; oy = r.top;
            };
            const move = e => {
                if (!down) return; const p = pt(e);
                if (Math.hypot(p.clientX - sx, p.clientY - sy) > 6) moved = true;
                if (!moved) return;
                if (e.cancelable) e.preventDefault();
                place(ox + p.clientX - sx, oy + p.clientY - sy);
            };
            const end = e => {
                if (e && e.type === 'touchend') {
                    lastTouchAt = Date.now();
                    if (down && e.cancelable) e.preventDefault();   // 阻止浏览器再补发 mouse / click，否则会点到展开后的窗外把它又缩回去
                } else if (e && Date.now() - lastTouchAt < 800) return;   // 触摸后补发的 mouseup，忽略
                if (!down) return; down = false;
                if (moved) { try { const r = chip.getBoundingClientRect(); localStorage.setItem(POS_KEY, JSON.stringify({ x: r.left, y: r.top })); } catch (e) { } }
                else { expandedAt = Date.now(); api.expand(); }
            };
            const cancel = () => { down = false; moved = false; };   // 被系统手势打断时复位，避免之后乱拖
            chip.addEventListener('touchstart', start, { passive: true });
            chip.addEventListener('mousedown', start);
            window.addEventListener('touchmove', move, { passive: false });
            window.addEventListener('mousemove', move);
            window.addEventListener('touchend', end, { passive: false });
            window.addEventListener('touchcancel', cancel);
            window.addEventListener('mouseup', end);
            window.addEventListener('resize', () => { if (chip.classList.contains('show')) restorePos(); });
        }
    }
    function place(x, y) {
        const w = chip.offsetWidth || 90, h = chip.offsetHeight || 34;
        chip.style.left = Math.min(Math.max(4, x), window.innerWidth - w - 4) + 'px';
        chip.style.top = Math.min(Math.max(4, y), window.innerHeight - h - 4) + 'px';
    }
    function restorePos() {
        let p = null; try { p = JSON.parse(localStorage.getItem(POS_KEY) || 'null'); } catch (e) { }
        place(p ? p.x : window.innerWidth - (chip.offsetWidth || 90) - 10, p ? p.y : window.innerHeight * 0.45);
    }
    // 显示 / 隐藏弹窗：显示时播放弹出动画，隐藏时先播一小段收起动画再真正隐藏（避免突然消失）
    let closeT = null;
    function setOverlay(on) {
        if (on) { if (closeT) { clearTimeout(closeT); closeT = null; } overlay.classList.remove('out'); overlay.classList.add('show'); return; }
        if (!overlay.classList.contains('show') || closeT) return;
        overlay.classList.add('out');
        closeT = setTimeout(() => { closeT = null; overlay.classList.remove('show', 'out'); }, 220);
    }
    function paint() {
        if (!cur) { if (overlay) setOverlay(false); if (chip) chip.classList.remove('show'); return; }
        const inChat = typeof currentChatId !== 'undefined' && currentChatId === cur.chatId;
        const screen = document.getElementById('chat-room-screen');
        const visibleScreen = !screen || screen.classList.contains('active');
        const show = inChat && visibleScreen;
        overlay.querySelector('.gw-hint').style.display = typeof cur.hint === 'function' ? 'flex' : 'none';
        ['help', 'ease'].forEach(k => { const el = overlay.querySelector(`[data-gw-info="${k}"]`); if (el && cur.hintInfo && cur.hintInfo[k]) el.textContent = cur.hintInfo[k]; });
        if (!overlay.classList.contains('show')) overlay.querySelector('.gw-pop').classList.remove('show');
        overlay.querySelector('.gw-win').dataset.game = cur.id || ''; chip.dataset.game = cur.id || '';
        overlay.querySelector('.gw-ico').innerHTML = cur.icon || '';
        overlay.querySelector('.gw-title').textContent = cur.title || '';
        chip.querySelector('.gw-ico').innerHTML = CHIP_ICON;
        setOverlay(show && !cur.minimized);
        const wasHidden = !chip.classList.contains('show');
        chip.classList.toggle('show', show && cur.minimized);
        if (show && cur.minimized && wasHidden) restorePos();
    }
    function renderBody() {
        if (!cur) return;
        const body = overlay.querySelector('.gw-body'), keep = body.scrollTop;
        try { cur.render(body, api); } catch (e) { console.warn('[GameWindow] render', e); }
        body.scrollTop = keep;
    }
    // 手机（尤其是 iOS Safari）上：窗口从 display:none 切出来、内容又是在隐藏时写进去的，窗口里「一直循环」的小动画
    // 偶尔不会启动，只有第一次打开的游戏看得到。这里在窗口真正显示出来之后，把循环动画重新启动一遍。
    function kickAnims() {
        if (!overlay) return;
        const run = () => {
            const body = overlay.querySelector('.gw-body'); if (!body || !overlay.classList.contains('show')) return;
            body.querySelectorAll('*').forEach(el => {
                const cs = getComputedStyle(el);
                if (cs.animationName === 'none' || cs.animationIterationCount.indexOf('infinite') < 0) return;
                el.style.animation = 'none'; void el.offsetWidth; el.style.animation = '';
            });
        };
        requestAnimationFrame(() => requestAnimationFrame(run));
        setTimeout(run, 480);   // 窗口弹出动画（0.38s）结束后再补一次
    }
    // 求提示：悄悄在聊天记录里留一条看不见的通知（和游戏里其他隐藏消息一样，调试模式里看得到），再让对方回复一次
    async function sendHint(kind) {
        if (!cur || typeof cur.hint !== 'function') return;
        const chat = (db.characters || []).find(c => c.id === cur.chatId);
        if (!chat) return;
        if (typeof isGenerating !== 'undefined' && isGenerating) { if (typeof showToast === 'function') showToast('对方正在回复，稍后再试'); return; }
        let ctx = null;
        try { ctx = cur.hint(kind, chat); } catch (e) { console.warn('[GameWindow] hint', e); }
        if (ctx && typeof ctx === 'object' && ctx.no) { if (typeof showToast === 'function') showToast(ctx.no); return; }
        if (!ctx) { if (typeof showToast === 'function') showToast('现在还不能求提示'); return; }
        const M = chat.myName || '对方';
        const ask = kind === 'help' ? `${M}希望你帮ta一把，给一点提示或线索` : `${M}希望你手下留情，放放水`;
        const t = `[system: ${M}在小游戏「${cur.title}」里点了求提示：${ask}。${ctx}${kind === 'help' ? `请你在聊天里用自己的口吻，把上面这条线索明确地告诉${M}，让${M}确实得到这条信息；除这条线索外，不要说出其他答案、秘密或规则。` : `请你在聊天里用自己的口吻，说明你对${M}手下留情了，并把上面给出的帮助明确告诉${M}；除此之外，不要说出其他答案、秘密或规则。`}]`;
        const now = Date.now(), chatId = cur.chatId;
        chat.history.push({ id: `msg_context_${now}_${Math.random()}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now });
        try { await saveData(); } catch (e) { }
        renderBody();   // 游戏里的线索 / 标记马上显示出来
        if (typeof showToast === 'function') showToast('已通知对方');
        api.minimize();
        if (typeof getAiReply === 'function') { try { await getAiReply(chatId, 'private'); } catch (e) { console.warn('[GameWindow] hint reply', e); } }
    }
    const api = {
        open(opts) {
            build();
            cur = Object.assign({ minimized: false, badge: false }, opts);
            renderBody(); paint(); kickAnims();
            if (!timer) timer = setInterval(paint, 600); // 切到别的聊天/页面时自动藏起来，回来再出现
        },
        update(id) { if (cur && (!id || cur.id === id)) { renderBody(); paint(); } },
        // 缩小；如果游戏已经没在进行（canClose 返回 true），就直接关掉，免得留一个没用的悬浮条
        minimize() { if (!cur) return; if (typeof cur.canClose === 'function' && cur.canClose()) { cur = null; paint(); return; } cur.minimized = true; paint(); },
        expand() { if (!cur) return; cur.minimized = false; cur.badge = false; renderBody(); paint(); kickAnims(); },
        close() { cur = null; paint(); },
        setBadge() { /* 不再显示小红点 */ },
        isOpen(id) { return !!cur && (!id || cur.id === id); },
        isMinimized(id) { return !!cur && cur.id === id && cur.minimized; }
    };
    window.GameWindow = api;
})();
