/* ============================================================
   桌宠：UmU 猫猫
   - 设置：「个性化设置 → 个性化 → UmU 桌宠」，点开是弹窗（开关 / 白猫黑猫 / 大小）
   - 打字：猫猫低头，面前出现小键盘，两只小爪子轮流敲（身体不跳）
   - 鼠标 / 手指移动：脸会看向光标
   - 点一下：开心 ^m^ + 飘爱心
   - 双击：弹出「要让我休息吗？」，选「去休息」就会关掉桌宠
   - 拖一拖：可以放到任何位置（会记住，打字 / 键盘弹出时不会乱跑）
   - 一段时间没动静：睡着 -m- zZ，一有动静就醒
   ※ 浏览器的限制：只能感应「这个页面里」的键盘和鼠标
   ============================================================ */
(function () {
    'use strict';

    const KEY_ON = 'umu_desk_pet_on';
    const KEY_POS = 'umu_desk_pet_pos';
    const KEY_CFG = 'umu_desk_pet_cfg';
    const KEY_REMIND = 'umu_desk_pet_remind_log';   // 提醒过什么（每条只提醒一次）
    const KEY_WX = 'umu_desk_pet_wx';              // 天气缓存（自己查的时候用）
    const REMIND_EVERY_MS = 60000;                 // 多久检查一次有没有该提醒的事（吃药要准时，所以一分钟一次；查的都是本机数据，很轻）
    const REMIND_STAY_MS = 20000;                  // 提醒气泡停多久
    const SLEEP_AFTER_MS = 25000;   // 多久没动静就睡着
    const TYPING_HOLD_MS = 1400;    // 停止打字后，键盘多久收起来
    const DOUBLE_TAP_MS = 380;      // 两次点击间隔多短算「双击」
    const BUBBLE_STAY_MS = 10000;   // 休息气泡多久后自己消失
    const SIZE_MIN = 64, SIZE_MAX = 224, SIZE_DEFAULT = 112, SIZE_BASE = 112;
    const OP_MIN = 25, OP_MAX = 100;   // 透明度（%）：100 = 不透明，数字越小越淡
    const RATIO = 156 / 200;        // 高 / 宽（跟 SVG viewBox 一致）

    /* ---------- 键盘上的小按键 ---------- */
    function keysSVG() {
        // 空格键在最靠近猫猫的一边（紧贴在猫爪下面，整条看得见）；下面三排小按键朝向用户
        let k = `<rect class="dp-key" x="55" y="127" width="74" height="4" rx="2" fill="none" stroke="currentColor" stroke-width="1.7"/>`;
        [135.2, 141.7, 148.2].forEach(y => {
            for (let i = 0; i < 8; i++) {
                k += `<rect class="dp-key" x="${(44 + i * 12.6).toFixed(1)}" y="${y}" width="8" height="4.2" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.7"/>`;
            }
        });
        return k;
    }

    const SVG = `
<svg viewBox="0 0 200 156" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
  <ellipse class="dp-shadow" cx="92" cy="130" rx="80" ry="6"/>
  <g fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round">
    <!-- 身体 -->
    <path class="dp-fill" d="M24 124 C10 108 14 78 44 64 L52 36 L74 54 C86 50 98 50 110 54 L126 34 L134 58 C160 66 172 92 160 112 C157 118 152 122 146 122 Z"/>
    <!-- 尾巴尖 / 小爪（接在身体底线上）-->
    <path d="M148 121 C168 127 177 112 164 105"/>
    <path d="M52 124 C40 124 38 134 51 133"/>
  </g>
  <!-- 头顶爱心 -->
  <path class="dp-heart" fill="currentColor" d="M88 32 C73 21 73 9 82 8 C86 8 88 11 88 14 C88 11 90 8 94 8 C103 9 103 21 88 32Z"/>
  <!-- 脸：UmU -->
  <g transform="translate(78 94)">
    <g class="dp-face" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">
      <g class="dp-eyes-u">
        <path d="M-33 -9 V-2 a7 7 0 0 0 14 0 V-9"/>
        <path d="M19 -9 V-2 a7 7 0 0 0 14 0 V-9"/>
      </g>
      <g class="dp-eyes-grab">
        <path d="M-35 -10 L-20 -3 L-35 4"/>
        <path d="M35 -10 L20 -3 L35 4"/>
      </g>
      <g class="dp-eyes-sleep">
        <path d="M-34 -4 Q-26 4 -18 -4"/>
        <path d="M18 -4 Q26 4 34 -4"/>
      </g>
      <g class="dp-eyes-happy">
        <path d="M-34 0 Q-26 -10 -18 0"/>
        <path d="M18 0 Q26 -10 34 0"/>
      </g>
      <path d="M-9 5 C-9 -3 -1 -3 0 5 C1 -3 9 -3 9 5"/>
      <ellipse class="dp-cheek" cx="-44" cy="9" rx="5" ry="3"/>
      <ellipse class="dp-cheek" cx="44" cy="9" rx="5" ry="3"/>
    </g>
  </g>
  <!-- 键盘（打字时出现）-->
  <g class="dp-kb">
    <rect class="dp-fill" x="38" y="117" width="108" height="40" rx="8" stroke="currentColor" stroke-width="4"/>
    ${keysSVG()}
  </g>
  <!-- 两只小爪子（打字时轮流敲）-->
  <g class="dp-paws" stroke="currentColor" stroke-width="4" stroke-linecap="round" stroke-linejoin="round">
    <g class="dp-paw dp-paw-l"><ellipse class="dp-fill" cx="70" cy="121" rx="11" ry="8"/></g>
    <g class="dp-paw dp-paw-r"><ellipse class="dp-fill" cx="114" cy="121" rx="11" ry="8"/></g>
  </g>
  <!-- 睡觉的 zZ -->
  <g class="dp-zzz" fill="currentColor" font-family="Arial, sans-serif" font-weight="700">
    <text x="136" y="40" font-size="16">z</text>
    <text x="148" y="28" font-size="22">Z</text>
  </g>
</svg>`;

    let el = null;
    let on = false;
    let cfg = { size: SIZE_DEFAULT, color: 'white', opacity: OP_MAX, remind: { on: true, meds: true, period: true, calendar: true, weather: true }, quick: true };
    let remindTimer = null;
    let radialEl = null, radialTimer = null, swallowTap = false;
    // 「你放的位置」：只有拖动 / 改大小才会改它，窗口缩放、键盘弹出都不会动它
    let logical = null;
    let sleepTimer = null, typingTimer = null, happyTimer = null, bubbleTimer = null;
    let rafPending = false;
    let lastMouse = null;
    let lastHop = 0, lastTap = 0, lastClickAt = 0;
    let pawLeftNext = true;
    let keyEls = [];
    let bubbleEl = null;
    let resting = false;

    /* ---------- 存取 ---------- */
    function readOn() { try { return localStorage.getItem(KEY_ON) === '1'; } catch (e) { return false; } }
    function writeOn(v) { try { localStorage.setItem(KEY_ON, v ? '1' : '0'); } catch (e) {} }
    function readPos() { try { return JSON.parse(localStorage.getItem(KEY_POS) || 'null'); } catch (e) { return null; } }
    function writePos(p) { try { localStorage.setItem(KEY_POS, JSON.stringify(p)); } catch (e) {} }
    function loadCfg() {
        try {
            const c = JSON.parse(localStorage.getItem(KEY_CFG) || 'null');
            if (c) {
                const s = Number(c.size);
                if (s >= SIZE_MIN && s <= SIZE_MAX) cfg.size = s;
                if (c.color === 'black' || c.color === 'white') cfg.color = c.color;
                const o = Number(c.opacity);
                if (o >= OP_MIN && o <= OP_MAX) cfg.opacity = o;
                if (typeof c.quick === 'boolean') cfg.quick = c.quick;
                if (c.remind && typeof c.remind === 'object') {
                    ['on', 'meds', 'period', 'calendar', 'weather'].forEach(k => { if (typeof c.remind[k] === 'boolean') cfg.remind[k] = c.remind[k]; });
                }
            }
        } catch (e) {}
    }
    function saveCfg() { try { localStorage.setItem(KEY_CFG, JSON.stringify(cfg)); } catch (e) {} }

    /* ---------- 尺寸 / 位置 ---------- */
    function dims() { return { w: cfg.size, h: Math.round(cfg.size * RATIO) }; }

    // 「稳定」的窗口大小：只在没有输入框获得焦点（键盘没弹出）时更新，
    // 键盘弹出造成的变矮 / 变窄不算数，猫猫永远照键盘没弹出时的大小来放
    let stableW = window.innerWidth, stableH = window.innerHeight;
    function isTyping() {
        const a = document.activeElement;
        return !!(a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable));
    }
    function syncStable() {
        if (!isTyping()) { stableW = window.innerWidth; stableH = window.innerHeight; }
    }
    // 可视视窗相对布局视窗的位移（iOS 键盘弹出时会把画面往上推，fixed 元素就跟着「飞」上去）
    function vvOff() {
        const vv = window.visualViewport;
        return vv ? { x: vv.offsetLeft || 0, y: vv.offsetTop || 0 } : { x: 0, y: 0 };
    }

    // 把节点放进浏览器「顶层」(top layer)：不受页面任何 transform / overflow / position / z-index 影响，
    // 输入框聚焦时页面怎么平移、锁定、缩放，猫猫都待在你放的位置。
    function mountTop(node, opts) {
        opts = opts || {};
        (document.documentElement || document.body).appendChild(node);
        if (typeof node.showPopover === 'function') {
            try {
                node.setAttribute('popover', 'manual');
                const st = node.style;
                st.margin = '0'; st.border = '0'; st.overflow = 'visible';
                st.right = 'auto'; st.bottom = 'auto';
                if (opts.bare) { st.padding = '0'; st.background = 'transparent'; }
                node.showPopover();
            } catch (e) {}
        }
    }

    function clampPos(x, y) {
        const d = dims();
        const maxX = Math.max(0, stableW - d.w);
        const maxY = Math.max(0, stableH - d.h);
        return { x: Math.min(Math.max(0, x), maxX), y: Math.min(Math.max(0, y), maxY) };
    }

    // 只负责「画出来」：按 logical 算出显示位置，并抵销可视视窗的位移，不改 logical
    // target：猫猫「应该」出现在屏幕上的位置。
    // 页面如果在输入框聚焦时偷偷把它推走（实测会往上推 ~95px），align() 会立刻量出差距并推回来。
    let target = null;
    let bornAt = 0;
    function align() {
        if (!el || !target) return;
        if (Date.now() - bornAt < 600) return;                    // 出场动画期间不校正
        if (el.classList.contains('leaving')) return;
        const r = el.getBoundingClientRect();
        if (!r.width || !r.height) return;                        // 量不到（被隐藏 / 还没排版）就别乱动
        const dx = target.x - r.left, dy = target.y - r.top;
        if (Math.abs(dx) > 1 || Math.abs(dy) > 1) {
            // 偏差大得离谱（> 250px）说明不是「被推了一下」，而是量错了：放弃校正，老老实实放回去
            if (Math.abs(dx) > 250 || Math.abs(dy) > 250) {
                el.style.left = target.x + 'px';
                el.style.top = target.y + 'px';
                return;
            }
            el.style.left = ((parseFloat(el.style.left) || 0) + dx) + 'px';
            el.style.top = ((parseFloat(el.style.top) || 0) + dy) + 'px';
        }
    }
    function place(x, y) {
        target = { x: x, y: y };
        el.style.left = x + 'px';
        el.style.top = y + 'px';
        align();
    }
    function render() {
        if (!el || !logical) return;
        const p = clampPos(logical.x, logical.y);
        const o = vvOff();
        let ys = p.y;                       // 在「你看得到的画面」里的位置
        const vv = window.visualViewport;
        // 键盘弹出时，可视区域会变矮，猫猫如果在键盘后面就看不到了：
        // 这时只「暂时」把它显示在键盘上方，logical（你放的位置）不改，键盘收起就回原位
        if (vv && vv.height < stableH - 80) {
            const d = dims();
            const maxYs = Math.max(0, vv.height - d.h - 8);
            if (ys > maxYs) ys = maxYs;
        }
        place(p.x + o.x, ys + o.y);
    }

    // 「设定」新位置（拖动结束 / 改大小 / 第一次出现）
    // clamp=false：不按「当前」窗口大小去夹位置（还原 / 改大小时用），
    // 这样键盘弹出、窗口暂时变小时，不会把你放的位置永久改掉；显示时 render() 才会夹。
    function setLogical(x, y, persist, clamp) {
        const d = dims();
        const p = (clamp === false) ? { x: x, y: y } : clampPos(x, y);
        logical = { x: p.x, y: p.y };
        render();
        if (persist) writePos({ x: Math.round(logical.x), y: Math.round(logical.y) });
        return d;
    }

    // 套用透明度（只改猫猫本体，气泡、小爱心、圆钮不受影响）
    function applyOpacity() {
        if (el) el.style.setProperty('--dp-op', String(cfg.opacity / 100));
    }

    // 套用大小与颜色；改大小时以猫猫底部中间为基准，往上、往两边长
    function applyCfg() {
        if (!el) return;
        const d = dims();
        const base = logical || { x: 0, y: 0 };
        const oldW = parseFloat(el.style.width) || d.w;
        const oldH = parseFloat(el.style.height) || d.h;
        el.style.width = d.w + 'px';
        el.style.height = d.h + 'px';
        el.classList.toggle('black', cfg.color === 'black');
        setLogical(base.x + oldW / 2 - d.w / 2, base.y + oldH - d.h, true, false);
        if (bubbleEl) positionBubble();
    }

    /* ---------- 小动作 ---------- */
    function hop() {
        const now = Date.now();
        if (now - lastHop < 90) return;
        lastHop = now;
        el.classList.remove('hop');
        void el.offsetWidth;            // 重新触发动画
        el.classList.add('hop');
    }

    function wake() {
        if (!el || resting) return;
        if (el.classList.contains('sleep')) {
            el.classList.remove('sleep');
            hop();
        }
        clearTimeout(sleepTimer);
        sleepTimer = setTimeout(() => { if (el) el.classList.add('sleep'); }, SLEEP_AFTER_MS);
    }

    function lookAt(x, y) {
        if (!el || el.classList.contains('sleep')) return;
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height * 0.6;
        const dx = Math.max(-1, Math.min(1, (x - cx) / 140));
        const dy = Math.max(-1, Math.min(1, (y - cy) / 140));
        el.style.setProperty('--dp-fx', (dx * 6).toFixed(2) + 'px');
        el.style.setProperty('--dp-fy', (dy * 4).toFixed(2) + 'px');
    }

    function flyHearts(n) {
        const r = el.getBoundingClientRect();
        const ink = cfg.color === 'black' ? '#fff' : '#111';
        for (let i = 0; i < n; i++) {
            const h = document.createElement('span');
            h.className = 'dp-fly';
            h.innerHTML = '<svg viewBox="72 7 32 26" width="15" height="13" aria-hidden="true" style="display:block"><path fill="currentColor" d="M88 32 C73 21 73 9 82 8 C86 8 88 11 88 14 C88 11 90 8 94 8 C103 9 103 21 88 32Z"/></svg>';
            h.style.color = ink;
            h.style.left = (r.left + r.width / 2 - 6 + (Math.random() * 40 - 20)) + 'px';
            h.style.top = (r.top + 2) + 'px';
            h.style.setProperty('--dp-dx', (Math.random() * 30 - 15) + 'px');
            h.style.animationDelay = (i * 0.12) + 's';
            h.addEventListener('animationend', () => h.remove());
            mountTop(h, { bare: true });
        }
    }

    function pet() {
        hop();
        el.classList.remove('love');
        void el.offsetWidth;
        el.classList.add('love', 'happy');
        flyHearts(3);
        clearTimeout(happyTimer);
        happyTimer = setTimeout(() => { if (el) el.classList.remove('love', 'happy'); }, 1100);
    }

    /* ---------- 敲键盘：两只爪子轮流按，随机亮一个按键 ---------- */
    function tapKeyboard() {
        const now = Date.now();
        if (now - lastTap < 55) return;
        lastTap = now;

        const paw = el.querySelector(pawLeftNext ? '.dp-paw-l' : '.dp-paw-r');
        pawLeftNext = !pawLeftNext;
        if (paw) {
            paw.classList.remove('tap');
            void paw.getBoundingClientRect();   // 重新触发动画
            paw.classList.add('tap');
        }
        if (keyEls.length) {
            const k = keyEls[Math.floor(Math.random() * keyEls.length)];
            k.classList.add('on');
            setTimeout(() => k.classList.remove('on'), 130);
        }
    }

    /* ---------- 双击：要让我休息吗？ ---------- */
    function positionBubble() {
        if (!bubbleEl || !el) return;
        const pr = el.getBoundingClientRect();
        const bw = bubbleEl.offsetWidth, bh = bubbleEl.offsetHeight;
        const left = Math.min(Math.max(8, pr.left + pr.width / 2 - bw / 2), Math.max(8, window.innerWidth - bw - 8));
        let top = pr.top - bh - 12;
        let below = false;
        if (top < 8) { top = pr.bottom + 12; below = true; }
        bubbleEl.style.left = left + 'px';
        bubbleEl.style.top = top + 'px';
        bubbleEl.classList.toggle('below', below);
        const tail = Math.min(Math.max(18, pr.left + pr.width / 2 - left), bw - 18);
        bubbleEl.style.setProperty('--dp-tail', tail + 'px');
    }

    function onDocPointerDownForBubble(e) {
        if (!bubbleEl) return;
        if (bubbleEl.contains(e.target) || (el && el.contains(e.target))) return;
        closeBubble();
    }

    function closeBubble() {
        clearTimeout(bubbleTimer);
        document.removeEventListener('pointerdown', onDocPointerDownForBubble, true);
        if (bubbleEl) { bubbleEl.remove(); bubbleEl = null; }
    }

    function showRestBubble() {
        if (!el || resting) return;
        closeBubble();
        bubbleEl = document.createElement('div');
        bubbleEl.className = 'dp-bubble';
        bubbleEl.innerHTML = `
            <div class="dp-bubble-title">要让我去休息了吗？</div>
            <div class="dp-bubble-sub">我会乖乖睡觉的 UmU</div>
            <div class="dp-bubble-btns">
                <button type="button" class="dp-bubble-btn primary" data-dp="rest">去休息吧</button>
                <button type="button" class="dp-bubble-btn" data-dp="stay">再陪你一下</button>
            </div>`;
        mountTop(bubbleEl);
        positionBubble();
        bubbleEl.addEventListener('click', (e) => {
            const b = e.target.closest('[data-dp]');
            if (!b) return;
            if (b.dataset.dp === 'rest') goRest();
            else { closeBubble(); if (el) pet(); }
        });
        document.addEventListener('pointerdown', onDocPointerDownForBubble, true);
        bubbleTimer = setTimeout(closeBubble, BUBBLE_STAY_MS);
    }

    function goRest() {
        if (!el || !bubbleEl) return;
        resting = true;
        clearTimeout(bubbleTimer);
        clearTimeout(sleepTimer);
        el.classList.remove('typing', 'happy', 'love');
        el.classList.add('sleep');
        bubbleEl.innerHTML = '<div class="dp-bubble-title">那我先睡啦～晚安 zZ</div>';
        positionBubble();
        setTimeout(() => { if (el) el.classList.add('leaving'); }, 900);
        setTimeout(() => { closeBubble(); setEnabled(false); }, 1650);
    }

    /* ---------- 全局输入监听 ---------- */
    function onKeyDown() {
        if (!el || resting) return;
        wake();
        el.classList.add('typing');
        tapKeyboard();
        clearTimeout(typingTimer);
        typingTimer = setTimeout(() => { if (el) el.classList.remove('typing'); }, TYPING_HOLD_MS);
    }
    function onPointerMove(e) {
        if (!el) return;
        wake();
        lastMouse = { x: e.clientX, y: e.clientY };
        if (rafPending) return;
        rafPending = true;
        requestAnimationFrame(() => {
            rafPending = false;
            if (lastMouse) lookAt(lastMouse.x, lastMouse.y);
        });
    }
    function onPointerDownAny(e) {
        if (!el) return;
        wake();
        lastMouse = { x: e.clientX, y: e.clientY };
        lookAt(e.clientX, e.clientY);
    }
    // 窗口大小变了（例如键盘弹出 / 收起）：只重新「画」，永远以你放的位置为准
    function onResize() {
        if (!el) return;
        syncStable();
        closeRadial();
        render();
        if (bubbleEl) positionBubble();
    }
    // 校正：如果页面的别的样式 / 脚本把猫猫挪走了，每 400ms 拉回「你放的位置」
    let guardTimer = null;
    function guard() {
        if (!el || !logical) return;
        if (!el.isConnected) { mountTop(el, { bare: true }); render(); return; }
        align();
    }
    let rafId = 0;
    function loop() { align(); rafId = requestAnimationFrame(loop); }
    function onFocusChange() { align(); setTimeout(syncStable, 400); }

    /* ---------- 拖拽 / 点击 / 双击 ---------- */
    function bindDrag() {
        // 被拎起来的时候：像被提着后颈的小猫，身体垂下来，跟着手的方向晃荡
        let hangRaf = 0, hangAngle = 0, hangVel = 0, hangDx = 0, lastMX = 0;
        const hangLoop = () => {
            if (!el) return;
            const t = performance.now();
            const target = Math.max(-26, Math.min(26, -hangDx * 1.5)) + Math.sin(t / 240) * 2.2;   // 往右拖 → 身体往左甩；停下来还会轻轻晃
            hangDx *= 0.5;
            hangVel = (hangVel + (target - hangAngle) * 0.2) * 0.78;
            hangAngle += hangVel;
            el.style.setProperty('--dp-swing', hangAngle.toFixed(2) + 'deg');
            hangRaf = requestAnimationFrame(hangLoop);
        };
        const startHang = (x) => { lastMX = x; hangAngle = 0; hangVel = 0; hangDx = 0; cancelAnimationFrame(hangRaf); hangRaf = requestAnimationFrame(hangLoop); };
        const stopHang = () => { cancelAnimationFrame(hangRaf); hangRaf = 0; if (el) el.style.removeProperty('--dp-swing'); };
        let startX = 0, startY = 0, baseX = 0, baseY = 0, moved = false, active = false, dragPos = null;
        let lpTimer = null, pressTimer = null, longPressed = false;
        const clearPress = () => { clearTimeout(lpTimer); clearTimeout(pressTimer); el.classList.remove('pressing'); };

        el.addEventListener('pointerdown', (e) => {
            active = true; moved = false; longPressed = false;
            startX = e.clientX; startY = e.clientY;
            clearPress();
            if (cfg.quick) {
                pressTimer = setTimeout(() => { if (active && !moved) el.classList.add('pressing'); }, 200);
                lpTimer = setTimeout(() => {
                    if (!active || moved) return;
                    longPressed = true; lastClickAt = 0;
                    clearPress();
                    openRadial();
                }, LONG_PRESS_MS);
            }
            const b0 = clampPos(logical.x, logical.y); baseX = b0.x; baseY = b0.y; dragPos = b0;
            try { el.setPointerCapture(e.pointerId); } catch (err) {}
            e.preventDefault();
        });
        el.addEventListener('pointermove', (e) => {
            if (!active) return;
            const dx = e.clientX - startX, dy = e.clientY - startY;
            if (!longPressed && !moved && Math.hypot(dx, dy) > 5) clearPress();   // 挪动超过 5px（跟拖动同一个门槛）就不是长按了，不会展开
            if (longPressed) return;                                                                 // 菜单已展开：按着不动手指的小抖动不当拖动
            if (!moved && Math.hypot(dx, dy) > 5) {
                moved = true;
                el.classList.add('dragging');
                startHang(e.clientX);
                closeBubble();
                closeRadial();
            }
            if (moved) {
                hangDx += e.clientX - lastMX; lastMX = e.clientX;
                const p = clampPos(baseX + dx, baseY + dy);
                dragPos = p;
                const o = vvOff();
                place(p.x + o.x, p.y + o.y);
            }
        });
        const end = (e) => {
            if (!active) return;
            active = false;
            try { el.releasePointerCapture(e.pointerId); } catch (err) {}
            el.classList.remove('dragging');
            stopHang();
            clearPress();
            const swallow = swallowTap; swallowTap = false;
            if (longPressed) { longPressed = false; return; }       // 长按抬手：只是展开菜单，不算点击
            if (!moved && swallow) return;                            // 点猫猫来收起菜单：不算摸摸
            if (moved) {
                setLogical(dragPos.x, dragPos.y, true);
                lastClickAt = 0;
                return;
            }
            const now = Date.now();
            if (now - lastClickAt < DOUBLE_TAP_MS) {
                lastClickAt = 0;
                showRestBubble();
            } else {
                lastClickAt = now;
                pet();
            }
        };
        el.addEventListener('contextmenu', (e) => e.preventDefault());   // 长按别弹出浏览器的右键 / 长按菜单
        el.addEventListener('pointerup', end);
        el.addEventListener('pointercancel', end);
    }



    /* ---------- 贴心提醒：经期 / 天气（数据全在本机读，不上传）---------- */
    const pad2 = n => String(n).padStart(2, '0');
    const ymdOf = d => d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate());
    const dayDiff = (a, b) => Math.round((Date.parse(a + 'T00:00:00') - Date.parse(b + 'T00:00:00')) / 864e5);
    const escHtml = t => String(t == null ? '' : t).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const IC = (d) => '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + d + '</svg>';
    const ICONS = {
        heart: IC('<path d="M12 20s-7-4.4-7-10a4 4 0 0 1 7-2.5A4 4 0 0 1 19 10c0 5.6-7 10-7 10z"/>'),
        umbrella: IC('<path d="M3 12a9 9 0 0 1 18 0z"/><path d="M12 12v6a2 2 0 0 0 4 0"/>'),
        sun: IC('<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'),
        cold: IC('<path d="M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9"/>'),
        pill: IC('<rect x="2.8" y="8.4" width="18.4" height="7.2" rx="3.6" transform="rotate(-45 12 12)"/><path d="M9.6 9.6l4.8 4.8"/>'),
        cal: IC('<rect x=""3.5" y="5" width="17" height="15" rx="3"/><path d="M3.5 10h17M8 3v4M16 3v4"/>')
    };

    function readRemindLog() { try { return JSON.parse(localStorage.getItem(KEY_REMIND) || '{}') || {}; } catch (e) { return {}; } }
    function writeRemindLog(l) {
        const cut = Date.now() - 90 * 864e5;
        Object.keys(l).forEach(k => { if (l[k] < cut) delete l[k]; });
        try { localStorage.setItem(KEY_REMIND, JSON.stringify(l)); } catch (e) {}
    }


    // 吃药：只负责「到点提醒」，不打卡（吃没吃由 char 帮忙记；已经记过的不会再提醒）。读 db.healthData.meds / logs
    function medDue(m, ds) {
        const sc = (m && m.schedule && m.schedule.type) ? m.schedule : { type: 'daily' };
        if (sc.type === 'weekly') return (sc.days || []).includes(new Date(ds.replace(/-/g, '/')).getDay());
        if (sc.type === 'interval') { const n = Math.max(+sc.every || 1, 1), k = dayDiff(ds, sc.from || ds); return k >= 0 && k % n === 0; }
        return true;
    }
    function medItems(now) {
        let hd = null;
        try { hd = (typeof db !== 'undefined') ? db.healthData : null; } catch (e) {}
        const meds = hd && Array.isArray(hd.meds) ? hd.meds : [];
        if (!meds.length) return [];
        const today = ymdOf(now), taken = (hd.logs && hd.logs[today]) || {};
        const nowMin = now.getHours() * 60 + now.getMinutes();
        const slots = {};
        meds.forEach(m => {
            if (!m || m.active === false || !Array.isArray(m.times) || !medDue(m, today)) return;
            m.times.forEach(t => {
                if (!/^\d{2}:\d{2}$/.test(t)) return;
                const sm = +t.slice(0, 2) * 60 + +t.slice(3);
                // 到点起 3 小时内还没记录吃过，就提醒一次
                if (nowMin >= sm && nowMin - sm <= 180 && !(taken[m.id] || []).includes(t)) (slots[t] = slots[t] || []).push(m);
            });
        });
        return Object.keys(slots).sort().map(t => {
            const list = slots[t], key = 'med:' + today + ':' + t + ':' + list.map(m => m.id).sort().join(',');
            if (list.length === 1) {
                const m = list[0], parts = [m.dose, m.note].filter(Boolean).map(x => cut(x, 14));
                return { key, icon: 'pill', anytime: true, title: '该吃药啦：' + cut(m.name, 12), sub: parts.length ? parts.join(' · ') : '到点啦，记得按时吃喔～' };
            }
            return { key, icon: 'pill', anytime: true, title: '该吃药啦（' + list.length + ' 种）', sub: list.slice(0, 3).map(m => cut(m.name, 8)).join('、') + (list.length > 3 ? ' 等' : '') };
        });
    }

    // 经期：读 App 里已有的 db.healthData（算法跟「健康」页一致）
    function periodInfo() {
        let arr = [];
        try { arr = (typeof db !== 'undefined' && db.healthData && Array.isArray(db.healthData.periods)) ? db.healthData.periods : []; } catch (e) {}
        const ps = arr.filter(p => p && /^\d{4}-\d{2}-\d{2}$/.test(p.start)).sort((a, b) => a.start.localeCompare(b.start));
        if (!ps.length) return null;
        const t = ymdOf(new Date());
        const gaps = [];
        for (let i = 1; i < ps.length; i++) gaps.push(dayDiff(ps[i].start, ps[i - 1].start));
        const good = gaps.slice(-6).filter(g => g >= 15 && g <= 60);
        const cycle = good.length ? Math.round(good.reduce((a, b) => a + b, 0) / good.length) : 28;
        const last = ps[ps.length - 1];
        let ongoing = null, day = 0;
        const d0 = dayDiff(t, last.start);
        if (d0 >= 0 && ((!last.end && d0 <= 14) || (last.end && t <= last.end))) { ongoing = last; day = d0 + 1; }
        const nd = new Date(Date.parse(last.start + 'T00:00:00') + cycle * 864e5);
        const next = ymdOf(nd);
        return { last, cycle, ongoing, day, next, daysTo: dayDiff(next, t), since: d0, enough: good.length > 0 };
    }


    // 行程：读 App「日历」里每个聊天的事项（chat.calendarEvents），所有聊天合在一起，同一天同名的只算一个
    function calEvents() {
        let chars = [];
        try { chars = (typeof db !== 'undefined' && Array.isArray(db.characters)) ? db.characters : []; } catch (e) {}
        const seen = new Set(), out = [];
        chars.forEach(c => (c && Array.isArray(c.calendarEvents) ? c.calendarEvents : []).forEach(e => {
            if (!e || !e.title || !/^\d{4}-\d{2}-\d{2}$/.test(e.date || '')) return;
            const k = e.date + '|' + String(e.title).trim().toLowerCase() + '|' + (isYearlyEv(e) ? 1 : 0);
            if (seen.has(k)) return;
            seen.add(k); out.push(e);
        }));
        return out;
    }
    const isYearlyEv = e => !!(e.yearly || e.kind === 'anniv');                       // 兼容旧版「纪念日」
    const evStartsOn = (e, ds) => isYearlyEv(e) ? (e.date.slice(5) === ds.slice(5) && +ds.slice(0, 4) >= +e.date.slice(0, 4)) : e.date === ds;
    const cut = (t, n) => { t = String(t || '').replace(/\s+/g, ' ').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
    function calItem(list, when, ds) {
        const n = list.length, e0 = list[0], yearly = n === 1 && isYearlyEv(e0);
        const day = when === 'today' ? '今天' : '明天';
        let title, sub;
        if (n === 1) {
            title = yearly ? day + '是「' + cut(e0.title, 14) + '」' : day + '有安排：' + cut(e0.title, 14);
            sub = e0.note ? cut(e0.note, 30) : (when === 'today' ? (yearly ? '别忘了今天的日子～' : '别忘了喔～') : '先准备一下，早点休息 UmU');
        } else {
            title = day + '有 ' + n + ' 个安排';
            sub = list.slice(0, 3).map(e => cut(e.title, 10)).join('、') + (n > 3 ? ' 等' : '');
        }
        return { key: 'cal:' + when + ':' + ds, icon: yearly ? 'heart' : 'cal', title, sub };
    }

    // 天气：先用 App 里「陪伴」已经查好的缓存；没有的话，有设定城市就自己查一次
    let wxFailAt = 0;
    async function getWeather() {
        try {
            const w = JSON.parse(localStorage.getItem('uwu_ps_weather') || 'null');
            if (w && w.at && w.today && Date.now() - w.at < 3 * 3600000) return w;
        } catch (e) {}
        try {
            const m = JSON.parse(localStorage.getItem(KEY_WX) || 'null');
            if (m && m.at && Date.now() - m.at < 3 * 3600000) return m;
        } catch (e) {}
        let g = null;
        try { g = window.__ps && window.__ps.g ? window.__ps.g() : null; } catch (e) {}
        if (!g || typeof g.lat !== 'number' || typeof g.lon !== 'number') return null;
        if (Date.now() - wxFailAt < 30 * 60000) return null;               // 刚失败过，半小时内不再重试
        const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 6000);
        try {
            const u = `https://api.open-meteo.com/v1/forecast?latitude=${g.lat}&longitude=${g.lon}&current=temperature_2m,apparent_temperature,weather_code,precipitation&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&past_days=1&forecast_days=1&timezone=auto`;
            const res = await fetch(u, { signal: ctrl.signal });
            const d = await res.json();
            if (!res.ok || !d || !d.current || !d.daily || !d.daily.time) { wxFailAt = Date.now(); return null; }
            const dl = d.daily, ti = dl.time.length - 1, yi = ti - 1;
            const w = {
                at: Date.now(), date: dl.time[ti],
                cur: { t: d.current.temperature_2m, feel: d.current.apparent_temperature, code: d.current.weather_code, rain: d.current.precipitation || 0 },
                today: { min: dl.temperature_2m_min[ti], max: dl.temperature_2m_max[ti], pop: dl.precipitation_probability_max ? dl.precipitation_probability_max[ti] : null },
                yMax: yi >= 0 ? dl.temperature_2m_max[yi] : null
            };
            try { localStorage.setItem(KEY_WX, JSON.stringify(w)); } catch (e) {}
            return w;
        } catch (e) { wxFailAt = Date.now(); return null; } finally { clearTimeout(timer); }
    }

    // 凑出「现在该提醒什么」（每条用 key 记着，只提醒一次）
    function collectReminders(wx) {
        const out = [], R = cfg.remind;
        if (R.meds) medItems(new Date()).forEach(it => out.push(it));   // 吃药最重要，排最前面
        if (R.period) {
            const s = periodInfo();
            if (s) {
                if (s.ongoing) {
                    if (s.day === 1) out.push({ key: 'period:d1:' + s.ongoing.start, icon: 'heart', title: '今天是经期第 1 天，辛苦啦', sub: '多喝点热的，肚子别着凉，累了就歇一歇 UmU' });
                    else if (s.day === 2) out.push({ key: 'period:d2:' + s.ongoing.start, icon: 'heart', title: '经期第 2 天，记得保暖', sub: '今天对自己温柔一点，我陪着你' });
                } else if (s.daysTo < 0 && s.daysTo >= -14) {
                    // 比预计晚了：用户可能忘了记录，轻轻提醒一下（不说吓人的话；只提醒两次，之后不再唠叨）
                    const late = -s.daysTo;
                    const stage = late <= 4 ? 'late1' : 'late2';
                    const title = s.enough ? '经期比预计晚了 ' + late + ' 天' : '距上次记录已经 ' + s.since + ' 天了';
                    const sub = late <= 4
                        ? '如果已经来了，记得去「健康」记录一下喔。周期本来就会有点浮动，不用担心'
                        : '如果来了别忘了记录，这样我的预测会更准～';
                    out.push({ key: 'period:' + stage + ':' + s.next, icon: 'heart', title, sub });
                } else if (s.enough) {
                    if (s.daysTo >= 0 && s.daysTo <= 1) out.push({ key: 'period:soon1:' + s.next, icon: 'heart', title: s.daysTo === 0 ? '预计今天经期会来' : '预计明天经期会来', sub: '先把小用品带在身上吧（预测仅供参考）' });
                    else if (s.daysTo > 1 && s.daysTo <= 3) out.push({ key: 'period:soon3:' + s.next, icon: 'heart', title: '经期预计 ' + s.daysTo + ' 天后会来', sub: '这几天别太累，先备好小用品（预测仅供参考）' });
                }
            }
        }
        if (R.calendar) {
            const now = new Date(), at = n => ymdOf(new Date(now.getFullYear(), now.getMonth(), now.getDate() + n));
            const evs = calEvents();
            const t0 = at(0), t1 = at(1), t3 = at(3);
            const today = evs.filter(e => evStartsOn(e, t0));
            if (today.length) out.push(calItem(today, 'today', t0));                       // 今天有安排（早上 8 点起就会说）
            if (now.getHours() >= 19) {                                                    // 明天有安排（晚上 7 点起才说，睡前提醒）
                const tom = evs.filter(e => evStartsOn(e, t1));
                if (tom.length) out.push(calItem(tom, 'tomorrow', t1));
            }
            evs.filter(e => isYearlyEv(e) && evStartsOn(e, t3)).forEach(e =>                // 每年重复的日子（纪念日）提前 3 天
                out.push({ key: 'cal:y3:' + t3 + ':' + (e.id || e.title), icon: 'heart', title: '「' + cut(e.title, 14) + '」还有 3 天', sub: e.note ? cut(e.note, 30) : '想想要怎么过吧～' }));
        }
        if (R.weather && wx && wx.today && wx.cur) {
            const R0 = Math.round, key = 'weather:' + ymdOf(new Date());
            const pop = wx.today.pop || 0, dMax = wx.yMax != null ? wx.today.max - wx.yMax : 0;
            if (wx.cur.rain > 0 || pop >= 60) out.push({ key, icon: 'umbrella', title: '今天可能会下雨', sub: pop ? '降水概率 ' + pop + '%，出门记得带伞～' : '这会儿正在下雨，出门记得带伞～' });
            else if (dMax <= -6) out.push({ key, icon: 'cold', title: '今天降温啦', sub: '最高 ' + R0(wx.today.max) + '°C，比昨天低 ' + Math.abs(R0(dMax)) + '°C，多穿一件' });
            else if (wx.today.min <= 8) out.push({ key, icon: 'cold', title: '今天好冷', sub: '最低只有 ' + R0(wx.today.min) + '°C，穿暖一点再出门' });
            else if (wx.today.max >= 33) out.push({ key, icon: 'sun', title: '今天好热', sub: '最高 ' + R0(wx.today.max) + '°C，多喝水，记得防晒' });
        }
        return out;
    }

    function inRemindHours() {
        const n = new Date(), m = n.getHours() * 60 + n.getMinutes();
        return m >= 8 * 60 && m <= 22 * 60 + 30;   // 早 8 点到晚 10:30 才会出来说话，不吵你睡觉
    }

    async function checkReminders() {
        if (!el || resting || !cfg.remind.on || !(cfg.remind.meds || cfg.remind.period || cfg.remind.calendar || cfg.remind.weather)) return;
        if (bubbleEl || radialEl || document.hidden || el.classList.contains('typing')) return;
        const wx = cfg.remind.weather ? await getWeather() : null;
        if (!el || resting || bubbleEl) return;
        const log = readRemindLog();
        const hoursOk = inRemindHours();                                   // 吃药不受「8 点~22:30」限制，其他提醒才受
        const next = collectReminders(wx).find(it => !log[it.key] && (hoursOk || it.anytime));
        if (next) showReminder(next, false);
    }

    function showReminder(item, preview) {
        if (!el || resting) return;
        closeBubble();
        if (!preview) { const log = readRemindLog(); log[item.key] = Date.now(); writeRemindLog(log); }
        bubbleEl = document.createElement('div');
        bubbleEl.className = 'dp-bubble wide';
        bubbleEl.innerHTML = `
            <div class="dp-bubble-head">
                <span class="dp-bubble-ico">${ICONS[item.icon] || ICONS.heart}</span>
                <div class="dp-bubble-text">
                    <div class="dp-bubble-title">${escHtml(item.title)}</div>
                    <div class="dp-bubble-sub">${escHtml(item.sub)}</div>
                </div>
            </div>
            <div class="dp-bubble-btns"><button type="button" class="dp-bubble-btn primary" data-dp="ok">知道啦</button></div>`;
        mountTop(bubbleEl);
        wake(); hop();
        positionBubble();
        bubbleEl.addEventListener('click', (e) => {
            if (!e.target.closest('[data-dp="ok"]')) return;
            closeBubble();
            if (!preview) setTimeout(checkReminders, 1500);   // 还有别的事的话，接着说
        });
        document.addEventListener('pointerdown', onDocPointerDownForBubble, true);
        bubbleTimer = setTimeout(closeBubble, REMIND_STAY_MS);
    }
    function onRemindVisible() { if (!document.hidden) setTimeout(checkReminders, 1200); }


    /* ---------- 长按展开快捷小圆钮（单击摸摸 / 双击休息 不变）---------- */
    const LONG_PRESS_MS = 520;     // 按住多久算「长按」
    const RADIAL_IDLE_MS = 10000;  // 展开后没人点，自动收起
    const BTN = 48;                // 小圆钮大小

    const goScreen = (id, render) => {
        try { if (render) render(); } catch (e) { console.warn('desk-pet nav render', e); }
        try { if (typeof switchScreen === 'function') switchScreen(id); } catch (e) { console.warn('desk-pet nav', e); }
    };
    function recentChat() {
        try {
            if (typeof currentChatId !== 'undefined' && currentChatId) {
                const type = (typeof currentChatType !== 'undefined' && currentChatType) || 'private';
                const list = type === 'group' ? db.groups : db.characters;
                if (Array.isArray(list) && list.some(c => c && c.id === currentChatId)) return { id: currentChatId, type };
            }
            // 刷新页面后「当前聊天」会清空：退而求其次，找最近有消息的那个聊天
            let best = null, bt = -1;
            [['private', db.characters], ['group', db.groups]].forEach(([type, list]) => (Array.isArray(list) ? list : []).forEach(c => {
                const h = c && c.history, t = h && h.length ? (h[h.length - 1].timestamp || 0) : 0;
                if (t > bt) { bt = t; best = { id: c.id, type }; }
            }));
            return best;
        } catch (e) { return null; }
    }
    function inRecentChatNow() {
        const room = document.getElementById('chat-room-screen');
        return !!(room && room.classList.contains('active'));
    }
    const RADIAL_ITEMS = [
        { id: 'chat', label: '聊天', name: '回到最近的聊天',
          icon: IC('<path d="M5 5h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-7l-4 3v-3H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2z"/>'),
          off: () => inRecentChatNow(),
          run: () => {
              const r = recentChat();
              if (r && typeof openChatRoom === 'function') openChatRoom(r.id, r.type);
              else goScreen('chat-list-screen');
          } },
        { id: 'world', label: '世界书', name: '世界书',
          icon: IC('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.8 3 2.8 15 0 18M12 3c-2.8 3-2.8 15 0 18"/>'),
          run: () => goScreen('world-book-screen', typeof renderWorldBookList === 'function' ? renderWorldBookList : null) },
        { id: 'api', label: 'API', name: 'API 设置',
          icon: IC('<path d="M9 7V3M15 7V3M7 7h10v4a5 5 0 0 1-10 0z"/><path d="M12 16v5"/>'),
          run: () => goScreen('api-settings-screen') },
        { id: 'custom', label: '自定义', name: '自定义',
          icon: IC('<path d="M12 3a9 9 0 1 0 0 18c1.2 0 1.8-.8 1.8-1.7 0-1-.9-1.4-.9-2.3 0-.9.7-1.5 1.7-1.5H17a4 4 0 0 0 4-4C21 7 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10.5" cy="7.2" r="1"/><circle cx="15" cy="7.8" r="1"/>'),
          run: () => goScreen('customize-screen', typeof renderCustomizeForm === 'function' ? renderCustomizeForm : null) },
        { id: 'tutorial', label: '教程', name: '教程',
          icon: IC('<path d="M3 5.5C5.5 4 9 4 12 6c3-2 6.5-2 9-.5V19c-2.5-1.5-6-1.5-9 .5-3-2-6.5-2-9-.5z"/><path d="M12 6v13.5"/>'),
          run: () => goScreen('tutorial-screen', typeof renderTutorialContent === 'function' ? renderTutorialContent : null) },
        { id: 'console', label: '控制台', name: '控制台',
          icon: IC('<rect x="3" y="4.5" width="18" height="15" rx="3"/><path d="M7.5 10l3 2.5-3 2.5M13 15h4"/>'),
          run: () => goScreen('console-screen') }
    ];

    // 画面里所有「碰不到猫猫」的位置中，挑最靠近猫猫、又朝着屏幕中间的 n 个，彼此隔开（角落 / 贴边、弧排不下时用）
    function clusterPoints(n, cx, cy, halfW, halfH, pref, bd) {
        const cand = [];
        for (let x = bd.minX; x <= bd.maxX; x += 10) for (let y = bd.minY; y <= bd.maxY; y += 10) {
            const ed = Math.hypot(Math.max(Math.abs(x - cx) - halfW, 0), Math.max(Math.abs(y - cy) - halfH, 0));   // 圆钮中心到猫猫的距离
            if (ed < BTN / 2 + 6) continue;
            let diff = Math.abs(Math.atan2(y - cy, x - cx) - pref); if (diff > Math.PI) diff = 2 * Math.PI - diff;
            cand.push({ x, y, score: Math.abs(ed - (BTN / 2 + 10)) + diff * 22 });
        }
        cand.sort((a, b) => a.score - b.score);
        const out = [];
        for (const c of cand) {
            if (out.every(p => Math.hypot(p.x - c.x, p.y - c.y) >= BTN + 6)) { out.push(c); if (out.length === n) return out; }
        }
        return null;
    }

    // 算 6 个小圆钮的位置：在猫猫周围「朝屏幕中间」的一侧排成一道弧，保证都在看得见的画面里、不压在猫猫身上
    function radialLayout(n) {
        const vv = window.visualViewport;
        const o = vvOff();
        const vw = vv ? vv.width : window.innerWidth, vh = vv ? vv.height : window.innerHeight;
        const minX = o.x + 6 + BTN / 2, maxX = o.x + vw - 6 - BTN / 2;
        const minY = o.y + 6 + BTN / 2, maxY = o.y + vh - 6 - BTN / 2;
        const r = el.getBoundingClientRect();
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const pref = Math.atan2((o.y + vh / 2) - cy, (o.x + vw / 2) - cx);
        const SPREAD = 34 * Math.PI / 180;
        const make = (R, base) => Array.from({ length: n }, (_, i) => {
            const th = base + (i - (n - 1) / 2) * SPREAD;
            return { x: cx + Math.cos(th) * R * 1.2, y: cy + Math.sin(th) * R };
        });
        const hw0 = r.width / 2, hh0 = r.height / 2;
        const fits = pts => pts.every(p => p.x >= minX && p.x <= maxX && p.y >= minY && p.y <= maxY &&
            Math.hypot(Math.max(Math.abs(p.x - cx) - hw0, 0), Math.max(Math.abs(p.y - cy) - hh0, 0)) >= BTN / 2 + 4);
        // 先试「朝屏幕中间」的一道弧；放不下（猫猫在角落 / 边缘）就把弧左右转一转、半径放大一点，直到整道弧都在画面里
        let pts = null;
        search:
        for (let k = 0; k <= 12; k++) {
            for (const sign of (k === 0 ? [1] : [1, -1])) {
                const base = pref + sign * k * 10 * Math.PI / 180;
                for (let R = 92; R <= 150; R += 6) {
                    const t = make(R, base);
                    if (fits(t)) { pts = t; break search; }
                }
            }
        }
        // 角落 / 贴边放不下一道弧：改成在猫猫身边「空着的地方」挑 6 个点
        if (!pts) pts = clusterPoints(n, cx, cy, r.width / 2, r.height / 2, pref, { minX, maxX, minY, maxY });
        if (!pts) pts = make(92, pref).map(p => ({ x: Math.min(maxX, Math.max(minX, p.x)), y: Math.min(maxY, Math.max(minY, p.y)) }));   // 屏幕实在太小：夹进画面里
        // 读起来顺：猫猫在左右两侧时从上到下，在上下两侧时从左到右
        if (Math.abs(Math.cos(pref)) >= Math.abs(Math.sin(pref))) pts.sort((a, b) => a.y - b.y);
        else pts.sort((a, b) => a.x - b.x);
        return { pts, cx, cy };
    }

    function openRadial() {
        if (!el || resting || !cfg.quick || radialEl) return;
        closeBubble();
        const { pts, cx, cy } = radialLayout(RADIAL_ITEMS.length);
        radialEl = document.createElement('div');
        radialEl.className = 'dp-radial';
        radialEl.setAttribute('role', 'menu');
        radialEl.innerHTML = RADIAL_ITEMS.map((it, i) => {
            const p = pts[i], off = it.off && it.off();
            return `<button type="button" class="dp-radial-btn${off ? ' off' : ''}" role="menuitem" data-act="${it.id}" aria-label="${escHtml(it.name)}"` +
                ` style="left:${p.x.toFixed(1)}px;top:${p.y.toFixed(1)}px;--dx:${(cx - p.x).toFixed(1)}px;--dy:${(cy - p.y).toFixed(1)}px;--dl:${i * 28}ms">` +
                `<span class="dp-radial-ico">${it.icon}</span><span class="dp-radial-lab">${escHtml(it.label)}</span></button>`;
        }).join('');
        mountTop(radialEl, { bare: true });
        el.classList.add('happy');
        void radialEl.offsetWidth;
        radialEl.classList.add('open');
        radialEl.addEventListener('click', onRadialClick);
        document.addEventListener('pointerdown', onDocPointerDownForRadial, true);
        document.addEventListener('keydown', onRadialKey, true);
        radialTimer = setTimeout(closeRadial, RADIAL_IDLE_MS);
        try { if (navigator.vibrate) navigator.vibrate(12); } catch (e) {}
    }
    function closeRadial() {
        clearTimeout(radialTimer);
        document.removeEventListener('pointerdown', onDocPointerDownForRadial, true);
        document.removeEventListener('keydown', onRadialKey, true);
        if (el) el.classList.remove('happy');
        const node = radialEl;
        radialEl = null;
        if (!node) return;
        node.classList.remove('open');
        setTimeout(() => { try { if (node.hidePopover) node.hidePopover(); } catch (e) {} node.remove(); }, 220);
    }
    function onRadialClick(e) {
        const b = e.target.closest('.dp-radial-btn');
        if (!b || b.classList.contains('off')) return;
        const it = RADIAL_ITEMS.find(x => x.id === b.dataset.act);
        closeRadial();
        if (it) setTimeout(() => it.run(), 60);
    }
    function onDocPointerDownForRadial(e) {
        if (radialEl && radialEl.contains(e.target)) return;
        if (el && el.contains(e.target)) swallowTap = true;   // 点在猫猫身上只是「收起菜单」，不算摸摸
        closeRadial();
    }
    function onRadialKey(e) { if (e.key === 'Escape') closeRadial(); }

    /* ---------- 开 / 关 ---------- */
    function create() {
        if (el) return;
        resting = false;
        el = document.createElement('div');
        el.id = 'umu-desk-pet';
        el.setAttribute('role', 'img');
        el.setAttribute('aria-label', 'UmU 猫猫桌宠（双击可以让它休息）');
        el.innerHTML = `<div class="dp-hop"><div class="dp-breathe">${SVG}</div></div>`;
        keyEls = Array.from(el.querySelectorAll('.dp-key'));

        const d = dims();
        el.style.width = d.w + 'px';
        el.style.height = d.h + 'px';
        el.classList.toggle('black', cfg.color === 'black');
        applyOpacity();
        mountTop(el, { bare: true });
        bornAt = Date.now();

        const saved = readPos();
        if (saved && typeof saved.x === 'number') {
            setLogical(saved.x, saved.y, false, false);
        } else {
            setLogical(window.innerWidth - d.w - 14, window.innerHeight - d.h - 110, false);
        }

        bindDrag();
        document.addEventListener('keydown', onKeyDown, true);
        document.addEventListener('pointermove', onPointerMove, { passive: true });
        document.addEventListener('pointerdown', onPointerDownAny, { capture: true, passive: true });
        window.addEventListener('resize', onResize);
        document.addEventListener('focusin', onFocusChange);
        document.addEventListener('focusout', onFocusChange);
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', render);
            window.visualViewport.addEventListener('scroll', render);
        }
        syncStable();
        document.addEventListener('visibilitychange', onRemindVisible);
        remindTimer = setInterval(checkReminders, REMIND_EVERY_MS);
        setTimeout(checkReminders, 4000);
        window.addEventListener('scroll', guard, true);
        guardTimer = setInterval(guard, 400);
        rafId = requestAnimationFrame(loop);
        wake();
    }

    function destroy() {
        closeRadial();
        document.removeEventListener('keydown', onKeyDown, true);
        document.removeEventListener('pointermove', onPointerMove);
        document.removeEventListener('pointerdown', onPointerDownAny, true);
        window.removeEventListener('resize', onResize);
        document.removeEventListener('focusin', onFocusChange);
        document.removeEventListener('focusout', onFocusChange);
        if (window.visualViewport) {
            window.visualViewport.removeEventListener('resize', render);
            window.visualViewport.removeEventListener('scroll', render);
        }
        window.removeEventListener('scroll', guard, true);
        document.removeEventListener('visibilitychange', onRemindVisible);
        clearInterval(remindTimer);
        clearInterval(guardTimer);
        cancelAnimationFrame(rafId);
        target = null;
        clearTimeout(sleepTimer); clearTimeout(typingTimer); clearTimeout(happyTimer);
        closeBubble();
        document.querySelectorAll('.dp-fly').forEach(n => n.remove());
        if (el) { el.remove(); el = null; }
        keyEls = [];
        resting = false;
    }

    function setEnabled(v) {
        on = !!v;
        writeOn(on);
        if (on) create(); else destroy();
        refreshUI();
    }

    function setOpacity(v) {
        const o = Math.max(OP_MIN, Math.min(OP_MAX, Math.round(Number(v) || OP_MAX)));
        cfg.opacity = o;
        saveCfg();
        applyOpacity();
        return o;
    }

    function setSize(px) {
        const s = Math.max(SIZE_MIN, Math.min(SIZE_MAX, Math.round(Number(px) || SIZE_DEFAULT)));
        cfg.size = s;
        saveCfg();
        applyCfg();
        return s;
    }

    function setColor(c) {
        cfg.color = (c === 'black') ? 'black' : 'white';
        saveCfg();
        applyCfg();
        refreshUI();
    }

    /* ---------- 设置：个性化里的一行 + 点开的弹窗 ---------- */
    function sizeLabel() { return (cfg.size / SIZE_BASE).toFixed(1) + 'x'; }
    function subText() { return on ? ('已开启 · ' + (cfg.color === 'black' ? '黑猫' : '白猫')) : '未开启'; }

    // 个性化列表里的那一行（跟「自定义图标」「聊天拓展面板」同一个样子）
    function rowHTML() {
        return `
        <div class="kkt-item" id="desk-pet-row" onclick="openDeskPetModal()" style="cursor: pointer;">
            <div class="kkt-item-icon" style="background: transparent; color: #FF9F0A;">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20c-1-4 0-9 3-11l1-5 4 3 4-3 1 5c3 2 4 7 3 11z"></path><path d="M9 14v1.5a1.5 1.5 0 0 0 3 0V14"></path><path d="M12 14v1.5a1.5 1.5 0 0 0 3 0V14"></path></svg>
            </div>
            <div class="kkt-item-content">
                <div class="kkt-item-title">UmU 桌宠</div>
                <div class="kkt-item-subtitle" id="desk-pet-row-sub">${subText()}</div>
            </div>
            <span class="kkt-arrow">›</span>
        </div>`;
    }

    function modalBodyHTML() {
        return `
        <div class="dp-m-row">
            <div>
                <div class="dp-m-title">显示桌宠</div>
                <div class="dp-m-sub">会跟着你敲键盘、看着鼠标的猫猫</div>
            </div>
            <label class="kkt-switch">
                <input type="checkbox" id="desk-pet-switch" ${on ? 'checked' : ''}>
                <span class="kkt-slider"></span>
            </label>
        </div>
        <div id="desk-pet-opts" class="${on ? '' : 'dp-m-off'}">
            <div class="dp-m-row">
                <div>
                    <div class="dp-m-title">猫猫颜色</div>
                    <div class="dp-m-sub">白猫 / 黑猫</div>
                </div>
                <div class="dp-seg" role="group" aria-label="猫猫颜色">
                    <button type="button" class="dp-seg-btn${cfg.color === 'white' ? ' active' : ''}" data-dp-color="white">白猫</button>
                    <button type="button" class="dp-seg-btn${cfg.color === 'black' ? ' active' : ''}" data-dp-color="black">黑猫</button>
                </div>
            </div>
            <div class="dp-m-row dp-m-col">
                <div class="dp-m-head">
                    <div>
                        <div class="dp-m-title">猫猫大小</div>
                        <div class="dp-m-sub">拖动调整桌宠的大小</div>
                    </div>
                    <span class="dp-m-val" id="desk-pet-size-value">${sizeLabel()}</span>
                </div>
                <input type="range" id="desk-pet-size" min="${SIZE_MIN}" max="${SIZE_MAX}" step="4" value="${cfg.size}">
            </div>
            <div class="dp-m-row dp-m-col">
                <div class="dp-m-head">
                    <div>
                        <div class="dp-m-title">猫猫透明度</div>
                        <div class="dp-m-sub">调低一点，猫猫会变得淡淡的</div>
                    </div>
                    <span class="dp-m-val" id="desk-pet-opacity-value">${cfg.opacity}%</span>
                </div>
                <input type="range" id="desk-pet-opacity" min="${OP_MIN}" max="${OP_MAX}" step="5" value="${cfg.opacity}">
            </div>
            <div class="dp-m-row">
                <div>
                    <div class="dp-m-title">长按快捷菜单</div>
                    <div class="dp-m-sub">长按猫猫，在身边展开聊天、世界书、API 等小圆钮</div>
                </div>
                <label class="kkt-switch">
                    <input type="checkbox" id="desk-pet-quick" ${cfg.quick ? 'checked' : ''}>
                    <span class="kkt-slider"></span>
                </label>
            </div>
            <div class="dp-m-row">
                <div>
                    <div class="dp-m-title">贴心提醒</div>
                    <div class="dp-m-sub">吃药、经期、行程、天气，猫猫会轻轻告诉你</div>
                </div>
                <label class="kkt-switch">
                    <input type="checkbox" id="desk-pet-rm-on" ${cfg.remind.on ? 'checked' : ''}>
                    <span class="kkt-slider"></span>
                </label>
            </div>
            <div id="desk-pet-rm-opts" class="${cfg.remind.on ? '' : 'dp-m-off'}">
                <div class="dp-m-row">
                    <div>
                        <div class="dp-m-title">吃药提醒</div>
                        <div class="dp-m-sub">到点提醒一下就好，吃没吃由 TA 帮你记（读「健康」里的用药）</div>
                    </div>
                    <label class="kkt-switch">
                        <input type="checkbox" id="desk-pet-rm-meds" ${cfg.remind.meds ? 'checked' : ''}>
                        <span class="kkt-slider"></span>
                    </label>
                </div>
                <div class="dp-m-row">
                    <div>
                        <div class="dp-m-title">经期提醒</div>
                        <div class="dp-m-sub">快来了、晚了、第 1–2 天（读「健康」里的记录）</div>
                    </div>
                    <label class="kkt-switch">
                        <input type="checkbox" id="desk-pet-rm-period" ${cfg.remind.period ? 'checked' : ''}>
                        <span class="kkt-slider"></span>
                    </label>
                </div>
                <div class="dp-m-row">
                    <div>
                        <div class="dp-m-title">行程提醒</div>
                        <div class="dp-m-sub">今天、明天有安排，纪念日提前 3 天（读「日历」里的事项）</div>
                    </div>
                    <label class="kkt-switch">
                        <input type="checkbox" id="desk-pet-rm-calendar" ${cfg.remind.calendar ? 'checked' : ''}>
                        <span class="kkt-slider"></span>
                    </label>
                </div>
                <div class="dp-m-row">
                    <div>
                        <div class="dp-m-title">天气提醒</div>
                        <div class="dp-m-sub">下雨、降温、很冷、很热（要在「陪伴」设好城市）</div>
                    </div>
                    <label class="kkt-switch">
                        <input type="checkbox" id="desk-pet-rm-weather" ${cfg.remind.weather ? 'checked' : ''}>
                        <span class="kkt-slider"></span>
                    </label>
                </div>
                <div class="dp-m-row">
                    <div>
                        <div class="dp-m-title">看看提醒的样子</div>
                        <div class="dp-m-sub">猫猫早上 8 点到晚上 10:30 才会出来提醒</div>
                    </div>
                    <button type="button" class="dp-bubble-btn" data-dp-test="1" style="flex:0 0 auto;padding:7px 14px;">看看</button>
                </div>
            </div>
        </div>
        <div class="dp-m-tip">小提示：双击猫猫，可以让它去休息～</div>`;
    }

    function ensureModal() {
        let m = document.getElementById('desk-pet-modal');
        if (m) return m;
        m = document.createElement('div');
        m.id = 'desk-pet-modal';
        m.className = 'modal-overlay';
        m.innerHTML = `
            <div class="modal-window" style="max-height: 80vh; overflow-y: auto;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                    <h3 style="margin: 0;">UmU 桌宠</h3>
                    <button type="button" class="icon-btn-simple" data-dp-close="1">✕</button>
                </div>
                <div class="dp-m-body"></div>
            </div>`;
        document.body.appendChild(m);
        return m;
    }

    function renderModalBody() {
        const m = document.getElementById('desk-pet-modal');
        if (!m) return;
        const body = m.querySelector('.dp-m-body');
        if (body) body.innerHTML = modalBodyHTML();
    }

    // 开关 / 颜色变了，顺手同步弹窗和设置列表那一行的文字
    function refreshUI() {
        const sub = document.getElementById('desk-pet-row-sub');
        if (sub) sub.textContent = subText();
        const m = document.getElementById('desk-pet-modal');
        if (m && m.classList.contains('visible')) renderModalBody();
    }

    window.openDeskPetModal = function () {
        const m = ensureModal();
        renderModalBody();
        m.classList.add('visible');
    };

    document.addEventListener('click', (e) => {
        const t = e.target;
        if (!t || !t.closest) return;
        // 关闭弹窗：点 ✕ 或点遮罩
        if (t.id === 'desk-pet-modal' || t.closest('[data-dp-close]')) {
            const m = document.getElementById('desk-pet-modal');
            if (m) m.classList.remove('visible');
            return;
        }
        if (t.closest('[data-dp-test]')) {
            showReminder({ title: '这是提醒的样子', sub: '经期、天气的小提醒，会像这样出现在我头上 UmU', icon: 'heart' }, true);
            return;
        }
        const b = t.closest('.dp-seg-btn');
        if (b) {
            setColor(b.dataset.dpColor);
        }
    });
    document.addEventListener('change', (e) => {
        const id = e.target && e.target.id;
        if (id === 'desk-pet-switch') setEnabled(e.target.checked);
        else if (id === 'desk-pet-rm-on') {
            cfg.remind.on = e.target.checked; saveCfg();
            const o = document.getElementById('desk-pet-rm-opts');
            if (o) o.classList.toggle('dp-m-off', !cfg.remind.on);
            if (!cfg.remind.on) closeBubble(); else setTimeout(checkReminders, 600);
        } else if (id === 'desk-pet-quick') {
            cfg.quick = e.target.checked; saveCfg(); if (!cfg.quick) closeRadial();
        } else if (id === 'desk-pet-rm-meds' || id === 'desk-pet-rm-period' || id === 'desk-pet-rm-calendar' || id === 'desk-pet-rm-weather') {
            cfg.remind[id.replace('desk-pet-rm-', '')] = e.target.checked; saveCfg();
        }
    });
    document.addEventListener('input', (e) => {
        if (e.target && e.target.id === 'desk-pet-size') {
            setSize(e.target.value);
            const v = document.getElementById('desk-pet-size-value');
            if (v) v.textContent = sizeLabel();
        }
        if (e.target && e.target.id === 'desk-pet-opacity') {
            const o = setOpacity(e.target.value);
            const v = document.getElementById('desk-pet-opacity-value');
            if (v) v.textContent = o + '%';
        }
    });

    window.deskPetRowHTML = rowHTML;
    window.deskPet = {
        enable: () => setEnabled(true),
        disable: () => setEnabled(false),
        isEnabled: () => on,
        setSize, setColor, setOpacity
    };


    // 启动：按上次的设置恢复
    loadCfg();
    on = readOn();
    if (on) {
        if (document.body) create();
        else document.addEventListener('DOMContentLoaded', create);
    }
})();
