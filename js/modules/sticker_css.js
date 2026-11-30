// 表情包匹配弹窗：自定义 CSS（设置里「匹配弹窗位置」下面那一栏）
// 数据：chat.stickerPopupCss（'' = 用默认）。只把和默认不一样的写法生效，所以日间 / 夜间 / 深色模式下没改的部分都保持原样。
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const DEFAULT_CSS = `/* 表情包匹配弹窗样式：直接改下面的值，保存后生效。
   #sticker-match-popup   整个弹窗（高度、底色、边框、圆角、阴影）
   #sticker-match-list    里面横向排列的那一行（gap 是格子间距）
   .sticker-match-item    每一个表情包格子
   .sticker-match-item img  表情图
   .sticker-match-item span 表情名
   弹窗设为夜间时，会额外读取 body.sticker-dark 开头的两段 */
#sticker-match-popup { height: 96px; padding: 6px 8px; background: rgba(255,255,255,0.97); border: 1px solid rgba(0,0,0,0.08); border-radius: 12px; box-shadow: 0 4px 18px rgba(0,0,0,0.12); }
#sticker-match-list { gap: 8px; }
.sticker-match-item { width: 74px; border-radius: 9px; background: rgba(0,0,0,0.035); color: inherit; }
.sticker-match-item img { width: 40px; height: 40px; border-radius: 6px; }
.sticker-match-item span { font-size: 10px; }

/* 夜间 */
body.sticker-dark #sticker-match-popup { background: rgba(38,40,45,0.97); border-color: rgba(255,255,255,0.1); box-shadow: 0 4px 18px rgba(0,0,0,0.45); color: #e4e6ea; }
body.sticker-dark .sticker-match-item { background: rgba(255,255,255,0.08); color: #d8dbe0; }
`;

    if (!$('sticker-css-ui-style')) {
        const st = document.createElement('style');
        st.id = 'sticker-css-ui-style';
        st.textContent = `
        .kkt-group:has(#setting-sticker-match-enabled:not(:checked)) #sticker-css-fold,
        .kkt-group:has(#setting-sticker-match-enabled:not(:checked)) #sticker-preset-fold { display: none; }
        #sticker-css-fold .sc-box { display: flex; flex-direction: column; gap: 10px; }
        #sticker-css-fold .sc-actions { display: flex; justify-content: space-between; align-items: center; gap: 10px; font-size: 11px; color: #999; }
        #sticker-css-fold .pin-css-textarea { min-height: 200px; }`;
        document.head.appendChild(st);
    }

    // ---- 只保留和默认不一样的声明 ----
    function parse(css) {
        const out = [];
        String(css).replace(/\/\*[\s\S]*?\*\//g, '').replace(/([^{}]+)\{([^{}]*)\}/g, (m, sel, body) => {
            const decl = [];
            body.split(';').forEach(d => {
                const i = d.indexOf(':'); if (i < 0) return;
                const k = d.slice(0, i).trim().toLowerCase(), v = d.slice(i + 1).trim();
                if (k) decl.push([k, v.replace(/\s+/g, ' ')]);
            });
            out.push([sel.trim().replace(/\s+/g, ' '), decl]);
            return m;
        });
        return out;
    }
    let defMap = null;
    function defaults() {
        if (defMap) return defMap;
        defMap = {};
        parse(DEFAULT_CSS).forEach(([sel, decl]) => { (defMap[sel] = defMap[sel] || {}); decl.forEach(([k, v]) => { defMap[sel][k] = v; }); });
        return defMap;
    }
    function effective(css) {
        if (!css || !css.trim()) return '';
        if (css.indexOf('@') >= 0) return css;   // 带 @media 等的，原样生效
        const dm = defaults(), parts = [];
        parse(css).forEach(([sel, decl]) => {
            const keep = decl.filter(([k, v]) => !(dm[sel] && dm[sel][k] === v));
            if (keep.length) parts.push(`${sel} { ${keep.map(([k, v]) => `${k}: ${v}`).join('; ')}; }`);
        });
        return parts.join('\n');
    }
    function apply(c) {
        let st = $('sticker-popup-user-css');
        const txt = c && c.stickerMatchEnabled && c.stickerPopupCss ? effective(String(c.stickerPopupCss)) : '';
        if (!txt) { if (st) st.remove(); return; }
        if (!st) { st = document.createElement('style'); st.id = 'sticker-popup-user-css'; document.head.appendChild(st); }
        st.textContent = txt;
    }

    window.stickerCssLoadSettings = function (c) {
        const ta = $('setting-sticker-css'); if (!ta) return;
        ta.value = c.stickerPopupCss || DEFAULT_CSS;
        fillPresetSelect(c.stickerPresetId);
        if (typeof window.refreshStickerTheme === 'function') window.refreshStickerTheme();
    };
    window.stickerCssSaveSettings = function (c) {
        const ta = $('setting-sticker-css'); if (!ta) return;
        const v = ta.value;
        c.stickerPopupCss = (!v.trim() || v.trim() === DEFAULT_CSS.trim()) ? '' : v;
        const sel = $('setting-sticker-preset'); if (sel) c.stickerPresetId = sel.value;
        apply(c);
    };

    // ---- 预设（和置顶消息一样：存为新预设 / 覆盖 / 重命名 / 删除）----
    // 预设会记住：日间/夜间、弹窗位置、自定义样式。预设存在 db.stickerPresets（跟着备份走）；每个聊天记住自己用的预设 chat.stickerPresetId
    try { if (typeof globalSettingKeys !== 'undefined' && Array.isArray(globalSettingKeys) && globalSettingKeys.indexOf('stickerPresets') < 0) globalSettingKeys.push('stickerPresets'); } catch (e) {}
    const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    const presets = () => { if (!Array.isArray(db.stickerPresets)) db.stickerPresets = []; return db.stickerPresets; };
    const toast = (m) => { if (typeof showToast === 'function') showToast(m); };
    const save = () => { try { if (typeof saveData === 'function') return saveData(); } catch (e) {} };
    const uid = () => 'stk_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const chatNow = () => {
        try {
            if (typeof currentChatId === 'undefined' || !currentChatId) return null;
            return currentChatType === 'private' ? db.characters.find(c => c.id === currentChatId) : null;
        } catch (e) { return null; }
    };
    const DARK_KEY = 'uwu_sticker_dark';   // 和 sticker_theme.js 用同一个开关
    const getDark = () => { try { return localStorage.getItem(DARK_KEY) === '1'; } catch (e) { return false; } };
    const setDark = (v) => {
        try { localStorage.setItem(DARK_KEY, v ? '1' : '0'); } catch (e) {}
        if (typeof window.refreshStickerTheme === 'function') window.refreshStickerTheme();
        else document.body.classList.toggle('sticker-dark', !!v);
    };
    const clampPos = (v) => { const n = parseInt(v, 10); return Math.min(220, Math.max(-100, Number.isFinite(n) ? n : 0)); };
    function setPosUi(v) {
        const n = clampPos(v);
        const sl = $('setting-sticker-match-position');
        if (sl) { sl.value = n; sl.dispatchEvent(new Event('input', { bubbles: true })); }   // 会同步数字并刷新弹窗
        const lab = $('setting-sticker-match-position-value'); if (lab) lab.textContent = String(n);
        return n;
    }
    // 表单里当前的样式值（预设保存的就是这三项）
    function formStyle() {
        const ta = $('setting-sticker-css');
        const v = ta ? ta.value : '';
        const sl = $('setting-sticker-match-position');
        return {
            dark: getDark(),
            position: clampPos(sl ? sl.value : 0),
            css: (!v.trim() || v.trim() === DEFAULT_CSS.trim()) ? '' : v
        };
    }
    function fillForm(p) {
        setPosUi(p.position == null ? 0 : p.position);
        setDark(!!p.dark);
        const ta = $('setting-sticker-css'); if (ta) ta.value = p.css || DEFAULT_CSS;
    }
    function fillPresetSelect(selId) {
        const sel = $('setting-sticker-preset'); if (!sel) return;
        sel.innerHTML = '<option value="">不使用预设（自定义）</option>' + presets().map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
        sel.value = selId || '';
        if (sel.value !== (selId || '')) sel.value = '';
        const nm = $('sticker-preset-name'); if (nm) { const cur = presets().find(x => x.id === sel.value); nm.textContent = cur ? cur.name : '未使用'; }
        const has = !!sel.value;
        ['sticker-preset-save', 'sticker-preset-rename', 'sticker-preset-del'].forEach(id => { const b = $(id); if (b) b.disabled = !has; });
    }
    // 切换预设：马上套用到当前聊天并保存（“保存所有更改”也会存同样的值）
    function applyPresetNow(id) {
        const p = presets().find(x => x.id === id);
        const c = chatNow();
        if (p) fillForm(p);
        if (c) {
            c.stickerPresetId = p ? p.id : '';
            if (p) { c.stickerMatchPosition = clampPos(p.position); c.stickerPopupCss = p.css || ''; }
            save(); apply(c);
        }
        fillPresetSelect(p ? p.id : '');
    }

    document.addEventListener('change', (e) => {
        if (e.target && e.target.id === 'setting-sticker-preset') applyPresetNow(e.target.value);
    });
    document.addEventListener('click', (e) => {
        const t = e.target && e.target.closest ? e.target : null; if (!t) return;
        const sel = $('setting-sticker-preset');
        if (t.closest('#sticker-preset-new')) {
            const name = (prompt('给这套表情包弹窗样式取个名字', '') || '').trim().slice(0, 20);
            if (!name) return;
            const p = Object.assign({ id: uid(), name }, formStyle());
            presets().push(p); save();
            const c = chatNow(); if (c) { c.stickerPresetId = p.id; save(); }
            fillPresetSelect(p.id); toast('已保存为新预设');
            return;
        }
        if (!sel || !sel.value) return;
        const cur = presets().find(x => x.id === sel.value); if (!cur) return;
        if (t.closest('#sticker-preset-save')) {
            if (!confirm(`用当前样式覆盖预设「${cur.name}」？`)) return;
            Object.assign(cur, formStyle()); save(); toast('已更新预设');
        } else if (t.closest('#sticker-preset-rename')) {
            const name = (prompt('预设名称', cur.name) || '').trim().slice(0, 20);
            if (!name) return;
            cur.name = name; save(); fillPresetSelect(cur.id);
        } else if (t.closest('#sticker-preset-del')) {
            if (!confirm(`删除预设「${cur.name}」？已套用的样式不会改变。`)) return;
            db.stickerPresets = presets().filter(x => x.id !== cur.id);
            (db.characters || []).forEach(ch => { if (ch.stickerPresetId === cur.id) ch.stickerPresetId = ''; });
            save(); fillPresetSelect('');
        }
    });

    document.addEventListener('click', (e) => {
        if (e.target.closest && e.target.closest('#setting-sticker-css-reset')) {
            const ta = $('setting-sticker-css'); if (ta) ta.value = DEFAULT_CSS;
        }
    });

    // 打开聊天时套用这个聊天的弹窗样式
    (function () {
        const o = window.openChatRoom;
        if (typeof o !== 'function' || o.__stickerCss) return;
        const w = function (chatId, type) {
            const r = o.apply(this, arguments);
            try {
                const c = type === 'private' && window.db && Array.isArray(db.characters) ? db.characters.find(x => x.id === chatId) : null;
                apply(c);
            } catch (e) { console.warn('[sticker css]', e); }
            return r;
        };
        w.__stickerCss = true;
        window.openChatRoom = w;
    })();
})();
