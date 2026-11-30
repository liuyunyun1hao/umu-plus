// --- 自定义气泡：代码框放大编辑 (css_zoom_editor.js) ---
// 在「搜索替换」按钮旁加一个放大镜(+)按钮，点开后是一个放大的代码框弹窗（非全屏）。
// 弹窗里自带完整的搜索/替换，打开时会把原来工具栏里的搜索词、替换词、展开状态一起带过去，
// 关闭时再带回来。弹窗里的修改会实时同步回原文本框（并触发 input 事件，预览照常更新）。
// 依赖：settings_chat.js 里的 initTextareaSearchReplace、utils.js 里的 showToast。
(function () {
    'use strict';

    const MODAL_ID = 'css-zoom-modal';
    const TA_ID = 'css-zoom-textarea';
    const TB_ID = 'css-zoom-toolbar';

    let modal = null, zoomTa = null, toolbar = null;
    let srcTa = null, srcToolbar = null;
    let built = false;

    const SVG = (w, inner) => `<svg viewBox="0 0 24 24" width="${w}" height="${w}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${inner}</svg>`;

    const SELECTOR_BTN = `<button type="button" class="toolbar-toggle-btn toolbar-selector-btn" title="选择器列表">${SVG(16, '<line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line>')}</button>`;

    function injectStyle() {
        if (document.getElementById('css-zoom-style')) return;
        const st = document.createElement('style');
        st.id = 'css-zoom-style';
        st.textContent = `
#${MODAL_ID}{display:none;position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:10050;align-items:center;justify-content:center;padding:12px;box-sizing:border-box}
#${MODAL_ID}.visible{display:flex}
#${MODAL_ID} .css-zoom-window{width:100%;max-width:640px;max-height:88vh;max-height:88dvh;display:flex;flex-direction:column;box-sizing:border-box;overflow:hidden}
#${MODAL_ID} .css-zoom-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}
#${MODAL_ID} .css-zoom-head h3{margin:0;font-size:15px}
#${MODAL_ID} .css-zoom-close{color:#999 !important;background:transparent}
#${MODAL_ID} .css-zoom-close:active{color:#777 !important}
#${MODAL_ID} .textarea-edit-toolbar{margin-bottom:8px}
#${MODAL_ID} .toolbar-top{display:flex;align-items:center;gap:8px;width:100%}
#${MODAL_ID} .toolbar-top .css-zoom-hint{margin-left:auto;font-size:11px;color:#999}
#${TA_ID}{display:block;width:100%;box-sizing:border-box;height:56vh;height:56dvh;min-height:180px;resize:none;border:1px solid #eee;border-radius:8px;padding:8px 10px;font-family:ui-monospace,SFMono-Regular,Menlo,Consolas,monospace;font-size:12.5px;line-height:1.55;tab-size:2;-webkit-tab-size:2}
@media (max-height:560px){#${TA_ID}{height:42vh;height:42dvh}}
`;
        document.head.appendChild(st);
    }

    function build() {
        if (built) return;
        injectStyle();
        modal = document.createElement('div');
        modal.id = MODAL_ID;
        modal.className = 'modal-overlay';
        modal.innerHTML = `
<div class="modal-window css-zoom-window">
  <div class="css-zoom-head">
    <h3>放大编辑</h3>
    <button type="button" class="icon-btn-simple css-zoom-close" aria-label="关闭">✕</button>
  </div>
  <div class="textarea-edit-toolbar" id="${TB_ID}">
    <div class="toolbar-top">
      <button type="button" class="toolbar-toggle-btn" title="搜索与替换">${SVG(16, '<circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line>')}</button>
      <span class="css-zoom-hint">修改会实时同步</span>${SELECTOR_BTN}
    </div>
    <div class="toolbar-main-box" style="display:none;">
      <div class="toolbar-search-row">
        <input type="text" class="toolbar-search-input" placeholder="搜索...">
        <span class="toolbar-match-count">0/0</span>
        <button type="button" class="toolbar-prev-btn" title="上一个">${SVG(14, '<polyline points="18 15 12 9 6 15"></polyline>')}</button>
        <button type="button" class="toolbar-next-btn" title="下一个">${SVG(14, '<polyline points="6 9 12 15 18 9"></polyline>')}</button>
        <button type="button" class="toolbar-expand-replace-btn" title="展开替换">${SVG(14, '<polyline points="7 13 12 18 17 13"></polyline><polyline points="7 6 12 11 17 6"></polyline>')}</button>
      </div>
      <div class="toolbar-replace-row" style="display:none;">
        <input type="text" class="toolbar-replace-input" placeholder="替换为...">
        <button type="button" class="toolbar-replace-btn" title="替换当前">${SVG(14, '<line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline>')}</button>
        <button type="button" class="toolbar-replace-all-btn" title="全部替换">${SVG(14, '<polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path>')}</button>
      </div>
    </div>
  </div>
  <textarea id="${TA_ID}" spellcheck="false" autocapitalize="off" autocomplete="off" autocorrect="off" placeholder="CSS代码..."></textarea>
</div>`;
        document.body.appendChild(modal);

        zoomTa = document.getElementById(TA_ID);
        toolbar = document.getElementById(TB_ID);

        // 复用原有的搜索替换逻辑（只初始化一次）
        if (typeof initTextareaSearchReplace === 'function') {
            initTextareaSearchReplace(TB_ID, TA_ID);
        }

        // 弹窗内修改 → 实时同步回原文本框
        zoomTa.addEventListener('input', () => {
            if (!srcTa) return;
            srcTa.value = zoomTa.value;
            srcTa.dispatchEvent(new Event('input', { bubbles: true }));
        });

        modal.querySelector('.css-zoom-close').addEventListener('click', close);
        modal.addEventListener('mousedown', (e) => { if (e.target === modal) modal.dataset.downOnBackdrop = '1'; else delete modal.dataset.downOnBackdrop; });
        modal.addEventListener('click', (e) => { if (e.target === modal && modal.dataset.downOnBackdrop === '1') close(); });
        document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && modal.classList.contains('visible')) close(); });

        built = true;
    }

    // ---- 搜索替换状态：原工具栏 <-> 弹窗工具栏 ----
    function readState(tb) {
        const main = tb.querySelector('.toolbar-main-box');
        const rep = tb.querySelector('.toolbar-replace-row');
        return {
            open: !!main && main.style.display !== 'none',
            replaceOpen: !!rep && rep.style.display !== 'none',
            search: (tb.querySelector('.toolbar-search-input') || {}).value || '',
            replace: (tb.querySelector('.toolbar-replace-input') || {}).value || ''
        };
    }
    function writeState(tb, st) {
        const main = tb.querySelector('.toolbar-main-box');
        const rep = tb.querySelector('.toolbar-replace-row');
        const si = tb.querySelector('.toolbar-search-input');
        const ri = tb.querySelector('.toolbar-replace-input');
        const eb = tb.querySelector('.toolbar-expand-replace-btn');
        if (si) si.value = st.search;
        if (ri) ri.value = st.replace;
        if (main) main.style.display = st.open ? 'flex' : 'none';
        if (rep) rep.style.display = st.replaceOpen ? 'flex' : 'none';
        if (eb) eb.classList.toggle('open', !!st.replaceOpen);
        // 触发一次搜索，刷新匹配数和高亮（init 里监听的是 input 事件）
        if (si && st.open) si.dispatchEvent(new Event('input'));
    }

    function open(taId, tbId) {
        const ta = document.getElementById(taId);
        if (!ta) return;
        if (ta.disabled) {
            if (typeof showToast === 'function') showToast('请先打开「自定义气泡样式」开关');
            return;
        }
        build();
        srcTa = ta;
        srcToolbar = document.getElementById(tbId);
        zoomTa.value = srcTa.value;
        modal.classList.add('visible');

        // 把搜索/替换状态带过去（等弹窗显示出来、拿到尺寸之后再搜）
        const st = srcToolbar ? readState(srcToolbar) : { open: false, replaceOpen: false, search: '', replace: '' };
        requestAnimationFrame(() => {
            writeState(toolbar, st);
            zoomTa.scrollTop = 0;
        });
    }

    function close() {
        if (!modal || !modal.classList.contains('visible')) return;
        // 把弹窗里的搜索/替换状态带回原工具栏
        if (srcToolbar) {
            const st = readState(toolbar);
            writeState(srcToolbar, st);
        }
        if (srcTa) {
            srcTa.value = zoomTa.value;
            srcTa.dispatchEvent(new Event('input', { bubbles: true }));
            srcTa.dispatchEvent(new Event('change', { bubbles: true }));
        }
        modal.classList.remove('visible');
        srcTa = null;
        srcToolbar = null;
    }

    // 事件委托：设置页是动态注入的，不用担心按钮出现的时机
    document.addEventListener('click', (e) => {
        const btn = e.target.closest && e.target.closest('.toolbar-zoom-btn');
        if (!btn) return;
        e.preventDefault();
        open(btn.dataset.zoomTa, btn.dataset.zoomToolbar);
    });

    // =====================================================================
    // 选择器列表：小彈窗，只显示名称，点一下复制选择器，方便去代码框里搜索
    // 想加/改名称，只要改下面这个 SELECTOR_GROUPS 就行：[显示名称, 选择器]
    // =====================================================================
    const SELECTOR_GROUPS = [
        { title: '顶栏', items: [
            ['顶栏整体', '#chat-room-header-default'],
            ['返回键', '#chat-room-header-default .back-btn'],
            ['标题', '#chat-room-title'],
            ['在线状态', '#chat-room-subtitle'],
            ['状态按钮', '#char-status-btn'],
            ['查手机', '#peek-btn'],
                        ['设置', '#chat-settings-btn'],
            ['右侧按钮组', '.action-btn-group'],
            ['所有顶栏按钮', '.action-btn']
        ]},
        { title: '消息区', items: [
            ['聊天区域', '#message-area'],
            ['整条消息', '.message-wrapper'],
            ['我发的消息', '.message-wrapper.sent'],
            ['对方消息', '.message-wrapper.received'],
            ['气泡', '.message-bubble'],
            ['我的气泡', '.message-bubble.sent'],
            ['对方气泡', '.message-bubble.received'],
            ['头像', '.message-avatar'],
            ['名字/时间行', '.message-info'],
            ['时间', '.message-time'],
            ['引用', '.quoted-message'],
            ['系统提示', '.system-notification-bubble'],
            ['语音气泡', '.voice-bubble'],
            ['图片气泡', '.image-bubble'],
            ['转账卡片', '.transfer-card'],
            ['礼物卡片', '.gift-card'],
            ['正在输入', '#typing-indicator']
        ]},
        { title: '输入栏', items: [
            ['输入区整体', '.chat-input-wrapper'],
            ['输入栏', '.message-input-area'],
            ['加号', '#toggle-expansion-btn'],
            ['输入框', '#message-input'],
            ['表情按钮', '#sticker-toggle-btn'],
            ['获取回复', '#get-reply-btn'],
            ['引用预览条', '#reply-preview-bar']
        ]},
        { title: '多选', items: [
            ['多选顶栏', '#chat-room-header-select'],
            ['多选底栏', '#multi-select-bar']
        ]}
    ];

    const SEL_ID = 'css-selector-modal';
    let selModal = null;

    function injectSelectorStyle() {
        if (document.getElementById('css-selector-style')) return;
        const st = document.createElement('style');
        st.id = 'css-selector-style';
        st.textContent = `
#${SEL_ID}{display:none;position:fixed;inset:0;background:rgba(0,0,0,.35);z-index:10060;align-items:center;justify-content:center;padding:16px;box-sizing:border-box}
#${SEL_ID}.visible{display:flex}
#${SEL_ID} .css-sel-window{width:100%;max-width:360px;max-height:70vh;max-height:70dvh;display:flex;flex-direction:column;box-sizing:border-box;overflow:hidden}
#${SEL_ID} .css-sel-head{display:flex;align-items:center;justify-content:space-between;margin-bottom:4px}
#${SEL_ID} .css-sel-head h3{margin:0;font-size:15px}
#${SEL_ID} .css-sel-close{color:#999 !important;background:transparent}
#${SEL_ID} .css-sel-tip{font-size:11px;color:#999;margin-bottom:8px}
#${SEL_ID} .css-sel-body{overflow-y:auto;-webkit-overflow-scrolling:touch;flex:1;min-height:0}
#${SEL_ID} .css-sel-group-title{font-size:12px;color:#999;margin:10px 0 6px}
#${SEL_ID} .css-sel-group-title:first-child{margin-top:0}
#${SEL_ID} .css-sel-chips{display:flex;flex-wrap:wrap;gap:6px}
#${SEL_ID} .css-sel-chip{border:1px solid #eee;background:#f7f7f7;color:#555;border-radius:14px;padding:5px 11px;font-size:12.5px;line-height:1.3;cursor:pointer;transition:all .15s;-webkit-tap-highlight-color:transparent}
#${SEL_ID} .css-sel-chip:active{background:#e9e9e9;transform:scale(.96)}
#${SEL_ID} .css-sel-chip.copied{background:#e4e4e6;border-color:#d4d4d8;color:#333}
`;
        document.head.appendChild(st);
    }

    function copyText(text) {
        const fallback = () => {
            const ta = document.createElement('textarea');
            ta.value = text;
            ta.setAttribute('readonly', '');
            ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
            document.body.appendChild(ta);
            ta.select();
            ta.setSelectionRange(0, text.length);
            let ok = false;
            try { ok = document.execCommand('copy'); } catch (e) {}
            ta.remove();
            return ok;
        };
        if (navigator.clipboard && window.isSecureContext) {
            return navigator.clipboard.writeText(text).then(() => true).catch(() => fallback());
        }
        return Promise.resolve(fallback());
    }

    function buildSelectorModal() {
        if (selModal) return;
        injectSelectorStyle();
        selModal = document.createElement('div');
        selModal.id = SEL_ID;
        selModal.className = 'modal-overlay';
        const esc = (t) => String(t).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/"/g, '&quot;');
        const body = SELECTOR_GROUPS.map(g =>
            `<div class="css-sel-group-title">${esc(g.title)}</div><div class="css-sel-chips">` +
            g.items.map(it => `<button type="button" class="css-sel-chip" data-sel="${esc(it[1])}">${esc(it[0])}</button>`).join('') +
            `</div>`
        ).join('');
        selModal.innerHTML = `
<div class="modal-window css-sel-window">
  <div class="css-sel-head">
    <h3>选择器列表</h3>
    <button type="button" class="icon-btn-simple css-sel-close" aria-label="关闭">✕</button>
  </div>
  <div class="css-sel-tip">点一下名称就会复制，去代码框里搜索就能找到</div>
  <div class="css-sel-body">${body}</div>
</div>`;
        document.body.appendChild(selModal);

        const closeSel = () => selModal.classList.remove('visible');
        selModal.querySelector('.css-sel-close').addEventListener('click', closeSel);
        selModal.addEventListener('mousedown', (e) => { if (e.target === selModal) selModal.dataset.downOnBackdrop = '1'; else delete selModal.dataset.downOnBackdrop; });
        selModal.addEventListener('click', (e) => {
            if (e.target === selModal && selModal.dataset.downOnBackdrop === '1') { closeSel(); return; }
            const chip = e.target.closest && e.target.closest('.css-sel-chip');
            if (!chip) return;
            const sel = chip.dataset.sel;
            copyText(sel).then((ok) => {
                if (typeof showToast === 'function') showToast(ok ? '已复制：' + sel : '复制失败，请手动复制：' + sel);
                if (ok) {
                    chip.classList.add('copied');
                    setTimeout(() => chip.classList.remove('copied'), 900);
                }
            });
        });
        // 捕获阶段拦截 Esc：只关选择器弹窗，不连带关掉下面的放大编辑
        document.addEventListener('keydown', (e) => {
            if (e.key === 'Escape' && selModal.classList.contains('visible')) {
                e.stopImmediatePropagation();
                closeSel();
            }
        }, true);
    }

    function openSelectorList() {
        buildSelectorModal();
        selModal.classList.add('visible');
        const body = selModal.querySelector('.css-sel-body');
        if (body) body.scrollTop = 0;
    }

    document.addEventListener('click', (e) => {
        const btn = e.target.closest && e.target.closest('.toolbar-selector-btn');
        if (!btn) return;
        e.preventDefault();
        openSelectorList();
    });

    window.openCssSelectorList = openSelectorList;
    window.openCssZoomEditor = open;
})();
