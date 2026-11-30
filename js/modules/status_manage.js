// 状态栏面板：把底部的 × 改成小小的「关闭」，旁边加「删除」。
// 删除 = 进入选择模式：左右滑动翻页，点每页右上角的圆圈选中；可「全选」，再点「删除」一次性删掉选中的历史状态。
(function () {
    'use strict';
    let selMode = false;
    const sel = new Set();      // 选中的页码（对应 swiper 的第几页）

    const q = (id) => document.getElementById(id);
    const char = () => (typeof currentChatId !== 'undefined' && (db.characters || []).find(c => c.id === currentChatId)) || null;
    const slides = () => Array.from(document.querySelectorAll('#char-status-content .status-slide'));

    function css() {
        if (q('stm-style')) return;
        const s = document.createElement('style');
        s.id = 'stm-style';
        s.textContent = `
        #char-status-overlay .close-status-panel, #char-status-overlay .stm-btn {
            position: absolute; bottom: 74px; left: 50%; width: auto; height: 28px; padding: 0 14px; border: 0; border-radius: 14px;
            font-size: 12px; letter-spacing: .08em; line-height: 28px; font-family: inherit; cursor: pointer; z-index: 1003;
            background: rgba(255,255,255,.62); color: #666; box-shadow: 0 2px 8px rgba(0,0,0,.06);
            -webkit-backdrop-filter: blur(6px); backdrop-filter: blur(6px); display: flex; align-items: center; justify-content: center; white-space: nowrap;
            opacity: 0; transition: opacity .3s ease .1s, background .2s;
        }
        #char-status-overlay.visible .close-status-panel, #char-status-overlay.visible .stm-btn { opacity: 1; }
        #char-status-overlay .close-status-panel { transform: translateX(calc(-100% - 5px)) !important; font-size: 12px; }
        #char-status-overlay .stm-btn { transform: translateX(5px); }
        #char-status-overlay .close-status-panel:hover, #char-status-overlay .stm-btn:hover { background: rgba(255,255,255,.85); }
        #char-status-overlay .stm-btn:active, #char-status-overlay .close-status-panel:active { background: #fff; }
        /* 选择模式：三个按钮并排 */
        #char-status-overlay.stm-sel .close-status-panel, #char-status-overlay.stm-sel #stm-del { display: none; }
        #char-status-overlay .stm-bar { display: none; }
        #char-status-overlay.stm-sel .stm-bar { display: flex; gap: 8px; position: absolute; bottom: 74px; left: 50%; transform: translateX(-50%); z-index: 1003; width: max-content; }
        #char-status-overlay .stm-bar .stm-btn { position: static; transform: none; opacity: 1; flex: none; white-space: nowrap; }
        #char-status-overlay .stm-bar .stm-go { background: rgba(214,92,92,.82); color: #fff; }
        #char-status-overlay .stm-bar .stm-go[disabled] { opacity: .45; }
        .stm-mark {
            position: absolute; right: 20px; top: max(56px, calc(env(safe-area-inset-top, 0px) + 24px)); width: 28px; height: 28px; box-sizing: border-box; border-radius: 50%;
            border: 1.5px solid rgba(255,255,255,.95); background: rgba(0,0,0,.28); z-index: 1004; cursor: pointer; touch-action: manipulation;
            display: flex; align-items: center; justify-content: center; color: #fff; font-size: 15px; transition: background .15s;
        }
        .stm-mark.on { background: rgba(214,92,92,.92); border-color: #fff; }
        .stm-mark.on::after { content: ''; width: 5px; height: 9px; border: solid #fff; border-width: 0 2px 2px 0; transform: rotate(45deg) translate(-1px,-1px); }
        `;
        document.head.appendChild(s);
    }

    function ensureUi() {
        const ov = q('char-status-overlay'), close = q('close-status-panel-btn');
        if (!ov || !close) return;
        css();
        close.textContent = '关闭';
        if (!q('stm-del')) {
            const del = document.createElement('button');
            del.type = 'button'; del.id = 'stm-del'; del.className = 'stm-btn'; del.textContent = '删除';
            ov.appendChild(del);
            const bar = document.createElement('div');
            bar.className = 'stm-bar';
            bar.innerHTML = '<button type="button" class="stm-btn" data-stm="all">全选</button><button type="button" class="stm-btn stm-go" data-stm="go" disabled>删除</button><button type="button" class="stm-btn" data-stm="cancel">取消</button>';
            ov.appendChild(bar);
        }
        const has = slides().length > 0;
        q('stm-del').style.display = has ? '' : 'none';
        if (!has && selMode) exitSel();
    }

    function updateBar() {
        const ov = q('char-status-overlay'); if (!ov) return;
        const total = slides().length;
        const go = ov.querySelector('[data-stm="go"]'), all = ov.querySelector('[data-stm="all"]');
        if (go) { go.disabled = sel.size === 0; go.textContent = sel.size ? `删除 (${sel.size})` : '删除'; }
        if (all) all.textContent = (total && sel.size === total) ? '取消全选' : '全选';
        slides().forEach((sl, i) => { const m = sl.querySelector('.stm-mark'); if (m) m.classList.toggle('on', sel.has(i)); });
    }
    function enterSel() {
        selMode = true; sel.clear();
        const ov = q('char-status-overlay'); ov.classList.add('stm-sel');
        slides().forEach((sl, i) => {
            if (sl.querySelector('.stm-mark')) return;
            const m = document.createElement('div'); m.className = 'stm-mark'; m.dataset.i = i; sl.appendChild(m);
        });
        updateBar();
    }
    function exitSel() {
        selMode = false; sel.clear();
        const ov = q('char-status-overlay'); if (ov) ov.classList.remove('stm-sel');
        document.querySelectorAll('#char-status-content .stm-mark').forEach(m => m.remove());
    }
    async function doDelete() {
        const c = char(); if (!c || !c.statusPanel || !sel.size) return;
        if (!confirm(`确定删除选中的 ${sel.size} 条状态吗？删除后无法恢复。`)) return;
        const sp = c.statusPanel;
        const hist = Array.isArray(sp.history) ? sp.history : [];
        if (hist.length) {
            // 页面顺序是 history 倒过来（最新的在最右），第 i 页对应 history[n-1-i]
            const n = hist.length;
            const drop = new Set(Array.from(sel).map(i => n - 1 - i));
            sp.history = hist.filter((_, idx) => !drop.has(idx));
            const top = sp.history[0];
            sp.currentStatusHtml = top ? (top.html || '') : '';
            sp.currentStatusRaw = top ? (top.raw || '') : '';
        } else {
            sp.currentStatusHtml = ''; sp.currentStatusRaw = '';
        }
        try { await saveData(); } catch (e) { console.warn(e); }
        exitSel();
        if (typeof showToast === 'function') showToast('已删除');
        const btn = q('char-status-btn'); if (btn) btn.click();   // 重新生成面板
        setTimeout(ensureUi, 0);
    }

    document.addEventListener('click', (e) => {
        const t = e.target;
        if (!t.closest) return;
        if (t.closest('#char-status-btn')) { setTimeout(ensureUi, 0); return; }
        if (!t.closest('#char-status-overlay')) return;
        if (t.closest('#stm-del')) { ensureUi(); if (slides().length) enterSel(); return; }
        const mark = t.closest('.stm-mark');
        if (mark) { const i = Number(mark.dataset.i); if (sel.has(i)) sel.delete(i); else sel.add(i); updateBar(); return; }
        const b = t.closest('[data-stm]');
        if (!b) return;
        const act = b.dataset.stm;
        if (act === 'cancel') exitSel();
        else if (act === 'all') { const total = slides().length; if (sel.size === total) sel.clear(); else slides().forEach((_, i) => sel.add(i)); updateBar(); }
        else if (act === 'go') doDelete();
    });
    // 关闭面板时一并退出选择模式
    document.addEventListener('click', (e) => {
        if (e.target.closest && (e.target.closest('#close-status-panel-btn') || e.target.id === 'char-status-overlay')) exitSel();
    }, true);
})();
