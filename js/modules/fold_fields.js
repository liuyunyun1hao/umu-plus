// 聊天设置：把占地方的输入区（角色人设 / 我的人设 / 可用表情包分组）做成「点了才展开」。
// 结构：.fold-item > .fold-head（标题 + 摘要 + 箭头）+ .fold-body（原来的输入控件，id 不变）。
// 收起只是 display:none，表单照常保存；每次载入设置页都会重新收起并刷新摘要。
(function () {
    if (!document.getElementById('fold-fields-style')) {
        const st = document.createElement('style');
        st.id = 'fold-fields-style';
        st.textContent = `
        .fold-item { cursor: default; }
        .fold-head { display: flex; align-items: center; gap: 8px; width: 100%; cursor: pointer; -webkit-tap-highlight-color: transparent; user-select: none; }
        .fold-head .kkt-item-label { flex: none; margin: 0 !important; }
        .fold-sum { flex: 1; min-width: 0; text-align: right; font-size: 12px; color: #aaa; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
        .fold-chev { flex: none; color: #bbb; font-size: 18px; line-height: 1; display: inline-block; transition: transform .2s ease; }
        .fold-item.open .fold-chev { transform: rotate(90deg); }
        .fold-body { display: none; width: 100%; margin-top: 10px; }
        .fold-item.open .fold-body { display: block; animation: foldIn .18s ease both; }
        @keyframes foldIn { from { opacity: 0; transform: translateY(-4px); } to { opacity: 1; transform: none; } }
        `;
        document.head.appendChild(st);
    }

    function summarize(sumEl) {
        const src = sumEl.dataset.src, kind = sumEl.dataset.kind;
        if (kind === 'toggle') {
            const it = sumEl.closest('.fold-item');
            sumEl.textContent = it && it.classList.contains('open') ? '收起' : '展开';
        } else if (kind === 'count') {
            const n = document.querySelectorAll(src).length;
            sumEl.textContent = n ? `已选 ${n} 个` : '未选择';
        } else {
            const el = document.querySelector(src);
            const t = el ? String(el.value || '').replace(/\s+/g, ' ').trim() : '';
            sumEl.textContent = t ? (t.length > 18 ? t.slice(0, 18) + '…' : t) : (sumEl.dataset.empty || '未设置');
        }
    }
    function refreshAll(collapse) {
        document.querySelectorAll('.fold-item').forEach(item => {
            if (collapse) { item.classList.remove('open'); item.querySelector('.fold-head')?.setAttribute('aria-expanded', 'false'); }
            const sum = item.querySelector('.fold-sum');
            if (sum) summarize(sum);
        });
    }
    function toggle(item) {
        const open = !item.classList.contains('open');
        item.classList.toggle('open', open);
        item.querySelector('.fold-head')?.setAttribute('aria-expanded', String(open));
        const sum = item.querySelector('.fold-sum');
        if (sum) summarize(sum);
    }

    document.addEventListener('click', (e) => {
        const head = e.target.closest && e.target.closest('.fold-head');
        if (head) toggle(head.closest('.fold-item'));
    });
    document.addEventListener('keydown', (e) => {
        if ((e.key === 'Enter' || e.key === ' ') && e.target.classList && e.target.classList.contains('fold-head')) {
            e.preventDefault();
            toggle(e.target.closest('.fold-item'));
        }
    });
    // 编辑时摘要实时更新
    const live = (e) => { const item = e.target.closest && e.target.closest('.fold-item'); const sum = item && item.querySelector('.fold-sum'); if (sum) summarize(sum); };
    document.addEventListener('input', live);
    document.addEventListener('change', live);

    // 每次载入聊天 / 群聊设置时：收起并刷新摘要（表情包分组是异步勾选的，稍后再刷新一次）
    ['loadSettingsToSidebar', 'loadGroupSettingsToSidebar'].forEach(name => {
        const orig = window[name];
        if (typeof orig !== 'function') return;
        window[name] = function () {
            const r = orig.apply(this, arguments);
            try { refreshAll(true); setTimeout(() => refreshAll(false), 120); } catch (err) { console.warn(err); }
            return r;
        };
    });
    window.foldFieldsRefresh = refreshAll;
})();
