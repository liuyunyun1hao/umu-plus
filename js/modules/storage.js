// --- 存储分析与数据管理 (js/modules/storage.js) ---

const STORAGE_CATEGORIES = [
    { key: 'chats', name: '聊天记录', desc: '所有对话历史' },
    { key: 'contacts', name: '角色设定', desc: '联系人及角色卡片' },
    // 以下三项是角色身上的数据，备份时仍随“角色设定”一起导出；这里单独统计，方便看清空间花在哪
    { key: 'journals', name: '日记', desc: '记忆日记与自动总结', sub: 'contacts' },
    { key: 'statusbar', name: '状态栏', desc: '状态栏设置与历史', sub: 'contacts' },
    { key: 'extras', name: '番外', desc: '番外梗库与生成结果' },
    { key: 'offlineTheater', name: '相遇', desc: '相遇记录、记忆与专属设置' },
    { key: 'favorites', name: '收藏', desc: '收藏的消息卡片与语音音频' },
    { key: 'characterExtras', name: '角色附属数据', desc: '动态、查手机、商城、问卷、日历、心笺、Upod', sub: 'contacts' },
    { key: 'worldbooks', name: '世界书', desc: '世界书条目数据' },
    { key: 'personas', name: '用户设定', desc: '用户人设数据' },
    { key: 'wallpapers', name: '壁纸与外观', desc: '自定义壁纸、主题、表情包' },
    { key: 'fonts', name: '字体', desc: '自定义字体文件' },
    { key: 'settings', name: '基础设置', desc: 'API配置、UI偏好等' },
    { key: 'ohni', name: 'Oh!匿', desc: '提问箱：问答、广场、主页设置' },
    { key: 'other', name: '生图缓存', desc: '相册、工坊生图、阅读插图等' }
];

let currentStorageSizes = {};
let selectedModules = {
    chats: true,
    contacts: true,
    worldbooks: true,
    personas: true,
    wallpapers: true,
    fonts: true,
    settings: true,
    extras: true,
    offlineTheater: true,
    favorites: true,
    ohni: true
};

function formatBytes(bytes, decimals = 2) {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const dm = decimals < 0 ? 0 : decimals;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(dm)) + ' ' + sizes[i];
}

// 把日记、状态栏、动态/查手机/商城/问卷/日历这类“角色身上的数据”从角色设定里拆出来单独统计（会直接从 base 里删掉）
function splitCharExtras(base, sizes) {
    const take = (keys, bucket) => keys.forEach(k => {
        if (base[k] !== undefined) { sizes[bucket] += stringifySize(base[k]); delete base[k]; }
    });
    take(['memoryJournals'], 'journals');
    take(['ohni'], 'ohni'); // Oh!匿 提问箱数据单独统计、单独备份，不跟角色设定走
    take(['statusPanel'], 'statusbar');
    take(['extraResults', 'extraConversations'], 'extras');
    take(['offlineTheaterSessions', 'offlineTheaterMemories', 'offlineTheaterSettings'], 'offlineTheater');
    take(['moments', 'peekData', 'peekScreenSettings', 'shopData', 'questionnaireDrafts', 'calendarEvents', 'heartLetters', 'moodStamp', 'taskBuddy', 'thatDay', 'timeCapsule', 'listenTogether'], 'characterExtras');
}

function stringifySize(obj) {
    try {
        if (!obj) return 0;
        // Measure UTF-8 bytes rather than JavaScript UTF-16 character count.
        return new Blob([JSON.stringify(obj)]).size;
    } catch (e) {
        return 0;
    }
}

async function calculateStorageSize() {
    let sizes = {
        chats: 0,
        contacts: 0,
        journals: 0,
        statusbar: 0,
        extras: 0,
        offlineTheater: 0,
        favorites: 0,
        ohni: 0,
        characterExtras: 0,
        worldbooks: 0,
        personas: 0,
        wallpapers: 0,
        fonts: 0,
        settings: 0,
        other: 0,
        total: 0
    };

    if (!db || !db.characters) await loadData();

    // 1. 聊天记录 / 角色设定 / 生图缓存
    // history、callHistory 和 archives 都属于聊天数据。
    // archives 是聊天分支/存档，不能漏算，也不能算进角色设定。
    (db.characters || []).forEach(char => {
        // 当前聊天记录
        sizes.chats += stringifySize(char.history);

        // 通话记录
        sizes.chats += stringifySize(char.callHistory);

        // 聊天存档 / 分支
        // The selected archive is duplicated in char.history and in its
        // archive.data snapshot. Count only archive metadata for the active
        // archive; inactive archives still contain unique saved histories.
        const archivesForSize = (char.archives || []).map(archive =>
            archive.id === char.activeArchiveId ? { ...archive, data: {} } : archive
        );
        sizes.chats += stringifySize(archivesForSize);

        // 图片缓存单独计算
        sizes.other += stringifySize(char.gallery);

        // 角色设定只计算真正的角色资料，
        // 排除聊天、通话、存档、图片缓存以及存档状态信息。
        const charBase = { ...char };
        splitCharExtras(charBase, sizes);
        delete charBase.history;
        delete charBase.callHistory;
        delete charBase.gallery;
        delete charBase.archives;
        delete charBase.activeArchiveId;
        delete charBase.unreadCount;

        sizes.contacts += stringifySize(charBase);
    });

    // 群聊也会保存消息、通话记录与存档；与角色数据分开统计，避免漏掉群聊容量。
    (db.groups || []).forEach(group => {
        sizes.chats += stringifySize(group.history);
        sizes.chats += stringifySize(group.callHistory);

        const archivesForSize = (group.archives || []).map(archive =>
            archive.id === group.activeArchiveId ? { ...archive, data: {} } : archive
        );
        sizes.chats += stringifySize(archivesForSize);

        const groupBase = { ...group };
        splitCharExtras(groupBase, sizes);
        delete groupBase.history;
        delete groupBase.callHistory;
        delete groupBase.archives;
        delete groupBase.activeArchiveId;
        delete groupBase.unreadCount;
        sizes.contacts += stringifySize(groupBase);
    });

    // Oh!匿：我的提问箱 / 广场 / 设置（各角色自己的提问箱已在上面的 splitCharExtras 里计入 ohni）
    sizes.ohni += stringifySize(db.ohni);

    // Shared extra-story prompts live at db.extrasLibrary; count them in the same extras bucket.
    sizes.extras += stringifySize(db.extrasLibrary);

    // 2. worldbooks
    sizes.worldbooks += stringifySize(db.worldBooks);

    // 3. personas
    sizes.personas += stringifySize(db.myPersonaPresets);
    sizes.personas += stringifySize(db.homeSignature);
    sizes.personas += stringifySize(db.activePersonaId);

    // 4. wallpapers
    sizes.wallpapers += stringifySize(db.wallpaper);
    sizes.wallpapers += stringifySize(db.bubbleCssPresets);
    sizes.wallpapers += stringifySize(db.globalCss);
    sizes.wallpapers += stringifySize(db.globalCssPresets);
    sizes.wallpapers += stringifySize(db.myStickers);
    sizes.wallpapers += stringifySize(db.moreProfileCardBg);
    sizes.wallpapers += stringifySize(db.themeSettings);
    sizes.wallpapers += stringifySize(db.themePresets);
    sizes.offlineTheater += stringifySize(db.offlineTheaterCss);
    sizes.offlineTheater += stringifySize(db.offlineTheaterCssPresets);
    sizes.offlineTheater += stringifySize(db.offlineTheaterPresets);
    sizes.favorites += stringifySize(db.favorites);
    try { if (window.FavoritesSystem) sizes.favorites += await window.FavoritesSystem.audioSize(); } catch (e) {}

    // 5. fonts
    sizes.fonts += stringifySize(db.fontUrl);
    sizes.fonts += stringifySize(db.fontPresets);

    // 6. settings
    const settingsKeys = [
        'apiSettings', 'apiPresets', 'cotSettings', 'cotPresets', 'homeScreenMode', 
        'customIcons', 'insWidgetSettings', 'homeWidgetSettings', 'chatFolders', 
        'fontSizeScale', 'savedKeyboardHeight', 'statusBarPresets', 'globalSendSound', 
        'globalReceiveSound', 'multiMsgSoundEnabled', 'soundPresets', 'galleryPresets', 'chatBgLibrary', 'avatarLibrary', 'expansionLayout', 'homeFreeLayout', 'healthData', 'worldBookPresets', 
        'hasSeenVideoCallDisclaimer', 'hasSeenVideoCallAvatarHint', 'workshopSettings', 
        'workshopLlmPresets', 'workshopPromptPresets', 'homeLayoutOrder', 'homeLayoutPages', 
        'widgetTemplates', 'addedWidgets', 'backupReminderSettings', 'stUnlocked', 'homeScreenPresets', 'extrasApi', 'journalVectorApi', 'fishAudioKey'
    ];
    settingsKeys.forEach(key => {
        sizes.settings += stringifySize(db[key]);
    });
    sizes.settings += stringifySize(db.listenTogether); // Upod 全局设置（服务地址等）

    // 7. other (Dexie)
    try {
        if (dexieDB) {
            const workshopItems = await dexieDB.workshopHistory.toArray();
            workshopItems.forEach(item => sizes.other += stringifySize(item));
            
            const vibeItems = await dexieDB.workshopVibeGroups.toArray();
            vibeItems.forEach(item => sizes.other += stringifySize(item));
            
            const photoItems = await dexieDB.characterPhotos.toArray();
            photoItems.forEach(item => sizes.other += stringifySize(item));
            
            if (dexieDB.reader_comments) {
                const comments = await dexieDB.reader_comments.toArray();
                comments.forEach(item => sizes.other += stringifySize(item));
            }
            
            if (dexieDB.customFonts) {
                const fonts = await dexieDB.customFonts.toArray();
                fonts.forEach(font => {
                    if (font.file && font.file.size) {
                        sizes.fonts += font.file.size;
                    }
                });
            }
        }
    } catch (e) {
        console.warn("Could not calculate dexie data size:", e);
    }

    sizes.total = Object.keys(sizes).reduce((sum, key) => key !== 'total' ? sum + sizes[key] : sum, 0);
    return sizes;
}

function renderStorageUI() {
    const totalEl = document.getElementById('storage-total-size');
    const barChart = document.getElementById('storage-bar-chart');
    const legendContainer = document.getElementById('storage-legend-container');
    const backupOptions = document.getElementById('storage-backup-options');

    if (!totalEl || !barChart || !legendContainer || !backupOptions) return;

    totalEl.textContent = formatBytes(currentStorageSizes.total);

    // Render Bar Chart
    barChart.innerHTML = '';
    STORAGE_CATEGORIES.forEach(cat => {
        const size = currentStorageSizes[cat.key] || 0;
        if (size > 0 && currentStorageSizes.total > 0) {
            const percentage = (size / currentStorageSizes.total) * 100;
            const segment = document.createElement('div');
            segment.className = `storage-segment ${cat.key}`;
            segment.style.width = `${percentage}%`;
            segment.dataset.label = `${cat.name} · ${formatBytes(size)} · ${percentage < 0.1 ? '<0.1' : percentage.toFixed(1)}%`;
            barChart.appendChild(segment);
        }
    });

    // 点进度条的某一段，下面的小提示显示它是什么分类（只绑定一次）
    const tipEl = document.getElementById('storage-bar-tip');
    if (tipEl) tipEl.textContent = '';
    if (!barChart.dataset.tipBound) {
        barChart.dataset.tipBound = '1';
        barChart.addEventListener('click', (e) => {
            const seg = e.target.closest('.storage-segment');
            const tip = document.getElementById('storage-bar-tip');
            if (!seg || !tip) return;
            const wasOn = seg.classList.contains('sel');
            barChart.querySelectorAll('.storage-segment.sel').forEach(el => el.classList.remove('sel'));
            if (wasOn) { tip.textContent = ''; return; }
            seg.classList.add('sel');
            tip.textContent = seg.dataset.label || '';
        });
    }

    // Render Legend
    legendContainer.innerHTML = '';
    STORAGE_CATEGORIES.forEach(cat => {
        const size = currentStorageSizes[cat.key] || 0;
        legendContainer.innerHTML += `
            <div class="storage-legend-item">
                <div class="storage-legend-color ${cat.key}"></div>
                <div class="storage-legend-info">
                    <span class="storage-legend-name">${cat.name}</span>
                    <span class="storage-legend-size">${formatBytes(size)}</span>
                </div>
            </div>
        `;
    });

    // Render Backup Options
    backupOptions.innerHTML = '';
    STORAGE_CATEGORIES.forEach(cat => {
        if (cat.key === 'other' || cat.sub) return; // 不在备份选项中显示其他缓存；拆分出来的子项并入“角色设定”
        let size = currentStorageSizes[cat.key] || 0;
        let descExtra = '';
        if (cat.key === 'contacts') {
            const subs = STORAGE_CATEGORIES.filter(c => c.sub === 'contacts' && (currentStorageSizes[c.key] || 0) > 0);
            size += subs.reduce((a, c) => a + (currentStorageSizes[c.key] || 0), 0);
            if (subs.length) descExtra = `，含${subs.map(c => `${c.name} ${formatBytes(currentStorageSizes[c.key])}`).join('、')}`;
        }
        const isChecked = selectedModules[cat.key] ? 'checked' : '';
        backupOptions.innerHTML += `
            <div class="storage-setting-item">
                <div class="storage-setting-info">
                    <span class="storage-setting-name">${cat.name}</span>
                    <span class="storage-setting-desc">${cat.desc} (${formatBytes(size)}${descExtra})</span>
                </div>
                <label class="kkt-switch">
                    <input type="checkbox" class="backup-module-checkbox" data-key="${cat.key}" ${isChecked}>
                    <span class="kkt-slider"></span>
                </label>
            </div>
        `;
    });
    

    // Bind Checkbox Events
    document.querySelectorAll('.backup-module-checkbox').forEach(cb => {
        cb.addEventListener('change', (e) => {
            selectedModules[e.target.dataset.key] = e.target.checked;
            updateSelectAllBtn();
        });
    });
    updateSelectAllBtn();
}

function updateSelectAllBtn() {
    const btn = document.getElementById('storage-select-all-btn');
    if (!btn) return;
    const allSelected = Object.values(selectedModules).every(v => v);
    btn.textContent = allSelected ? '全不选' : '全选';
}

function setupStorageAnalysisScreen() {
    const screen = document.getElementById('storage-analysis-screen');
    if (!screen) return;
    if (screen.dataset.storageAnalysisBound === 'true') return;
    screen.dataset.storageAnalysisBound = 'true';

    let analysisInProgress = false;
    const observer = new MutationObserver(() => {
        if (!screen.classList.contains('active') || analysisInProgress) return;
        analysisInProgress = true;
        // Defer one microtask so multiple class mutations from switchScreen()
        // settle before starting the storage scan. Avoid repeatedly flashing
        // the analysis toast while IndexedDB tables are being read on iOS.
        Promise.resolve().then(async () => {
            if (!screen.classList.contains('active')) return;
            currentStorageSizes = await calculateStorageSize();
            if (!screen.classList.contains('active')) return;
            renderStorageUI();
            await updatePersistenceStatus();
        }).catch(error => {
            console.warn('存储空间分析失败：', error);
        }).finally(() => {
            analysisInProgress = false;
        });
    });

    observer.observe(screen, { attributes: true, attributeFilter: ['class'] });

    // Select All Button
    const selectAllBtn = document.getElementById('storage-select-all-btn');
    if (selectAllBtn) {
        selectAllBtn.addEventListener('click', () => {
            const allSelected = Object.values(selectedModules).every(v => v);
            const newValue = !allSelected;
            Object.keys(selectedModules).forEach(k => selectedModules[k] = newValue);
            renderStorageUI();
        });
    }

    // Export Button
    const exportBtn = document.getElementById('storage-export-btn');
    if (exportBtn) {
        exportBtn.addEventListener('click', handleExport);
    }

    // Import Input
    const importInput = document.getElementById('storage-import-file');
    if (importInput) {
        importInput.addEventListener('change', handleImport);
    }

    async function updatePersistenceStatus() {
        if (navigator.storage && navigator.storage.persisted) {
            const isPersisted = await navigator.storage.persisted();
            let statusContainer = document.getElementById('storage-persistence-container');
            if (!statusContainer) return;
            
            statusContainer.innerHTML = `
                <div style="padding: 12px; background: #ffffff; border-radius: 10px; margin-top: 16px; display: flex; justify-content: space-between; align-items: center; border: 1px solid #abafb5; box-shadow: 0 1px 2px rgba(0,0,0,0.1);">
                    <div style="display: flex; flex-direction: column; gap: 4px;">
                        <div style="font-weight: bold; font-size: 0.9rem; color: #495057;">持久化存储保护</div>
                        <div style="font-size: 0.8rem; color: ${isPersisted ? '#51cf66' : '#ff922b'}; display: flex; align-items: center; gap: 4px;">
                            ${isPersisted ? '已开启 (数据受保护)' : '未开启 (容易被清理)'}
                        </div>
                    </div>
                    ${!isPersisted ? '<button id="manual-persist-btn" class="storage-action-btn" style="width: auto; padding: 6px 12px; font-size: 0.85rem; background: #f8f9fa; border: 1px solid #ced4da; color: #495057;">立即开启</button>' : ''}
                </div>
            `;

            const btn = document.getElementById('manual-persist-btn');
            if (btn) {
                btn.onclick = async () => {
                    const persisted = await navigator.storage.persist();
                    if (persisted) {
                        showToast("已成功开启持久化存储！");
                        updatePersistenceStatus();
                    } else {
                        showToast("开启失败，可能是浏览器策略限制。");
                    }
                };
            }
        }
    }
}

// --- 导出逻辑 ---
async function handleExport() {
    if (!Object.values(selectedModules).some(v => v)) {
        showToast('请至少选择一项要导出的数据');
        return;
    }

    const exportBtn = document.getElementById('storage-export-btn');
    const exportText = document.getElementById('storage-export-text');
    exportBtn.disabled = true;
    exportText.textContent = '处理中...';

    try {
        let exportData = {
            version: appVersion,
            timestamp: new Date().toISOString(),
            modules: {}
        };

        // 1. Chats & Contacts
        if (selectedModules.chats || selectedModules.contacts) {
            exportData.modules.characters = [];
            exportData.modules.groups = [];

            db.characters.forEach(char => {
                let exportChar = { ...char };
                exportChar.archives = (char.archives || []).map(archive =>
                    archive.id === char.activeArchiveId ? { ...archive, data: {} } : archive
                );
                if (!selectedModules.chats) {
                    exportChar.history = [];
                    exportChar.callHistory = [];
                    exportChar.archives = exportChar.archives.map(archive => ({ ...archive, data: {} }));
                }
                if (!selectedModules.contacts) {
                    // If only exporting chats, we still need basic info to identify the char
                    exportChar = {
                        id: char.id,
                        name: char.name,
                        activeArchiveId: char.activeArchiveId,
                        archives: selectedModules.chats ? (char.archives || []).map(archive =>
                            archive.id === char.activeArchiveId ? { ...archive, data: {} } : archive
                        ) : (char.archives || []).map(archive => ({ ...archive, data: {} })),
                        history: selectedModules.chats ? char.history : [],
                        callHistory: selectedModules.chats ? char.callHistory : []
                    };
                }
                delete exportChar.extraResults;
                delete exportChar.extraConversations;
                // 始终不导出 gallery
                exportChar.gallery = [];
                // Oh!匿 是独立的备份项目，不跟角色设定走
                delete exportChar.ohni;
                // 心笺属于角色附属数据，与角色设定分开写入备份模块。
                delete exportChar.heartLetters;
                exportData.modules.characters.push(exportChar);
            });

            db.groups.forEach(group => {
                let exportGroup = { ...group };
                exportGroup.archives = (group.archives || []).map(archive =>
                    archive.id === group.activeArchiveId ? { ...archive, data: {} } : archive
                );
                if (!selectedModules.chats) {
                    exportGroup.history = [];
                    exportGroup.callHistory = [];
                    exportGroup.archives = exportGroup.archives.map(archive => ({ ...archive, data: {} }));
                }
                if (!selectedModules.contacts) {
                    exportGroup = {
                        id: group.id,
                        name: group.name,
                        activeArchiveId: group.activeArchiveId,
                        archives: selectedModules.chats ? (group.archives || []).map(archive =>
                            archive.id === group.activeArchiveId ? { ...archive, data: {} } : archive
                        ) : (group.archives || []).map(archive => ({ ...archive, data: {} })),
                        history: selectedModules.chats ? group.history : [],
                        callHistory: selectedModules.chats ? group.callHistory : []
                    };
                }
                delete exportGroup.extraResults;
                delete exportGroup.extraConversations;
                exportData.modules.groups.push(exportGroup);
            });
        }

        // 心笺属于“角色附属数据”，随角色设定一同选择导出，但单独存放在备份模块中。
        if (selectedModules.contacts) {
            exportData.modules.characterExtras = {
                characters: (db.characters || []).map(char => ({ id: char.id, heartLetters: char.heartLetters || [] }))
            };
        }

        // Oh!匿：独立备份项目 = 我的提问箱 + 广场 + 设置，以及每个角色自己的提问箱
        if (selectedModules.ohni) {
            exportData.modules.ohni = {
                global: db.ohni || {},
                characters: (db.characters || []).filter(c => c.ohni).map(c => ({ id: c.id, ohni: c.ohni }))
            };
        }

        // 番外與線下分成獨立備份模組，可分開選擇。
        if (selectedModules.extras) {
            exportData.modules.extras = {
                library: db.extrasLibrary || [],
                characters: (db.characters || []).map(c => ({ id: c.id, extraResults: c.extraResults || {}, extraConversations: c.extraConversations || {} })),
                groups: (db.groups || []).map(g => ({ id: g.id, extraResults: g.extraResults || {}, extraConversations: g.extraConversations || {} }))
            };
        }
        if (selectedModules.offlineTheater) {
            exportData.modules.offlineTheater = {
                css: db.offlineTheaterCss ?? '', cssPresets: db.offlineTheaterCssPresets || [], presets: db.offlineTheaterPresets || [],
                characters: (db.characters || []).map(c => ({ id: c.id, offlineTheaterSessions: c.offlineTheaterSessions || [], offlineTheaterMemories: c.offlineTheaterMemories || [], offlineTheaterSettings: c.offlineTheaterSettings || {} })),
                groups: (db.groups || []).map(g => ({ id: g.id, offlineTheaterSessions: g.offlineTheaterSessions || [], offlineTheaterMemories: g.offlineTheaterMemories || [], offlineTheaterSettings: g.offlineTheaterSettings || {} }))
            };
        }

        // 收藏（卡片 + 语音音频）
        if (selectedModules.favorites && window.FavoritesSystem) {
            exportData.modules.favorites = await window.FavoritesSystem.exportData();
        }

        // 2. Worldbooks
        if (selectedModules.worldbooks) {
            exportData.modules.worldBooks = db.worldBooks;
        }

        // 3. Personas
        if (selectedModules.personas) {
            exportData.modules.myPersonaPresets = db.myPersonaPresets;
            exportData.modules.homeSignature = db.homeSignature;
            exportData.modules.activePersonaId = db.activePersonaId;
        }

        // 4. Wallpapers
        if (selectedModules.wallpapers) {
            exportData.modules.wallpaper = db.wallpaper;
            exportData.modules.bubbleCssPresets = db.bubbleCssPresets;
            exportData.modules.globalCss = db.globalCss;
            exportData.modules.globalCssPresets = db.globalCssPresets;
            exportData.modules.myStickers = db.myStickers;
            exportData.modules.moreProfileCardBg = db.moreProfileCardBg;
            exportData.modules.themeSettings = db.themeSettings;
            exportData.modules.themePresets = db.themePresets;
        }

        // 5. Fonts
        if (selectedModules.fonts) {
            exportData.modules.fontUrl = db.fontUrl;
            exportData.modules.fontPresets = db.fontPresets;
        }

        // 6. Settings
        if (selectedModules.settings) {
            const settingsKeys = [
                'apiSettings', 'apiPresets', 'cotSettings', 'cotPresets', 'homeScreenMode', 
                'customIcons', 'insWidgetSettings', 'homeWidgetSettings', 'chatFolders', 
                'fontSizeScale', 'savedKeyboardHeight', 'statusBarPresets', 'globalSendSound', 
                'globalReceiveSound', 'multiMsgSoundEnabled', 'soundPresets', 'galleryPresets', 'chatBgLibrary', 'avatarLibrary', 'expansionLayout', 'homeFreeLayout', 'healthData', 'worldBookPresets', 
                'hasSeenVideoCallDisclaimer', 'hasSeenVideoCallAvatarHint', 'workshopSettings', 
                'workshopLlmPresets', 'workshopPromptPresets', 'homeLayoutOrder', 'homeLayoutPages', 
                'widgetTemplates', 'addedWidgets', 'backupReminderSettings', 'stUnlocked', 'homeScreenPresets', 'extrasApi', 'journalVectorApi', 'fishAudioKey'
            ];
            settingsKeys.forEach(key => {
                exportData.modules[key] = db[key];
            });
            // Upod 全局设置（服务地址 / 节点类型 / 位置大小）：不导出网易云登录信息（cookie、账号），避免备份文件泄露登录
            if (db.listenTogether) { const { cookie, uid, nick, ...upodCfg } = db.listenTogether; exportData.modules.listenTogether = upodCfg; }
        }

        const jsonString = JSON.stringify(exportData);
        const dataBlob = new Blob([jsonString]);
        
        try {
            const compressionStream = new CompressionStream('gzip');
            const compressedStream = dataBlob.stream().pipeThrough(compressionStream);
            const compressedBlob = await new Response(compressedStream, { headers: { 'Content-Type': 'application/octet-stream' } }).blob();

            const url = URL.createObjectURL(compressedBlob);
            const downloadAnchorNode = document.createElement('a');
            downloadAnchorNode.setAttribute("href", url);
            downloadAnchorNode.setAttribute("download", `UwU_Backup_${new Date().toISOString().slice(0,10)}.ee`);
            document.body.appendChild(downloadAnchorNode);
            downloadAnchorNode.click();
            downloadAnchorNode.remove();
            URL.revokeObjectURL(url);
            
            showToast(`导出成功，压缩后 ${formatBytes(compressedBlob.size)}`);
        } catch (compressError) {
            console.warn('压缩导出失败，尝试降级为未压缩导出:', compressError);
            // 降级为未压缩的 JSON 导出
            const url = URL.createObjectURL(dataBlob);
            const downloadAnchorNode = document.createElement('a');
            downloadAnchorNode.setAttribute("href", url);
            downloadAnchorNode.setAttribute("download", `UwU_Backup_${new Date().toISOString().slice(0,10)}.json`);
            document.body.appendChild(downloadAnchorNode);
            downloadAnchorNode.click();
            downloadAnchorNode.remove();
            URL.revokeObjectURL(url);
            
            showToast(`导出成功（未压缩 ${formatBytes(dataBlob.size)}）`);
        }
    } catch (error) {
        console.error('导出失败:', error);
        showToast('导出失败，请重试');
    } finally {
        exportBtn.disabled = false;
        exportText.textContent = '导出备份';
    }
}

// --- 导入逻辑 ---
async function handleImport(event) {
    const input = event.target;
    if (!input.files || input.files.length === 0) return;

    if (!Object.values(selectedModules).some(v => v)) {
        showToast('请至少选择一项要导入的数据类型');
        input.value = '';
        return;
    }

    const file = input.files[0];

    const importLabel = document.getElementById('storage-import-label');
    const importText = document.getElementById('storage-import-text');
    importLabel.classList.add('disabled');
    importText.textContent = '处理中...';

    try {
        let jsonString;
        if (file.name.endsWith('.ee')) {
            const decompressionStream = new DecompressionStream('gzip');
            const decompressedStream = file.stream().pipeThrough(decompressionStream);
            jsonString = await new Response(decompressedStream).text();
        } else {
            jsonString = await file.text();
        }

        const importedData = parseBackupText(jsonString);
            if (!importedData.modules) {
                // 兼容旧版备份格式
                importedData.modules = importedData;
            }

            const mods = importedData.modules;
            slimImportedChats(mods); // 瘦身：避免单个角色记录过大导致写入卡死

            // 1. Chats & Contacts
            if ((selectedModules.chats || selectedModules.contacts) && mods.characters) {
                mods.characters.forEach(importedChar => {
                    const existingCharIndex = db.characters.findIndex(c => c.id === importedChar.id);
                    if (existingCharIndex !== -1) {
                        let existingChar = db.characters[existingCharIndex];
                        if (selectedModules.chats && importedChar.history) {
                            existingChar.history = importedChar.history;
                            existingChar.callHistory = importedChar.callHistory || [];
                        }
                        if (selectedModules.contacts) {
                            // Merge contact info, keep existing history if not importing chats
                            const tempHistory = existingChar.history;
                            const tempCallHistory = existingChar.callHistory;
                            const tempGallery = existingChar.gallery;
                            
                            Object.assign(existingChar, importedChar);
                            
                            if (!selectedModules.chats) {
                                existingChar.history = tempHistory;
                                existingChar.callHistory = tempCallHistory;
                            }
                            // 始终保留原有的 gallery
                            existingChar.gallery = tempGallery;
                        }
                    } else if (selectedModules.contacts) {
                        // Only add new character if contacts is selected
                        db.characters.push(importedChar);
                    }
                });
            }

            // Oh!匿：独立还原（我的提问箱 / 广场 / 设置 + 各角色的提问箱；角色不在这台设备上就跳过那一份）
            if (selectedModules.ohni && mods.ohni && typeof mods.ohni === 'object') {
                const oh = mods.ohni;
                if (oh.global && typeof oh.global === 'object') db.ohni = oh.global;
                else if (oh.me || oh.plaza || oh.settings) db.ohni = oh; // 兼容较早版本直接存整个对象的备份
                (Array.isArray(oh.characters) ? oh.characters : []).forEach(item => {
                    const ch = db.characters.find(x => x.id === item.id);
                    if (ch && item.ohni && typeof item.ohni === 'object') ch.ohni = item.ohni;
                });
            }

            // 角色附属数据中的心笺记录单独还原，兼容旧备份中仍放在角色对象里的记录。
            if (selectedModules.contacts && mods.characterExtras?.characters) {
                mods.characterExtras.characters.forEach(item => {
                    const character = db.characters.find(c => c.id === item.id);
                    if (character && Array.isArray(item.heartLetters)) character.heartLetters = item.heartLetters;
                });
            }

            if ((selectedModules.chats || selectedModules.contacts) && mods.groups) {
                mods.groups.forEach(importedGroup => {
                    const existingGroupIndex = db.groups.findIndex(g => g.id === importedGroup.id);
                    if (existingGroupIndex !== -1) {
                        let existingGroup = db.groups[existingGroupIndex];
                        if (selectedModules.chats && importedGroup.history) {
                            existingGroup.history = importedGroup.history;
                            existingGroup.callHistory = importedGroup.callHistory || [];
                        }
                        if (selectedModules.contacts) {
                            const tempHistory = existingGroup.history;
                            const tempCallHistory = existingGroup.callHistory;
                            Object.assign(existingGroup, importedGroup);
                            if (!selectedModules.chats) {
                                existingGroup.history = tempHistory;
                                existingGroup.callHistory = tempCallHistory;
                            }
                        }
                    } else if (selectedModules.contacts) {
                        db.groups.push(importedGroup);
                    }
                });
            }

            // 番外独立模块可单独导入，不依赖联系人或聊天记录模块。
            if (selectedModules.extras) {
                const ex = mods.extras || (Array.isArray(mods.extrasLibrary) ? { library: mods.extrasLibrary } : null);
                if (ex) {
                    if (Array.isArray(ex.library)) db.extrasLibrary = ex.library;
                    (ex.characters || []).forEach(item => { const c = db.characters.find(x => x.id === item.id); if (c) { c.extraResults = item.extraResults || {}; c.extraConversations = item.extraConversations || {}; } });
                    (ex.groups || []).forEach(item => { const g = db.groups.find(x => x.id === item.id); if (g) { g.extraResults = item.extraResults || {}; g.extraConversations = item.extraConversations || {}; } });
                }
            }

            // 線下模組獨立匯入；相容舊版把線下資料放在番外模組的備份。
            if (selectedModules.offlineTheater) {
                const legacyEx = mods.extras;
                const hasLegacyOffline = [...(legacyEx?.characters || []), ...(legacyEx?.groups || [])].some(item => item && ('offlineTheaterSessions' in item || 'offlineTheaterMemories' in item || 'offlineTheaterSettings' in item));
                const hasLegacyOfflineSettings = mods.offlineTheaterCss !== undefined || mods.offlineTheaterPresets !== undefined;
                const offline = mods.offlineTheater || (hasLegacyOffline ? legacyEx : (hasLegacyOfflineSettings ? { characters: [], groups: [] } : null));
                if (offline) {
                    if (offline.css !== undefined) db.offlineTheaterCss = offline.css;
                    else if (mods.offlineTheaterCss !== undefined) db.offlineTheaterCss = mods.offlineTheaterCss;
                    if (Array.isArray(offline.cssPresets)) db.offlineTheaterCssPresets = offline.cssPresets;
                    if (offline.presets) db.offlineTheaterPresets = offline.presets;
                    else if (mods.offlineTheaterPresets) db.offlineTheaterPresets = mods.offlineTheaterPresets;
                    (offline.characters || []).forEach(item => { const c = db.characters.find(x => x.id === item.id); if (c) { c.offlineTheaterSessions = item.offlineTheaterSessions || []; c.offlineTheaterMemories = item.offlineTheaterMemories || []; c.offlineTheaterSettings = item.offlineTheaterSettings || {}; } });
                    (offline.groups || []).forEach(item => { const g = db.groups.find(x => x.id === item.id); if (g) { g.offlineTheaterSessions = item.offlineTheaterSessions || []; g.offlineTheaterMemories = item.offlineTheaterMemories || []; g.offlineTheaterSettings = item.offlineTheaterSettings || {}; } });
                }
            }

            // 收藏：按卡片 id 合并，不覆盖已有的
            if (selectedModules.favorites && mods.favorites && window.FavoritesSystem) {
                await window.FavoritesSystem.importData(mods.favorites);
            }

            // 2. Worldbooks
            if (selectedModules.worldbooks && mods.worldBooks) {
                db.worldBooks = mods.worldBooks;
            }

            // 3. Personas
            if (selectedModules.personas) {
                if (mods.myPersonaPresets) db.myPersonaPresets = mods.myPersonaPresets;
                if (mods.homeSignature !== undefined) db.homeSignature = mods.homeSignature;
                if (mods.activePersonaId !== undefined) db.activePersonaId = mods.activePersonaId;
            }

            // 4. Wallpapers
            if (selectedModules.wallpapers) {
                if (mods.wallpaper !== undefined) db.wallpaper = mods.wallpaper;
                if (mods.bubbleCssPresets) db.bubbleCssPresets = mods.bubbleCssPresets;
                if (mods.globalCss !== undefined) db.globalCss = mods.globalCss;
                if (mods.globalCssPresets) db.globalCssPresets = mods.globalCssPresets;
                if (mods.myStickers) db.myStickers = mods.myStickers;
                if (mods.moreProfileCardBg !== undefined) db.moreProfileCardBg = mods.moreProfileCardBg;
                if (mods.themeSettings) db.themeSettings = mods.themeSettings;
                if (mods.themePresets) db.themePresets = mods.themePresets;
            }

            // 5. Fonts
            if (selectedModules.fonts) {
                if (mods.fontUrl !== undefined) db.fontUrl = mods.fontUrl;
                if (mods.fontPresets) db.fontPresets = mods.fontPresets;
            }

            // 6. Settings
            if (selectedModules.settings) {
                const settingsKeys = [
                    'apiSettings', 'apiPresets', 'cotSettings', 'cotPresets', 'homeScreenMode', 
                    'customIcons', 'insWidgetSettings', 'homeWidgetSettings', 'chatFolders', 
                    'fontSizeScale', 'savedKeyboardHeight', 'statusBarPresets', 'globalSendSound', 
                    'globalReceiveSound', 'multiMsgSoundEnabled', 'soundPresets', 'galleryPresets', 'chatBgLibrary', 'avatarLibrary', 'expansionLayout', 'homeFreeLayout', 'healthData', 'worldBookPresets', 
                    'hasSeenVideoCallDisclaimer', 'hasSeenVideoCallAvatarHint', 'workshopSettings', 
                    'workshopLlmPresets', 'workshopPromptPresets', 'homeLayoutOrder', 'homeLayoutPages', 
                    'widgetTemplates', 'addedWidgets', 'backupReminderSettings', 'stUnlocked', 'homeScreenPresets', 'extrasApi', 'journalVectorApi', 'fishAudioKey'
                ];
                settingsKeys.forEach(key => {
                    if (mods[key] !== undefined) {
                        db[key] = mods[key];
                    }
                });
                // Upod 全局设置：合并而不是覆盖，保留这台设备已有的网易云登录
                if (mods.listenTogether && typeof mods.listenTogether === 'object') db.listenTogether = { ...(db.listenTogether || {}), ...mods.listenTogether };
            }

            // 导入的角色自动消息设置（含安静时段）要同步给 Cloudflare 后台，
            // 否则 Worker 仍按导入前的旧设置发主动消息。标记待同步，下次启动开启 CF 后台时自动补发。
            if (selectedModules.contacts && Array.isArray(mods.characters)) {
                const importedIds = new Set(mods.characters.map(c => c && c.id));
                db.characters.forEach(c => {
                    if (importedIds.has(c.id) && c.autoReply) c.autoReplySyncPending = true;
                });
            }

            await saveData();
            showToast('导入成功，即将刷新页面');
            setTimeout(() => {
                window.location.reload();
            }, 1500);

        } catch (error) {
            console.error('导入出错:', error);
            showToast('导入失败，文件格式可能不正确');
            importLabel.classList.remove('disabled');
            importText.textContent = '导入备份';
            input.value = '';
        }
}

// --- 持久化存储逻辑 ---
async function checkAndRequestPersistence() {
    if (navigator.storage && navigator.storage.persist) {
        const isPersisted = await navigator.storage.persisted();
        if (isPersisted) {
            console.log("Storage is already persisted.");
            return;
        }

        const hasPrompted = localStorage.getItem('storage_persist_prompted');
        if (hasPrompted) return;

        showPersistencePrompt();
    }
}

function showPersistencePrompt() {
    if (document.getElementById('persistence-modal')) return;

    const modal = document.createElement('div');
    modal.id = 'persistence-modal';
    modal.className = 'modal-overlay visible';
    modal.style.zIndex = '10000';
    modal.innerHTML = `
        <div class="modal-window" style="max-width: 320px;">
            <h3 style="margin-bottom: 10px;">🛡️ 防止数据丢失</h3>
            <p style="color: #666; line-height: 1.6; margin-bottom: 20px; font-size: 14px;">
                为了避免聊天记录被浏览器自动清理，建议开启<strong>持久化存储</strong>保护。<br>
                <span style="font-size: 12px; color: #999; display: block; margin-top: 8px;">(开启后，浏览器将不会在空间不足时自动删除你的数据)</span>
            </p>
            <div style="display: flex; gap: 10px;">
                <button id="persist-allow-btn" class="btn btn-primary" style="flex: 1;">开启保护</button>
                <button id="persist-later-btn" class="btn btn-neutral" style="flex: 1;">稍后</button>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    document.getElementById('persist-allow-btn').onclick = async () => {
        const persisted = await navigator.storage.persist();
        if (persisted) {
            showToast("已成功开启持久化存储！");
        } else {
            showToast("开启失败，可能是浏览器策略限制。");
        }
        localStorage.setItem('storage_persist_prompted', 'true');
        modal.remove();
    };

    document.getElementById('persist-later-btn').onclick = () => {
        localStorage.setItem('storage_persist_prompted', 'true');
        modal.remove();
    };
}

// --- 清理图片缓存逻辑 ---
function setupCleanImageCache() {
    const openBtn = document.getElementById('open-clean-cache-btn');
    const modal = document.getElementById('clean-image-cache-modal');
    const form = document.getElementById('clean-image-cache-form');
    const cancelBtn = document.getElementById('cancel-clean-btn');
    const confirmBtn = document.getElementById('confirm-clean-btn');
    const loadingDiv = document.getElementById('clean-cache-loading');
    
    // The modal might not be in DOM immediately if it's injected, but it's in index.html currently.
    if (!modal || !form) return;
    
    const checkboxes = form.querySelectorAll('input[type="checkbox"]');

    let cacheSizes = {
        generated: 0,
        chat: 0,
        gallery: 0,
        stickers: 0
    };

    function isBase64Image(str) {
        if (typeof str !== 'string') return false;
        if (str.startsWith('data:image/')) return true;
        if (str.length > 1000 && !str.startsWith('http') && !str.includes(' ')) return true;
        return false;
    }

    function getStringSize(str) {
        return typeof str === 'string' ? str.length : 0;
    }

    async function calculateCacheSizes() {
        cacheSizes = { generated: 0, chat: 0, gallery: 0, stickers: 0 };

        if (dexieDB) {
            try {
                const workshopItems = await dexieDB.workshopHistory.toArray();
                workshopItems.forEach(item => {
                    if (isBase64Image(item.image)) cacheSizes.generated += getStringSize(item.image);
                });
                const photoItems = await dexieDB.characterPhotos.toArray();
                photoItems.forEach(item => {
                    if (isBase64Image(item.image)) cacheSizes.generated += getStringSize(item.image);
                });
                if (dexieDB.reader_comments) {
                    const comments = await dexieDB.reader_comments.toArray();
                    comments.forEach(item => {
                        if (item.content && item.content.startsWith('[ILLUSTRATION]')) {
                            cacheSizes.generated += getStringSize(item.content);
                        }
                    });
                }
            } catch (e) {
                console.error("Error calculating generated images size:", e);
            }
        }

        const processHistory = (history) => {
            if (!history) return;
            history.forEach(msg => {
                if (msg.content) {
                    if (isBase64Image(msg.content)) {
                        cacheSizes.chat += getStringSize(msg.content);
                    } else {
                        const imgRegex = /!\[.*?\]\((data:image\/[^)]+)\)/g;
                        let match;
                        while ((match = imgRegex.exec(msg.content)) !== null) {
                            cacheSizes.chat += getStringSize(match[1]);
                        }
                        const htmlImgRegex = /<img[^>]+src=["'](data:image\/[^"']+)["']/g;
                        while ((match = htmlImgRegex.exec(msg.content)) !== null) {
                            cacheSizes.chat += getStringSize(match[1]);
                        }
                    }
                }
                if (msg.parts) {
                    msg.parts.forEach(part => {
                        if (part.type === 'image' && isBase64Image(part.data)) {
                            cacheSizes.chat += getStringSize(part.data);
                        }
                    });
                }
            });
        };
        (db.characters || []).forEach(char => processHistory(char.history));
        (db.groups || []).forEach(group => processHistory(group.history));

        (db.characters || []).forEach(char => {
            if (char.gallery) {
                char.gallery.forEach(item => {
                    if (isBase64Image(item.url)) cacheSizes.gallery += getStringSize(item.url);
                });
            }
        });

        (db.myStickers || []).forEach(sticker => {
            if (isBase64Image(sticker.url)) cacheSizes.stickers += getStringSize(sticker.url);
        });

        document.getElementById('size-generated-images').textContent = `(${formatBytes(cacheSizes.generated)})`;
        document.getElementById('size-chat-images').textContent = `(${formatBytes(cacheSizes.chat)})`;
        document.getElementById('size-gallery-images').textContent = `(${formatBytes(cacheSizes.gallery)})`;
        document.getElementById('size-sticker-images').textContent = `(${formatBytes(cacheSizes.stickers)})`;
    }

    // Use event delegation for the open button since it's injected dynamically
    document.addEventListener('click', async (e) => {
        if (e.target && (e.target.id === 'open-clean-cache-btn' || e.target.closest('#open-clean-cache-btn'))) {
            modal.classList.add('visible');
            form.style.display = 'none';
            loadingDiv.style.display = 'block';
            confirmBtn.disabled = true;
            checkboxes.forEach(cb => cb.checked = false);

            await calculateCacheSizes();

            loadingDiv.style.display = 'none';
            form.style.display = 'block';
        }
    });

    if (cancelBtn) {
        cancelBtn.onclick = () => {
            modal.classList.remove('visible');
        };
    }

    checkboxes.forEach(cb => {
        cb.addEventListener('change', () => {
            const anyChecked = Array.from(checkboxes).some(c => c.checked);
            confirmBtn.disabled = !anyChecked;
        });
    });

    form.onsubmit = async (e) => {
        e.preventDefault();
        const selectedCategories = Array.from(checkboxes).filter(cb => cb.checked).map(cb => cb.value);
        
        if (selectedCategories.length === 0) return;

        confirmBtn.disabled = true;
        confirmBtn.textContent = '清理中...';

        try {
            let dataChanged = false;

            if (selectedCategories.includes('generated') && dexieDB) {
                const workshopItems = await dexieDB.workshopHistory.toArray();
                const workshopIdsToDelete = workshopItems.filter(item => isBase64Image(item.image)).map(item => item.id);
                if (workshopIdsToDelete.length > 0) {
                    await dexieDB.workshopHistory.bulkDelete(workshopIdsToDelete);
                }

                const photoItems = await dexieDB.characterPhotos.toArray();
                const photoIdsToDelete = photoItems.filter(item => isBase64Image(item.image)).map(item => item.id);
                if (photoIdsToDelete.length > 0) {
                    await dexieDB.characterPhotos.bulkDelete(photoIdsToDelete);
                }

                if (dexieDB.reader_comments) {
                    const comments = await dexieDB.reader_comments.toArray();
                    const commentIdsToDelete = comments.filter(item => item.content && item.content.startsWith('[ILLUSTRATION]')).map(item => item.id);
                    if (commentIdsToDelete.length > 0) {
                        await dexieDB.reader_comments.bulkDelete(commentIdsToDelete);
                    }
                }
            }

            if (selectedCategories.includes('chat')) {
                const cleanHistory = (history) => {
                    if (!history) return;
                    history.forEach(msg => {
                        if (msg.content) {
                            if (isBase64Image(msg.content)) {
                                msg.content = '[图片已清理]';
                                dataChanged = true;
                            } else {
                                let originalContent = msg.content;
                                msg.content = msg.content.replace(/!\[.*?\]\((data:image\/[^)]+)\)/g, '[图片已清理]');
                                msg.content = msg.content.replace(/<img[^>]+src=["'](data:image\/[^"']+)["'][^>]*>/g, '[图片已清理]');
                                if (originalContent !== msg.content) dataChanged = true;
                            }
                        }
                        if (msg.parts) {
                            msg.parts.forEach(part => {
                                if (part.type === 'image' && isBase64Image(part.data)) {
                                    part.data = '';
                                    part.type = 'text';
                                    part.text = '[图片已清理]';
                                    dataChanged = true;
                                }
                            });
                        }
                    });
                };
                (db.characters || []).forEach(char => cleanHistory(char.history));
                (db.groups || []).forEach(group => cleanHistory(group.history));
            }

            if (selectedCategories.includes('gallery')) {
                (db.characters || []).forEach(char => {
                    if (char.gallery) {
                        const originalLength = char.gallery.length;
                        char.gallery = char.gallery.filter(item => !isBase64Image(item.url));
                        if (originalLength !== char.gallery.length) dataChanged = true;
                    }
                });
            }

            if (selectedCategories.includes('stickers')) {
                const originalLength = db.myStickers.length;
                db.myStickers = db.myStickers.filter(sticker => !isBase64Image(sticker.url));
                if (originalLength !== db.myStickers.length) dataChanged = true;
            }

            if (dataChanged) {
                await saveData();
            }

            showToast('清理完成！');
            modal.classList.remove('visible');
            
            const screen = document.getElementById('storage-analysis-screen');
            if (screen && screen.classList.contains('active')) {
                currentStorageSizes = await calculateStorageSize();
                renderStorageUI();
            }

        } catch (error) {
            console.error("Error cleaning cache:", error);
            showToast('清理过程中发生错误');
        } finally {
            confirmBtn.disabled = false;
            confirmBtn.textContent = '确认清理';
        }
    };
}

window.checkAndRequestPersistence = checkAndRequestPersistence;
window.setupStorageAnalysisScreen = setupStorageAnalysisScreen;
window.setupCleanImageCache = setupCleanImageCache;

