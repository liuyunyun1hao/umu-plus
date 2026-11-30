// 左边缘右滑 = 点当前页面左上角的返回键。只在触屏上生效。
(function () {
    if (window.__swipeBackInit) return;
    window.__swipeBackInit = true;
    const EDGE = 24, MIN_DX = 70, MAX_ANGLE = 0.6;   // 起点离左边 ≤24px；右滑 ≥70px；纵向/横向 ≤0.6
    let sx = 0, sy = 0, st = 0, active = false, lastTarget = null;

    function currentBack() {
        const scr = document.querySelector('.screen.active');
        if (!scr) return null;
        const list = scr.querySelectorAll('.back-btn');   // 有的返回键没写 data-target，由各页自己的代码处理，点一下同样有效
        for (const btn of list) { if (btn.offsetParent !== null && !btn.disabled) return btn; }
        return null;
    }
    function blocked(t) {
        if (document.querySelector('.modal-overlay.visible, .action-sheet-overlay.visible, .context-menu')) return true;
        const ae = document.activeElement;
        if (ae && /^(INPUT|TEXTAREA|SELECT)$/.test(ae.tagName)) return true;
        if (t && t.closest && t.closest('input, textarea, select, [contenteditable="true"]')) return true;
        return false;
    }
    document.addEventListener('touchstart', (e) => {
        active = false;
        if (e.touches.length !== 1) return;
        const t = e.touches[0];
        if (t.clientX > EDGE) return;
        if (blocked(e.target)) return;
        if (!currentBack()) return;
        sx = t.clientX; sy = t.clientY; st = Date.now(); active = true; lastTarget = e.target;
    }, { passive: true });
    document.addEventListener('touchmove', (e) => {
        if (!active) return;
        const t = e.touches[0];
        const dx = t.clientX - sx, dy = Math.abs(t.clientY - sy);
        if (dy > 40 && dy > dx) active = false;   // 明显在上下滑，放弃
    }, { passive: true });
    document.addEventListener('touchend', (e) => {
        if (!active) return;
        active = false;
        const t = e.changedTouches[0];
        const dx = t.clientX - sx, dy = Math.abs(t.clientY - sy);
        if (dx < MIN_DX || dy / Math.max(dx, 1) > MAX_ANGLE || Date.now() - st > 800) return;
        const btn = currentBack();
        if (btn) btn.click();
    }, { passive: true });
    document.addEventListener('touchcancel', () => { active = false; }, { passive: true });
})();
