// 头像库：保存头像图片链接。分三类：CHAR（只换角色头像）、USER（只换我的头像）、情头（一组两张，一次同时换两个）。
// 入口在聊天设置「设定」页最下面。数据：db.avatarLibrary = [{id, type:'char'|'user'|'pair', name, url, url2}]
//   char/user：url 是头像；pair：url 给 CHAR，url2 给 USER。
(function () {
    const TABS = [['char', 'CHAR'], ['user', 'USER'], ['pair', '情头']];
    function lib() { if (!Array.isArray(db.avatarLibrary)) db.avatarLibrary = []; return db.avatarLibrary; }
    function curChat() { return (db.characters || []).find(c => c.id === currentChatId); }
    function esc(s) { return String(s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m])); }
    function cleanUrl(u) {
        try { const x = new URL(String(u).trim()); return (x.protocol === 'https:' || x.protocol === 'http:') ? x.href : ''; } catch (e) { return ''; }
    }
    // 立即换到当前聊天（同时更新设置页里的预览，之后点保存也不会被旧预览盖掉）
    async function apply(charUrl, userUrl) {
        const chat = curChat(); if (!chat) { showToast('请在私聊设置里使用'); return; }
        if (charUrl) { chat.avatar = charUrl; const el = document.getElementById('setting-char-avatar-preview'); if (el) el.src = charUrl; }
        if (userUrl) { chat.myAvatar = userUrl; const el = document.getElementById('setting-my-avatar-preview'); if (el) el.src = userUrl; }
        try { await saveData(); } catch (e) { }
        try { if (typeof renderChatList === 'function') renderChatList(); } catch (e) { }
        try { if (typeof renderMessages === 'function') renderMessages(false, true); } catch (e) { }
    }
    const IMG = 'width:44px;height:44px;object-fit:cover;border-radius:50%;background:#f2f2f2;flex-shrink:0;';
    const INP = 'width:100%;box-sizing:border-box;border:1px solid #eee;border-radius:8px;padding:6px 8px;margin-bottom:6px;font-size:13px;';
    function open() {
        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;background:rgba(0,0,0,.4);z-index:99999;display:flex;align-items:center;justify-content:center;padding:20px;';
        ov.innerHTML = `<div style="background:#fff;border-radius:14px;width:100%;max-width:360px;max-height:85vh;display:flex;flex-direction:column;padding:14px;">
            <div style="font-size:15px;margin-bottom:8px;">头像库</div>
            <div class="avl-tabs" style="display:flex;gap:6px;margin-bottom:8px;">${TABS.map(t => `<span data-t="${t[0]}" style="flex:1;text-align:center;padding:5px 0;border-radius:8px;font-size:13px;cursor:pointer;"></span>`).join('')}</div>
            <input class="avl-search" type="text" placeholder="搜索..." style="${INP}">
            <div class="avl-list" style="flex:1;overflow:auto;min-height:60px;"></div>
            <div class="avl-form" style="display:none;border-top:1px solid #eee;margin-top:8px;padding-top:8px;">
                <input class="avl-name" type="text" placeholder="名称（可不填）" style="${INP}">
                <input class="avl-url" type="text" style="${INP}">
                <input class="avl-url2" type="text" placeholder="给 USER 的头像链接 https://..." style="${INP}display:none;">
                <div style="display:flex;gap:6px;">
                    <button type="button" class="btn btn-small btn-primary avl-add" style="flex:1;">添加</button>
                    <button type="button" class="btn btn-small avl-cancel">取消</button>
                </div>
            </div>
            <div class="avl-bar" style="display:flex;gap:6px;margin-top:8px;">
                <button type="button" class="btn btn-small btn-primary avl-show" style="flex:1;">+ 添加</button>
                <button type="button" class="btn btn-small avl-close">关闭</button>
            </div>
        </div>`;
        document.body.appendChild(ov);
        const $ = s => ov.querySelector(s);
        let tab = 'char', editId = null;
        const isPair = () => tab === 'pair';
        function paintTabs() {
            ov.querySelectorAll('.avl-tabs span').forEach(el => {
                const on = el.dataset.t === tab;
                el.textContent = TABS.find(t => t[0] === el.dataset.t)[1];
                el.style.background = on ? 'var(--primary-color,#cee4f1)' : '#f3f3f3';
                el.style.color = on ? 'var(--text-color,#2a3032)' : '#888';
            });
            $('.avl-url').placeholder = isPair() ? '给 CHAR 的头像链接 https://...' : '头像链接 https://...';
            $('.avl-url2').style.display = isPair() ? 'block' : 'none';
        }
        function renderList() {
            const kw = $('.avl-search').value.trim().toLowerCase();
            const items = lib().filter(it => it.type === tab && (!kw || (it.name || '').toLowerCase().includes(kw) || it.url.toLowerCase().includes(kw)));
            const chat = curChat();
            $('.avl-list').innerHTML = items.length ? items.map(it => {
                const used = chat && (it.type === 'char' ? chat.avatar === it.url : it.type === 'user' ? chat.myAvatar === it.url : (chat.avatar === it.url && chat.myAvatar === it.url2));
                const thumbs = it.type === 'pair'
                    ? `<span style="display:flex;flex-shrink:0;"><img src="${esc(it.url)}" referrerpolicy="no-referrer" loading="lazy" style="${IMG}"><img src="${esc(it.url2)}" referrerpolicy="no-referrer" loading="lazy" style="${IMG}margin-left:-12px;border:2px solid #fff;box-sizing:border-box;"></span>`
                    : `<img src="${esc(it.url)}" referrerpolicy="no-referrer" loading="lazy" style="${IMG}">`;
                return `<div data-id="${esc(it.id)}" style="display:flex;align-items:center;gap:8px;padding:6px 0;border-bottom:1px solid #f3f3f3;">
                    ${thumbs}
                    <div style="flex:1;min-width:0;font-size:13px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">${esc(it.name || '未命名')}${used ? ' <span style="color:var(--primary-color);font-size:11px;">使用中</span>' : ''}</div>
                    <span class="avl-use" style="color:var(--primary-color);cursor:pointer;font-size:13px;">应用</span>
                    ${it.type === 'pair' ? '<span class="avl-swap" style="color:var(--primary-color);cursor:pointer;font-size:13px;">互换</span>' : ''}
                    <span class="avl-edit" style="color:#888;cursor:pointer;font-size:13px;">编辑</span>
                    <span class="avl-del" style="color:#e66;cursor:pointer;font-size:13px;">删除</span>
                </div>`;
            }).join('') : `<div style="font-size:12px;color:#999;padding:12px 0;text-align:center;">${lib().some(x => x.type === tab) ? '没有匹配的头像' : '还没有头像，点下面“添加”加入头像链接吧'}</div>`;
        }
        function showForm(show) { $('.avl-form').style.display = show ? 'block' : 'none'; $('.avl-bar').style.display = show ? 'none' : 'flex'; }
        function resetForm() { editId = null; $('.avl-name').value = ''; $('.avl-url').value = ''; $('.avl-url2').value = ''; $('.avl-add').textContent = '添加'; showForm(false); }
        paintTabs(); renderList();
        $('.avl-tabs').addEventListener('click', e => { const t = e.target.closest('[data-t]'); if (!t) return; tab = t.dataset.t; resetForm(); paintTabs(); renderList(); });
        $('.avl-show').addEventListener('click', () => { showForm(true); $('.avl-url').focus(); });
        $('.avl-search').addEventListener('input', renderList);
        $('.avl-cancel').addEventListener('click', resetForm);
        $('.avl-close').addEventListener('click', () => ov.remove());
        ov.addEventListener('click', e => { if (e.target === ov) ov.remove(); });
        $('.avl-add').addEventListener('click', () => {
            const url = cleanUrl($('.avl-url').value), url2 = isPair() ? cleanUrl($('.avl-url2').value) : '';
            if (!url || (isPair() && !url2)) { showToast(isPair() ? '情头需要填两个有效的链接（http/https）' : '请输入有效的头像链接（http/https）'); return; }
            const name = $('.avl-name').value.trim();
            if (editId) { const it = lib().find(x => x.id === editId); if (it) { it.name = name; it.url = url; if (isPair()) it.url2 = url2; } }
            else lib().push({ id: 'av_' + Date.now() + Math.random().toString(36).slice(2, 6), type: tab, name, url, url2 });
            saveData(); resetForm(); renderList();
        });
        $('.avl-list').addEventListener('click', async e => {
            const row = e.target.closest('[data-id]'); if (!row) return;
            const it = lib().find(x => x.id === row.dataset.id); if (!it) return;
            if (e.target.closest('.avl-use')) {
                if (it.type === 'char') await apply(it.url, '');
                else if (it.type === 'user') await apply('', it.url);
                else await apply(it.url, it.url2);
                showToast(it.type === 'pair' ? '情头已更换' : '头像已更换'); renderList();
            } else if (e.target.closest('.avl-swap')) {
                // 当前已经是互换状态就换回来，否则互换
                const ch = curChat(), swapped = ch && ch.avatar === it.url2 && ch.myAvatar === it.url;
                if (swapped) await apply(it.url, it.url2); else await apply(it.url2, it.url);
                showToast(swapped ? '已换回原来的情头' : '情头已互换应用'); renderList();
            }
            else if (e.target.closest('.avl-edit')) {
                editId = it.id; $('.avl-name').value = it.name || ''; $('.avl-url').value = it.url; $('.avl-url2').value = it.url2 || '';
                $('.avl-add').textContent = '保存修改'; showForm(true);
            } else if (e.target.closest('.avl-del')) {
                if (!confirm('确定从头像库删除“' + (it.name || '未命名') + '”？（不会影响已在使用的头像）')) return;
                db.avatarLibrary = lib().filter(x => x.id !== it.id);
                if (editId === it.id) resetForm();
                saveData(); renderList();
            }
        });
    }
    document.addEventListener('click', e => { if (e.target.closest('.avatar-lib-btn')) open(); });
})();
