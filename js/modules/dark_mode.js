// 夜间模式：关 / 开 / 跟随系统。
// 实际配色由 css/modules/dark_mode.css 在 html[data-ui="dark"] 下覆盖，这里只负责切换属性。
(function () {
    'use strict';
    const KEY = 'uwu_dark_mode';
    const MODES = ['off', 'on', 'auto'];
    const LABEL = { off: '关闭', on: '开启', auto: '跟隨系統' };
    const mq = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

    function storedMode() {
        try { const m = localStorage.getItem(KEY); if (MODES.includes(m)) return m; } catch (e) {}
        return 'off';
    }
    let mode = storedMode();

    function resolveDark(m) { return m === 'on' || (m === 'auto' && !!(mq && mq.matches)); }

    function syncUi() {
        document.querySelectorAll('.dm-seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === mode));
        document.querySelectorAll('.dm-mode-subtitle').forEach(el => { el.textContent = LABEL[mode]; });
    }

    function apply(m) {
        mode = MODES.includes(m) ? m : 'off';
        try { localStorage.setItem(KEY, mode); } catch (e) {}
        const dark = resolveDark(mode);
        document.documentElement.setAttribute('data-ui', dark ? 'dark' : 'light');
        // 让 iOS / Android 的原生控件（下拉选单、选择器、滚动条）跟着变深
        let cs = document.querySelector('meta[name="color-scheme"]');
        if (dark) {
            if (!cs) { cs = document.createElement('meta'); cs.name = 'color-scheme'; document.head.appendChild(cs); }
            cs.setAttribute('content', 'dark');
        } else if (cs) cs.remove();
        const meta = document.querySelector('meta[name="theme-color"]');
        if (meta) meta.setAttribute('content', dark ? '#121315' : '#ffffff');
        syncUi();
    }

    async function setMode(m) {
        apply(m);
        try { if (typeof db !== 'undefined') { db.darkMode = mode; if (typeof saveData === 'function') await saveData(); } } catch (e) { console.error(e); }
    }

    function rowHTML() {
        const seg = MODES.map(m => `<button type="button" class="dm-seg-btn${m === mode ? ' active' : ''}" data-mode="${m}">${m === 'off' ? '关' : m === 'on' ? '开' : '跟隨系統'}</button>`).join('');
        return `
        <div class="kkt-item" id="dark-mode-row">
            <div class="kkt-item-icon" style="background: transparent; color: #5856D6;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"></path></svg>
            </div>
            <div class="kkt-item-content">
                <div class="kkt-item-title">夜间模式</div>
                <div class="kkt-item-subtitle dm-mode-subtitle">${LABEL[mode]}</div>
            </div>
            <div class="dm-seg" role="group" aria-label="夜间模式">${seg}</div>
        </div>`;
    }

    document.addEventListener('click', (e) => {
        const b = e.target.closest && e.target.closest('.dm-seg-btn');
        if (!b) return;
        e.stopPropagation();
        setMode(b.dataset.mode);
    }, true);

    const onSystemChange = () => { if (mode === 'auto') apply('auto'); };
    if (mq) { if (mq.addEventListener) mq.addEventListener('change', onSystemChange); else if (mq.addListener) mq.addListener(onSystemChange); }

    // data-dmu = 位于聊天页里、但要做夜间配色的部分（聊天拓展面板）。
    // 夜间模式不处理的区域：聊天页(data-dmc)、相遇 / 心笺 / 番外开屏与阅读页(data-dmx)。
    // 这些区域保持原有配色；靠属性标记，样式里用 :not([data-dmx]) 排除。
    const PROTECT = [['data-dmc', '#chat-room-screen'], ['data-dmu', '#chat-expansion-panel'], ['data-dmx', '.hl-overlay, .extras-novel, .ex-intro, #home-screen, #console-screen, #heart-letter-overlay, #hl-banner']];
    function markProtected(root) {
        if (!root || root.nodeType !== 1) return;
        for (const [attr, sel] of PROTECT) {
            try {
                if (root.matches(sel)) root.setAttribute(attr, '');
                root.querySelectorAll(sel).forEach(el => el.setAttribute(attr, ''));
            } catch (e) {}
        }
    }
    markProtected(document.documentElement);
    new MutationObserver((muts) => { for (const m of muts) m.addedNodes.forEach(markProtected); })
        .observe(document.documentElement, { childList: true, subtree: true });

    window.applyDarkMode = apply;       // 供启动时按 db.darkMode 同步
    window.setDarkMode = setMode;
    window.darkModeRowHTML = rowHTML;
    apply(mode);
})();
