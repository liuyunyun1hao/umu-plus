// 主屏幕「自由排版」：仍然是 4 列 × 6 行的格子，但图标/小组件可以放在任意空格子里，
// 互相不吸附、不自动补位（中间可以留空）。因为按格子定位，不同设备上不会互相遮挡。
// 数据：db.homeFreeLayout = { enabled:boolean, pos:{ [id]: {c:列(0起), r:行(0起)} } }
(function () {
    'use strict';
    const COLS = 4, ROWS = 6;
    const STYLE_ID = 'home-free-style';
    const ICON_FREE = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 9l-3 3 3 3M9 5l3-3 3 3M15 19l-3 3-3-3M19 9l3 3-3 3M2 12h20M12 2v20"/></svg>';
    const ICON_GRID = '<svg viewBox="0 0 24 24" width="28" height="28" fill="none" stroke="#333" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/></svg>';

    // enabled = “已固定成自定义摆放”。在你第一次拖动图标之前，主屏幕完全保持原来的样子，不做任何改动。
    function cfg() {
        if (!db.homeFreeLayout || typeof db.homeFreeLayout !== 'object' || db.homeFreeLayout.v !== 2) db.homeFreeLayout = { enabled: false, pos: {}, v: 2 };
        if (!db.homeFreeLayout.pos) db.homeFreeLayout.pos = {};
        return db.homeFreeLayout;
    }
    window.isHomeFreeLayout = () => !!(db && db.homeFreeLayout && db.homeFreeLayout.enabled && db.homeFreeLayout.v === 2);

    function css() {
        if (document.getElementById(STYLE_ID)) return;
        const s = document.createElement('style');
        s.id = STYLE_ID;
        s.textContent = `
        .home-grid-layout.free > [data-id]{margin:0;}
        .home-grid-layout.free.edit-mode > [data-id]{outline:1px dashed rgba(120,120,120,.55);outline-offset:-1px;border-radius:12px;}
        .home-free-ghost{border:2px dashed rgba(90,150,255,.8);background:rgba(90,150,255,.12);border-radius:14px;pointer-events:none;box-sizing:border-box;}
        .home-free-dragging{position:fixed !important;z-index:99999 !important;animation:none !important;transform:scale(1.06);opacity:.92;pointer-events:none;outline:1px dashed rgba(120,120,120,.8);border-radius:12px;margin:0 !important;}
        #free-layout-btn.on .icon-img{box-shadow:0 0 0 2px rgba(80,160,255,.8),0 2px 10px rgba(0,0,0,.1) !important;}`;
        document.head.appendChild(s);
    }

    // ---------- 格子工具 ----------
    function spanOf(el) { // 直接读浏览器实际算出来的跨列/跨行（没有对应样式的尺寸类名按 1×1，和原来的格子排版完全一致）
        const cs = getComputedStyle(el);
        const sp = v => { const m = /span\s+(\d+)/.exec(v || ''); return m ? +m[1] : 1; };
        return { h: Math.min(Math.max(sp(cs.gridRowEnd), sp(cs.gridRowStart), 1), ROWS), w: Math.min(Math.max(sp(cs.gridColumnEnd), sp(cs.gridColumnStart), 1), COLS) };
    }
    const newOcc = () => Array.from({ length: ROWS }, () => Array(COLS).fill(false));
    function fits(occ, c, r, w, h) {
        if (c < 0 || r < 0 || c + w > COLS || r + h > ROWS) return false;
        for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) if (occ[r + i][c + j]) return false;
        return true;
    }
    function mark(occ, c, r, w, h) { for (let i = 0; i < h; i++) for (let j = 0; j < w; j++) occ[r + i][c + j] = true; }
    function itemsOf(layout) { return Array.from(layout.children).filter(el => el.hasAttribute && el.hasAttribute('data-id')); }
    function place(el, c, r, ww, hh) {
        const sp = spanOf(el), w = ww || sp.w, h = hh || sp.h;
        el.style.cssText = '';
        el.dataset.gw = w; el.dataset.gh = h;
        el.style.gridColumn = `${c + 1} / span ${w}`;
        el.style.gridRow = `${r + 1} / span ${h}`;
        el.dataset.gc = c; el.dataset.gr = r;
    }
    function occOf(layout, except) {
        const occ = newOcc();
        itemsOf(layout).forEach(el => {
            if (el === except || el.dataset.gc === undefined) return;
            const w = +el.dataset.gw || spanOf(el).w, h = +el.dataset.gh || spanOf(el).h, c = +el.dataset.gc, r = +el.dataset.gr;
            if (fits(occ, c, r, w, h)) mark(occ, c, r, w, h);
        });
        return occ;
    }
    // 各列/行的起点（屏幕坐标），用来把手指位置换算成格子
    function geom(layout) {
        if (!layout || !layout.clientWidth) return null;
        const cs = getComputedStyle(layout), lr = layout.getBoundingClientRect();
        const cols = cs.gridTemplateColumns.split(' ').map(parseFloat).filter(n => isFinite(n));
        let rows = cs.gridTemplateRows.split(' ').map(parseFloat).filter(n => isFinite(n));
        if (cols.length < COLS) return null;
        while (rows.length < ROWS) rows.push(rows[rows.length - 1] || 70);
        const gx = parseFloat(cs.columnGap) || 0, gy = parseFloat(cs.rowGap) || 0;
        let x = lr.left + layout.clientLeft + (parseFloat(cs.paddingLeft) || 0), y = lr.top + layout.clientTop + (parseFloat(cs.paddingTop) || 0) - layout.scrollTop;
        const xs = [], ys = [], xe = [], ye = [];
        for (let i = 0; i < COLS; i++) { xs.push(x); xe.push(x + cols[i]); x += cols[i] + gx; }
        for (let i = 0; i < ROWS; i++) { ys.push(y); ye.push(y + rows[i]); y += rows[i] + gy; }
        return { xs, ys, xe, ye };
    }

    // ---------- 套用到页面 ----------
    function applyLayout(layout) { // 返回放不下、需要挪到下一页的元素
        const c = cfg();
        layout.classList.remove('free');
        itemsOf(layout).forEach(el => { el.style.cssText = ''; delete el.dataset.gc; delete el.dataset.gr; });
        if (!c.enabled || !layout.clientWidth) return { overflow: [], changed: false };
        layout.classList.add('free');
        const occ = newOcc(), unplaced = [], overflow = [];
        let changed = false;
        itemsOf(layout).forEach(el => {
            const id = el.getAttribute('data-id'), p = c.pos[id], sp0 = spanOf(el), w = (p && p.w) || sp0.w, h = (p && p.h) || sp0.h;
            if (p && Number.isInteger(p.c) && Number.isInteger(p.r) && fits(occ, p.c, p.r, w, h)) { mark(occ, p.c, p.r, w, h); place(el, p.c, p.r, w, h); }
            else unplaced.push(el);
        });
        unplaced.forEach(el => {
            const id = el.getAttribute('data-id'), { w, h } = spanOf(el);
            let done = false;
            for (let r = 0; r < ROWS && !done; r++) for (let cc = 0; cc < COLS && !done; cc++) {
                if (fits(occ, cc, r, w, h)) { mark(occ, cc, r, w, h); place(el, cc, r); c.pos[id] = { c: cc, r, w, h }; changed = true; done = true; }
            }
            if (!done) { overflow.push(el); delete c.pos[id]; changed = true; }
        });
        return { overflow, changed };
    }
    function addPage() {
        const swiper = document.getElementById('home-screen-swiper');
        if (!swiper) return null;
        const n = document.querySelectorAll('#home-screen .home-grid-layout').length + 1;
        const page = document.createElement('div');
        page.className = 'home-screen-page';
        page.innerHTML = `<div class="home-grid-layout" id="home-grid-layout-${n}" style="min-height: 500px;"></div>`;
        swiper.appendChild(page);
        const ind = document.querySelector('.page-indicator');
        if (ind) { const d = document.createElement('span'); d.className = 'dot'; ind.appendChild(d); }
        return page.querySelector('.home-grid-layout');
    }
    function pagesFromDom() { // 按 上→下、左→右 排序，这样切回格子排版时顺序合理
        let pages = [];
        document.querySelectorAll('#home-screen .home-grid-layout').forEach(l => {
            const arr = itemsOf(l).map(el => ({ id: el.getAttribute('data-id'), k: (+el.dataset.gr || 0) * 10 + (+el.dataset.gc || 0) }));
            arr.sort((a, b) => a.k - b.k);
            pages.push(arr.map(a => a.id));
        });
        pages = pages.filter(p => p.length > 0);
        return pages.length ? pages : [[]];
    }
    function syncPages() {
        const pages = pagesFromDom();
        db.homeLayoutPages = pages;
        db.homeLayoutOrder = pages.flat();
    }

    window.applyHomeFreeLayout = function () {
        css();
        const c = cfg();
        let changed = false, i = 0;
        while (i < document.querySelectorAll('#home-screen .home-grid-layout').length) {
            const layouts = document.querySelectorAll('#home-screen .home-grid-layout');
            const res = applyLayout(layouts[i]);
            if (res.changed) changed = true;
            if (res.overflow.length) {
                const next = layouts[i + 1] || addPage();
                if (next) res.overflow.forEach(el => { next.appendChild(el); });
            }
            i++;
        }
        if (changed && c.enabled) { try { if (typeof saveData === 'function') saveData(); } catch (e) { } } // 只存格子位置，绝不改动页面顺序
        if (typeof homeSortables !== 'undefined') homeSortables.forEach(s => { try { s.option('disabled', true); } catch (e) { } });
    };

    // 第一次拖动时：把现在“浏览器实际排出来”的每个格子位置/大小原样记下来（视觉上完全没有变化）
    function freezeFromNative() {
        const c = cfg();
        if (c.enabled) return true;
        const layouts = Array.from(document.querySelectorAll('#home-screen .home-grid-layout'));
        const pos = {};
        const nearest = (arr, v) => { let bi = 0, bd = Infinity; arr.forEach((a, i) => { const d = Math.abs(a - v); if (d < bd) { bd = d; bi = i; } }); return bi; };
        for (const l of layouts) {
            const items = itemsOf(l);
            if (!items.length) continue;
            const g = geom(l);
            if (!g) return false;
            for (const el of items) {
                const r = el.getBoundingClientRect();
                const mx = r.width * 0.03, my = r.height * 0.03; // 编辑模式的轻微晃动会让外框略大，缩进一点再量
                const ci = nearest(g.xs, r.left + mx), cj = nearest(g.xe, r.right - mx);
                const ri = nearest(g.ys, r.top + my), rj = nearest(g.ye, r.bottom - my);
                pos[el.getAttribute('data-id')] = { c: ci, r: ri, w: Math.max(1, cj - ci + 1), h: Math.max(1, rj - ri + 1) };
            }
        }
        c.pos = pos; c.enabled = true; c.v = 2;
        window.applyHomeFreeLayout();
        return true;
    }

    // ---------- 拖拽 ----------
    let st = null;
    let suppressClick = false;
    const LONG = 700, MOVE_TOL = 10;
    function pt(e) { const t = (e.touches && e.touches[0]) || (e.changedTouches && e.changedTouches[0]) || e; return { x: t.clientX, y: t.clientY }; }

    function down(e) {
        if (e.type === 'mousedown' && e.button !== 0) return;
        const el = e.target.closest && e.target.closest('.home-grid-layout > [data-id]');
        if (!el) return;
        if (e.target.closest('.delete-widget-btn')) return;
        if (!isHomeEditMode && e.target.closest('[contenteditable]')) return;
        const p = pt(e);
        st = { el, sx: p.x, sy: p.y, active: false, timer: null };
        if (isHomeEditMode) return;
        st.timer = setTimeout(() => {
            if (!st) return;
            enterHomeEditMode();
            if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('heavy');
        }, LONG);
    }

    function startDrag() {
        const el = st.el, r = el.getBoundingClientRect(), sp = spanOf(el);
        st.active = true;
        st.w = sp.w; st.h = sp.h;
        st.pw = r.width; st.ph = r.height;
        st.offX = st.sx - r.left; st.offY = st.sy - r.top;
        st.fromC = +el.dataset.gc; st.fromR = +el.dataset.gr;
        const swiper = document.getElementById('home-screen-swiper');
        if (swiper) swiper.style.scrollSnapType = 'none';
        // 末尾加一个空页，方便拖到新页
        const layouts = document.querySelectorAll('#home-screen .home-grid-layout');
        const last = layouts[layouts.length - 1];
        if (swiper && last && itemsOf(last).length > 0) { const nl = addPage(); if (nl) nl.classList.add('free'); }
        st.origParent = el.parentElement;
        st.origNext = el.nextSibling;
        el.style.cssText = `width:${r.width}px;height:${r.height}px;`;
        el.classList.add('home-free-dragging');
        document.getElementById('home-screen').appendChild(el);
        el.style.left = '0px'; el.style.top = '0px';
        const z = el.getBoundingClientRect();
        st.fixX = z.left; st.fixY = z.top;
        st.ghost = document.createElement('div');
        st.ghost.className = 'home-free-ghost';
        move2(st.sx, st.sy);
        st.lastFlip = 0;
        st.edge = setInterval(() => {
            if (!st || !swiper) return;
            const now = Date.now();
            if (now - st.lastFlip < 800) return;
            const pw = swiper.clientWidth, max = swiper.scrollWidth - pw, x = st.cx;
            if (x < 50 && swiper.scrollLeft > 1) { swiper.scrollTo({ left: Math.max(0, swiper.scrollLeft - pw), behavior: 'smooth' }); st.lastFlip = now; }
            else if (x > window.innerWidth - 50 && swiper.scrollLeft < max - 1) { swiper.scrollTo({ left: Math.min(max, swiper.scrollLeft + pw), behavior: 'smooth' }); st.lastFlip = now; }
        }, 120);
    }

    function findTarget() {
        const left = st.cx - st.offX, top = st.cy - st.offY;
        const layouts = Array.from(document.querySelectorAll('#home-screen .home-grid-layout'));
        let layout = null, best = Infinity;
        layouts.forEach(l => {
            const r = l.getBoundingClientRect();
            const d = st.cx >= r.left && st.cx < r.right ? 0 : Math.min(Math.abs(st.cx - r.left), Math.abs(st.cx - r.right));
            if (d < best) { best = d; layout = l; }
        });
        const g = geom(layout);
        if (!g) return null;
        const nearest = (arr, v) => { let bi = 0, bd = Infinity; arr.forEach((a, i) => { const d = Math.abs(a - v); if (d < bd) { bd = d; bi = i; } }); return bi; };
        const c = Math.min(Math.max(nearest(g.xs, left), 0), COLS - st.w), r = Math.min(Math.max(nearest(g.ys, top), 0), ROWS - st.h);
        const occ = occOf(layout, st.el);
        if (fits(occ, c, r, st.w, st.h)) return { layout, c, r };
        let bp = null, bd = Infinity; // 目标格被占：找最近的空位
        for (let rr = 0; rr <= ROWS - st.h; rr++) for (let cc = 0; cc <= COLS - st.w; cc++) {
            if (!fits(occ, cc, rr, st.w, st.h)) continue;
            const d = (cc - c) * (cc - c) + (rr - r) * (rr - r);
            if (d < bd) { bd = d; bp = { layout, c: cc, r: rr }; }
        }
        return bp;
    }

    function move2(x, y) {
        st.cx = x; st.cy = y;
        st.el.style.left = (x - st.offX - st.fixX) + 'px';
        st.el.style.top = (y - st.offY - st.fixY) + 'px';
        const t = findTarget();
        st.target = t;
        if (t) {
            if (st.ghost.parentElement !== t.layout) t.layout.appendChild(st.ghost);
            st.ghost.style.display = '';
            st.ghost.style.gridColumn = `${t.c + 1} / span ${st.w}`;
            st.ghost.style.gridRow = `${t.r + 1} / span ${st.h}`;
        } else st.ghost.style.display = 'none';
    }

    function move(e) {
        if (!st) return;
        const p = pt(e);
        const dist = Math.hypot(p.x - st.sx, p.y - st.sy);
        if (!st.active) {
            if (!isHomeEditMode) { if (dist > MOVE_TOL) cancel(); return; }
            if (dist < 4) return;
            if (e.cancelable) e.preventDefault();
            if (!freezeFromNative()) { cancel(); return; }
            startDrag();
        }
        if (e.cancelable) e.preventDefault();
        move2(p.x, p.y);
    }

    function cancel() { if (st && st.timer) clearTimeout(st.timer); st = null; }

    async function up() {
        if (!st) return;
        const s = st;
        if (s.timer) clearTimeout(s.timer);
        if (!s.active) { st = null; return; }
        st = null;
        if (s.edge) clearInterval(s.edge);
        suppressClick = true; setTimeout(() => { suppressClick = false; }, 350);
        const el = s.el;
        el.classList.remove('home-free-dragging');
        if (s.ghost && s.ghost.parentElement) s.ghost.remove();
        const t = s.target;
        if (t) { t.layout.appendChild(el); place(el, t.c, t.r, s.w, s.h); }
        else { // 没有合适的空位：放回原处
            if (s.origNext && s.origNext.parentElement === s.origParent) s.origParent.insertBefore(el, s.origNext); else s.origParent.appendChild(el);
            place(el, s.fromC, s.fromR, s.w, s.h);
        }
        const c = cfg();
        document.querySelectorAll('#home-screen .home-grid-layout').forEach(l => {
            itemsOf(l).forEach(x => { if (x.dataset.gc !== undefined) c.pos[x.getAttribute('data-id')] = { c: +x.dataset.gc, r: +x.dataset.gr, w: +x.dataset.gw || 1, h: +x.dataset.gh || 1 }; });
        });
        syncPages();
        if (typeof saveData === 'function') await saveData();
        const swiper = document.getElementById('home-screen-swiper');
        const pageIdx = swiper ? Math.round(swiper.scrollLeft / swiper.clientWidth) : 0;
        setupHomeScreen();
        enterHomeEditMode();
        const sw2 = document.getElementById('home-screen-swiper');
        if (sw2) { sw2.style.scrollBehavior = 'auto'; sw2.scrollLeft = pageIdx * sw2.clientWidth; sw2.style.scrollBehavior = ''; sw2.style.scrollSnapType = ''; updatePageIndicator(Math.min(pageIdx, db.homeLayoutPages.length - 1)); }
    }

    function bind() {
        const hs = document.getElementById('home-screen');
        if (!hs || hs.dataset.freeBound) return;
        hs.dataset.freeBound = '1';
        hs.addEventListener('touchstart', down, { passive: true });
        hs.addEventListener('mousedown', down);
        window.addEventListener('touchmove', move, { passive: false });
        window.addEventListener('mousemove', move);
        window.addEventListener('touchend', up);
        window.addEventListener('touchcancel', () => { if (st && st.active) up(); else cancel(); });
        window.addEventListener('mouseup', up);
        // 主屏幕重新显示时，补排之前因不可见而没排的页
        new MutationObserver(() => {
            if (!window.isHomeFreeLayout() || !hs.classList.contains('active')) return;
            const need = Array.from(hs.querySelectorAll('.home-grid-layout')).some(l => !l.classList.contains('free') && l.clientWidth);
            if (need) window.applyHomeFreeLayout();
        }).observe(hs, { attributes: true, attributeFilter: ['class'] });
        // 拖拽刚结束时吞掉那一下 click，避免误触图标
        hs.addEventListener('click', e => { if (suppressClick) { e.preventDefault(); e.stopPropagation(); } }, true);
    }

    window.setupHomeFreeLayout = function () { css(); cfg(); bind(); };
})();
