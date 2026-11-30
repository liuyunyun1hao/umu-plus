// 美化挑选室：聊天设置（私聊 / 群聊）里点「美化挑选室」，弹出一个窗口，把「气泡预设」做成完整聊天界面的小缩图，点一下直接套用。
// 缩图用隔离的小 iframe，按真实聊天室的结构（顶栏 + 消息 + 底部输入栏）渲染，引用 App 自己的样式表 + 预设自己的 CSS，
// 不会污染设置页。套用走原有的 applyPresetToCurrentChat（和「预设 → 应用」同一套逻辑），并提供「撤销」。
(function () {
    const MAX_LIVE = 60;             // 同时保留的缩图上限
    const PAGE = 20;                 // 每次显示多少套
    const VW = 360, VH = 600;        // 缩图的虚拟画布尺寸（再整体缩放到卡片宽度）
    const DEFAULT_AVATAR = 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';
    const SNAP_KEYS = ['customBubbleCss', 'useCustomBubbleCss', 'theme', 'chatBg', 'bilingualModeEnabled', 'bilingualBubbleStyle',
        'avatarMode', 'avatarRadius', 'bubbleBlurEnabled', 'titleLayout', 'showTimestamp', 'timestampStyle'];

    const st = { q: '', fav: false, shown: PAGE, undo: null };
    let applying = false, loadToken = 0, overlay = null, sig = '';

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const presets = () => (Array.isArray(db.bubbleCssPresets) ? db.bubbleCssPresets : []);
    function getChat() {
        if (typeof db === 'undefined' || typeof currentChatId === 'undefined') return null;
        return currentChatType === 'group' ? db.groups.find(g => g.id === currentChatId) : db.characters.find(c => c.id === currentChatId);
    }
    function isCurrent(chat, p) {
        return !!(chat && chat.useCustomBubbleCss && (chat.customBubbleCss || '').trim() && (chat.customBubbleCss || '').trim() === (p.css || '').trim());
    }
    function currentName(chat) {
        const hit = presets().find(p => isCurrent(chat, p));
        return hit ? hit.name : '';
    }
    function sortedList() {
        const arr = presets().map((p, i) => ({ p, i }));
        arr.sort((a, b) => {
            const fa = a.p.favorite === true ? 1 : 0, fb = b.p.favorite === true ? 1 : 0;
            if (fa !== fb) return fb - fa;
            return (a.p._originalOrder ?? a.i) - (b.p._originalOrder ?? b.i);
        });
        return arr.map(x => x.p);
    }

    // ---------- 样式（只注入一次） ----------
    function injectStyle() {
        if (document.getElementById('sg-style')) return;
        const s = document.createElement('style');
        s.id = 'sg-style';
        s.textContent = `
        .sg-head{display:flex;align-items:center;gap:8px;padding:8px 0;cursor:pointer;-webkit-tap-highlight-color:transparent;}
        #sg-overlay{position:fixed;inset:0;z-index:100000;background:rgba(0,0,0,.45);display:flex;align-items:flex-end;justify-content:center;}
        #sg-overlay .sg-sheet{background:#fff;width:100%;max-width:560px;height:90%;border-radius:18px 18px 0 0;display:flex;flex-direction:column;overflow:hidden;padding-bottom:env(safe-area-inset-bottom,0px);}
        #sg-overlay .sg-top{display:flex;align-items:center;gap:8px;padding:14px 16px 8px;flex:none;}
        #sg-overlay .sg-x{border:0;background:#eef1f3;color:#667;width:30px;height:30px;border-radius:50%;font-size:18px;line-height:30px;padding:0;cursor:pointer;flex:none;}
        #sg-overlay .sg-scroll{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:4px 14px 18px;}
        .sg-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;}
        .sg-card{position:relative;border-radius:12px;background:#fff;box-shadow:0 0 0 1px #e8ebed;overflow:hidden;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .12s ease;}
        .sg-card:active{transform:scale(.97);}
        .sg-card.cur{box-shadow:0 0 0 2px var(--primary-color),0 2px 8px rgba(0,0,0,.08);}
        .sg-thumb{position:relative;width:100%;padding-bottom:${(VH / VW * 100).toFixed(2)}%;background:#eef1f3;overflow:hidden;}
        .sg-frame{position:absolute;left:0;top:0;width:${VW}px;height:${VH}px;border:0;transform-origin:0 0;transform:scale(var(--s,.45));pointer-events:none;background:transparent;opacity:0;transition:opacity .2s ease;}
        .sg-frame.on{opacity:1;}
        .sg-ph{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:#b5bcbf;font-size:12px;}
        .sg-badge{position:absolute;left:6px;top:6px;background:rgba(30,30,30,.78);color:#fff;font-size:10px;line-height:1;padding:3px 6px;border-radius:8px;z-index:2;}
        .sg-foot{display:flex;align-items:center;gap:4px;}
        .sg-star{flex:none;width:34px;height:32px;border:0;background:transparent;padding:0;font-size:17px;line-height:32px;color:#b8bfc2;cursor:pointer;}
        .sg-star.on{color:#f0b429;}
        .sg-name{flex:1;min-width:0;padding:6px 0 7px 8px;font-size:12px;color:#444;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .sg-chip{border:0;background:#eef1f3;color:#667;font-size:12px;border-radius:14px;padding:5px 12px;cursor:pointer;}
        .sg-chip.on{background:var(--primary-color);color:#2a3032;}
        `;
        document.head.appendChild(s);
    }

    // ---------- 缩图文档 ----------
    function roomParts(chat, isGroup, titleCentered) {
        // 直接取真实聊天室的 HTML，保证顶栏、底部输入栏和 App 里一模一样
        if (typeof chatRoomHtml !== 'string') return null;
        const tpl = document.createElement('template');
        tpl.innerHTML = chatRoomHtml;
        const hdr = tpl.content.querySelector('#chat-room-header-default');
        const inp = tpl.content.querySelector('.chat-input-wrapper');
        if (!hdr || !inp) return null;
        const t = hdr.querySelector('#chat-room-title');
        if (t) t.textContent = isGroup ? (chat.name || '群聊') : (chat.remarkName || chat.name || '聊天');
        const sb = hdr.querySelector('#char-status-btn'); if (sb) sb.style.display = 'none';
        if (titleCentered) hdr.classList.add('title-centered');
        ['#sticker-match-popup', '#reply-preview-bar'].forEach(sel => { const n = inp.querySelector(sel); if (n) n.remove(); });
        // 保留 id：缩图在独立 iframe 里，没有脚本也不会冲突；App 样式表里很多底栏样式是按 id 写的，去掉会渲染错乱
        return { header: hdr.outerHTML, input: inp.outerHTML };
    }

    function buildDoc(p, chat) {
        const isGroup = (typeof currentChatType !== 'undefined' && currentChatType === 'group');
        const set = p.settings || {};
        const pick = (k, d) => (set[k] !== undefined ? set[k] : (chat[k] !== undefined ? chat[k] : d));   // 与「应用预设」的结果保持一致
        const hasCss = !!(p.css && p.css.trim());
        const theme = (typeof colorThemes !== 'undefined' && (colorThemes[pick('theme', 'white_pink')] || colorThemes.white_pink)) || null;
        const avatarMode = pick('avatarMode', 'full');
        const radius = pick('avatarRadius', 50);
        const blur = pick('bubbleBlurEnabled', true) !== false;
        const showTs = !!pick('showTimestamp', false);
        const tsStyle = pick('timestampStyle', 'bubble');
        const centered = pick('titleLayout', '') === 'center';
        const bg = set.chatBg !== undefined ? set.chatBg : chat.chatBg;

        let css = p.css || '';
        try { if (typeof processTemplate === 'function') css = processTemplate(css, chat); } catch (e) { }
        css = String(css).replace(/</g, '\\3c ');

        let charAv, userAv, nick = '';
        if (isGroup) {
            const m = (chat.members || [])[0];
            charAv = (m && m.avatar) || chat.avatar || DEFAULT_AVATAR;
            nick = (m && m.groupNickname) || '成员';
            userAv = (chat.me && chat.me.avatar) || DEFAULT_AVATAR;
        } else {
            charAv = chat.avatar || DEFAULT_AVATAR;
            userAv = chat.myAvatar || DEFAULT_AVATAR;
        }

        const msgs = [
            { sent: true, t: '你覺得愛是什麼形狀？', time: '09:41' },
            { sent: false, t: '也許沒有形狀。就算消失，也不留痕跡。', time: '09:41' },
            { sent: true, t: '你喜歡過的人，也都如此嗎？', time: '09:42' },
            { sent: false, t: '不是，但我希望這次是。', time: '09:42' },
            { sent: false, t: '這樣你離開時，我就不用假裝沒事。', time: '09:43', cont: true }
        ];
        const rows = msgs.map(m => {
            let avCls = 'message-avatar', wrapCls = 'message-wrapper ' + (m.sent ? 'sent' : 'received');
            if (isGroup && !m.sent) wrapCls += ' group-message';
            if (avatarMode === 'hidden') avCls += ' avatar-hidden';
            else if (avatarMode === 'kkt') { if (m.sent) avCls += ' avatar-hidden'; else if (m.cont) avCls += ' avatar-invisible'; }
            else if (avatarMode === 'merge' && m.cont) avCls += ' avatar-invisible';
            if (avCls.includes('avatar-hidden')) wrapCls += ' no-avatar-layout';
            if (avCls.includes('avatar-invisible')) wrapCls += ' avatar-invisible-layout';

            const timeHtml = `<span class="message-time">${m.time}</span>`;
            const tc = theme ? (m.sent ? theme.sent : theme.received) : null;
            const inline = (!hasCss && tc) ? ` style="background-color:${esc(tc.bg)};color:${esc(tc.text)}"` : '';
            const bubble = `<div class="message-bubble ${m.sent ? 'sent' : 'received'}"${inline}><span class="bubble-content">${esc(m.t)}</span>${tsStyle === 'bubble' ? timeHtml : ''}</div>`;
            const info = `<div class="message-info"><img class="${avCls}" src="${esc(m.sent ? userAv : charAv)}">${tsStyle === 'avatar' ? timeHtml : ''}</div>`;
            const inner = (isGroup && !m.sent)
                ? `${info}<div class="group-msg-content">${m.cont ? '' : `<div class="group-nickname">${esc(nick)}</div>`}${bubble}</div>`
                : info + bubble;
            return `<div class="${wrapCls}"><div class="message-bubble-row">${inner}</div></div>`;
        }).join('');

        const parts = roomParts(chat, isGroup, centered);
        const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(l => l.href).filter(Boolean)
            .map(h => `<link rel="stylesheet" href="${esc(h)}">`).join('');
        const gEl = document.getElementById('global-css-style');
        const globalCss = gEl ? String(gEl.textContent || '').replace(/</g, '\\3c ') : '';

        const rootStyle = (document.documentElement.getAttribute('style') || '').replace(/"/g, "'");
        const bgCss = bg ? `background-image:url(${JSON.stringify(String(bg).replace(/</g, ''))});` : '';
        const cls = ['screen', 'active', 'chat-active-' + (chat.id || 'x'), 'timestamp-style-' + tsStyle];
        if (showTs) cls.push('show-timestamp');
        if (!blur) cls.push('disable-blur');

        const top = parts ? parts.header : '';
        const bottom = parts ? parts.input : '';
        return `<!doctype html><html style="${rootStyle};--chat-avatar-radius:${Number(radius) || 0}%"><head><meta charset="utf-8">${links}
<style id="global-css-style">${globalCss}</style>
<style>
html,body{margin:0;padding:0;width:${VW}px;height:${VH}px;overflow:hidden;background:var(--bg-color);font-family:var(--font-family);}
#chat-room-screen{position:relative;width:${VW}px;height:${VH}px;flex:none;animation:none!important;display:flex!important;flex-direction:column;background-size:cover;background-position:center;${bgCss}}
#chat-room-screen .content{overflow:hidden!important;flex:1;min-height:0;}
#chat-room-screen .message-area{overflow:hidden!important;scroll-behavior:auto;}
</style>
<style id="bubble-css">${css}</style></head>
<body><div id="chat-room-screen" class="${cls.join(' ')}">${top}<main class="content"><div id="message-area" class="message-area">${rows}</div></main>${bottom}</div></body></html>`;
    }

    // ---------- 弹窗 ----------
    function cardHtml(p, i, chat) {
        const cur = isCurrent(chat, p);
        return `<div class="sg-card${cur ? ' cur' : ''}" data-i="${i}" role="button" tabindex="0" aria-label="套用 ${esc(p.name)}">
            <div class="sg-thumb"><div class="sg-ph">加载中…</div><iframe class="sg-frame" tabindex="-1" scrolling="no" sandbox="allow-same-origin" title="${esc(p.name)}"></iframe>
                ${cur ? '<span class="sg-badge">使用中</span>' : ''}
            </div>
            <div class="sg-foot"><span class="sg-name">${esc(p.name)}</span><button type="button" class="sg-star${p.favorite === true ? ' on' : ''}" aria-label="收藏">${p.favorite === true ? '★' : '☆'}</button></div>
        </div>`;
    }

    function undoHtml() {
        return st.undo ? `<div class="sg-undo" style="display:flex;align-items:center;justify-content:space-between;gap:8px;background:#f1f4f6;border-radius:10px;padding:8px 10px;margin:0 14px 8px;font-size:12px;color:#556;"><span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">已换成「${esc(st.undo.name)}」</span><button type="button" data-act="undo" style="border:0;background:none;color:#4a6f8a;font-size:12px;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:2px 0;flex:none;">撤销</button></div>` : '';
    }

    function renderGrid() {
        if (!overlay) return;
        const chat = getChat();
        const scroll = overlay.querySelector('.sg-scroll');
        if (!chat || !scroll) return;
        loadToken++;                                  // 作废上一轮的加载队列
        const all = presets();
        let list = sortedList();
        if (st.fav) list = list.filter(p => p.favorite === true);
        const q = st.q.trim().toLowerCase();
        if (q) list = list.filter(p => String(p.name || '').toLowerCase().includes(q));
        const shown = list.slice(0, st.shown);

        scroll.innerHTML = !all.length
            ? '<div style="font-size:13px;color:#999;line-height:1.7;padding:24px 4px;text-align:center;">还没有气泡预设。<br>先设好一套样式，点「存」存成预设，这里就会出现缩图。</div>'
            : (shown.length
                ? `<div class="sg-grid">${shown.map(p => cardHtml(p, all.indexOf(p), chat)).join('')}</div>`
                : `<div style="font-size:12px;color:#999;text-align:center;padding:24px 0;">${st.fav ? '还没有收藏的美化（点缩图右下角的星星收藏）' : '没有符合的美化'}</div>`)
            + (list.length > shown.length ? `<button type="button" data-act="more" style="width:100%;margin-top:12px;border:0;background:#eef1f3;color:#667;border-radius:10px;padding:9px;font-size:12px;cursor:pointer;">再显示 ${Math.min(PAGE, list.length - shown.length)} 套（还有 ${list.length - shown.length} 套）</button>` : '')
            + '<div style="font-size:11px;color:#b5bcbf;margin-top:12px;line-height:1.6;text-align:center;">缩图是示意效果（头像、背景按当前聊天），点一下即套用到当前聊天，不满意可点「撤销」。</div>';
        const sub = overlay.querySelector('.sg-sub');
        if (sub) { const cur = currentName(chat); sub.textContent = `共 ${all.length} 套${cur ? ' · 使用中：' + cur : ''}`; }
        startLoading();
    }

    function appendMore() {
        if (!overlay) return;
        const chat = getChat(), grid = overlay.querySelector('.sg-grid');
        if (!chat || !grid) { st.shown += PAGE; renderGrid(); return; }
        const all = presets();
        let list = sortedList();
        if (st.fav) list = list.filter(p => p.favorite === true);
        const q = st.q.trim().toLowerCase();
        if (q) list = list.filter(p => String(p.name || '').toLowerCase().includes(q));
        const from = st.shown;
        st.shown += PAGE;
        const add = list.slice(from, st.shown);
        const tpl = document.createElement('template');
        tpl.innerHTML = add.map(p => cardHtml(p, all.indexOf(p), chat)).join('');
        const fresh = Array.from(tpl.content.children);
        fresh.forEach(c => grid.appendChild(c));
        const btn = overlay.querySelector('[data-act="more"]');
        if (btn) { const left = list.length - st.shown; if (left > 0) btn.textContent = `再显示 ${Math.min(PAGE, left)} 套（还有 ${left} 套）`; else btn.remove(); }
        fresh.forEach(fitScale);
        startLoading();
    }
    function fitScale(card) {
        const th = card.querySelector('.sg-thumb');
        const w = th && th.clientWidth;
        if (w) th.style.setProperty('--s', (w / VW).toFixed(4));
    }
    function loadFrame(card, done) {
        const fr = card.querySelector('.sg-frame');
        if (!fr || fr.dataset.loaded === '1') { if (done) done(); return; }
        const chat = getChat(), p = presets()[Number(card.dataset.i)];
        if (!chat || !p) { if (done) done(); return; }
        fr.dataset.loaded = '1';
        fitScale(card);
        const show = () => { if (fr.dataset.loaded !== '1') return; fr.classList.add('on'); const ph = card.querySelector('.sg-ph'); if (ph) ph.style.display = 'none'; };
        fr.addEventListener('load', () => { show(); if (done) done(); }, { once: true });
        setTimeout(show, 300);   // 头像等远程图片慢时也先显示出来，不干等 load
        try { fr.srcdoc = buildDoc(p, chat); } catch (e) {
            console.warn('style_gallery build', e);
            const ph = card.querySelector('.sg-ph'); if (ph) ph.textContent = '预览失败';
            if (done) done();
        }
    }
    // 最多同时保留 MAX_LIVE 个渲染好的缩图（太多会吃光内存闪退）：按离当前可视区的远近排序，
    // 优先加载最近的；超出上限时，把最远的卸载成占位，滚回去时再重新加载。
    function unloadFrame(card) {
        const fr = card.querySelector('.sg-frame');
        if (!fr) return;
        fr.classList.remove('on');
        delete fr.dataset.loaded;
        try { fr.removeAttribute('srcdoc'); fr.src = 'about:blank'; } catch (e) { }
        const ph = card.querySelector('.sg-ph'); if (ph) ph.style.display = '';
    }
    function startLoading() {
        if (!overlay) return;
        const token = ++loadToken;
        const sc = overlay.querySelector('.sg-scroll');
        if (!sc) return;
        const r = sc.getBoundingClientRect(), mid = (r.top + r.bottom) / 2;
        const cards = Array.from(sc.querySelectorAll('.sg-card')).map(c => {
            const b = c.getBoundingClientRect();
            return { c, d: Math.abs((b.top + b.bottom) / 2 - mid) };
        }).sort((x, y) => x.d - y.d);
        cards.slice(MAX_LIVE).forEach(o => { const fr = o.c.querySelector('.sg-frame'); if (fr && fr.dataset.loaded === '1') unloadFrame(o.c); });
        const q = cards.slice(0, MAX_LIVE).map(o => o.c).filter(c => { const fr = c.querySelector('.sg-frame'); return fr && fr.dataset.loaded !== '1'; });
        const lane = () => {
            if (token !== loadToken) return;
            const c = q.shift();
            if (!c) return;
            let fired = false;
            const next = () => { if (fired) return; fired = true; lane(); };
            try { loadFrame(c, next); } catch (e) { console.warn(e); next(); }
            setTimeout(next, 1500);
        };
        lane(); lane();
    }
    let scrollTimer = 0;
    function onScroll(e) {
        if (!overlay || !e.target.classList || !e.target.classList.contains('sg-scroll')) return;
        clearTimeout(scrollTimer);
        scrollTimer = setTimeout(startLoading, 180);
    }

    function destroyRoom() {
        loadToken++;
        if (overlay) { overlay.remove(); overlay = null; }
        sig = '';
    }

    function openRoom() {
        const chat = getChat();
        if (!chat) return;
        injectStyle();
        destroyRoom();
        st.q = ''; st.fav = false; st.shown = PAGE;
        overlay = document.createElement('div');
        overlay.id = 'sg-overlay';
        overlay.innerHTML = `
            <div class="sg-sheet" role="dialog" aria-label="美化挑选室">
                <div class="sg-top">
                    <div style="flex:1;min-width:0;">
                        <div style="font-size:16px;font-weight:600;color:#333;">美化挑选室</div>
                        <div class="sg-sub" style="font-size:12px;color:#999;margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;"></div>
                    </div>
                    <button type="button" class="sg-x" data-act="close" aria-label="关闭">×</button>
                </div>
                <div style="display:flex;align-items:center;gap:6px;padding:0 14px 10px;flex:none;">
                    <button type="button" class="sg-chip on" data-act="all">全部</button>
                    <button type="button" class="sg-chip" data-act="fav">★ 最爱</button>
                    <input type="text" class="sg-search" placeholder="搜索美化…" style="flex:1;min-width:80px;box-sizing:border-box;border:1px solid #e3e6e8;border-radius:14px;padding:6px 12px;font-size:13px;background:#fff;">
                </div>
                <div class="sg-undo-slot">${undoHtml()}</div>
                <div class="sg-scroll"></div>
            </div>`;
        document.body.appendChild(overlay);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeRoom(); });
        renderGrid();
    }
    function closeRoom() {
        loadToken++;
        destroyRoom();                                  // 关闭即销毁缩图，不占内存
        renderAll();
    }
    function setUndoBar() {
        if (!overlay) return;
        const slot = overlay.querySelector('.sg-undo-slot');
        if (slot) slot.innerHTML = undoHtml();
    }
    function setChips() {
        if (!overlay) return;
        overlay.querySelector('[data-act="all"]').classList.toggle('on', !st.fav);
        overlay.querySelector('[data-act="fav"]').classList.toggle('on', st.fav);
    }

    // ---------- 设置页里的入口行 ----------
    function renderHost(host) {
        if (!host) return;
        const chat = getChat();
        if (!chat) { host.innerHTML = ''; return; }
        injectStyle();
        host.innerHTML = `
            <div class="sg-box" style="margin-top:4px;padding-top:4px;border-top:1px solid #eee;">
                <div class="sg-head" role="button" tabindex="0">
                    <div style="font-size:14px;flex:none;">美化挑选室</div>
                    <div class="sg-sum" style="flex:1;min-width:0;text-align:right;font-size:12px;color:#999;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">进入</div>
                    <span style="flex:none;color:#bbb;font-size:18px;line-height:1;">›</span>
                </div>
            </div>`;
    }
    function renderAll() {
        renderHost(document.getElementById('style-gallery-host-private'));
        renderHost(document.getElementById('style-gallery-host-group'));
    }

    // ---------- 套用 / 撤销 ----------
    function snapshot(chat) {
        const o = {};
        SNAP_KEYS.forEach(k => { o[k] = chat[k]; });
        return o;
    }
    function refreshRoomBg(chat) {
        const room = document.getElementById('chat-room-screen');
        if (room && typeof currentChatId !== 'undefined' && currentChatId === chat.id) room.style.backgroundImage = chat.chatBg ? `url(${chat.chatBg})` : 'none';
    }
    function reloadSidebar() {
        if (currentChatType === 'group' && typeof loadGroupSettingsToSidebar === 'function') loadGroupSettingsToSidebar();
        else if (typeof loadSettingsToSidebar === 'function') loadSettingsToSidebar();
    }
    function refreshMarks() {
        // 不重建缩图，只更新「使用中」标记和摘要，避免缩图闪烁、滚动跳动
        const chat = getChat();
        if (overlay) {
            overlay.querySelectorAll('.sg-card').forEach(card => {
                const p = presets()[Number(card.dataset.i)];
                const on = !!p && isCurrent(chat, p);
                card.classList.toggle('cur', on);
                const th = card.querySelector('.sg-thumb'), b = th.querySelector('.sg-badge');
                if (on && !b) { const s = document.createElement('span'); s.className = 'sg-badge'; s.textContent = '使用中'; th.appendChild(s); }
                else if (!on && b) b.remove();
            });
            const sub = overlay.querySelector('.sg-sub');
            if (sub) { const cur = currentName(chat); sub.textContent = `共 ${presets().length} 套${cur ? ' · 使用中：' + cur : ''}`; }
        }
        renderAll();
    }

    async function applyPreset(p) {
        const chat = getChat();
        if (!chat || !p) return;
        if (typeof applyPresetToCurrentChat !== 'function') { showToast('找不到应用预设的功能'); return; }
        if (isCurrent(chat, p)) { showToast('这套已经在使用中'); return; }
        const snap = snapshot(chat);
        applying = true;
        try {
            await applyPresetToCurrentChat(p.name);
            st.undo = { name: p.name, snap };
        } catch (e) { console.warn(e); showToast('套用失败'); }
        applying = false;
        refreshMarks();
        setUndoBar();
    }

    async function undo() {
        const chat = getChat();
        if (!chat || !st.undo) return;
        const snap = st.undo.snap;
        applying = true;
        try {
            SNAP_KEYS.forEach(k => { if (snap[k] === undefined) delete chat[k]; else chat[k] = snap[k]; });
            await saveData();
            refreshRoomBg(chat);
            reloadSidebar();
            if (typeof renderMessages === 'function') { try { renderMessages(false, true); } catch (e) { } }
            showToast('已撤销，恢复为套用前的样式');
        } catch (e) { console.warn(e); }
        applying = false;
        st.undo = null;
        refreshMarks();
        setUndoBar();
    }

    // ---------- 事件 ----------
    function onClick(e) {
        const t = e.target;
        if (!t.closest) return;
        if (t.closest('.sg-head') && t.closest('#style-gallery-host-private, #style-gallery-host-group')) { openRoom(); return; }
        if (!overlay || !overlay.contains(t)) return;
        const act = t.closest('[data-act]');
        if (act) {
            const a = act.dataset.act;
            if (a === 'close') closeRoom();
            else if (a === 'undo') undo();
            else if (a === 'all') { st.fav = false; st.shown = PAGE; setChips(); renderGrid(); }
            else if (a === 'fav') { st.fav = true; st.shown = PAGE; setChips(); renderGrid(); }
            else if (a === 'more') { appendMore(); }
            return;
        }
        const card = t.closest('.sg-card');
        if (!card) return;
        const p = presets()[Number(card.dataset.i)];
        if (!p) return;
        if (t.closest('.sg-star')) {
            p.favorite = p.favorite !== true;
            try { saveData(); } catch (err) { }
            if (st.fav) { renderGrid(); return; }          // 「最爱」列表里取消收藏要立刻消失
            t.closest('.sg-star').classList.toggle('on', p.favorite === true);
            t.closest('.sg-star').textContent = p.favorite === true ? '★' : '☆';   // 原地更新，不重载缩图
            return;
        }
        applyPreset(p);
    }
    function onKey(e) {
        if (e.key === 'Escape' && overlay) { closeRoom(); return; }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const t = e.target;
        if (!t.classList) return;
        if ((t.classList.contains('sg-head') && t.closest('#style-gallery-host-private, #style-gallery-host-group')) || (overlay && overlay.contains(t) && t.classList.contains('sg-card'))) {
            e.preventDefault(); t.click();
        }
    }
    let searchTimer = null;
    function onInput(e) {
        const t = e.target;
        if (!t.classList || !t.classList.contains('sg-search')) return;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => { st.q = t.value; st.shown = PAGE; renderGrid(); }, 250);
    }
    window.addEventListener('resize', () => { if (overlay) overlay.querySelectorAll('.sg-card').forEach(fitScale); });

    document.addEventListener('scroll', onScroll, true);
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    document.addEventListener('input', onInput);

    // 每次载入聊天设置页时重新渲染入口行（套用/撤销过程中触发的重载不打断）
    ['loadSettingsToSidebar', 'loadGroupSettingsToSidebar'].forEach(name => {
        const orig = window[name];
        if (typeof orig !== 'function') return;
        window[name] = function () {
            const r = orig.apply(this, arguments);
            try {
                if (!applying) { st.undo = null; if (overlay) destroyRoom(); renderAll(); }
            } catch (e) { console.warn(e); }
            return r;
        };
    });
    window.styleGalleryRefresh = renderAll;
})();
