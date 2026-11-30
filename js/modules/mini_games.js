// 小游戏：聊天拓展里的「小游戏」按钮，点开选玩法。目前有「骰子」（还原微信的掷骰子）。
// 点数一律由程序随机，用户和 char 都一样；结果会写进聊天记录，char 的上下文里能看到。
// 消息文本格式：[名字掷了骰子：4点] / [名字掷了2颗骰子：3点、5点]
// char 想掷时只写 [名字掷骰子] 或 [名字掷2颗骰子]，点数由系统补，AI 写了数字也会被忽略。
(function () {
    'use strict';
    const STYLE_ID = 'mini-games-style';
    const DICE_RE = /^\[([^\[\]：:]{1,40}?)[掷擲]了(?:(\d)[颗顆])?骰子[：:]\s*(\d)[点點](?:[、,，]\s*(\d)[点點])?\]$/;
    const AI_DICE_RE = /^\[([^\[\]：:]{1,40}?)[掷擲](?:了)?(?:(\d)[颗顆])?骰子(?:[：:][^\[\]]*)?\]$/;
    window.__diceFresh = window.__diceFresh || new Set();

    const ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" style="color:#555;"><path d="M0 0h24v24H0z" fill="none" /><g fill="none"><path fill="currentColor" d="M22.28 16.68q.1-.26.1-.54v-.67c0-4.1 0-6.15-.96-7.63a6 6 0 0 0-1.79-1.8C18.15 5.1 16.1 5.1 12 5.1s-6.15 0-7.63.96a6 6 0 0 0-1.79 1.79c-.96 1.48-.96 3.53-.96 7.63v.46q0 .49.24.92l.23.43a3.1 3.1 0 0 0 4.8.83l.47-.42c.29-.26.43-.39.59-.5a4 4 0 0 1 1.98-.75c.19-.02.38-.02.77-.02h1.9c.81 0 1.22 0 1.6.08a4 4 0 0 1 .8.25c.37.16.7.39 1.37.85l.83.58c.57.4 1.25.6 1.94.6h.15a3.2 3.2 0 0 0 3-2.1" opacity=".2" /><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M6.28 10.83h4.26M8.4 12.96V8.7" /><path fill="currentColor" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M15.4 12.31a.42.42 0 1 1-.85 0a.42.42 0 0 1 .84 0m2.33-2.96a.42.42 0 1 1-.84 0a.42.42 0 0 1 .84 0" /><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M19.25 19.04a2.84 2.84 0 0 0 2.82-3.11l-.21-2.22c-.31-3.17-.47-4.75-1.2-5.94a6 6 0 0 0-2.45-2.22c-1.25-.62-2.85-.62-6.03-.62h-.35c-3.18 0-4.77 0-6.03.62a6 6 0 0 0-2.44 2.21c-.74 1.19-.9 2.77-1.2 5.94l-.23 2.19a2.87 2.87 0 0 0 4.89 2.32l.45-.45c.41-.4.62-.61.85-.77a3 3 0 0 1 1.13-.46c.27-.06.56-.06 1.15-.06h3.26c.58 0 .87 0 1.15.06a3 3 0 0 1 1.12.46c.23.16.44.36.85.77l.47.46c.53.53 1.25.82 2 .82" /></g></svg>`;

    const DICE_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" style="color:#555;"><path d="M0 0h24v24H0z" fill="none" /><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2"><rect width="18" height="18" x="3" y="3" stroke-linejoin="round" rx="2" /><path d="M12.25 11.75v.5m-4-4.5v.5m7.5 7.5v.5M8 8h.5m3.5 4h.5m3 4h.5" /></g></svg>`;
    const BC_ICON = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="3.5 6 17 12" width="1em" height="1em"><path fill="#52525b" d="M5.5 15v-4.5H4V9h3v6zM9 15v-3.5h3v-1H9V9h4.5v3.5h-3v1h3V15zm6 0v-1.5h3v-1h-2v-1h2v-1h-3V9h4.5v6z"/></svg>`;
    const WITCH_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none" /><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><circle cx="8" cy="3.5" r=".5" /><circle cx="14" cy="6" r="2" /><path d="M19 2h.01M22 8H2m5 4V8m4 2V8M4.4 8C2.9 9.5 2 11.4 2 13.5C2 18.2 6.5 22 12 22s10-3.8 10-8.5c0-2.1-.9-4-2.4-5.5M5 20l-1 2m15-2l1 2" /></g></svg>`;
    const GHOST_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 32 32"><path d="M0 0h32v32H0z" fill="none" /><g fill="currentColor"><path d="M17.5 19c0 .69-.673 1.25-1.5 1.25s-1.5-.56-1.5-1.25z" /><path d="M16.736 9.74a1.25 1.25 0 1 0-1.471 0l-.5 2.053c-1.352-1.025-3.524-1.148-5 .176l-1.187 1.075a1.25 1.25 0 1 0 .89.923l.91-.532c.745-.432 1.622.043 1.622.834v3.896l-2.465 2.277l-.005.004c-.499.467-.702 1.215-.364 1.903c.323.67 1.008.951 1.597.951h1.239l.002 1.058v.018c.03.767.577 1.304 1.155 1.513a1.78 1.78 0 0 0 1.777-.315l1.06-.812l1.056.817c.481.395 1.17.544 1.811.294c.54-.206 1.137-.76 1.137-1.564V23.3h1.294c.78-.024 1.334-.572 1.565-1.077l.003-.006c.304-.675.086-1.415-.426-1.871L20 18.17V15h-.001v-.73c0-.792 1.007-1.267 1.75-.835l.8.467a1.25 1.25 0 1 0 .963-.88L22.35 11.97c-1.51-1.358-3.754-1.194-5.095-.095zm2.256 5.908v2.436H19v.259c0 .647-.271 1.268-.738 1.747c-.538.547-1.335.91-2.262.91c-.914 0-1.707-.36-2.247-.903c-.475-.48-.753-1.106-.753-1.754v-.259h.008v-2.42c.777-.41 1.834-.664 3.003-.664c1.156 0 2.206.246 2.981.648m.85 3.721l1.928 1.723c.222.198.286.48.18.715c-.116.254-.38.484-.687.493H19v2.01c0 .272-.222.527-.497.63a.82.82 0 0 1-.825-.141L16 23.5l-1.695 1.299a.78.78 0 0 1-.805.15c-.286-.103-.485-.339-.496-.611L13 22.3h-2.237c-.307 0-.582-.145-.698-.39c-.127-.253-.063-.536.148-.733l1.95-1.801C12.652 20.89 14.188 22 16 22c1.756 0 3.242-1.026 3.782-2.46a4 4 0 0 0 .06-.17" /><path d="M6.5 1A2.5 2.5 0 0 0 4 3.5v25A2.5 2.5 0 0 0 6.5 31h19a2.5 2.5 0 0 0 2.5-2.5v-25A2.5 2.5 0 0 0 25.5 1zM6 3.5a.5.5 0 0 1 .5-.5h19a.5.5 0 0 1 .5.5v25a.5.5 0 0 1-.5.5h-19a.5.5 0 0 1-.5-.5z" /></g></svg>`;
    window.__gmIcons = { ghost: GHOST_ICON, witch: WITCH_ICON };
    const roll = () => { try { const a = new Uint32Array(1); crypto.getRandomValues(a); return (a[0] % 6) + 1; } catch (e) { return Math.floor(Math.random() * 6) + 1; } };
    const getChat = () => (typeof currentChatId === 'undefined') ? null : (currentChatType === 'group' ? (db.groups || []).find(g => g.id === currentChatId) : (db.characters || []).find(c => c.id === currentChatId));

    function css() {
        if (document.getElementById(STYLE_ID)) return;
        const s = document.createElement('style'); s.id = STYLE_ID;
        s.textContent = `
        .dice-bubble{display:flex;gap:10px;align-items:center;background:transparent !important;box-shadow:none !important;padding:4px 6px !important;}
        .dice-wrap{width:50px;height:54px;display:grid;place-items:center;perspective:260px;transform-origin:50% 76%;will-change:transform;}
        .dice-cube{position:relative;width:36px;height:36px;transform-style:preserve-3d;transform:rotateX(-50deg) rotateY(45deg);}
        .dice-core{position:absolute;left:1px;top:1px;width:34px;height:34px;transform-style:preserve-3d;}
        .dice-core-face{position:absolute;inset:0;background:linear-gradient(145deg,#f8f8f8,#e3e3e3);backface-visibility:hidden;}
        .dice-core-face.front{transform:translateZ(17px);background:linear-gradient(145deg,#eee,#dcdcdc);}
        .dice-core-face.back{transform:rotateY(180deg) translateZ(17px);}
        .dice-core-face.right{transform:rotateY(90deg) translateZ(17px);background:linear-gradient(145deg,#e8e8e8,#d1d1d1);}
        .dice-core-face.left{transform:rotateY(-90deg) translateZ(17px);}
        .dice-core-face.top{transform:rotateX(90deg) translateZ(17px);background:linear-gradient(145deg,#fff,#ededed);}
        .dice-core-face.bottom{transform:rotateX(-90deg) translateZ(17px);background:linear-gradient(145deg,#ddd,#ccc);}
        .dice-face{position:absolute;inset:-1px;box-sizing:border-box;border:0;border-radius:8px;background:linear-gradient(145deg,#fff,#ededed);box-shadow:inset 0 1px 2px rgba(255,255,255,.72),inset 0 -2px 4px rgba(0,0,0,.055);backface-visibility:hidden;}
        .dice-face.front{transform:translateZ(18px);background:linear-gradient(145deg,#f5f5f5,#dedede);}
        .dice-face.back{transform:rotateY(180deg) translateZ(18px);}
        .dice-face.right{transform:rotateY(90deg) translateZ(18px);background:linear-gradient(145deg,#ededed,#d1d1d1);}
        .dice-face.left{transform:rotateY(-90deg) translateZ(18px);background:linear-gradient(145deg,#f1f1f1,#dadada);}
        .dice-face.top{transform:rotateX(90deg) translateZ(18px);background:linear-gradient(145deg,#fff,#e9e9e9);}
        .dice-face.bottom{transform:rotateX(-90deg) translateZ(18px);background:linear-gradient(145deg,#ddd,#cecece);}
        .dice-pip{position:absolute;width:5.5px;height:5.5px;border-radius:50%;background:#242424;transform:translate(-50%,-50%);box-shadow:inset 0 1px 1px rgba(255,255,255,.18);}
        .dice-pip.red{background:#e0483f;}
        .dice-wrap.rolling{animation:diceBounce .84s cubic-bezier(.22,.72,.28,1) both;}
        .dice-wrap.rolling .dice-cube{animation:dice3DRoll .84s cubic-bezier(.28,.68,.24,1) both;}
        .dice-wrap.land{animation:diceSettle .34s cubic-bezier(.2,.75,.3,1) both;}
        @keyframes diceBounce{0%,100%{transform:translateY(0) scale(1)}12%{transform:translateY(-9px) scale(.98,1.04)}28%{transform:translateY(1px) scale(1.03,.97)}45%{transform:translateY(-11px) scale(.98,1.03)}62%{transform:translateY(1px) scale(1.03,.97)}78%{transform:translateY(-4px) scale(1,1.02)}91%{transform:translateY(1px) scale(.98,1.02)}}
        .dice-wrap.rolling .dice-face{animation:diceMotionBlur .84s linear both;}
        @keyframes dice3DRoll{0%{transform:rotateX(-50deg) rotateY(45deg) rotateZ(0)}12%{transform:rotateX(10deg) rotateY(105deg) rotateZ(45deg)}28%{transform:rotateX(65deg) rotateY(195deg) rotateZ(110deg)}45%{transform:rotateX(150deg) rotateY(285deg) rotateZ(200deg)}62%{transform:rotateX(230deg) rotateY(350deg) rotateZ(280deg)}78%{transform:rotateX(290deg) rotateY(395deg) rotateZ(340deg)}91%,100%{transform:rotateX(310deg) rotateY(405deg) rotateZ(360deg)}}
        @keyframes diceMotionBlur{0%,100%{filter:blur(0)}12%{filter:blur(.3px)}28%{filter:blur(.45px)}45%{filter:blur(.5px)}62%{filter:blur(.4px)}78%{filter:blur(.15px)}}
        @keyframes diceSettle{0%{transform:translateY(-3px) scale(1.02)}45%{transform:translateY(1px) scale(.94,1.05)}72%{transform:translateY(-2px) scale(1.01,.99)}100%{transform:none}}
        #gm-page .gm-share,#gw-overlay .gm-share{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-top:16px;padding-top:12px;border-top:1px solid #f0f0f0;font-size:13px;color:#444;}
        #gm-page .gm-recs{margin-top:14px;padding-top:10px;border-top:1px solid #f0f0f0;}#gm-page .gm-recs{margin-top:0;padding-top:0;border-top:0;}#gm-page .gm-recs-h{font-size:16px;font-weight:600;color:#333;margin-bottom:6px;display:flex;align-items:center;gap:6px;}#gm-page .gm-back{font-size:24px;line-height:1;color:#666;cursor:pointer;padding:0 6px 3px 0;}#gm-page .gm-recent{display:flex;align-items:center;justify-content:space-between;margin-top:12px;padding-top:12px;border-top:1px solid #f0f0f0;font-size:13px;color:#444;cursor:pointer;}#gm-page .gm-recent span{color:#aaa;}#gm-page .gm-recs-b{max-height:340px;overflow-y:auto;-webkit-overflow-scrolling:touch;}#gm-page .gm-rec{display:flex;align-items:center;gap:8px;padding:5px 0;font-size:12px;color:#666;line-height:1.4;}#gm-page .gm-rec-t{color:#aaa;width:78px;flex:none;}#gm-page .gm-rec-g{flex:1;min-width:0;}#gm-page .gm-rec-g small{margin-left:5px;color:#aaa;font-size:11px;}#gm-page .gm-rec-w{flex:none;color:#444;}#gm-page .gm-recs-h small{font-size:11px;color:#bbb;font-weight:400;margin-left:2px;}#gm-page .gm-rec{user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;}#gm-page .gm-rec-del{display:none;flex:none;border:none;border-radius:8px;padding:4px 9px;font-size:12px;background:#f5f5f5;color:#e5736f;cursor:pointer;font-family:inherit;}#gm-page .gm-rec.show-del .gm-rec-del{display:inline-block;}#gm-page .gm-rec.show-del .gm-rec-w{display:none;}#gm-page .gm-rec-empty{font-size:12px;color:#bbb;padding:6px 0;}
        #gw-overlay .gm-sub{font-size:12px;color:#999;line-height:1.6;margin:2px 0 10px;}#gw-overlay .gm-roll{text-align:center;padding:12px 0;border-radius:12px;background:var(--primary-color,#cee4f1);color:var(--text-color,#2a3032);font-size:15px;cursor:pointer;user-select:none;-webkit-user-select:none;}

        #gw-overlay .gm-sub{text-align:center;color:#999;margin:2px 0 14px;line-height:1.7;}
        #gw-overlay .gm-roll{background:#2a2a2e;color:#fff;letter-spacing:2px;font-size:14px;border-radius:14px;padding:12px 0;transition:transform .12s,opacity .12s;}
        #gw-overlay .gm-roll:active{transform:scale(.98);opacity:.85;}
        #gm-page .gm-share small,#gw-overlay .gm-share small{display:block;font-size:11px;color:#aaa;margin-top:2px;line-height:1.4;}
        #gm-page{position:fixed;inset:0;z-index:9050;display:none;overflow:hidden;background:linear-gradient(165deg,#fbfbfc 0%,#eff0f4 100%);color:#2a2a2e;}
        #gm-page.show{display:block;animation:gmp-fade .45s ease both;}
        #gm-page.closing{display:block;opacity:0;transition:opacity .25s ease;}
        @keyframes gmp-fade{from{opacity:0}}
        #gm-page .gmp-orb{position:absolute;border-radius:50%;filter:blur(42px);opacity:.7;pointer-events:none;animation:gmp-drift 14s ease-in-out infinite alternate;}
        #gm-page .gmp-orb.a{width:260px;height:260px;left:-80px;top:-60px;background:#e2e6f2;}
        #gm-page .gmp-orb.b{width:300px;height:300px;right:-110px;bottom:-90px;background:#efe7e6;animation-delay:-6s;}
        @keyframes gmp-drift{from{transform:translate(0,0)}to{transform:translate(34px,24px)}}
        #gm-page .gmp-head{position:absolute;top:0;left:0;right:0;z-index:5;display:flex;align-items:center;padding:calc(max(env(safe-area-inset-top,0px),20px) + 12px) 14px 8px;opacity:0;transition:opacity .5s;}
        #gm-page.scene .gmp-head{opacity:1;}
        #gm-page .gmp-hb{width:34px;height:34px;display:flex;align-items:center;justify-content:center;font-size:22px;color:#444;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;}
        #gm-page .gmp-intro{position:absolute;inset:0;z-index:6;display:flex;flex-direction:column;align-items:center;justify-content:center;transition:opacity .6s ease;}
        #gm-page .gmp-intro.out{opacity:0;pointer-events:none;}
        #gm-page .gm-win{position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;padding:calc(max(env(safe-area-inset-top,0px),20px) + 62px) 20px calc(env(safe-area-inset-bottom,0px) + 24px);box-sizing:border-box;text-align:left;}
        #gm-page .gmp-h1{font-size:24px;font-weight:600;letter-spacing:3px;color:#222;opacity:0;}
        #gm-page .gmp-h1s{font-size:12px;color:#a0a0a6;letter-spacing:1px;margin:6px 0 22px;opacity:0;}
        #gm-page.scene .gmp-h1{animation:gmp-up .7s cubic-bezier(.2,.8,.3,1) .05s both;}
        #gm-page.scene .gmp-h1s{animation:gmp-up .7s cubic-bezier(.2,.8,.3,1) .15s both;}
        @keyframes gmp-up{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}
        #gm-page .gmp-stage{position:relative;width:260px;height:200px;}
        #gm-page .gmp-glow{position:absolute;left:50%;top:50%;width:230px;height:230px;margin:-125px 0 0 -115px;border-radius:50%;background:radial-gradient(circle,rgba(255,255,255,.95) 0%,rgba(255,255,255,0) 68%);opacity:0;animation:gmp-glow 1.2s ease .5s forwards;}
        @keyframes gmp-glow{to{opacity:1}}
        #gm-page .gmp-fan{position:absolute;inset:0;animation:gmp-float 2.8s ease-in-out 1.9s infinite alternate;}
        @keyframes gmp-float{from{translate:0 0}to{translate:0 -6px}}
        #gm-page .gmp-fc{position:absolute;left:50%;bottom:34px;width:70px;height:100px;margin-left:-35px;box-sizing:border-box;overflow:hidden;border-radius:16px;transform-origin:50% 145%;display:flex;align-items:center;justify-content:center;color:var(--ink);background:linear-gradient(150deg,var(--c1),var(--c2));border:1px solid rgba(255,255,255,.95);box-shadow:0 12px 24px rgba(40,40,60,.11),inset 0 1px 0 rgba(255,255,255,.85);opacity:0;animation:gmp-rise .6s cubic-bezier(.2,.9,.3,1) calc(.1s + var(--i) * .07s) both,gmp-spread .85s cubic-bezier(.2,1.25,.4,1) .9s both;}
        @keyframes gmp-rise{from{opacity:0;translate:0 90px}to{opacity:1;translate:0 0}}
        @keyframes gmp-spread{from{rotate:0deg}to{rotate:var(--r)}}
        #gm-page .gmp-fc::before{content:"";position:absolute;left:9px;top:9px;width:6px;height:6px;border-radius:50%;background:currentColor;opacity:.32;}
        #gm-page .gmp-fc::after{content:"";position:absolute;inset:0;background:linear-gradient(115deg,transparent 34%,rgba(255,255,255,.8) 50%,transparent 66%);transform:translateX(-135%);animation:gmp-shine .95s ease calc(1.65s + var(--i) * .1s) both;}
        @keyframes gmp-shine{from{transform:translateX(-135%)}to{transform:translateX(135%)}}
        #gm-page .gmp-fc svg{width:30px;height:30px;opacity:.38;fill:none;stroke:currentColor;stroke-width:1.7;stroke-linecap:round;stroke-linejoin:round;}
        #gm-page .gmp-star{position:absolute;width:var(--s,14px);height:var(--s,14px);fill:var(--c);opacity:0;animation:gmp-twk 2.2s ease-in-out calc(1.35s + var(--d)) infinite;}
        @keyframes gmp-twk{0%{opacity:0;transform:scale(.2) rotate(0)}50%{opacity:1;transform:scale(1) rotate(90deg)}100%{opacity:0;transform:scale(.3) rotate(180deg)}}
        #gm-page .gmp-t{margin-top:22px;display:flex;justify-content:center;gap:2px;font-size:23px;font-weight:600;color:#222;letter-spacing:8px;padding-left:8px;}
        #gm-page .gmp-t span{display:inline-block;opacity:0;animation:gmp-char .75s cubic-bezier(.2,.9,.3,1) calc(1.3s + var(--k) * .1s) both;}
        @keyframes gmp-char{from{opacity:0;transform:translateY(20px) scale(.9);filter:blur(6px)}to{opacity:1;transform:none;filter:blur(0)}}
        #gm-page .gmp-s{margin-top:10px;font-size:12px;letter-spacing:3px;color:#a0a0a6;opacity:0;animation:gmp-sin .8s ease 1.85s forwards;}
        @keyframes gmp-sin{to{opacity:1}}
        #gm-page .gmp-intro .gmp-stage{transition:transform .6s ease;}
        #gm-page .gmp-intro.out .gmp-stage{transform:scale(1.12) translateY(-8px);}
        #gm-page .gmp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;}
        #gm-page .gmp-card{position:relative;aspect-ratio:1/1;box-sizing:border-box;overflow:hidden;padding:15px 15px 14px;border-radius:24px;display:flex;flex-direction:column;justify-content:space-between;color:var(--ink,#333);background:linear-gradient(150deg,var(--c1,#eceef4),var(--c2,#f8f8fb));border:1px solid rgba(255,255,255,.9);box-shadow:0 10px 24px rgba(40,40,60,.07),inset 0 1px 0 rgba(255,255,255,.85);cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent;opacity:0;transition:scale .18s cubic-bezier(.2,.9,.3,1),box-shadow .18s;}
        #gm-page.scene .gmp-card{animation:gmp-up .75s cubic-bezier(.2,.9,.3,1) calc(var(--i) * 90ms + .25s) both;}
        #gm-page .gmp-card:active{scale:.955;box-shadow:0 4px 12px rgba(40,40,60,.07),inset 0 1px 0 rgba(255,255,255,.85);}
        #gm-page .gmp-mark{position:absolute;right:-16px;bottom:-18px;font-size:112px;line-height:0;opacity:.12;transform:rotate(-14deg);pointer-events:none;transition:transform .5s cubic-bezier(.2,.9,.3,1);}
        #gm-page .gmp-mark svg{display:block;}
        #gm-page .gmp-card:active .gmp-mark{transform:rotate(-3deg) scale(1.1);}
        #gm-page .gmp-ci{position:relative;width:48px;height:48px;border-radius:16px;background:rgba(255,255,255,.74);box-shadow:0 3px 10px rgba(40,40,60,.06);font-size:27px;display:flex;align-items:center;justify-content:center;flex:none;}
        #gm-page .gmp-ci svg{display:block;}
        #gm-page .gmp-tx{position:relative;}
        #gm-page .gmp-card b{display:block;font-size:16px;font-weight:600;letter-spacing:.5px;color:#222;}
        #gm-page .gmp-card small{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden;margin-top:5px;font-size:11.5px;line-height:1.5;color:rgba(40,40,52,.56);}
        #gm-page .gmp-card.wide{grid-column:1 / -1;aspect-ratio:auto;min-height:104px;flex-direction:row;justify-content:flex-start;align-items:center;gap:14px;padding:16px;}
        #gm-page .gmp-card.wide .gmp-tx{flex:1;min-width:0;padding-right:46px;}
        #gm-page .gmp-card.wide small{-webkit-line-clamp:2;}
        #gm-page .gmp-card.wide .gmp-mark{right:-10px;bottom:auto;top:50%;margin-top:-56px;font-size:104px;}
        #gm-page .gmp-live{position:absolute;top:15px;right:15px;width:9px;height:9px;border-radius:50%;background:#34c759;animation:gmp-pulse 1.8s ease-out infinite;}
        @keyframes gmp-pulse{0%{box-shadow:0 0 0 0 rgba(52,199,89,.55)}100%{box-shadow:0 0 0 10px rgba(52,199,89,0)}}
        #gm-page .gm-recent{margin-top:20px;}
        #gm-page .gm-recent{opacity:0;}
        #gm-page.scene .gm-recent{animation:gmp-up .7s ease .55s both;}`;
        document.head.appendChild(s);
    }

    // ---------- 骰子外观：六个独立立方体面，旋转时会真正翻出不同骰面 ----------
    const PIPS = { 1: [4], 2: [0, 8], 3: [0, 4, 8], 4: [0, 2, 6, 8], 5: [0, 2, 4, 6, 8], 6: [0, 2, 3, 5, 6, 8] };
    const seedOf = str => { let h = 2166136261; for (const ch of String(str || '')) { h ^= ch.charCodeAt(0); h = Math.imul(h, 16777619); } return h >>> 0; };
    function diceFaces(n, seed) {
        const pool = [1, 2, 3, 4, 5, 6].filter(x => x !== n && x !== 7 - n);
        const l = pool[(seed >>> 3) % 4], rp = pool.filter(x => x !== l && x !== 7 - l), r = rp[(seed >>> 7) % 2];
        return { front:l, back:7-l, right:r, left:7-r, top:n, bottom:7-n };
    }
    function dicePips(value) {
        const positions = [27, 50, 73];
        return PIPS[value].map(i => `<i class="dice-pip${value === 1 ? ' red' : ''}" style="left:${positions[i % 3]}%;top:${positions[Math.floor(i / 3)]}%"></i>`).join('');
    }
    function diceHtml(n, seed) {
        const faces = diceFaces(n, seed);
        const faceHtml = Object.entries(faces).map(([side, value]) => `<div class="dice-face ${side}">${dicePips(value)}</div>`).join('');
        const coreHtml = Object.keys(faces).map(side => `<div class="dice-core-face ${side}"></div>`).join('');
        return `<div class="dice-cube" aria-hidden="true"><div class="dice-core">${coreHtml}</div>${faceHtml}</div>`;
    }
    function updateDiceFaces(w, n, seed) {
        const cube = w.querySelector('.dice-cube');
        if (!cube) return;
        const faces = diceFaces(n, seed);
        Object.entries(faces).forEach(([side, value]) => {
            const face = cube.querySelector(`.dice-face.${side}`);
            if (face) face.innerHTML = dicePips(value);
        });
    }
    // 供 chat_render 调用：把一条骰子消息画成气泡里的骰子（刚掷出时先抖动、点数乱跳，再落定）
    window.renderDiceInto = function (el, nums, fresh, seedKey) {
        css();
        el.classList.add('dice-bubble');
        const seed = seedOf(seedKey);
        el.innerHTML = nums.map((n, k) => `<div class="dice-wrap" data-n="${n}" data-k="${k}">${diceHtml(n, seed + k * 977)}</div>`).join('');
        if (!fresh) return;
        const wraps = Array.from(el.querySelectorAll('.dice-wrap'));
        wraps.forEach(w => { w.classList.add('rolling'); updateDiceFaces(w, roll(), Math.floor(Math.random() * 1e6)); });
        const t = setInterval(() => wraps.forEach(w => { if (w.classList.contains('rolling')) updateDiceFaces(w, roll(), Math.floor(Math.random() * 1e6)); }), 48);
        wraps.forEach((w, i) => setTimeout(() => {
            w.classList.remove('rolling'); updateDiceFaces(w, +w.dataset.n, seed + (+w.dataset.k) * 977); w.classList.add('land');
            if (i === wraps.length - 1) { clearInterval(t); if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('light'); }
        }, 840 + i * 140));
    };
    window.parseDiceMessage = function (content) {
        const m = String(content || '').trim().match(DICE_RE);
        if (!m) return null;
        const nums = [+m[3]]; if (m[4]) nums.push(+m[4]);
        if (nums.some(n => n < 1 || n > 6)) return null;
        return { name: m[1], nums };
    };

    function diceText(name, nums) {
        return nums.length > 1 ? `[${name}掷了${nums.length}颗骰子：${nums.map(n => n + '点').join('、')}]` : `[${name}掷了骰子：${nums[0]}点]`;
    }

    // ---------- 用户掷 ----------
    async function userRoll(count, preset, silent) {
        const chat = getChat(); if (!chat) return;
        const myName = currentChatType === 'private' ? (chat.myName || '我') : ((chat.me && chat.me.nickname) || '我');
        const nums = preset || Array.from({ length: count }, roll);
        const content = diceText(myName, nums);
        const msg = { id: `msg_${Date.now()}`, role: 'user', content, parts: [{ type: 'text', text: content }], timestamp: Date.now() };
        if (currentChatType === 'group') msg.senderId = 'user_me';
        chat.history.push(msg);
        if (!silent) window.__diceFresh.add(msg.id);
        addMessageBubble(msg, currentChatId, currentChatType);
        await saveData();
        if (typeof renderChatList === 'function') renderChatList();
        if (typeof showPanel === 'function') showPanel('none');
    }

    // ---------- char 掷（由 chat_ai.js 调用；返回 true 表示这条已处理） ----------
    window.gameHandleAiItem = function (chat, text, chatId, chatType, item) {
        try {
            if (chatType !== 'private') return false;
            if (typeof bcHandleAiItem === 'function' && bcHandleAiItem(chat, text, chatId, chatType, item)) return true;
            if (typeof ghostHandleAiItem === 'function' && ghostHandleAiItem(chat, text, chatId, chatType, item)) return true;
            if (typeof monoHandleAiItem === 'function' && monoHandleAiItem(chat, text, chatId, chatType, item)) return true;
            const m = String(text || '').trim().match(AI_DICE_RE);
            if (!m) return false;
            if (chat.gameAiEnabled === false) return true; // 关了就丢掉
            const nums = [roll()]; // 只有一颗；AI 写的数量和点数都会被忽略
            const content = diceText(chat.realName || chat.remarkName || m[1], nums);
            const msg = { id: `msg_${Date.now()}_${Math.random()}`, role: 'assistant', content, parts: [{ type: 'text', text: content }], timestamp: Date.now() };
            chat.history.push(msg);
            window.__diceFresh.add(msg.id);
            addMessageBubble(msg, chatId, chatType);
            return true;
        } catch (e) { return false; }
    };

    window.gamePromptText = function (character) {
        try {
            if (!character) return '';
            const bcText = ((typeof bcPromptText === 'function') ? bcPromptText(character) : '') + ((typeof ghostPromptText === 'function') ? ghostPromptText(character) : '') + ((typeof witchPromptText === 'function') ? witchPromptText(character) : '') + ((typeof flipPromptText === 'function') ? flipPromptText(character) : '') + ((typeof monoPromptText === 'function') ? monoPromptText(character) : '');
            if (character.gameAiEnabled === false) return bcText; // 关掉的只是“TA 主动掷骰子”，1A2B/抽鬼牌不受影响
            const me = character.myName || '对方', you = character.realName;
            return `[小游戏·骰子] 想和${me}玩骰子时，单独发一条 [${you}掷骰子]，点数由系统决定，不要自己写点数。[${me}掷了骰子：N点] 是${me}的结果，自然回应即可。别频繁提议。\n\n` + bcText;
        } catch (e) { return ''; }
    };
    window.gameLastMessageText = content => window.parseDiceMessage(content) ? '[骰子]' : null;

    // ---------- 弹窗 ----------
    const BACK_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none" /><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="m11 5l-7 7l7 7m-7-7h16" /></svg>`;
    // ---------- 小游戏页面：全屏页，进入时有开场动画，然后直接变成游戏列表（和留言纸条同一类做法） ----------
    let gmpTimer = null;
    // 开屏动画（通用，不依赖任何具体游戏）：一叠空白卡片从下面滑入 → 像手牌一样扇形展开 → 卡面扫过高光，周围星光闪烁 → 标题一个字一个字浮出来
    function introHtml() {
        const SH = [
            '<circle cx="12" cy="12" r="8"/>',
            '<path d="M12 3l9 9-9 9-9-9z"/>',
            '<path d="M12 4.5l8.5 14.5h-17z"/>',
            '<rect x="4.5" y="4.5" width="15" height="15" rx="3.5"/>',
            '<path d="M12 4v16M4 12h16"/>'
        ];
        const cards = [['#dfe5f6', '#f1f4fb', '#3a4468'], ['#f4e1d8', '#fbefe9', '#6b4a3d'], ['#e6dff4', '#f4f0fb', '#4f4470'], ['#d8eadf', '#ecf6f0', '#36574a'], ['#f3ead0', '#fbf6e6', '#6b5a2e']];
        const fan = cards.map((c, i) => `<div class="gmp-fc" style="--i:${i};--r:${(i - 2) * 15}deg;--c1:${c[0]};--c2:${c[1]};--ink:${c[2]};z-index:${5 - Math.abs(i - 2)}"><svg viewBox="0 0 24 24">${SH[i]}</svg></div>`).join('');
        const STAR = '<path d="M12 2c.9 5.2 4.8 9.1 10 10-5.2.9-9.1 4.8-10 10-.9-5.2-4.8-9.1-10-10 5.2-.9 9.1-4.8 10-10z"/>';
        const stars = [[8, 22, 14, '#c9d3f0', 0], [90, 14, 10, '#f0c9b8', .35], [96, 58, 16, '#d4c8ee', .7], [4, 62, 9, '#f3dc9e', 1.05], [14, 90, 12, '#bfe0cf', 1.4], [84, 88, 9, '#c9d3f0', 1.75]]
            .map(a => `<svg class="gmp-star" viewBox="0 0 24 24" style="left:${a[0]}%;top:${a[1]}%;--s:${a[2]}px;--c:${a[3]};--d:${a[4]}s">${STAR}</svg>`).join('');
        const title = Array.from('小游戏').map((c, k) => `<span style="--k:${k}">${c}</span>`).join('');
        return `<div class="gmp-stage"><i class="gmp-glow"></i>${stars}<div class="gmp-fan">${fan}</div></div><div class="gmp-t">${title}</div><div class="gmp-s">选一个来玩</div>`;
    }

    function gmpClose(instant) {
        const m = document.getElementById('gm-page'); if (!m) return;
        clearTimeout(gmpTimer);
        if (instant) { m.classList.remove('show', 'scene', 'closing'); return; }
        m.classList.remove('show'); m.classList.add('closing');
        setTimeout(() => m.classList.remove('closing', 'scene'), 280);
    }
    function gmpContent(chat) {
        const priv = currentChatType === 'private', nm = (chat && (chat.remarkName || chat.realName)) || 'TA';
        const live = id => (window.GameWindow && typeof GameWindow.isOpen === 'function' && GameWindow.isOpen(id)) ? '<i class="gmp-live"></i>' : '';
        const card = (id, ico, name, desc, i, c1, c2, ink, wide) => `<div class="gmp-card${wide ? ' wide' : ''}" data-game="${id}" style="--i:${i};--c1:${c1};--c2:${c2};--ink:${ink}"><span class="gmp-mark">${ico}</span>${live(id)}<span class="gmp-ci">${ico}</span><div class="gmp-tx"><b>${name}</b><small>${desc}</small></div></div>`;
        return `<div class="gmp-h1">小游戏</div><div class="gmp-h1s">${priv ? '选一个，和 ' + nm + ' 一起玩' : '选一个来玩'}</div>
            <div class="gmp-grid">${card('dice', DICE_ICON, '骰子', '掷一颗，点数交给运气', 0, '#e4e9f7', '#f6f8fc', '#3a4468')}${card('bc', BC_ICON, '1A2B 猜数字', '谁出题谁判定，几A几B', 1, '#f6e8e1', '#fcf6f2', '#6b4a3d')}${card('ghost', GHOST_ICON, '抽鬼牌', '轮流抽牌，别把鬼牌留在手里', 2, '#ebe6f6', '#f8f6fc', '#4f4470')}${card('witch', WITCH_ICON, '女巫的毒药', '各选一块毒药，轮流吃饼干，谁中毒谁输', 3, '#e0eee7', '#f3f9f6', '#36574a')}${card('flip', (window.__gmIcons || {}).flip || '', '翻牌配对', '轮流翻牌找一样的，谁收的对子多谁赢，可以选牌面、也能用自己的图片', 4, '#f4ebcc', '#fcf7e6', '#6b5a2e')}${card('mono', (window.__gmIcons || {}).mono || '', '恋爱大富翁', '在你们的约会地图上认领地点、收租，输的人愿赌服输', 5, '#fbe1ea', '#fff4f7', '#7a3b53')}</div>
            ${priv ? `<div class="gm-recent" data-gm="rec">游戏记录<span>›</span></div>` : ''}`;
    }
    function openGames(intro) {
        css();
        let m = document.getElementById('gm-page');
        const chat = getChat();
        if (!m) {
            document.body.insertAdjacentHTML('beforeend', `<div id="gm-page"><span class="gmp-orb a"></span><span class="gmp-orb b"></span><div class="gm-win"></div><div class="gmp-head"><span class="gmp-hb" data-gmp="close">${BACK_ICON}</span></div><div class="gmp-intro">${introHtml()}</div></div>`);
            m = document.getElementById('gm-page');
            // 游戏记录：长按出现“删除”（和已完成问卷的做法一样）
            let gmTimer = null, gmLong = false;
            const gmClear = () => { clearTimeout(gmTimer); gmTimer = null; };
            const gmStart = e => {
                const row = e.target.closest && e.target.closest('.gm-rec');
                if (!row || e.target.closest('.gm-rec-del')) return;
                gmLong = false; gmClear();
                gmTimer = setTimeout(() => { gmLong = true; m.querySelectorAll('.gm-rec.show-del').forEach(el => { if (el !== row) el.classList.remove('show-del'); }); row.classList.add('show-del'); }, 550);
            };
            m.addEventListener('touchstart', gmStart, { passive: true });
            m.addEventListener('mousedown', gmStart);
            ['touchend', 'touchmove', 'touchcancel', 'mouseup', 'mouseleave'].forEach(ev => m.addEventListener(ev, gmClear, { passive: true }));
            m.addEventListener('contextmenu', e => { if (e.target.closest('.gm-rec')) e.preventDefault(); });
            m.addEventListener('click', async e => {
                if (e.target.closest('.gmp-intro') && !m.classList.contains('scene')) { clearTimeout(gmpTimer); m.querySelector('.gmp-intro').classList.add('out'); m.classList.add('scene'); return; }
                if (e.target.closest('[data-gmp=close]')) { gmpClose(); return; }
                const delB = e.target.closest('[data-gmdel]');
                if (delB) {
                    const row = delB.closest('.gm-rec'), c = getChat();
                    if (row && c && c.gameRecords) { c.gameRecords.splice(+row.dataset.i, 1); await saveData(); m.querySelector('.gm-win').innerHTML = recordsHtml(c); }
                    return;
                }
                if (gmLong) { gmLong = false; return; }
                const gmR = e.target.closest('.gm-rec');
                if (gmR && gmR.classList.contains('show-del')) { gmR.classList.remove('show-del'); return; }
                const gmB = e.target.closest('[data-gm]');
                if (gmB) { if (gmB.dataset.gm === 'rec') m.querySelector('.gm-win').innerHTML = recordsHtml(getChat()); else { m.querySelector('.gm-win').innerHTML = gmpContent(getChat()); m.querySelector('.gm-win').scrollTop = 0; } return; }
                const tile = e.target.closest('[data-game]');
                if (tile) { gmpClose(true); if (tile.dataset.game === 'bc') { if (typeof openBullsCows === 'function') openBullsCows(); } else if (tile.dataset.game === 'ghost') { if (typeof openGhostCard === 'function') openGhostCard(); } else if (tile.dataset.game === 'witch') { if (typeof openWitchPoison === 'function') openWitchPoison(); else openWitch(); } else if (tile.dataset.game === 'flip') { if (typeof openFlipMatch === 'function') openFlipMatch(); } else if (tile.dataset.game === 'mono') { if (typeof openLoveMonopoly === 'function') openLoveMonopoly(); } else openDice(); return; }
            });
        }
        m.querySelector('.gm-win').innerHTML = gmpContent(chat);
        m.querySelector('.gm-win').scrollTop = 0;
        const it = m.querySelector('.gmp-intro');
        clearTimeout(gmpTimer);
        m.classList.remove('closing', 'scene'); void m.offsetWidth; m.classList.add('show');
        if (intro === true) {
            // 重新播放开场：把动画元素克隆一份换掉，让动画从头来
            const fresh = it.cloneNode(true); it.parentNode.replaceChild(fresh, it); fresh.classList.remove('out');
            gmpTimer = setTimeout(() => { fresh.classList.add('out'); m.classList.add('scene'); }, 3000);
        } else { it.classList.add('out'); m.classList.add('scene'); }
    }
    // 游戏记录（骰子除外）：存在角色身上，最多 50 条
    window.gameAddRecord = function (chat, game, winner, note) {
        try { (chat.gameRecords = chat.gameRecords || []).unshift({ game, winner: winner || '', note: note || '', t: Date.now() }); if (chat.gameRecords.length > 50) chat.gameRecords.length = 50; } catch (e) { }
    };
    function recordsHtml(chat) {
        const rs = (chat && chat.gameRecords) || [], nm = (chat && (chat.remarkName || chat.realName)) || 'TA';
        const pad = n => String(n).padStart(2, '0');
        const rows = rs.map((x, i) => { const d = new Date(x.t); return `<div class="gm-rec" data-i="${i}"><span class="gm-rec-t">${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}</span><span class="gm-rec-g">${x.game}${x.note ? '<small>' + x.note + '</small>' : ''}</span><span class="gm-rec-w">${x.winner === 'user' ? '你赢' : x.winner === 'ai' ? nm + ' 赢' : '未分胜负'}</span><button type="button" class="gm-rec-del" data-gmdel="1">删除</button></div>`; }).join('').replace(/TA/g, nm);
        return `<div class="gm-recs"><div class="gm-recs-h"><span class="gm-back" data-gm="back">‹</span>游戏记录<small>长按可删除</small></div><div class="gm-recs-b">${rows || '<div class="gm-rec-empty">还没有记录</div>'}</div></div>`;
    }
    // ---------- 骰子入口（和别的游戏一样是个窗口） ----------
    // 女巫的毒药：先占位，规则确定后再做
    function openWitch() {
        GameWindow.open({ id: 'witch', chatId: currentChatId, title: '女巫的毒药', icon: WITCH_ICON, canClose: () => true,
            render(body) { body.innerHTML = `<div class="gm-sub" style="margin:18px 0 22px;">这个游戏还在筹备中，敬请期待。</div>`; } });
    }
    function openDice() {
        const chat = getChat(); if (!chat) return;
        const priv = currentChatType === 'private';
        GameWindow.open({
            id: 'dice', chatId: currentChatId, title: '骰子', icon: DICE_ICON, canClose: () => false,
            render(body) {
                const c = getChat(), nm = (c && (c.remarkName || c.realName)) || 'TA';
                body.innerHTML = `<div class="gx-hero"><div class="gx-dicewrap"><div class="gx-cube">${[1, 6, 2, 5, 3, 4].map(n => `<div class="f f${n}">${'<i></i>'.repeat(9)}</div>`).join('')}</div></div><div class="gx-h1">掷骰子</div><div class="gx-p">点数交给运气，结果会直接出现在聊天里</div></div>
                    <div class="gx-cta" data-dc="roll">掷骰子</div>
                    ${priv ? `<div class="gx-set"><div><b>让 ${nm} 也能主动玩</b><small>开启后 ${nm} 可以自己提议并掷骰子，点数由系统随机。关闭则只有你能玩。</small></div><label class="gx-sw"><input type="checkbox" id="gm-ai-sw" ${c && c.gameAiEnabled === false ? '' : 'checked'}><span></span></label></div>` : ''}`;
                if (!body.dataset.dice) {
                    body.dataset.dice = '1';
                    body.addEventListener('click', async e => { if (e.target.closest('[data-dc=roll]')) { GameWindow.minimize(); await userRoll(1); } });
                    body.addEventListener('change', async e => { if (e.target.id === 'gm-ai-sw') { const cc = getChat(); if (cc) { cc.gameAiEnabled = e.target.checked; await saveData(); } } });
                }
            }
        });
    }
    // 点「小游戏」：先把拓展面板瞬间收起（不要动画），再进入全屏的小游戏页（带开场动画）
    function openGamesFromBtn() {
        try {
            const pn = document.getElementById('chat-expansion-panel');
            if (pn) { pn.classList.add('no-transition'); if (typeof showPanel === 'function') showPanel('none'); setTimeout(() => pn.classList.remove('no-transition'), 120); }
        } catch (e) { }
        openGames(true);
    }
    window.openGamesMenu = () => openGames(false); // 游戏窗口左上角的「返回」用
    window.setupMiniGames = function () {
        css();
        const grid = document.querySelector('#chat-expansion-panel .expansion-grid');
        if (grid && !document.getElementById('games-btn')) {
            grid.insertAdjacentHTML('beforeend', `<div class="expansion-item" id="games-btn"><div class="expansion-item-icon">${ICON}</div><span class="expansion-item-name">小游戏</span></div>`);
            const btn = document.getElementById('games-btn'), h = grid.querySelector('#health-btn');
            if (h && h.nextSibling) grid.insertBefore(btn, h.nextSibling);
        }
        document.getElementById('games-btn')?.addEventListener('click', openGamesFromBtn);
    };
})();
