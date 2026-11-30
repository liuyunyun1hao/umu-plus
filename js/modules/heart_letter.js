/* 心笺：独立于普通聊天气泡的手写往来。笔迹以向量点保存，不生成图片。 */
(function () {
    const ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none"/><g fill="none"><path fill="currentColor" d="M1.9 13.58c-.07-1.46-.1-2.19.36-2.5c.47-.31 1.13-.01 2.46.6l4.06 1.84c.2.1.3.14.4.16s.21.02.43.02h5.24c.23 0 .34 0 .45-.02s.22-.08.42-.18l3.53-1.72c1.34-.65 2-.98 2.48-.67s.45 1.05.4 2.54l-.22 5.79c-.03.9-.05 1.36-.34 1.64s-.74.28-1.65.28H4.15c-.9 0-1.36 0-1.65-.27c-.29-.28-.31-.73-.35-1.64z" opacity=".2"/><path fill="currentColor" d="M13.6 5.45c-.82 0-1.4.61-1.6.92c-.2-.3-.78-.92-1.6-.92c-1 0-1.77 1.16-1.44 2.39c.32 1.22 2.27 2.22 3.04 3.1c.77-.88 2.72-1.88 3.04-3.1c.33-1.23-.43-2.39-1.45-2.39" opacity=".2"/><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="m18.13 7.13l1.65 1.2c1.2.89 1.81 1.33 2.14 1.97s.33 1.39.33 2.89v2.47c0 2.83 0 4.24-.88 5.12s-2.3.88-5.12.88h-8.5c-2.83 0-4.24 0-5.12-.88s-.88-2.3-.88-5.12V13.2c0-1.5 0-2.25.33-2.89s.94-1.08 2.15-1.96l1.66-1.2"/><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="m2.09 10.65l5.85 2.9c.41.2.62.3.85.35c.22.06.45.06.92.06h4.74c.47 0 .71 0 .94-.06s.44-.16.87-.38l5.65-2.87"/><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M18.05 12.45V8.34c0-2.83 0-4.24-.88-5.12s-2.3-.88-5.17-.88c-2.86 0-4.3 0-5.17.88s-.88 2.3-.88 5.12v4.1"/><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M13.6 5.45c-.82 0-1.4.61-1.6.92c-.2-.3-.78-.92-1.6-.92c-1 0-1.77 1.16-1.44 2.39c.32 1.22 2.27 2.22 3.04 3.1c.77-.88 2.72-1.88 3.04-3.1c.33-1.23-.43-2.39-1.45-2.39"/></g></svg>`;
    const $ = id => document.getElementById(id);
    const MOON_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M20.2 15.4A8.7 8.7 0 0 1 8.6 3.8 8.8 8.8 0 1 0 20.2 15.4Z"/></svg>';
    const SUN_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="3.7"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>';
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
    let draw = null, activeCanvas = null, controller = null, replayGeneration = 0, hanziLoadPromise = null, deleteDismissTimer = 0, brushColor = '#526c63', brushSize = 2.5, historyFilter = 'all', longPressTimer = 0, longPressTarget = null;
    const palette = ['#526c63','#7c6575','#55788b','#9a715b','#566b88'];
    const dismissedBanners = new Set();

    function currentCharacter() { return currentChatType === 'private' ? (db.characters || []).find(c => c.id === currentChatId) : null; }
    function ensureUi() {
        if (!$('heart-letter-overlay')) document.body.insertAdjacentHTML('beforeend', `
          <div class="hl-overlay" id="heart-letter-overlay" aria-hidden="true"><div class="hl-intro" id="hl-intro"><div class="hl-intro-glow"></div><div class="hl-ink-crest" aria-hidden="true"><span class="hl-ink-halo"></span><svg viewBox="0 0 180 150"><path class="hl-heart-outline" d="M90 126C75 112 30 80 30 52C30 31 45 19 63 19C76 19 85 27 90 39C95 27 104 19 117 19C135 19 150 31 150 52C150 80 105 112 90 126Z"/><path class="hl-heart-thread" d="M45 73C57 67 63 83 75 77C87 71 88 55 99 56C108 57 111 71 124 65C132 61 135 56 139 51"/></svg></div><span class="hl-intro-kicker">写给远方的你</span><strong>心笺</strong><small>让字迹穿过距离</small><button type="button" id="hl-skip">轻触，展开这份心意</button></div>
            <section class="hl-panel" role="dialog" aria-modal="true" aria-label="心笺"><header class="hl-header"><button type="button" id="hl-close" aria-label="返回">‹</button><div><strong>心笺</strong><small id="hl-subtitle">写一封只属于你们的信</small></div><button type="button" class="hl-theme-toggle" id="hl-theme-toggle" aria-label="切换夜间主题"></button></header>
              <main class="hl-content">
                <article class="hl-compose"><div class="hl-compose-title"><div><span class="hl-eyebrow">YOUR HANDWRITING</span><h2 id="hl-compose-title">写给TA</h2></div><span class="hl-seal">♡</span></div><div class="hl-canvas-wrap"><canvas class="hl-canvas" id="hl-canvas" aria-label="手写画板"></canvas><span class="hl-canvas-hint" id="hl-canvas-hint">在这里写下几字心意</span></div><div class="hl-draw-tools"><button type="button" id="hl-undo">撤销一笔</button><button type="button" id="hl-clear">重新写</button><span>笔迹会按顺序保留</span></div><div class="hl-brush-tools"><div class="hl-brush-colors" aria-label="画笔颜色"><button type="button" data-brush-color="#526c63" class="is-active" aria-label="墨绿"></button><button type="button" data-brush-color="#596b88" aria-label="雾蓝"></button><button type="button" data-brush-color="#986d69" aria-label="玫瑰棕"></button><button type="button" data-brush-color="#343a38" aria-label="石墨黑"></button><input type="color" id="hl-color-picker" value="#526c63" aria-label="自选画笔颜色"></div><label class="hl-brush-width">粗细 <input type="range" id="hl-brush-size" min="1" max="8" step="0.5" value="2.5"><span id="hl-brush-size-label">2.5</span></label></div><label class="hl-transcript-label" for="hl-transcript">原文提示 <small>方便TA理解，不会显示在聊天里</small></label><textarea id="hl-transcript" maxlength="300" placeholder="例如：我想你了。AI 会根据这句话理解你的手写内容"></textarea><div class="hl-delivery-row"><label>投送时间<select id="hl-delivery-delay"><option value="0">立即</option><option value="300000">5 分钟后</option><option value="900000">15 分钟后</option><option value="1800000">30 分钟后</option><option value="3600000">1 小时后</option><option value="10800000">3 小时后</option><option value="21600000">6 小时后</option><option value="43200000">12 小时后</option><option value="86400000">24 小时后</option><option value="259200000">3 天后</option></select></label><label class="hl-proactive-toggle"><span><strong>允许 CHAR 主动投送</strong><small>聊天中有合适时机时由 CHAR 自主投送一块画板</small></span><input type="checkbox" id="hl-proactive-enabled"><i></i></label><label class="hl-proactive-interval">每日最多投送<select id="hl-proactive-daily-limit"><option value="1">1 次</option><option value="2">2 次</option><option value="3">3 次</option><option value="5">5 次</option></select></label></div><button class="hl-send" id="hl-send" type="button"><span>投送</span><span>↗</span></button><p class="hl-private-note">心笺单独保存在当前角色的记录里，不占聊天记录。</p></article>
                <details class="hl-history-fold" id="hl-history-fold"><summary><span>投送记录</span><span id="hl-count">0 封</span></summary><div class="hl-history-filters" role="group" aria-label="筛选投送记录"><button type="button" data-history-filter="all" class="is-active">全部</button><button type="button" data-history-filter="user">我投送的</button><button type="button" data-history-filter="char" id="hl-char-filter">CHAR 投送</button></div><div class="hl-history" id="hl-history"></div></details>
              </main></section><div class="hl-incoming" id="hl-incoming" aria-hidden="true"><section class="hl-incoming-card" role="dialog" aria-modal="true" aria-labelledby="hl-incoming-title"><span class="hl-incoming-mark">✧</span><small>一份新的心意</small><h2 id="hl-incoming-title">收到一封心笺</h2><p id="hl-incoming-from"></p><div class="hl-canvas-wrap hl-incoming-board"><canvas class="hl-canvas" id="hl-incoming-canvas" aria-hidden="true"></canvas><div class="hl-incoming-writing" id="hl-incoming-writing" aria-label="CHAR 的手写画板"></div><span class="hl-incoming-hint" id="hl-incoming-hint">点播放，看TA一笔一画写给你</span></div><div class="hl-incoming-actions"><button type="button" id="hl-incoming-open">播放笔迹</button><button type="button" id="hl-incoming-close">稍后再看</button></div></section></div></div>`);
        if (!$('hl-banner')) document.body.insertAdjacentHTML('beforeend','<button type="button" id="hl-banner" aria-label="查看新心笺"><span class="hl-banner-icon">♡</span><span class="hl-banner-text">收到一封新的心笺</span><span class="hl-banner-spark">✦</span><span class="hl-banner-close" data-hl-dismiss>×</span></button>');
    }
    function injectTile() {
        if ($('heart-letter-btn')) return;
        const grid = document.querySelector('#chat-expansion-panel .expansion-grid');
        const offline = $('offline-theater-btn');
        if (!grid || !offline) return;
        const tile = document.createElement('div'); tile.className = 'expansion-item'; tile.id = 'heart-letter-btn'; tile.setAttribute('role','button'); tile.tabIndex = 0;
        tile.innerHTML = `<div class="expansion-item-icon">${ICON}</div><span class="expansion-item-name">心笺</span>`;
        offline.insertAdjacentElement('afterend', tile);
        tile.addEventListener('click', open); tile.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(); } });
    }
    function open() {
        const c = currentCharacter();
        if (!c) { if (typeof showToast === 'function') showToast('心笺目前只支持角色私聊。'); return; }
        ensureUi(); injectTile(); const ov = $('heart-letter-overlay'); applyTheme(localStorage.getItem('hl-theme')==='night'); ov.classList.add('is-open'); ov.setAttribute('aria-hidden','false'); document.body.classList.add('hl-open');
        $('hl-subtitle').textContent = `写给 ${c.realName || c.name || 'TA'}`;
        $('hl-compose-title').textContent = `写给 ${c.realName || c.name || 'TA'}`;
        $('hl-char-filter').textContent = `${c.realName || c.name || 'CHAR'} 投送`;
        $('hl-proactive-enabled').checked = !!c.heartLetterProactiveEnabled;
        $('hl-proactive-daily-limit').value = String(c.heartLetterProactiveDailyLimit || 1);
        runDueLetters(c);
        const oldIntro = $('hl-intro'), intro = oldIntro.cloneNode(true); oldIntro.replaceWith(intro); intro.classList.remove('is-leaving'); ov.classList.remove('intro-done'); void intro.offsetWidth; window.clearTimeout(window.__hlIntroTimer); window.__hlIntroTimer = setTimeout(skipIntro, 2300);
        window.openHeartLetter=open; hideIncomingBanner(); historyFilter='all'; render(); resizeCanvas(); clearCanvas(); setTimeout(presentUnread, 2350);
    }
    function skipIntro() { const intro = $('hl-intro'); if (!intro || intro.classList.contains('is-leaving')) return; intro.classList.add('is-leaving'); setTimeout(() => $('heart-letter-overlay')?.classList.add('intro-done'), 720); }
    function close() { const ov = $('heart-letter-overlay'); if (!ov) return; if (controller) controller.abort(); controller = null; clearTimeout(longPressTimer); ov.classList.remove('is-open','intro-done'); ov.setAttribute('aria-hidden','true'); document.body.classList.remove('hl-open'); replayGeneration++; tickIncomingBanner(); }
    function history(character=currentCharacter()) { if (!character) return []; if (!Array.isArray(character.heartLetters)) character.heartLetters = []; return character.heartLetters; }
    let incomingLetter=null, incomingRevealed=false;
    function hideIncomingBanner(){const b=$('hl-banner');if(b)b.classList.remove('show');}
    function tickIncomingBanner(){const c=currentCharacter(),screen=$('chat-room-screen'),overlay=$('heart-letter-overlay');if(!c||(screen&&!screen.classList.contains('active'))||overlay?.classList.contains('is-open')){hideIncomingBanner();return;}const x=history(c).find(item=>item.source==='proactive'&&item.unread&&!dismissedBanners.has(item.id));if(!x){hideIncomingBanner();return;}const banner=$('hl-banner');if(!banner)return;banner.dataset.letterId=x.id;banner.querySelector('.hl-banner-text').textContent=`${c.realName||c.name||'CHAR'} 投送了一封心笺`;banner.classList.add('show');}
    function notifyIncoming(c,x){if(currentCharacter()?.id===c.id)tickIncomingBanner();if(isVisibleCharacter(c))setTimeout(presentUnread,250);}
    function presentUnread(){if(!$('heart-letter-overlay')?.classList.contains('is-open')||incomingLetter)return;const c=currentCharacter();if(!c)return;const x=history(c).find(item=>item.source==='proactive'&&item.unread&&item.status==='delivered'&&item.assistant?.text);if(!x)return;incomingLetter=x;incomingRevealed=false;$('hl-incoming-from').textContent=`来自 ${c.realName||c.name||'CHAR'}`;$('hl-incoming-writing').innerHTML='';$('hl-incoming-writing').classList.remove('is-playing');$('hl-incoming-hint').classList.remove('is-hidden');$('hl-incoming-open').textContent='播放笔迹';$('hl-incoming-close').textContent='稍后再看';$('hl-incoming').classList.add('is-open');$('hl-incoming').setAttribute('aria-hidden','false');}
    async function openIncoming(){const x=incomingLetter;if(!x||incomingRevealed)return;incomingRevealed=true;$('hl-incoming-open').textContent='收进投送记录';$('hl-incoming-hint').classList.add('is-hidden');$('hl-incoming-writing').classList.add('is-playing');$('hl-incoming-writing').textContent='';await renderTextInto($('hl-incoming-writing'),x.assistant.text,true,null,x.id);}
    async function closeIncoming(markRead=false){const x=incomingLetter;if(!x)return;if(markRead&&incomingRevealed){x.unread=false;x.openedAt=Date.now();}incomingLetter=null;incomingRevealed=false;$('hl-incoming').classList.remove('is-open');$('hl-incoming').setAttribute('aria-hidden','true');await Promise.resolve(saveData());render();}
    function render(skipReplyId='') {
        const list = history(); $('hl-count').textContent = `${list.length} 封`;
        const characterName = currentCharacter().realName || currentCharacter().name || 'CHAR';
        const visible = list.slice().reverse().filter(x=>!x.unread&&(historyFilter==='user'?x.source!=='proactive':(historyFilter!=='char'||!!x.assistant?.text||!!x.assistant?.pending)));
        $('hl-history').innerHTML = visible.map((x, i) => `<article class="hl-letter-card" data-letter="${esc(x.id)}"><button class="hl-delete-letter" type="button" data-delete-letter="${esc(x.id)}">删除这封</button>${x.source==='proactive'?`<section class="hl-card-proactive"><div class="hl-card-meta"><span>${new Date(x.createdAt).toLocaleDateString()}</span><span>${esc(characterName)} 主动投送</span></div><div class="hl-card-strokes" id="hl-reply-${esc(x.id)}"></div><button type="button" class="hl-replay" data-replay="${esc(x.id)}">重看笔迹</button></section>`:`<section class="hl-card-user"><div class="hl-card-meta"><span>${x.status==='scheduled'?`预计 ${new Date(x.deliverAt).toLocaleString()}`:i===0?'刚刚':new Date(x.createdAt).toLocaleDateString()}</span><span>我投送给 ${esc(characterName)}${x.status==='scheduled'?' · 待投送':''}</span></div>${(x.user?.strokes||[]).length?`<svg class="hl-user-ink" viewBox="0 0 300 95" preserveAspectRatio="none" aria-label="你的手写笔迹">${(x.user?.strokes||[]).map((s,j)=>`<path class="hl-user-stroke" data-stroke="${j}" stroke="${esc(s.color||'#526c63')}" stroke-width="${Number(s.width)||2.5}" d="${strokePath(s)}"/>`).join('')}</svg>`:''}${x.status==='failed'?`<p class="hl-delivery-error">回信未完成：${esc(x.assistant?.error||'投送失败')}</p>`:''}${(x.user?.strokes||[]).length?`<button type="button" class="hl-replay" data-replay="${esc(x.id)}">重看笔迹</button>`:''}</section>${x.assistant?.text||x.assistant?.pending?`<section class="hl-card-reply"><div class="hl-card-meta"><span>${new Date(x.assistant.createdAt||x.createdAt).toLocaleDateString()}</span><span>${esc(characterName)} 回信</span></div><div class="hl-card-strokes" id="hl-reply-${esc(x.id)}">${x.assistant?.pending?'正在写回信…':''}</div>${x.assistant?.text?`<button type="button" class="hl-replay" data-replay="${esc(x.id)}">重看笔迹</button>`:''}</section>`:''}`}</article>`).join('') || `<div class="hl-empty"><span>✧</span><strong>${historyFilter==='char'?'还没有收到 CHAR 投送的画板':'投送第一封心笺'}</strong><small>${historyFilter==='char'?'TA 主动投送的画板会显示在这里。':'写下几字心意，TA看到后可以在聊天里聊起它。'}</small></div>`;
        $('hl-history').querySelectorAll('.hl-letter-card').forEach(card=>{card.classList.toggle('hl-filter-user',historyFilter==='user');card.classList.toggle('hl-filter-char',historyFilter==='char');});
        $('hl-history-fold').querySelectorAll('[data-history-filter]').forEach(button=>button.classList.toggle('is-active',button.dataset.historyFilter===historyFilter));
        $('hl-history').querySelectorAll('.hl-user-stroke').forEach(path => { const length=path.getTotalLength(); path.style.transition='none'; path.style.strokeDasharray=`${length}`; path.style.strokeDashoffset='0'; path.style.opacity='1'; path.style.visibility='visible'; });
        // 画完的样子：最近 6 封马上画；更早的等滚动到附近再画。
        // （以前只画最近 6 封，更早的 CHAR 笔迹就变成一张张空白卡片）
        if (window.__hlInkObserver) { window.__hlInkObserver.disconnect(); window.__hlInkObserver = null; }
        const inkNow = new Set(list.slice(-6).map(x => x.id)), pendingInk = [];
        visible.forEach(x => {
            if (x.id === skipReplyId || !x.assistant?.text) return;
            if (inkNow.has(x.id)) renderReply(x, false); else pendingInk.push(x);
        });
        if (pendingInk.length) {
            const byId = new Map(pendingInk.map(x => [`hl-reply-${x.id}`, x]));
            const paint = el => { const x = byId.get(el.id); if (x && !el.dataset.inked) { el.dataset.inked = '1'; renderReply(x, false); } };
            if ('IntersectionObserver' in window) {
                const io = window.__hlInkObserver = new IntersectionObserver(es => es.forEach(en => { if (en.isIntersecting) { io.unobserve(en.target); paint(en.target); } }), { rootMargin: '600px 0px' });
                pendingInk.forEach(x => { const el = $(`hl-reply-${x.id}`); if (el) io.observe(el); });
            } else {
                pendingInk.forEach(x => { const el = $(`hl-reply-${x.id}`); if (el) paint(el); });
            }
        }
    }
    function resizeCanvas() { const canvas = $('hl-canvas'); if (!canvas) return; const rect = canvas.getBoundingClientRect(); if (!rect.width) return; const ratio = Math.min(2, window.devicePixelRatio || 1); canvas.width = rect.width * ratio; canvas.height = rect.height * ratio; const ctx = canvas.getContext('2d'); ctx.setTransform(ratio,0,0,ratio,0,0); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; if (draw?.strokes?.length) paintStrokes(ctx, draw.strokes, rect.width, rect.height); }
    function paintStrokes(ctx, strokes, w, h) { strokes.forEach(s => { if (!s.points?.length) return; ctx.strokeStyle=s.color||'#526c63';ctx.fillStyle=ctx.strokeStyle;ctx.lineWidth=Number(s.width)||2.5;ctx.beginPath(); s.points.forEach((p,i) => { const x=p.x*w,y=p.y*h; if (!i) ctx.moveTo(x,y); else ctx.lineTo(x,y); }); if (s.points.length===1) {const p=s.points[0];ctx.arc(p.x*w,p.y*h,ctx.lineWidth/2,0,Math.PI*2);ctx.fill();} else ctx.stroke(); }); }
    function strokePath(stroke) { return (stroke?.points||[]).map((p,i)=>`${i?'L':'M'} ${(p.x*300).toFixed(1)} ${(p.y*95).toFixed(1)}`).join(' '); }
    function clearCanvas() { draw = { strokes: [] }; activeCanvas = null; const c=$('hl-canvas'); if(c){const x=c.getContext('2d');x.clearRect(0,0,c.width,c.height);} $('hl-canvas-hint')?.classList.remove('is-hidden'); }
    function bindCanvas() {
        const c=$('hl-canvas'); if(!c || c.dataset.bound) return; c.dataset.bound='1';
        c.addEventListener('pointerdown', e=>{e.preventDefault();c.setPointerCapture(e.pointerId);$('hl-canvas-hint').classList.add('is-hidden'); const r=c.getBoundingClientRect();activeCanvas={color:brushColor,width:brushSize,points:[{x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height,t:Date.now(),p:e.pressure||.5}]};draw.strokes.push(activeCanvas);});
        c.addEventListener('pointermove',e=>{if(!activeCanvas)return;const r=c.getBoundingClientRect();activeCanvas.points.push({x:(e.clientX-r.left)/r.width,y:(e.clientY-r.top)/r.height,t:Date.now(),p:e.pressure||.5});const x=c.getContext('2d');x.strokeStyle=activeCanvas.color;x.lineWidth=activeCanvas.width;x.beginPath();const a=activeCanvas.points.slice(-2);x.moveTo(a[0].x*r.width,a[0].y*r.height);x.lineTo(a[1].x*r.width,a[1].y*r.height);x.stroke();});
        const end=()=>activeCanvas=null;c.addEventListener('pointerup',end);c.addEventListener('pointercancel',end);
    }
    function config(character=currentCharacter()) {
        const c=character, base=db.apiSettings||{}; let result={...base};
        if(c?.exclusiveApiEnabled&&c.exclusiveApiPreset){const p=(db.apiPresets||[]).find(x=>x.name===c.exclusiveApiPreset);if(p?.data)result={...base,url:p.data.apiUrl||base.url,key:p.data.apiKey||base.key,model:p.data.model||base.model,provider:p.data.provider||base.provider,temperatureEnabled:p.data.temperatureEnabled??base.temperatureEnabled,temperature:p.data.temperature??base.temperature};}
        if(typeof resolveAuxiliaryApiConfig==='function')result=resolveAuxiliaryApiConfig('heartLetter',result);
        return result;
    }
    function unwrapChatFormat(t) { const v=String(t||'').trim(), parts=[...v.matchAll(/\[[^\[\]]{0,40}?的(?:消息|语音|回复)[：:]\s*([\s\S]*?)\]/g)].map(m=>m[1].trim()).filter(Boolean); return parts.length?parts.join(''):v.replace(/^\[|\]$/g,'').trim(); }
    function cleanText(s) { return unwrapChatFormat(String(s||'').replace(/<think(?:ing)?\b[^>]*>[\s\S]*?<\/think(?:ing)?\s*>/gi,'').replace(/<\|(?:think|analysis)\|>[\s\S]*?<\|\/(?:think|analysis)\|>/gi,'').replace(/<\/?think(?:ing)?\b[^>]*>/gi,'').replace(/<\|\/?(?:think|analysis)\|>/gi,'').replace(/<水印>[\s\S]*?<\/水印>/g,'').replace(/<丢失文稿修复>[\s\S]*?<\/丢失文稿修复>/g,'').trim()); }
    async function send() {
        const c=currentCharacter(), transcript=$('hl-transcript').value.trim(), strokes=draw?.strokes||[];
        if(!strokes.length){showToast?.('先在纸上写下几笔吧。');return;} if(!transcript){showToast?.('请在下方填入原文提示，让TA理解你的手写。');$('hl-transcript').focus();return;}
        const delay=Number($('hl-delivery-delay').value)||0, createdAt=Date.now(), id=`letter_${createdAt}_${Math.random().toString(36).slice(2,7)}`;
        const exchange={id,createdAt,deliverAt:createdAt+delay,status:delay?'scheduled':'sending',user:{transcript,strokes:JSON.parse(JSON.stringify(strokes))},assistant:null};
        history().push(exchange); await Promise.resolve(saveData()); render(); $('hl-transcript').value=''; clearCanvas();
        if(delay){scheduleLetter(exchange);showToast?.(`心笺已安排于 ${new Date(exchange.deliverAt).toLocaleString()} 投送`);return;}
        $('hl-send').disabled=true; $('hl-send').innerHTML='<span>正在投送…</span><span class="hl-spinner"></span>';
        await deliverLetter(exchange,c);showToast?.('心笺已投送');
        $('hl-send').disabled=false; $('hl-send').innerHTML='<span>投送</span><span>↗</span>';
    }
    function scheduleLetter(x,c=currentCharacter()){if(!x?.deliverAt)return;const wait=Math.max(0,x.deliverAt-Date.now());setTimeout(()=>{if(x.status==='scheduled')deliverLetter(x,c);},Math.min(wait,2147483000));}
    function runDueLetters(c){history(c).filter(x=>x.status==='scheduled').forEach(x=>{if(x.deliverAt<=Date.now())deliverLetter(x,c);else scheduleLetter(x,c);});}
    function isVisibleCharacter(c){return currentCharacter()?.id===c?.id&&$('heart-letter-overlay')?.classList.contains('is-open');}
    const todayKey=()=>{const d=new Date();return `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;};
    function proactiveCount(c){if(c.heartLetterProactiveDay!==todayKey()){c.heartLetterProactiveDay=todayKey();c.heartLetterProactiveCount=0;}return Number(c.heartLetterProactiveCount)||0;}
    window.heartLetterPromptText=function(c){if(!c||!c.heartLetterProactiveEnabled)return '';const limit=Math.max(1,Math.min(5,Number(c.heartLetterProactiveDailyLimit)||1)),used=proactiveCount(c);if(used>=limit)return '';const text=`
【心箋投送】每次回复评估是否适合主动投送。正文不超过6个字（含标点；英文不超过6个单词），以纯文字为主，情绪确实需要时才偶尔带一个图案（♡ ☆ ☺，占一字位），别连续用同一种。${c.myName||'对方'}明确要求时必须投送。在正常回复外单独输出隐藏指令：[${c.realName||'角色'}投送心箋：正文]（“笺”也可）；今日还可投 ${limit-used} 次；不要在普通回复里提及。`;return text;};
    window.heartLetterHandleAiItem=function(chat,text,chatId,chatType,item){try{if(chatType!=='private'||chat.heartLetterProactiveEnabled!==true)return false;const raw=String(text||"");const m=raw.match(/[\[【［]\s*([^\[\]【】［］：:]{0,40}?)\s*(?:(?:主动|主動)\s*)?(?:投送|送出|发送|發送)(?:给|給)?(?:了)?(?:一封)?\s*心[笺箋][：:]\s*([\s\S]{1,500}?)\s*[\]】］]/);if(!m)return false;console.info('[HeartLetter] 接收到 CHAR 心箋指令');const rest=raw.replace(m[0],'').trim(),limit=Math.max(1,Math.min(5,Number(chat.heartLetterProactiveDailyLimit)||1));if(proactiveCount(chat)<limit){const now=Date.now(),body=clipLetter(m[2].trim());if(body){chat.heartLetterProactiveCount=proactiveCount(chat)+1;const x={id:`letter_${now}_${Math.random().toString(36).slice(2,7)}`,createdAt:now,source:'proactive',status:'delivered',unread:true,assistant:{text:body,pending:false,createdAt:now}};history(chat).push(x);const notice=`[system: ${chat.realName||'CHAR'} 主动投送了一封心笺]`,noticeMessage={id:`msg_${now}_${Math.random()}`,role:'assistant',content:notice,parts:[{type:'text',text:notice}],timestamp:now};chat.history.push(noticeMessage);if(typeof addMessageBubble==='function')addMessageBubble(noticeMessage,chatId,chatType);Promise.resolve(saveData());notifyIncoming(chat,x);if(isVisibleCharacter(chat))render();}}if(rest&&item&&typeof item==='object'){item.content=rest;return false;}return true;}catch(e){console.warn('[HeartLetter] 处理主动投送失败',e);return false;}};
    // 用户投送的心笺是一块独立的画板：只记录并告诉 CHAR 有这么一封，不触发任何回复（心笺里或聊天里都不回）。
    async function deliverLetter(exchange,c=currentCharacter()){
        if(!c||!db.characters?.some(ch=>ch.id===c.id)||exchange.status==='delivered')return;
        exchange.status='delivered';exchange.deliveredAt=Date.now();exchange.assistant=null;
        try{const now=Date.now(),text=`[system: ${c.myName||'对方'}在心笺里投送了一封手写心笺，手写内容的原文提示：「${exchange.user?.transcript||''}」。这是独立的心笺投送，不是聊天消息。]`;c.history.push({id:`msg_context_${now}_${Math.random().toString(36).slice(2,6)}`,role:'user',content:text,parts:[{type:'text',text}],timestamp:now});}catch(e){}
        await Promise.resolve(saveData());
        if(isVisibleCharacter(c))render();
    }
    let handwritingFontPromise=null;
    function ensureHandwritingFont(){
        if(!handwritingFontPromise)handwritingFontPromise=new Promise(resolve=>{
            if(!document.fonts){resolve(false);return;}
            const link=document.createElement('link');link.rel='stylesheet';link.href='https://fonts.googleapis.com/css2?family=Zhi+Mang+Xing&display=swap';
            link.onload=()=>document.fonts.load('24px "Zhi Mang Xing"').then(()=>resolve(true)).catch(()=>resolve(false));
            link.onerror=()=>resolve(false);document.head.appendChild(link);setTimeout(()=>resolve(false),4500);
        });
        return handwritingFontPromise;
    }
    async function renderReply(x, animate=true) {
        const box=$(`hl-reply-${x.id}`);if(!box||!x.assistant?.text)return;const gen=animate?++replayGeneration:null;box.innerHTML='';await renderTextInto(box,x.assistant.text,animate,gen,x.id);
    }
    const HL_MAX = 6, HANZI_CDN = ['https://cdn.jsdelivr.net/npm/hanzi-writer-data@2.0.1/','https://fastly.jsdelivr.net/npm/hanzi-writer-data@2.0.1/','https://unpkg.com/hanzi-writer-data@2.0.1/'], hanziCache = new Map();
    // 一个「字位」：中文一个字 / 一个图案 / 一个标点算一位；英文（拉丁字母）一个单词算一位，所以英文可以写 6 个单词。
    const isLatinUnit = t => /^[A-Za-z0-9\u00C0-\u024F]/.test(t);
    function letterUnits(v) {
        const s = String(v || '').replace(/[\uFE0E\uFE0F\u200D]+/g, ''), re = /[A-Za-z0-9\u00C0-\u024F][A-Za-z0-9\u00C0-\u024F'’\-]*[.,!?;:…]*|\s+|[\s\S]/gu, out = [];
        let m; while ((m = re.exec(s))) { if (!/^\s+$/.test(m[0])) out.push(m[0]); }
        return out.slice(0, HL_MAX);
    }
    function clipLetter(v) { const u = letterUnits(v); return u.map((t, i) => (i && isLatinUnit(t) && isLatinUnit(u[i - 1]) ? ' ' : '') + t).join(''); }
    // 英文手写：用单线手写体 EMS Felix 的笔画数据，可以像中文一样一笔一笔写出来。
    // EMS Felix: Copyright (c) Evil Mad Scientist Laboratories, SIL Open Font License 1.1 (http://scripts.sil.org/OFL)；
    // 来自 Hershey 单线字体的衍生系列（The Hershey Fonts were originally created by Dr. A. V. Hershey at the U. S. National Bureau of Standards），经 hersheytext (MIT) 整理成数据。
    const HL_SCRIPT_RAW = {"!":[482,"408,759 389,583 345,381 314,243 285,167|263,72 232,41 260,0 292,35 263,72"],"\"":[476,"186,784 145,614|346,791 312,608"],"#":[728,"252,-28 331,551|491,551 416,-32|576,164 161,167|161,391 595,391"],"$":[463,"306,432 315,444 230,444 246,561 230,450 161,432 120,394 107,350 142,293 186,249 239,183 274,123 277,82 252,44 208,25 170,19 154,-117 170,19 110,19 69,41"],"%":[885,"145,16 299,198 479,435 680,715|249,702 176,668 135,602 123,536 148,463 198,422 261,435 343,495 369,567 365,633 337,677 309,699 249,702|621,302 542,261 501,186 495,120 517,54 580,22 662,44 718,104 747,180 728,252 684,293 621,302"],"&":[800,"406,107 337,41 290,13 205,35 148,113 126,233 142,372 205,520 290,621 391,668 441,652 450,605 419,548 365,498 309,460 173,391 252,425 340,435 469,435 586,441 643,435 491,438 454,321 441,236 432,142 450,63 488,13 510,-3 583,57 665,148 769,277"],"'":[340,"211,794 170,611"],"(":[539,"410,743 302,624 246,517 202,369 195,208 214,94 252,16 331,-72"],")":[501,"186,740 265,643 312,526 324,397 299,239 249,101 189,19 94,-72"],"*":[589,"268,416 328,690|161,485 432,624|198,649 387,472"],"+":[721,"132,290 558,290|346,504 346,72"],",":[400,"192,3 142,54 176,91 224,41 195,-28 148,-101"],"-":[513,"126,293 268,296 375,318"],".":[400,"186,94 151,60 189,19 224,50 186,94"],"/":[551,"428,743 284,337 129,-44"],"0":[633,"318,460 208,416 142,321 113,227 123,120 164,35 255,13 369,57 444,148 476,265 466,378 419,444 365,460 318,460"],"1":[438,"120,369 249,463 180,13"],"2":[548,"123,403 202,441 287,454 346,425 362,350 334,261 258,170 167,85 79,13 164,13 312,19 353,16 375,19 419,47"],"3":[536,"117,397 198,438 290,444 331,406 350,343 328,280 277,230 217,189 284,183 331,148 350,91 343,28 312,-25 255,-76 176,-85 94,-72 32,-47"],"4":[567,"277,-123 365,460 287,365 217,233 120,117 57,28 296,28 378,35 447,54"],"5":[583,"82,-82 195,-120 290,-117 365,-63 394,32 391,110 346,161 271,180 214,161 151,142 195,413 233,444 422,441"],"6":[605,"195,274 258,309 331,318 391,293 416,243 422,167 400,101 346,32 268,6 183,28 139,76 113,167 126,277 170,387 239,482 328,542 416,567 491,561"],"7":[532,"186,-110 243,88 318,258 378,369 410,435 268,432 126,447"],"8":[595,"258,19 170,54 142,88 132,151 176,246 350,391 410,472 422,545 372,586 287,576 224,539 192,479 227,394 356,284 416,214 428,139 387,63 331,28 258,19"],"9":[605,"117,-82 224,-63 318,-6 384,66 413,170 428,258 419,350 387,416 315,460 211,441 145,381 110,296 123,214 173,158 261,148 309,161 343,189"],":":[425,"205,444 167,400 205,359 243,397 205,444|170,85 132,47 170,13 202,44 170,85"],";":[425,"198,435 164,400 198,365 230,397 198,435|176,3 129,50 167,88 208,44 186,-13 123,-94"],"<":[775,"561,416 365,337 195,236 413,107 580,28"],"=":[715,"154,315 576,315|117,132 545,132"],">":[724,"148,32 331,120 523,233 362,331 164,416"],"?":[558,"198,79 164,44 208,0 239,32 198,79|180,176 167,252 195,324 268,400 343,469 397,539 425,627 413,693 369,734 293,731 233,696"],"@":[854,"731,60 636,-16 517,-60 356,-44 220,35 148,151 154,346 208,463 299,564 428,624 602,627 712,573 775,447 765,306 696,198 608,148 510,139 570,435 523,328 466,249 381,183 337,161 337,252 365,362 428,428 504,438 570,432"],"A":[769,"19,9 104,9 151,32 205,82 526,662 353,662 246,621 183,551 161,485 154,406|539,665 526,284 324,284 526,284 529,129 542,50 573,13 598,6 665,41"],"B":[699,"82,343 101,457 142,551 220,621 315,658 416,665 504,655 586,617 608,545 595,491 558,428 504,391 454,378 435,381 513,369 580,331 611,271 605,186 567,117 498,60 419,28 214,25 186,13 236,69 274,142 365,655"],"C":[592,"545,639 450,668 306,624 211,507 154,391 129,284 132,183 183,76 236,19 324,6 381,41 460,110"],"D":[696,"107,353 120,469 192,589 287,643 384,668 504,662 602,624 671,520 680,397 652,268 595,167 520,79 438,41 369,22 217,28 195,19 236,57 280,135 375,655"],"E":[677,"76,403 98,536 129,586 180,633 249,658 598,658 343,658 309,517 290,384 510,384 287,384 268,246 249,145 214,72 195,38 158,9 202,32 495,28 554,66"],"F":[646,"129,9 217,13 268,44 302,113 346,381 551,381 346,381 394,665 646,665 359,665 274,652 220,621 170,576 139,504 139,460 142,410"],"G":[602,"570,662 447,684 334,655 230,573 167,472 117,359 104,252 120,123 173,44 246,13 328,32 400,91 444,139|359,369 491,369 466,296 432,72 406,-9 369,-79 331,-132 296,-167 495,-167"],"H":[797,"41,400 38,482 66,558 117,621 176,652 230,662 340,665 359,671 334,646 306,545 277,334 252,145 220,72 180,25 132,6 66,13|564,665 702,665 677,655 643,520 627,378 293,378 624,378 608,268 592,173 576,120 564,88 536,50 495,13 517,25 649,25 718,72"],"I":[457,"28,400 28,482 63,564 120,627 189,662 255,665 340,668 321,662 290,539 255,350 233,195 217,120 189,72 154,32 126,0 158,25 315,22 372,69"],"J":[450,"-35,-107 32,-151 117,-164 202,-104 246,-6 340,586 356,636 384,674 369,662 230,658 145,614 98,548 82,495 79,403"],"K":[788,"50,403 54,498 110,608 192,662 265,668 369,668 353,655 309,510 280,280 246,94 217,44 180,13 126,3 69,9|674,646 617,658 554,646 463,583 410,488 394,410 394,340 498,151 668,-88"],"L":[542,"463,639 391,674 321,658 249,598 211,529 176,261 158,126 135,85 57,13 104,32 173,22 261,-35 362,-107 472,-158 554,-161 602,-117"],"M":[986,"76,403 85,501 129,595 192,643 261,662 353,665 463,658|22,9 107,9 183,47 217,88 447,658 472,652 466,47 539,198 621,384 696,529 737,598 806,662 794,586 775,362 772,198 784,13 863,63"],"N":[728,"63,406 76,504 113,592 173,646 246,665 381,665|94,25 173,25 217,50 255,107 271,186 293,315 353,665 384,662 441,498 576,76 586,47 573,9 608,72 630,158 696,523 706,598 734,665 753,677 712,665 602,665"],"O":[517,"220,22 170,41 135,72 85,167 79,290 110,416 161,507 224,580 280,633 356,662 419,627 476,529 488,397 469,287 428,192 356,101 293,50 220,22"],"P":[548,"19,369 38,498 101,583 202,646 287,665 381,668 476,649 539,598 561,517 529,432 457,362 406,350 369,353|312,665 274,558 252,387 202,132 186,85 158,41 104,3 135,19 284,22 340,54"],"Q":[608,"161,233 110,277 82,384 110,498 158,570 230,633 315,655 381,662 457,617 498,536 507,447 491,331 450,249 365,148 296,91 227,54 158,38 44,35 63,44 198,28 277,-13 353,-54 416,-72 495,-60 561,-25"],"R":[684,"356,60 296,25 176,32 148,13 183,54 233,123 315,595 337,662|44,356 50,447 98,551 164,617 243,652 328,662 400,665 498,649 554,611 586,539 576,472 532,413 479,375 432,365 369,365 460,208 583,22 674,-91"],"S":[504,"60,47 139,13 265,19 315,63 353,123 369,198 353,268 192,482 173,548 192,621 249,655 312,674 384,668 457,652"],"T":[617,"35,406 35,488 69,570 120,627 180,658 592,658 359,658 331,551 302,324 271,148 230,66 205,35 161,6 195,19 346,25 400,63"],"U":[813,"35,400 35,485 66,564 123,633 176,658 299,662 350,665 334,658 293,529 265,315 246,142 268,54 302,25 356,25 416,63 482,158 526,233 567,309 583,337 646,649 665,665 646,646 570,284 558,148 567,82 598,35 630,28 671,25 709,63"],"V":[709,"16,400 28,491 69,586 139,639 214,662 280,652 315,589 340,485 350,362 353,239 356,126 350,22 428,164 520,334 617,529 658,630 643,655 576,655"],"W":[970,"35,403 50,495 98,592 183,652 258,665 309,639 346,567 365,472 365,120 359,32 413,129 504,299 586,501 630,605 674,636 639,589 627,469 630,296 662,28 750,192 819,331 882,472 914,567 920,624 904,646 844,646"],"X":[803,"35,25 129,22 189,50 268,123 359,252 498,485 576,608 617,652 649,665 699,665 743,649|107,444 113,513 145,592 189,646 261,665 309,668 343,624 369,576 454,227 520,63 554,22 589,6 636,28 699,76"],"Y":[699,"41,454 57,545 91,621 135,662 211,665 252,624 290,510 321,403 359,261 394,151|554,649 627,646 639,621 608,542 413,186 318,19 227,-94 170,-135 120,-139 16,-82"],"Z":[709,"126,488 126,548 161,627 195,668 277,684 343,668 416,649 482,636 548,636 595,662 536,605 387,410 268,258 183,164 60,63 82,69 161,63 233,25 428,-94 513,-117 564,-107 621,-41"],"[":[536,"444,747 299,747 189,-76 334,-72"],"\\":[592,"139,731 287,255 394,-44"],"]":[529,"202,747 340,747 230,-69 91,-76"],"^":[772,"139,309 378,614 592,306"],"_":[731,"139,-25 602,-25"],"`":[526,"167,687 233,662 274,627 334,558"],"a":[413,"271,425 161,432 82,397 25,296 3,167 3,66 13,16 72,76 158,195 211,284 252,369 271,413 227,217 205,120 198,66 192,13 255,54 365,186 413,252"],"b":[381,"252,759 167,750 88,684 50,598 3,186 -9,94 -16,44 -3,3 60,13 161,82 211,192 233,290 236,375 230,444 145,359 57,233 -6,98"],"c":[309,"239,435 198,457 132,444 60,365 32,302 6,236 3,161 9,88 32,35 76,-6 148,60 227,145 309,255"],"d":[410,"476,753 400,753 331,712 290,643 268,548 252,432 243,369 195,277 129,161 66,72 0,13 -13,129 3,268 41,356 72,400 120,425 170,438 220,432 243,406 230,290 217,151 189,6 261,63 346,167 413,255"],"e":[290,"3,214 72,258 158,343 189,387 198,435 180,454 139,457 72,413 22,340 -6,233 -19,148 -3,79 32,28 63,-3 170,107 239,186 287,255"],"f":[233,"-135,-173 -79,-180 -19,-158 38,-94 60,-22 94,243 117,432 38,432 249,441 117,435 126,526 145,624 192,709 236,750 293,762 315,759 356,750"],"g":[334,"-63,-167 -54,-167 35,-170 101,-151 142,-110 180,-19 236,435 129,438 76,410 25,350 0,261 -16,173 -22,129 -22,82 -16,16 41,60 113,158 170,239 208,328 236,397"],"h":[397,"246,759 180,759 120,731 54,643 38,545 19,425 0,280 -16,164 -41,22 9,139 82,265 154,369 211,428 236,435 246,381 217,255 192,139 176,69 167,0 258,79 350,186 394,255"],"i":[195,"-35,384 16,432 41,444 -3,180 -22,88 -22,13 54,79 113,145 198,255|66,636 66,583 57,573"],"j":[129,"-239,-170 -154,-167 -91,-120 -54,-57 -28,44 -3,189 13,324 28,450 -25,413 -47,387|72,643 63,605 47,589"],"k":[416,"255,756 186,756 120,721 69,662 44,576 -32,9 22,246 91,369 142,428 202,454 243,454 261,432 258,378 217,321 176,284 107,243 198,9 287,91 356,170 416,255"],"l":[192,"252,753 205,762 132,734 69,658 47,564 -22,107 -32,3 44,69 142,186 192,255"],"m":[576,"-50,394 28,454 13,334 -9,202 -25,88 -35,32 28,170 91,293 151,381 202,435 227,444 243,425 220,328 186,158 158,9 189,113 243,220 315,334 369,413 413,447 435,435 403,274 372,142 356,60 353,3 441,79 513,167 576,255"],"n":[447,"-3,391 57,441 85,460 69,384 50,252 32,161 19,76 13,22 16,6 13,72 79,164 129,261 186,343 246,413 277,450 293,450 302,384 277,261 255,167 236,94 220,3 277,50 359,135 403,198 447,255"],"o":[315,"54,3 66,3 123,32 176,91 224,180 249,271 243,359 214,406 192,450 98,406 38,328 -3,239 -9,161 3,82 22,44 54,3"],"p":[290,"-44,397 35,454 -47,-82 -72,-161 -167,-227 9,-132|0,167 9,173 38,271 104,362 164,425 198,450 214,362 211,271 189,173 158,88 120,35 69,16 28,22 3,41 -22,82"],"q":[299,"284,450 236,381 186,268 110,132 63,69 -3,13 -16,139 6,280 38,359 85,416 170,441 230,444 261,435 198,94 161,-129 142,-170 54,-230 230,-139"],"r":[230,"-50,387 6,435 38,457 6,287 -19,132 -22,57 -22,25 6,126 50,224 88,324 135,403 161,435 195,450 236,447"],"s":[318,"261,435 202,463 151,454 101,416 82,369 101,309 148,252 189,195 214,139 211,88 173,41 120,9 76,-3 19,22"],"t":[183,"28,504 25,444 -47,438 25,447 158,450 25,447 6,274 -13,158 -32,88 -54,3 19,63 110,164 176,255"],"u":[394,"-47,397 19,444 38,457 9,331 -3,211 -13,139 -13,47 -13,13 41,63 113,158 161,246 211,346 255,447 224,321 198,192 183,85 176,9 252,72 324,161 397,255"],"v":[252,"-91,391 -88,391 -47,435 -3,457 6,117 16,32 63,88 113,180 158,287 176,346 189,457"],"w":[410,"-98,394 -47,438 -9,457 3,447 -3,158 3,44 6,19 66,94 113,186 151,287 170,328 211,457 186,432 195,94 202,25 258,88 309,183 350,280 372,356 381,435 375,457"],"x":[428,"60,394 110,435 151,457 296,6 346,35 378,72|28,16 76,22 101,44 135,88 252,274 321,403 356,435 406,444"],"y":[284,"-50,397 -41,400 6,435 38,457 6,280 -13,120 -3,22 76,107 142,211 189,299 252,441 220,293 192,82 167,-57 139,-120 101,-154 44,-173 -60,-164"],"z":[391,"88,391 154,435 195,441 277,432 334,432 38,6 101,32 183,25 268,9 302,3 343,35"],"{":[491,"403,750 331,718 290,646 271,529 261,425 243,369 220,356 170,340 208,318 252,271 252,208 217,72 205,-16 220,-66 271,-104"],"|":[384,"176,806 176,-167"],"}":[479,"205,750 268,715 280,677 274,580 261,491 258,413 268,369 296,350 328,334 280,318 243,287 217,227 208,129 208,35 198,-32 167,-72 123,-107 101,-110"],"~":[825,"148,239 224,280 293,296 369,280 450,255 510,233 580,230 655,265"]};
    let hlScript = null;
    function scriptGlyphs() {
        if (!hlScript) { hlScript = {}; for (const k in HL_SCRIPT_RAW) { const [adv, d] = HL_SCRIPT_RAW[k]; hlScript[k] = { adv, strokes: d ? d.split('|').map(st => st.split(' ').map(pt => pt.split(',').map(Number))) : [] }; } }
        return hlScript;
    }
    const SCRIPT_S = .9;
    const normScript = t => String(t).replace(/[’‘]/g, "'");
    const isScriptWord = t => /^[\x21-\x7e]+$/.test(normScript(t));
    const scriptAdv = t => { const g = scriptGlyphs(); return Array.from(normScript(t)).reduce((a, c) => a + (g[c] ? g[c].adv : 504), 0); };
    function polyPath(pts) {
        const f = n => n.toFixed(1);
        if (pts.length === 1) return `M${f(pts[0][0])} ${f(pts[0][1])}l.1 0`;
        let d = `M${f(pts[0][0])} ${f(pts[0][1])}`;
        if (pts.length === 2) return d + `L${f(pts[1][0])} ${f(pts[1][1])}`;
        for (let k = 1; k < pts.length - 1; k++) d += `Q${f(pts[k][0])} ${f(pts[k][1])} ${f((pts[k][0] + pts[k + 1][0]) / 2)} ${f((pts[k][1] + pts[k + 1][1]) / 2)}`;
        return d + `L${f(pts[pts.length - 1][0])} ${f(pts[pts.length - 1][1])}`;
    }
    // 一个字位占几格宽：单个字 1 格；英文单词按手写后的实际宽度加宽
    const unitW = t => isScriptWord(t) ? Math.max(1, Math.ceil(scriptAdv(t) * SCRIPT_S / 960)) : ((isLatinUnit(t) && t.length > 1) ? Math.max(1, Math.ceil(t.length * .42)) : 1);
    function scriptPaths(t) {
        const g = scriptGlyphs(), cell = unitW(t) * 1024, total = scriptAdv(t) * SCRIPT_S, sx = Math.min(1, cell * .94 / total), x0 = (cell - total * sx) / 2, out = [];
        let cur = 0;
        for (const c of Array.from(normScript(t))) {
            const gl = g[c]; if (!gl) { cur += 504; continue; }
            gl.strokes.forEach(st => out.push(polyPath(st.map(([px, py]) => [x0 + (cur + px) * SCRIPT_S * sx, 700 - py * SCRIPT_S]))));
            cur += gl.adv;
        }
        return out;
    }
    // 简单图案：爱心、星星、笑脸。用笔画路径一笔一笔画出来（1024 见方）
    const SHAPE_CHARS = { heart: '♡♥❤🤍💕💗💖💛💚💙💜🧡🖤', star: '☆★⭐🌟✨', smile: '☺☻😊🙂😀😄😁🥰😌' };
    const shapeOf = ch => Object.keys(SHAPE_CHARS).find(k => SHAPE_CHARS[k].includes(ch)) || '';
    const SHAPES = {
        heart: () => ['M512 870C250 690 130 520 175 340C215 190 400 150 512 300C624 150 809 190 849 340C894 520 774 690 512 870'],
        star: () => { const pt = k => { const a = (-90 + 72 * k) * Math.PI / 180; return [(512 + 400 * Math.cos(a)).toFixed(0), (545 + 400 * Math.sin(a)).toFixed(0)]; }; const o = [0, 2, 4, 1, 3, 0].map(pt); return ['M' + o.map(q => q.join(' ')).join('L')]; },
        smile: () => ['M512 130A382 382 0 1 1 511 130', 'M385 395L385 455', 'M639 395L639 455', 'M330 625Q512 800 694 625']
    };
    function loadHanzi(ch) {
        const sh = shapeOf(ch); if (sh) return Promise.resolve({ paths: SHAPES[sh]() });
        if (isScriptWord(ch)) return Promise.resolve({ paths: scriptPaths(ch), latin: true });
        if (!/[㐀-鿿]/.test(ch)) return Promise.resolve(null);
        if (hanziCache.has(ch)) return hanziCache.get(ch);
        const p = (async () => {
            for (const base of HANZI_CDN) {
                try { const ctl = new AbortController(), t = setTimeout(() => ctl.abort(), 6000); const res = await fetch(base + encodeURIComponent(ch) + '.json', { signal: ctl.signal }); clearTimeout(t); if (!res.ok) continue; const j = await res.json(); if (Array.isArray(j?.medians) && j.medians.length) return j.medians; } catch (e) {}
            }
            return null;
        })();
        hanziCache.set(ch, p); p.then(v => { if (!v) hanziCache.delete(ch); });
        return p;
    }
    function inkRng(seed) { let a = 0; for (const c of String(seed)) a = (a * 31 + c.charCodeAt(0)) >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
    function medianPath(pts, rnd) {
        const q = pts.map(([x, y]) => [x + (rnd() - .5) * 14, 900 - y + (rnd() - .5) * 14]), f = n => n.toFixed(1);
        if (q.length === 1) return `M${f(q[0][0])} ${f(q[0][1])}l.1 0`;
        let d = `M${f(q[0][0])} ${f(q[0][1])}`;
        if (q.length === 2) return d + `L${f(q[1][0])} ${f(q[1][1])}`;
        for (let k = 1; k < q.length - 1; k++) d += `Q${f(q[k][0])} ${f(q[k][1])} ${f((q[k][0] + q[k + 1][0]) / 2)} ${f((q[k][1] + q[k + 1][1]) / 2)}`;
        return d + `L${f(q[q.length - 1][0])} ${f(q[q.length - 1][1])}`;
    }
    function inkMarkup(chars, data, seed, board) {
        const rnd = inkRng(seed), n = chars.length, two = board && n > 3, ws = chars.map(unitW);
        const split = two ? Math.ceil(n / 2) : n, sumW = (from, to) => ws.slice(from, to).reduce((a, b) => a + b, 0);
        const rowW = [sumW(0, split), sumW(split, n)], rows = two ? 2 : 1;
        const W = Math.max(two ? 1 : 3, rowW[0], rowW[1]) * 1024, H = rows * 1024;
        const body = chars.map((ch, i) => {
            const row = two && i >= split ? 1 : 0, w = ws[i], start = row ? split : 0, x0 = (W - rowW[row] * 1024) / 2, before = sumW(start, i);
            const tilt = ((rnd() - .5) * 7).toFixed(1), oy = (row * 1024 + (rnd() - .5) * 60).toFixed(0), ox = x0 + before * 1024 + (rnd() - .5) * 30, sc = (.84 + rnd() * .06).toFixed(3);
            const cx = w * 512, g = `transform="translate(${ox.toFixed(0)} ${oy}) rotate(${tilt} ${cx} 512) translate(${cx} 512) scale(${sc}) translate(${-cx} -512)"`;
            const m = data[i];
            if (m) return `<g ${g} class="hl-ink-char">${(Array.isArray(m) ? m.map(st => medianPath(st, rnd)) : m.paths).map(d => `<path class="hl-ink-stroke${m.latin ? ' hl-ink-latin' : ''}" d="${d}"/>`).join('')}</g>`;
            const fit = w > 1 ? ` textLength="${Math.round(w * 1024 * .9)}" lengthAdjust="spacingAndGlyphs"` : '';
            return `<g ${g} class="hl-ink-char"><text class="hl-ink-fb" x="${cx}" y="780" text-anchor="middle" font-size="820"${fit}>${esc(ch)}</text></g>`;
        }).join('');
        return `<svg class="hl-ink-line" viewBox="0 0 ${W} ${H}" preserveAspectRatio="xMidYMid meet" aria-hidden="true">${body}</svg>`;
    }
    async function renderTextInto(box, value, animate = true, token = null, seed = '') {
        const gen = token ?? (animate ? ++replayGeneration : null), chars = letterUnits(clipLetter(value)), key = String(seed || value);
        const ink = palette[key.split('').reduce((a, c) => a + c.charCodeAt(0), 0) % palette.length];
        const isLive = () => { if (!box.isConnected) return false; if (!animate) return true; if (gen !== replayGeneration) return false; if (box.id === 'hl-incoming-writing') return !!(incomingLetter && incomingRevealed); return true; };
        if (!chars.length) { box.innerHTML = ''; return; }
        const [data] = await Promise.all([Promise.all(chars.map(loadHanzi)), ensureHandwritingFont()]);
        if (!isLive()) return;
        box.innerHTML = inkMarkup(chars, data, key, box.id === 'hl-incoming-writing');
        const svg = box.firstElementChild; svg.style.color = ink;
        if (!animate) return;
        const items = Array.from(svg.querySelectorAll('.hl-ink-char')).map(g => Array.from(g.children));
        const lens = items.map(list => list.map(el => el.classList.contains('hl-ink-stroke') ? el.getTotalLength() : 0));
        items.forEach((list, a) => list.forEach((el, b) => { if (el.classList.contains('hl-ink-stroke')) { el.style.strokeDasharray = `${lens[a][b] + 1}`; el.style.strokeDashoffset = `${lens[a][b] + 1}`; } else el.style.opacity = '0'; }));
        const wait = ms => new Promise(res => setTimeout(res, ms));
        for (let a = 0; a < items.length; a++) {
            for (let b = 0; b < items[a].length; b++) {
                if (!isLive()) return;
                const el = items[a][b];
                if (el.classList.contains('hl-ink-stroke')) {
                    const len = lens[a][b] + 1, dur = Math.max(180, Math.min(520, len * .55));
                    const anim = el.animate([{ strokeDashoffset: len }, { strokeDashoffset: 0 }], { duration: dur, easing: 'linear', fill: 'forwards' });
                    await anim.finished.catch(() => {}); el.style.strokeDashoffset = '0'; await wait(70);
                } else { const anim = el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 360, fill: 'forwards' }); await anim.finished.catch(() => {}); el.style.opacity = '1'; }
            }
            await wait(150);
        }
    }
    async function replayExchange(x) {
        const card=document.querySelector(`[data-letter="${CSS.escape(x.id)}"]`), svg=card?.querySelector('.hl-user-ink'), paths=Array.from(card?.querySelectorAll('.hl-user-stroke')||[]), gen=++replayGeneration;
        // Reset the whole drawing before showing it, so replay always starts on a clean sheet.
        for(const p of paths){const length=p.getTotalLength();p.style.transition='none';p.style.strokeDasharray=`${length}`;p.style.strokeDashoffset=`${length}`;p.style.opacity='0';p.style.visibility='hidden';}
        if(svg)svg.style.visibility='visible';
        await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
        for(const p of paths){
            if(gen!==replayGeneration)return;
            const length=p.getTotalLength();
            if(length<=0){p.style.visibility='visible';p.style.opacity='1';continue;}
            p.style.transition='stroke-dashoffset .24s linear, opacity .06s linear';
            p.style.visibility='visible';
            p.style.opacity='1';
            // Force the hidden dash state to commit before drawing this stroke.
            void p.getBoundingClientRect();
            await new Promise(resolve=>{
                let done=false;
                const finish=()=>{if(done)return;done=true;clearTimeout(timer);p.removeEventListener('transitionend',onEnd);resolve();};
                const onEnd=e=>{if(e.propertyName==='stroke-dashoffset')finish();};
                const timer=setTimeout(finish,280);
                p.addEventListener('transitionend',onEnd);
                requestAnimationFrame(()=>{if(gen===replayGeneration)p.style.strokeDashoffset='0';else finish();});
            });
        }
        if(gen===replayGeneration)await renderReply(x,true);
    }
    function armDelete(card){document.querySelectorAll(".hl-letter-card.hl-delete-armed").forEach(x=>x.classList.remove("hl-delete-armed"));clearTimeout(deleteDismissTimer);card.classList.add("hl-delete-armed");deleteDismissTimer=setTimeout(()=>card.classList.remove("hl-delete-armed"),5000);}
    function disarmDelete(card){if(card)card.classList.remove("hl-delete-armed");clearTimeout(deleteDismissTimer);}
    function bind() {
        if(window.__heartLetterBound)return;window.__heartLetterBound=true;
        document.addEventListener('click',e=>{if(e.target.closest('#hl-banner')){const b=$('hl-banner');if(e.target.closest('[data-hl-dismiss]'))dismissedBanners.add(b.dataset.letterId);else open();hideIncomingBanner();return;}if(e.target.closest('#hl-skip'))skipIntro();if(e.target.closest('#hl-close'))close();if(e.target.closest('#hl-send'))send();if(e.target.closest('#hl-clear'))clearCanvas();if(e.target.closest('#hl-incoming-open')){if(incomingRevealed)closeIncoming(true);else openIncoming();}if(e.target.closest('#hl-incoming-close'))closeIncoming(incomingRevealed);if(e.target===$('hl-incoming'))closeIncoming(incomingRevealed);if(e.target.closest('#hl-theme-toggle')){const night=!$('heart-letter-overlay').classList.contains('hl-night');localStorage.setItem('hl-theme',night?'night':'day');applyTheme(night);}const filter=e.target.closest('[data-history-filter]');if(filter){historyFilter=filter.dataset.historyFilter;render();}if(e.target.closest('#hl-undo')){draw?.strokes.pop();resizeCanvas();if(!draw?.strokes.length)$('hl-canvas-hint').classList.remove('is-hidden');}const replay=e.target.closest('[data-replay]');if(replay){const x=history().find(y=>y.id===replay.dataset.replay);if(x)replayExchange(x);}});
        document.addEventListener('pointerdown',e=>{const armed=document.querySelector('.hl-letter-card.hl-delete-armed');if(armed&&!armed.contains(e.target))disarmDelete(armed);const card=e.target.closest('.hl-letter-card');if(!card||e.target.closest('button'))return;clearTimeout(longPressTimer);longPressTarget=card;longPressTimer=setTimeout(()=>armDelete(card),560);});
        ['pointerup','pointercancel','pointerleave'].forEach(type=>document.addEventListener(type,()=>{clearTimeout(longPressTimer);longPressTarget=null;},true));
        document.addEventListener('contextmenu',e=>{const card=e.target.closest('.hl-letter-card');if(!card)return;e.preventDefault();armDelete(card);});
        document.addEventListener('click',e=>{const del=e.target.closest('[data-delete-letter]');if(del){e.preventDefault();e.stopPropagation();if(!confirm('确定删除这封心笺及其回信吗？'))return;const index=history().findIndex(x=>x.id===del.dataset.deleteLetter);if(index>=0){history().splice(index,1);Promise.resolve(saveData()).then(render);}}});
        document.addEventListener('change',e=>{if(e.target.id==='hl-proactive-enabled'){const c=currentCharacter();c.heartLetterProactiveEnabled=e.target.checked;Promise.resolve(saveData());}if(e.target.id==='hl-proactive-daily-limit'){const c=currentCharacter();c.heartLetterProactiveDailyLimit=Number(e.target.value)||1;Promise.resolve(saveData());}});
        document.addEventListener('click',e=>{const swatch=e.target.closest('[data-brush-color]');if(swatch)setBrushColor(swatch.dataset.brushColor);});
        document.addEventListener('input',e=>{if(e.target.id==='hl-color-picker')setBrushColor(e.target.value);if(e.target.id==='hl-brush-size'){brushSize=Number(e.target.value)||2.5;$('hl-brush-size-label').textContent=brushSize.toFixed(1).replace(/\.0$/,'');}});
        document.addEventListener('keydown',e=>{if(e.key==='Escape'&&$('heart-letter-overlay')?.classList.contains('is-open'))close();});
        document.addEventListener('click',e=>{if(e.target===$('heart-letter-overlay'))close();});
        bindCanvas(); window.addEventListener('resize',()=>{if($('heart-letter-overlay')?.classList.contains('is-open'))resizeCanvas();});
    }
    function applyTheme(night){const ov=$('heart-letter-overlay');if(!ov)return;ov.classList.toggle('hl-night',night);const button=$('hl-theme-toggle');if(button){button.innerHTML=night?SUN_ICON:MOON_ICON;button.setAttribute('aria-label',night?'切换日间主题':'切换夜间主题');button.title=night?'切换日间主题':'切换夜间主题';}}
    function setBrushColor(value){brushColor=/^#[0-9a-f]{6}$/i.test(value)?value:'#526c63';$('hl-color-picker').value=brushColor;document.querySelectorAll('[data-brush-color]').forEach(b=>b.classList.toggle('is-active',b.dataset.brushColor.toLowerCase()===brushColor.toLowerCase()));}
    window.setupHeartLetterFeature=function(){ensureUi();injectTile();if(!window.__hlEntryObserver&&document.documentElement){window.__hlEntryObserver=new MutationObserver(()=>injectTile());window.__hlEntryObserver.observe(document.documentElement,{childList:true,subtree:true});}bind();(db.characters||[]).forEach(c=>runDueLetters(c));if(!window.__hlBannerTimer)window.__hlBannerTimer=setInterval(tickIncomingBanner,1800);};
})();
