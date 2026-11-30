// 世界书预设：把一组世界书存成自己命名的预设（全局共用），在任意私聊/群聊设置里一键“完全换成这组”。
// 数据：db.worldBookPresets = [{ id, name, ids:[worldBookId...] }]，只存“选了哪几本”，不复制内容。
(function () {
    'use strict';
    const STYLE_ID = 'wbp-style';
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const uid = () => 'wbp_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

    function presets() { if (!Array.isArray(db.worldBookPresets)) db.worldBookPresets = []; return db.worldBookPresets; }
    function curChat() {
        if (typeof currentChatId === 'undefined') return null;
        return currentChatType === 'group' ? (db.groups || []).find(g => g.id === currentChatId) : (db.characters || []).find(c => c.id === currentChatId);
    }
    const validIds = ids => (ids || []).filter(id => (db.worldBooks || []).some(b => b.id === id));
    const sameSet = (a, b) => a.length === b.length && a.every(x => b.includes(x));

    function css() {
        if (document.getElementById(STYLE_ID)) return;
        const s = document.createElement('style'); s.id = STYLE_ID;
        s.textContent = `
        .wbp-open-btn{margin:0 6px 0 0 !important;padding:4px 8px !important;}
        #wbp-modal .wbp-win{text-align:left;max-height:80vh;overflow-y:auto;}
        #wbp-modal h3{margin:0 0 4px;font-size:17px;color:#333;text-align:left;}
        #wbp-modal .wbp-sub{font-size:12px;color:#999;line-height:1.5;margin-bottom:10px;}
        #wbp-modal .wbp-item{padding:10px 0;border-bottom:1px solid #f0f0f0;}
        #wbp-modal .wbp-acts{display:flex;gap:6px;margin-top:8px;}
        #wbp-modal .wbp-act.go{background:#333;color:#fff;}
        #wbp-modal .wbp-cur{font-size:11px;color:#fff;background:#999;border-radius:8px;padding:1px 6px;margin-left:6px;vertical-align:1px;}
        #wbp-modal .wbp-name{min-width:0;font-size:14px;color:#333;}
        #wbp-modal .wbp-name small{display:block;font-size:11px;color:#aaa;margin-top:2px;}
        #wbp-modal .wbp-act{font-size:12px;color:#666;padding:3px 8px;border-radius:10px;background:#f2f2f2;cursor:pointer;white-space:nowrap;}
        #wbp-modal .wbp-act.del{color:#e53935;}
        #wbp-modal .wbp-new{display:flex;gap:8px;margin-top:12px;}
        #wbp-modal .wbp-new input{flex:1;min-width:0;border:1px solid #e3e3e3;border-radius:10px;padding:8px 10px;font-size:14px;outline:none;}
        #wbp-modal .wbp-empty{padding:14px 0;text-align:center;font-size:13px;color:#aaa;}`;
        document.head.appendChild(s);
    }

    // ---------- 聊天设置里：在“设置”按钮左边加一个“预设”按钮 ----------
    function refresh() {
        css();
        [['private', 'link-world-book-btn'], ['group', 'link-group-world-book-btn']].forEach(([type, btnId]) => {
            const link = document.getElementById(btnId);
            if (!link || document.getElementById('wbp-btn-' + type)) return;
            const b = document.createElement('button');
            b.type = 'button'; b.id = 'wbp-btn-' + type;
            b.className = 'btn btn-small btn-secondary wbp-open-btn';
            b.textContent = '预设';
            b.addEventListener('click', () => openManager(type));
            link.parentElement.insertBefore(b, link);
        });
    }

    function applyPreset(id, type) {
        const p = presets().find(x => x.id === id), chat = curChat();
        if (!p || !chat) return;
        const ids = validIds(p.ids);
        chat.worldBookIds = ids; // 完全换成这组
        if (ids.length !== (p.ids || []).length) p.ids = ids.slice(); // 顺便清掉已被删除的世界书
        if (typeof renderBoundWorldBooks === 'function') renderBoundWorldBooks(type, ids);
        if (typeof saveData === 'function') saveData();
        if (typeof showToast === 'function') showToast(`已切换到「${p.name}」`);
    }

    // ---------- 管理弹窗 ----------
    let mType = 'private';
    function managerHtml() {
        const chat = curChat(), list = presets();
        const rows = list.length ? list.map(p => {
            const names = validIds(p.ids).map(id => (db.worldBooks.find(b => b.id === id) || {}).name).filter(Boolean);
            const cur = chat && validIds(p.ids).length > 0 && sameSet(validIds(p.ids), validIds(chat.worldBookIds));
            return `<div class="wbp-item" data-id="${esc(p.id)}"><div class="wbp-name">${esc(p.name)}${cur ? '<span class="wbp-cur">当前</span>' : ''}<small>${names.length ? esc(names.join('、')) : '（空）'}</small></div><div class="wbp-acts"><span class="wbp-act go" data-a="go">切换</span><span class="wbp-act" data-a="over">用当前覆盖</span><span class="wbp-act" data-a="ren">改名</span><span class="wbp-act del" data-a="del">删除</span></div></div>`;
        }).join('') : `<div class="wbp-empty">还没有预设</div>`;
        const n = validIds(chat && chat.worldBookIds).length;
        return `<h3>世界书预设</h3><div class="wbp-sub">预设是全局共用的，在任何聊天里都能一键切换，切换时会完全换成那一组。先在聊天里选好世界书，再在下面保存当前这一组；点某个预设的“切换”即可一键换成那一组（当前选了 ${n} 本）。</div>${rows}
            <div class="wbp-new"><input type="text" id="wbp-name" maxlength="20" placeholder="给当前这一组起个名字"><span class="wbp-act" data-a="new" style="padding:8px 12px;">保存</span></div>
            <button type="button" class="btn btn-neutral" id="wbp-close" style="margin-top:14px;">关闭</button>`;
    }
    function renderManager() { const w = document.querySelector('#wbp-modal .wbp-win'); if (w) w.innerHTML = managerHtml(); }
    function openManager(type) {
        css(); mType = type || mType;
        let m = document.getElementById('wbp-modal');
        if (!m) {
            document.body.insertAdjacentHTML('beforeend', `<div id="wbp-modal" class="modal-overlay" style="z-index:100000;"><div class="modal-window wbp-win"></div></div>`);
            m = document.getElementById('wbp-modal');
            m.addEventListener('click', async e => {
                if (e.target === m || e.target.closest('#wbp-close')) { m.classList.remove('visible'); return; }
                const act = e.target.closest('[data-a]'); if (!act) return;
                const a = act.dataset.a, item = act.closest('.wbp-item'), list = presets();
                const chat = curChat();
                if (a === 'new') {
                    const name = m.querySelector('#wbp-name').value.trim();
                    if (!name) { showToast('请先输入预设名字'); return; }
                    if (!chat) return;
                    const ids = validIds(chat.worldBookIds);
                    if (!ids.length) { showToast('当前没有选中世界书，先去选好再保存'); return; }
                    if (list.some(p => p.name === name)) { showToast('已有同名预设，换个名字或用“用当前覆盖”'); return; }
                    list.push({ id: uid(), name, ids: ids.slice() });
                    showToast(`已保存「${name}」`);
                } else if (item) {
                    const p = list.find(x => x.id === item.dataset.id); if (!p) return;
                    if (a === 'go') { applyPreset(p.id, mType); m.classList.remove('visible'); return; }
                    if (a === 'over') {
                        const ids = validIds(chat && chat.worldBookIds);
                        if (!ids.length) { showToast('当前没有选中世界书'); return; }
                        p.ids = ids.slice(); showToast(`「${p.name}」已更新为当前这一组`);
                    } else if (a === 'ren') {
                        const nn = (window.prompt('新的预设名字', p.name) || '').trim();
                        if (!nn || nn === p.name) return;
                        if (list.some(x => x !== p && x.name === nn)) { showToast('已有同名预设'); return; }
                        p.name = nn;
                    } else if (a === 'del') {
                        if (!confirm(`删除预设「${p.name}」？（不会删除世界书本身）`)) return;
                        db.worldBookPresets = list.filter(x => x !== p);
                    }
                }
                if (typeof saveData === 'function') await saveData();
                renderManager();
            });
        }
        renderManager();
        m.classList.add('visible');
    }

    // 设置页每次载入/刷新世界书列表时顺带刷新预设条
    window.setupWorldBookPresets = function () {
        if (window.__wbpHooked || typeof window.renderBoundWorldBooks !== 'function') return;
        window.__wbpHooked = true;
        try { refresh(); } catch (e) { }
        const orig = window.renderBoundWorldBooks;
        window.renderBoundWorldBooks = function (type, ids) {
            const r = orig.apply(this, arguments);
            try { refresh(); } catch (e) { }
            return r;
        };
    };
})();
