(function () {
    const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const id = () => `theater_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    const THEATER_ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 20 20"><path d="M0 0h20v20H0z" fill="none"/><path fill="currentColor" d="M7 7.083a1.584 1.584 0 1 0-3.167.001A1.584 1.584 0 0 0 7 7.083m1 0a2.584 2.584 0 1 1-5.167 0a2.584 2.584 0 0 1 5.167 0M8.667 17.5c0-1.654-.4-2.895-.997-3.709c-.591-.805-1.384-1.208-2.253-1.208s-1.663.403-2.254 1.208c-.597.814-.996 2.055-.996 3.709a.5.5 0 0 1-1 0c0-1.804.434-3.27 1.19-4.3c.764-1.04 1.846-1.617 3.06-1.617s2.296.577 3.06 1.616c.756 1.03 1.19 2.497 1.19 4.301a.5.5 0 0 1-1 0m7.5-10.417a1.584 1.584 0 1 0-3.168.002a1.584 1.584 0 0 0 3.168-.002m1 0a2.584 2.584 0 1 1-5.168 0a2.584 2.584 0 0 1 5.168 0m.666 10.417c0-1.654-.399-2.895-.996-3.709c-.59-.805-1.384-1.208-2.254-1.208s-1.662.403-2.253 1.208c-.598.814-.997 2.055-.997 3.709a.5.5 0 0 1-1 0c0-1.804.434-3.27 1.19-4.3c.764-1.04 1.846-1.617 3.06-1.617s2.296.577 3.06 1.616c.756 1.03 1.19 2.497 1.19 4.301a.5.5 0 0 1-1 0M11 2.75a.23.23 0 0 0-.074-.18a.27.27 0 0 0-.176-.07c-.138 0-.243.059-.334.194a.5.5 0 0 1-.832 0c-.09-.135-.196-.194-.334-.194a.27.27 0 0 0-.176.07a.23.23 0 0 0-.074.18c0 .125.048.279.16.458c.11.178.265.352.434.512c.142.134.287.248.406.337c.119-.089.264-.203.406-.337c.17-.16.325-.334.435-.512c.111-.18.159-.333.159-.458m1 0c0 .375-.14.711-.31.985c-.17.276-.39.518-.596.712a5.7 5.7 0 0 1-.825.642l-.005.003h-.002a.5.5 0 0 1-.523.002v-.001l-.003-.001l-.005-.003l-.015-.01a4 4 0 0 1-.243-.166a6 6 0 0 1-.567-.466a3.7 3.7 0 0 1-.596-.712C8.14 3.461 8 3.125 8 2.75c0-.77.636-1.25 1.25-1.25c.292 0 .542.087.75.225c.208-.138.458-.225.75-.225c.614 0 1.25.48 1.25 1.25"/></svg>';
    const OPENING_ANIMATION_VERSION = 'B'; // A 保留为胶片转盘版；B 为雾白朦胧版
    const DEFAULT_CSS = `/* 相遇游玩页整体：纸张底色、正文颜色和分隔线颜色 */
#offline-theater-overlay .ot-shell { --ot-paper: #f8f8f9; --ot-ink: #3b3d43; --ot-muted: #9b9fa9; --ot-line: #e8e9ed; }

/* 故事页顶部：章节标题、角色名和日期 */
#offline-theater-overlay .ot-story-head h1 { color: #3b3d43; }
#offline-theater-overlay .ot-story-meta { color: #a3a7b1; }

/* 所有消息的共同样式 */
#offline-theater-overlay .ot-message { font-family: "Noto Serif TC", "Songti TC", serif; line-height: 2.05; }

/* 用户消息 */
#offline-theater-overlay .ot-message.ot-user > div { color: #6d707a; }

/* 角色消息（AI 回复和旁白） */
#offline-theater-overlay .ot-message.ot-character > div { color: #4a4c54; }

/* 引号中的角色对话 */
#offline-theater-overlay .ot-dialogue { color: #3f4350; text-decoration-color: rgba(167,180,204,.65); }

/* 消息上方的说话者名称 */
#offline-theater-overlay .ot-speaker { letter-spacing: .15em; }

/* 底部输入栏：左侧星形功能键 #ot-tools-toggle、输入框 #ot-input（渐变描边和占位文字样式在样式表里，类名 .ot-compose）、发送键 #ot-send */
#offline-theater-overlay #ot-tools-toggle { color: #8d9bbb; }
#offline-theater-overlay #ot-input { color: #3b3d43; }
#offline-theater-overlay #ot-send { color: #6f83ad; }

/* 展开的功能栏 */
#offline-theater-overlay #ot-tools { background: rgba(251,251,252,.98); }
`+`
/* ===== [相遇装饰与动画] 以下类名可直接改色、改尺寸或删掉（删掉后恢复为内置样式） ===== */

/* 游玩页：左上角章节数字（点击返回） .ot-chapter-back */
#offline-theater-overlay .ot-chapter-back { color: #c3c9d6; font-size: 29px; }

/* 游玩页：右上角双人头像 .ot-duo（容器）/ .ot-duo-av（单个头像）/ .ot-duo-user（我）/ .ot-duo-char（角色） */
#offline-theater-overlay .ot-duo { width: 136px; height: 88px; }
#offline-theater-overlay .ot-duo-av { width: 62px; height: 62px; border: 2px solid #fff; background: #e9ecf2; }
/* 头像外的斜椭圆环：.ot-orbit ellipse 是虚线轨道，.ot-orbit circle 是绕圈的小圆点 */
#offline-theater-overlay .ot-orbit ellipse { stroke: #cfd5e2; stroke-dasharray: 2 3; }
#offline-theater-overlay .ot-orbit circle { fill: #a7b4cc; }

/* 星星分隔线：.ot-divider（顶部）/ .ot-divider-end（输入框上方） */
#offline-theater-overlay .ot-divider { color: #b6bbc8; }
#offline-theater-overlay .ot-divider::before,
#offline-theater-overlay .ot-divider::after { width: min(110px, 26vw); background: #dfe1e7; }

/* 左侧时间线：.ot-pages 的背景是竖线；.ot-message::before 是节点（角色实心，我空心） */
#offline-theater-overlay .ot-story-view .ot-pages { background-image: linear-gradient(to bottom, transparent, #d4d8e1 30px, #d4d8e1 calc(100% - 30px), transparent); }
#offline-theater-overlay .ot-story-view .ot-message::before { width: 7px; height: 7px; border: 0; background: #a7b4cc; box-shadow: 0 0 0 3px #f8f8f9; }
#offline-theater-overlay .ot-story-view .ot-message.ot-user::before { border: 1.5px solid #a7b4cc; background: #f8f8f9; }

/* 编辑消息弹窗：.ot-edit-dialog（遮罩）/ section（卡片）/ textarea / footer button */
#offline-theater-overlay .ot-edit-dialog { background: rgba(30, 32, 38, .38); }
#offline-theater-overlay .ot-edit-dialog section { background: #fbfbfc; border-radius: 18px; }
#offline-theater-overlay .ot-edit-dialog textarea { border: 1px solid #e6e7eb; border-radius: 12px; background: #fff; }
#offline-theater-overlay .ot-edit-dialog footer button:last-child { background: #3f424b; color: #fff; }

/* 游玩页：顶部小标题 .ot-story-head .ot-kicker（文字有光掠过的动画，渐变色可改） */
#offline-theater-overlay .ot-story-head .ot-kicker { letter-spacing: .24em; }

/* 报错提示 .ot-generation-error（含「再次调用」按钮 #ot-retry） */
#offline-theater-overlay .ot-generation-error { color: #9b554f; }

/* 主页：头像区 .ot-pair（整体）/ .ot-person img（头像，浮动动画）/ .ot-pair-mark（中间的 ✦，闪烁动画）/ .ot-pair-orbit（外圈轨道） */
#offline-theater-overlay .ot-person img { width: 49px; height: 49px; animation-duration: 5.4s, .7s; }
#offline-theater-overlay .ot-pair-mark { color: #b6bbc8; }
#offline-theater-overlay .ot-pair-orbit ellipse { stroke: #cfd5e2; stroke-dasharray: 2 3; }
#offline-theater-overlay .ot-pair-orbit circle { fill: #a7b4cc; }

/* 主页：标题区 .ot-kicker（小标题字距动画）/ .ot-entry-title h1（标题上浮动画） */
#offline-theater-overlay .ot-entry-title .ot-kicker { color: #a3a7b1; }

/* 主页：设定按钮 .ot-setup-row button（依次弹入）/ 导出按钮 #ot-export-sessions */
#offline-theater-overlay .ot-setup-row button { border-color: #e8e9ed; color: #77797f; }
#offline-theater-overlay .ot-setup-row #ot-export-sessions { background: #3f424b; color: #fff; border-color: #3f424b; }

/* 主页：开始按钮 .ot-start-button（高光扫过 ::after，箭头摆动 span） */
#offline-theater-overlay .ot-start-button { background: #3f424b; color: #fff; }

/* 主页：背景柔光 .ot-shell::before（两团渐变光晕漂移，想关掉就写 display: none） */
#offline-theater-overlay .ot-shell::before { filter: blur(26px); }

/* ===== [摘要与分批加载] ===== */
/* 加载更早消息的按钮 .ot-load-more（里面的 small 是剩余条数） */
#offline-theater-overlay .ot-load-more { border-color: #d4d8e1; color: #7b8190; }
/* 剧情摘要弹窗 .ot-sum-dialog：卡片 .ot-sum-card（.ot-sum-meta 标题行、textarea 摘要正文、.ot-sum-actions 按钮行）、列表 .ot-sum-list、说明 .ot-sum-hint */
#offline-theater-overlay .ot-sum-card { border-color: #e6e7eb; background: #fff; }
#offline-theater-overlay .ot-sum-actions button, #offline-theater-overlay .ot-sum-dialog footer button { background: #f4f5f8; color: #4d5160; border-color: #e0e2e8; }
#offline-theater-overlay .ot-sum-actions .ot-sum-del { color: #9a6a66; }
/* 主页：进行中 / 过去的相遇 .ot-history（.ot-in-progress 是进行中那块），入场动画 ot-chip-in 依次浮现；想关掉就写 animation: none !important */
#offline-theater-overlay .ot-history.ot-in-progress { animation-delay: .5s !important; }
#offline-theater-overlay .ot-history:not(.ot-in-progress) { animation-delay: .62s !important; }
/* 手动总结行 .ot-sum-manual（起止条数输入框）；底部一行按钮 .ot-sum-foot：合并写入日记 .ot-sum-merge、总结 .ot-sum-go、关闭；合并时的勾选列表 .ot-sum-pick */
#offline-theater-overlay .ot-sum-merge { background: #6f83ad; color: #fff; border-color: #6f83ad; }
#offline-theater-overlay .ot-sum-go { background: #4d5059; color: #fff; border-color: #4d5059; }`;
    // 旧版默认样式是偏黄的土色；已保存的样式只替换这些旧默认色，其余自定义内容保留
    function migrateCssPalette() {
        // 舊版升級已不再需要，只蓋章，不再改寫使用者存的 CSS
        if (db.offlineTheaterCss == null || (db.offlineTheaterCssVer || 0) >= 8) return;
        db.offlineTheaterCssVer = 8;
        saveData().catch(() => { });
    }    let activeSessionId = null;
    let busy = false;
    let viewSessionId = null, viewCount = 20, keepScroll = null, loadLock = false;
    const PAGE_SIZE = 20;
    let controller = null;
    let generationError = '';
    let overlay;
    let draftSettings = null;
    let settingsKind = "";
    let introTimer = null;

    function chat() {
        if (!currentChatId || !currentChatType) return null;
        return currentChatType === 'private' ? db.characters.find(x => x.id === currentChatId) : db.groups.find(x => x.id === currentChatId);
    }
    function sessions(c) { if (!Array.isArray(c.offlineTheaterSessions)) c.offlineTheaterSessions = []; return c.offlineTheaterSessions; }
    function mergeApiPreset(base, data) { return { ...base, provider: data.provider || base.provider || 'newapi', url: data.apiUrl || base.url || '', key: data.apiKey || base.key || '', model: data.model || base.model || '', temperatureEnabled: data.temperatureEnabled ?? base.temperatureEnabled, temperature: data.temperature ?? base.temperature }; }
    function cfg(c, s) {
        let base = db.apiSettings || {};
        if (c.exclusiveApiEnabled && c.exclusiveApiPreset) {
            const p = (db.apiPresets || []).find(x => x.name === c.exclusiveApiPreset);
            if (p?.data) base = mergeApiPreset(base, p.data);
        }
        if (s?.apiPresetId && s.apiPresetId !== "current") {
            const selected = (db.apiPresets || []).find(x => x.id === s.apiPresetId || x.name === s.apiPresetId);
            if (selected?.data) return mergeApiPreset(base, selected.data);
        }
        return base;
    }
    function ensureDefaultCss() {
        migrateCssPalette();
        if (db.offlineTheaterCss == null) { db.offlineTheaterCss = DEFAULT_CSS; saveData().catch(() => {}); }
    }
    function ensureUI() {
        if (overlay) return;
        overlay = document.createElement('div'); overlay.id = 'offline-theater-overlay'; overlay.className = 'ot-overlay';
        overlay.innerHTML = `<section class="ot-shell"><header class="ot-head"><button class="ot-back" aria-label="返回">‹</button><div><small>STORY OUTSIDE THE SCREEN</small><h2>相遇</h2></div><button class="ot-close" aria-label="关闭">×</button></header><main class="ot-main"></main></section>`;
        document.body.appendChild(overlay);
        overlay.querySelector('.ot-close').onclick = requestClose;
        overlay.querySelector('.ot-back').onclick = () => { if (activeSessionId) { if (busy) { requestClose(); return; } activeSessionId = null; renderHome(); } else requestClose(); };
        overlay.addEventListener('click', e => { if (e.target === overlay) requestClose(); });
    }
    function open() {
        if (!chat()) { showToast?.('请先进入一个角色或群聊'); return; }
        if (mini) { if (mini.chatId===currentChatId&&mini.chatType===currentChatType) { restoreFromMini(); return; } removeMini(); activeSessionId=null; }
        ensureDefaultCss(); ensureUI(); overlay.classList.remove('is-opening'); overlay.classList.add('is-open'); renderHome();
        playOpeningSequence();
    }
    function playOpeningSequence() {
        clearTimeout(introTimer);
        overlay.querySelector('.ot-opening-scene')?.remove();
        if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        const version=OPENING_ANIMATION_VERSION==='A'?'a':'b';
        const scene=document.createElement('div');scene.className=`ot-opening-scene ot-opening-${version}`;scene.setAttribute('role','button');scene.setAttribute('aria-label','播放相遇故事开屏，点击跳过');
        scene.innerHTML=version==='a'?`<div class="ot-film-perforations ot-film-top" aria-hidden="true"></div><div class="ot-film-perforations ot-film-bottom" aria-hidden="true"></div><div class="ot-film-scratch" aria-hidden="true"></div><div class="ot-film-scene"><div class="ot-film-reel" aria-hidden="true"><i></i><i></i><i></i><i></i><b></b></div><span class="ot-opening-overline">AN ENCOUNTER CHAPTER</span><h1>相遇故事</h1><span class="ot-opening-subtitle">A MEETING OUTSIDE THE SCREEN</span></div><span class="ot-opening-skip">点击画面开始</span>`:`<div class="ot-mist ot-mist-one" aria-hidden="true"></div><div class="ot-mist ot-mist-two" aria-hidden="true"></div><div class="ot-mist ot-mist-three" aria-hidden="true"></div><div class="ot-mist-grain" aria-hidden="true"></div><div class="ot-bloom-scene"><div class="ot-bloom-window"><span class="ot-bloom-line"></span><span class="ot-bloom-orbit"></span><span class="ot-bloom-seed">✦</span></div><span class="ot-bloom-overline">A STORY IN SOFT FOCUS</span><h1><span>相</span><span>遇</span></h1><span class="ot-bloom-subtitle">让故事在雾白之中慢慢浮现</span><span class="ot-bloom-rule"></span></div><span class="ot-bloom-skip">轻触，走进故事</span>`;
        overlay.querySelector('.ot-shell').appendChild(scene);
        const reveal=()=>{if(!scene.isConnected||scene.classList.contains('is-revealing'))return;clearTimeout(introTimer);scene.classList.add('is-revealing');setTimeout(()=>scene.remove(),620);};
        scene.addEventListener('click',reveal,{once:true});
        introTimer=setTimeout(reveal,2500);
    }
    // ===== 相遇小窗：把相遇收成可拖动的悬浮小窗，回线上聊天；点一下回到相遇 =====
    let mini=null,miniWasBusy=false,miniUnread=false,miniTimer=null;
    const MINI_POS_KEY='ot-mini-pos';
    function miniSavedPos(){try{return JSON.parse(localStorage.getItem(MINI_POS_KEY)||'null');}catch(e){return null;}}
    function ensureMiniStyle(){
        if(document.getElementById('ot-mini-style'))return;
        const st=document.createElement('style');st.id='ot-mini-style';
        st.textContent=`#ot-mini{position:fixed;z-index:2147483000;width:50px;height:50px;padding:3px;box-sizing:border-box;border-radius:50%;background:rgba(255,255,255,.94);box-shadow:0 6px 20px rgba(60,70,100,.24),0 0 0 1px rgba(140,150,180,.28);touch-action:none;user-select:none;-webkit-user-select:none;cursor:grab;display:flex;align-items:center;justify-content:center}
#ot-mini.is-dragging{cursor:grabbing;box-shadow:0 10px 26px rgba(60,70,100,.32),0 0 0 1px rgba(140,150,180,.38)}
#ot-mini img,#ot-mini .ot-mini-av{width:100%;height:100%;border-radius:50%;object-fit:cover;pointer-events:none;background:#e6e9f2;display:flex;align-items:center;justify-content:center;font-weight:700;color:#3b3d43}
#ot-mini .ot-mini-dot{position:absolute;top:-1px;right:-1px;width:15px;height:15px;border-radius:50%;background:#6f83ad;border:2.5px solid #fff;box-sizing:border-box;display:none;pointer-events:none}
#ot-mini.is-busy .ot-mini-dot{display:block;animation:otMiniPulse 1.1s ease-in-out infinite}
#ot-mini.is-unread .ot-mini-dot{display:block;background:#e5677f}
@keyframes otMiniPulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.3);opacity:.5}}
@media (prefers-color-scheme:dark){#ot-mini{background:rgba(40,42,50,.94)}#ot-mini .ot-mini-dot{border-color:#282a32}}`;
        document.head.appendChild(st);
    }
    function clampMini(el,x,y){
        const w=el.offsetWidth||150,h=el.offsetHeight||50,pad=6;
        return {x:Math.max(pad,Math.min(window.innerWidth-w-pad,x)),y:Math.max(pad,Math.min(window.innerHeight-h-pad,y))};
    }
    function placeMini(el,x,y){const p=clampMini(el,x,y);el.style.left=p.x+'px';el.style.top=p.y+'px';return p;}
    function buildMini(c,s){
        removeMiniEl();ensureMiniStyle();
        const name=c.remarkName||c.realName||c.name||'角色',avatar=c.avatar||'';
        const el=document.createElement('div');el.id='ot-mini';el.setAttribute('role','button');el.setAttribute('aria-label','回到相遇');
        el.title=s.title||'相遇';
        el.innerHTML=`${avatar?`<img src="${esc(avatar)}" alt="" draggable="false" onerror="this.style.visibility='hidden'">`:`<span class="ot-mini-av">${esc(String(name).slice(0,1))}</span>`}<i class="ot-mini-dot"></i>`;
        document.body.appendChild(el);
        const saved=miniSavedPos();
        placeMini(el,saved?saved.x:window.innerWidth-el.offsetWidth-12,saved?saved.y:Math.round(window.innerHeight*0.35));
        let sx=0,sy=0,ox=0,oy=0,moved=false,down=false;
        el.addEventListener('pointerdown',e=>{down=true;moved=false;sx=e.clientX;sy=e.clientY;ox=parseFloat(el.style.left)||0;oy=parseFloat(el.style.top)||0;try{el.setPointerCapture(e.pointerId);}catch(_){}});
        el.addEventListener('pointermove',e=>{if(!down)return;const dx=e.clientX-sx,dy=e.clientY-sy;if(!moved&&Math.hypot(dx,dy)<6)return;moved=true;el.classList.add('is-dragging');placeMini(el,ox+dx,oy+dy);});
        const end=e=>{if(!down)return;down=false;el.classList.remove('is-dragging');try{el.releasePointerCapture(e.pointerId);}catch(_){}
            if(moved){try{localStorage.setItem(MINI_POS_KEY,JSON.stringify({x:parseFloat(el.style.left)||0,y:parseFloat(el.style.top)||0}));}catch(_){}}
            else if(e.type==='pointerup')restoreFromMini();};
        el.addEventListener('pointerup',end);el.addEventListener('pointercancel',end);
        if(!window.__otMiniResize){window.__otMiniResize=true;window.addEventListener('resize',()=>{const m=document.getElementById('ot-mini');if(m)placeMini(m,parseFloat(m.style.left)||0,parseFloat(m.style.top)||0);});}
        clearInterval(miniTimer);miniTimer=setInterval(updateMini,700);
        updateMini();
    }
    function removeMiniEl(){document.getElementById('ot-mini')?.remove();}
    function removeMini(){clearInterval(miniTimer);miniTimer=null;removeMiniEl();mini=null;miniWasBusy=false;miniUnread=false;if(overlay)overlay.style.display='';}
    function updateMini(){
        if(!mini)return;const el=document.getElementById('ot-mini');if(!el)return;
        if(busy)miniWasBusy=true;else if(miniWasBusy){miniWasBusy=false;miniUnread=true;}
        const here=!!currentChatId&&currentChatId===mini.chatId&&currentChatType===mini.chatType;
        el.style.display=here?'flex':'none';
        el.classList.toggle('is-busy',!!busy);el.classList.toggle('is-unread',!busy&&miniUnread);
        const st=el.querySelector('.ot-mini-status');
        if(st)st.textContent=busy?'生成中…':(generationError?'生成失败 · 点击查看':(miniUnread?'有新回应 · 点击回来':'点击回到相遇'));
        if(here)placeMini(el,parseFloat(el.style.left)||0,parseFloat(el.style.top)||0);
    }
    function minimizeToMini(){
        const c=chat(),s=findSession();if(!c||!s)return;
        mini={chatId:c.id,chatType:currentChatType,sessionId:s.id};miniWasBusy=!!busy;miniUnread=false;
        overlay.querySelector('#ot-tools')?.classList.remove('is-open');
        overlay.style.display='none';
        buildMini(c,s);
    }
    function restoreFromMini(){
        if(!mini)return;
        const c=chat();
        if(!c||c.id!==mini.chatId||currentChatType!==mini.chatType){showToast?.('请先回到这段相遇所属的聊天');return;}
        const sid=mini.sessionId;removeMini();
        activeSessionId=sid;overlay.classList.add('is-open');overlay.style.display='';renderSession();
    }
    // 用户点 × / 返回 / 点空白处：生成中不能直接关（会丢掉正在生成的内容），改成自动收成小窗，生成在后台继续
    function requestClose() {
        if (!busy) { close(); return; }
        if (findSession()) { minimizeToMini(); showToast?.('正在生成中，已收成小窗，完成后点小窗回来'); }
        else showToast?.('正在生成中，请稍候');
    }
    function close() { if (busy) return; removeMini(); draftSettings = null; settingsKind = ''; clearTimeout(introTimer); overlay?.querySelector('.ot-opening-scene')?.remove(); overlay?.classList.remove('is-open', 'is-opening'); activeSessionId = null; }
    function main() { return overlay.querySelector('.ot-main'); }
    function characterSettings(c) {
        const saved=c.offlineTheaterSettings||{};
        return {worldBookIds:[...(saved.worldBookIds||c.worldBookIds||[])],persona:saved.persona??c.persona??'',myPersona:saved.myPersona??c.myPersona??'',apiPresetId:saved.apiPresetId||'current',theaterPresetId:saved.theaterPresetId||'',wordCount:saved.wordCount??'',pov:saved.pov||'',css:db.offlineTheaterCss??DEFAULT_CSS};
    }
    function renderHome() {
        draftSettings = null; settingsKind = ''; viewSessionId = null; viewCount = PAGE_SIZE;
        overlay.classList.remove('ot-in-settings','ot-in-session');
        const c=chat(); if(!c)return;
        overlay.querySelector('.ot-back').textContent='‹';
        const allSessions=sessions(c).slice().sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
        const inProgress=allSessions.filter(s=>!s.completed);
        const list=allSessions.filter(s=>s.completed);
        const prefs=characterSettings(c);
        const userName=c.myName||c.me?.name||'我';
        const charName=c.name||c.realName||'角色';
        const userAvatar=c.myAvatar||c.me?.avatar||''; const charAvatar=c.avatar||c.groupAvatar||'';
        const renderSessionRows=items=>items.map((s,i)=>`<div class="ot-session-row" style="animation-delay:${Math.min(i,8)*35}ms"><button type="button" class="ot-session" data-session="${esc(s.id)}"><span><b>${esc(s.title||'未命名的相遇')}</b><small>${new Date(s.updatedAt||s.createdAt||Date.now()).toLocaleDateString()} · ${(s.messages||[]).length} 条${s.branchOf?` · 分支自「${esc(s.branchOf.title||'相遇')}」`:''}</small></span></button><button type="button" class="ot-session-edit" data-edit-session="${esc(s.id)}" aria-label="编辑名称">✎</button><button type="button" class="ot-session-delete" data-delete="${esc(s.id)}" aria-label="删除相遇">×</button></div>`).join('');
        const inProgressHtml=inProgress.length?`<section class="ot-history ot-in-progress"><button type="button" class="ot-history-heading ot-progress-heading" aria-expanded="false"><span>进行中的相遇</span><i>${inProgress.length} 段</i><b class="ot-history-toggle">展开</b></button><div class="ot-history-panel" hidden><div class="ot-sessions">${renderSessionRows(inProgress)}</div></div></section>`:'';
        const historyHtml=list.length?`<section class="ot-history"><button type="button" class="ot-history-heading" aria-expanded="false"><span>过去的相遇</span><i>${list.length} 段</i><b class="ot-history-toggle">展开</b></button><div class="ot-history-panel" hidden><div class="ot-sessions">${renderSessionRows(list)}</div></div></section>`:'';
        main().innerHTML=`<div class="ot-entry-top"><div class="ot-pair"><svg class="ot-pair-orbit" viewBox="0 0 260 90" aria-hidden="true"><ellipse cx="130" cy="45" rx="124" ry="20"/><circle r="2.6"><animateMotion dur="9s" repeatCount="indefinite" path="M6,45 a124,20 0 1,0 248,0 a124,20 0 1,0 -248,0"/></circle></svg><div class="ot-person"><img src="${esc(charAvatar)}" alt="" onerror="this.style.visibility='hidden'"><b>${esc(charName)}</b><small>CHARACTER</small></div><span class="ot-pair-mark">✦</span><div class="ot-person"><img src="${esc(userAvatar)}" alt="" onerror="this.style.visibility='hidden'"><b>${esc(userName)}</b><small>YOU</small></div></div><div class="ot-entry-title"><span class="ot-kicker">A STORY OUTSIDE THE SCREEN</span><h1>把相遇，写成一段只属于你们的故事</h1></div></div>
          <nav class="ot-setup-row" aria-label="相遇故事设定"><button data-setting="worldbooks">世界书</button><button data-setting="persona">人设</button><button data-setting="api">设置</button><button data-setting="tavern">酒馆预设</button><button data-setting="css">CSS</button><button type="button" id="ot-export-sessions">导出</button></nav>
          ${inProgressHtml}${historyHtml}
          <div class="ot-start ot-start-bottom"><label class="ot-title-field"><span>相遇标题</span><input id="ot-session-title" type="text" maxlength="80" placeholder="输入游玩页标题"></label><label class="ot-opening-field"><span>开场情境</span><textarea id="ot-opening" rows="1" placeholder="写一句话或一个念头…"></textarea></label><div class="ot-context-row"><label class="ot-check"><input id="ot-diaries" type="checkbox" checked><span>读取全部日记</span><small>${(c.memoryJournals||[]).filter(x=>x&&x.content).length} 篇</small></label><label class="ot-context-count"><input id="ot-context-enabled" type="checkbox" checked><span>读取最近</span><input id="ot-context-count" type="number" min="0" max="100" step="1" value="12"><span>则线上上下文</span></label></div>${greetingFieldHtml(c)}<div class="ot-context-row"><label class="ot-check"><input id="ot-notice-start" type="checkbox"><span>开始时在聊天发送线下提醒</span></label><label class="ot-check"><input id="ot-notice-end" type="checkbox"><span>结束时在聊天发送回线上提醒</span></label></div><button class="ot-primary ot-start-button" id="ot-start">开始相遇 <span>→</span></button></div>`;
        main().querySelectorAll('.ot-history-heading[aria-expanded]').forEach(button=>button.addEventListener('click',()=>{if(button.disabled)return;const section=button.closest('.ot-history'),panel=section?.querySelector('.ot-history-panel');if(!panel)return;const toggle=button.querySelector('.ot-history-toggle'),opening=panel.hidden;button.disabled=true;button.setAttribute('aria-expanded',String(opening));if(toggle)toggle.textContent=opening?'收起':'展开';if(opening){panel.hidden=false;panel.style.height='0px';const height=panel.scrollHeight;const animation=panel.animate([{height:'0px'},{height:height+'px'}],{duration:260,easing:'cubic-bezier(.2,.7,.25,1)'});animation.onfinish=()=>{panel.style.height='auto';button.disabled=false;};}else{const height=panel.scrollHeight;const animation=panel.animate([{height:height+'px'},{height:'0px'}],{duration:230,easing:'cubic-bezier(.2,.7,.25,1)'});animation.onfinish=()=>{panel.hidden=true;panel.style.height='';button.disabled=false;};}}));
        main().querySelectorAll('[data-session]').forEach(b=>b.onclick=()=>{activeSessionId=b.dataset.session;renderSession();});
        main().querySelectorAll('[data-delete]').forEach(b=>b.onclick=e=>{e.stopPropagation();deleteSession(b.dataset.delete);});
        main().querySelectorAll('[data-edit-session]').forEach(b=>b.onclick=e=>{e.stopPropagation();const c=chat(),session=sessions(c).find(x=>x.id===b.dataset.editSession);if(!session)return;const name=prompt('编辑相遇名称',session.title||'');if(name===null)return;session.title=name.trim()||'未命名的相遇';session.updatedAt=Date.now();saveData().then(renderHome);});
        main().querySelectorAll('[data-setting]').forEach(b=>b.onclick=()=>openSettings(b.dataset.setting));
        const noticePref=c.offlineTheaterNotice||{};['start','end'].forEach(k=>{const box=main().querySelector('#ot-notice-'+k);if(!box)return;box.checked=!!noticePref[k];box.onchange=()=>{c.offlineTheaterNotice={...(c.offlineTheaterNotice||{}),[k]:box.checked};saveData().catch(()=>{});};});
        main().querySelector('#ot-start').onclick=start;bindGreetingField();
        main().querySelector('#ot-export-sessions')?.addEventListener('click',exportSessionsMenu);
    }
    function openSettings(kind) {
        const c=chat(); if(!c)return;
        if(!draftSettings)draftSettings=characterSettings(c);
        settingsKind=kind;renderSettings();
    }
    // ===== CSS 预设管理弹窗（载入 / 覆盖 / 重命名 / 删除 / 存为新预设 / 导入文件）=====
    function cssPresets() { if (!Array.isArray(db.offlineTheaterCssPresets)) db.offlineTheaterCssPresets = []; return db.offlineTheaterCssPresets; }
    function cssPresetById(pid) { return cssPresets().find(x => x && x.id === pid); }
    function cssDirty() { return String(draftSettings?.css ?? '') !== String(db.offlineTheaterCss ?? DEFAULT_CSS); }
    function cssSize(css) { const n = new Blob([String(css || '')]).size; return n >= 1024 ? (n / 1024).toFixed(1) + ' KB' : n + ' B'; }
    function closeCssManager() { overlay.querySelectorAll('.ot-csspre-dialog').forEach(n => n.remove()); }
    function loadCssIntoEditor(css, tip) {
        if (cssDirty() && !confirm('编辑框里有还没保存的改动，载入会把它们替换掉，继续吗？')) return false;
        draftSettings.css = css; closeCssManager(); renderSettings();
        showToast?.(tip || '已载入到编辑框，点右上角「保存」后生效'); return true;
    }
    // 同名预设会先询问是否覆盖；返回是否真的存了
    async function upsertCssPreset(name, css) {
        const same = cssPresets().find(x => x.name === name);
        if (same) {
            if (!confirm(`已有同名预设「${name}」，要覆盖它吗？`)) return false;
            same.css = css; same.updatedAt = Date.now();
        } else {
            cssPresets().push({ id: 'otcss_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6), name, css, updatedAt: Date.now() });
        }
        await saveData(); return true;
    }
    async function cssPresetAction(act, pid) {
        const cur = cssPresetById(pid);
        if (act === 'load') {
            const css = pid === '__builtin' ? DEFAULT_CSS : pid === '__blank' ? '' : cur?.css;
            if (css == null) return;
            loadCssIntoEditor(css);
        } else if (act === 'new') {
            const name = (prompt('新预设的名称：', '我的 CSS 预设') || '').trim().slice(0, 40);
            if (!name) return;
            if (await upsertCssPreset(name, draftSettings.css ?? '')) { openCssManager(); showToast?.(`已存为预设「${name}」`); }
        } else if (act === 'save') {
            if (!cur) return;
            if (!confirm(`用编辑框现在的内容覆盖预设「${cur.name}」？`)) return;
            cur.css = draftSettings.css ?? ''; cur.updatedAt = Date.now();
            await saveData(); openCssManager(); showToast?.(`预设「${cur.name}」已更新`);
        } else if (act === 'rename') {
            if (!cur) return;
            const name = (prompt('预设名称：', cur.name || '') || '').trim().slice(0, 40);
            if (!name || name === cur.name) return;
            cur.name = name; cur.updatedAt = Date.now();
            await saveData(); openCssManager(); showToast?.('已重命名');
        } else if (act === 'del') {
            if (!cur) return;
            if (!confirm(`删除预设「${cur.name}」？此操作无法恢复。`)) return;
            db.offlineTheaterCssPresets = cssPresets().filter(x => x.id !== cur.id);
            await saveData(); openCssManager(); showToast?.('预设已删除');
        }
    }
    function pickCssFile() {
        const inp = document.createElement('input');
        inp.type = 'file'; inp.accept = '.css,.txt,text/css,text/plain';
        inp.onchange = async () => { const f = inp.files && inp.files[0]; if (f) await importCssFile(f); };
        inp.click();
    }
    async function importCssFile(file) {
        if (file.size > 2 * 1024 * 1024) { showToast?.('文件太大了（上限 2MB）'); return; }
        let text = '';
        try { text = await file.text(); } catch (e) { showToast?.('读取文件失败'); return; }
        text = text.replace(/^\uFEFF/, '');
        if (!text.trim()) { showToast?.('这个文件是空的'); return; }
        if (cssDirty() && !confirm('编辑框里有还没保存的改动，导入会把它们替换掉，继续吗？')) return;
        draftSettings.css = text;
        const base = file.name.replace(/\.[^.]+$/, '').slice(0, 40) || '导入的 CSS';
        const name = (prompt(`已读取「${file.name}」，内容已放进编辑框。\n要同时存成预设吗？填个名字（取消 = 只放进编辑框）：`, base) || '').trim().slice(0, 40);
        let saved = false;
        if (name) saved = await upsertCssPreset(name, text);
        closeCssManager(); renderSettings();
        showToast?.(saved ? `已导入并存为预设「${name}」，点右上角「保存」后生效` : `已导入「${file.name}」，点右上角「保存」后生效`);
    }
    function openCssManager() {
        if (!draftSettings) return;
        closeCssManager();
        const btn = (act, pid, label, cls) => `<button type="button" data-cssact="${act}" data-cssid="${esc(pid)}"${cls ? ` class="${cls}"` : ''}>${label}</button>`;
        const card = (name, meta, acts) => `<div class="ot-sum-card"><div class="ot-sum-meta"><b>${esc(name)}</b><span>${esc(meta)}</span></div><div class="ot-sum-actions">${acts}</div></div>`;
        const mine = cssPresets().map(p => card(p.name || '未命名预设', `${cssSize(p.css)}${p.updatedAt ? ' · ' + new Date(p.updatedAt).toLocaleDateString() : ''}`, btn('load', p.id, '载入') + btn('save', p.id, '覆盖') + btn('rename', p.id, '重命名') + btn('del', p.id, '删除', 'ot-sum-del'))).join('');
        const fixed = card('内置预设', '默认样式', btn('load', '__builtin', '载入')) + card('空白', '清空编辑框', btn('load', '__blank', '载入'));
        const box = document.createElement('div'); box.className = 'ot-edit-dialog ot-sum-dialog ot-csspre-dialog';
        box.innerHTML = `<section><h3>CSS 预设管理</h3><p class="ot-sum-hint">${mine?'「载入」只是放进编辑框，要点页面右上角「保存」才会生效；「覆盖」是用编辑框现在的内容更新那个预设。预设的改动都会立刻保存。':'还没有自己的预设。先点下方「存为新预设」把编辑框的样式存起来，存好后卡片上就会出现载入、覆盖、重命名、删除。'}</p><div class="ot-sum-list">${mine || '<div class="ot-empty">还没有自己的预设。可以把编辑框的样式「存为新预设」，或导入 .css 文件。</div>'}${fixed}</div><footer class="ot-sum-foot"><button type="button" data-cssact="import">导入文件</button><button type="button" data-cssact="new" class="ot-sum-go">存为新预设</button><button type="button" data-cssact="close">关闭</button></footer></section>`;
        box.addEventListener('click', e => {
            const b = e.target.closest('[data-cssact]');
            if (!b) { if (e.target === box) closeCssManager(); return; }
            const act = b.dataset.cssact;
            if (act === 'close') closeCssManager();
            else if (act === 'import') pickCssFile();
            else cssPresetAction(act, b.dataset.cssid);
        });
        overlay.appendChild(box);
    }
    function renderSettings() {
        overlay.classList.add('ot-in-settings');
        const c=chat();if(!c)return;
        const labels={worldbooks:'世界书',persona:'人设',api:'设置',tavern:'酒馆预设',css:'阅读页 CSS',reading:'阅读设定'};
        let body='';
        if(settingsKind==='worldbooks'){
            const allBooks=db.worldBooks||[], folders=allBooks.filter(w=>w&&w.type==='folder'), books=allBooks.filter(w=>w&&w.type!=='folder');
            const selectedBookCount=books.filter(w=>draftSettings.worldBookIds.includes(w.id)).length;
            const folderHtml=folders.map(f=>{const children=books.filter(w=>w.parentId===f.id);return `<details class="ot-book-folder" open><summary>📁 ${esc(f.name||'未命名资料夹')} <small>${children.length} 项</small></summary>${children.map(w=>`<label><input type="checkbox" data-wb="${esc(w.id)}" ${draftSettings.worldBookIds.includes(w.id)?'checked':''}><span><b>${esc(w.name||'未命名世界书')}</b><details class="ot-book-preview"><summary>查看内容</summary><small>${esc(w.description||w.content||'（没有内容）')}</small></details></span></label>`).join('')||'<div class="ot-empty">资料夹是空的</div>'}</details>`}).join('');
            const rootBooks=books.filter(w=>!w.parentId).map(w=>`<label><input type="checkbox" data-wb="${esc(w.id)}" ${draftSettings.worldBookIds.includes(w.id)?'checked':''}><span><b>${esc(w.name||'未命名世界书')}</b><details class="ot-book-preview"><summary>查看内容</summary><small>${esc(w.description||w.content||'（没有内容）')}</small></details></span></label>`).join('');
            body=`<p class="ot-setting-intro">选择这条相遇故事要使用的世界书。只影响此角色的相遇剧情。</p><div class="ot-book-selected">已选中 <b id="ot-wb-selected-count">${selectedBookCount}</b> 项</div><div class="ot-book-list">${folderHtml}${rootBooks||''}${!folders.length&&!rootBooks?'<div class="ot-empty">目前没有可选的世界书</div>':''}</div>`;
        } else if(settingsKind==='persona'){
            body=`<p class="ot-setting-intro">这里的修改只套用在相遇故事，不会覆盖线上角色资料。</p><label class="ot-setting-field">CHAR 人设<textarea id="ot-char-persona" rows="6">${esc(draftSettings.persona)}</textarea></label><label class="ot-setting-field">USER 人设<textarea id="ot-user-persona" rows="5">${esc(draftSettings.myPersona)}</textarea></label>`;
        } else if(settingsKind==='api'){
            body=`<p class="ot-setting-intro">选择相遇专属 API 预设时会优先使用；选「跟随全局」时，先用角色专属 API，没有角色专属设定才用全局预设。</p><label class="ot-setting-field">API 来源<select id="ot-api-select"><option value="current" ${draftSettings.apiPresetId==='current'?'selected':''}>跟随全局</option>${(db.apiPresets||[]).map(p=>`<option value="${esc(p.id)}" ${draftSettings.apiPresetId===p.id?'selected':''}>${esc(p.name||'API 预设')}</option>`).join('')}</select></label><label class="ot-setting-field">每次回复字数<input id="ot-word-count" type="number" inputmode="numeric" min="50" max="5000" step="50" placeholder="留空 = 不限制" value="${esc(draftSettings.wordCount===''||draftSettings.wordCount==null?'':draftSettings.wordCount)}"></label><label class="ot-setting-field">叙事人称<select id="ot-pov-select"><option value="" ${!draftSettings.pov?'selected':''}>不指定</option><option value="first" ${draftSettings.pov==='first'?'selected':''}>第一人称（角色本人叙述）</option><option value="second" ${draftSettings.pov==='second'?'selected':''}>第二人称（以「你」称呼使用者）</option><option value="third" ${draftSettings.pov==='third'?'selected':''}>第三人称（旁观视角）</option></select></label><small class="ot-settings-hint">字数和人称只在没有启用酒馆预设时按这里的设定为准；选了酒馆预设后，预设里的相关要求优先，这里的设定优先级更低。</small>`;
        } else if(settingsKind==='tavern'){
            const tp=window.TavernPresets,presets=tp?tp.list():[],cur=presets.find(p=>p.id===draftSettings.theaterPresetId);
            body=`<div class="ot-st-presets"><select id="ot-tavern-select">${tp?tp.optionsHtml(draftSettings.theaterPresetId):'<option value="">不使用预设</option>'}</select><button type="button" id="ot-preset-goto" class="ot-file-button">前往预设管理</button></div><small class="ot-settings-hint">${cur?`已选「${esc(cur.name)}」，共 ${cur.total} 条条目，当前开启 ${cur.enabled} 条。`:(tp&&tp.locked&&tp.locked()?'🔒 预设需要先通过 SillyTavern 玩家认证才能使用，请到「更多 › 预设」认证。':(presets.length?'选一个预设，相遇生成时会带上它已开启的条目。':'还没有预设。'))}这里是全局预设；单段相遇若在游玩页功能栏另选了预设，则以那一段的选择为准。导入和编辑条目请到「更多 › 预设」。</small>`;
        } else if(settingsKind==='css'){
            body=`<p class="ot-setting-intro">可直接编辑样式，只作用于相遇页面。预设中已标注游玩页标题、旁白、用户消息、角色消息、引号对话、输入框和功能栏；自定义选择器请以 #offline-theater-overlay 开头，避免影响其他页面。头像可用变量 --ot-av-user（我）和 --ot-av-char（角色），例如 background-image: var(--ot-av-user)。</p><div class="ot-css-bar"><div><b>CSS 预设</b><small>载入 · 存档 · 导入文件</small></div><button type="button" id="ot-css-manage" class="ot-file-button">管理</button></div><textarea id="ot-css" class="ot-css-editor" spellcheck="false">${esc(draftSettings.css??DEFAULT_CSS)}</textarea>`;
        } else if(settingsKind==='reading'){
            const s=findSession();const view=s?.displaySettings||{};
            body=`<p class="ot-setting-intro">调整这一段故事的字体大小。</p><label class="ot-setting-field">字体大小 <span id="ot-font-value">${view.fontSize||15}px</span><input id="ot-font-size" type="range" min="13" max="22" value="${view.fontSize||15}"></label>`;
        }
        main().innerHTML=`<div class="ot-settings-page"><header><button id="ot-settings-back">‹</button><div><span class="ot-kicker">STORY SETTINGS</span><h1>${labels[settingsKind]||'设定'}</h1></div><button id="ot-settings-save" class="ot-save">保存</button></header><div class="ot-settings-content">${body}</div></div>`;
        main().querySelector('#ot-settings-back').onclick=()=>{draftSettings=null;settingsKind='';activeSessionId?renderSession():renderHome();};
        main().querySelector('#ot-settings-save').onclick=saveSettings;
        main().querySelectorAll('[data-wb]').forEach(input=>input.onchange=()=>{const wid=input.dataset.wb;draftSettings.worldBookIds=input.checked?[...new Set([...draftSettings.worldBookIds,wid])]:draftSettings.worldBookIds.filter(x=>x!==wid);const count=main().querySelector('#ot-wb-selected-count');if(count)count.textContent=String((db.worldBooks||[]).filter(w=>w&&w.type!=='folder'&&draftSettings.worldBookIds.includes(w.id)).length);});
        main().querySelector('#ot-api-select')?.addEventListener('change',e=>draftSettings.apiPresetId=e.target.value);
        main().querySelector('#ot-word-count')?.addEventListener('input',e=>{draftSettings.wordCount=e.target.value;});
        main().querySelector('#ot-pov-select')?.addEventListener('change',e=>{draftSettings.pov=e.target.value;});
        main().querySelector('#ot-char-persona')?.addEventListener('input',e=>draftSettings.persona=e.target.value);
        main().querySelector('#ot-user-persona')?.addEventListener('input',e=>draftSettings.myPersona=e.target.value);
        main().querySelector('#ot-css')?.addEventListener('input',e=>draftSettings.css=e.target.value);
        main().querySelector('#ot-css-manage')?.addEventListener('click',openCssManager);
        main().querySelector('#ot-tavern-select')?.addEventListener('change',e=>{draftSettings.theaterPresetId=e.target.value;renderSettings();});
        main().querySelector('#ot-preset-goto')?.addEventListener('click',()=>{if(busy)return;draftSettings=null;settingsKind='';close();window.TavernPresets?.open();});
        const font=main().querySelector('#ot-font-size');font?.addEventListener('input',()=>{main().querySelector('#ot-font-value').textContent=`${font.value}px`;document.querySelector('.ot-story-view')?.style.setProperty('--ot-reading-size',`${font.value}px`);});
    }
    async function saveSettings() {
        const c=chat();if(!c||!draftSettings)return;
        if(settingsKind==='css'){db.offlineTheaterCss=draftSettings.css??'';applyCss();}
        {const wc=Math.round(Number(draftSettings.wordCount));draftSettings.wordCount=wc>0?Math.min(5000,wc):'';}
        c.offlineTheaterSettings={...draftSettings,worldBookIds:[...draftSettings.worldBookIds]};
        const s=findSession();if(settingsKind==='reading'&&s){s.displaySettings=s.displaySettings||{};const font=main().querySelector('#ot-font-size');if(font)s.displaySettings.fontSize=Number(font.value);}
        await saveData();draftSettings=null;settingsKind='';activeSessionId?renderSession():renderHome();showToast?.('相遇设定已保存');
    }    async function deleteSession(sessionId) {
        const c=chat(), s=sessions(c).find(x=>x.id===sessionId); if(!c||!s)return;
        const syncedNote=s.synced ? ' 已同步到线上的共同经历也会一并删除。' : '';
        if(!confirm(`确定删除「${s.title||'未命名的相遇'}」？这段相遇剧情将无法恢复。${syncedNote}`))return;
        c.offlineTheaterSessions=sessions(c).filter(x=>x.id!==sessionId);
        if(Array.isArray(c.offlineTheaterMemories))c.offlineTheaterMemories=c.offlineTheaterMemories.filter(m=>m.sessionId!==sessionId);
        await saveData(); renderHome(); showToast?.('已删除这段相遇');
    }
    function applyCss() {
        let style = document.getElementById('offline-theater-custom-css');
        if (!style) { style=document.createElement('style'); style.id='offline-theater-custom-css'; document.head.appendChild(style); }
        style.textContent = db.offlineTheaterCss ?? DEFAULT_CSS;
    }
    function gapText(ms) { const m = Math.max(1, Math.round(ms / 60000)); return m < 60 ? `${m} 分钟` : (m < 1440 ? `${Math.round(m / 6) / 10} 小时` : `${Math.round(m / 144) / 10} 天`); }
    function sendNotice(c, kind, s) {
        try {
            const now = Date.now(), name = s.title || '相遇', rnd = () => Math.random().toString(36).slice(2, 6);
            const display = kind === 'start' ? `开启了线下相遇「${name}」` : `线下相遇「${name}」已结束，回到线上`;
            const context = kind === 'start'
                ? `${c.myName || '用户'}与${c.realName || c.name || '角色'}进入线下相遇模式，现实中见面。线下期间双方不会在线上回复消息，这不是冷落或失联。线下的剧情不写入线上聊天。`
                : `线下相遇「${name}」已结束，双方回到线上聊天。线下共度了约 ${gapText(now - (s.createdAt || now))}，这段时间没有线上回复是因为正在线下见面，不是长时间不回消息。请承接线下剧情留下的情绪与氛围自然地聊下去，不要表现得像隔了很久没联系。`;
            const disp = { id: `msg_ot_${now}_${rnd()}`, role: 'system', content: `[system-display:${display}]`, timestamp: now, isContextDisabled: true };
            const text = `[system: ${context}]`;
            c.history.push(disp, { id: `msg_context_${now}_${rnd()}`, role: 'user', content: text, parts: [{ type: 'text', text }], timestamp: now + 1 });
            if (typeof addMessageBubble === 'function') addMessageBubble(disp, c.id, currentChatType);
        } catch (e) { console.warn('[offline theater] notice', e); }
    }
    // ===== 酒馆卡开场白 =====
    function greetingList(c){const first=String(c?.firstMessage||'').trim(),alts=Array.isArray(c?.alternateGreetings)?c.alternateGreetings:[];return [first,...alts.map(x=>String(x||'').trim())].filter(Boolean);}
    function fillGreetingMacros(text,c){
        const charName=c.remarkName||c.realName||c.name||'角色',userName=c.myName||c.me?.name||'我';
        return String(text||'').replace(/\{\{\s*char\s*\}\}/gi,charName).replace(/\{\{\s*user\s*\}\}/gi,userName);
    }
    function greetingFieldHtml(c){
        const list=greetingList(c);
        return `<div class="ot-context-row ot-greeting-row"><label class="ot-check"><input id="ot-use-greeting" type="checkbox" ${list.length?'checked':''}><span>使用角色卡开场白</span><small>${list.length?list.length+' 个':'未设置'}</small></label>${list.length>1?`<button type="button" id="ot-greeting-pick" class="ot-file-button ot-greeting-pickbtn">主开场白 ▾</button>`:''}<button type="button" id="ot-greeting-toggle" class="ot-file-button">贴上 / 编辑</button></div><textarea id="ot-greeting-text" rows="6" hidden placeholder="贴上开场白，可用 {{char}} / {{user}}">${esc(list[0]||'')}</textarea>`;
    }
    function bindGreetingField(){
        const m=main(),c=chat(),list=greetingList(c),box=m.querySelector('#ot-greeting-text'),use=m.querySelector('#ot-use-greeting');
        if(!box)return;
        m.querySelector('#ot-greeting-toggle')?.addEventListener('click',()=>{box.hidden=!box.hidden;if(!box.hidden)box.focus();});
        // 多个开场白：点按钮弹出窗口，每个开场白显示完整内容，点一下就选定
        const pickBtn=m.querySelector('#ot-greeting-pick');let curIdx=0;
        const nameOf=i=>i===0?'主开场白':'备选 '+i;
        pickBtn?.addEventListener('click',()=>{
            if(!overlay)return;
            const dlg=document.createElement('div');dlg.className='ot-edit-dialog ot-greet-dialog';
            dlg.innerHTML=`<section><h3>选择开场白</h3><div class="ot-greet-list">${list.map((g,i)=>`<button type="button" class="ot-greet-item${i===curIdx?' is-current':''}" data-i="${i}"><b>${nameOf(i)}</b><span>${esc(fillGreetingMacros(g,c))}</span></button>`).join('')}</div><footer><button type="button" class="ot-greet-cancel">取消</button></footer></section>`;
            overlay.appendChild(dlg);
            const close=()=>dlg.remove();
            dlg.addEventListener('click',e=>{if(e.target===dlg){close();return;}if(e.target.closest('.ot-greet-cancel')){close();return;}
                const it=e.target.closest('.ot-greet-item');if(!it)return;
                curIdx=Number(it.dataset.i)||0;box.value=list[curIdx]||'';pickBtn.textContent=nameOf(curIdx)+' ▾';if(use)use.checked=true;close();});
        });
        box.addEventListener('input',()=>{if(box.value.trim()&&use)use.checked=true;});
    }
    async function start() {
        const c=chat(); if(!c) return;
        const opening=main().querySelector('#ot-opening').value.trim();
        const title=main().querySelector('#ot-session-title')?.value.trim()||'初次相遇';
        const readAll=main().querySelector('#ot-diaries').checked;
        const contextCount=Math.max(0,Math.min(100,Number(main().querySelector('#ot-context-count')?.value)||0));
        const readRecentContext=!!main().querySelector('#ot-context-enabled')?.checked;
        const prefs=characterSettings(c);
        const theaterPresetId=prefs.theaterPresetId||'';
        const useGreeting=!!main().querySelector('#ot-use-greeting')?.checked;
        const greetRaw=String(main().querySelector('#ot-greeting-text')?.value||'').trim();
        const greeting=useGreeting&&greetRaw?fillGreetingMacros(greetRaw,c):'';
        // 角色还没有开场白时，把这次贴的内容记成主开场白，下次直接可选
        if(greetRaw&&!String(c.firstMessage||'').trim())c.firstMessage=greetRaw;
        const startMessages=[];
        if(greeting)startMessages.push({role:'assistant',content:greeting,at:Date.now()});
        if(opening)startMessages.push({role:'user',content:opening,at:Date.now()+1});
        const s={id:id(),title:title.slice(0,80),openingPrompt:opening||'请从自然的相遇初次见面开始，以角色视角描写相遇并留给使用者回应。',createdAt:Date.now(),updatedAt:Date.now(),readAllJournals:readAll,readRecentContext,contextCount,offlineContextCount:20,theaterPresetId,apiPresetId:prefs.apiPresetId,worldBookIds:[...prefs.worldBookIds],persona:prefs.persona,myPersona:prefs.myPersona,displaySettings:{fontSize:15,effect:'none'},messages:startMessages,completed:false,synced:false,autoSummaryInterval:0,autoSummaryCursor:0};
        s.noticeEnd=!!c.offlineTheaterNotice?.end; sessions(c).push(s); activeSessionId=s.id; if(c.offlineTheaterNotice?.start)sendNotice(c,'start',s); await saveData(); renderSession();
        // 只有开场白、没写开场情境：直接停在开场白，等使用者先回应，不额外呼叫 API
        if(greeting&&!opening)return;
        await generate(s.openingPrompt, false, Boolean(opening));
    }
    function diaryContext(c,s) { return s.readAllJournals ? (c.memoryJournals||[]).filter(d=>d&&d.content&&d.offlineTheaterSessionId!==s.id).map(d=>`【${d.title||'日记'}】\n${d.content}`).join('\n\n---\n\n') : ''; }
    function recentContext(c,s) {
        if(s?.readRecentContext===false)return '';
        const count=Math.max(0,Math.min(100,Number(s?.contextCount??12)||0));
        if(!count)return '';
        return (c.history||[]).slice(-count).map(m=>`${m.role==='user'?'我':(c.remarkName||c.name||c.realName||'角色')}: ${stripOnlineFormat(String(m.content||'')).replace(/^\[[^\]]*消息：|\]$/g,'')}`).join('\n');
    }
    // 酒馆预设以「相遇设定」里当前选的为准（旧的相遇段落不再沿用建立时存下的预设）；从没保存过设定时才用段落里存的
    function presetIdOf(c,s){
        if(window.TavernPresets&&window.TavernPresets.locked&&window.TavernPresets.locked())return '';// 未通过酒馆玩家认证：预设不生效
        // 单段相遇专属预设优先（'__none__' = 本段明确不用预设）；专属预设已被删除时退回全局
        const o=s&&s.theaterPresetOverride;
        if(o==='__none__')return '';
        if(o&&(!window.TavernPresets||!window.TavernPresets.find||window.TavernPresets.find(o)))return o;
        const saved=c&&c.offlineTheaterSettings;return saved?(saved.theaterPresetId||''):(s&&s.theaterPresetId||'');
    }
    function globalPresetIdOf(c){const saved=c&&c.offlineTheaterSettings;return saved?(saved.theaterPresetId||''):'';}
    function cotHintText(c,s){
        const presetOn=!!(window.TavernPresets&&presetIdOf(c,s)&&window.TavernPresets.messages(presetIdOf(c,s),c).length);
        return presetOn?'当前使用了预设，会读取预设里的思维链，这个开关不起作用':(db.cotSettings?.enabled?'没有使用预设时，附带聊天设置里的全局思维链':'全局思维链未开启，需先在聊天设置里打开');
    }
    function sessionPresetHint(c,s){
        const list=window.TavernPresets?.list?.()||[],o=s&&s.theaterPresetOverride||'';
        if(o==='__none__')return '本段不使用酒馆预设';
        const sel=list.find(p=>p.id===o);
        if(sel)return `本段专属：「${sel.name}」，不受全局影响`;
        const g=list.find(p=>p.id===globalPresetIdOf(c));
        return g?`跟随全局：「${g.name}」`:'跟随全局：未使用预设';
    }
    function sessionPresetHtml(c,s){
        const list=window.TavernPresets?.list?.()||[],o=s&&s.theaterPresetOverride||'';
        const cur=o==='__none__'?'__none__':(list.some(p=>p.id===o)?o:'');
        const g=list.find(p=>p.id===globalPresetIdOf(c));
        return `<label class="ot-preset-row">本段酒馆预设<select id="ot-session-preset" ${busy?'disabled':''}><option value="" ${cur===''?'selected':''}>跟随全局（${g?esc(g.name):'不使用预设'}）</option><option value="__none__" ${cur==='__none__'?'selected':''}>本段不使用预设</option>${list.map(p=>`<option value="${esc(p.id)}" ${cur===p.id?'selected':''}>${esc(p.name||'未命名预设')}</option>`).join('')}</select><small id="ot-session-preset-hint" style="display:block;margin-top:6px;font-size:12px;line-height:1.5;opacity:.6;word-break:break-all">${esc(sessionPresetHint(c,s))}</small></label>`;
    }
    function findSession() { const c=chat(); return c && sessions(c).find(s=>s.id===activeSessionId); }
    // 字数 / 人称：读「相遇设定」里当前保存的值；选了酒馆预设时，预设的要求优先，这里的优先级更低
    function narrationStyle(c,s) {
        const saved=(c&&c.offlineTheaterSettings)||{},lines=[];
        const povText={first:'使用第一人称叙述，叙述者是角色本人。',second:'使用第二人称叙述，以“你”称呼使用者。',third:'使用第三人称叙述，以旁观视角描写角色与使用者。'}[saved.pov];
        if(povText)lines.push(povText);
        const wc=Math.round(Number(saved.wordCount));
        if(wc>0)lines.push(`每次回复的字数控制在约 ${wc} 字。`);
        if(!lines.length)return '';
        if(window.TavernPresets&&presetIdOf(c,s))lines.push('若之后的预设条目对字数或人称另有规定，以预设条目为准。');
        return lines.join('\n');
    }
    // ===== 线上格式清理：相遇是纯叙事，不要出现 [xxx的消息：…]、[STATUS: …] 这类线上聊天 / 状态栏格式 =====
    function stripOnlineFormat(text){
        let t=String(text||''),out='',i=0;
        while(i<t.length){
            if(t[i]==='['&&/^\[\s*STATUS\s*[:：]/i.test(t.slice(i,i+24))){
                let depth=0,j=i;
                for(;j<t.length;j++){if(t[j]==='[')depth++;else if(t[j]===']'){depth--;if(depth===0){j++;break;}}}
                i=j;continue;
            }
            out+=t[i++];
        }
        out=out.replace(/\[[^\[\]\n]{1,30}的(?:消息|语音|語音)[：:]([\s\S]*?)\](?=\s*(?:\n|$|\[))/g,'$1');
        return out.replace(/\n{3,}/g,'\n\n').trim();
    }
    function usingPreset(c,s){const id=presetIdOf(c,s);return !!(id&&window.TavernPresets&&window.TavernPresets.find&&window.TavernPresets.find(id));}
    // 没选酒馆预设时用的精简系统提示词：只带人设 / 世界书 / 记忆，不带线上聊天的消息格式、状态栏、「纯线上互动」等规则
    function leanSystemPrompt(c,s){
        const wb=pos=>(c.worldBookIds||[]).map(id=>(db.worldBooks||[]).find(w=>w&&w.id===id&&w.position===pos)).filter(Boolean).sort((a,b)=>(a.depth||100)-(b.depth||100)).map(w=>w.content).filter(Boolean).join('\n');
        const charName=c.realName||c.name||'角色',userName=c.myName||'我',parts=[];
        const lb=wb('limit_break');if(lb)parts.push(lb);
        parts.push(`你正在为一段小说式的现实见面剧情扮演角色「${charName}」，与「${userName}」在现实世界中见面。`);
        const before=wb('before');if(before)parts.push(before);
        parts.push(`<char_settings>\n角色名：${charName}。对方的称呼：${userName}。\n角色设定：${c.persona||'一个友好、乐于助人的伙伴。'}\n</char_settings>`);
        const after=wb('after');if(after)parts.push(after);
        const guide=wb('guidelines');if(guide)parts.push(guide);
        if(c.myPersona)parts.push(`<用户人设>\n关于${userName}的人设：${c.myPersona}\n</用户人设>`);
        if(!s.readAllJournals){const fav=(c.memoryJournals||[]).filter(j=>j&&j.isFavorited&&j.content).map(j=>`标题：${j.title}\n内容：${j.content}`).join('\n\n---\n\n');if(fav)parts.push(`<剧情记忆>\n这是需要长期记住的、我们之间发生过的往事背景：\n${fav}\n</剧情记忆>`);}
        const mem=(c.offlineTheaterMemories||[]).filter(m=>m&&m.content).map(m=>m.content).join('\n\n---\n\n');
        if(mem)parts.push(`<相遇共同经历>\n以下是我们在相遇剧情中确认带回线上、需要延续的共同经历：\n${mem}\n</相遇共同经历>`);
        return parts.join('\n\n').replace(/\{\{\s*user\s*\}\}/gi,userName).replace(/\{\{\s*char\s*\}\}/gi,charName);
    }
    function promptFor(c,s) {
        const effective={...c,worldBookIds:s.worldBookIds||c.worldBookIds,persona:s.persona??c.persona,myPersona:s.myPersona??c.myPersona};
        const lean=currentChatType==='private'&&!usingPreset(c,s);
        let system=lean ? leanSystemPrompt(effective,s) : (currentChatType==='private'&&typeof generatePrivateSystemPrompt==='function' ? generatePrivateSystemPrompt(effective) : (typeof generateGroupSystemPrompt==='function'?generateGroupSystemPrompt(effective):''));
        const diaries=diaryContext(c,s), prior=recentContext(c,s);
        system += `\n\n【相遇见面剧情模式】接下来是使用者与角色在现实世界见面时发生的剧情。严格沿用既有人设、关系、世界观与角色说话方式。场景是现实见面；不要输出地点标签、角色立绘描述、聊天气泡格式或系统解说。以自然、细腻、沉浸式小说叙事呈现，可描写动作、神情、环境与对话。这是一条独立剧情线，不要写入一般聊天。`;
        if(lean) system += `\n\n【输出格式·最高优先级】这不是线上聊天，只输出小说式的叙事正文（动作、神情、环境、对话）。严禁输出任何方括号格式或系统标记，包括但不限于：[角色名的消息：…]、[…的语音：…]、[…的表情包：…]、[…发来的照片/视频：…]、[TRANSFER…]、[CALL…]、[STATUS: …] 状态栏、朋友圈 / 论坛 / 点赞 / 评论区、更新状态等。不要输出状态栏，也不要在结尾附加任何额外的栏位或元数据。`;
        const style=narrationStyle(c,s);
        if(style) system += `\n\n【叙事要求】\n${style}`;
        if(prior) system += `\n\n【线上近期对话背景，只供维持连续性】\n${prior}`;
        if(diaries) system += `\n\n【角色全部日记，均作为剧情背景】\n${diaries}`;
        const sums=(s.summaries||[]).filter(x=>x&&x.content);
        if(sums.length) system += `\n\n【本次相遇此前的剧情摘要，按时间顺序，这些情节已经发生，请保持连贯，不要遗忘或重复】\n${sums.map((x,i)=>`(${i+1}) ${x.content}`).join('\n')}`;
        return system;
    }
    async function generate(userText, recordUser=true, reroll=false, replaceAt=-1, restore=null) {
        const c=chat(), s=findSession(); if(!c||!s||busy) return;
        if(recordUser){s.messages.push({role:'user',content:userText,at:Date.now()});s.updatedAt=Date.now();}
        const api=cfg(c,s); if(!api.url||!api.key||!api.model){if(restore)s.messages.splice(Math.min(restore.idx,s.messages.length),0,restore.removed);generationError='API 设定不完整，请先确认 API 设定';showToast?.(generationError);if(recordUser)await saveData();renderSession();return;}
        let restoreDone=false;
        busy=true; generationError=''; renderSession();
        try {
            if(recordUser)await saveData();
            const presetMsgs=window.TavernPresets?window.TavernPresets.messages(presetIdOf(c,s),c):[],injected=presetMsgs.filter(p=>p.depth!=null),messages=[{role:'system',content:promptFor(c,s)},...presetMsgs.filter(p=>p.depth==null).map(({role,content})=>({role,content}))],presetEnd=messages.length;
            if(!presetMsgs.length&&s.cotEnabled!==false&&db.cotSettings?.enabled){const active=c.exclusiveCotPreset||db.cotSettings.activePresetId||'default';const p=(db.cotPresets||[]).find(x=>x.id===active);const cot=(p?.items||[]).filter(x=>x.enabled).map(x=>x.content).filter(Boolean).join('\n\n');if(cot)messages.push({role:'system',content:cot});}
            const allSessionMessages=s.messages||[];let rerollUserAt=-1;if(reroll){for(let i=allSessionMessages.length-1;i>=0;i--){if(allSessionMessages[i].role==='user'){rerollUserAt=i;break;}}}
            const historyEnd=reroll?(rerollUserAt>=0?rerollUserAt:allSessionMessages.length):Math.max(0,allSessionMessages.length-(recordUser?1:0));const historyForRequest=allSessionMessages.slice(0,historyEnd);const offlineCount=Math.max(0,Math.min(100,Number(s.offlineContextCount??20)||0));const offlineMessages=offlineCount?historyForRequest.slice(-offlineCount):[];for(const m of offlineMessages){const isA=m.role==='assistant';messages.push({role:isA?'assistant':'user',content:isA?(splitThinking(m.content).visible||m.content):m.content});}
            messages.push({role:'user',content:userText});
            injected.forEach(p=>messages.splice(Math.max(presetEnd,messages.length-p.depth),0,{role:p.role,content:p.content}));
            controller=new AbortController();
            const requestApi={...api,streamEnabled:false};
            const {requestBody,endpoint,headers}=buildChatApiRequest(requestApi,messages,{temperature:api.temperatureEnabled&&api.temperature!==undefined?api.temperature:1});
            // 开了 Cloudflare 后台时，生成交给后台服务器做，切到后台也不会中断；没开 / 不支持就用本地直连
            let text,bgJobId='';
            {const A=window.UwUBackendAdapter;let bg=null;
             if(A?.fetchAIText)bg=await A.fetchAIText({requestBody,aiConfig:requestApi,kind:'offline',chatId:c.id,chatType:currentChatType,chatName:c.remarkName||c.realName||c.name||'',signal:controller.signal,onAccepted:async id=>{s.bgJob={id,at:Date.now()};await saveData();}});
             if(bg){text=bg.text;bgJobId=bg.jobId;}else text=await fetchAiResponse(requestApi,requestBody,headers,endpoint,false,controller.signal);}
            const answer=(usingPreset(c,s)?String(text||''):stripOnlineFormat(text)).trim(); if(!answer)throw new Error('没有生成内容');
            const assistantMessage={role:'assistant',content:answer,at:Date.now()};if(replaceAt>=0&&s.messages[replaceAt]?.role==='assistant')s.messages[replaceAt]=assistantMessage;else s.messages.push(assistantMessage);s.updatedAt=Date.now();
            delete s.bgJob;await saveData();if(bgJobId)window.UwUBackendAdapter?.ackAIJob?.(bgJobId);
        } catch(e) { if(s.bgJob){delete s.bgJob;saveData();} if(restore&&!s.messages.includes(restore.removed)&&!(restoreDone)){s.messages.splice(Math.min(restore.idx,s.messages.length),0,restore.removed);restoreDone=true;} if(e?.name!=='AbortError') { console.error('[offline theater]',e); generationError=`生成失败：${e?.message||'请稍后重试'}`; showToast?.(generationError); } }
        finally {busy=false;controller=null;if(!s.completed)await maybeAutoSummarizeOffline(c,s);renderSession();}
    }
    // 上次生成时页面被系统关掉了：后台服务器仍在生成，回来后接着取
    async function resumeBgJob(c,s){
        const A=window.UwUBackendAdapter,jobId=s.bgJob?.id;
        if(!jobId||busy)return;
        if(!A?.resumeAIText||!A.isCloudflareEnabled?.()){delete s.bgJob;await saveData();return;}
        busy=true;generationError='';controller=new AbortController();renderSession();
        try{
            const r=await A.resumeAIText({jobId,signal:controller.signal});
            const answer=(usingPreset(c,s)?String(r.text||''):stripOnlineFormat(r.text)).trim();if(!answer)throw new Error('没有生成内容');
            if(!s.messages.some(m=>m.bgJobId===jobId)){s.messages.push({role:'assistant',content:answer,at:Date.now(),bgJobId:jobId});s.updatedAt=Date.now();}
            delete s.bgJob;await saveData();A.ackAIJob?.(jobId);
        }catch(e){delete s.bgJob;await saveData();if(e?.name!=='AbortError'){generationError=`后台任务没有取回：${e?.message||'请重试'}。可以直接点「再次调用」`;showToast?.(generationError);}}
        finally{busy=false;controller=null;renderSession();}
    }
    function sumCursor(s){return Math.max(0,...(s.summaries||[]).map(x=>Number(x.end)||0));}
    async function maybeAutoSummarizeOffline(c,s){const interval=Math.max(0,Math.min(200,Number(s.autoSummaryInterval)||0)),start=sumCursor(s);if(!interval||s.messages.length-start<interval||busy)return;await summarizeOfflineRange(c,s,start,start+interval);}
    // 摘要沿用线上日记的总结设定（chat.journalStyleSettings：默认第一人称 / 摘要第三人称 / 自定义世界书风格）
    function summaryPromptFor(c,s,merge){
        const st=c.journalStyleSettings||{mode:'default',customWorldBookIds:[]};
        const books=(ids)=>(ids||[]).map(i=>(db.worldBooks||[]).find(w=>w&&w.id===i)).filter(Boolean).sort((a,b)=>(a.depth||100)-(b.depth||100));
        const bookText=books(s.worldBookIds||c.worldBookIds).map(w=>w.content).filter(Boolean).join('\n\n');
        const cname=c.remarkName||c.name||c.realName||'角色';
        const outFmt=merge?'你的输出必须使用XML标签包裹：<title>年月日·简洁标题（相遇故事没有真实日期时，用故事标题或事件概括）</title><content>完整的日记正文</content>，不要输出任何其他多余的文字。':'你的输出必须使用XML标签包裹：<content>摘要正文</content>，不要输出任何其他多余的文字。';
        const mergeNote=merge?'下面给出的不是原始对话，而是同一次相遇中按先后顺序排列的多段剧情摘要。请把它们整理合并成一篇连贯的完整内容，保留所有确定发生的事件、情感变化与重要承诺，不新增内容，不遗漏关键信息。\n\n':'';
        if(st.mode==='summary'){
            return `你是一个专业的剧情记录总结助手。${merge?'':'请根据提供的相遇故事对话，生成一份精简的剧情摘要。'}\n\n${mergeNote}要求：\n1. 体现先后进程：按故事发生的先后顺序组织，写清地点、事件与转折。\n2. 客观平实：使用第三人称视角，客观陈述事实，禁止使用强烈的情绪词汇，保持冷静克制。\n3. 抓取重点：识别核心事件、重要转折、关键决定与信息，忽略琐碎细节。\n4. 关键原话：仅当出现极高情感价值或重大剧情价值的对话时才直接引用原话，用引号包裹，严格控制数量。\n5. 不要升华、感悟或评价，只记录发生了什么。\n\n${outFmt}`;
        }
        let p=`你是一个日记整理助手。请以角色“${cname}”的第一人称视角，总结以下相遇故事${merge?'的剧情摘要':'对话'}。请专注于重要的情绪、事件和细节，保留确定发生的内容，不新增内容。\n\n${mergeNote}为了更好地理解角色和背景，请参考以下信息：\n=====\n`;
        if(bookText)p+=`世界观设定:\n${bookText}\n\n`;
        p+=`你的角色设定:\n- 角色名: ${c.realName||cname}\n- 人设: ${s.persona??c.persona??'一个友好、乐于助人的伙伴。'}\n\n我的角色设定:\n- 我的称呼: ${c.myName||'我'}\n- 我的人设: ${s.myPersona??c.myPersona??'无特定人设。'}\n=====\n`;
        if(st.mode==='custom'){const t=books(st.customWorldBookIds).map(w=>w.content).filter(Boolean).join('\n\n');if(t)p+=`\n特别格式/风格要求：请优先严格遵循以下风格指南或格式要求来撰写：\n${t}\n\n`;}
        return p+`\n请基于以上背景信息总结对话。${outFmt}`;
    }
    async function summarizeOfflineRange(c,s,start,end){if(!c||!s||busy||end<=start)return false;const api=cfg(c,s);if(!api.url||!api.key||!api.model){showToast?.('相遇总结失败：API 设定不完整');return false;}const dialog=s.messages.slice(start,end).map(m=>`${m.role==='user'?'我':(c.remarkName||c.name||c.realName||'角色')}：${splitThinking(m.content).visible||m.content}`).join('\n\n');busy=true;controller=new AbortController();try{const messages=[{role:'system',content:summaryPromptFor(c,s)},{role:'user',content:dialog}];const {requestBody,endpoint,headers}=buildChatApiRequest(api,messages,{temperature:.4});let summary=String(await fetchAiResponse(api,requestBody,headers,endpoint,false,controller.signal)||'').trim();const mm=summary.match(/<content>([\s\S]*?)<\/content>/i);if(mm)summary=mm[1].trim();else summary=summary.replace(/<\/?(?:title|content)>/gi,'').trim();if(!summary)throw new Error('摘要为空');if(!Array.isArray(s.summaries))s.summaries=[];s.summaries.push({id:`sum_${Date.now()}_${Math.random().toString(36).slice(2,7)}`,start,end,content:summary,createdAt:Date.now(),journalId:null});s.autoSummaryCursor=Math.max(Number(s.autoSummaryCursor)||0,end);await saveData();showToast?.('已整理成剧情摘要');return true;}catch(e){if(e?.name!=='AbortError'){console.error('[offline theater summary]',e);showToast?.(`相遇总结失败：${e?.message||'请重试'}`);}return false;}finally{busy=false;controller=null;}}
    function summaryDialog(c,s){
        overlay.querySelectorAll('.ot-sum-dialog').forEach(n=>n.remove());
        const box=document.createElement('div');box.className='ot-edit-dialog ot-sum-dialog';overlay.appendChild(box);
        const close=()=>{box.remove();renderSession();};
        const journalOf=x=>x.journalId&&(c.memoryJournals||[]).find(j=>j&&j.id===x.journalId);
        const mergePicker=()=>{
            const list=s.summaries||[];if(!list.length){showToast?.('还没有摘要可以合并');return;}
            box.innerHTML=`<section><h3>选择要写入线上日记的摘要</h3><p class="ot-sum-hint">勾选后会按先后顺序整理成一篇日记，再写入线上日记，整理方式沿用日记总结设定。</p><div class="ot-sum-list">${list.map((x,i)=>`<label class="ot-sum-pick"><input type="checkbox" value="${esc(x.id)}"><span><b>第 ${i+1} 段 · 第 ${x.start+1}–${x.end} 条${journalOf(x)?' · 已写入过':''}</b><small>${esc(x.content.slice(0,90))}${x.content.length>90?'…':''}</small></span></label>`).join('')}</div><footer><button type="button" data-pick-all>全选</button><button type="button" data-pick-cancel>返回</button><button type="button" class="ot-sum-merge" data-pick-go>整理并写入</button></footer></section>`;
            box.querySelector('[data-pick-cancel]').onclick=draw;
            box.querySelector('[data-pick-all]').onclick=()=>{const cbs=[...box.querySelectorAll('input[type=checkbox]')];const all=cbs.every(i=>i.checked);cbs.forEach(i=>i.checked=!all);};
            box.querySelector('[data-pick-go]').onclick=async()=>{
                const ids=[...box.querySelectorAll('input:checked')].map(i=>i.value);const picked=list.filter(x=>ids.includes(x.id)).sort((a,b)=>a.start-b.start);
                if(!picked.length){showToast?.('请先勾选摘要');return;}
                if(busy){return;}
                const api=cfg(c,s);if(!api.url||!api.key||!api.model){showToast?.('API 设定不完整');return;}
                const go=box.querySelector('[data-pick-go]');go.disabled=true;go.textContent='整理中…';
                busy=true;controller=new AbortController();
                try{
                    const messages=[{role:'system',content:summaryPromptFor(c,s,true)},{role:'user',content:picked.map((x,i)=>`【第 ${i+1} 段摘要】\n${x.content}`).join('\n\n')}];
                    const {requestBody,endpoint,headers}=buildChatApiRequest(api,messages,{temperature:.4});
                    let out=String(await fetchAiResponse(api,requestBody,headers,endpoint,false,controller.signal)||'').trim();
                    const tm=out.match(/<title>([\s\S]*?)<\/title>/i),cm=out.match(/<content>([\s\S]*?)<\/content>/i);
                    const content=(cm?cm[1]:out.replace(/<\/?(?:title|content)>/gi,'')).trim(),title=(tm?tm[1].trim():'')||s.title||'相遇';
                    if(!content)throw new Error('整理结果为空');
                    if(!Array.isArray(c.memoryJournals))c.memoryJournals=[];
                    const jid=`journal_${Date.now()}_${Math.random().toString(36).slice(2,7)}`;
                    c.memoryJournals.push({id:jid,range:null,imported:false,offlineTheater:true,offlineTheaterSessionId:s.id,startMessageId:null,endMessageId:null,title,content,createdAt:Date.now(),chatId:c.id,chatType:currentChatType,isFavorited:false});
                    picked.forEach(x=>{x.journalId=jid;});
                    await saveData();showToast?.('已整理并写入线上日记');
                }catch(e){if(e?.name!=='AbortError'){console.error('[offline theater merge]',e);showToast?.(`写入失败：${e?.message||'请重试'}`);}}
                finally{busy=false;controller=null;}
                draw();
            };
        };
        function draw(){
            const list=s.summaries||[];const total=s.messages.length,cursor=Math.min(total,sumCursor(s)),interval=Number(s.autoSummaryInterval)||0;
            box.innerHTML=`<section><h3>剧情摘要 · ${list.length}</h3><p class="ot-sum-hint">共 ${total} 条 · 已总结到第 ${cursor} 条 · ${interval?`自动：每攒满 ${interval} 条未总结的，在生成后自动总结一段`:'自动总结已关闭'}。相遇会读取这些摘要避免忘记前面的剧情；想让线上聊天也记得，点下面的「合并摘要并写入线上日记」。</p><div class="ot-sum-list">${list.length?list.map((x,i)=>`<div class="ot-sum-card" data-sum="${esc(x.id)}"><div class="ot-sum-meta"><b>第 ${i+1} 段</b><span>第 ${x.start+1}–${x.end} 条${journalOf(x)?' · 已写入日记':''}</span></div><textarea spellcheck="false">${esc(x.content)}</textarea><div class="ot-sum-actions"><button type="button" data-act="save">保存</button><button type="button" data-act="del" class="ot-sum-del">删除</button></div></div>`).join(''):'<div class="ot-empty">还没有摘要。可以在功能栏设定每多少条自动总结，或在下面手动总结。</div>'}</div><div class="ot-sum-manual"><span>手动总结 第</span><input type="number" id="ot-sum-from" min="1" max="${total}" value="${Math.min(total,cursor+1)||1}"><span>到</span><input type="number" id="ot-sum-to" min="1" max="${total}" value="${total}"><span>条</span></div><footer class="ot-sum-foot"><button type="button" class="ot-sum-merge" data-sum-merge ${list.length&&!busy?'':'disabled'}>合并摘要并写入线上日记</button><button type="button" class="ot-sum-go" data-sum-now ${total>0&&!busy?'':'disabled'}>总结</button><button type="button" data-sum-close>关闭</button></footer></section>`;
            box.querySelector('[data-sum-close]').onclick=close;
            box.querySelector('[data-sum-merge]').onclick=mergePicker;
            box.querySelector('[data-sum-now]').onclick=async()=>{const a=Math.max(1,Math.min(total,Number(box.querySelector('#ot-sum-from').value)||1)),z=Math.max(1,Math.min(total,Number(box.querySelector('#ot-sum-to').value)||total));if(z<a){showToast?.('结束条数不能小于起始条数');return;}box.querySelector('[data-sum-now]').disabled=true;box.querySelector('[data-sum-now]').textContent='总结中…';await summarizeOfflineRange(c,s,a-1,z);draw();};
            box.querySelectorAll('.ot-sum-card').forEach(card=>{const x=(s.summaries||[]).find(v=>v.id===card.dataset.sum);if(!x)return;const ta=card.querySelector('textarea');
                card.querySelectorAll('[data-act]').forEach(btn=>btn.onclick=async()=>{const act=btn.dataset.act;
                    if(act==='save'){x.content=ta.value.trim()||x.content;await saveData();showToast?.('已保存');draw();}
                    else if(act==='del'){if(!confirm('删除这段摘要？已写入的日记不会被删除。'))return;s.summaries=s.summaries.filter(v=>v!==x);await saveData();draw();}
                });});
        }
        draw();
    }
    function splitThinking(content){let visible=String(content??''),thinking=[];const extract=(pattern)=>{visible=visible.replace(pattern,match=>{thinking.push(match.replace(/^<[^>]*>/,'').replace(/<\/[^>]*>$/,'').trim());return '';});};extract(/<(thinking|think|analysis|reasoning)\b[^>]*>[\s\S]*?<\/\1\s*>/gi);extract(/<(thinking|think|analysis|reasoning)\b[^>]*>[\s\S]*$/i);extract(/<水印[^>]*>[\s\S]*?<\/水印\s*>/gi);extract(/<details\b[^>]*>[\s\S]*?<\/details\s*>/gi);extract(/<!--[\s\S]*?-->/g);visible=visible.replace(/<\/(?:think|thinking|analysis|reasoning)\s*>/gi,'').replace(/<丢失文稿修复\s*>|<\/丢失文稿修复\s*>/g,'');
        // 预设要求用 <content> 包裹正文时，只去掉标签本身（含只出现一半、大小写不同、带空格或被转义成 &lt; 的情况），正文保留
        visible=visible.replace(/<\s*\/?\s*content\b[^>]*>/gi,'').replace(/&lt;\s*\/?\s*content\b[^&]*?&gt;/gi,'');
        return {visible:visible.trim(),thinking:thinking.filter(Boolean).join('\n\n')};}
    function formatStoryMessage(content,role){const raw=splitThinking(content).visible;const pattern=/“[\s\S]*?”|「[\s\S]*?」|『[\s\S]*?』|‘[\s\S]*?’|"[^"\n]+"/g;let html='',last=0,match;while((match=pattern.exec(raw))){html+=esc(raw.slice(last,match.index))+`<span class="ot-dialogue">${esc(match[0])}</span>`;last=match.index+match[0].length;}html+=esc(raw.slice(last));return html.replace(/\n/g,'<br>');}
    function editMessageDialog(message,session){
        overlay.querySelectorAll('.ot-edit-dialog').forEach(n=>n.remove());
        main().querySelectorAll('.ot-message-actions,.ot-thinking-view').forEach(n=>n.remove());
        const box=document.createElement('div');box.className='ot-edit-dialog';
        box.innerHTML='<section><h3>编辑讯息</h3><textarea spellcheck="false"></textarea><footer><button type="button" data-edit-cancel>取消</button><button type="button" data-edit-save>保存</button></footer></section>';
        const ta=box.querySelector('textarea');ta.value=message.content||'';
        overlay.appendChild(box);
        const vv=window.visualViewport;
        const fit=()=>{if(!vv)return;box.style.top=vv.offsetTop+'px';box.style.height=vv.height+'px';ta.style.height=Math.max(120,Math.min(vv.height*.4,vv.height-190))+'px';};
        const unfit=()=>{if(vv){vv.removeEventListener('resize',fit);vv.removeEventListener('scroll',fit);}};
        if(vv){vv.addEventListener('resize',fit);vv.addEventListener('scroll',fit);fit();}
        const closeBox=()=>{unfit();box.remove();};
        box.querySelector('[data-edit-cancel]').onclick=closeBox;
        box.querySelector('[data-edit-save]').onclick=()=>{message.content=ta.value;session.updatedAt=Date.now();closeBox();Promise.resolve(saveData()).then(renderSession);};
        setTimeout(()=>{try{ta.focus({preventScroll:true});}catch(e){}},60);
    }
    // ===== 建立分支：从某一则讯息（含）起分出一段独立的相遇，原故事不动 =====
    async function createBranch(session,index){
        const c=chat();if(!c||!session)return;
        if(busy){showToast?.('正在生成中，请稍后再建立分支');return;}
        const base=session.title||'未命名的相遇';
        const name=prompt(`为这条分支命名（从 #${index+1} 之后分出，原故事不受影响）`,`${base}·分支`);
        if(name===null)return;
        const title=(name.trim()||`${base}·分支`).slice(0,80);
        const clone=x=>JSON.parse(JSON.stringify(x));
        const cut=index+1,{bgJob,...rest}=clone(session);
        const rnd=()=>Math.random().toString(36).slice(2,7);
        const branch={...rest,id:id(),title,createdAt:Date.now(),updatedAt:Date.now(),
            messages:clone((session.messages||[]).slice(0,cut)),completed:false,synced:false,
            summaries:(session.summaries||[]).filter(x=>x&&x.end<=cut).map(x=>({...clone(x),id:`sum_${Date.now()}_${rnd()}`,journalId:null})),
            autoSummaryCursor:Math.min(Number(session.autoSummaryCursor)||0,cut),
            branchOf:{id:session.id,title:base,at:cut}};
        sessions(c).push(branch);
        await saveData();
        activeSessionId=branch.id;viewSessionId=null;
        renderSession();
        showToast?.(`已建立分支「${title}」，现在是在分支里；原故事在相遇列表里`);
    }
    function showMessageActions(section,index,session){main().querySelectorAll('.ot-message-actions,.ot-thinking-view').forEach(node=>node.remove());const message=session.messages[index];if(!message)return;const thought=splitThinking(message.content).thinking;const row=document.createElement('div');row.className='ot-message-actions';row.innerHTML=`<span class="ot-message-no">#${index+1}</span>${thought?'<button type="button" data-message-thinking>查看思维链</button>':''}<button type="button" data-message-branch>建立分支</button><button type="button" data-message-edit>编辑</button><button type="button" data-message-delete>删除</button>`;section.appendChild(row);row.querySelector('[data-message-thinking]')?.addEventListener('click',()=>{let panel=section.querySelector('.ot-thinking-view');if(panel){panel.remove();return;}panel=document.createElement('div');panel.className='ot-thinking-view';panel.textContent=thought;row.before(panel);});row.querySelector('[data-message-branch]').onclick=()=>createBranch(session,index);row.querySelector('[data-message-edit]').onclick=()=>editMessageDialog(message,session);row.querySelector('[data-message-delete]').onclick=()=>{if(!confirm('确定删除这则讯息？'))return;session.messages.splice(index,1);session.updatedAt=Date.now();saveData().then(renderSession);};}
    function exportSessionsMenu() {
        const c=chat();if(!c)return;const list=sessions(c).slice().sort((a,b)=>(b.updatedAt||0)-(a.updatedAt||0));
        const rows=list.map((s,i)=>`<label><input type="checkbox" data-export-session="${i}" checked><span><b>${esc(s.title||'未命名的相遇')}</b><small>${new Date(s.createdAt||Date.now()).toLocaleDateString()} · ${(s.messages||[]).length} 则纪录</small></span></label>`).join('');
        const box=document.createElement('div');box.className='ot-export-dialog';box.innerHTML=`<section><h3>选择要导出的相遇</h3><div>${rows||'目前没有游玩纪录'}</div><fieldset class="ot-export-mode"><legend>导出内容</legend><label><input type="radio" name="ot-export-mode" value="plain" checked><span><b>只导出一般文字</b><small>不含思维链</small></span></label><label><input type="radio" name="ot-export-mode" value="cot"><span><b>连同思维链一起导出</b><small>保留原始内容里的思维链</small></span></label></fieldset><fieldset class="ot-export-mode"><legend>名字</legend><label><input type="checkbox" data-export-names checked><span><b>标注说话者名字</b><small>取消勾选则只导出内容，不带名字</small></span></label></fieldset><footer><button type="button" data-export-cancel>取消</button><button type="button" data-export-save>导出 TXT</button></footer></section>`;main().appendChild(box);
        box.querySelector('[data-export-cancel]').onclick=()=>box.remove();box.querySelector('[data-export-save]').onclick=()=>{const chosen=[...box.querySelectorAll('[data-export-session]:checked')].map(x=>list[Number(x.dataset.exportSession)]);if(!chosen.length){showToast?.('请先选择要导出的纪录');return;}const withCot=box.querySelector('input[name="ot-export-mode"]:checked')?.value==='cot';const withName=!!box.querySelector('[data-export-names]')?.checked;const text=chosen.map(s=>`《${s.title||'相遇故事'}》\n${new Date(s.createdAt||Date.now()).toLocaleString()}\n\n${(s.messages||[]).map(m=>`${withName?`${m.role==='user'?(c.myRemarkName||c.myName||'我'):(c.remarkName||c.name||'角色')}：\n`:''}${withCot?m.content:(splitThinking(m.content).visible||'')}`).join('\n\n')}`).join('\n\n\n');const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([text],{type:'text/plain;charset=utf-8'}));a.download='相遇游玩纪录.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000);box.remove();};
    }
    function atmosphereHtml(effect) {
        if(!effect||effect==='none')return '';
        const total=effect==='stars'?22:effect==='rain'?24:18;
        const cls=effect==='stars'?'ot-star':effect==='rain'?'ot-raindrop':'ot-flake';
        return `<div class="ot-atmosphere ${esc(effect)}" aria-hidden="true">${Array.from({length:total},(_,i)=>`<i class="${cls}" style="--x:${(i*47+13)%100}%;--y:${(i*29+10)%88}%;--delay:${(i%9)*-.83}s;--duration:${effect==='rain'?1.1+(i%7)*.16:6+(i%8)*.7}s;--size:${2+(i%4)}px"></i>`).join('')}</div>`;
    }
    function renderSession() {
        updateMini();
        overlay.classList.remove('ot-in-settings');overlay.classList.add('ot-in-session');
        const c=chat(),s=findSession();if(!c||!s){renderHome();return;}
        overlay.querySelector('.ot-back').textContent='‹';
        const name=c.realName||c.name||c.remarkName||'角色';
        const userName=c.myName||c.me?.name||c.me?.nickname||'我';
        if(viewSessionId!==s.id){viewSessionId=s.id;viewCount=PAGE_SIZE;}
        const total=(s.messages||[]).length,viewStart=Math.max(0,total-viewCount);
        const chapter=(s.messages||[]).length;const chapterDigits=String(Math.max(1,chapter)).length;
        const view=s.displaySettings||{};const effect=view.effect||'none';const fontSize=view.fontSize||15;
        const presetOn=!!(window.TavernPresets&&presetIdOf(c,s)&&window.TavernPresets.messages(presetIdOf(c,s),c).length);
        const avatarOf=(src,label)=>src?`<img src="${esc(src)}" alt="" draggable="false">`:`<b>${esc(String(label||'?').slice(0,1))}</b>`;
        const duoHtml=`<div class="ot-duo" data-front="char" role="button" aria-label="切换头像"><svg class="ot-orbit" viewBox="0 0 120 80" aria-hidden="true"><ellipse cx="60" cy="40" rx="57" ry="18"/><circle r="2.4"><animateMotion dur="7s" repeatCount="indefinite" path="M3,40 a57,18 0 1,0 114,0 a57,18 0 1,0 -114,0"/></circle></svg><span class="ot-duo-av ot-duo-user">${avatarOf(c.myAvatar||c.me?.avatar||'',userName)}</span><span class="ot-duo-av ot-duo-char">${avatarOf(c.avatar||'',name)}</span></div>`;
        main().innerHTML=`<div class="ot-story-view" data-effect="${esc(effect)}" style="--ot-reading-size:${fontSize}px"><div class="ot-story-content"><div class="ot-story-head" data-chapter="${String(Math.max(1,chapter)).padStart(2,'0')}"><button type="button" class="ot-chapter-back" aria-label="返回" ${chapterDigits>=4?'style="font-size:20px"':(chapterDigits===3?'style="font-size:25px"':'')}>${String(Math.max(1,chapter)).padStart(2,'0')}</button>${duoHtml}<span class="ot-kicker">${s.completed?'A MEMORY · 已收笔':'A MEETING · 故事进行中'}</span><h1>${esc(s.title)}</h1><div class="ot-story-meta"><span>${esc(name)}</span><i class="ot-meta-dot"></i><span>${new Date(s.createdAt).toLocaleDateString()}</span></div></div><div class="ot-divider">✦　✦　✦</div><article class="ot-pages">${viewStart>0?`<button type="button" id="ot-load-more" class="ot-load-more">↑ 加载更早的 ${Math.min(PAGE_SIZE,viewStart)} 条<small>还有 ${viewStart} 条未显示</small></button>`:''}${(s.messages||[]).map((m,i)=>i<viewStart?'':`<section class="ot-message ${m.role==='user'?'ot-user':'ot-character'}" data-message-index="${i}"><span class="ot-speaker">${m.role==='user'?esc(userName):esc(name)}</span><div>${formatStoryMessage(m.content,m.role)}</div></section>`).join('')}${busy?'<div class="ot-writing"><i></i><span>正在生成回应…</span></div>':(generationError?`<div class="ot-generation-error">${esc(generationError)}<div class="ot-error-actions"><span>已有的内容都保留着，直接点「再次调用」重试即可，不用重ROLL。</span><button type="button" id="ot-retry">再次调用</button></div></div>`:'')}</article>${s.completed?`<div class="ot-finished"><button class="ot-secondary" id="ot-summaries">查看摘要</button><button class="ot-secondary" id="ot-end">返回列表</button><button class="ot-secondary" id="ot-resend-end">补发提醒</button></div>`:`<div class="ot-divider ot-divider-end">✦　✦　✦</div><form class="ot-compose" id="ot-compose"><div class="ot-tools-wrap"><button type="button" id="ot-tools-toggle" aria-label="功能">✦</button><div class="ot-tools" id="ot-tools"><button type="button" id="ot-reroll" class="ot-tool-action" ${busy||!s.messages.some(m=>m.role==='assistant')?'disabled':''}><span aria-hidden="true">↻</span><span>重ROLL</span></button><label>字体预设<select id="ot-font-preset"><option value="">跟随全局</option>${(db.fontPresets||[]).map(p=>`<option value="${esc(p.name)}" ${view.fontPreset===p.name?'selected':''}>${esc(p.name)}</option>`).join('')}</select></label>${sessionPresetHtml(c,s)}<label class="ot-size-control">字体大小 <output id="ot-font-size-value">${fontSize}px</output><input id="ot-inline-font" type="range" min="12" max="24" step="1" value="${fontSize}"></label><label class="ot-tool-setting">每次带入相遇上下文<input type="number" id="ot-offline-context-count" min="0" max="100" step="1" value="${s.offlineContextCount??20}"><small>本段相遇对话，0 为不带入</small></label><label class="ot-tool-setting">每几条自动总结<input type="number" id="ot-auto-summary-interval" min="0" max="200" step="1" value="${s.autoSummaryInterval||0}"><small>每攒满这么多条未总结的，自动总结成摘要；0 为关闭</small></label><button type="button" id="ot-summaries" class="ot-tool-action"><span aria-hidden="true">✎</span><span>剧情摘要 · ${(s.summaries||[]).length}</span></button><label class="ot-tool-setting ot-cot-row">全局思维链<input type="checkbox" id="ot-cot-toggle" ${s.cotEnabled!==false?'checked':''}><small id="ot-cot-hint">${cotHintText(c,s)}</small></label><button type="button" id="ot-jump-latest" class="ot-tool-action"><span aria-hidden="true">⌖</span><span>定位最新回复</span></button><button type="button" id="ot-minimize" class="ot-tool-action"><span aria-hidden="true">▣</span><span>相遇小窗</span></button><button type="button" id="ot-finish" class="ot-tool-action" ${busy?'disabled':''}>结束这次相遇</button>${busy?'<button type="button" class="ot-tool-action" id="ot-cancel">取消生成</button>':''}</div></div><textarea id="ot-input" rows="1" placeholder="${busy?'The story is unfolding…':'Continue the story…'}" ${busy?'disabled':''}></textarea><button type="${busy?'button':'submit'}" class="ot-primary" id="ot-send" aria-label="${busy?'停止生成':'传送'}" title="${busy?'停止生成':'传送'}">${busy?'<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" aria-hidden="true"><path d="M0 0h24v24H0z" fill="none"/><path fill="currentColor" d="M12 2C6.486 2 2 6.486 2 12s4.486 10 10 10s10-4.486 10-10S17.514 2 12 2m0 18c-4.411 0-8-3.589-8-8s3.589-8 8-8s8 3.589 8 8s-3.589 8-8 8"/><path fill="currentColor" d="M9 9h6v6H9z"/></svg>':'<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" aria-hidden="true"><path d="M0 0h24v24H0z" fill="none"/><path fill="currentColor" d="M20.865 10.875L4.83 3.3a1.24 1.24 0 0 0-1.35.18c-.38.325-.525.825-.385 1.305l2.145 7.22l-2.14 7.21c-.145.48 0 .98.385 1.305a1.25 1.25 0 0 0 1.35.185l16.03-7.565c.44-.21.715-.64.715-1.13s-.275-.92-.715-1.13zm-16.17 8.23L6.58 12.75h4.915v-1.505h-4.91L4.7 4.89L19.745 12L4.7 19.105z"/></svg>'}</button></form>`}</div></div>`;
        // 头像变量：自定义 CSS 读不到 <img> 的地址，所以把两边头像存成 CSS 变量，CSS 里可写 background-image: var(--ot-av-user)
        // 没有头像时不设置，这样 var(--ot-av-user, url(...)) 里的备用图会生效
        [['--ot-av-user',c.myAvatar||c.me?.avatar||''],['--ot-av-char',c.avatar||'']].forEach(([k,v])=>{
            if(v)overlay.style.setProperty(k,'url("'+String(v).replace(/\\/g,'\\\\').replace(/"/g,'\\"').replace(/[\r\n]/g,'')+'")');
            else overlay.style.removeProperty(k);
        });
        main().querySelector('.ot-duo')?.addEventListener('click',e=>{const d=e.currentTarget;d.dataset.front=d.dataset.front==='char'?'user':'char';d.classList.remove('is-swap');void d.offsetWidth;d.classList.add('is-swap');});
        main().querySelector('.ot-chapter-back')?.addEventListener('click',()=>overlay.querySelector('.ot-back').click());
        main().querySelector('#ot-tools-toggle')?.addEventListener('click',()=>main().querySelector('#ot-tools').classList.toggle('is-open'));
        if(!window.__offlineToolsOutsideHandler){window.__offlineToolsOutsideHandler=true;document.addEventListener('pointerdown',e=>{const tools=document.querySelector('.ot-overlay #ot-tools');if(tools?.classList.contains('is-open')&&!e.target.closest('.ot-tools-wrap'))tools.classList.remove('is-open');});}
        { const inp=main().querySelector('#ot-input'),form=main().querySelector('#ot-compose');
          const sync=()=>{if(!inp||!form)return;form.classList.toggle('has-text',!!inp.value.trim());inp.style.height='auto';inp.style.height=Math.min(inp.scrollHeight,128)+'px';};
          inp?.addEventListener('input',sync); sync(); }
        main().querySelector('#ot-send')?.addEventListener('click',e=>{if(busy){e.preventDefault();controller?.abort();}});
        const applyStoryFont=(presetName)=>{const story=main().querySelector('.ot-story-view');if(!story)return;let stack='var(--font-family, sans-serif)';const preset=(db.fontPresets||[]).find(p=>p.name===presetName);if(preset){if(preset.isCustom&&preset.fontFamily){if(typeof injectCustomFont==='function')Promise.resolve(injectCustomFont(preset)).catch(()=>{});stack=`"${String(preset.fontFamily).replace(/"/g,'')}", var(--font-family, sans-serif)`;}else if(preset.url){const safeId=String(preset.id||preset.name).replace(/[^a-zA-Z0-9_-]/g,'_'),family=`OfflineTheater_${safeId}`;let style=document.getElementById(`ot-font-${safeId}`);if(!style){style=document.createElement('style');style.id=`ot-font-${safeId}`;style.textContent=`@font-face{font-family:"${family}";src:url(${JSON.stringify(preset.url)});font-display:swap}`;document.head.appendChild(style);}stack=`"${family}", var(--font-family, sans-serif)`;}else stack=`"${String(preset.name).replace(/"/g,'')}", var(--font-family, sans-serif)`;}story.style.setProperty('--ot-reading-font',stack);};
        applyStoryFont(view.fontPreset||'');
        main().querySelector('#ot-font-preset')?.addEventListener('change',e=>{s.displaySettings=s.displaySettings||{};s.displaySettings.fontPreset=e.target.value;applyStoryFont(e.target.value);saveData();});
        main().querySelector('#ot-inline-font')?.addEventListener('input',e=>{const story=main().querySelector('.ot-story-view');story?.style.setProperty('--ot-reading-size',`${e.target.value}px`);const out=main().querySelector('#ot-font-size-value');if(out)out.value=`${e.target.value}px`;s.displaySettings=s.displaySettings||{};s.displaySettings.fontSize=Number(e.target.value);});
        main().querySelector('#ot-inline-font')?.addEventListener('change',()=>saveData());
        const regenerate=async()=>{if(busy)return;const last=s.messages[s.messages.length-1];const lastUserIndex=s.messages.map(m=>m.role).lastIndexOf('user');const lastUser=lastUserIndex>=0?s.messages[lastUserIndex]:null;const promptText=lastUser?.content||s.openingPrompt;if(!promptText)return;
            // 最后一条是 CHAR 回复：重 ROLL，先把这轮回复删掉（失败或中止时会放回去）；最后一条是我的消息（上次生成失败）：直接再次调用
            if(last?.role==='assistant'){const idx=s.messages.length-1,removed=s.messages.splice(idx,1)[0];await generate(promptText,false,true,-1,{idx,removed});}else await generate(promptText,false,true,-1);};
        main().querySelector('#ot-reroll')?.addEventListener('click',regenerate);
        main().querySelector('#ot-retry')?.addEventListener('click',regenerate);
        main().querySelector('#ot-cot-toggle')?.addEventListener('change',e=>{s.cotEnabled=e.target.checked;saveData();});
        // 定位最新回复：一键跳到对方最新那条回复的第一行（回复很长时不用自己慢慢往上滑）
        main().querySelector('#ot-jump-latest')?.addEventListener('click',()=>{
            overlay.querySelector('#ot-tools')?.classList.remove('is-open');
            const pages=main().querySelector('.ot-pages');
            const list=main().querySelectorAll('.ot-message.ot-character');
            const target=list[list.length-1];
            if(!pages||!target){showToast?.('还没有对方的回复');return;}
            const top=pages.scrollTop+target.getBoundingClientRect().top-pages.getBoundingClientRect().top-8;
            pages.scrollTo({top:Math.max(0,top),behavior:'smooth'});
        });
        main().querySelector('#ot-minimize')?.addEventListener('click',minimizeToMini);
        main().querySelector('#ot-session-preset')?.addEventListener('change',async e=>{
            if(busy)return;
            s.theaterPresetOverride=e.target.value;
            await saveData();
            const h=main().querySelector('#ot-session-preset-hint');if(h)h.textContent=sessionPresetHint(c,s);
            const ch=main().querySelector('#ot-cot-hint');if(ch)ch.textContent=cotHintText(c,s);
            showToast?.('本段预设已更新，下一次生成起生效');
        });
        main().querySelectorAll('.ot-message[data-message-index]').forEach(section=>{const index=Number(section.dataset.messageIndex);let timer=null;const clear=()=>{if(timer){clearTimeout(timer);timer=null;}};section.addEventListener('pointerdown',e=>{if(e.target.closest('button,input,textarea'))return;timer=setTimeout(()=>showMessageActions(section,index,s),560);});['pointerup','pointerleave','pointercancel'].forEach(type=>section.addEventListener(type,clear));section.addEventListener('contextmenu',e=>{e.preventDefault();showMessageActions(section,index,s);});});
        if(!window.__offlineMessageActionDismiss){window.__offlineMessageActionDismiss=true;document.addEventListener('pointerdown',e=>{if(e.target.closest('.ot-message-actions,.ot-thinking-view'))return;document.querySelectorAll('.ot-message-actions,.ot-thinking-view').forEach(node=>node.remove());});}
                main().querySelector('#ot-compose')?.addEventListener('submit',e=>{e.preventDefault();const input=main().querySelector('#ot-input');const v=input.value.trim();generate(v||'请继续故事。',Boolean(v));});
        main().querySelector('#ot-cancel')?.addEventListener('click',()=>controller?.abort());
        main().querySelector('#ot-offline-context-count')?.addEventListener('change',async e=>{s.offlineContextCount=Math.max(0,Math.min(100,Number(e.target.value)||0));await saveData();});
        main().querySelector('#ot-auto-summary-interval')?.addEventListener('change',async e=>{const value=Math.max(0,Math.min(200,Number(e.target.value)||0));if(value!==s.autoSummaryInterval){s.autoSummaryInterval=value;}await saveData();});
        main().querySelector('#ot-resend-end')?.addEventListener('click',async()=>{if(busy)return;const cc=chat();if(!cc)return;sendNotice(cc,'end',s);await saveData();showToast?.('已在聊天里补发「回到线上」提醒');});
        main().querySelector('#ot-finish')?.addEventListener('click',async()=>{if(busy)return;s.completed=true;s.updatedAt=Date.now();{const cc=chat();if(cc&&(s.noticeEnd!==undefined?s.noticeEnd:cc.offlineTheaterNotice?.end))sendNotice(cc,'end',s);}await saveData();const c=chat(),session=s,from=Math.min(session.messages.length,sumCursor(session));activeSessionId=null;renderHome();if(c&&session.autoSummaryInterval>0&&from<session.messages.length)await summarizeOfflineRange(c,session,from,session.messages.length);});
        main().querySelector('#ot-summaries')?.addEventListener('click',()=>summaryDialog(c,s));
        main().querySelector('#ot-end')?.addEventListener('click',()=>{activeSessionId=null;renderHome();});
        applyCss();
        if(s.bgJob&&!busy)setTimeout(()=>{if(!busy&&findSession()===s)resumeBgJob(c,s);},0);
        { const pages=main().querySelector('.ot-pages');
          if(pages){
            pages.style.scrollBehavior='auto';
            if(keepScroll){pages.scrollTop=Math.max(0,pages.scrollHeight-keepScroll.h+keepScroll.t);keepScroll=null;}else pages.scrollTop=pages.scrollHeight;
            requestAnimationFrame(()=>{pages.style.scrollBehavior='';});
            const loadMore=()=>{if(loadLock||viewStart<=0)return;loadLock=true;keepScroll={h:pages.scrollHeight,t:pages.scrollTop};viewCount+=PAGE_SIZE;renderSession();setTimeout(()=>{loadLock=false;},350);};
            main().querySelector('#ot-load-more')?.addEventListener('click',loadMore);
            if(viewStart>0)setTimeout(()=>{pages.addEventListener('scroll',()=>{if(pages.scrollTop<24)loadMore();},{passive:true});},400);
          } }
    }    async function syncSummary() {
        const c=chat(),s=findSession(); if(!c||!s||busy)return;
        if(!s.messages?.length){showToast?.('这段相遇还没有对话内容');return;}
        const api=cfg(c,s); if(!api.url||!api.key||!api.model){showToast?.('API 设定不完整');return;}
        busy=true;renderSession();
        try {
            const dialog=s.messages.map(m=>`${m.role==='user'?'你':(c.remarkName||c.name||c.realName||'角色')}: ${m.content}`).join('\n\n');
            const messages=[{role:'system',content:'请把以下相遇见面剧情整理成一段简洁、客观、适合加入长期记忆的共同经历摘要。保留确定发生的事件、情感变化与承诺，不要新增内容。只输出摘要。'},{role:'user',content:dialog}];
            const {requestBody,endpoint,headers}=buildChatApiRequest(api,messages,{temperature:0.4});controller=new AbortController();
            const summary=String(await fetchAiResponse(api,requestBody,headers,endpoint,false,controller.signal)||'').trim();
            if(!summary)throw new Error('摘要为空');
            if(!Array.isArray(c.offlineTheaterMemories))c.offlineTheaterMemories=[];
            c.offlineTheaterMemories.push({id:id(),sessionId:s.id,title:s.title,content:summary,createdAt:Date.now()});s.synced=true;await saveData();showToast?.('已将共同经历带回线上');
        }catch(e){if(e?.name!=='AbortError'){console.error('[offline theater sync]',e);showToast?.(`同步失败：${e?.message||'请重试'}`);}}
        finally{busy=false;controller=null;renderSession();}
    }
    window.setupOfflineTheaterFeature=function(){
        const grid=document.querySelector('#chat-expansion-panel .expansion-grid'); if(!grid||document.getElementById('offline-theater-btn'))return;
        const item=document.createElement('div');item.className='expansion-item';item.id='offline-theater-btn';item.setAttribute('role','button');item.setAttribute('tabindex','0');item.innerHTML=`<div class="expansion-item-icon">${THEATER_ICON}</div><span class="expansion-item-name">相遇</span>`;grid.appendChild(item);item.addEventListener('click',open);item.addEventListener('keydown',e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();open();}});ensureDefaultCss();applyCss();
    };
})();

