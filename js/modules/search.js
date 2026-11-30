// --- 搜索聊天记录模块 ---

const SearchSystem = {
    currentScope: 'all', // 'all' or chatId
    currentResults: [],
    searchTimer: null,
    
    FILTER_IDS: { status: 'search-ignore-status', system: 'search-ignore-system', vote: 'search-ignore-vote', moment: 'search-ignore-moment', pat: 'search-ignore-pat' },
    FILTER_KEY: 'uwu_search_filters',

    getFilters() {
        const f = {};
        Object.entries(this.FILTER_IDS).forEach(([k, id]) => { f[k] = !!document.getElementById(id)?.checked; });
        return f;
    },
    loadFilters() {
        let saved = null;
        try { saved = JSON.parse(localStorage.getItem(this.FILTER_KEY) || 'null'); } catch (e) {}
        if (saved && typeof saved === 'object') {
            Object.entries(this.FILTER_IDS).forEach(([k, id]) => {
                const el = document.getElementById(id);
                if (el && typeof saved[k] === 'boolean') el.checked = saved[k];
            });
        }
        this.updateFilterBadge();
    },
    saveFilters() {
        try { localStorage.setItem(this.FILTER_KEY, JSON.stringify(this.getFilters())); } catch (e) {}
        this.updateFilterBadge();
    },
    updateFilterBadge() {
        const n = Object.values(this.getFilters()).filter(Boolean).length;
        const b = document.getElementById('search-filter-badge');
        if (b) { b.textContent = n ? String(n) : ''; b.style.display = n ? '' : 'none'; }
    },

    // 初始化
    init() {
        // 绑定筛选器点击事件
        const scopeSelect = document.getElementById('search-scope-select');
        if (scopeSelect) {
            scopeSelect.addEventListener('click', () => this.openScopeModal());
        }

        // 筛选菜单：忽略状态栏 / 系统消息 / 投票 / 动态
        this.loadFilters();
        const filterBtn = document.getElementById('search-filter-btn');
        const filterMenu = document.getElementById('search-filter-menu');
        if (filterBtn && filterMenu) {
            filterBtn.addEventListener('click', (e) => {
                e.stopPropagation();
                filterMenu.classList.toggle('visible');
                filterBtn.classList.toggle('open', filterMenu.classList.contains('visible'));
            });
            filterMenu.addEventListener('click', (e) => e.stopPropagation());
            document.addEventListener('click', () => {
                filterMenu.classList.remove('visible');
                filterBtn.classList.remove('open');
            });
        }
        Object.values(this.FILTER_IDS).forEach(id => {
            const el = document.getElementById(id);
            if (!el) return;
            el.addEventListener('change', () => {
                this.saveFilters();
                const keyword = document.getElementById('search-history-input').value.trim();
                this.performSearch(keyword);
            });
        });

        // 绑定搜索输入事件
        const input = document.getElementById('search-history-input');
        if (input) {
            input.addEventListener('input', (e) => {
                // 防抖
                if (this.searchTimer) clearTimeout(this.searchTimer);
                this.searchTimer = setTimeout(() => {
                    this.performSearch(e.target.value.trim());
                }, 300);
            });
            
            input.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    this.performSearch(e.target.value.trim());
                    input.blur();
                }
            });
        }

        // 绑定取消/返回按钮
        const cancelBtn = document.getElementById('search-cancel-btn');
        if (cancelBtn) {
            cancelBtn.addEventListener('click', () => {
                this.closeSearchScreen();
            });
        }
        
        // 模态框关闭事件
        const scopeModal = document.getElementById('search-scope-modal');
        if (scopeModal) {
            scopeModal.addEventListener('click', (e) => {
                if (e.target === scopeModal) {
                    scopeModal.classList.remove('visible');
                }
            });
        }
    },

    // 打开搜索界面
    open() {
        // 重置状态
        this.currentScope = 'all';
        this.updateScopeUI();
        document.getElementById('search-history-input').value = '';
        document.getElementById('search-results-container').innerHTML = `
            <div class="search-placeholder">
                <div class="sh-orb"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="11" cy="11" r="7.5"></circle><line x1="20.5" y1="20.5" x2="16.4" y2="16.4"></line></svg></div>
                <p>输入关键词搜索聊天记录</p>
                <p>支持搜索消息内容</p>
            </div>
        `;
        
        switchScreen('search-history-screen');
        setTimeout(() => {
            document.getElementById('search-history-input').focus();
        }, 100);
    },

    closeSearchScreen() {
        switchScreen('more-screen'); // 返回上一个屏幕
    },

    // 执行搜索
    performSearch(keyword) {
        const container = document.getElementById('search-results-container');
        if (!keyword) {
            container.innerHTML = '';
            return;
        }

        const F = this.getFilters();
        const ignoreStatus = F.status;
        const SYS_RE = /\[system:[\s\S]*?\]|\[system-display:[\s\S]*?\]/;
        const VOTE_RE = /^\[[^\[\]]*?(?:发起了?投票|在投票|投了票|投票[：:])/;
        const PAT_RE = /^\[(?:system-display:|system:)?\s*[^\[\]：:]{0,40}拍了拍/;
        const MOMENT_RE = /\[(?:.*?)\s*(?:发布了一条(?:带图)?动态|评论了.*?|回复.*?|点赞了.*?|更新了个性签名)[：:][\s\S]+?\]/;
        const results = [];
        
        // 1. 确定搜索范围
        let targets = [];
        if (this.currentScope === 'all') {
            targets = [
                ...db.characters.map(c => ({...c, type: 'private'})),
                ...db.groups.map(g => ({...g, type: 'group'}))
            ];
        } else {
            const char = db.characters.find(c => c.id === this.currentScope);
            if (char) targets.push({...char, type: 'private'});
            else {
                const group = db.groups.find(g => g.id === this.currentScope);
                if (group) targets.push({...group, type: 'group'});
            }
        }

        // 2. 遍历搜索
        let totalCount = 0;
        
        targets.forEach(chat => {
            if (!chat.history || chat.history.length === 0) return;

            // 获取该聊天的清理正则（如果是私聊）
            let statusRegex = null;
            if (ignoreStatus && chat.type === 'private' && chat.statusPanel && chat.statusPanel.regexPattern) {
                try {
                    statusRegex = new RegExp(chat.statusPanel.regexPattern, 'g');
                } catch (e) {
                    console.error('Invalid status regex:', e);
                }
            }

            const matches = chat.history.filter(msg => {
                // 排除系统消息、撤回消息等（简单处理：只要 content 包含关键词且非空）
                if (!msg.content) return false;

                // 筛选菜单里勾选忽略的类型
                if (F.system && SYS_RE.test(msg.content)) return false;
                if (F.vote && (msg.vote || VOTE_RE.test(msg.content.trim()))) return false;
                if (F.moment && MOMENT_RE.test(msg.content)) return false;
                if (F.pat && PAT_RE.test(msg.content.trim())) return false;

                // 过滤特殊消息（互动、表情包、图片等）
                if (this.isSpecialMessage(msg.content, msg)) return false;
                
                // 如果开启忽略状态栏，且消息标记为状态更新，直接排除
                if (ignoreStatus && msg.isStatusUpdate) return false;

                let contentToSearch = msg.content;
                
                // 如果开启忽略状态栏，尝试清理内容
                if (ignoreStatus) {
                    let regexToUse = null;
                    // 优先使用消息快照中的正则
                    if (msg.statusSnapshot && msg.statusSnapshot.regex) {
                        try {
                            regexToUse = new RegExp(msg.statusSnapshot.regex, 'g');
                        } catch (e) {
                            console.error('Invalid snapshot regex:', e);
                        }
                    } else {
                        // 否则使用当前聊天的正则
                        regexToUse = statusRegex;
                    }

                    if (regexToUse) {
                        contentToSearch = contentToSearch.replace(regexToUse, '');
                    }
                }

                // 解析为纯文本进行搜索，避免匹配到发送者名字
                const textToSearch = this.parseMessageContent(contentToSearch, msg);
                return textToSearch.toLowerCase().includes(keyword.toLowerCase());
            }).map(msg => {
                // 在 map 阶段就处理好显示内容，避免重复计算正则
                let displayContent = msg.content;
                
                if (ignoreStatus) {
                    let regexToUse = null;
                    if (msg.statusSnapshot && msg.statusSnapshot.regex) {
                        try {
                            regexToUse = new RegExp(msg.statusSnapshot.regex, 'g');
                        } catch (e) {
                            console.error('Invalid snapshot regex:', e);
                        }
                    } else {
                        regexToUse = statusRegex;
                    }

                    if (regexToUse) {
                        displayContent = displayContent.replace(regexToUse, '');
                    }
                }
                
                // 解析为纯文本
                displayContent = this.parseMessageContent(displayContent, msg);

                return {
                    ...msg,
                    content: displayContent, // 使用处理后的内容用于展示
                    originalContent: msg.content, // 保留原始内容（可选）
                    chatId: chat.id,
                    chatType: chat.type,
                    chatName: chat.type === 'private' ? chat.remarkName : chat.name,
                    chatAvatar: chat.avatar
                };
            });

            if (matches.length > 0) {
                // 按时间倒序
                matches.sort((a, b) => b.timestamp - a.timestamp);
                
                results.push({
                    chatId: chat.id,
                    chatType: chat.type,
                    name: chat.type === 'private' ? chat.remarkName : chat.name,
                    avatar: chat.avatar,
                    myName: chat.myName, // 保存用户在该聊天中的名字
                    myAvatar: chat.type === 'private' ? chat.myAvatar : (chat.me && chat.me.avatar),
                    members: chat.type === 'group' ? (chat.members || []) : null,
                    count: matches.length,
                    messages: matches
                });
                totalCount += matches.length;
            }
        });

        // 3. 渲染结果
        if (totalCount === 0) {
            container.innerHTML = `
                <div class="search-placeholder">
                    <div class="sh-orb"><svg viewBox="0 0 24 24" width="30" height="30" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"><circle cx="11" cy="11" r="7.5"></circle><line x1="20.5" y1="20.5" x2="16.4" y2="16.4"></line><line x1="8.5" y1="8.5" x2="13.5" y2="13.5"></line><line x1="13.5" y1="8.5" x2="8.5" y2="13.5"></line></svg></div>
                    <p>没有找到相关记录</p>
                    <p>换个关键词，或把搜索范围放宽一点</p>
                </div>
            `;
            return;
        }

        this.currentResults = results;
        
        // 按匹配数量排序
        results.sort((a, b) => b.count - a.count);

        if (this.currentScope === 'all') {
            this.renderOverview(results, totalCount, keyword);
        } else {
            // 如果是单聊范围，直接展示详情列表
            this.renderDetail(results[0], keyword, true);
        }
    },

    // 渲染概览页 (按角色分组)
    renderOverview(results, totalCount, keyword) {
        const container = document.getElementById('search-results-container');
        container.innerHTML = '';

        // 统计头图
        const header = document.createElement('div');
        header.className = 'search-stat-header';
        header.innerHTML = `<span class="sh-num">${totalCount}</span><span>条结果</span><span class="sh-kw">${this.escapeHtml(keyword)}</span>`;
        container.appendChild(header);

        // 列表
        const list = document.createElement('div');
        list.className = 'search-group-list';

        results.forEach((group, gi) => {
            const item = document.createElement('div');
            item.className = 'search-group-item';
            item.style.setProperty('--i', Math.min(gi, 12));
            
            // 获取最新一条匹配消息作为预览
            const previewMsg = group.messages[0].content;
            
            item.innerHTML = `
                <img src="${group.avatar}" class="search-group-avatar" alt="avatar">
                <div class="search-group-info">
                    <div class="search-group-name">
                        <span>${this.escapeHtml(group.name)}</span>
                        <span class="search-group-count">${group.count}条</span>
                    </div>
                    <div class="search-group-preview">${this.escapeHtml(previewMsg)}</div>
                </div>
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"></polyline></svg>
            `;

            item.addEventListener('click', () => {
                this.renderDetail(group, keyword);
            });

            list.appendChild(item);
        });

        container.appendChild(list);
    },

    // 渲染详情页 (消息列表)
    renderDetail(group, keyword, isDirectMode = false) {
        const container = document.getElementById('search-results-container');
        container.innerHTML = '';

        // 头部导航 (如果是从概览点进来的，需要返回按钮)
        if (!isDirectMode) {
            const header = document.createElement('div');
            header.className = 'search-detail-header';
            header.innerHTML = `
                <button class="search-back-btn">‹</button>
                <div class="search-detail-title">${this.escapeHtml(group.name)}<small>${group.count} 条</small></div>
            `;
            header.querySelector('.search-back-btn').addEventListener('click', () => {
                // 重新渲染概览
                const keyword = document.getElementById('search-history-input').value.trim();
                this.performSearch(keyword);
            });
            container.appendChild(header);
        } else {
             // 直达模式也显示个标题比较好
            const header = document.createElement('div');
            header.className = 'search-detail-header';
            header.innerHTML = `
                <div class="search-detail-title">${this.escapeHtml(group.name)}<small>${group.count} 条</small></div>
            `;
            container.appendChild(header);
        }

        const list = document.createElement('div');
        list.className = 'search-result-list';

        group.messages.forEach((msg, mi) => {
            const item = document.createElement('div');
            item.className = 'search-result-item' + (msg.role === 'user' ? ' is-me' : '');
            item.style.setProperty('--i', Math.min(mi, 12));
            
            const date = new Date(msg.timestamp);
            const timeStr = `${date.getFullYear()}/${pad(date.getMonth()+1)}/${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
            
            // 高亮关键词
            const highlightedContent = this.highlightKeyword(msg.content, keyword);

            // 获取显示名字
            let displayName = '';
            if (msg.role === 'user') {
                displayName = group.myName || '我';
            } else {
                if (group.chatType === 'private') {
                    displayName = group.name; 
                } else {
                    const mem = (group.members || []).find(m => m.id === msg.senderId);
                    displayName = mem ? (mem.groupNickname || mem.name || '成员') : '成员';
                }
            }

            item.innerHTML = `
                <img class="search-result-avatar" alt="" loading="lazy" decoding="async">
                <div class="search-result-body">
                    <div class="search-result-header">
                        <span class="search-result-name">${this.escapeHtml(displayName)}</span>
                        <span class="search-result-time">${timeStr}</span>
                    </div>
                    <div class="search-result-content">${highlightedContent}</div>
                </div>
            `;
            // 头像用 DOM 赋值，避免把很长的 data 地址反复拼进 HTML
            let av = '';
            if (msg.role === 'user') av = group.myAvatar || '';
            else if (group.chatType === 'private') av = group.avatar || '';
            else { const mem = (group.members || []).find(m => m.id === msg.senderId); av = (mem && mem.avatar) || group.avatar || ''; }
            const avEl = item.querySelector('.search-result-avatar');
            if (av) avEl.src = av; else avEl.style.visibility = 'hidden';
            avEl.onerror = () => { avEl.style.visibility = 'hidden'; };
            
            item.style.cursor = 'pointer';
            item.addEventListener('click', () => {
                this.jumpToMessage(group.chatId, group.chatType, msg.id);
            });
            list.appendChild(item);
        });

        container.appendChild(list);
    },

    // 点击搜索结果：打开对应聊天并定位到那条消息
    jumpToMessage(chatId, chatType, msgId) {
        const chat = chatType === 'private' ? db.characters.find(c => c.id === chatId) : db.groups.find(g => g.id === chatId);
        if (!chat || !chat.history) return;
        const idx = chat.history.findIndex(m => m.id === msgId);
        if (idx < 0) { if (typeof showToast === 'function') showToast('找不到这条消息（可能已被删除）'); return; }
        const total = chat.history.length;
        const pageSize = (typeof MESSAGES_PER_PAGE !== 'undefined') ? MESSAGES_PER_PAGE : 50;
        const gap = total - idx;

        currentChatId = chatId;
        currentChatType = chatType;
        // 多载入一页，让目标消息上方也有上下文：直接一次渲染从底部到目标所需的所有页
        // （以前是先渲染最新一页并贴底，再一页页往前加载，每页都重新排版，越早的消息越慢）
        const needPages = Math.min(Math.ceil(gap / pageSize) + 1, Math.ceil(total / pageSize));
        // 先只渲染目标消息附近（目标上方的整页 + 下方 30 条），马上定位；更新的消息稍后分批补到下面，不挡住画面
        const pageStart = Math.max(0, total - needPages * pageSize);
        const firstEnd = Math.min(total, idx + 30);
        openChatRoom(chatId, chatType, { span: needPages, range: { start: pageStart, end: firstEnd } });
        const area = document.getElementById('message-area');
        if (area && area.__pinStop) area.__pinStop(); // 取消“贴底”
        if (firstEnd < total) {
            const token = this.__jumpFill = {};
            let cursor = firstEnd;
            const fill = () => {
                if (this.__jumpFill !== token || currentChatId !== chatId) return;
                if (chat.history.length !== total) { // 补的过程中来了新消息：直接整体重画，保证顺序
                    renderMessages(false, false, needPages);
                    return;
                }
                const to = Math.min(total, cursor + 60);
                renderMessages(true, false, 1, { start: cursor, end: to, append: true });
                cursor = to;
                if (cursor < total) requestAnimationFrame(fill);
            };
            requestAnimationFrame(fill);
        }

        // 目标消息可能不渲染（隐藏消息），往后找最近一条能显示的
        let target = null;
        for (let i = idx; i < Math.min(total, idx + 30) && !target; i++) {
            target = area.querySelector('.message-wrapper[data-id="' + chat.history[i].id + '"]');
        }
        if (!target) return;
        area.style.scrollBehavior = 'auto';
        const go = () => { target.scrollIntoView({ block: 'center' }); };
        go();
        // 图片等加载后会变高，短时间内保持对准目标；用户一碰屏幕就停止
        let stopped = false;
        const stop = () => { stopped = true; area.style.scrollBehavior = ''; ['touchstart', 'wheel', 'pointerdown'].forEach(n => area.removeEventListener(n, stop, true)); };
        ['touchstart', 'wheel', 'pointerdown'].forEach(n => area.addEventListener(n, stop, { capture: true, passive: true }));
        const end = performance.now() + 900;
        const tick = now => { if (stopped) return; go(); if (now < end) requestAnimationFrame(tick); else stop(); };
        requestAnimationFrame(tick);
        target.classList.remove('search-jump-flash'); void target.offsetWidth; target.classList.add('search-jump-flash');
        setTimeout(() => target.classList.remove('search-jump-flash'), 3200);
    },

    // 关键词高亮处理
    highlightKeyword(content, keyword) {
        if (!keyword) return this.escapeHtml(content);
        const safeContent = this.escapeHtml(content);
        const safeKeyword = this.escapeHtml(keyword);
        const regex = new RegExp(`(${safeKeyword})`, 'gi');
        return safeContent.replace(regex, '<span class="keyword-highlight">$1</span>');
    },

    // 打开筛选范围模态框
    openScopeModal() {
        const modal = document.getElementById('search-scope-modal');
        const list = document.getElementById('search-scope-list');
        list.innerHTML = '';

        // 全部选项
        this.createScopeItem(list, 'all', '全部范围', '', this.currentScope === 'all');

        // 角色
        db.characters.forEach(c => {
            this.createScopeItem(list, c.id, c.remarkName, c.avatar, this.currentScope === c.id);
        });

        // 群组
        db.groups.forEach(g => {
            this.createScopeItem(list, g.id, g.name, g.avatar, this.currentScope === g.id);
        });

        modal.classList.add('visible');
    },

    createScopeItem(container, id, name, avatar, isSelected) {
        const item = document.createElement('div');
        item.className = `scope-item ${isSelected ? 'selected' : ''}`;
        
        let iconHtml = '';
        if (id === 'all') {
            iconHtml = `<div class="scope-avatar scope-all">ALL</div>`;
        } else {
            iconHtml = `<img src="${avatar}" class="scope-avatar" alt="avatar">`;
        }

        item.innerHTML = `
            ${iconHtml}
            <span style="flex:1;">${this.escapeHtml(name)}</span>
            ${isSelected ? '<span style="color:var(--primary-color);">✔</span>' : ''}
        `;

        item.addEventListener('click', () => {
            this.currentScope = id;
            this.updateScopeUI();
            document.getElementById('search-scope-modal').classList.remove('visible');
            
            // 如果已有关键词，立即刷新搜索
            const keyword = document.getElementById('search-history-input').value.trim();
            if (keyword) {
                this.performSearch(keyword);
            }
        });

        container.appendChild(item);
    },

    updateScopeUI() {
        const selectText = document.querySelector('#search-scope-select span');
        if (this.currentScope === 'all') {
            selectText.textContent = '搜索范围：全部';
        } else {
            const target = db.characters.find(c => c.id === this.currentScope) || db.groups.find(g => g.id === this.currentScope);
            if (target) {
                const name = target.remarkName || target.name;
                selectText.textContent = `搜索范围：${name}`;
            }
        }
    },

    isSpecialMessage(content, msg) {
        if (!content) return true;
        
        const urlRegex = /^(https?:\/\/[^\s]+\.(?:jpg|jpeg|png|gif|webp|bmp|svg)|data:image\/[a-z]+;base64,)/i;
        const imageRecogRegex = /\[.*?发来了一张图片：\]/;
        const voiceRegex = /\[.*?的语音：.*?\]/;
        const photoVideoRegex = /\[.*?发来的照片\/视频：.*?\]/;
        const transferRegex = /\[.*?的转账：.*?元.*?\]|\[.*?给你转账：.*?元.*?\]|\[.*?向.*?转账：.*?元.*?\]/;
        const stickerRegex = /\[.*?的表情包：.*?\]|\[.*?发送的表情包：.*?\]/;
        const giftRegex = /\[.*?送来的礼物：.*?\]|\[.*?向.*?送来了礼物：.*?\]/;
        const htmlRegex = /<[a-z][\s\S]*>/i;

        if (giftRegex.test(content)) return true;
        if (stickerRegex.test(content)) return true;
        if (voiceRegex.test(content)) return true;
        if (photoVideoRegex.test(content)) return true;
        if (transferRegex.test(content)) return true;
        if (imageRecogRegex.test(content) || (msg.parts && msg.parts.some(p => p.type === 'image'))) return true;
        if (msg.parts && msg.parts.some(p => p.type === 'html')) return true;
        if (htmlRegex.test(content)) return true;
        if (urlRegex.test(content)) return true;

        return false;
    },

    parseMessageContent(content, msg) {
        if (!content) return '';
        
        // 虽然 filter 阶段已经过滤了大部分特殊消息，
        // 但保留转换逻辑以防万一，或者处理残留的格式
        
        // 2. 普通文本处理
        let text = content.trim();
        const plainTextMatch = text.match(/^\[.*?：([\s\S]*)\]$/);
        if (plainTextMatch && plainTextMatch[1]) {
            text = plainTextMatch[1].trim();
        }
        text = text.replace(/\[发送时间:.*?\]$/, '').trim(); 
        
        return text;
    },

    escapeHtml(text) {
        if (!text) return '';
        return text
            .replace(/&/g, "&amp;")   // 修复：替换为 &amp;
            .replace(/</g, "&lt;")    // 修复：替换为 &lt;
            .replace(/>/g, "&gt;")    // 修复：替换为 &gt;
            .replace(/"/g, "&quot;")  // 修复：解决了你的红色报错
            .replace(/'/g, "&#039;");
    }
    
};

// 暴露给全局
window.SearchSystem = SearchSystem;
