// 状态栏预览室：聊天设置 → 角色状态栏 → 详细设置 最上面的「状态栏预览室」。
// 把「状态栏预设」（正则替换式 HTML）都跑成版面缩图：$1 $2 … 全部留空，只看样式、不含文字内容。
// 支持收藏（星星）、「最爱」筛选和名称搜索；内容比格子长的，在格子里上下滑动查看。
// 点一下卡片即套用到当前聊天（可撤销）；其余只是预览。
(function () {
    'use strict';
    const CELL_H = 600;                  // 格子的比例：和美化预览室（style_gallery.js）的格子完全一样 360:600
    const VW = 360, VH = 560;            // 缩图的虚拟画布（再整体缩放到卡片宽度）
    const MAX_LIVE = 24;                 // 同时保留的缩图上限
    const DEFAULT_AVATAR = 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg';

    const st = { view: 'grid', q: '', fav: false, undo: null };
    let overlay = null, io = null, live = [];

    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const attr = s => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/"/g, '&quot;');
    function getChat() {
        if (typeof db === 'undefined' || typeof currentChatId === 'undefined' || currentChatType !== 'private') return null;
        return (db.characters || []).find(c => c.id === currentChatId) || null;
    }

    // 把替换式里的 $1 $2 … 全部变成空白，只留版面
    function blankHtml(item) { return String(item.replacePattern || '').replace(/\$(\d+)/g, ''); }

    // ───────────────────────── 缩图文档 ─────────────────────────
    function buildDoc(html, chat, nestedH) {
        let processed = html;
        try { if (typeof processTemplate === 'function') processed = processTemplate(html, chat); } catch (e) { }
        const isDoc = /<!DOCTYPE html>|<html|<style/i.test(processed);
        const inner = isDoc
            ? `<iframe style="width:100%;height:${Math.max(120, nestedH || 700)}px;min-height:0;border:none;background:transparent;display:block;" srcdoc="${attr(processed)}"></iframe>`
            : processed;
        const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]')).map(l => l.href).filter(Boolean)
            .map(h => `<link rel="stylesheet" href="${esc(h)}">`).join('');
        const gEl = document.getElementById('global-css-style');
        const globalCss = gEl ? String(gEl.textContent || '').replace(/</g, '\\3c ') : '';
        const rootStyle = (document.documentElement.getAttribute('style') || '').replace(/"/g, "'");
        // 高度全部交给内容自己撑开（不套手机屏幕的固定高度），这样再高的状态栏也能完整显示、没有滚动条
        return `<!doctype html><html style="${rootStyle}"><head><meta charset="utf-8">${links}
<style id="global-css-style">${globalCss}</style>
<style>
html,body{margin:0;padding:0;width:${VW}px;height:auto!important;overflow:hidden;background:var(--solid-pop,#fff);font-family:var(--font-family);}
.sbp-room{position:relative;width:${VW}px;height:auto!important;min-height:0;background:var(--solid-pop,#fff);}
.sbp-room .status-panel-overlay{background:transparent!important;position:relative!important;top:auto!important;left:auto!important;width:100%!important;height:auto!important;padding-top:0!important;opacity:1!important;visibility:visible!important;transition:none!important;animation:none!important;-webkit-backdrop-filter:none!important;backdrop-filter:none!important;}
.sbp-room .status-panel-content{height:auto!important;overflow:visible!important;transform:none!important;transition:none!important;}
.sbp-room .status-swiper{height:auto!important;overflow:visible!important;scroll-behavior:auto;}
.sbp-room .status-slide{height:auto!important;padding:16px 0!important;}
.sbp-room .status-slide-inner{height:auto!important;max-height:none!important;overflow:visible!important;}
</style></head>
<body><div class="sbp-room"><div id="char-status-overlay" class="status-panel-overlay visible"><div class="status-panel-content" id="char-status-content"><div class="status-swiper"><div class="status-slide"><div class="status-slide-inner">${inner}</div></div></div></div></div></div></body></html>`;
    }
    function msgDoc(text) {
        return `<!doctype html><html><head><meta charset="utf-8"><style>html,body{margin:0;width:${VW}px;height:${VH}px;display:flex;align-items:center;justify-content:center;font:13px/1.7 sans-serif;color:#999;text-align:center;background:transparent;}div{padding:0 36px;}</style></head><body><div>${esc(text)}</div></body></html>`;
    }
    function docFor(item, chat, nestedH) {
        try {
            const html = blankHtml(item);
            if (!html.trim()) return { doc: msgDoc('这个状态栏的替换式是空的，没有东西可显示'), ok: false };
            return { doc: buildDoc(html, chat, nestedH), ok: true };
        } catch (e) { return { doc: msgDoc('预览失败：' + (e && e.message || e)), ok: false }; }
    }
    // 量出内容的真实高度（需要同源 iframe）：返回 { H, nh }，nh 是模板自带 iframe 里的内容高度
    function measureFrame(fr) {
        try {
            const d = fr.contentDocument; if (!d || !d.body) return null;
            let nh = 0;
            const nested = d.querySelector('.status-slide-inner > iframe');
            if (nested && nested.contentDocument && nested.contentDocument.documentElement) {
                const nd = nested.contentDocument;
                nh = Math.ceil(Math.max(nd.documentElement.scrollHeight, nd.body ? nd.body.scrollHeight : 0));
                if (nh > 40) nested.style.height = nh + 'px'; else nh = 0;
            }
            const room = d.querySelector('.sbp-room'); if (!room) return null;
            const H = Math.min(2000, Math.max(200, Math.ceil(room.getBoundingClientRect().height)));
            return { H, nh };
        } catch (e) { return null; }
    }

    // ───────────────────────── 数据：状态栏列表 ─────────────────────────
    function sameAsChat(chat, p) {
        const sp = chat && chat.statusPanel;
        return !!(sp && sp.regexPattern && sp.regexPattern === p.regexPattern && (sp.replacePattern || '') === (p.replacePattern || ''));
    }
    function listItems(chat) {
        const raw = Array.isArray(db.statusBarPresets) ? db.statusBarPresets : [];
        const presets = raw.map((p, i) => ({
            ref: p, order: i, favorite: p.favorite === true,
            id: p.id, name: p.name || '未命名', promptSuffix: p.promptSuffix || '', regexPattern: p.regexPattern || '', replacePattern: p.replacePattern || ''
        }));
        const sp = chat && chat.statusPanel;
        let hasCur = false;
        presets.forEach(p => { if (sameAsChat(chat, p)) { p.inUse = true; hasCur = true; } });
        // 收藏的排前面，其余保持原来的顺序
        presets.sort((a, b) => (a.favorite !== b.favorite ? (a.favorite ? -1 : 1) : a.order - b.order));
        const q = st.q.trim().toLowerCase();
        let list = presets;
        if (st.fav) list = list.filter(p => p.favorite);
        if (q) list = list.filter(p => String(p.name).toLowerCase().includes(q));
        const out = [];
        // 「当前聊天正在用」这张是没存成预设的临时配置，没法收藏，只在不筛选收藏时显示
        if (sp && sp.regexPattern && sp.replacePattern && !hasCur && !st.fav && (!q || '当前聊天正在用'.includes(q))) {
            out.push({ id: '__current__', name: '当前聊天正在用', current: true, inUse: true, noFav: true, promptSuffix: sp.promptSuffix || '', regexPattern: sp.regexPattern, replacePattern: sp.replacePattern });
        }
        return out.concat(list);
    }

    // ───────────────────────── 样式（跟随主题） ─────────────────────────
    function injectStyle() {
        if (document.getElementById('sbp-style')) return;
        const s = document.createElement('style');
        s.id = 'sbp-style';
        s.textContent = `
        #sbp-overlay{position:fixed;inset:0;z-index:100000;background:var(--sh-overlay,rgba(0,0,0,.4));display:flex;align-items:flex-end;justify-content:center;}
        #sbp-overlay .sbp-sheet{background:var(--solid-pop,var(--sh-bg,#fff));color:var(--sh-text,var(--text-color,#333));width:100%;max-width:560px;height:90%;border-radius:22px 22px 0 0;display:flex;flex-direction:column;overflow:hidden;padding-bottom:env(safe-area-inset-bottom);}
        #sbp-overlay .sbp-top{display:flex;align-items:center;gap:8px;padding:14px 16px 8px;flex:none;}
        #sbp-overlay .sbp-title{font-size:14.5px;font-weight:500;letter-spacing:.08em;}
        #sbp-overlay .sbp-sub{font-size:11px;color:var(--sh-faint,#aaa);margin-top:2px;}
        #sbp-overlay .sbp-x{border:0;background:var(--sh-chip,rgba(128,128,128,.12));color:var(--sh-sub,#888);width:28px;height:28px;border-radius:50%;font-size:17px;line-height:28px;padding:0;cursor:pointer;flex:none;}
        #sbp-overlay .sbp-scroll{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:4px 14px 18px;}
        .sbp-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;align-items:start;}
        .sbp-card{position:relative;border-radius:14px;background:var(--sh-card,rgba(128,128,128,.06));box-shadow:0 0 0 1px var(--sh-line,rgba(128,128,128,.14));overflow:hidden;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .12s ease;}
        .sbp-card:active{transform:scale(.97);}
        .sbp-card.cur{box-shadow:0 0 0 2px var(--sh-ink,#8a8985);}
        .sbp-thumb{position:relative;width:100%;aspect-ratio:${VW}/${CELL_H};background:var(--solid-pop,#fff);overflow:hidden;}
        .sbp-sc{position:absolute;inset:0;overflow-y:auto;overflow-x:hidden;-webkit-overflow-scrolling:touch;overscroll-behavior:contain;scrollbar-width:none;}
        .sbp-sc::-webkit-scrollbar{display:none;}
        .sbp-sizer{position:relative;width:100%;overflow:hidden;}
        .sbp-frame{position:absolute;left:0;top:0;width:${VW}px;height:2000px;border:0;transform-origin:0 0;transform:scale(var(--s,.45));pointer-events:none;background:transparent;opacity:0;transition:opacity .2s;}
        .sbp-frame.on{opacity:1;}
        .sbp-ph{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;color:var(--sh-faint,#aaa);font-size:12px;}
        .sbp-badge{position:absolute;left:6px;top:6px;background:rgba(30,30,30,.72);color:#fff;font-size:10px;line-height:1;padding:3px 6px;border-radius:8px;z-index:2;}
        .sbp-foot{display:flex;align-items:center;gap:4px;padding:2px 4px 2px 10px;min-height:34px;}
        .sbp-name{flex:1;min-width:0;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .sbp-star{flex:none;width:32px;height:30px;border:0;background:transparent!important;padding:0;font-size:17px;line-height:30px;color:var(--sh-faint,#b0b0ac)!important;cursor:pointer;}
        .sbp-star.on{color:var(--sh-ink,#6f6f6c)!important;}
        .sbp-undo{display:flex;align-items:center;justify-content:space-between;gap:8px;background:var(--sh-chip,rgba(128,128,128,.12));border-radius:10px;padding:8px 10px;margin:0 14px 8px;font-size:12px;color:var(--sh-sub,#888);}
        .sbp-undo span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
        .sbp-undo button{flex:none;border:0;background:transparent;color:var(--sh-text,#333);font-size:12px;font-weight:600;padding:2px 6px;cursor:pointer;}
        .sbp-bar{display:flex;align-items:center;gap:6px;padding:0 14px 6px;flex:none;}
        .sbp-chip{flex:none;border:0;border-radius:14px;padding:6px 12px;font-size:12px;line-height:1.2;background:var(--sh-chip,rgba(128,128,128,.12));color:var(--sh-sub,#888);cursor:pointer;}
        .sbp-chip.on{background:var(--sh-ink,#6f6f6c);color:var(--solid-pop,#fff);}
        .sbp-search{flex:1;min-width:70px;box-sizing:border-box;border:1px solid var(--sh-line,rgba(128,128,128,.2));border-radius:14px;padding:6px 12px;font-size:13px;background:var(--sh-field,rgba(128,128,128,.07));color:var(--sh-text,#333);outline:none;}
        .sbp-hint{padding:0 16px 8px;font-size:11px;line-height:1.5;color:var(--sh-faint,#aaa);flex:none;}
        .sbp-tip{font-size:11px;color:var(--sh-faint,#aaa);margin-top:12px;line-height:1.6;text-align:center;}
        `;
        document.head.appendChild(s);
    }

    // ───────────────────────── 弹窗 ─────────────────────────
    function fitScale(th, h) {
        const w = th && th.clientWidth; if (!w) return;
        th.style.setProperty('--s', (w / VW).toFixed(4));
        const sz = th.querySelector('.sbp-sizer'); if (sz) sz.style.height = Math.ceil((h || VH) * w / VW) + 'px';
    }
    function refreshThumbs() {
        if (!overlay || !st.items) return;
        overlay.querySelectorAll('.sbp-card').forEach(c => { const it = st.items[Number(c.dataset.i)]; fitScale(c.querySelector('.sbp-thumb'), it && it._h); });
    }
    function unloadFrame(card) {
        const fr = card.querySelector('.sbp-frame'); if (!fr) return;
        fr.classList.remove('on'); delete fr.dataset.loaded;
        try { fr.removeAttribute('srcdoc'); fr.src = 'about:blank'; } catch (e) { }
        const ph = card.querySelector('.sbp-ph'); if (ph) ph.style.display = '';
    }
    function loadFrame(card) {
        const fr = card.querySelector('.sbp-frame');
        if (!fr || fr.dataset.loaded === '1') return;
        const chat = getChat(), item = st.items && st.items[Number(card.dataset.i)];
        if (!chat || !item) return;
        fr.dataset.loaded = '1';
        const th = card.querySelector('.sbp-thumb');
        fitScale(th, item._h);
        const fit = () => {
            const m = measureFrame(fr); if (!m) return;
            item._h = m.H; if (m.nh) item._nh = m.nh;
            fitScale(th, m.H);      // 格子大小固定，内容多高就让它在格子里面滑动
        };
        const show = () => { fr.classList.add('on'); const ph = card.querySelector('.sbp-ph'); if (ph) ph.style.display = 'none'; };
        fr.addEventListener('load', () => { fit(); show(); setTimeout(fit, 400); setTimeout(fit, 1500); }, { once: true });
        setTimeout(show, 600);
        fr.srcdoc = docFor(item, chat, item._nh).doc;
        live = live.filter(c => c !== card); live.push(card);
        while (live.length > MAX_LIVE) unloadFrame(live.shift());
    }
    function observe() {
        if (io) io.disconnect();
        const root = overlay && overlay.querySelector('.sbp-scroll');
        if (!root) return;
        io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) loadFrame(e.target); }), { root, rootMargin: '400px 0px' });
        root.querySelectorAll('.sbp-card').forEach(c => io.observe(c));
    }

    // 进入列表：画出标题、筛选条、搜索框（只画一次，搜索时只刷新下面的格子，输入框不会失焦）
    function renderGrid() {
        const chat = getChat(); if (!overlay || !chat) return;
        st.view = 'grid'; live = [];
        const sheet = overlay.querySelector('.sbp-sheet');
        sheet.innerHTML = `
            <div class="sbp-top">
                <div style="flex:1;min-width:0;"><div class="sbp-title">状态栏预览室</div><div class="sbp-sub"></div></div>
                <button type="button" class="sbp-x" data-act="close" aria-label="关闭">×</button>
            </div>
            <div class="sbp-hint">点一下卡片即套用到当前聊天。</div>
            <div class="sbp-bar">
                <button type="button" class="sbp-chip" data-act="all">全部</button>
                <button type="button" class="sbp-chip" data-act="fav">★ 最爱</button>
                <input type="text" class="sbp-search" placeholder="搜索状态栏…" value="${attr(st.q)}">
            </div>
            <div class="sbp-undo-slot">${undoHtml()}</div>
            <div class="sbp-scroll"></div>`;
        renderList();
    }
    function setChips() {
        if (!overlay) return;
        const all = overlay.querySelector('[data-act="all"]'), fav = overlay.querySelector('[data-act="fav"]');
        if (all) all.classList.toggle('on', !st.fav);
        if (fav) fav.classList.toggle('on', st.fav);
    }
    function renderList(keepScroll) {
        const chat = getChat(); if (!overlay || !chat) return;
        live = [];
        const prevTop = keepScroll && overlay.querySelector('.sbp-scroll') ? overlay.querySelector('.sbp-scroll').scrollTop : 0;
        st.items = listItems(chat);
        setChips();
        const total = Array.isArray(db.statusBarPresets) ? db.statusBarPresets.length : 0;
        const sub = overlay.querySelector('.sbp-sub');
        if (sub) sub.textContent = ((st.q.trim() || st.fav) ? `找到 ${st.items.length} 个（共 ${total} 个）` : `共 ${total} 个状态栏`) + (currentName(chat) ? ' · 使用中：' + currentName(chat) : '');
        const sc = overlay.querySelector('.sbp-scroll'); if (!sc) return;
        let body;
        if (!st.items.length) {
            body = `<div style="font-size:13px;color:var(--sh-sub,#999);line-height:1.8;padding:30px 6px;text-align:center;">${
                total === 0 ? '还没有状态栏预设。<br>在「状态栏详细设置」里填好提取正则和替换式，点「存」存成预设，这里就会跑出它的样子。'
                : (st.fav ? '还没有收藏的状态栏（点缩图右下角的星星收藏）' : '没有符合的状态栏')}</div>`;
        } else {
            body = `<div class="sbp-grid">${st.items.map((p, i) => `
                <div class="sbp-card${p.inUse ? ' cur' : ''}" data-i="${i}" role="button" tabindex="0" aria-label="套用 ${esc(p.name)}">
                    <div class="sbp-thumb"><div class="sbp-ph">加载中…</div>
                        <div class="sbp-sc"><div class="sbp-sizer"><iframe class="sbp-frame" tabindex="-1" scrolling="no" sandbox="allow-same-origin" title="${esc(p.name)}"></iframe></div></div>
                        ${p.inUse ? '<span class="sbp-badge">使用中</span>' : ''}
                    </div>
                    <div class="sbp-foot"><span class="sbp-name">${esc(p.name)}</span>${p.noFav ? '' : `<button type="button" class="sbp-star${p.favorite ? ' on' : ''}" aria-label="收藏">${p.favorite ? '★' : '☆'}</button>`}</div>
                </div>`).join('')}</div>`;
        }
        sc.innerHTML = body;
        sc.scrollTop = prevTop;
        observe();
    }

    // ───────────────────────── 套用 / 撤销（和美化预览室一样：点卡片即套用，可撤销）─────────────────────────
    const FIELDS = ['promptSuffix', 'regexPattern', 'replacePattern'];
    function currentName(chat) {
        const hit = (Array.isArray(db.statusBarPresets) ? db.statusBarPresets : []).find(p => sameAsChat(chat, p));
        return hit ? (hit.name || '未命名') : '';
    }
    function undoHtml() {
        return st.undo ? `<div class="sbp-undo"><span>已套用「${esc(st.undo.name)}」</span><button type="button" data-act="undo">撤销</button></div>` : '';
    }
    function setUndoBar() {
        const slot = overlay && overlay.querySelector('.sbp-undo-slot'); if (slot) slot.innerHTML = undoHtml();
    }
    function reloadSidebar() { try { if (typeof loadSettingsToSidebar === 'function') loadSettingsToSidebar(); } catch (e) { } }
    function refreshMarks() {
        const chat = getChat(); if (!overlay || !chat) return;
        // 临时的「当前聊天正在用」被换掉了就整体刷新一次，否则只更新「使用中」标记，缩图不闪
        if ((st.items || []).some(x => x.current)) { renderList(true); return; }
        overlay.querySelectorAll('.sbp-card').forEach(card => {
            const it = st.items && st.items[Number(card.dataset.i)]; if (!it) return;
            const on = sameAsChat(chat, it); it.inUse = on;
            card.classList.toggle('cur', on);
            const th = card.querySelector('.sbp-thumb'), b = th.querySelector('.sbp-badge');
            if (on && !b) { const sp = document.createElement('span'); sp.className = 'sbp-badge'; sp.textContent = '使用中'; th.appendChild(sp); }
            else if (!on && b) b.remove();
        });
        const sub = overlay.querySelector('.sbp-sub');
        if (sub) { const total = (db.statusBarPresets || []).length, cur = currentName(chat); sub.textContent = ((st.q.trim() || st.fav) ? `找到 ${st.items.length} 个（共 ${total} 个）` : `共 ${total} 个状态栏`) + (cur ? ' · 使用中：' + cur : ''); }
    }
    async function applyItem(it) {
        const chat = getChat(); if (!chat || !it) return;
        if (it.current || sameAsChat(chat, it)) { if (typeof showToast === 'function') showToast('这个已经在使用中'); return; }
        const sp = chat.statusPanel || (chat.statusPanel = {});
        const snap = { had: !!chat.statusPanel, vals: {} };
        FIELDS.forEach(k => { snap.vals[k] = sp[k]; });
        FIELDS.forEach(k => { sp[k] = it[k] || ''; });
        try { await saveData(); } catch (e) { console.warn(e); }
        reloadSidebar();
        st.undo = { name: it.name, snap };
        if (typeof showToast === 'function') showToast(sp.enabled ? `已套用「${it.name}」` : `已套用「${it.name}」，记得打开角色状态栏的开关`);
        refreshMarks(); setUndoBar();
    }
    async function undoApply() {
        const chat = getChat(); if (!chat || !st.undo) return;
        const sp = chat.statusPanel || (chat.statusPanel = {});
        FIELDS.forEach(k => { if (st.undo.snap.vals[k] === undefined) delete sp[k]; else sp[k] = st.undo.snap.vals[k]; });
        try { await saveData(); } catch (e) { console.warn(e); }
        reloadSidebar();
        if (typeof showToast === 'function') showToast('已撤销，恢复为套用前的状态栏');
        st.undo = null;
        refreshMarks(); setUndoBar();
    }

    function openRoom() {
        const chat = getChat(); if (!chat) { if (typeof showToast === 'function') showToast('请先进入一个私聊'); return; }
        injectStyle(); closeRoom(); st.q = ''; st.fav = false; st.undo = null;
        overlay = document.createElement('div'); overlay.id = 'sbp-overlay';
        overlay.innerHTML = '<div class="sbp-sheet"></div>';
        document.body.appendChild(overlay);
        overlay.addEventListener('click', onOverlayClick);
        renderGrid();
    }
    function closeRoom() {
        if (io) { io.disconnect(); io = null; }
        if (overlay) { overlay.remove(); overlay = null; }
        live = []; st.item = null; st.items = null;
    }
    function onOverlayClick(e) {
        const t = e.target; if (!t.closest) return;
        if (t === overlay) return closeRoom();
        const act = t.closest('[data-act]');
        if (act) {
            const a = act.dataset.act;
            if (a === 'close') return closeRoom();
            if (a === 'all') { st.fav = false; renderList(); return; }
            if (a === 'fav') { st.fav = true; renderList(); return; }
            if (a === 'undo') { undoApply(); return; }
            return;
        }
        const star = t.closest('.sbp-star');
        const card = t.closest('.sbp-card');
        if (!card) return;
        const it = st.items && st.items[Number(card.dataset.i)];
        if (!star) { applyItem(it); return; }          // 点卡片 = 套用到当前聊天
        if (!it || !it.ref) return;
        it.ref.favorite = it.ref.favorite !== true; it.favorite = it.ref.favorite;
        try { saveData(); } catch (err) { }
        if (st.fav) { renderList(); return; }          // 「最爱」里取消收藏要立刻消失
        star.classList.toggle('on', it.favorite); star.textContent = it.favorite ? '★' : '☆';   // 原地更新，不重载缩图
    }
    let searchTimer = null;
    document.addEventListener('input', e => {
        const t = e.target; if (!overlay || !t.classList || !t.classList.contains('sbp-search')) return;
        clearTimeout(searchTimer);
        searchTimer = setTimeout(() => { st.q = t.value; renderList(); }, 250);
    });

    // ───────────────────────── 设置页入口（最上面） ─────────────────────────
    function ensureEntry() {
        const group = document.querySelector('#status-panel-settings-container > .kkt-group');
        if (!group || document.getElementById('status-gallery-entry')) return;
        const row = document.createElement('div');
        // 注意：不能用 fold-panel / fold-head 这组类名——弹层里的样式会把 .fold-panel > .fold-head 整个隐藏
        row.id = 'status-gallery-entry'; row.className = 'kkt-item'; row.setAttribute('role', 'button'); row.tabIndex = 0;
        row.style.cssText = 'cursor:pointer;border-bottom:1px solid var(--sh-line, rgba(128,128,128,.14));';
        row.innerHTML = '<div class="kkt-item-label">状态栏预览室</div><div class="kkt-item-control" style="display:flex;align-items:center;gap:6px;color:var(--sh-sub,#999);font-size:13px;">进入<span style="font-size:18px;line-height:1;opacity:.7;">›</span></div>';
        group.insertBefore(row, group.firstChild);
    }
    // 用捕获阶段监听：「详细设置」按钮自己会 stopPropagation，冒泡阶段收不到
    document.addEventListener('click', e => {
        const t = e.target; if (!t.closest) return;
        if (t.closest('.fc-more[data-target="status-panel-settings-container"]')) { try { ensureEntry(); } catch (err) { } return; }
        if (t.closest('#status-gallery-entry')) { e.stopPropagation(); openRoom(); }
    }, true);
    document.addEventListener('keydown', e => {
        if (e.key === 'Escape' && overlay) { closeRoom(); return; }
        if ((e.key === 'Enter' || e.key === ' ') && e.target && e.target.closest) {
            if (e.target.closest('#status-gallery-entry') || (overlay && e.target.classList && e.target.classList.contains('sbp-card'))) { e.preventDefault(); e.target.click(); }
        }
    });
    window.addEventListener('resize', () => {
        if (!overlay) return;
        refreshThumbs();
    });
    ['loadSettingsToSidebar'].forEach(name => {
        const orig = window[name]; if (typeof orig !== 'function') return;
        window[name] = function () { const r = orig.apply(this, arguments); try { ensureEntry(); } catch (e) { } return r; };
    });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ensureEntry); else setTimeout(ensureEntry, 0);
    document.addEventListener('change', e => { if (e.target && e.target.id === 'setting-status-panel-enabled') ensureEntry(); }, true);
})();
