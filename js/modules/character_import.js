// --- 角色导入与创建模块 ---

let pendingImportData = null;

function setupAddCharModal() {
    const form = document.getElementById('add-char-form');
    const seg = document.getElementById('nc-mode-seg');
    const docGroup = document.getElementById('nc-doc-group');
    const docInput = document.getElementById('nc-doc-input');
    const docPick = document.getElementById('nc-doc-pick');
    const docHint = document.getElementById('nc-doc-hint');
    let mode = 'manual';
    let docPersona = '';

    const setMode = (m) => {
        mode = m;
        seg.querySelectorAll('.nc-seg-btn').forEach(b => b.classList.toggle('active', b.dataset.mode === m));
        docGroup.style.display = m === 'doc' ? '' : 'none';
    };
    const resetDoc = () => {
        docPersona = '';
        docInput.value = '';
        docPick.textContent = '选择 TXT / Word / JSON 文档';
        docPick.classList.remove('has-file');
        docHint.textContent = '文档内容将作为角色人设';
    };
    seg.addEventListener('click', (e) => {
        const b = e.target.closest('.nc-seg-btn');
        if (b) setMode(b.dataset.mode);
    });
    const modalEl = document.getElementById('add-char-modal');
    const toTop = () => { const w = modalEl.querySelector('.modal-window'); if (w) w.scrollTop = 0; };
    form.addEventListener('reset', () => { setMode('manual'); resetDoc(); toTop(); });
    new MutationObserver(() => { if (modalEl.classList.contains('visible')) toTop(); }).observe(modalEl, { attributes: true, attributeFilter: ['class'] });

    const NAME_KEYS = ['name', 'Name', 'char_name', '姓名', '名字', '名称', '角色名', '角色姓名', '角色名称'];
    const NAME_LINE = /^[\s>*#\-·•【\[]*(?:姓名|名字|角色名称|角色姓名|角色名|名称|name)[\s】\]*]*[:：]\s*(.+?)\s*$/im;
    const pickName = (obj) => {
        for (const k of NAME_KEYS) if (typeof obj[k] === 'string' && obj[k].trim()) return obj[k].trim();
        return '';
    };
    const nameFromText = (t) => {
        const m = NAME_LINE.exec(t);
        return m ? m[1].replace(/[*】\]]+$/, '').trim() : '';
    };
    const readDocText = async (file) => {
        const ext = (file.name.split('.').pop() || '').toLowerCase();
        if (ext === 'txt') { const t = await file.text(); return { text: t, name: nameFromText(t) }; }
        if (ext === 'docx') {
            if (typeof mammoth === 'undefined') throw new Error('缺少 Word 文档解析库');
            const r = await mammoth.extractRawText({ arrayBuffer: await file.arrayBuffer() });
            return { text: r.value || '', name: nameFromText(r.value || '') };
        }
        if (ext === 'doc') throw new Error('旧版 .doc 为二进制格式，请另存为 .docx 后再导入');
        if (ext === 'json') {
            const raw = await file.text();
            let data;
            try { data = JSON.parse(raw); } catch (e) { throw new Error('JSON 格式不正确'); }
            const d = (data && typeof data === 'object' && !Array.isArray(data)) ? (data.data && typeof data.data === 'object' ? data.data : data) : null;
            if (d) {
                const parts = [d.persona, d.description, d.personality, d.scenario, d['人设'], d['设定'], d['简介']].filter(v => typeof v === 'string' && v.trim());
                const name = pickName(d);
                if (parts.length) return { text: parts.join('\n\n'), name };
                const single = d.content ?? d.text ?? d['内容'];
                if (typeof single === 'string' && single.trim()) return { text: single, name };
            }
            return { text: typeof data === 'string' ? data : JSON.stringify(data, null, 2), name: d ? pickName(d) : '' };
        }
        throw new Error('不支持的文档格式');
    };

    docPick.addEventListener('click', () => { docInput.value = ''; docInput.click(); });
    docInput.addEventListener('change', async () => {
        const file = docInput.files && docInput.files[0];
        if (!file) return;
        try {
            const { text, name } = await readDocText(file);
            const t = String(text || '').trim();
            if (!t) throw new Error('文档没有可导入的内容');
            docPersona = t;
            document.getElementById('char-persona-input').value = t;
            docPick.textContent = file.name;
            docPick.classList.add('has-file');
            docHint.textContent = `已读取 ${t.length} 字`;
            const base = (name || file.name.replace(/\.[^.]+$/, '') || '').trim();
            const realEl = document.getElementById('char-real-name');
            const remarkEl = document.getElementById('char-remark-name');
            if (base && !realEl.value.trim()) realEl.value = base;
            if (base && !remarkEl.value.trim()) remarkEl.value = base;
        } catch (err) {
            resetDoc();
            showToast(`导入失败：${err.message}`);
        }
    });

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (mode === 'doc' && !docPersona) { showToast('请先选择角色设定文档'); return; }
        const newChar = {
            peekData: {}, 
            id: `char_${Date.now()}`,
            realName: document.getElementById('char-real-name').value,
            remarkName: document.getElementById('char-remark-name').value,
            persona: (document.getElementById('char-persona-input').value || '').trim(),
            avatar: 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg',
            myName: document.getElementById('my-name-for-char').value || 'user',
            myRemarkName: '',
            myPersona: '',
            myAvatar: 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg',
            theme: 'white_pink',
            maxMemory: 100,
            chatBg: '',
            history: [],
            isPinned: false,
            status: '在线',
            worldBookIds: [],
            useCustomBubbleCss: false,
            customBubbleCss: '',
            bilingualBubbleStyle: 'under',
            unreadCount: 0,
            memoryJournals: [],
            journalWorldBookIds: [],
            peekScreenSettings: { wallpaper: '', customIcons: {}, unlockAvatar: '' },
            lastUserMessageTimestamp: null,
            statusPanel: {
                enabled: false,
                promptSuffix: '',
                regexPattern: '',
                replacePattern: '',
                historyLimit: 3,
                currentStatusRaw: '',
                currentStatusHtml: '',
                history: []
            },
            autoReply: {
                enabled: false,
                interval: 60,
                lastTriggerTime: 0
            }
       };
        db.characters.push(newChar);
        await saveData();
        renderChatList();
        document.getElementById('add-char-modal').classList.remove('visible');
        showToast(`角色“${newChar.remarkName}”创建成功！`);
        promptForBackupIfNeeded('new_char');
    });
}

async function handleCharacterImport(file) {
    if (!file) return;
    showToast('正在解析角色卡...');
    try {
        let result;
        if (file.name.endsWith('.png')) {
            result = await parseCharPng(file);
        } else if (file.name.endsWith('.json')) {
            result = await parseCharJson(file);
        } else {
            throw new Error('不支持的文件格式。请选择 .png 或 .json 文件。');
        }

        if (result) {
            showImportConfirmModal(result.data, result.avatar);
        }
    } catch (error) {
        console.error('角色卡导入失败:', error);
        showToast(`导入失败: ${error.message}`);
    }
}

function parseCharPng(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsArrayBuffer(file);
        reader.onload = (e) => {
            try {
                const buffer = e.target.result;
                const view = new DataView(buffer);
                const signature = [137, 80, 78, 71, 13, 10, 26, 10];
                for (let i = 0; i < signature.length; i++) {
                    if (view.getUint8(i) !== signature[i]) {
                        return reject(new Error('文件不是一个有效的PNG。'));
                    }
                }

                let offset = 8;
                let charaData = null;

                while (offset < view.byteLength) {
                    const length = view.getUint32(offset);
                    const type = String.fromCharCode(view.getUint8(offset + 4), view.getUint8(offset + 5), view.getUint8(offset + 6), view.getUint8(offset + 7));
                    
                    if (type === 'tEXt') {
                        const textChunk = new Uint8Array(buffer, offset + 8, length);
                        let separatorIndex = -1;
                        for(let i = 0; i < textChunk.length; i++) {
                            if (textChunk[i] === 0) {
                                separatorIndex = i;
                                break;
                            }
                        }

                        if (separatorIndex !== -1) {
                            const keyword = new TextDecoder('utf-8').decode(textChunk.slice(0, separatorIndex));
                            if (keyword === 'chara') {
                                const base64Data = new TextDecoder('utf-8').decode(textChunk.slice(separatorIndex + 1));
                                try {
                                    const decodedString = atob(base64Data);
                                    const bytes = new Uint8Array(decodedString.length);
                                    for (let i = 0; i < decodedString.length; i++) {
                                        bytes[i] = decodedString.charCodeAt(i);
                                    }
                                    const utf8Decoder = new TextDecoder('utf-8');
                                    charaData = JSON.parse(utf8Decoder.decode(bytes));
                                    break;
                                } catch (decodeError) {
                                    return reject(new Error(`解析角色数据失败: ${decodeError.message}`));
                                }
                            }
                        }
                    }
                    offset += 12 + length;
                }

                if (charaData) {
                    const imageReader = new FileReader();
                    imageReader.readAsDataURL(file);
                    imageReader.onload = (imgEvent) => {
                        resolve({ data: charaData, avatar: imgEvent.target.result });
                    };
                    imageReader.onerror = () => {
                        resolve({ data: charaData, avatar: 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg' });
                    };
                } else {
                    reject(new Error('在PNG中未找到有效的角色数据 (tEXt chunk not found or invalid)。'));
                }
            } catch (error) {
                reject(new Error(`解析PNG失败: ${error.message}`));
            }
        };
        reader.onerror = () => reject(new Error('读取PNG文件失败。'));
    });
}

function parseCharJson(file) {
    return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.readAsText(file, 'UTF-8');
        reader.onload = (e) => {
            try {
                const data = JSON.parse(e.target.result);
                resolve({ data: data, avatar: 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg' });
            } catch (error) {
                reject(new Error(`解析JSON失败: ${error.message}`));
            }
        };
        reader.onerror = () => reject(new Error('读取JSON文件失败。'));
    });
}

async function createCharacterFromData(data, avatar) {
    const charData = data.data || data;

    if (!charData || !charData.name) {
        throw new Error('角色卡数据无效，缺少角色名称。');
    }

    const newChar = {
        peekData: {},
        id: `char_${Date.now()}`,
        realName: charData.name || '未命名',
        remarkName: charData.name || '未命名',
        persona: charData.description || charData.persona || '',
        // 酒馆卡开场白：first_mes 为主开场白，alternate_greetings 为备选（相遇功能开始时可选用）
        firstMessage: typeof charData.first_mes === 'string' ? charData.first_mes : '',
        alternateGreetings: Array.isArray(charData.alternate_greetings) ? charData.alternate_greetings.filter(g => typeof g === 'string' && g.trim()) : [],
        avatar: avatar || 'https://i.postimg.cc/Y96LPskq/o-o-2.jpg',
        myName: 'user',
        myRemarkName: '',
        myPersona: '',
        myAvatar: 'https://i.postimg.cc/GtbTnxhP/o-o-1.jpg',
        theme: 'white_pink',
        maxMemory: 100,
        chatBg: '',
        history: [],
        isPinned: false,
        status: '在线',
            worldBookIds: [],
            useCustomBubbleCss: false,
            customBubbleCss: '',
            bilingualBubbleStyle: 'under',
            unreadCount: 0,
        memoryJournals: [],
        journalWorldBookIds: [],
        peekScreenSettings: { wallpaper: '', customIcons: {}, unlockAvatar: '' },
        lastUserMessageTimestamp: null,
        statusPanel: {
            enabled: false,
            promptSuffix: '',
            regexPattern: '',
            replacePattern: '',
            historyLimit: 3,
            currentStatusRaw: '',
            currentStatusHtml: '',
            history: []
        },
        autoReply: {
            enabled: false,
            interval: 60,
            lastTriggerTime: 0
        }
    };

    const importedWorldBookIds = [];
    
    if (charData.character_book && Array.isArray(charData.character_book.entries)) {
        const categoryName = data.name || charData.name;
        
        let folderId = null;
        let folder = db.worldBooks.find(item => item.type === 'folder' && item.name === categoryName && !item.parentId);
        if (folder) {
            folderId = folder.id;
        } else {
            folderId = `wb_f_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
            db.worldBooks.push({
                id: folderId,
                parentId: null,
                type: 'folder',
                name: categoryName
            });
        }

        charData.character_book.entries.forEach(entry => {
            const name = entry.comment;
            const content = entry.content;
            if (name && content) {
                // 策略：内容相同则复用，内容不同则重命名导入
                const exactMatch = db.worldBooks.find(wb => wb.name.toLowerCase() === name.toLowerCase() && wb.content === content);
                if (exactMatch) {
                    if (!importedWorldBookIds.includes(exactMatch.id)) importedWorldBookIds.push(exactMatch.id);
                } else {
                    // 检查是否已经导入过重命名版本
                    const renamedName = `${name} (${categoryName})`;
                    const renamedMatch = db.worldBooks.find(wb => wb.name.toLowerCase() === renamedName.toLowerCase() && wb.content === content);
                    
                    if (renamedMatch) {
                        if (!importedWorldBookIds.includes(renamedMatch.id)) importedWorldBookIds.push(renamedMatch.id);
                    } else {
                        // 需要新建
                        let newBookName = name;
                        const nameConflict = db.worldBooks.find(wb => wb.name.toLowerCase() === name.toLowerCase());
                        if (nameConflict) {
                            newBookName = renamedName;
                            // 二次冲突检查
                            if (db.worldBooks.some(wb => wb.name.toLowerCase() === newBookName.toLowerCase())) {
                                newBookName = `${newBookName}_${Math.random().toString(36).substr(2, 4)}`;
                            }
                        }
                        
                        let entryDepth = 100;
                        if (entry.insertion_order !== undefined) {
                            entryDepth = parseInt(entry.insertion_order);
                        } else if (entry.depth !== undefined) {
                            entryDepth = parseInt(entry.depth);
                        } else if (entry.extensions && entry.extensions.depth !== undefined) {
                            entryDepth = parseInt(entry.extensions.depth);
                        }

                        const newBook = {
                            id: `wb_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
                            parentId: folderId,
                            type: 'entry',
                            name: newBookName,
                            content: content,
                            position: 'after',
                            category: categoryName,
                            depth: isNaN(entryDepth) ? 100 : entryDepth
                        };
                        db.worldBooks.push(newBook);
                        importedWorldBookIds.push(newBook.id);
                    }
                }
            }
        });
    }
    else {
        const worldInfo = charData.world_info || charData.wi || '';
        if (worldInfo && typeof worldInfo === 'string' && worldInfo.trim() !== '') {
            const entries = worldInfo.split(/\n\s*\n/).filter(entry => entry.trim() !== '');
            
            if (entries.length > 0) {
                const categoryName = charData.name || '导入的角色设定';
                
                let folderId = null;
                let folder = db.worldBooks.find(item => item.type === 'folder' && item.name === categoryName && !item.parentId);
                if (folder) {
                    folderId = folder.id;
                } else {
                    folderId = `wb_f_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`;
                    db.worldBooks.push({
                        id: folderId,
                        parentId: null,
                        type: 'folder',
                        name: categoryName
                    });
                }

                entries.forEach(entryText => {
                    const lines = entryText.trim().split('\n');
                    if (lines.length > 0) {
                        const name = lines[0].trim();
                        const content = lines.slice(1).join('\n').trim();
                        if (name && content) {
                        // 策略：内容相同则复用，内容不同则重命名导入
                        const exactMatch = db.worldBooks.find(wb => wb.name.toLowerCase() === name.toLowerCase() && wb.content === content);
                        if (exactMatch) {
                            if (!importedWorldBookIds.includes(exactMatch.id)) importedWorldBookIds.push(exactMatch.id);
                        } else {
                            // 检查是否已经导入过重命名版本
                            const renamedName = `${name} (${charData.name || '未命名'})`;
                            const renamedMatch = db.worldBooks.find(wb => wb.name.toLowerCase() === renamedName.toLowerCase() && wb.content === content);
                            
                            if (renamedMatch) {
                                if (!importedWorldBookIds.includes(renamedMatch.id)) importedWorldBookIds.push(renamedMatch.id);
                            } else {
                                // 需要新建
                                let newBookName = name;
                                const nameConflict = db.worldBooks.find(wb => wb.name.toLowerCase() === name.toLowerCase());
                                if (nameConflict) {
                                    newBookName = renamedName;
                                    // 二次冲突检查
                                    if (db.worldBooks.some(wb => wb.name.toLowerCase() === newBookName.toLowerCase())) {
                                        newBookName = `${newBookName}_${Math.random().toString(36).substr(2, 4)}`;
                                    }
                                }
                                
                                const newBook = {
                                    id: `wb_${Date.now()}_${Math.random().toString(36).substr(2, 5)}`,
                                    parentId: folderId,
                                    type: 'entry',
                                    name: newBookName,
                                    content: content,
                                    position: 'after',
                                    category: categoryName
                                };
                                db.worldBooks.push(newBook);
                                importedWorldBookIds.push(newBook.id);
                            }
                        }
                    }
                }
                });
            }
        }
    }
    
    if (importedWorldBookIds.length > 0) {
        newChar.worldBookIds = importedWorldBookIds;
        setTimeout(() => {
            showToast(`同时导入了 ${importedWorldBookIds.length} 条世界书设定。`);
        }, 1600);
    }

    db.characters.push(newChar);
    await saveData();
    renderChatList();
    showToast(`角色“${newChar.remarkName}”导入成功！`);
}

function setupImportConfirmModal() {
    const modal = document.getElementById('import-confirm-modal');
    const form = document.getElementById('import-confirm-form');
    const cancelBtn = document.getElementById('cancel-import-btn');
    const nameInput = document.getElementById('import-char-name');

    if (!modal || !form) return;

    form.addEventListener('submit', async (e) => {
        e.preventDefault();
        if (!pendingImportData) return;

        const newName = nameInput.value.trim();
        if (!newName) return showToast('请输入角色真名');

        // 更新名字
        if (pendingImportData.data.data) {
            // 适配 V2 格式 (data.data.name)
            pendingImportData.data.data.name = newName;
        } else {
            // 适配 V1 格式 (data.name)
            pendingImportData.data.name = newName;
        }

        try {
            await createCharacterFromData(pendingImportData.data, pendingImportData.avatar);
            modal.classList.remove('visible');
            pendingImportData = null;
        } catch (error) {
            console.error(error);
            showToast('创建角色失败: ' + error.message);
        }
    });

    cancelBtn.addEventListener('click', () => {
        modal.classList.remove('visible');
        pendingImportData = null;
    });
}

function showImportConfirmModal(data, avatar) {
    const modal = document.getElementById('import-confirm-modal');
    const nameInput = document.getElementById('import-char-name');
    
    if (!modal) return;

    pendingImportData = { data, avatar };
    
    // 获取原始名字
    let originalName = '';
    if (data.data && data.data.name) {
        originalName = data.data.name;
    } else if (data.name) {
        originalName = data.name;
    }

    nameInput.value = originalName;
    modal.classList.add('visible');
}
