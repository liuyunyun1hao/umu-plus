// 表情包匹配弹窗 日间/夜间（设置里「表情包匹配」那一行；偏好存在本机 localStorage，不进备份）
(function () {
    'use strict';
    const KEY = 'uwu_sticker_dark';
    function get() { try { return localStorage.getItem(KEY) === '1'; } catch (e) { return false; } }
    function set(v) { try { localStorage.setItem(KEY, v ? '1' : '0'); } catch (e) {} }

    function css() {
        if (document.getElementById('sticker-theme-style')) return;
        const s = document.createElement('style');
        s.id = 'sticker-theme-style';
        s.textContent = `
        .kkt-group:has(#setting-sticker-match-enabled:not(:checked)) #sticker-theme-row{display:none;}
        body.sticker-dark #sticker-match-popup{background:rgba(38,40,45,.97);border-color:rgba(255,255,255,.1);box-shadow:0 4px 18px rgba(0,0,0,.45);color:#e4e6ea;}
        body.sticker-dark .sticker-match-item{background:rgba(255,255,255,.08);color:#d8dbe0;}`;
        document.head.appendChild(s);
    }
    function apply() {
        const d = get();
        document.body.classList.toggle('sticker-dark', d);
        document.querySelectorAll('#sticker-theme-opts .sto').forEach(b => b.classList.toggle('active', (b.dataset.mode === '1') === d));
    }
    window.refreshStickerTheme = apply;

    window.setupStickerTheme = function () {
        css(); apply();
        if (document.body.dataset.stickerThemeBound) return;
        document.body.dataset.stickerThemeBound = '1';
        document.addEventListener('click', e => {
            const o = e.target.closest && e.target.closest('#sticker-theme-opts .sto');
            if (!o) return;
            e.preventDefault(); e.stopPropagation();
            set(o.dataset.mode === '1'); apply();
        }, true);
    };
})();
