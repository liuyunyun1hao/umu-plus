// --- 联系人页右上角三个按钮（上游原版只有图标没接功能，这里补齐） ---
// 搜索：展开输入框实时过滤好友；添加好友：复用「新建角色」弹窗；设置：打开更多/设置页
(function () {
    function init() {
        const screen = document.getElementById('contacts-screen');
        if (!screen || screen.dataset.contactsUiBound === '1') return;
        const searchBtn = document.getElementById('contacts-search-btn');
        const addBtn = document.getElementById('contacts-add-btn');
        const settingsBtn = document.getElementById('contacts-settings-btn');
        if (!searchBtn || !addBtn || !settingsBtn) return;
        screen.dataset.contactsUiBound = '1';

        // —— 搜索条 ——
        const bar = document.createElement('div');
        bar.id = 'contacts-search-bar';
        bar.style.cssText = 'display:none;padding:6px 16px 2px;';
        bar.innerHTML = '<input id="contacts-search-input" type="search" placeholder="搜索好友…" ' +
            'style="width:100%;box-sizing:border-box;padding:9px 12px;border:none;border-radius:10px;' +
            'background:rgba(128,128,128,.14);color:inherit;font-size:14px;outline:none;">';
        const header = screen.querySelector('header');
        if (header && header.parentNode) header.parentNode.insertBefore(bar, header.nextSibling);
        else screen.insertBefore(bar, screen.firstChild);

        const input = bar.querySelector('#contacts-search-input');
        const applyFilter = () => {
            const q = (input.value || '').trim().toLowerCase();
            const list = document.getElementById('contacts-list');
            if (!list) return;
            let shown = 0;
            list.querySelectorAll(':scope > li').forEach(li => {
                const hit = !q || (li.textContent || '').toLowerCase().includes(q);
                li.style.display = hit ? '' : 'none';
                if (hit) shown++;
            });
            const cnt = document.getElementById('friends-count');
            if (cnt) cnt.textContent = shown;
        };
        input.addEventListener('input', applyFilter);

        searchBtn.addEventListener('click', () => {
            const opening = bar.style.display === 'none';
            bar.style.display = opening ? 'block' : 'none';
            if (opening) {
                input.focus();
            } else {
                input.value = '';
                applyFilter();
            }
        });

        // 好友列表重新渲染后保持过滤
        const list = document.getElementById('contacts-list');
        if (list && typeof MutationObserver !== 'undefined') {
            new MutationObserver(() => { if (input.value) applyFilter(); })
                .observe(list, { childList: true });
        }

        // —— 添加好友：复用首页「添加新角色」弹窗 ——
        addBtn.addEventListener('click', () => {
            const trigger = document.getElementById('add-chat-btn-kkt');
            if (trigger) { trigger.click(); return; }
            const modal = document.getElementById('add-char-modal');
            if (modal) modal.classList.add('visible');
        });

        // —— 设置：跳到「更多」设置页 ——
        settingsBtn.addEventListener('click', () => {
            if (typeof switchScreen === 'function') switchScreen('more-screen');
        });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();

    window.ContactsUI = { init };
})();
