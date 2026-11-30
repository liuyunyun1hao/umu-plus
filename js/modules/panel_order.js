// 聊天拓展面板：自定义按钮顺序与显示/隐藏（全局统一）。
// db.expansionLayout = { order: [按钮id...], hidden: [按钮id...] }
(function () {
    let defaultOrder = null; // 第一次接触面板时记录的默认顺序
    const SKIP = new Set(['red-packet-btn']); // 原本就隐藏的按钮不参与

    function layout() {
        if (!db.expansionLayout || typeof db.expansionLayout !== 'object') db.expansionLayout = { order: [], hidden: [] };
        if (!Array.isArray(db.expansionLayout.order)) db.expansionLayout.order = [];
        if (!Array.isArray(db.expansionLayout.hidden)) db.expansionLayout.hidden = [];
        return db.expansionLayout;
    }
    function allItems() {
        return Array.from(document.querySelectorAll('#chat-expansion-panel .expansion-item')).filter(el => el.id && !SKIP.has(el.id));
    }
    function remember(items) { if (!defaultOrder) defaultOrder = items.map(el => el.id); }
    // 按保存的顺序排序：没记录过的新按钮排在最后（保持默认相对顺序）
    function sorted(items) {
        remember(items);
        const L = layout(), base = L.order.length ? L.order : defaultOrder, pos = new Map(base.map((id, i) => [id, i]));
        return items.map((el, i) => ({ el, i })).sort((a, b) => {
            const pa = pos.has(a.el.id) ? pos.get(a.el.id) : 1e6 + a.i;
            const pb = pos.has(b.el.id) ? pos.get(b.el.id) : 1e6 + b.i;
            return pa - pb;
        }).map(x => x.el);
    }

    // 给 setupFunctionPanelSwiper 用：返回要显示的按钮（已排序、已去掉隐藏的）；隐藏的收进一个看不见的容器
    window.applyExpansionLayoutToItems = function (rawItems, panelArea) {
        try {
            const all = allItems();
            const order = sorted(all);
            const hide = new Set(layout().hidden);
            let holder = document.getElementById('expansion-hidden-holder');
            if (!holder) { holder = document.createElement('div'); holder.id = 'expansion-hidden-holder'; holder.style.display = 'none'; (panelArea || document.body).appendChild(holder); }
            order.forEach(el => { if (hide.has(el.id)) holder.appendChild(el); });
            const rawSet = new Set(rawItems);
            return order.filter(el => !hide.has(el.id) && rawSet.has(el));
        } catch (e) { console.warn('panel layout', e); return rawItems; }
    };

    // 面板已经建好后重新排版
    function rebuild() {
        const panelArea = document.getElementById('panel-function-area');
        if (!panelArea || !panelArea.querySelector('.function-swiper-wrapper')) return; // 还没打开过面板：下次建面板时自然生效
        const items = allItems();
        const grid = document.createElement('div');
        grid.className = 'expansion-grid';
        items.forEach(el => grid.appendChild(el));
        panelArea.querySelector('.function-swiper-container')?.remove();
        panelArea.appendChild(grid);
        setupFunctionPanelSwiper();
    }
    window.rebuildExpansionPanel = rebuild;

    function save() { try { saveData(); } catch (e) { } rebuild(); }

    // —— 设置弹窗 ——
    function ensureModal() {
        if (document.getElementById('panel-order-modal')) return;
        const st = document.createElement('style');
        st.textContent = `
        #panel-order-modal .po-win{max-height:85vh;display:flex;flex-direction:column;}
        #panel-order-modal .po-list{overflow-y:auto;flex:1;min-height:0;}
        #panel-order-modal .po-row{display:flex;align-items:center;gap:10px;padding:8px 2px;border-bottom:1px solid #f3f3f3;}
        #panel-order-modal .po-ic{width:34px;height:34px;border-radius:10px;background:#f5f5f5;display:flex;align-items:center;justify-content:center;flex-shrink:0;}
        #panel-order-modal .po-ic svg{width:20px;height:20px;fill:#555;}
        #panel-order-modal .po-name{flex:1;font-size:14px;min-width:0;}
        #panel-order-modal .po-row.off .po-name,#panel-order-modal .po-row.off .po-ic{opacity:.4;}
        #panel-order-modal .po-mv{width:28px;height:28px;border:1px solid #eee;border-radius:8px;background:#fff;color:#666;cursor:pointer;font-size:12px;padding:0;}
        #panel-order-modal .po-mv:disabled{opacity:.3;}
        #panel-order-modal .po-foot{display:flex;gap:8px;justify-content:flex-end;margin-top:10px;}
        #panel-order-modal .po-foot .btn{width:auto;flex:none;min-width:72px;padding:5px 14px;font-size:12px;border-radius:10px;letter-spacing:.08em;font-weight:500;}
        #panel-order-modal .po-foot .btn-neutral{background:var(--sh-chip,#f0f0f0);color:var(--sh-sub,#888);}
        #panel-order-modal .po-foot .btn-primary{background:var(--sh-btn,rgba(100,98,90,.17));color:var(--sh-text,#333);border:1px solid var(--sh-sel-line,rgba(90,88,80,.22));}`;
        document.head.appendChild(st);
        document.body.insertAdjacentHTML('beforeend', `
        <div id="panel-order-modal" class="modal-overlay"><div class="modal-window po-win">
            <h3>聊天拓展面板</h3>
            <div style="font-size:12px;color:#999;margin-bottom:6px;">用 ▲▼ 调整顺序，右侧开关控制是否显示。所有聊天通用。</div>
            <div class="po-list"></div>
            <div class="po-foot"><button type="button" class="btn btn-neutral po-reset">恢复默认</button><button type="button" class="btn btn-primary po-done">完成</button></div>
        </div></div>`);
        const m = document.getElementById('panel-order-modal');
        m.addEventListener('click', e => {
            if (e.target === m || e.target.closest('.po-done')) { m.classList.remove('visible'); return; }
            const L = layout();
            if (e.target.closest('.po-reset')) {
                if (!confirm('恢复默认的按钮顺序，并显示全部按钮？')) return;
                L.order = []; L.hidden = []; save(); render(); return;
            }
            const row = e.target.closest('.po-row');
            if (!row) return;
            const id = row.dataset.id;
            const cur = sorted(allItems()).map(el => el.id);
            const i = cur.indexOf(id);
            const mv = e.target.closest('.po-mv');
            if (mv) {
                const j = i + (mv.dataset.d === 'up' ? -1 : 1);
                if (j < 0 || j >= cur.length) return;
                [cur[i], cur[j]] = [cur[j], cur[i]];
                L.order = cur; save(); render();
            }
        });
        m.addEventListener('change', e => {
            const sw = e.target.closest('.po-sw'); if (!sw) return;
            const L = layout(), id = sw.closest('.po-row').dataset.id, set = new Set(L.hidden);
            sw.checked ? set.delete(id) : set.add(id);
            L.hidden = Array.from(set);
            if (!L.order.length) L.order = sorted(allItems()).map(el => el.id); // 固定当前顺序
            save(); render();
        });
    }
    function render() {
        const m = document.getElementById('panel-order-modal');
        const items = sorted(allItems()), hide = new Set(layout().hidden);
        m.querySelector('.po-list').innerHTML = items.map((el, i) => {
            const name = (el.querySelector('.expansion-item-name') || {}).textContent || el.id;
            const icon = (el.querySelector('.expansion-item-icon') || {}).innerHTML || '';
            return `<div class="po-row${hide.has(el.id) ? ' off' : ''}" data-id="${el.id}"><div class="po-ic">${icon}</div><div class="po-name">${name}</div>
                <button type="button" class="po-mv" data-d="up" ${i === 0 ? 'disabled' : ''}>▲</button><button type="button" class="po-mv" data-d="down" ${i === items.length - 1 ? 'disabled' : ''}>▼</button>
                <label class="kkt-switch"><input type="checkbox" class="po-sw" ${hide.has(el.id) ? '' : 'checked'}><span class="kkt-slider"></span></label></div>`;
        }).join('');
    }
    window.openPanelOrderModal = function () {
        ensureModal(); render();
        document.getElementById('panel-order-modal').classList.add('visible');
    };
})();
