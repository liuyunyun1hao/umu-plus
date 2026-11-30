// --- 表情包管理 (js/modules/sticker.js) ---

var stickerSearchQuery = '';
function stickerNorm(v) {
    // 繁体先转简体再比对，打繁体也能搜到简体名字的表情包
    return (typeof zhToSimplified === 'function' ? zhToSimplified(String(v || '')) : String(v || ''))
        .toLowerCase().replace(/[\s\u3000]+/g, '');
}
// 当前界面上显示的表情：有搜索词时在【全部表情】里按名称/分组搜索，否则按当前分组
function getStickersForView() {
    const all = Array.isArray(db.myStickers) ? db.myStickers : [];
    const q = stickerNorm(stickerSearchQuery);
    if (q) {
        return all
            .map(st => {
                const n = stickerNorm(st.name), g = stickerNorm(st.group);
                let score = 0;
                if (n === q) score = 100; else if (n.startsWith(q)) score = 80; else if (n.includes(q)) score = 60; else if (g && g.includes(q)) score = 30; else return null;
                return { st, score };
            })
            .filter(Boolean)
            .sort((a, b) => b.score - a.score)
            .map(x => x.st);
    }
    if (currentStickerCategory === 'recent') return [...all].sort((a, b) => (b.lastUsedTime || 0) - (a.lastUsedTime || 0)).slice(0, 20);
    if (currentStickerCategory === 'all') return [...all];
    if (currentStickerCategory === 'ungrouped') return all.filter(x => !x.group);
    return all.filter(x => x.group === currentStickerCategory);
}
function refreshStickerManageButtons() {
    const n = selectedStickerIds.size;
    const c = document.getElementById('sticker-select-count'); if (c) c.textContent = `已选 ${n} 项`;
    ['delete-selected-stickers-btn', 'move-sticker-group-btn', 'edit-selected-stickers-btn'].forEach(id => { const b = document.getElementById(id); if (b) b.disabled = n === 0; });
}

async function setupStickerSystem() {
    const stickerMenuBtn = document.getElementById('sticker-menu-btn');
    const stickerMenuActionSheet = document.getElementById('sticker-menu-actionsheet');
    const stickerCategoryBar = document.getElementById('sticker-category-bar');
    
    const menuMultiSelectBtn = document.getElementById('menu-multi-select-btn');
    const menuBatchImportBtn = document.getElementById('menu-batch-import-btn');
    const menuAddNewBtn = document.getElementById('menu-add-new-btn');
    const menuCancelBtn = document.getElementById('menu-cancel-btn');

    const deleteSelectedStickersBtn = document.getElementById('delete-selected-stickers-btn');
    const moveStickerGroupBtn = document.getElementById('move-sticker-group-btn');
    const stickerManageBar = document.getElementById('sticker-manage-bar');
    const selectAllStickersBtn = document.getElementById('select-all-stickers-btn');

    const moveStickerModal = document.getElementById('move-sticker-modal');
    const moveTargetGroupInput = document.getElementById('move-target-group-input');
    const confirmMoveStickerBtn = document.getElementById('confirm-move-sticker-btn');
    const cancelMoveStickerBtn = document.getElementById('cancel-move-sticker-btn');
    const existingGroupsList = document.getElementById('existing-groups-list');

    const batchAddStickerModal = document.getElementById('batch-add-sticker-modal');
    const batchAddStickerForm = document.getElementById('batch-add-sticker-form');
    const stickerUrlsTextarea = document.getElementById('sticker-urls-textarea');
    const batchStickerGroupInput = document.getElementById('batch-sticker-group');
    const stickerBatchFileInput = document.getElementById('sticker-batch-file');
    const exportStickerTxtBtn = document.getElementById('export-sticker-txt-btn');
    const addStickerModal = document.getElementById('add-sticker-modal');
    const addStickerForm = document.getElementById('add-sticker-form');
    const stickerNameInput = document.getElementById('sticker-name');
    const stickerGroupInput = document.getElementById('sticker-group');
    const stickerEditIdInput = document.getElementById('sticker-edit-id');
    const stickerPreview = document.getElementById('sticker-preview');
    const stickerUrlInput = document.getElementById('sticker-url-input');
    const stickerFileUpload = document.getElementById('sticker-file-upload');
    const addStickerModalTitle = document.getElementById('add-sticker-modal-title');

    stickerMenuBtn.addEventListener('click', () => {
        if (isStickerManageMode) {
            exitStickerManageMode();
        } else {
            stickerMenuActionSheet.classList.add('visible');
        }
    });

    menuCancelBtn.addEventListener('click', () => stickerMenuActionSheet.classList.remove('visible'));

    menuMultiSelectBtn.addEventListener('click', () => {
        stickerMenuActionSheet.classList.remove('visible');
        enterStickerManageMode();
    });

    function enterStickerManageMode() {
        isStickerManageMode = true;
        stickerManageBar.style.display = 'block';
        
        stickerMenuBtn.innerHTML = '<span style="font-size:13.5px; font-weight:500; letter-spacing:.08em; color:var(--sh-text, var(--primary-color));">完成</span>';
        selectedStickerIds.clear();
        updateStickerSelectCount();
        renderStickerGrid(); 
    }

    function exitStickerManageMode() {
        isStickerManageMode = false;
        stickerManageBar.style.display = 'none';
        
        stickerMenuBtn.innerHTML = '<svg viewBox="0 0 24 24" width="24" height="24" fill="currentColor"><path d="M3,6H21V8H3V6M3,11H21V13H3V11M3,16H21V18H3V16Z" /></svg>';
        selectedStickerIds.clear();
        renderStickerGrid();
    }

    function updateStickerSelectCount() {
        refreshStickerManageButtons();
    }

    menuBatchImportBtn.addEventListener('click', () => {
        stickerMenuActionSheet.classList.remove('visible');
        batchAddStickerModal.classList.add('visible');
        stickerUrlsTextarea.value = '';
        batchStickerGroupInput.value = '';
    });

    menuAddNewBtn.addEventListener('click', () => {
        stickerMenuActionSheet.classList.remove('visible');
        addStickerModalTitle.textContent = '添加新表情';
        addStickerForm.reset();
        stickerEditIdInput.value = '';
        stickerPreview.innerHTML = '<span>预览</span>';
        stickerUrlInput.disabled = false;
        stickerUrlInput.placeholder = '粘贴图片URL';
        addStickerModal.classList.add('visible');
    });

    selectAllStickersBtn.addEventListener('click', () => {
        const stickersToSelect = getStickersForView();
        
        stickersToSelect.forEach(s => selectedStickerIds.add(s.id));
        
        updateStickerSelectCount();
        renderStickerGrid();
        showToast(stickerSearchQuery.trim() ? `已全选搜索结果 ${stickersToSelect.length} 个表情` : `已全选当前分组 ${stickersToSelect.length} 个表情`);
    });

    deleteSelectedStickersBtn.addEventListener('click', async () => {
        if (selectedStickerIds.size === 0) return;
        if (confirm(`确定要删除这 ${selectedStickerIds.size} 个表情吗？`)) {
            const idsToDelete = Array.from(selectedStickerIds);

            await dexieDB.myStickers.bulkDelete(idsToDelete);

            db.myStickers = db.myStickers.filter(s => !selectedStickerIds.has(s.id));
            
            await saveData();
            
            showToast('表情已彻底删除');
            exitStickerManageMode();
        }
    });

    moveStickerGroupBtn.addEventListener('click', () => {
        existingGroupsList.innerHTML = '';
        const groups = [...new Set(db.myStickers.map(s => s.group).filter(g => g))];
        groups.forEach(g => {
            const option = document.createElement('option');
            option.value = g;
            existingGroupsList.appendChild(option);
        });
        
        moveTargetGroupInput.value = '';
        moveStickerModal.classList.add('visible');
    });

    cancelMoveStickerBtn.addEventListener('click', () => moveStickerModal.classList.remove('visible'));

    confirmMoveStickerBtn.addEventListener('click', async () => {
        const newGroup = moveTargetGroupInput.value.trim();
        
        db.myStickers.forEach(s => {
            if (selectedStickerIds.has(s.id)) {
                s.group = newGroup;
            }
        });
        
        await saveData();
        showToast('分组已更新');
        moveStickerModal.classList.remove('visible');
        exitStickerManageMode();
        renderStickerCategories(); 
        renderStickerGrid();
    });

    stickerCategoryBar.addEventListener('click', (e) => {
        const item = e.target.closest('.sticker-category-item');
        if (item) {
            currentStickerCategory = item.dataset.category;
            if (stickerSearchQuery) {
                stickerSearchQuery = '';
                const si = document.getElementById('sticker-search-input'); if (si) si.value = '';
            }
            renderStickerCategories(); 
            renderStickerGrid(); 
        }
    });

    // 管理模式下长按分组名称可直接重命名。
    let categoryLongPressTimer = null;
    let categoryLongPressTriggered = false;
    const startCategoryLongPress = (e) => {
        const item = e.target.closest('.sticker-category-item');
        if (!item || !isStickerManageMode) return;
        const category = item.dataset.category;
        if (['recent', 'all', 'ungrouped'].includes(category)) return;

        categoryLongPressTriggered = false;
        clearTimeout(categoryLongPressTimer);
        categoryLongPressTimer = setTimeout(async () => {
            categoryLongPressTriggered = true;
            const oldName = category;
            const newName = prompt('修改分组名称', oldName);
            if (newName === null) return;
            const trimmedName = newName.trim();
            if (!trimmedName || trimmedName === oldName) return;
            if (db.myStickers.some(s => s.group === trimmedName)) {
                showToast('该分组名称已存在');
                return;
            }

            db.myStickers.forEach(sticker => {
                if (sticker.group === oldName) sticker.group = trimmedName;
            });
            if (currentStickerCategory === oldName) currentStickerCategory = trimmedName;
            await saveData();
            renderStickerCategories();
            renderStickerGrid();
            showToast('分组名称已修改');
        }, 600);
    };
    const cancelCategoryLongPress = () => {
        clearTimeout(categoryLongPressTimer);
        categoryLongPressTimer = null;
    };
    stickerCategoryBar.addEventListener('pointerdown', startCategoryLongPress);
    stickerCategoryBar.addEventListener('pointerup', cancelCategoryLongPress);
    stickerCategoryBar.addEventListener('pointerleave', cancelCategoryLongPress);
    stickerCategoryBar.addEventListener('pointercancel', cancelCategoryLongPress);
    stickerCategoryBar.addEventListener('click', (e) => {
        if (categoryLongPressTriggered) {
            categoryLongPressTriggered = false;
            e.preventDefault();
            e.stopPropagation();
        }
    }, true);

    // ---------- 搜索 ----------
    const searchBtn = document.getElementById('sticker-search-btn');
    const searchRow = document.getElementById('sticker-search-row');
    const searchInput = document.getElementById('sticker-search-input');
    const searchClear = document.getElementById('sticker-search-clear');
    const closeSearch = () => {
        stickerSearchQuery = '';
        if (searchInput) searchInput.value = '';
        if (searchRow) searchRow.style.display = 'none';
        renderStickerGrid();
    };
    if (searchBtn && searchRow && searchInput) {
        searchBtn.addEventListener('click', () => {
            if (searchRow.style.display === 'none') { searchRow.style.display = 'flex'; searchInput.focus(); }
            else closeSearch();
        });
        searchInput.addEventListener('input', () => { stickerSearchQuery = searchInput.value; renderStickerGrid(); });
        if (searchClear) searchClear.addEventListener('click', closeSearch);
    }

    // ---------- 编辑（先在多选模式里选中，再点「编辑」） ----------
    const editSelectedBtn = document.getElementById('edit-selected-stickers-btn');
    const closeModalById = (id) => { const m = document.getElementById(id); if (m) m.classList.remove('visible'); };
    function openSingleEdit(st) {
        addStickerModalTitle.textContent = '编辑表情';
        addStickerForm.reset();
        stickerEditIdInput.value = st.id;
        stickerNameInput.value = st.name || '';
        stickerGroupInput.value = st.group || '';
        const isLocal = String(st.data || '').startsWith('data:');
        stickerUrlInput.disabled = false;
        stickerUrlInput.value = isLocal ? '' : (st.data || '');
        stickerUrlInput.placeholder = isLocal ? '本地上传的图片（想换成链接可在此粘贴）' : '粘贴图片URL';
        stickerPreview.innerHTML = `<img src="${esc4sticker(st.data)}" alt="预览">`;
        addStickerModal.classList.add('visible');
    }
    function esc4sticker(v) { return String(v == null ? '' : v).replace(/"/g, '&quot;'); }

    function openBatchEdit(list) {
        let m = document.getElementById('batch-edit-sticker-modal');
        if (m) m.remove();
        m = document.createElement('div');
        m.id = 'batch-edit-sticker-modal';
        m.className = 'modal-overlay visible';
        // 每行一个：名称:链接（本地上传的图片显示为 [本地图片]，保持不动即可）
        const text = list.map(st => `${String(st.name || '').replace(/[\r\n]+/g, ' ')}:${String(st.data || '').startsWith('data:') ? '[本地图片]' : st.data}`).join('\n');
        m.innerHTML = `<div class="modal-window" style="max-width:440px;">
            <h3>批量编辑（${list.length} 个）</h3>
            <p style="font-size:12px;color:#888;margin:0 0 8px;line-height:1.6;">每行一个，格式「描述:链接」。不要增删或调换行；本地上传的图片显示为 [本地图片]，保持不动即可。</p>
            <textarea id="batch-edit-sticker-text" rows="10" style="width:100%;box-sizing:border-box;border:1px solid #eee;border-radius:8px;padding:8px;font-size:12px;line-height:1.6;white-space:pre;overflow:auto;"></textarea>
            <div style="display:flex;gap:10px;margin-top:14px;">
                <button type="button" class="btn btn-primary" id="batch-edit-sticker-save" style="flex:1;">保存</button>
                <button type="button" class="btn btn-neutral" id="batch-edit-sticker-cancel" style="flex:1;">取消</button>
            </div></div>`;
        document.body.appendChild(m);
        const ta = m.querySelector('#batch-edit-sticker-text');
        ta.value = text;
        const close = () => m.remove();
        m.querySelector('#batch-edit-sticker-cancel').addEventListener('click', close);
        m.addEventListener('click', (e) => { if (e.target === m) close(); });
        m.querySelector('#batch-edit-sticker-save').addEventListener('click', async () => {
            const lines = ta.value.replace(/\r\n?/g, '\n').split('\n').map(l => l.trim()).filter(Boolean);
            if (lines.length !== list.length) return showToast(`需要保持 ${list.length} 行，现在是 ${lines.length} 行`);
            const parsed = [];
            for (let i = 0; i < lines.length; i++) {
                const line = lines[i];
                const ci = (() => { const a = line.indexOf(':'), b = line.indexOf('：'); return a < 0 ? b : (b < 0 ? a : Math.min(a, b)); })();
                if (ci <= 0) return showToast(`第 ${i + 1} 行缺少「描述:链接」格式`);
                const name = line.substring(0, ci).trim();
                const url = line.substring(ci + 1).trim();
                const wasLocal = String(list[i].data || '').startsWith('data:');
                if (!name) return showToast(`第 ${i + 1} 行描述为空`);
                if (url === '[本地图片]') {
                    if (!wasLocal) return showToast(`第 ${i + 1} 行需要填写链接`);
                    parsed.push({ name, data: list[i].data });
                } else {
                    if (!/^https?:\/\//i.test(url) && !url.startsWith('data:')) return showToast(`第 ${i + 1} 行链接需以 http 开头`);
                    parsed.push({ name, data: url });
                }
            }
            list.forEach((st, i) => { st.name = parsed[i].name; st.data = parsed[i].data; });   // list 里是 db.myStickers 的原对象
            await saveData();
            close();
            showToast(`已更新 ${list.length} 个表情`);
            exitStickerManageMode();
            renderStickerCategories();
            renderStickerGrid();
        });
    }

    if (editSelectedBtn) editSelectedBtn.addEventListener('click', () => {
        const list = db.myStickers.filter(st => selectedStickerIds.has(st.id));
        if (!list.length) return;
        if (list.length === 1) openSingleEdit(list[0]);
        else openBatchEdit(list);
    });

    batchAddStickerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const textInput = stickerUrlsTextarea.value.trim();
        const groupName = batchStickerGroupInput.value.trim();
        if (!textInput) return showToast('请输入数据');
        const lines = textInput.split('\n');
        const newStickers = [];
        for (const line of lines) {
            let trimmedLine = line.trim().replace('：', ':');
            if (!trimmedLine) continue;
            const colonIndex = trimmedLine.indexOf(':');
            if (colonIndex <= 0) continue;
            const name = trimmedLine.substring(0, colonIndex).trim();
            const url = trimmedLine.substring(colonIndex + 1).trim();
            if (name && url.startsWith('http')) {
                newStickers.push({
                    id: `sticker_${Date.now()}_${Math.random().toString(36).substr(2, 9)}`,
                    name: name,
                    data: url,
                    group: groupName,
                    lastUsedTime: Date.now() 
                });
            }
        }
        if (newStickers.length > 0) {
            db.myStickers.push(...newStickers);
            await saveData();
            batchAddStickerModal.classList.remove('visible');
            showToast(`导入 ${newStickers.length} 个表情`);
            renderStickerCategories();
            renderStickerGrid();
        } else {
            showToast('格式错误');
        }
    });

    addStickerForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        const name = stickerNameInput.value.trim();
        const group = stickerGroupInput.value.trim();
        const id = stickerEditIdInput.value;
        const previewImg = stickerPreview.querySelector('img');
        const data = previewImg ? previewImg.src : null;
        if (!name || !data) return showToast('请填写完整');
        
        const stickerData = { name, data, group, lastUsedTime: Date.now() };
        
        if (id) {
            const index = db.myStickers.findIndex(s => s.id === id);
            if (index > -1) {
                delete stickerData.lastUsedTime;   // 编辑不改变「最近使用」的排序
                db.myStickers[index] = { ...db.myStickers[index], ...stickerData };
            }
        } else {
            stickerData.id = `sticker_${Date.now()}`;
            db.myStickers.push(stickerData);
        }
        await saveData();
        addStickerModal.classList.remove('visible');
        showToast('保存成功');
        renderStickerCategories();
        renderStickerGrid();
    });
    
    stickerUrlInput.addEventListener('input', (e) => {
        stickerPreview.innerHTML = `<img src="${e.target.value}" alt="预览">`;
        stickerFileUpload.value = '';
    });
    stickerFileUpload.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (file) {
            try {
                const compressedUrl = await compressImage(file, {quality: 0.8, maxWidth: 200, maxHeight: 200});
                stickerPreview.innerHTML = `<img src="${compressedUrl}" alt="预览">`;
                stickerUrlInput.value = '';
                stickerUrlInput.disabled = true;
            } catch (error) {
                showToast('压缩失败');
            }
        }
    });

    // 从 TXT / Word 批量导入：读取文件内容，整理成“名称:URL”逐行格式，
    // 并自动使用文件名作为本批次分组名称。
    if (stickerBatchFileInput) {
        stickerBatchFileInput.addEventListener('change', async (e) => {
            const file = e.target.files?.[0];
            if (!file) return;

            try {
                let rawText = '';
                if (/\.docx$/i.test(file.name)) {
                    if (typeof mammoth === 'undefined') {
                        throw new Error('Word 解析库未加载');
                    }
                    const buffer = await file.arrayBuffer();
                    const result = await mammoth.extractRawText({ arrayBuffer: buffer });
                    rawText = result.value || '';
                } else {
                    rawText = await file.text();
                }

                const normalizedLines = rawText
                    .replace(/\r\n?/g, '\n')
                    .split('\n')
                    .map(line => line.trim())
                    .filter(Boolean)
                    .map(line => {
                        const colonIndex = line.indexOf(':') >= 0 ? line.indexOf(':') : line.indexOf('：');
                        if (colonIndex <= 0) return null;
                        const name = line.substring(0, colonIndex).trim();
                        const url = line.substring(colonIndex + 1).trim();
                        if (!name || !/^https?:\/\//i.test(url)) return null;
                        return `${name}:${url}`;
                    })
                    .filter(Boolean);

                stickerUrlsTextarea.value = normalizedLines.join('\n');
                const groupName = file.name.replace(/\.(txt|docx)$/i, '').trim();
                batchStickerGroupInput.value = groupName;

                if (!normalizedLines.length) {
                    showToast('文件中没有找到有效的“名称:URL”数据');
                } else {
                    showToast(`已读取 ${normalizedLines.length} 条表情数据`);
                }
            } catch (error) {
                console.error('批量导入文件失败:', error);
                showToast('文件读取失败，请使用 TXT 或 DOCX 文件');
            } finally {
                e.target.value = '';
            }
        });
    }

    // 导出当前管理分组为 TXT，仅保留“描述:URL”。
    if (exportStickerTxtBtn) {
        exportStickerTxtBtn.addEventListener('click', () => {
            let stickers = [];
            let fileName = '表情包';

            if (currentStickerCategory === 'recent') {
                stickers = [...db.myStickers]
                    .sort((a, b) => (b.lastUsedTime || 0) - (a.lastUsedTime || 0))
                    .slice(0, 20);
                fileName = '最近使用表情包';
            } else if (currentStickerCategory === 'all') {
                stickers = [...db.myStickers];
                fileName = '全部表情包';
            } else if (currentStickerCategory === 'ungrouped') {
                stickers = db.myStickers.filter(s => !s.group);
                fileName = '未分类表情包';
            } else {
                stickers = db.myStickers.filter(s => s.group === currentStickerCategory);
                fileName = currentStickerCategory || '表情包';
            }

            const lines = stickers
                .filter(s => s && s.name && s.data)
                .map(s => `${s.name}:${s.data}`);

            if (!lines.length) {
                showToast('当前分组没有可导出的表情');
                return;
            }

            const blob = new Blob(['\uFEFF' + lines.join('\n')], { type: 'text/plain;charset=utf-8' });
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = `${fileName}.txt`;
            document.body.appendChild(a);
            a.click();
            a.remove();
            URL.revokeObjectURL(url);
            showToast(`已导出 ${lines.length} 个表情`);
        });
    }

    const stickerToggleBtn = document.getElementById('sticker-toggle-btn');
    setupStickerMatchInput();

    stickerToggleBtn.addEventListener('click', (e) => {
        e.preventDefault();
        const msgInput = document.getElementById('message-input');
        const isKeyboardOpen = (document.activeElement === msgInput);
        
        if (msgInput) msgInput.blur(); // 强制收起键盘

        if (isKeyboardOpen) {
             // 键盘 -> 面板：无动画
             showPanel('sticker', true);
        } else {
            if (chatExpansionPanel.classList.contains('visible') && panelStickerArea.style.display !== 'none') {
                showPanel('none'); // 面板 -> 关闭：默认有动画
            } else {
                // 关闭 -> 面板 或 面板(功能) -> 面板(表情)：默认有动画
                showPanel('sticker');
            }
        }
    });
}

function setupStickerMatchInput() {
    const input = document.getElementById('message-input');
    const popup = document.getElementById('sticker-match-popup');
    const list = document.getElementById('sticker-match-list');
    if (!input || !popup || !list) return;

    // 输入框匹配：繁体先转成简体再比对，所以打繁体也能搜到简体名字的表情包
    const normalize = (value) => (typeof zhToSimplified === 'function' ? zhToSimplified(String(value || '')) : String(value || ''))
        .toLowerCase()
        .replace(/[\s\u3000]+/g, '')
        .replace(/[「」『』【】\[\]()（）{}]/g, '');

    const hide = () => {
        popup.classList.remove('visible');
        popup.setAttribute('aria-hidden', 'true');
    };

    const getCurrentChat = () => {
        if (!currentChatId) return null;
        return currentChatType === 'private'
            ? db.characters.find(c => c.id === currentChatId)
            : db.groups.find(g => g.id === currentChatId);
    };

    const renderMatches = () => {
        const chat = getCurrentChat();
        if (!chat || !chat.stickerMatchEnabled) {
            hide();
            return;
        }

        const raw = input.value.trim();
        const query = normalize(raw);
        if (!query || !Array.isArray(db.myStickers) || db.myStickers.length === 0) {
            hide();
            return;
        }

        const matches = db.myStickers
            .map(sticker => {
                const name = normalize(sticker.name);
                if (!name) return null;
                let score = 0;
                if (name === query) score = 100;
                else if (name.startsWith(query)) score = 80;
                else if (name.includes(query)) score = 60;
                else if (query.includes(name)) score = 50;
                else return null;
                return { sticker, score };
            })
            .filter(Boolean)
            .sort((a, b) => b.score - a.score || String(a.sticker.name).localeCompare(String(b.sticker.name), 'zh-CN'))
            .slice(0, 20)
            .map(item => item.sticker);

        if (!matches.length) {
            hide();
            return;
        }

        list.innerHTML = '';
        matches.forEach(sticker => {
            const item = document.createElement('button');
            item.type = 'button';
            item.className = 'sticker-match-item';
            item.innerHTML = `<img src="${sticker.data}" alt=""><span>${sticker.name}</span>`;
            item.addEventListener('mousedown', (e) => e.preventDefault());
            item.addEventListener('click', async () => {
                await sendSticker(sticker);
                input.value = '';
                hide();
            });
            list.appendChild(item);
        });

        // 这里调节的是弹窗的上下位置，不是弹窗本身的大小。
        // 正数向上移动，负数向下移动；默认值为 0。
        const positionSource = document.getElementById('setting-sticker-match-position');
        const position = Math.min(220, Math.max(-100, parseInt(positionSource?.value, 10) || parseInt(chat.stickerMatchPosition, 10) || 0));
        popup.style.bottom = `calc(100% + ${position}px)`;
        popup.classList.add('visible');
        popup.setAttribute('aria-hidden', 'false');
    };

    input.addEventListener('input', renderMatches);
    input.addEventListener('focus', () => {
        if (input.value.trim()) renderMatches();
    });
    input.addEventListener('blur', () => {
        setTimeout(hide, 160);
    });

    // 切换聊天后，输入框内容或设置可能发生变化。
    document.addEventListener('chat-screen-updated', renderMatches);
    window.refreshStickerMatchPopup = renderMatches;
}

function renderStickerCategories() {
    const bar = document.getElementById('sticker-category-bar');
    bar.innerHTML = '';

    const groups = [...new Set(db.myStickers.map(s => s.group).filter(g => g))];
    
    const categories = [
        { id: 'recent', name: '最近使用' },
        { id: 'all', name: '全部' },
        ...groups.map(g => ({ id: g, name: g })),
        { id: 'ungrouped', name: '未分类' }
    ];

    categories.forEach(cat => {
        const item = document.createElement('div');
        item.className = `sticker-category-item ${currentStickerCategory === cat.id ? 'active' : ''}`;
        item.textContent = cat.name;
        item.dataset.category = cat.id;
        bar.appendChild(item);
    });
}

function renderStickerGrid() {
    const container = document.getElementById('sticker-grid-container');
    container.innerHTML = '';

    const stickersToShow = getStickersForView();
    const searching = !!stickerSearchQuery.trim();

    if (stickersToShow.length === 0) {
        let msg = '该分组下没有表情';
        if (searching) msg = '没有找到相关表情';
        else if (currentStickerCategory === 'recent') msg = '还没有使用过表情包哦';
        container.innerHTML = `<p style="color:#aaa; text-align:center; grid-column:1/-1; padding:20px;">${msg}</p>`;
        return;
    }

    stickersToShow.forEach(sticker => {
        const item = document.createElement('div');
        item.className = 'sticker-item';
        
        if (isStickerManageMode) {
            item.classList.add('is-managing');
            if (selectedStickerIds.has(sticker.id)) {
                item.classList.add('is-selected');
            }
        }
        
        item.innerHTML = `<img src="${sticker.data}" alt="${sticker.name}"><span style="font-size:10px; margin-top:4px; color:#888; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; width:100%; text-align:center;">${sticker.name}</span>`;

        item.addEventListener('click', () => {
            if (isStickerManageMode) {
                if (selectedStickerIds.has(sticker.id)) {
                    selectedStickerIds.delete(sticker.id);
                    item.classList.remove('is-selected');
                } else {
                    selectedStickerIds.add(sticker.id);
                    item.classList.add('is-selected');
                }
                refreshStickerManageButtons();
            } else {
                sendSticker(sticker);
            }
        });

        container.appendChild(item);
    });
}

function handleStickerLongPress(stickerId) {
    if (isStickerManageMode) return;
    clearTimeout(longPressTimer);
    currentStickerActionTarget = stickerId;
    document.getElementById('sticker-actionsheet').classList.add('visible');
}

async function sendSticker(sticker) {
    const dbSticker = db.myStickers.find(s => s.id === sticker.id);
    if (dbSticker) {
        dbSticker.lastUsedTime = Date.now();
    }

    const chat = (currentChatType === 'private') ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    const myName = (currentChatType === 'private') ? chat.myName : chat.me.nickname;
    
    const messageContentForAI = `[${myName}发送的表情包：${sticker.name}]`;
    const message = {
        id: `msg_${Date.now()}`,
        role: 'user',
        content: messageContentForAI,
        parts: [{type: 'text', text: messageContentForAI}],
        timestamp: Date.now(),
        stickerData: sticker.data 
    };
    if (currentChatType === 'group') {
        message.senderId = 'user_me';
    }
    chat.history.push(message);
    addMessageBubble(message, currentChatId, currentChatType);
    
    await saveData(); 
    renderChatList();
    
    showPanel('none');
}
