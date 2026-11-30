// --- 偷看手机：可编辑主屏幕 (js/modules/peek_home.js) ---
// 功能：自定义图标/名称、壁纸、拖拽排序、多页、小组件
// 数据存放在 character.peekScreenSettings 中：
//   wallpaper      壁纸
//   customIcons    { appId: url }
//   customNames    { appId: name }
//   home           { pages: [[ 'a:messages', 'w:xxx' ]], widgets: { xxx: { type, size, data } } }
(function () {
    const COLS = 4;
    const ROWS = 6;

    const WIDGET_TYPES = {
        clock:    { name: '时钟',   desc: '大号时间与日期',       sizes: ['4x2', '2x2'], defaultSize: '4x2' },
        calendar: { name: '日历',   desc: '今天是几号、星期几',   sizes: ['2x2', '4x2'], defaultSize: '2x2' },
        note:     { name: '便签',   desc: '自己写点什么贴在屏幕上', sizes: ['2x2', '4x2'], defaultSize: '2x2' },
        photo:    { name: '照片',   desc: '放一张喜欢的照片',     sizes: ['2x2', '4x2', '4x4'], defaultSize: '2x2' },
        memo:     { name: '备忘录', desc: '显示 Ta 最新的备忘录', sizes: ['4x2', '2x2'], defaultSize: '4x2' },
        steps:    { name: '步数',   desc: '显示 Ta 今天走了多少步', sizes: ['2x2', '4x2'], defaultSize: '2x2' }
    };

    const NOTE_COLORS = ['#fff6a8', '#ffd6e0', '#cfeeff', '#d9f5d0', '#e6dcff', '#ffffff'];

    let isEditing = false;
    let sortables = [];
    let edgeTimer = null;
    let dragX = 0;
    let lastFlip = 0;
    let lastDragTime = 0;
    let holdOrDrag = false; // 本次按压是否为长按/拖拽（只有这种情况才吞掉随后的 click）
    let clockTimer = null;

    // ---------- 基础工具 ----------
    const esc = (s) => String(s == null ? '' : s)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');

    function getChar() {
        return (db.characters || []).find(c => c.id === currentChatId);
    }

    function getSettings() {
        const ch = getChar();
        if (!ch) return null;
        if (!ch.peekScreenSettings) ch.peekScreenSettings = {};
        return ch.peekScreenSettings;
    }

    function parseSize(size) {
        const m = /^(\d+)x(\d+)$/.exec(size || '');
        if (!m) return [2, 2];
        return [Math.min(COLS, +m[1]), Math.min(ROWS, +m[2])];
    }

    function dimsOf(home, id) {
        if (id.startsWith('a:')) return [1, 1];
        const w = home.widgets[id.slice(2)];
        return w ? parseSize(w.size) : [1, 1];
    }

    function newWidgetId() {
        return 'w' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    }

    // ---------- 布局数据 ----------
    function ensureHome(settings) {
        const appIds = Object.keys(peekScreenApps);
        let home = settings.home;

        if (!home || !Array.isArray(home.pages) || typeof home.widgets !== 'object' || !home.widgets) {
            const wid = newWidgetId();
            home = {
                widgets: { [wid]: { type: 'clock', size: '4x2', data: {} } },
                pages: [['w:' + wid].concat(appIds.map(id => 'a:' + id))]
            };
            settings.home = home;
        }

        // 市场小组件：模板被删除就移除；尺寸跟随模板
        Object.keys(home.widgets).forEach(wid => {
            const w = home.widgets[wid];
            if (!w || typeof w !== 'object') { delete home.widgets[wid]; return; }
            if (w.type === 'market') {
                const tpl = getTemplate(w.data && w.data.templateId);
                if (!tpl) delete home.widgets[wid];
                else w.size = tpl.size || w.size;
            }
        });

        // 清理失效条目 & 去重
        const seen = new Set();
        home.pages = home.pages.map(page => (page || []).filter(id => {
            if (typeof id !== 'string' || seen.has(id)) return false;
            if (id.startsWith('a:')) {
                if (!peekScreenApps[id.slice(2)]) return false;
            } else if (id.startsWith('w:')) {
                if (!home.widgets[id.slice(2)]) return false;
            } else {
                return false;
            }
            seen.add(id);
            return true;
        }));

        // 新增的应用（例如后加的钱包）补到末尾
        const missing = appIds.map(id => 'a:' + id).filter(id => !seen.has(id));
        if (missing.length) {
            if (!home.pages.length) home.pages.push([]);
            home.pages[home.pages.length - 1].push(...missing);
        }

        // 清理没被引用的小组件数据
        Object.keys(home.widgets).forEach(wid => {
            if (!seen.has('w:' + wid)) delete home.widgets[wid];
        });

        repack(home);
        return home;
    }

    function findSpot(grid, cols, rows) {
        for (let r = 0; r <= ROWS - rows; r++) {
            for (let c = 0; c <= COLS - cols; c++) {
                let ok = true;
                for (let i = 0; i < rows && ok; i++) {
                    for (let j = 0; j < cols; j++) {
                        if (grid[r + i][c + j]) { ok = false; break; }
                    }
                }
                if (ok) return [r, c];
            }
        }
        return null;
    }

    // 按页放置，放不下的顺延到下一页；空页会被丢弃
    function repack(home) {
        const src = home.pages.map(p => p.slice());
        const out = [];
        let carry = [];
        let i = 0;
        while (i < src.length || carry.length) {
            const items = carry.concat(i < src.length ? src[i] : []);
            carry = [];
            i++;
            if (!items.length) continue;
            const grid = Array.from({ length: ROWS }, () => Array(COLS).fill(false));
            const placed = [];
            items.forEach(id => {
                const [c, r] = dimsOf(home, id);
                const pos = findSpot(grid, c, r);
                if (pos) {
                    for (let a = 0; a < r; a++) for (let b = 0; b < c; b++) grid[pos[0] + a][pos[1] + b] = true;
                    placed.push(id);
                } else {
                    carry.push(id);
                }
            });
            if (placed.length) out.push(placed);
            else if (carry.length) { out.push(carry.splice(0, 1)); } // 理论上不会发生，防止死循环
        }
        if (!out.length) out.push([]);
        home.pages = out;
    }

    async function persist() {
        try { await saveData(); } catch (e) { console.error('保存偷看手机布局失败', e); }
    }

    // ---------- 主屏幕「小组件市场」里的自定义小组件 ----------
    function getTemplate(id) {
        return (db.widgetTemplates || []).find(t => t && t.id === id);
    }

    function marketDomId(wid) { return 'pk' + wid; } // 只含字母数字，模板 JS 里 function xxx_{{id}} 也合法

    function fillTemplate(str, domId, vars) {
        let out = String(str || '').replace(/{{id}}/g, domId);
        Object.keys(vars).forEach(k => {
            out = out.replace(new RegExp('{{' + k.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '}}', 'g'), () => vars[k]);
        });
        return out;
    }

    function marketVars(widget) {
        const tpl = getTemplate(widget.data && widget.data.templateId);
        return Object.assign({}, tpl ? tpl.defaultVars : {}, (widget.data && widget.data.vars) || {});
    }

    function renderMarketWidget(wid, widget) {
        const tpl = getTemplate(widget.data && widget.data.templateId);
        if (!tpl) return '<div class="pw-placeholder" style="padding:10px">模板已被删除</div>';
        const domId = marketDomId(wid);
        const vars = marketVars(widget);
        // 样式：每个实例独立注入，选择器用实例自己的 id，避免和主屏幕同模板的小组件冲突
        const styleId = 'peek-wstyle-' + wid;
        let style = document.getElementById(styleId);
        if (!style) {
            style = document.createElement('style');
            style.id = styleId;
            style.className = 'peek-widget-style';
            document.head.appendChild(style);
        }
        style.textContent = fillTemplate(tpl.css, domId, vars);
        // 编辑改为通过弹窗，去掉模板里的 contenteditable，避免改了不保存
        return fillTemplate(tpl.html, domId, vars).replace(/\scontenteditable(=("[^"]*"|'[^']*'|[^\s>]*))?/gi, '');
    }

    // 模板 JS 里用到的定时器统一登记，重新渲染时清掉，避免越积越多
    const widgetTimers = [];
    window.__peekWidgetSetInterval = function (fn, ms) { const h = setInterval(fn, ms); widgetTimers.push(['i', h]); return h; };
    window.__peekWidgetSetTimeout = function (fn, ms) { const h = setTimeout(fn, ms); widgetTimers.push(['t', h]); return h; };

    function clearWidgetRuntime() {
        widgetTimers.splice(0).forEach(([k, h]) => (k === 'i' ? clearInterval(h) : clearTimeout(h)));
        document.querySelectorAll('.peek-widget-script').forEach(el => el.remove());
    }

    function runMarketScripts(home) {
        Object.keys(home.widgets).forEach(wid => {
            const w = home.widgets[wid];
            if (w.type !== 'market') return;
            const tpl = getTemplate(w.data && w.data.templateId);
            if (!tpl || !tpl.js || !tpl.js.trim()) return;
            try {
                const el = document.createElement('script');
                el.className = 'peek-widget-script';
                el.textContent = `(function(setInterval, setTimeout){\n${fillTemplate(tpl.js, marketDomId(wid), marketVars(w))}\n})(window.__peekWidgetSetInterval, window.__peekWidgetSetTimeout);`;
                document.body.appendChild(el);
            } catch (e) { console.error('偷看手机小组件脚本出错', e); }
        });
    }

    function cleanupWidgetStyles(home) {
        document.querySelectorAll('.peek-widget-style').forEach(el => {
            const wid = el.id.replace('peek-wstyle-', '');
            if (!home.widgets[wid]) el.remove();
        });
    }

    // ---------- 小组件内容 ----------
    function getPeekData(key) {
        const ch = getChar();
        return ch && ch.peekData ? ch.peekData[key] : null;
    }

    function renderWidgetBody(type, widget) {
        const data = widget.data || {};
        const size = widget.size;
        switch (type) {
            case 'market':
                return renderMarketWidget(widget.__wid, widget);
            case 'clock': {
                const now = new Date();
                const pad2 = n => String(n).padStart(2, '0');
                return `<div class="pw-clock">
                    <div class="pw-clock-time" data-clock="time">${pad2(now.getHours())}:${pad2(now.getMinutes())}</div>
                    <div class="pw-clock-date" data-clock="date">${now.getFullYear()}年${pad2(now.getMonth() + 1)}月${pad2(now.getDate())}日</div>
                </div>`;
            }
            case 'calendar': {
                const now = new Date();
                const week = ['星期日', '星期一', '星期二', '星期三', '星期四', '星期五', '星期六'][now.getDay()];
                return `<div class="pw-calendar">
                    <div class="pw-cal-top">${now.getMonth() + 1}月 · ${week}</div>
                    <div class="pw-cal-day">${now.getDate()}</div>
                </div>`;
            }
            case 'note': {
                const color = data.color || NOTE_COLORS[0];
                const text = data.text ? esc(data.text).replace(/\n/g, '<br>') : '<span class="pw-placeholder">点一下写点什么…</span>';
                return `<div class="pw-note" style="background:${esc(color)}">${text}</div>`;
            }
            case 'photo': {
                if (data.src) {
                    return `<div class="pw-photo" style="background-image:url('${esc(data.src)}')"></div>`;
                }
                return `<div class="pw-photo pw-photo-empty"><span>＋</span><small>点击添加照片</small></div>`;
            }
            case 'memo': {
                const memos = (getPeekData('memos') || {}).memos || [];
                const open = memos.filter(m => !m.locked);
                const lockedCount = memos.filter(m => m.locked).length;
                if (!open.length && !lockedCount) {
                    return `<div class="pw-memo"><div class="pw-memo-head">备忘录</div><div class="pw-placeholder">还没有内容，点击生成</div></div>`;
                }
                const latest = open[0];
                const lines = latest ? (latest.content || '').split('\n').filter(Boolean).slice(0, size === '2x2' ? 2 : 3) : [];
                return `<div class="pw-memo">
                    <div class="pw-memo-head">备忘录${lockedCount ? `<span class="pw-memo-lock">🔒 ${lockedCount}</span>` : ''}</div>
                    ${latest ? `<div class="pw-memo-title">${esc(latest.title)}</div><div class="pw-memo-text">${lines.map(esc).join('<br>')}</div>` : '<div class="pw-placeholder">只有加密备忘录</div>'}
                </div>`;
            }
            case 'steps': {
                const s = getPeekData('steps');
                const steps = s && s.currentSteps != null ? Number(s.currentSteps) : null;
                const pct = steps ? Math.min(100, Math.round(steps / 10000 * 100)) : 0;
                return `<div class="pw-steps">
                    <div class="pw-steps-head">今日步数</div>
                    <div class="pw-steps-num">${steps != null ? steps.toLocaleString() : '--'}</div>
                    <div class="pw-steps-bar"><i style="width:${pct}%"></i></div>
                    <div class="pw-steps-goal">目标 10,000</div>
                </div>`;
            }
        }
        return '';
    }

    function refreshWidgets() {
        const settings = getSettings();
        const swiper = document.getElementById('peek-home-swiper');
        if (!settings || !settings.home || !swiper) return;
        swiper.querySelectorAll('.peek-widget').forEach(el => {
            const w = settings.home.widgets[el.dataset.wid];
            if (w && w.type !== 'market') { w.__wid = el.dataset.wid; el.querySelector('.pw-body').innerHTML = renderWidgetBody(w.type, w); }
        });
    }

    function tickClocks() {
        const now = new Date();
        const pad2 = n => String(n).padStart(2, '0');
        const t = `${pad2(now.getHours())}:${pad2(now.getMinutes())}`;
        const d = `${now.getFullYear()}年${pad2(now.getMonth() + 1)}月${pad2(now.getDate())}日`;
        document.querySelectorAll('#peek-home-swiper [data-clock="time"]').forEach(el => el.textContent = t);
        document.querySelectorAll('#peek-home-swiper [data-clock="date"]').forEach(el => el.textContent = d);
    }

    // ---------- 渲染 ----------
    function appItemHtml(id, settings) {
        const appId = id.slice(2);
        const app = peekScreenApps[appId];
        const icon = (settings.customIcons && settings.customIcons[appId]) || app.url;
        const name = (settings.customNames && settings.customNames[appId]) || app.name;
        return `<a href="#" class="app-icon peek-home-item" data-id="${id}" data-peek-app-id="${esc(appId)}">
            <img src="${esc(icon)}" alt="${esc(name)}" class="icon-img">
            <span class="app-name">${esc(name)}</span>
        </a>`;
    }

    function widgetItemHtml(id, home) {
        const wid = id.slice(2);
        const w = home.widgets[wid];
        const [c, r] = parseSize(w.size);
        w.__wid = wid;
        return `<div class="peek-widget peek-home-item pw-${w.type} pw-s-${w.size}" data-id="${id}" data-wid="${wid}" style="grid-column: span ${c}; grid-row: span ${r};">
            <button class="pw-del" type="button" aria-label="删除">×</button>
            <div class="pw-body">${renderWidgetBody(w.type, w)}</div>
        </div>`;
    }

    function renderHome(keepPage) {
        const screen = document.getElementById('peek-screen');
        const content = screen && screen.querySelector('main.content');
        const settings = getSettings();
        if (!screen || !content || !settings) return;

        const home = ensureHome(settings);

        screen.classList.add('peek-home-mode');
        screen.style.backgroundImage = `url(${settings.wallpaper || db.wallpaper})`;
        screen.style.backgroundSize = 'cover';
        screen.style.backgroundPosition = 'center';

        clearWidgetRuntime();
        cleanupWidgetStyles(home);

        const pages = home.pages.slice();
        if (isEditing) pages.push([]); // 编辑模式下多给一页空白，方便拖到新页

        const pagesHtml = pages.map((page, idx) => `
            <div class="peek-home-page">
                <div class="peek-home-grid${isEditing ? ' edit-mode' : ''}" data-page="${idx}">
                    ${page.map(id => id.startsWith('a:') ? appItemHtml(id, settings) : widgetItemHtml(id, home)).join('')}
                </div>
            </div>`).join('');

        content.innerHTML = `
            <div class="peek-home-swiper" id="peek-home-swiper">${pagesHtml}</div>
            <div class="peek-home-indicator" id="peek-home-indicator">${pages.map(() => '<span class="dot"></span>').join('')}</div>
        `;

        const swiper = content.querySelector('#peek-home-swiper');
        const target = Math.max(0, Math.min(keepPage || 0, pages.length - 1));
        if (target > 0) {
            swiper.style.scrollBehavior = 'auto';
            swiper.scrollLeft = swiper.clientWidth * target;
            swiper.style.scrollBehavior = '';
        }
        const updateDots = () => {
            const w = swiper.clientWidth || 1;
            const idx = Math.round(swiper.scrollLeft / w);
            content.querySelectorAll('#peek-home-indicator .dot').forEach((d, i) => d.classList.toggle('active', i === idx));
        };
        swiper.addEventListener('scroll', updateDots, { passive: true });
        updateDots();
        requestAnimationFrame(() => {
            if (target > 0) { swiper.scrollLeft = swiper.clientWidth * target; }
            updateDots();
        });

        bindItemEvents(swiper);
        initSortables(swiper);
        updateEditUi();
        runMarketScripts(home);

        if (clockTimer) clearInterval(clockTimer);
        clockTimer = setInterval(tickClocks, 15000);
    }

    function currentPageIndex() {
        const swiper = document.getElementById('peek-home-swiper');
        if (!swiper) return 0;
        return Math.round(swiper.scrollLeft / (swiper.clientWidth || 1));
    }

    // ---------- 事件 ----------
    function bindItemEvents(swiper) {
        // 禁止长按选中文字/图片、弹出系统工具栏或右键菜单
        ['contextmenu', 'selectstart', 'dragstart'].forEach(evt => {
            swiper.addEventListener(evt, (e) => {
                if (e.target.closest('[contenteditable], input, textarea')) return;
                e.preventDefault();
            });
        });
        swiper.addEventListener('click', (e) => {
            if (Date.now() - lastDragTime < 350) { e.preventDefault(); return; }

            const del = e.target.closest('.pw-del');
            if (del) {
                e.preventDefault();
                e.stopPropagation();
                const wid = del.closest('.peek-widget').dataset.wid;
                removeWidget(wid);
                return;
            }

            const item = e.target.closest('.peek-home-item');
            if (!item) return;
            e.preventDefault();

            if (item.classList.contains('app-icon')) {
                const appId = item.dataset.peekAppId;
                if (isEditing) {
                    openIconSheet(appId);
                } else if (typeof isBatchMode !== 'undefined' && isBatchMode) {
                    if (selectedApps.has(appId)) {
                        selectedApps.delete(appId);
                        item.classList.remove('selected');
                    } else {
                        if (selectedApps.size >= 4) { showToast('最多只能选择4个应用'); return; }
                        selectedApps.add(appId);
                        item.classList.add('selected');
                    }
                    updateBatchCount();
                } else {
                    generateAndRenderPeekContent(appId);
                }
                return;
            }

            // 小组件
            const settings = getSettings();
            const wid = item.dataset.wid;
            const w = settings.home.widgets[wid];
            if (!w) return;
            if (w.type === 'market') {
                const varEl = e.target.closest('[data-widget-var]');
                if (isEditing || varEl) openWidgetSheet(wid, varEl ? varEl.getAttribute('data-widget-var') : null);
                return;
            }
            if (isEditing || w.type === 'note' || w.type === 'photo') {
                openWidgetSheet(wid);
            } else if (w.type === 'memo') {
                generateAndRenderPeekContent('memos');
            } else if (w.type === 'steps') {
                generateAndRenderPeekContent('steps');
            }
        });
    }

    function initSortables(swiper) {
        sortables.forEach(s => { try { s.destroy(); } catch (e) { /* ignore */ } });
        sortables = [];
        if (typeof Sortable === 'undefined') return;

        const trackDrag = (e) => {
            dragX = e.clientX || (e.touches && e.touches[0] && e.touches[0].clientX) || 0;
        };

        swiper.querySelectorAll('.peek-home-grid').forEach(grid => {
            sortables.push(new Sortable(grid, {
                group: 'peek-home',
                animation: 150,
                draggable: '.peek-home-item',
                filter: '.pw-del',
                preventOnFilter: false,
                ghostClass: 'sortable-ghost',
                dragClass: 'sortable-drag',
                delay: isEditing ? 0 : 500,
                delayOnTouchOnly: false,
                forceFallback: true,
                fallbackOnBody: true,
                scroll: false,
                onChoose: () => {
                    holdOrDrag = true;
                    if (!isEditing) {
                        enterEdit();
                        if (typeof triggerHapticFeedback === 'function') triggerHapticFeedback('heavy');
                    }
                },
                onStart: () => {
                    holdOrDrag = true;
                    swiper.style.scrollSnapType = 'none';
                    window.addEventListener('mousemove', trackDrag);
                    window.addEventListener('touchmove', trackDrag);
                    if (edgeTimer) clearInterval(edgeTimer);
                    edgeTimer = setInterval(() => {
                        const now = Date.now();
                        if (now - lastFlip < 700) return;
                        const rect = swiper.getBoundingClientRect();
                        const pageW = swiper.clientWidth;
                        const maxScroll = swiper.scrollWidth - pageW;
                        const edge = 50;
                        if (dragX > 0 && dragX < rect.left + edge && swiper.scrollLeft > 0) {
                            swiper.scrollTo({ left: Math.max(0, swiper.scrollLeft - pageW), behavior: 'smooth' });
                            lastFlip = now;
                        } else if (dragX > rect.right - edge && swiper.scrollLeft < maxScroll - 1) {
                            swiper.scrollTo({ left: Math.min(maxScroll, swiper.scrollLeft + pageW), behavior: 'smooth' });
                            lastFlip = now;
                        }
                    }, 100);
                },
                onUnchoose: () => {
                    if (holdOrDrag) lastDragTime = Date.now();
                    holdOrDrag = false;
                },
                onEnd: async () => {
                    lastDragTime = Date.now();
                    holdOrDrag = false;
                    window.removeEventListener('mousemove', trackDrag);
                    window.removeEventListener('touchmove', trackDrag);
                    if (edgeTimer) { clearInterval(edgeTimer); edgeTimer = null; }
                    dragX = 0;
                    swiper.style.scrollSnapType = '';

                    const settings = getSettings();
                    if (!settings || !settings.home) return;
                    const pageNow = currentPageIndex();
                    const newPages = [];
                    swiper.querySelectorAll('.peek-home-grid').forEach(g => {
                        newPages.push(Array.from(g.querySelectorAll('.peek-home-item')).map(el => el.dataset.id));
                    });
                    settings.home.pages = newPages;
                    repack(settings.home);
                    await persist();
                    renderHome(Math.min(pageNow, settings.home.pages.length));
                }
            }));
        });
    }

    // ---------- 编辑模式 ----------
    function ensureEditBar() {
        const screen = document.getElementById('peek-screen');
        if (!screen) return null;
        let bar = document.getElementById('peek-edit-bar');
        if (!bar) {
            bar = document.createElement('div');
            bar.id = 'peek-edit-bar';
            bar.innerHTML = `
                <button type="button" data-act="widget">小组件</button>
                <button type="button" data-act="wallpaper">壁纸</button>
                <button type="button" data-act="icons">图标</button>
                <button type="button" data-act="done" class="primary">完成</button>
            `;
            bar.addEventListener('click', (e) => {
                const btn = e.target.closest('button[data-act]');
                if (!btn) return;
                const act = btn.dataset.act;
                if (act === 'widget') openWidgetPicker();
                else if (act === 'wallpaper') openWallpaperSheet();
                else if (act === 'icons') openIconSheet();
                else if (act === 'done') exitEdit();
            });
            screen.appendChild(bar);
        }
        return bar;
    }

    function updateEditUi() {
        const screen = document.getElementById('peek-screen');
        if (!screen) return;
        screen.classList.toggle('peek-editing', isEditing);
        const bar = ensureEditBar();
        if (bar) bar.style.display = isEditing ? 'flex' : 'none';
        const editBtn = document.getElementById('peek-edit-btn');
        if (editBtn) editBtn.style.display = isEditing ? 'none' : '';
        const batchBtn = document.getElementById('peek-batch-btn');
        if (batchBtn) {
            if (isEditing) batchBtn.style.display = 'none';
            else if (!(typeof isBatchMode !== 'undefined' && isBatchMode)) batchBtn.style.display = 'block';
        }
    }

    function enterEdit() {
        if (isEditing) return;
        if (typeof isBatchMode !== 'undefined' && isBatchMode && typeof exitBatchMode === 'function') exitBatchMode();
        isEditing = true;
        const page = currentPageIndex();
        renderHome(page);
    }

    function exitEdit() {
        if (!isEditing) return;
        isEditing = false;
        renderHome(currentPageIndex());
    }

    async function removeWidget(wid) {
        const settings = getSettings();
        const home = settings.home;
        home.pages = home.pages.map(p => p.filter(id => id !== 'w:' + wid));
        delete home.widgets[wid];
        repack(home);
        await persist();
        renderHome(currentPageIndex());
    }

    async function addWidget(type) {
        const settings = getSettings();
        const home = ensureHome(settings);
        const def = WIDGET_TYPES[type];
        const wid = newWidgetId();
        home.widgets[wid] = { type, size: def.defaultSize, data: type === 'note' ? { color: NOTE_COLORS[0], text: '' } : {} };
        const page = Math.min(currentPageIndex(), home.pages.length - 1);
        home.pages[page].push('w:' + wid);
        repack(home);
        await persist();
        const newPage = Math.max(0, home.pages.findIndex(p => p.includes('w:' + wid)));
        renderHome(newPage);
        showToast(`已添加「${def.name}」小组件`);
    }

    async function addMarketWidget(templateId) {
        const tpl = getTemplate(templateId);
        if (!tpl) return;
        const settings = getSettings();
        const home = ensureHome(settings);
        const wid = newWidgetId();
        home.widgets[wid] = {
            type: 'market',
            size: tpl.size || '2x2',
            data: { templateId, vars: Object.assign({}, tpl.defaultVars || {}) }
        };
        const page = Math.min(currentPageIndex(), home.pages.length - 1);
        home.pages[page].push('w:' + wid);
        repack(home);
        await persist();
        renderHome(Math.max(0, home.pages.findIndex(p => p.includes('w:' + wid))));
        showToast(`已添加「${tpl.name || '小组件'}」`);
    }

    // ---------- 弹窗通用 ----------
    function openSheet(title, bodyHtml, opts = {}) {
        const screen = document.getElementById('peek-screen');
        const overlay = document.createElement('div');
        overlay.className = 'modal-overlay visible peek-home-overlay';
        overlay.innerHTML = `
            <div class="modal-window peek-home-sheet">
                <h3>${esc(title)}</h3>
                <div class="peek-home-sheet-body">${bodyHtml}</div>
                <div class="peek-home-sheet-footer">
                    ${opts.extraFooter || ''}
                    <button type="button" class="btn btn-neutral" data-sheet="cancel">${opts.hideSave ? '关闭' : '取消'}</button>
                    ${opts.hideSave ? '' : '<button type="button" class="btn btn-primary" data-sheet="save">保存</button>'}
                </div>
            </div>`;
        (screen || document.body).appendChild(overlay);

        const close = () => overlay.remove();
        overlay.addEventListener('click', (e) => { if (e.target === overlay) close(); });
        overlay.querySelector('[data-sheet="cancel"]').addEventListener('click', close);
        const saveBtn = overlay.querySelector('[data-sheet="save"]');
        if (saveBtn && opts.onSave) {
            saveBtn.addEventListener('click', async () => {
                const ok = await opts.onSave(overlay);
                if (ok !== false) close();
            });
        }
        return { overlay, close };
    }

    async function fileToDataUrl(file, opts) {
        return compressImage(file, opts);
    }

    // ---------- 壁纸 ----------
    function openWallpaperSheet() {
        const settings = getSettings();
        if (!settings) return;
        let pending = settings.wallpaper || '';
        let reset = false;

        const { overlay } = openSheet('偷看手机壁纸', `
            <div class="pw-wall-preview" id="pw-wall-preview"></div>
            <div class="pw-row">
                <label class="btn btn-secondary pw-upload">选择图片<input type="file" accept="image/*" hidden id="pw-wall-file"></label>
                <button type="button" class="btn btn-neutral" id="pw-wall-reset">恢复默认</button>
            </div>
            <input type="url" class="pw-input" id="pw-wall-url" placeholder="或粘贴图片链接 (URL)">
            <p class="pw-tip">壁纸只对当前角色的手机生效；“恢复默认”会跟随主屏幕壁纸。</p>
        `, {
            onSave: async () => {
                if (reset) delete settings.wallpaper;
                else if (pending) settings.wallpaper = pending;
                await persist();
                renderHome(currentPageIndex());
                showToast('壁纸已更新');
            }
        });

        const preview = overlay.querySelector('#pw-wall-preview');
        const setPreview = (url) => { preview.style.backgroundImage = `url("${url || db.wallpaper}")`; };
        setPreview(pending);

        overlay.querySelector('#pw-wall-file').addEventListener('change', async (e) => {
            const file = e.target.files[0];
            if (!file) return;
            try {
                pending = await fileToDataUrl(file, { quality: 0.8, maxWidth: 1080, maxHeight: 1920 });
                reset = false;
                overlay.querySelector('#pw-wall-url').value = '';
                setPreview(pending);
            } catch (err) { showToast('图片处理失败，请重试'); }
        });
        overlay.querySelector('#pw-wall-url').addEventListener('input', (e) => {
            const url = e.target.value.trim();
            if (url) { pending = url; reset = false; setPreview(url); }
        });
        overlay.querySelector('#pw-wall-reset').addEventListener('click', () => {
            pending = ''; reset = true;
            overlay.querySelector('#pw-wall-url').value = '';
            setPreview('');
        });
    }

    // ---------- 图标 / 名称 ----------
    function openIconSheet(focusAppId) {
        const settings = getSettings();
        if (!settings) return;
        const pendingIcons = Object.assign({}, settings.customIcons || {});
        const pendingNames = Object.assign({}, settings.customNames || {});

        const rows = Object.keys(peekScreenApps).map(id => {
            const app = peekScreenApps[id];
            return `<div class="pw-icon-row" data-app="${esc(id)}">
                <img class="pw-icon-preview" src="${esc(pendingIcons[id] || app.url)}">
                <div class="pw-icon-fields">
                    <input type="text" class="pw-input pw-name" maxlength="8" placeholder="${esc(app.name)}" value="${esc(pendingNames[id] || '')}">
                    <input type="url" class="pw-input pw-url" placeholder="图标链接 (URL)" value="${pendingIcons[id] && !pendingIcons[id].startsWith('data:') ? esc(pendingIcons[id]) : ''}">
                </div>
                <div class="pw-icon-actions">
                    <label class="pw-mini-btn">上传<input type="file" accept="image/*" hidden class="pw-file"></label>
                    <button type="button" class="pw-mini-btn pw-reset">重置</button>
                </div>
            </div>`;
        }).join('');

        const { overlay } = openSheet('自定义图标与名称', `<div class="pw-icon-list">${rows}</div>`, {
            onSave: async () => {
                const icons = {}, names = {};
                Object.keys(peekScreenApps).forEach(id => {
                    if (pendingIcons[id]) icons[id] = pendingIcons[id];
                    if (pendingNames[id]) names[id] = pendingNames[id];
                });
                settings.customIcons = icons;
                settings.customNames = names;
                await persist();
                renderHome(currentPageIndex());
                showToast('图标已保存');
            }
        });

        overlay.querySelectorAll('.pw-icon-row').forEach(row => {
            const id = row.dataset.app;
            const preview = row.querySelector('.pw-icon-preview');
            row.querySelector('.pw-name').addEventListener('input', (e) => {
                const v = e.target.value.trim();
                if (v) pendingNames[id] = v; else delete pendingNames[id];
            });
            row.querySelector('.pw-url').addEventListener('input', (e) => {
                const v = e.target.value.trim();
                if (v) { pendingIcons[id] = v; preview.src = v; }
            });
            row.querySelector('.pw-file').addEventListener('change', async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                try {
                    const url = await fileToDataUrl(file, { quality: 0.85, maxWidth: 200, maxHeight: 200 });
                    pendingIcons[id] = url;
                    preview.src = url;
                    row.querySelector('.pw-url').value = '';
                } catch (err) { showToast('图片处理失败，请重试'); }
            });
            row.querySelector('.pw-reset').addEventListener('click', () => {
                delete pendingIcons[id];
                delete pendingNames[id];
                preview.src = peekScreenApps[id].url;
                row.querySelector('.pw-url').value = '';
                row.querySelector('.pw-name').value = '';
            });
        });

        if (focusAppId) {
            const target = overlay.querySelector(`.pw-icon-row[data-app="${CSS.escape(focusAppId)}"]`);
            if (target) {
                target.classList.add('focus');
                setTimeout(() => target.scrollIntoView({ block: 'center' }), 50);
            }
        }
    }

    // ---------- 小组件 ----------
    function openWidgetPicker() {
        const cards = Object.keys(WIDGET_TYPES).map(type => {
            const def = WIDGET_TYPES[type];
            return `<button type="button" class="pw-pick" data-type="${type}">
                <b>${def.name}</b><small>${def.desc}</small>
            </button>`;
        }).join('');
        const templates = (db.widgetTemplates || []).filter(t => t && t.id && typeof t.html === 'string');
        const myCards = templates.map(t => `<button type="button" class="pw-pick" data-tpl="${esc(t.id)}">
                <b>${esc(t.name || t.id)}</b><small>${esc(t.size || '')}</small>
            </button>`).join('');
        const { overlay, close } = openSheet('添加小组件', `
            <div class="pw-label" style="margin-top:0">Ta 的手机专属</div>
            <div class="pw-pick-grid">${cards}</div>
            <div class="pw-label">我的小组件（主屏幕「小组件」里的）</div>
            ${myCards ? `<div class="pw-pick-grid">${myCards}</div>` : '<p class="pw-tip">还没有可用的，先去主屏幕的「小组件」app 里添加或导入吧。</p>'}
        `, { hideSave: true });
        overlay.querySelectorAll('.pw-pick[data-type]').forEach(btn => {
            btn.addEventListener('click', () => { close(); addWidget(btn.dataset.type); });
        });
        overlay.querySelectorAll('.pw-pick[data-tpl]').forEach(btn => {
            btn.addEventListener('click', () => { close(); addMarketWidget(btn.dataset.tpl); });
        });
    }

    function openMarketSheet(wid, focusKey) {
        const settings = getSettings();
        const w = settings.home.widgets[wid];
        const tpl = getTemplate(w.data && w.data.templateId);
        if (!tpl) return;
        const vars = marketVars(w);
        const keys = Object.keys(vars);
        const imageKeys = new Set();
        const re = /data-widget-var=["']([^"']+)["'][^>]*data-widget-type=["']image["']|data-widget-type=["']image["'][^>]*data-widget-var=["']([^"']+)["']/g;
        let m;
        while ((m = re.exec(tpl.html || ''))) imageKeys.add(m[1] || m[2]);

        const rows = keys.map(k => `<div class="pw-var-row" data-key="${esc(k)}">
            <div class="pw-label" style="margin:10px 0 2px">${esc(k)}</div>
            <input type="text" class="pw-input pw-var-input" style="margin-top:0" value="${esc(vars[k])}">
            ${imageKeys.has(k) ? `<div class="pw-row" style="margin-top:6px"><label class="btn btn-secondary pw-upload">上传图片<input type="file" accept="image/*" hidden class="pw-var-file"></label></div>` : ''}
        </div>`).join('');

        const { overlay, close } = openSheet((tpl.name || '小组件') + '内容', rows || '<p class="pw-tip">这个小组件没有可编辑的内容。</p>', {
            extraFooter: '<button type="button" class="btn pw-danger" data-sheet="delete">删除</button>',
            onSave: async () => {
                const next = {};
                overlay.querySelectorAll('.pw-var-row').forEach(row => {
                    next[row.dataset.key] = row.querySelector('.pw-var-input').value;
                });
                w.data.vars = next;
                await persist();
                renderHome(currentPageIndex());
            }
        });
        overlay.querySelector('[data-sheet="delete"]').addEventListener('click', () => { close(); removeWidget(wid); });
        overlay.querySelectorAll('.pw-var-file').forEach(input => {
            input.addEventListener('change', async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                try {
                    const url = await fileToDataUrl(file, { quality: 0.8, maxWidth: 800, maxHeight: 800 });
                    input.closest('.pw-var-row').querySelector('.pw-var-input').value = url;
                } catch (err) { showToast('图片处理失败，请重试'); }
            });
        });
        if (focusKey) {
            const row = Array.from(overlay.querySelectorAll('.pw-var-row')).find(r => r.dataset.key === focusKey);
            if (row) setTimeout(() => { row.scrollIntoView({ block: 'center' }); row.querySelector('.pw-var-input').focus(); }, 60);
        }
    }

    function openWidgetSheet(wid, focusKey) {
        const settings = getSettings();
        const w = settings.home.widgets[wid];
        if (!w) return;
        if (w.type === 'market') { openMarketSheet(wid, focusKey); return; }
        const def = WIDGET_TYPES[w.type];
        const data = Object.assign({}, w.data || {});
        let size = w.size;

        let body = '';
        if (w.type === 'note') {
            body += `<textarea class="pw-input pw-textarea" id="pw-note-text" maxlength="200" placeholder="写点什么…">${esc(data.text || '')}</textarea>
                <div class="pw-swatches">${NOTE_COLORS.map(c => `<button type="button" class="pw-swatch${(data.color || NOTE_COLORS[0]) === c ? ' on' : ''}" data-color="${c}" style="background:${c}"></button>`).join('')}</div>`;
        }
        if (w.type === 'photo') {
            body += `<div class="pw-wall-preview pw-photo-preview" id="pw-photo-preview"></div>
                <div class="pw-row">
                    <label class="btn btn-secondary pw-upload">选择照片<input type="file" accept="image/*" hidden id="pw-photo-file"></label>
                    <button type="button" class="btn btn-neutral" id="pw-photo-clear">清除</button>
                </div>
                <input type="url" class="pw-input" id="pw-photo-url" placeholder="或粘贴图片链接 (URL)">`;
        }
        body += `<div class="pw-label">尺寸</div>
            <div class="pw-sizes">${def.sizes.map(s => `<button type="button" class="pw-size${s === size ? ' on' : ''}" data-size="${s}">${s.replace('x', ' × ')}</button>`).join('')}</div>`;

        const { overlay, close } = openSheet(def.name + '小组件', body, {
            extraFooter: '<button type="button" class="btn pw-danger" data-sheet="delete">删除</button>',
            onSave: async () => {
                if (w.type === 'note') data.text = overlay.querySelector('#pw-note-text').value;
                w.data = data;
                w.size = size;
                const home = settings.home;
                repack(home);
                await persist();
                renderHome(currentPageIndex());
            }
        });

        overlay.querySelector('[data-sheet="delete"]').addEventListener('click', () => { close(); removeWidget(wid); });
        overlay.querySelectorAll('.pw-size').forEach(btn => btn.addEventListener('click', () => {
            size = btn.dataset.size;
            overlay.querySelectorAll('.pw-size').forEach(b => b.classList.toggle('on', b === btn));
        }));
        overlay.querySelectorAll('.pw-swatch').forEach(btn => btn.addEventListener('click', () => {
            data.color = btn.dataset.color;
            overlay.querySelectorAll('.pw-swatch').forEach(b => b.classList.toggle('on', b === btn));
        }));

        if (w.type === 'photo') {
            const preview = overlay.querySelector('#pw-photo-preview');
            const setPrev = () => { preview.style.backgroundImage = data.src ? `url("${data.src}")` : 'none'; };
            setPrev();
            overlay.querySelector('#pw-photo-file').addEventListener('change', async (e) => {
                const file = e.target.files[0];
                if (!file) return;
                try {
                    data.src = await fileToDataUrl(file, { quality: 0.8, maxWidth: 900, maxHeight: 900 });
                    overlay.querySelector('#pw-photo-url').value = '';
                    setPrev();
                } catch (err) { showToast('图片处理失败，请重试'); }
            });
            overlay.querySelector('#pw-photo-url').addEventListener('input', (e) => {
                const v = e.target.value.trim();
                if (v) { data.src = v; setPrev(); }
            });
            overlay.querySelector('#pw-photo-clear').addEventListener('click', () => {
                delete data.src;
                overlay.querySelector('#pw-photo-url').value = '';
                setPrev();
            });
        }
    }

    // ---------- 初始化 ----------
    function init() {
        document.getElementById('peek-edit-btn')?.addEventListener('click', () => {
            if (isEditing) exitEdit(); else enterEdit();
        });
        // 进入批量模式前先退出编辑模式
        document.getElementById('peek-batch-btn')?.addEventListener('click', () => {
            if (isEditing) {
                isEditing = false;
                renderHome(currentPageIndex());
            }
        }, true);
        // 回到偷看主屏幕时，刷新小组件内容（备忘录 / 步数等可能刚被生成）
        const peekScreenEl = document.getElementById('peek-screen');
        if (peekScreenEl && typeof MutationObserver !== 'undefined') {
            let wasActive = peekScreenEl.classList.contains('active');
            new MutationObserver(() => {
                const nowActive = peekScreenEl.classList.contains('active');
                if (nowActive && !wasActive) { try { refreshWidgets(); } catch (e) { /* ignore */ } }
                wasActive = nowActive;
            }).observe(peekScreenEl, { attributes: true, attributeFilter: ['class'] });
        }
        document.querySelectorAll('#peek-screen .back-btn').forEach(btn => {
            btn.addEventListener('click', () => { if (isEditing) { isEditing = false; updateEditUi(); } });
        });
    }

    window.PeekHome = {
        render() { isEditing = false; renderHome(0); },
        refreshWidgets,
        enterEdit,
        exitEdit
    };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
