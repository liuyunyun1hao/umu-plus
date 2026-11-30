// --- 角色管理逻辑 ---
// 每个绑定角色有三样东西：
//   prompt   ：专属跑图词（NovelAI 用，GPT 在没写设定卡时也沿用）
//   gptCard  ：GPT 角色设定卡（自然语言的固定外貌描述，每次生图都会带上）
//   refImage ：参考图（压缩后的 dataURL；开启「参考图锁脸」且模型是 gpt-image 系列时，随请求一起送给中转的 images/edits）
function initWorkshopCharManagement() {
    const addCharBtn = document.getElementById('workshop-add-char-btn');
    const charListContainer = document.getElementById('workshop-char-list');
    const addCharModal = document.getElementById('workshop-add-char-modal');
    const charSelectionList = document.getElementById('workshop-char-selection-list');
    const confirmAddBtn = document.getElementById('workshop-confirm-add-char-btn');
    const cancelAddBtn = document.getElementById('workshop-cancel-add-char-btn');

    if (!addCharBtn || !charListContainer || !addCharModal) return;

    // 初始化数据结构
    if (!db.workshopSettings) db.workshopSettings = {};
    if (!db.workshopSettings.boundCharacters) db.workshopSettings.boundCharacters = [];

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const charName = (c) => c.remarkName || c.name || '未知角色';

    // ---------- 图片工具 ----------
    const REF_OPTS = { quality: 0.92, maxWidth: 1024, maxHeight: 1024 };
    function dataUrlToBlob(dataUrl) {
        const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl || '');
        if (!m) throw new Error('bad data url');
        const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        return new Blob([bytes], { type: m[1] || 'image/png' });
    }
    async function srcToBlob(src) {
        src = String(src || '');
        if (src.startsWith('data:')) return dataUrlToBlob(src);
        if (/^https?:/i.test(src) || src.startsWith('blob:')) {
            const r = await fetch(src, { mode: 'cors' });
            if (!r.ok) throw new Error('HTTP ' + r.status);
            return await r.blob();
        }
        return dataUrlToBlob('data:image/png;base64,' + src);   // 生图结果的裸 base64
    }
    async function toRefDataUrl(blob) {
        return await compressImage(blob, REF_OPTS);
    }

    // ---------- 顶部：鎖臉开关 + 中转测试 ----------
    function ensureLockBox() {
        if (document.getElementById('workshop-gpt-lock-box')) return;
        const box = document.createElement('div');
        box.id = 'workshop-gpt-lock-box';
        box.className = 'ws-lock-box';
        box.innerHTML = `
            <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;">
                <div style="font-size:14px;font-weight:bold;">GPT 参考图锁脸</div>
                <label class="kkt-switch"><input type="checkbox" id="workshop-gpt-facelock-toggle"><span class="kkt-slider"></span></label>
            </div>
            <div style="font-size:12px;color:#888;line-height:1.6;margin-top:8px;">
                开启后，提示词里出现 <code>{{角色真名}}</code> 的角色，如果设了参考图，会连同参考图一起送给中转的 <code>/v1/images/edits</code>，脸会稳很多。
                只对 <b>gpt-image 系列</b> 模型生效；中转不支持或请求失败时，会自动退回「文字设定卡」模式，不会中断。
            </div>
            <div style="display:flex;align-items:center;gap:8px;margin-top:10px;">
                <button type="button" id="workshop-gpt-edits-test-btn" class="btn btn-small btn-secondary" style="margin:0;">测试中转是否支持</button>
                <span id="workshop-gpt-edits-test-result" style="font-size:12px;color:#999;min-width:0;"></span>
            </div>`;
        charListContainer.parentNode.insertBefore(box, charListContainer);

        const toggle = box.querySelector('#workshop-gpt-facelock-toggle');
        toggle.checked = !!db.workshopSettings.gptFaceLock;
        toggle.addEventListener('change', async () => {
            db.workshopSettings.gptFaceLock = toggle.checked;
            await saveData();
            showToast(toggle.checked ? '已开启参考图锁脸' : '已关闭参考图锁脸');
        });
        box.querySelector('#workshop-gpt-edits-test-btn').addEventListener('click', testEditsSupport);
    }

    // 不带图片发一个空请求：接口存在会回 400/422 之类的参数错误；404/405 才是没有这个接口。不会产生生成费用。
    async function testEditsSupport() {
        const out = document.getElementById('workshop-gpt-edits-test-result');
        const set = (t, color) => { if (out) { out.textContent = t; out.style.color = color || '#999'; } };
        const ws = db.workshopSettings;
        let apiUrl = '', apiKey = '';
        const pr = ws.apiPresets && ws.apiPresets.gpt && ws.activeApiPresetId && ws.activeApiPresetId.gpt
            ? ws.apiPresets.gpt.find(p => p.id === ws.activeApiPresetId.gpt) : null;
        if (pr) { apiUrl = pr.url; apiKey = pr.key; }
        if (!apiUrl) apiUrl = ws.gptApiUrl;
        if (!apiKey) apiKey = ws.gptApiKey;
        if (!apiUrl || !apiKey) { set('请先在 API 页配置 GPT 的地址和密钥', '#d9534f'); return; }
        if (typeof normalizeOpenAIEditsUrl !== 'function') { set('找不到测试功能', '#d9534f'); return; }
        set('测试中…');
        try {
            const fd = new FormData();
            fd.append('model', ws.gptModel || 'gpt-image-1');
            fd.append('prompt', 'test');
            const r = await fetch(normalizeOpenAIEditsUrl(apiUrl), { method: 'POST', headers: { 'Authorization': `Bearer ${apiKey}` }, body: fd });
            if (r.status === 401 || r.status === 403) set(`连得到，但密钥被拒绝（${r.status}）`, '#d9534f');
            else if ([404, 405, 501].includes(r.status)) { window.__umuGptEditsBroken = true; set(`不支持：中转没有 images/edits 接口（${r.status}）。会自动使用文字设定卡`, '#d9534f'); }
            else { window.__umuGptEditsBroken = false; set(`支持：接口存在（回应 ${r.status}，这是预期的参数错误）`, '#2e9d5b'); }
        } catch (e) {
            set('连不上，或被浏览器跨域挡住（中转需要允许 images/edits 跨域）', '#d9534f');
        }
    }

    // ---------- 角色卡片 ----------
    const renderBoundChars = () => {
        charListContainer.innerHTML = '';
        const boundChars = db.workshopSettings.boundCharacters;

        if (boundChars.length === 0) {
            charListContainer.innerHTML = '<div style="text-align: center; color: #999; padding: 20px;">暂无角色，点击右上角添加</div>';
            return;
        }

        boundChars.forEach((boundChar, index) => {
            const char = db.characters.find(c => c.id === boundChar.charId);
            if (!char) return; // 角色可能已被删除

            const itemDiv = document.createElement('div');
            itemDiv.style.cssText = 'border:1px solid #eee;border-radius:8px;padding:12px;background:#fff;position:relative;';

            const hasRef = !!boundChar.refImage;
            itemDiv.innerHTML = `
                <div style="display: flex; align-items: center; gap: 10px; margin-bottom: 10px;">
                    <img src="${esc(char.avatar)}" style="width: 40px; height: 40px; border-radius: 50%; object-fit: cover;">
                    <div style="flex: 1; min-width:0;">
                        <div style="font-weight: bold; font-size: 14px;">${esc(charName(char))}</div>
                        <div style="font-size: 12px; color: #666;">变量: <code>{{${esc(char.realName)}}}</code></div>
                    </div>
                    <button class="icon-btn-simple danger remove-char-btn" title="移除" style="padding: 4px;">
                        <svg viewBox="0 0 24 24" width="18" height="18" fill="currentColor"><path d="M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z"/></svg>
                    </button>
                </div>

                <div style="font-size:12px;color:#888;margin-bottom:4px;">专属跑图词（NovelAI 用）</div>
                <textarea class="char-prompt-input" rows="2" style="width: 100%; box-sizing:border-box; border: 1px solid #ddd; border-radius: 6px; padding: 8px; font-size: 12px;" placeholder="输入该角色的专属跑图词...">${esc(boundChar.prompt || '')}</textarea>

                <div style="font-size:12px;color:#888;margin:10px 0 4px;">GPT 角色设定卡 <span style="color:#b5bcbf;">（每次生图都会固定带上，写越具体越稳）</span></div>
                <textarea class="char-card-input" rows="4" style="width: 100%; box-sizing:border-box; border: 1px solid #ddd; border-radius: 6px; padding: 8px; font-size: 12px;" placeholder="例：约 20 岁的女性，鹅蛋脸，浅褐色大眼睛，黑色及肩直发带齐刘海，左眼下有一颗泪痣，身形纤细，戴银色小耳环。">${esc(boundChar.gptCard || '')}</textarea>

                <div style="font-size:12px;color:#888;margin:10px 0 6px;">参考图 <span style="color:#b5bcbf;">（正脸清楚、背景干净的定妆照最好）</span></div>
                <div style="display:flex;align-items:center;gap:10px;">
                    <div class="ws-ref-thumb${hasRef ? ' has-img' : ''}"${hasRef ? ` style="background-image:url('${esc(boundChar.refImage)}');"` : ''}>${hasRef ? '' : '未设置'}</div>
                    <div style="display:flex;flex-wrap:wrap;gap:6px;">
                        <button type="button" class="btn btn-small btn-secondary ref-upload-btn" style="margin:0;">上传</button>
                        <button type="button" class="btn btn-small btn-secondary ref-avatar-btn" style="margin:0;">用头像</button>
                        <button type="button" class="btn btn-small ref-clear-btn" style="margin:0;${hasRef ? '' : 'display:none;'}">清除</button>
                        <input type="file" class="ref-file-input" accept="image/*" style="display:none;">
                    </div>
                </div>
            `;

            const removeBtn = itemDiv.querySelector('.remove-char-btn');
            const promptInput = itemDiv.querySelector('.char-prompt-input');
            const cardInput = itemDiv.querySelector('.char-card-input');
            const fileInput = itemDiv.querySelector('.ref-file-input');

            removeBtn.addEventListener('click', async () => {
                if (confirm(`确定要从工坊移除角色 ${charName(char)} 吗？`)) {
                    db.workshopSettings.boundCharacters.splice(index, 1);
                    await saveData();
                    renderBoundChars();
                }
            });
            promptInput.addEventListener('change', async (e) => {
                boundChar.prompt = e.target.value.trim();
                await saveData();
            });
            cardInput.addEventListener('change', async (e) => {
                boundChar.gptCard = e.target.value.trim();
                await saveData();
            });

            const saveRef = async (blob) => {
                boundChar.refImage = await toRefDataUrl(blob);
                await saveData();
                renderBoundChars();
                showToast('已设置参考图');
            };
            itemDiv.querySelector('.ref-upload-btn').addEventListener('click', () => fileInput.click());
            fileInput.addEventListener('change', async () => {
                const f = fileInput.files && fileInput.files[0];
                fileInput.value = '';
                if (!f) return;
                try { await saveRef(f); } catch (e) { console.warn(e); showToast('读取图片失败'); }
            });
            itemDiv.querySelector('.ref-avatar-btn').addEventListener('click', async () => {
                try { await saveRef(await srcToBlob(char.avatar)); }
                catch (e) { console.warn(e); showToast('读取头像失败（可能是外链不允许读取），请改用「上传」'); }
            });
            itemDiv.querySelector('.ref-clear-btn').addEventListener('click', async () => {
                delete boundChar.refImage;
                await saveData();
                renderBoundChars();
            });

            charListContainer.appendChild(itemDiv);
        });
    };

    ensureLockBox();
    renderBoundChars();
    window.workshopRenderBoundChars = renderBoundChars;

    // ---------- 预览区：把刚生成的图设为某角色的参考图（定妆照流程） ----------
    function ensureRefButton() {
        const actions = document.getElementById('workshop-preview-actions');
        if (!actions || document.getElementById('workshop-set-ref-btn')) return;
        actions.style.flexWrap = 'wrap';
        actions.style.justifyContent = 'flex-end';
        actions.style.maxWidth = 'calc(100% - 20px)';
        const btn = document.createElement('button');
        btn.id = 'workshop-set-ref-btn';
        btn.className = 'btn btn-small btn-secondary';
        btn.style.cssText = 'background:rgba(255,255,255,.9);color:#333;border:1px solid #ddd;box-shadow:0 2px 4px rgba(0,0,0,.1);';
        btn.textContent = '👤 设为角色参考';
        btn.addEventListener('click', pickCharForRef);
        actions.insertBefore(btn, actions.firstChild);
    }

    function pickCharForRef() {
        const img = (typeof currentGeneratedImage !== 'undefined') ? currentGeneratedImage : null;
        if (!img) { showToast('没有可用的图片'); return; }
        const list = db.workshopSettings.boundCharacters.map(bc => ({ bc, char: db.characters.find(c => c.id === bc.charId) })).filter(x => x.char);
        if (!list.length) { showToast('请先在「角色」页添加角色'); return; }

        const ov = document.createElement('div');
        ov.style.cssText = 'position:fixed;inset:0;z-index:100001;background:rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center;';
        ov.innerHTML = `
            <div style="background:#fff;border-radius:14px;width:80%;max-width:320px;max-height:70vh;overflow:auto;padding:14px;">
                <div style="font-weight:bold;font-size:15px;margin-bottom:10px;">设为哪个角色的参考图？</div>
                ${list.map((x, i) => `<div data-i="${i}" style="display:flex;align-items:center;gap:10px;padding:8px;border-radius:8px;cursor:pointer;border:1px solid #eee;margin-bottom:8px;">
                    <img src="${esc(x.char.avatar)}" style="width:36px;height:36px;border-radius:50%;object-fit:cover;">
                    <div style="flex:1;min-width:0;font-size:14px;">${esc(charName(x.char))}${x.bc.refImage ? '<span style="font-size:11px;color:#b5bcbf;margin-left:6px;">（会覆盖现有参考图）</span>' : ''}</div>
                </div>`).join('')}
                <button type="button" data-cancel="1" class="btn btn-neutral btn-small" style="width:100%;margin:4px 0 0;">取消</button>
            </div>`;
        document.body.appendChild(ov);
        ov.addEventListener('click', async (e) => {
            if (e.target === ov || e.target.closest('[data-cancel]')) { ov.remove(); return; }
            const row = e.target.closest('[data-i]');
            if (!row) return;
            const x = list[Number(row.dataset.i)];
            ov.remove();
            try {
                x.bc.refImage = await toRefDataUrl(await srcToBlob(img));
                await saveData();
                renderBoundChars();
                showToast(`已设为「${charName(x.char)}」的参考图`);
            } catch (err) {
                console.warn(err);
                showToast('读取这张图失败（外链图片可能不允许读取）');
            }
        });
    }
    ensureRefButton();

    // 打开添加角色模态框
    addCharBtn.addEventListener('click', () => {
        charSelectionList.innerHTML = '';
        const boundCharIds = db.workshopSettings.boundCharacters.map(bc => bc.charId);

        // 过滤出尚未绑定的角色
        const availableChars = db.characters.filter(c => !boundCharIds.includes(c.id));

        if (availableChars.length === 0) {
            charSelectionList.innerHTML = '<li style="text-align: center; color: #999; padding: 20px;">没有可添加的角色了</li>';
        } else {
            availableChars.forEach(char => {
                const li = document.createElement('li');
                li.className = 'list-item';
                li.innerHTML = `
                    <label style="display: flex; align-items: center; width: 100%; cursor: pointer; gap: 10px;">
                        <input type="checkbox" value="${esc(char.id)}" class="char-select-checkbox">
                        <img src="${esc(char.avatar)}" style="width: 40px; height: 40px; border-radius: 50%; object-fit: cover;">
                        <div style="flex: 1;">
                            <div style="font-weight: bold;">${esc(charName(char))}</div>
                            <div style="font-size: 12px; color: #666;">${esc(char.realName)}</div>
                        </div>
                    </label>
                `;
                charSelectionList.appendChild(li);
            });
        }

        addCharModal.classList.add('visible');
    });

    // 确认添加角色
    confirmAddBtn.addEventListener('click', async () => {
        const checkboxes = charSelectionList.querySelectorAll('.char-select-checkbox:checked');
        let added = false;

        checkboxes.forEach(cb => {
            db.workshopSettings.boundCharacters.push({
                charId: cb.value,
                prompt: ''
            });
            added = true;
        });

        if (added) {
            await saveData();
            renderBoundChars();
        }
        addCharModal.classList.remove('visible');
    });

    // 取消添加
    cancelAddBtn.addEventListener('click', () => {
        addCharModal.classList.remove('visible');
    });
}
