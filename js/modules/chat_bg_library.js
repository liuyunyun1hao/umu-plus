// 聊天背景库：保存一批图片 URL，在聊天设置里随时切换（私聊/群聊共用同一个库）
(function () {
    function lib() { if (!Array.isArray(db.chatBgLibrary)) db.chatBgLibrary = []; return db.chatBgLibrary; }
    function curChat() { return currentChatType === 'group' ? db.groups.find(g => g.id === currentChatId) : db.characters.find(c => c.id === currentChatId); }
    function esc(s) { return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
    // 只接受 http(s) 链接，并转义会破坏 url() 的字符
    function cleanUrl(u) {
        try {
            const x = new URL(String(u).trim());
            if (x.protocol !== 'https:' && x.protocol !== 'http:') return '';
            return x.href.replace(/\(/g, '%28').replace(/\)/g, '%29').replace(/'/g, '%27');
        } catch (e) { return ''; }
    }
    function applyBg(url) {
        const chat = curChat();
        if (!chat) return;
        chat.chatBg = url;
        const scr = document.getElementById('chat-room-screen');
        if (scr) scr.style.backgroundImage = url ? `url(${url})` : '';
        saveData();
    }

    function open() {
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;';
        ov.innerHTML = `<div style="background:#fff;border-radius:14px;width:100%;max-width:360px;max-height:85vh;display:flex;flex-direction:column;padding:14px;">
            <div style="font-size:15px;margin-bottom:8px;">背景库</div>
            <input class="cbl-search" type="text" placeholder="搜索背景..." style="width:100%;box-sizing:border-box;border:1px solid #eee;border-radius:8px;padding:6px 8px;margin-bottom:6px;font-size:13px;">
            <div class="cbl-list" style="flex:1;overflow:auto;min-height:60px;"></div>
            <div class="cbl-form" style="display:none;border-top:1px solid #eee;margin-top:8px;padding-top:8px;">
                <input class="cbl-name" type="text" placeholder="名称（可不填）" style="width:100%;box-sizing:border-box;border:1px solid #eee;border-radius:8px;padding:6px 8px;margin-bottom:6px;font-size:13px;">
                <input class="cbl-url" type="text" placeholder="图片链接 https://..." style="width:100%;box-sizing:border-box;border:1px solid #eee;border-radius:8px;padding:6px 8px;margin-bottom:6px;font-size:13px;">
                <div style="display:flex;gap:6px;">
                    <button type="button" class="btn btn-small btn-primary cbl-add" style="flex:1;">添加</button>
                    <button type="button" class="btn btn-small cbl-cancel">取消</button>
                </div>
            </div>
            <div class="cbl-bar" style="display:flex;gap:6px;margin-top:8px;">
                <button type="button" class="btn btn-small btn-primary cbl-show" style="flex:1;">+ 添加背景</button>
                <button type="button" class="btn btn-small cbl-close">关闭</button>
            </div>
            </div></div>`;
        document.body.appendChild(ov);
        const $ = s => ov.querySelector(s);
        let editId = null;
        function renderList() {
            const kw = $('.cbl-search').value.trim().toLowerCase();
            const items = lib().filter(it => !kw || (it.name || '').toLowerCase().includes(kw) || it.url.toLowerCase().includes(kw));
            const chat = curChat(), now = chat && chat.chatBg;
            $('.cbl-list').innerHTML = items.length ? items.map(it => `
                <div data-id="${esc(it.id)}" style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #f3f3f3;">
                    <img src="${esc(it.url)}" referrerpolicy="no-referrer" loading="lazy" style="width:44px;height:60px;object-fit:cover;border-radius:6px;background:#f2f2f2;flex-shrink:0;">
                    <div style="flex:1;min-width:0;font-size:13px;"><div style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(it.name || '未命名')}${now === it.url ? ' <span style="color:var(--primary-color);font-size:11px;">使用中</span>' : ''}</div></div>
                    <span class="cbl-use" style="color:var(--primary-color);cursor:pointer;font-size:13px;">应用</span>
                    <span class="cbl-edit" style="color:#888;cursor:pointer;font-size:13px;">编辑</span>
                    <span class="cbl-del" style="color:#e66;cursor:pointer;font-size:13px;">删除</span>
                </div>`).join('') : `<div style="font-size:12px;color:#999;padding:12px 0;text-align:center;">${lib().length ? '没有匹配的背景' : '还没有背景，点下面“添加背景”加入图片链接吧'}</div>`;
        }
        function showForm(show) { $('.cbl-form').style.display = show ? 'block' : 'none'; $('.cbl-bar').style.display = show ? 'none' : 'flex'; }
        function resetForm() { editId = null; $('.cbl-name').value = ''; $('.cbl-url').value = ''; $('.cbl-add').textContent = '添加'; showForm(false); }
        $('.cbl-show').addEventListener('click', () => { showForm(true); $('.cbl-url').focus(); });
        $('.cbl-search').addEventListener('input', renderList);
        $('.cbl-add').addEventListener('click', () => {
            const url = cleanUrl($('.cbl-url').value);
            if (!url) { showToast('请输入有效的图片链接（http/https）'); return; }
            const name = $('.cbl-name').value.trim();
            if (editId) {
                const it = lib().find(x => x.id === editId);
                if (it) { it.name = name; it.url = url; }
            } else {
                lib().push({ id: 'bg_' + Date.now() + Math.random().toString(36).slice(2, 6), name, url });
            }
            saveData(); resetForm(); renderList();
        });
        $('.cbl-cancel').addEventListener('click', resetForm);
        $('.cbl-close').addEventListener('click', () => ov.remove());
        ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
        $('.cbl-list').addEventListener('click', e => {
            const row = e.target.closest('[data-id]');
            if (!row) return;
            const it = lib().find(x => x.id === row.dataset.id);
            if (!it) return;
            if (e.target.closest('.cbl-use')) { applyBg(it.url); showToast('聊天背景已更换'); renderList(); }
            else if (e.target.closest('.cbl-edit')) { editId = it.id; $('.cbl-name').value = it.name || ''; $('.cbl-url').value = it.url; $('.cbl-add').textContent = '保存修改'; showForm(true); }
            else if (e.target.closest('.cbl-del')) {
                if (!confirm('确定从背景库删除“' + (it.name || '未命名') + '”？（不会影响已在使用的聊天背景）')) return;
                db.chatBgLibrary = lib().filter(x => x.id !== it.id);
                if (editId === it.id) resetForm();
                saveData(); renderList();
            }
        });
        renderList();
    }
    document.addEventListener('click', e => { if (e.target.closest('.chat-bg-lib-btn')) open(); });
})();
