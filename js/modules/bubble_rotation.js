// 美化轮换：按聊天开启，进入聊天时（或每隔 N 小时）自动从勾选的气泡预设中换一套
// 只改气泡 CSS 与视觉类设置，不碰双语模式等功能性设置。
// 聊天背景：跟着预设走——预设里存了壁纸就用那张，没存壁纸就是默认（不会沿用上一套或开启前的壁纸）。
(function () {
    const VISUAL_KEYS = ['theme', 'bilingualBubbleStyle', 'avatarMode', 'avatarRadius', 'bubbleBlurEnabled', 'titleLayout', 'showTimestamp', 'timestampStyle'];

    function getChat(type, id) {
        if (typeof db === 'undefined') return null;
        return type === 'group' ? db.groups.find(g => g.id === id) : db.characters.find(c => c.id === id);
    }
    function presets() { return (db && Array.isArray(db.bubbleCssPresets)) ? db.bubbleCssPresets : []; }
    function cfg(chat) {
        if (!chat.bubbleRotation) chat.bubbleRotation = { enabled: false, all: true, names: [], interval: 'open', order: 'random', lastName: '', lastAt: 0, backup: null };
        return chat.bubbleRotation;
    }
    function candidates(chat) {
        const c = cfg(chat), all = presets();
        if (c.all) return all;
        const set = new Set(c.names || []);
        return all.filter(p => set.has(p.name)); // 已删除的预设自动跳过
    }
    function makeBackup(chat, type) {
        const b = { customBubbleCss: chat.customBubbleCss || '', useCustomBubbleCss: !!chat.useCustomBubbleCss };
        // 设置页里还没保存的 CSS 也一起备份，避免丢失
        const ta = document.getElementById(type === 'group' ? 'setting-group-custom-bubble-css' : 'setting-custom-bubble-css');
        if (ta && ta.offsetParent !== null && ta.value) b.customBubbleCss = ta.value;
        VISUAL_KEYS.forEach(k => { b[k] = chat[k]; });
        return b;
    }
    function pick(chat, list, force) {
        const c = cfg(chat);
        if (list.length === 1) return list[0];
        if (c.order === 'sequence') {
            const i = list.findIndex(p => p.name === c.lastName);
            return list[(i + 1) % list.length];
        }
        const pool = list.filter(p => p.name !== c.lastName);
        return pool[Math.floor(Math.random() * pool.length)];
    }
    function applyPreset(chat, p) {
        const c = cfg(chat), base = c.backup || {}, s = p.settings || {};
        chat.customBubbleCss = p.css || '';
        chat.useCustomBubbleCss = true;
        VISUAL_KEYS.forEach(k => {
            if (s[k] !== undefined) chat[k] = s[k];
            else if (base[k] !== undefined) chat[k] = base[k]; // 预设没写的项回到开启前的值，避免上一套残留
        });
        // 壁纸只看这套预设自己：有就用，没有就恢复默认，避免残留上一套/备份里的壁纸
        chat.chatBg = s.chatBg || '';
        c.lastName = p.name;
        c.lastAt = Date.now();
    }
    function refreshRoomBg(chat) {
        const room = document.getElementById('chat-room-screen');
        if (room && typeof currentChatId !== 'undefined' && currentChatId === chat.id) room.style.backgroundImage = chat.chatBg ? `url(${chat.chatBg})` : 'none';
    }
    // 进入聊天时调用；force=true 为“立刻换一次”
    function maybeRotate(chat, force) {
        if (!chat || !chat.bubbleRotation || !chat.bubbleRotation.enabled) return false;
        const c = chat.bubbleRotation, list = candidates(chat);
        if (!list.length) return false;
        if (!force) {
            const iv = c.interval;
            if (c.lastName && iv !== 'open') {
                const h = Number(iv) || 0;
                if (Date.now() - (c.lastAt || 0) < h * 3600 * 1000) return false;
            }
        }
        const p = pick(chat, list, force);
        if (!p) return false;
        applyPreset(chat, p);
        try { saveData(); } catch (e) { console.warn(e); }
        return true;
    }
    window.bubbleRotationMaybeRotate = maybeRotate;

    function esc(s) { return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }

    function render(host, type) {
        const chat = getChat(type, currentChatId);
        if (!host || !chat) return;
        const c = cfg(chat), all = presets(), on = !!c.enabled;
        const sel = new Set(c.names || []);
        const ivOpts = [['open', '每次进入聊天'], [1, '每 1 小时'], [3, '每 3 小时'], [6, '每 6 小时'], [12, '每 12 小时'], [24, '每 24 小时']]
            .map(([v, t]) => `<option value="${v}" ${String(c.interval) === String(v) ? 'selected' : ''}>${t}</option>`).join('');
        const cnt = c.all ? all.length : candidates(chat).length;
        host.dataset.brType = type;
        host.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;margin-top:12px;padding-top:10px;border-top:1px solid #eee;">
                <div style="font-size:14px;">美化轮换</div>
                <label class="kkt-switch"><input type="checkbox" class="br-enable" ${on ? 'checked' : ''}><span class="kkt-slider"></span></label>
            </div>
            <div style="font-size:12px;color:#999;margin-top:3px;">开启后会从下面勾选的预设里自动换气泡样式（只换气泡CSS和视觉设置）</div>
            <div class="br-body" style="display:${on ? 'block' : 'none'};margin-top:8px;">
                <button type="button" class="btn btn-small br-pick" style="width:100%;padding:6px 8px;">选择参与轮换的预设（已选 ${cnt} / ${all.length} 套）</button>
                <div style="display:flex;gap:6px;margin-top:8px;flex-wrap:wrap;align-items:center;">
                    <select class="br-interval" style="flex:1;min-width:110px;">${ivOpts}</select>
                    <select class="br-order" style="flex:1;min-width:90px;"><option value="random" ${c.order !== 'sequence' ? 'selected' : ''}>随机</option><option value="sequence" ${c.order === 'sequence' ? 'selected' : ''}>按顺序</option></select>
                    <button type="button" class="btn btn-small btn-primary br-now" style="padding:4px 8px;">立刻换一次</button>
                </div>
                <div style="font-size:12px;color:#999;margin-top:5px;">${c.lastName ? '当前：' + esc(c.lastName) : '尚未轮换'}　·　随机时不会连续两次相同</div>
            </div>`;
    }

    function reloadSidebar(type) {
        if (type === 'group' && typeof loadGroupSettingsToSidebar === 'function') loadGroupSettingsToSidebar();
        else if (type !== 'group' && typeof loadSettingsToSidebar === 'function') loadSettingsToSidebar();
    }
    function refreshAll() {
        renderHosts();
    }
    function renderHosts() {
        const hp = document.getElementById('bubble-rotation-host-private');
        const hg = document.getElementById('bubble-rotation-host-group');
        if (hp && currentChatType === 'private') render(hp, 'private');
        if (hg && currentChatType === 'group') render(hg, 'group');
    }

    function onChange(e) {
        const host = e.target.closest('[data-br-type]');
        if (!host) return;
        const type = host.dataset.brType, chat = getChat(type, currentChatId);
        if (!chat) return;
        const c = cfg(chat), t = e.target;
        if (t.classList.contains('br-enable')) {
            if (t.checked) {
                if (!confirm('开启美化轮换前请注意：\n\n轮换会覆盖当前的气泡CSS。如果你有还没保存的自定义CSS，请先点上面的“存”存成预设。\n\n（开启时会自动备份当前样式，关闭轮换时可选择恢复。）\n\n确定开启吗？')) { t.checked = false; return; }
                c.backup = makeBackup(chat, type);
                c.enabled = true;
                if (!candidates(chat).length) showToast('请先勾选至少一套预设，没有勾选时不会轮换');
            } else {
                c.enabled = false;
                if (c.backup && confirm('已关闭美化轮换。\n\n是否恢复为开启轮换前的气泡样式？\n（确定=恢复，取消=保留当前这套）')) {
                    chat.customBubbleCss = c.backup.customBubbleCss;
                    chat.useCustomBubbleCss = c.backup.useCustomBubbleCss;
                    VISUAL_KEYS.forEach(k => { if (c.backup[k] !== undefined) chat[k] = c.backup[k]; });
                    reloadSidebar(type);
                }
                c.backup = null;
            }
        } else if (t.classList.contains('br-all')) {
            c.all = t.checked;
            if (!t.checked && !(c.names || []).length) c.names = presets().map(p => p.name); // 取消全选时先全部勾上再让用户去掉
        } else if (t.classList.contains('br-name')) {
            const set = new Set(c.names || []);
            t.checked ? set.add(t.value) : set.delete(t.value);
            c.names = Array.from(set);
        } else if (t.classList.contains('br-interval')) {
            c.interval = t.value === 'open' ? 'open' : Number(t.value);
        } else if (t.classList.contains('br-order')) {
            c.order = t.value;
        } else return;
        try { saveData(); } catch (err) { console.warn(err); }
        render(host, type);
    }

    function openPicker(host, type) {
        const chat = getChat(type, currentChatId);
        if (!chat) return;
        const c = cfg(chat), all = presets();
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;';
        const sel = new Set(c.all ? all.map(p => p.name) : (c.names || []));
        ov.innerHTML = `<div style="background:#fff;border-radius:14px;width:100%;max-width:340px;max-height:80vh;display:flex;flex-direction:column;padding:14px;">
            <div style="font-size:15px;margin-bottom:8px;">选择参与轮换的预设</div>
            <input type="text" class="brp-search" placeholder="搜索预设..." style="width:100%;box-sizing:border-box;border:1px solid #eee;border-radius:8px;padding:6px 8px;margin-bottom:8px;font-size:13px;">
            <label style="display:flex;align-items:center;gap:6px;font-size:13px;padding-bottom:6px;border-bottom:1px solid #eee;"><input type="checkbox" class="brp-all"><span>全选（当前显示的）</span></label>
            <div style="flex:1;overflow:auto;padding:4px 0;">${all.length ? all.map(p => `<label style="display:flex;align-items:center;gap:6px;padding:4px 0;font-size:13px;"><input type="checkbox" class="brp-name" value="${esc(p.name)}" ${sel.has(p.name) ? 'checked' : ''}><span>${esc(p.name)}</span></label>`).join('') : '<div style="font-size:12px;color:#999;">还没有气泡预设，先用“存”存几个吧</div>'}</div>
            <button type="button" class="btn btn-primary brp-done" style="margin-top:8px;">完成</button></div>`;
        document.body.appendChild(ov);
        const boxes = () => [...ov.querySelectorAll('.brp-name')];
        const vis = () => boxes().filter(x => x.closest('label').style.display !== 'none');
        const allBox = ov.querySelector('.brp-all');
        const sync = () => { allBox.checked = vis().length > 0 && vis().every(x => x.checked); };
        sync();
        allBox.addEventListener('change', () => { vis().forEach(x => x.checked = allBox.checked); });
        ov.querySelector('.brp-search').addEventListener('input', e => {
            const k = e.target.value.trim().toLowerCase();
            boxes().forEach(x => { x.closest('label').style.display = (!k || x.value.toLowerCase().includes(k)) ? 'flex' : 'none'; });
            sync();
        });
        ov.addEventListener('change', e => { if (e.target.classList.contains('brp-name')) sync(); });
        const close = () => {
            const names = boxes().filter(x => x.checked).map(x => x.value);
            c.all = all.length > 0 && names.length === all.length; c.names = names;
            try { saveData(); } catch (e) { }
            ov.remove(); render(host, type);
        };
        ov.querySelector('.brp-done').addEventListener('click', close);
        ov.addEventListener('click', e => { if (e.target === ov) close(); });
    }
    function onClick(e) {
        const pk = e.target.closest('.br-pick');
        if (pk) { const h = pk.closest('[data-br-type]'); openPicker(h, h.dataset.brType); return; }
        const btn = e.target.closest('.br-now');
        if (!btn) return;
        const host = btn.closest('[data-br-type]'), type = host.dataset.brType, chat = getChat(type, currentChatId);
        if (!chat) return;
        if (!candidates(chat).length) { showToast('请先勾选至少一套预设'); return; }
        maybeRotate(chat, true);
        refreshRoomBg(chat); // 立刻换壁纸，不用退出重进
        if (typeof updateCustomBubbleStyle === 'function') updateCustomBubbleStyle(chat.id, chat.customBubbleCss, chat.useCustomBubbleCss);
        reloadSidebar(type);
        if (typeof renderMessages === 'function') { try { renderMessages(false, true); } catch (err) { } }
        render(host, type);
        showToast('已换成：' + chat.bubbleRotation.lastName);
    }

    document.addEventListener('change', onChange);
    document.addEventListener('click', onClick);

    // 每次载入设置页时（重新）渲染轮换区块
    ['loadSettingsToSidebar', 'loadGroupSettingsToSidebar'].forEach(name => {
        const orig = window[name];
        if (typeof orig !== 'function') return;
        window[name] = function () { const r = orig.apply(this, arguments); try { renderHosts(); } catch (e) { console.warn(e); } return r; };
    });
})();
