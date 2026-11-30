// --- 番外：存番外梗，随时发送；每条番外可手动添加多份「结果」，像小说一样全屏回看；可导出 TXT ---
// 数据：
//   db.extrasLibrary = [{ id, title, content, pinned, useMemory, createdAt, updatedAt }]   useMemory 缺省 = 带上记忆日记   —— 所有聊天共用
//   chat.extraResults = { [extraId]: [{ id, note, text, savedAt }] }            —— 结果跟着角色 / 群走
// chat.extraResults 在 chat_archives.js 里属于 META 键：切换存档不会丢。

(function () {
    const REEL_ICON = '<svg viewBox="0 0 256 256" fill="currentColor"><path d="M232 216h-48.64A103.95 103.95 0 1 0 128 232h104a8 8 0 0 0 0-16M40 128a88 88 0 1 1 88 88a88.1 88.1 0 0 1-88-88m88-24a24 24 0 1 0-24-24a24 24 0 0 0 24 24m0-32a8 8 0 1 1-8 8a8 8 0 0 1 8-8m24 104a24 24 0 1 0-24 24a24 24 0 0 0 24-24m-32 0a8 8 0 1 1 8 8a8 8 0 0 1-8-8m56-24a24 24 0 1 0-24-24a24 24 0 0 0 24 24m0-32a8 8 0 1 1-8 8a8 8 0 0 1 8-8m-96-16a24 24 0 1 0 24 24a24 24 0 0 0-24-24m0 32a8 8 0 1 1 8-8a8 8 0 0 1-8 8"/></svg>';
    const ICON_GEAR = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/></svg>';
    const ICON_NEW = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="none" stroke="currentColor" stroke-linecap="round" stroke-width="2" d="M12 20v-8m0 0V4m0 8h8m-8 0H4"/></svg>';
    const ICON_EXPORT = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 32 32"><path fill="currentColor" d="M13 21h13.17l-2.58 2.59L25 25l5-5l-5-5l-1.41 1.41L26.17 19H13z"/><path fill="currentColor" d="M22 14v-4a1 1 0 0 0-.29-.71l-7-7A1 1 0 0 0 14 2H4a2 2 0 0 0-2 2v24a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-2h-2v2H4V4h8v6a2 2 0 0 0 2 2h6v2Zm-8-4V4.41L19.59 10Z"/></svg>';
    const ICON_FILTER = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path fill="currentColor" d="M20 2H4c-.55 0-1 .45-1 1v2c0 .22.07.43.2.6L9 13.33V21a1 1 0 0 0 1 1c.15 0 .31-.04.45-.11l4-2A1 1 0 0 0 15 19v-5.67l5.8-7.73c.13-.17.2-.38.2-.6V3c0-.55-.45-1-1-1m-1 2.67l-5.8 7.73c-.13.17-.2.38-.2.6v5.38l-2 1V13c0-.22-.07-.43-.2-.6L5 4.67V4h14z"/></svg>';

    // 打开番外时播放的胶片盘动画（样式见 extras.css 的 .ex-intro）
    const INTRO_HTML = `
        <div class="ex-film-perforations ex-film-top" aria-hidden="true"></div><div class="ex-film-perforations ex-film-bottom" aria-hidden="true"></div>
        <div class="ex-film-scratch" aria-hidden="true"></div>
        <div class="ex-film-scene"><div class="ex-film-reel" aria-hidden="true"><i></i><i></i><i></i><i></i></div>
            <span class="ex-film-overline">AN EXTRA CHAPTER</span><h1>番外</h1><span class="ex-film-subtitle">故事之外，另一段相遇</span>
        </div><span class="ex-film-skip">点按画面，进入番外</span>`;
    const INTRO_MS = 1500;
    const IRIS_MS = 520;

    const FILTERS = { all: '全部', has: '有结果', none: '没结果' };
    const NOVEL_THEMES = ['ins', 'paper', 'white', 'night'];

    let editingId = null;       // 编辑中的番外 id；null = 新建
    let readingId = null;       // 回看中的番外 id
    let resultEditing = null;   // { itemId, resultId|null }
    let novel = null;           // { itemId, resultId }
    let keyword = '';
    let filterMode = 'all';
    let introTimer = null;

    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const p2 = (n) => String(n).padStart(2, '0');
    const lsGet = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : v; } catch (e) { return d; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };

    // ============ 数据 ============
    function chatEntity() {
        if (!currentChatId || !currentChatType) return null;
        return currentChatType === 'private'
            ? db.characters.find(c => c.id === currentChatId)
            : db.groups.find(g => g.id === currentChatId);
    }
    function chatDisplayName(chat) { return chat ? (chat.remarkName || chat.name || chat.realName || '') : ''; }
    function library() {
        if (!Array.isArray(db.extrasLibrary)) db.extrasLibrary = [];
        return db.extrasLibrary;
    }
    function findItem(id) { return library().find(x => x.id === id); }
    function resultsOf(chat, id) {
        const m = chat && chat.extraResults;
        return (m && Array.isArray(m[id])) ? m[id] : [];
    }
    function resultsRef(chat, id) {   // 取得可写的数组
        if (!chat.extraResults || typeof chat.extraResults !== 'object') chat.extraResults = {};
        if (!Array.isArray(chat.extraResults[id])) chat.extraResults[id] = [];
        return chat.extraResults[id];
    }
    function newId(prefix) { return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`; }
    function fmtDate(ts) { if (!ts) return ''; const d = new Date(ts); return `${d.getFullYear()}.${p2(d.getMonth() + 1)}.${p2(d.getDate())}`; }
    function fmtDateTime(ts) { if (!ts) return ''; const d = new Date(ts); return `${fmtDate(ts)} ${p2(d.getHours())}:${p2(d.getMinutes())}`; }
    function cardLabel(x) {
        const t = (x.title || '').trim();
        if (t) return t;
        const first = String(x.content || '').split('\n').map(l => l.trim()).find(Boolean);
        return first || '（空）';
    }
    function sortedLibrary() {
        return library().slice().sort((a, b) => {
            if (!!b.pinned !== !!a.pinned) return b.pinned ? 1 : -1;
            return (b.createdAt || 0) - (a.createdAt || 0);
        });
    }

    // 旧版（每个聊天各存各的）→ 新版：番外进公共库，结果留在原聊天
    function migrateOld() {
        let changed = false;
        const lib = library();
        [...(db.characters || []), ...(db.groups || [])].forEach(chat => {
            if (!Array.isArray(chat.extras)) return;
            chat.extras.forEach(x => {
                if (!x || !x.id) return;
                if (!lib.some(l => l.id === x.id)) {
                    lib.push({ id: x.id, title: x.title || '', content: x.content || '', pinned: !!x.pinned, createdAt: x.createdAt || Date.now(), updatedAt: x.updatedAt || x.createdAt || Date.now() });
                }
                if (Array.isArray(x.results) && x.results.length) resultsRef(chat, x.id).push(...x.results);
            });
            delete chat.extras;
            changed = true;
        });
        // 上一版续写出来的结果（备注为「续写」、没有 threadId）：并回它前面那一份，变成后续章节
        [...(db.characters || []), ...(db.groups || [])].forEach(chat => {
            const m = chat.extraResults;
            if (!m || typeof m !== 'object') return;
            Object.keys(m).forEach(id => {
                const arr = (m[id] || []).slice().sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
                let prev = null;
                arr.forEach(r => {
                    if (r.note === '续写' && !r.threadId && prev) { r.threadId = threadOf(prev); r.note = ''; changed = true; }
                    prev = r;
                });
            });
        });
        if (changed) { try { saveData(); } catch (e) { } }
    }

    // ============ UI 注入 ============
    function injectUi() {
        if (!$('extras-overlay')) {
            document.body.insertAdjacentHTML('beforeend', `
            <div id="extras-overlay" class="extras-overlay exa" aria-hidden="true">
                <section class="extras-panel" role="dialog" aria-modal="true" aria-label="番外">
                    <div class="exa-ambient" aria-hidden="true"><div class="exa-ambient-in"><i></i><i></i><i></i><b></b><b></b><b></b><b></b><b></b><b></b><b></b></div></div>
                    <header class="extras-header">
                        <button type="button" id="extras-close" aria-label="返回">‹</button>
                        <h2>番外</h2>
                        <div class="extras-header-right">
                            <button type="button" class="extras-hbtn" id="extras-settings" aria-label="设置">${ICON_GEAR}</button>
                            <button type="button" class="extras-hbtn" id="extras-filter" aria-label="筛选">${ICON_FILTER}</button>
                            <button type="button" class="extras-hbtn" id="extras-export-all" aria-label="导出">${ICON_EXPORT}</button>
                            <button type="button" class="extras-hbtn" id="extras-add" aria-label="新建">${ICON_NEW}</button>
                        </div>
                        <div id="extras-filter-menu" class="extras-menu" role="menu">
                            ${Object.keys(FILTERS).map(k => `<button type="button" data-f="${k}">${FILTERS[k]}</button>`).join('')}
                        </div>
                    </header>
                    <div class="extras-hero">
                        <div class="extras-hero-kicker"><span>EXTRA / ARCHIVE</span><i></i></div>
                        <div class="extras-hero-main">
                            <div class="extras-hero-text">
                                <div class="extras-hero-title" id="extras-hero-title">番外</div>
                                <div class="extras-hero-sub" id="extras-hero-sub"></div>
                            </div>
                            <span class="extras-hero-icon extras-stack" role="button" aria-label="翻页"><i class="sc" data-pos="2"><b></b><b></b></i><i class="sc" data-pos="1"><b></b><b></b></i><i class="sc" data-pos="0"><b></b><b></b><b></b></i></span>
                        </div>
                    </div>
                    <div class="extras-search-wrap">
                        <input type="text" id="extras-search" placeholder="搜索标题、内容或结果" autocomplete="off">
                    </div>
                    <div id="extras-list" class="extras-list"></div>
                </section>

                <!-- 全屏阅读结果（像读小说） -->
                <div id="extras-novel" class="extras-novel" data-theme="paper" aria-hidden="true">
                    <div class="nv-top">
                        <button type="button" id="nv-back" aria-label="返回">‹</button>
                        <div class="nv-top-title" id="nv-top-title"></div>
                        <button type="button" id="nv-theme" aria-label="切换主题">主题</button>
                    </div>
                    <div class="nv-scroll" id="nv-scroll">
                        <article class="nv-inner">
                            <h1 id="nv-h"></h1>
                            <div class="nv-meta" id="nv-meta"></div>
                            <div class="nv-text" id="nv-text"></div>
                            <div class="nv-end">
                                <div class="nv-end-line">— 完 —</div>
                                <div class="nv-nav" id="nv-nav-ch">
                                    <button type="button" id="nv-prev">上一章</button>
                                    <button type="button" id="nv-next">下一章</button>
                                </div>
                                <div class="nv-nav nv-nav-th" id="nv-nav-th">
                                    <button type="button" id="nv-prev-th">上一份</button>
                                    <button type="button" id="nv-next-th">下一份</button>
                                </div>
                            </div>
                        </article>
                    </div>
                    <div class="nv-bottom">
                        <span class="nv-pct" id="nv-pct">0%</span>
                        <button type="button" id="nv-font" aria-label="字体">字体</button>
                        <button type="button" id="nv-smaller" aria-label="缩小字号">A−</button>
                        <button type="button" id="nv-bigger" aria-label="放大字号">A+</button>
                        <button type="button" id="nv-continue" class="accent">续写</button>
                        <button type="button" id="nv-edit">编辑</button>
                        <button type="button" id="nv-export">导出</button>
                        <button type="button" id="nv-del" class="danger">删除</button>
                    </div>
                    <div class="nv-fontpop" id="nv-fontpop" aria-hidden="true"></div>
                </div>

                <!-- 新建 / 编辑番外 -->
                <div id="extras-editor" class="extras-sheet-mask" aria-hidden="true">
                    <div class="extras-sheet" role="dialog" aria-modal="true">
                        <div class="extras-sheet-grip"></div>
                        <h3 id="extras-editor-title">新建番外</h3>
                        <input type="text" id="extras-editor-name" maxlength="30" placeholder="标题（可不填，不填则显示第一行）" autocomplete="off">
                        <textarea id="extras-editor-content" maxlength="3000" placeholder="写下這段番外的起因或梗概……"></textarea>
                        <div class="extras-editor-count"><span id="extras-editor-count">0</span> / 3000</div>
                        <label class="exs-sw"><span>读取记忆日记<small>带上收藏的记忆日记。这条番外不需要过往经历时关掉</small></span><input type="checkbox" id="extras-editor-memory" checked><i></i></label>
                        <div class="extras-sheet-actions">
                            <button type="button" class="extras-btn ghost" id="extras-editor-cancel">取消</button>
                            <button type="button" class="extras-btn" id="extras-editor-save">保存</button>
                        </div>
                    </div>
                </div>

                <!-- 回看番外 -->
                <div id="extras-reader" class="extras-sheet-mask" aria-hidden="true">
                    <div class="extras-sheet extras-reader-sheet" role="dialog" aria-modal="true">
                        <div class="extras-sheet-grip"></div>
                        <div class="extras-reader-head">
                            <h3 id="extras-reader-title"></h3>
                            <button type="button" id="extras-reader-pin" class="extras-icon-btn" aria-label="置顶">☆</button>
                        </div>
                        <div class="extras-reader-meta" id="extras-reader-meta"></div>
                        <div class="extras-reader-scroll">
                            <div class="extras-reader-body" id="extras-reader-body"></div>
                            <div class="extras-section-title">结果 <span id="extras-result-count"></span></div>
                            <div id="extras-result-list" class="extras-result-list"></div>
                        </div>
                        <div class="extras-sheet-actions">
                            <button type="button" class="extras-btn ghost" id="extras-reader-add-result">添加结果</button>
                            <button type="button" class="extras-btn" id="extras-reader-send">在番外裡玩</button>
                        </div>
                        <div class="extras-sheet-links">
                            <button type="button" id="extras-reader-edit">编辑</button>
                            <button type="button" id="extras-reader-export">导出 TXT</button>
                            <button type="button" id="extras-reader-del" class="danger">删除</button>
                        </div>
                    </div>
                </div>

                <section id="extras-play" class="extras-play" aria-hidden="true">
                    <div class="extras-play-card" role="dialog" aria-modal="true" aria-labelledby="extras-play-title">
                        <div class="extras-play-head"><h3 id="extras-play-title">番外創作</h3><button type="button" id="extras-play-minimize" aria-label="縮小成懸浮"><svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 20 20"><path d="M0 0h20v20H0z" fill="none" /><path fill="currentColor" d="M12 3.332a.5.5 0 0 1 1 0v3.667h3.667a.5.5 0 1 1 0 1H12.5a.5.5 0 0 1-.5-.5z" /><path fill="currentColor" d="M17.146 2.146a.5.5 0 0 1 .707.707l-5 5l-.707-.707zM7 16.667V13H3.333a.5.5 0 0 1 0-1H7.5a.5.5 0 0 1 .5.5v4.167a.5.5 0 0 1-1 0" /><path fill="currentColor" d="m7.853 12.854l-5 5a.5.5 0 1 1-.707-.707l5-5z" /></svg></button></div>
                        <div id="extras-play-status" class="extras-play-status">準備生成…</div>
                        <label class="extras-play-note-label" id="extras-play-note-label" for="extras-play-note" style="display:none">結果標題</label>
                        <input type="text" id="extras-play-note" class="extras-play-note" maxlength="60" placeholder="輸入這段番外的標題" style="display:none" autocomplete="off">
                        <div id="extras-play-result" class="extras-play-result" style="display:none"></div>
                        <div class="extras-play-actions" id="extras-play-actions" style="display:none">
                            <button type="button" class="extras-btn ghost" id="extras-play-reroll">重抽一次</button>
                            <button type="button" class="extras-btn" id="extras-play-add">加入結果</button>
                        </div>
                        <div class="extras-play-foot"><button type="button" class="extras-play-close" id="extras-play-cancel">取消生成</button><button type="button" class="extras-play-close" id="extras-play-close">關閉</button></div>
                    </div>
                </section>

                <!-- 番外 API：跟随全局，或直接选择已保存的 API 预设 -->
                <div id="extras-api" class="extras-sheet-mask" aria-hidden="true">
                    <div class="extras-sheet" role="dialog" aria-modal="true">
                        <div class="extras-sheet-grip"></div>
                        <h3>番外设置</h3>
                        <div class="exs-body">
                        <div class="exapi-label">API</div>
                        <div class="exs-seg" id="exs-api-seg"></div>
                        <div class="exapi-list exs-pick" id="exapi-list" role="listbox" aria-label="番外 API" style="display:none"></div>
                        <div class="exapi-note" id="exapi-note"></div>
                        <div class="exapi-label exs-gap">世界书</div>
                        <div class="exs-seg" id="exs-world-seg"></div>
                        <div class="exapi-list exs-pick" id="exs-world-list" style="display:none"></div>
                        <div class="exapi-note" id="exs-world-note"></div>
                        <div class="exapi-label exs-gap">思维链</div>
                        <div class="exs-seg" id="exs-cot-seg"></div>
                        <div class="exapi-list exs-pick" id="exs-cot-list" style="display:none"></div>
                        <div class="exapi-note" id="exs-cot-note"></div>
                        <div class="exapi-label exs-gap">预设</div>
                        <div class="exs-seg" id="exs-preset-seg"></div>
                        <div class="exapi-list exs-pick" id="exs-preset-list" style="display:none"></div>
                        <div class="exapi-note" id="exs-preset-note"></div>
                        </div>
                        <div class="extras-sheet-actions">
                            <button type="button" class="extras-btn ghost" id="exapi-cancel">取消</button>
                            <button type="button" class="extras-btn" id="exapi-save">保存</button>
                        </div>
                    </div>
                </div>

                <!-- 續寫：給要求 → 調用 API → 存成新的一章 -->
                <div id="extras-cont" class="extras-sheet-mask" aria-hidden="true">
                    <div class="extras-sheet extras-cont-sheet" role="dialog" aria-modal="true">
                        <div class="extras-sheet-grip"></div>
                        <div class="extras-cont-head"><h3>续写</h3><button type="button" id="cont-minimize" aria-label="缩小成悬浮" title="缩小成悬浮"><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 20 20" aria-hidden="true"><path d="M0 0h20v20H0z" fill="none"/><path fill="currentColor" d="M12 3.332a.5.5 0 0 1 1 0v3.667h3.667a.5.5 0 1 1 0 1H12.5a.5.5 0 0 1-.5-.5zM17.146 2.146a.5.5 0 0 1 .707.707l-5 5l-.707-.707zM7 16.667V13H3.333a.5.5 0 0 1 0-1H7.5a.5.5 0 0 1 .5.5v4.167a.5.5 0 0 1-1 0m.853-3.813-5 5a.5.5 0 1 1-.707-.707l5-5z"/></svg></button></div>
                        <div class="extras-result-hint" id="cont-hint"></div>
                        <div class="extras-cont-scroll">
                            <label class="extras-lbl">剧情走向</label>
                            <textarea id="cont-plot" class="extras-cont-plot" maxlength="600" placeholder="例如：两人在便利店门口撞见，气氛慢慢变暧昧，结尾留一个悬念。不填就让 TA 自由发挥。"></textarea>
                            <label class="extras-lbl">字数</label>
                            <div class="extras-chips" id="cont-words-chips">
                                ${[300, 500, 800, 1200, 2000].map(n => `<button type="button" data-w="${n}">${n}</button>`).join('')}
                                <input type="number" id="cont-words" min="50" max="6000" step="50" inputmode="numeric" placeholder="自定义">
                            </div>
                            <label class="extras-lbl">补充要求 <small>（可不填：文风、视角、要避开的内容…）</small></label>
                            <input type="text" id="cont-extra" maxlength="200" placeholder="例如：第一人称，多一点心理描写" autocomplete="off">
                            <div id="cont-out-wrap" style="display:none;">
                                <label class="extras-lbl">生成结果 <small>（可以直接修改，满意再保存）</small></label>
                                <textarea id="cont-out" class="extras-cont-out"></textarea>
                            </div>
                        </div>
                        <div class="extras-sheet-actions">
                            <button type="button" class="extras-btn ghost" id="cont-cancel">取消</button>
                            <button type="button" class="extras-btn ghost" id="cont-stop" style="display:none;">取消生成</button>
                            <button type="button" class="extras-btn ghost" id="cont-gen">生成</button>
                            <button type="button" class="extras-btn" id="cont-save" style="display:none;">存为新一章</button>
                        </div>
                    </div>
                </div>

                <!-- 添加 / 编辑结果（手动填入） -->
                <div id="extras-result" class="extras-sheet-mask" aria-hidden="true">
                    <div class="extras-sheet" role="dialog" aria-modal="true">
                        <div class="extras-sheet-grip"></div>
                        <h3 id="extras-result-title">添加结果</h3>
                        <input type="text" id="extras-result-note" maxlength="30" placeholder="备注（可不填，如：第二次的效果）" autocomplete="off">
                        <textarea id="extras-result-text" placeholder="把这条番外聊出来的结果贴在这里"></textarea>
                        <div class="extras-sheet-actions">
                            <button type="button" class="extras-btn danger" id="extras-result-del">删除</button>
                            <button type="button" class="extras-btn ghost" id="extras-result-cancel">取消</button>
                            <button type="button" class="extras-btn" id="extras-result-save">保存</button>
                        </div>
                    </div>
                </div>
            </div>`);
        }

        if (!$('extras-play-float')) document.body.insertAdjacentHTML('beforeend', '<button type="button" id="extras-play-float" class="extras-play-float" data-state="writing" aria-live="polite"><svg class="extras-float-pen" viewBox="0 0 48 48" aria-hidden="true"><path class="extras-float-ink" d="M5 37c5-4 8 3 13-1s8 1 12-2"/><g class="extras-float-pencil"><path d="m22 29 3-8L36 10l7 7-11 11-8 3z"/><path d="m34 12 5 5M26 22l7 7"/></g></svg><span id="extras-play-float-label" class="extras-play-float-label">創作中</span></button>');

        const grid = document.querySelector('#chat-expansion-panel .expansion-grid');
        if (grid && !$('extras-btn')) {
            grid.insertAdjacentHTML('beforeend', `
            <div class="expansion-item" id="extras-btn">
                <div class="expansion-item-icon">${REEL_ICON}</div>
                <span class="expansion-item-name">番外</span>
            </div>`);
        }
        const btn = $('extras-btn');
        if (grid && btn && grid.lastElementChild !== btn) grid.appendChild(btn);   // 始终排在最后
    }

    // ============ 开场动画 ============
    function playIntro() {
        const ov = $('extras-overlay');
        ov.querySelector('.ex-intro')?.remove();
        clearTimeout(introTimer);
        if (window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches) return;

        const el = document.createElement('div');
        el.className = 'ex-intro';
        el.innerHTML = INTRO_HTML;
        ov.appendChild(el);

        let leaving = false;
        const leave = () => {
            if (leaving) return;
            leaving = true;
            clearTimeout(introTimer);
            el.classList.add('ex-leaving');
            const maxR = Math.hypot(innerWidth, innerHeight) * 0.75;
            const t0 = performance.now();
            const ease = (t) => (t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
            const setMask = (r) => {
                const v = `radial-gradient(circle at 50% 42%, transparent ${r}px, #000 ${r + 36}px)`;
                el.style.webkitMaskImage = v; el.style.maskImage = v;
            };
            setMask(0);
            (function frame(now) {
                if (!el.isConnected) return;
                const k = Math.min(1, (now - t0) / IRIS_MS);
                setMask(ease(k) * maxR);
                if (k < 1) requestAnimationFrame(frame); else el.remove();
            })(t0);
        };
        el.addEventListener('click', leave);
        introTimer = setTimeout(leave, INTRO_MS);
    }
    function stopIntro() {
        clearTimeout(introTimer);
        $('extras-overlay')?.querySelector('.ex-intro')?.remove();
    }

    // ============ 列表 ============
    // 灵感卡片：打开面板后依次「发牌」进场，滚动到的卡片再进场
    let dealPending = false;
    function revealCards(box) {
        const cards = [...box.querySelectorAll('.extras-card')];
        box.classList.remove('rv');
        if (!cards.length || !('IntersectionObserver' in window) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        box.classList.add('rv');
        const io = new IntersectionObserver((es) => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { threshold: .04 });
        cards.forEach(c => io.observe(c));
        setTimeout(() => { cards.forEach(c => c.classList.add('in')); io.disconnect(); }, 2500);
    }
    function shuffleStack(stack) {
        const cards = [...stack.querySelectorAll('.sc')];
        const front = cards.find(c => c.dataset.pos === '0');
        if (!front || stack.__busy) return;
        stack.__busy = true;
        cards.forEach(c => { const p = Number(c.dataset.pos); c.dataset.pos = String(p === 0 ? 2 : p - 1); });
        try {
            front.animate([{ transform: 'translate(0,0) rotate(0deg)' }, { transform: 'translate(30px,-5px) rotate(15deg)', offset: .42 }, {}], { duration: 560, easing: 'cubic-bezier(.3,.8,.3,1)' });
        } catch (e) { }
        setTimeout(() => { stack.__busy = false; }, 580);
    }
    // 主页顶部数字：每次打开面板时从 0 滚到当前值
    let heroCountPending = false;
    function countUpText(el) {
        const txt = el.textContent;
        if (!/\d/.test(txt) || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
        el.__countText = txt;
        const t0 = performance.now(), dur = 750;
        const step = (now) => {
            if (el.__countText !== txt) return;
            const k = Math.min(1, (now - t0) / dur), e = 1 - Math.pow(1 - k, 3);
            el.textContent = k < 1 ? txt.replace(/\d+/g, m => String(Math.round(Number(m) * e))) : txt;
            if (k < 1) requestAnimationFrame(step);
        };
        requestAnimationFrame(step);
    }
    function render() {
        const chat = chatEntity();
        const box = $('extras-list');
        if (!box) return;
        const all = sortedLibrary();
        const kw = keyword.trim().toLowerCase();
        const hay = (x) => [x.title, x.content, ...resultsOf(chat, x.id).map(r => (r.note || '') + '\n' + (r.text || ''))].join('\n').toLowerCase();
        let shown = all;
        if (filterMode === 'has') shown = shown.filter(x => resultsOf(chat, x.id).length);
        else if (filterMode === 'none') shown = shown.filter(x => !resultsOf(chat, x.id).length);
        if (kw) shown = shown.filter(x => hay(x).includes(kw));

        $('extras-hero-title').textContent = chatDisplayName(chat) ? `${chatDisplayName(chat)} 的番外` : '番外';
        const totalRes = all.reduce((n, x) => n + getThreads(chat, x.id).length, 0);
        $('extras-hero-sub').textContent = all.length
            ? `共 ${all.length} 条 · 这里的结果 ${totalRes} 份${filterMode !== 'all' ? ` · 筛选：${FILTERS[filterMode]}` : ''}`
            : '还没有番外';
        if (heroCountPending) { heroCountPending = false; countUpText($('extras-hero-sub')); }
        $('extras-export-all').style.visibility = all.length ? '' : 'hidden';
        $('extras-filter').classList.toggle('on', filterMode !== 'all');
        $('extras-filter-menu').querySelectorAll('button').forEach(b => b.classList.toggle('active', b.dataset.f === filterMode));

        if (!all.length) {
            box.innerHTML = `
                <div class="extras-empty">
                    <div class="extras-empty-icon">${REEL_ICON}</div>
                    <p>把想到的番外梗存在这里<br>所有聊天通用，想发的时候点一下就发出去<br>结果可以手动存下来，像小说一样回看</p>
                    <button type="button" class="extras-btn" data-act="new">写第一条</button>
                </div>`;
            return;
        }
        if (!shown.length) { box.innerHTML = `<div class="extras-empty"><p>没有符合条件的番外</p></div>`; return; }

        box.innerHTML = `<div class="extras-library-heading"><span>故事灵感</span><small>${shown.length} 条</small></div>` + shown.map((x, i) => {
            const lines = String(x.content || '').trim().split(/\r?\n/).map(line => line.trim()).filter(Boolean);
            const excerpt = (x.title ? lines : lines.slice(1)).join(' ').slice(0, 120);
            const threads = getThreads(chat, x.id).length;
            return `
            <article class="extras-card${x.pinned ? ' pinned' : ''}" data-id="${esc(x.id)}" style="--i:${Math.min(i, 12)}">
                <span class="extras-card-index">${String(i + 1).padStart(2, '0')}</span>
                <div class="extras-card-body" data-act="read">
                    <div class="extras-card-heading">${x.pinned ? '<span class="extras-pin-tag">置顶</span>' : ''}<span class="extras-card-label">${esc(cardLabel(x))}</span></div>
                    ${excerpt ? `<p class="extras-card-preview">${esc(excerpt)}${excerpt.length >= 120 ? '…' : ''}</p>` : ''}
                    <div class="extras-card-meta"><span>${fmtDate(x.updatedAt || x.createdAt)}</span><i></i><span class="exa-res${threads ? ' has' : ''}">${threads ? `${threads} 份结果` : '尚无结果'}</span></div>
                </div>
                <button type="button" class="extras-send" data-act="send" aria-label="在番外裡玩"><span>開始玩</span><b aria-hidden="true">↗</b></button>
            </article>`;
        }).join('');
        if (dealPending) { dealPending = false; revealCards(box); } else box.classList.remove('rv');
    }

    // ============ 打开 / 关闭 ============
    function openSheet(id) { syncViewport(); const m = $(id); m.classList.add('visible'); m.setAttribute('aria-hidden', 'false'); }
    function closeSheet(id) { const m = $(id); if (!m) return; m.classList.remove('visible'); m.setAttribute('aria-hidden', 'true'); syncViewportSoon(); }
    function closeFilterMenu() { $('extras-filter-menu')?.classList.remove('visible'); }

    function openPanel() {
        if (!chatEntity()) { showToast('请先进入一个聊天'); return; }
        keyword = '';
        $('extras-search').value = '';
        heroCountPending = true;
        dealPending = true;
        render();
        const ov = $('extras-overlay');
        ov.classList.add('visible');
        ov.setAttribute('aria-hidden', 'false');
        if (typeof showPanel === 'function') showPanel('none');
        if (playItemId) restorePlay(); else playIntro();
    }
    function closePanel() {
        if (playItemId) { $('extras-play')?.classList.remove('visible'); $('extras-play')?.setAttribute('aria-hidden', 'true'); updatePlayFloat(playBusy ? 'writing' : playFailed ? 'failed' : 'done'); }
        stopIntro();
        closeFilterMenu();
        closeNovel();
        ['extras-editor', 'extras-reader', 'extras-result'].forEach(closeSheet);
        const ov = $('extras-overlay');
        ov.classList.remove('visible');
        ov.setAttribute('aria-hidden', 'true');
    }

    // ============ 新建 / 编辑番外 ============
    function openEditor(id) {
        const item = id ? findItem(id) : null;
        editingId = item ? item.id : null;
        $('extras-editor-title').textContent = item ? '编辑番外' : '新建番外';
        $('extras-editor-name').value = item ? (item.title || '') : '';
        $('extras-editor-content').value = item ? (item.content || '') : '';
        $('extras-editor-memory').checked = item ? item.useMemory !== false : true;
        updateCount();
        closeSheet('extras-reader');
        openSheet('extras-editor');
        setTimeout(() => { try { $('extras-editor-content').focus(); } catch (e) { } }, 280);
    }
    function updateCount() { $('extras-editor-count').textContent = $('extras-editor-content').value.length; }

    async function saveEditor() {
        const title = $('extras-editor-name').value.trim();
        const content = $('extras-editor-content').value.replace(/\r\n/g, '\n').trim();
        if (!content) { showToast('番外内容不能为空'); return; }
        const now = Date.now();
        if (editingId) {
            const item = findItem(editingId);
            if (item) { item.title = title; item.content = content; item.useMemory = $('extras-editor-memory').checked; item.updatedAt = now; }
        } else {
            library().push({ id: newId('extra'), title, content, pinned: false, useMemory: $('extras-editor-memory').checked, createdAt: now, updatedAt: now });
        }
        await saveData();
        closeSheet('extras-editor');
        editingId = null;
        render();
        showToast('已保存');
    }

    // ============ 回看番外（含结果列表） ============
    function openReader(id) {
        const item = findItem(id);
        if (!item) return;
        readingId = id;
        fillReader(item);
        openSheet('extras-reader');
    }
    function sortedResults(chat, id) {
        return resultsOf(chat, id).slice().sort((a, b) => (a.savedAt || 0) - (b.savedAt || 0));
    }
    // 一份结果 = 一条故事线（thread）；同一份结果续写出来的内容是它的后续「章」。
    // 不同的份之间互不相干：续写、上一章/下一章都只在同一份里进行。
    function threadOf(r) { return r.threadId || r.id; }
    function getThreads(chat, id) {
        const map = new Map();
        sortedResults(chat, id).forEach(r => {
            const k = threadOf(r);
            if (!map.has(k)) map.set(k, []);
            map.get(k).push(r);
        });
        return Array.from(map.values()).sort((a, b) => (a[0].savedAt || 0) - (b[0].savedAt || 0));
    }
    function locate(chat, itemId, resultId) {
        const threads = getThreads(chat, itemId);
        const ti = threads.findIndex(t => t.some(r => r.id === resultId));
        if (ti < 0) return null;
        const th = threads[ti];
        return { threads, ti, th, ci: th.findIndex(r => r.id === resultId) };
    }
    function fillReader(item) {
        const chat = chatEntity();
        $('extras-reader-title').textContent = (item.title || '').trim() || cardLabel(item);
        $('extras-reader-pin').textContent = item.pinned ? '★' : '☆';
        $('extras-reader-pin').classList.toggle('on', !!item.pinned);
        $('extras-reader-meta').innerHTML = `<span>创建于 ${esc(fmtDateTime(item.createdAt))}</span><span>所有聊天通用</span>${item.useMemory === false ? '<span>不带记忆日记</span>' : ''}`;
        $('extras-reader-body').textContent = item.content || '';

        const threads = getThreads(chat, item.id);
        $('extras-result-count').textContent = threads.length ? `· ${threads.length}` : '';
        $('extras-result-list').innerHTML = threads.length
            ? threads.map((th, i) => `
                <div class="extras-result-row" data-rid="${esc(th[0].id)}">
                    <div class="extras-result-row-top"><strong>${esc(th[0].note || `结果 ${i + 1}`)}${th.length > 1 ? ` <em class="extras-ch-tag">${th.length} 章</em>` : ''}</strong><span>${esc(fmtDate(th[0].savedAt))}</span></div>
                    <p>${esc(th[0].text)}</p>
                </div>`).join('')
            : `<div class="extras-result-empty">还没有结果。点下面的「添加结果」手动填入，可以存多份（只属于「${esc(chatDisplayName(chat) || '这个聊天')}」）</div>`;
    }

    async function togglePin() {
        const item = findItem(readingId);
        if (!item) return;
        item.pinned = !item.pinned;
        await saveData();
        fillReader(item);
        render();
    }

    async function deleteItem() {
        const arr = library();
        const idx = arr.findIndex(x => x.id === readingId);
        if (idx < 0) return;
        const name = cardLabel(arr[idx]);
        if (!confirm(`确定删除「${name}」吗？\n所有聊天里的这条番外，以及它在各个角色那里保存的结果都会一起删除。`)) return;
        const id = arr[idx].id;
        arr.splice(idx, 1);
        [...db.characters, ...db.groups].forEach(c => { if (c.extraResults) delete c.extraResults[id]; });
        await saveData();
        closeSheet('extras-reader');
        readingId = null;
        render();
        showToast('已删除');
    }

    // 番外一鍵創作：候選結果暫存在彈窗，只有點「加入結果」才寫入角色番外結果。
    let playItemId = null;
    let playBusy = false;
    let playCandidate = '';
    let playAbortController = null;
    let playFailed = false;
    let playFloatDragged = false;
    let playFloatAnimationRun = 0;
    const PLAY_FLOAT_POS_KEY = 'extras_play_float_pos';
    function placePlayFloat(left, top) {
        const el = $('extras-play-float');
        if (!el) return;
        const rect = el.getBoundingClientRect();
        if (!Number.isFinite(left) || !Number.isFinite(top)) {
            try {
                const saved = JSON.parse(localStorage.getItem(PLAY_FLOAT_POS_KEY) || 'null');
                if (saved && Number.isFinite(saved.left) && Number.isFinite(saved.top)) ({ left, top } = saved);
            } catch (_) {}
        }
        if (!Number.isFinite(left)) left = window.innerWidth - rect.width - 18;
        if (!Number.isFinite(top)) top = Math.round(window.innerHeight * .46);
        left = Math.max(0, Math.min(left, window.innerWidth - rect.width));
        top = Math.max(0, Math.min(top, window.innerHeight - rect.height));
        el.style.left = `${left}px`;
        el.style.top = `${top}px`;
        el.style.right = 'auto';
        el.style.bottom = 'auto';
    }
    function bindPlayFloat() {
        const el = $('extras-play-float');
        if (!el || el.dataset.bound) return;
        el.dataset.bound = 'true';
        let pointer = null;
        el.addEventListener('pointerdown', e => {
            if (e.button !== undefined && e.button !== 0) return;
            const r = el.getBoundingClientRect();
            pointer = { id:e.pointerId, x:e.clientX, y:e.clientY, left:r.left, top:r.top, moved:false };
            el.setPointerCapture?.(e.pointerId);
        });
        el.addEventListener('pointermove', e => {
            if (!pointer || pointer.id !== e.pointerId) return;
            const dx = e.clientX - pointer.x, dy = e.clientY - pointer.y;
            if (!pointer.moved && Math.hypot(dx, dy) < 5) return;
            pointer.moved = true;
            playFloatDragged = true;
            placePlayFloat(pointer.left + dx, pointer.top + dy);
        });
        const endDrag = e => {
            if (!pointer || pointer.id !== e.pointerId) return;
            if (pointer.moved) {
                const r = el.getBoundingClientRect();
                localStorage.setItem(PLAY_FLOAT_POS_KEY, JSON.stringify({ left:r.left, top:r.top }));
                setTimeout(() => { playFloatDragged = false; }, 0);
            }
            pointer = null;
        };
        el.addEventListener('pointerup', endDrag);
        el.addEventListener('pointercancel', endDrag);
        el.addEventListener('click', e => {
            if (playFloatDragged) { e.preventDefault(); e.stopPropagation(); return; }
            if (el.dataset.task === 'continue') restoreContinue();
            else restorePlay();
        });
        window.addEventListener('resize', () => placePlayFloat());
    }
    function updatePlayFloat(state) {
        const el = $('extras-play-float');
        if (!el) return;
        const labels = { writing:'創作中', done:'創作已完成', failed:'創作失敗' };
        const animationRun = ++playFloatAnimationRun;
        el.classList.remove('writing-active');
        el.dataset.state = state;
        el.dataset.task = 'play';
        $('extras-play-float-label').textContent = labels[state] || labels.writing;
        el.classList.add('visible');
        placePlayFloat();
        // Mobile browsers may keep stale SVG animation state when a fixed element
        // is hidden and shown again. Re-enter the writing state on a fresh frame.
        if (state === 'writing') requestAnimationFrame(() => {
            if (animationRun !== playFloatAnimationRun || !el.classList.contains('visible') || el.dataset.state !== 'writing') return;
            void el.offsetWidth;
            el.classList.add('writing-active');
        });
    }
    function updateContinueFloat(state) {
        const el = $('extras-play-float');
        if (!el) return;
        const labels = { writing:'续写中', done:'续写完成', failed:'续写失败', cancelled:'续写已取消' };
        const animationRun = ++playFloatAnimationRun;
        el.classList.remove('writing-active');
        el.dataset.task = 'continue';
        el.dataset.state = state;
        $('extras-play-float-label').textContent = labels[state] || labels.writing;
        el.classList.add('visible');
        placePlayFloat();
        if (state === 'writing') requestAnimationFrame(() => {
            if (animationRun !== playFloatAnimationRun || !el.classList.contains('visible') || el.dataset.state !== 'writing' || el.dataset.task !== 'continue') return;
            void el.offsetWidth;
            el.classList.add('writing-active');
        });
    }
    function hidePlayFloat() {
        playFloatAnimationRun++;
        const el = $('extras-play-float');
        el?.classList.remove('visible', 'writing-active');
    }
    function friendlyPlayError(error) {
        const message = String(error?.message || error || '');
        if (/load failed|failed to fetch|networkerror|network request failed/i.test(message)) {
            return '連線失敗：目前連不上 AI 服務。請檢查網路、API 網址或代理設定，再試一次。';
        }
        return `創作失敗：${message.slice(0, 100) || '發生未知錯誤，請再試一次。'}`;
    }
    function openPlay(id) {
        const chat = chatEntity(), item = findItem(id);
        if (!chat || !item) { showToast('請先進入一個角色或群聊'); return; }
        playItemId = id;
        playCandidate = '';
        playFailed = false;
        $('extras-play-title').textContent = (item.title || '').trim() || cardLabel(item);
        $('extras-play-note').value = (item.title || '').trim() || cardLabel(item);
        $('extras-play-note-label').style.display = 'none';
        $('extras-play-note').style.display = 'none';
        $('extras-play-status').textContent = '創作中…';
        $('extras-play-result').style.display = 'none';
        $('extras-play-result').textContent = '';
        $('extras-play-actions').style.display = 'none';
        $('extras-play-close').style.display = 'none';
        $('extras-play-cancel').style.display = '';
        $('extras-play-cancel').textContent = '取消生成';
        hidePlayFloat();
        $('extras-play').classList.add('visible');
        $('extras-play').setAttribute('aria-hidden', 'false');
        generatePlayCandidate(false);
    }
    function closePlay() {
        if (playBusy) { cancelPlay(); return; }
        $('extras-play')?.classList.remove('visible');
        $('extras-play')?.setAttribute('aria-hidden', 'true');
        playItemId = null;
        playCandidate = '';
        hidePlayFloat();
    }
    function minimizePlay() {
        if (!playItemId) return;
        $('extras-play')?.classList.remove('visible');
        $('extras-play')?.setAttribute('aria-hidden', 'true');
        updatePlayFloat(playBusy ? 'writing' : playFailed ? 'failed' : 'done');
    }
    function restorePlay() {
        if (!playItemId) return;
        hidePlayFloat();
        const ov = $('extras-overlay');
        if (!ov.classList.contains('visible')) {
            ov.classList.add('visible');
            ov.setAttribute('aria-hidden', 'false');
        }
        $('extras-play').classList.add('visible');
        $('extras-play').setAttribute('aria-hidden', 'false');
    }
    function restoreContinue() {
        const target = contNovelRef || novel;
        if (!target) return;
        if (contChatId && (currentChatId !== contChatId || currentChatType !== contChatType)) {
            showToast('请先切回开始续写的角色或群聊，再打开续写');
            return;
        }
        const chat = chatEntity();
        if (!chat || !findItem(target.itemId) || !locate(chat, target.itemId, target.resultId)) {
            showToast('找不到这段番外，请回到原角色或群聊后再试');
            return;
        }
        const ov = $('extras-overlay');
        if (!ov.classList.contains('visible')) {
            ov.classList.add('visible');
            ov.setAttribute('aria-hidden', 'false');
        }
        if (!novel || novel.itemId !== target.itemId || novel.resultId !== target.resultId) {
            openNovel(target.itemId, target.resultId);
        }
        if (!novel) return;
        openSheet('extras-cont');
        hidePlayFloat();
    }
    function minimizeContinue() {
        if (!novel) return;
        closeSheet('extras-cont');
        updateContinueFloat(contBusy ? 'writing' : contFailed ? 'failed' : 'done');
    }
    function cancelPlay() {
        if (!playBusy) { closePlay(); return; }
        $('extras-play-status').textContent = '正在取消生成…';
        $('extras-play-cancel').disabled = true;
        playAbortController?.abort();
    }
    function extrasApiConfig(chat) {
        const choice = db.extrasApi || {};
        let config = { ...(db.apiSettings || {}) };
        if (chat?.exclusiveApiEnabled && chat?.exclusiveApiPreset) {
            const characterPreset = (db.apiPresets || []).find(p => p?.name === chat.exclusiveApiPreset && p.data);
            if (characterPreset) config = mergeApiPreset(config, characterPreset.data);
        }
        if (choice.mode === 'preset' && choice.presetId) {
            const preset = (db.apiPresets || []).find(p => p && (p.id === choice.presetId || p.name === choice.presetId));
            if (preset?.data) return mergeApiPreset(config, preset.data);
        }
        // 兼容旧版「番外独立 API」設定，使用者改選其他項目後即改存 API 預設。
        if (choice.mode === 'custom' && choice.url && choice.key && choice.model) {
            return { ...config, provider: choice.provider || config.provider || 'newapi', url: choice.url, key: choice.key, model: choice.model };
        }
        return config;
    }
    function mergeApiPreset(base, data) {
        return { ...base, provider: data.provider || base.provider || 'newapi', url: data.apiUrl || base.url || '', key: data.apiKey || base.key || '', model: data.model || base.model || '', temperatureEnabled: data.temperatureEnabled ?? base.temperatureEnabled, temperature: data.temperature ?? base.temperature };
    }

    // ============ 设置：API ============
    let exapiChoice = 'global', exapiMode = 'follow';
    function exapiRenderChoices() {
        const list = $('exapi-list');
        const choices = [];
        (Array.isArray(db.apiPresets) ? db.apiPresets : []).forEach((preset, index) => {
            if (!preset || !preset.data) return;
            choices.push({ id: String(preset.id || preset.name || index), label: preset.name || `API 预设 ${index + 1}`, detail: preset.data.model || '已保存的 API 预设' });
        });
        const old = db.extrasApi || {};
        if (old.mode === 'custom' && old.url && old.key && old.model) choices.push({ id: 'legacy-custom', label: '已保存的番外 API', detail: old.model });
        if (exapiMode === 'custom' && !choices.some(item => item.id === exapiChoice)) exapiChoice = '';
        $('exs-api-seg').innerHTML = [['follow', '跟随全局'], ['custom', '自选']].map(([v, l]) => `<button type="button" class="${exapiMode === v ? 'on' : ''}" data-exs="api:${v}">${l}</button>`).join('');
        list.style.display = exapiMode === 'custom' ? '' : 'none';
        list.innerHTML = choices.map(item => `<button type="button" class="exapi-choice${item.id === exapiChoice ? ' on' : ''}" role="option" aria-selected="${item.id === exapiChoice}" data-api-choice="${esc(item.id)}"><span class="exapi-choice-copy"><b>${esc(item.label)}</b><small>${esc(item.detail)}</small></span><i>${item.id === exapiChoice ? '✓' : ''}</i></button>`).join('');
        $('exapi-note').textContent = exapiMode === 'follow' ? '没有番外专属 API 时，先用角色专属 API，再用全局默认。' : (choices.length ? (exapiChoice ? '番外统一用这个 API。API 预设可在「API 设置」中管理。' : '请选一个 API 预设。') : '还没有 API 预设；先到「API 设置」保存预设，就能在这里选用。');
    }
    // ============ 设置：世界书 / 思维链（番外统一，生成剧情和续写都用） ============
    const POS_LABEL = { limit_break: '破限', before: '前置', after: '后置', guidelines: '准则' };
    let exsWorld = { mode: 'follow', ids: [] }, exsCot = { mode: 'follow', presetId: '' }, exsPreset = { mode: 'none', presetId: '' };
    function promptCfg() {
        const p = (db.extrasApi && db.extrasApi.prompt) || {};
        return {
            world: Object.assign({ mode: 'follow', ids: [] }, p.world || {}),
            cot: Object.assign({ mode: 'follow', presetId: '' }, p.cot || {}),
            preset: Object.assign({ mode: 'none', presetId: '' }, p.preset || {})
        };
    }
    function wbEntries() {
        const all = Array.isArray(db.worldBooks) ? db.worldBooks : [];
        const byId = new Map(all.map(x => [x.id, x]));
        const pathOf = (x) => { const names = []; let cur = x && byId.get(x.parentId), guard = 0; while (cur && guard++ < 8) { names.unshift(cur.name); cur = byId.get(cur.parentId); } return names.join(' / '); };
        return all.filter(x => x && x.type !== 'folder' && (x.content || x.name)).map(x => ({ id: x.id, name: x.name || '未命名', folder: pathOf(x), pos: x.position || 'before' }))
            .sort((a, b) => (a.folder || '').localeCompare(b.folder || '', 'zh') || a.name.localeCompare(b.name, 'zh'));
    }
    // 世界书：保持原本的文件夹结构，文件夹可展开/收起，也可整个文件夹一次选完
    const exsOpenFolders = new Set();
    function wbModel() {
        const all = (Array.isArray(db.worldBooks) ? db.worldBooks : []).filter(Boolean);
        const folders = all.filter(x => x.type === 'folder'), fids = new Set(folders.map(f => f.id));
        const entries = all.filter(x => x.type !== 'folder' && (x.content || x.name));
        const parentOf = x => (x.parentId && fids.has(x.parentId)) ? x.parentId : '';
        const subFolders = pid => folders.filter(f => parentOf(f) === pid).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh'));
        const entriesIn = pid => entries.filter(e => parentOf(e) === pid).sort((a, b) => (a.name || '').localeCompare(b.name || '', 'zh'));
        const allUnder = pid => entriesIn(pid).concat(...subFolders(pid).map(f => allUnder(f.id)));
        return { folders, entries, parentOf, subFolders, entriesIn, allUnder };
    }
    function wbOpenSelected() {
        const m = wbModel(), byId = new Map(m.folders.map(f => [f.id, f]));
        exsWorld.ids.forEach(id => { const e = m.entries.find(x => x.id === id); let pid = e && m.parentOf(e), g = 0; while (pid && g++ < 10) { exsOpenFolders.add(pid); pid = m.parentOf(byId.get(pid) || {}); } });
    }
    function wbTreeHtml() {
        const m = wbModel();
        if (!m.entries.length) return '<div class="exapi-note">世界书里还没有条目。</div>';
        const entryRow = (e, depth) => { const on = exsWorld.ids.includes(e.id); return `<button type="button" class="exapi-choice${on ? ' on' : ''}" style="padding-left:${12 + depth * 16}px" data-exw="${esc(e.id)}"><span class="exapi-choice-copy"><b>${esc(e.name || '未命名')}</b><small>${esc(POS_LABEL[e.position || 'before'] || e.position)}</small></span><i>${on ? '✓' : ''}</i></button>`; };
        const walk = (pid, depth) => {
            let out = '';
            m.subFolders(pid).forEach(f => {
                const inside = m.allUnder(f.id); if (!inside.length) return;
                const picked = inside.filter(e => exsWorld.ids.includes(e.id)).length, open = exsOpenFolders.has(f.id);
                out += `<div class="exwb-folder" style="padding-left:${6 + depth * 16}px"><button type="button" class="exwb-fhead" data-exf="${esc(f.id)}"><i class="exwb-chev${open ? ' open' : ''}">›</i><b>${esc(f.name || '文件夹')}</b><small>${picked} / ${inside.length}</small></button><button type="button" class="exwb-all" data-exfa="${esc(f.id)}">${picked === inside.length ? '清空' : '全选'}</button></div>`;
                if (open) out += walk(f.id, depth + 1);
            });
            m.entriesIn(pid).forEach(e => { out += entryRow(e, depth); });
            return out;
        };
        return walk('', 0);
    }
    function exsRender() {
        const seg = (id, key, cur, items) => { $(id).innerHTML = items.map(([v, l]) => `<button type="button" class="${cur === v ? 'on' : ''}" data-exs="${key}:${v}">${l}</button>`).join(''); };
        seg('exs-world-seg', 'world', exsWorld.mode, [['follow', '跟随角色'], ['custom', '自选'], ['none', '不使用']]);
        seg('exs-cot-seg', 'cot', exsCot.mode, [['follow', '跟随全局'], ['preset', '指定'], ['none', '不使用']]);
        seg('exs-preset-seg', 'preset', exsPreset.mode, [['none', '不使用'], ['preset', '指定']]);
        const pl = $('exs-preset-list'), tpList = window.TavernPresets ? window.TavernPresets.list() : [];
        pl.style.display = exsPreset.mode === 'preset' ? '' : 'none';
        if (exsPreset.mode === 'preset') pl.innerHTML = tpList.length ? tpList.map(pz => `<button type="button" class="exapi-choice${exsPreset.presetId === pz.id ? ' on' : ''}" data-exp="${esc(pz.id)}"><span class="exapi-choice-copy"><b>${esc(pz.name)}</b><small>${pz.enabled} / ${pz.total} 条已开启</small></span><i>${exsPreset.presetId === pz.id ? '✓' : ''}</i></button>`).join('') : (window.TavernPresets && window.TavernPresets.locked && window.TavernPresets.locked() ? '<div class="exapi-note">🔒 预设需要先通过 SillyTavern 玩家认证才能使用，请到「更多 › 预设」认证。</div>' : '<div class="exapi-note">还没有预设，请先到「更多 › 预设」导入。</div>');
        $('exs-preset-note').textContent = exsPreset.mode === 'preset' ? (exsPreset.presetId ? '所有番外（生成剧情和续写）统一带上这个预设里已开启的条目。条目在「更多 › 预设」里编辑。' : '请选一个预设。') : '番外不带预设。';
        const wl = $('exs-world-list'), cl = $('exs-cot-list');
        wl.style.display = exsWorld.mode === 'custom' ? '' : 'none';
        cl.style.display = exsCot.mode === 'preset' ? '' : 'none';
        if (exsWorld.mode === 'custom') {
            wl.innerHTML = wbTreeHtml();
        }
        if (exsCot.mode === 'preset') {
            const list = Array.isArray(db.cotPresets) ? db.cotPresets : [];
            cl.innerHTML = list.length ? list.map(pz => { const on = exsCot.presetId === pz.id; return `<button type="button" class="exapi-choice${on ? ' on' : ''}" data-exc="${esc(pz.id)}"><span class="exapi-choice-copy"><b>${esc(pz.name || pz.id)}</b><small>${(pz.items || []).filter(i => i.enabled).length} 项已启用</small></span><i>${on ? '✓' : ''}</i></button>`; }).join('') : '<div class="exapi-note">还没有思维链预设。</div>';
        }
        $('exs-world-note').textContent = exsWorld.mode === 'follow' ? '用这个角色（群聊）绑定的世界书，四种位置的条目都会带上。' : exsWorld.mode === 'custom' ? `已选 ${exsWorld.ids.length} 条，所有番外统一使用，四种位置的条目都会带上。` : '番外里不带任何世界书。';
        $('exs-cot-note').textContent = exsCot.mode === 'follow' ? '全局思维链开着时，用角色专属的那组，没有就用全局选中的那组；全局关着就不带。' : exsCot.mode === 'preset' ? (exsCot.presetId ? '所有番外统一用这一组，不看全局开关。' : '请选一组思维链。') : '番外里不带思维链。';
    }
    function openExapi() {
        const x = db.extrasApi || {};
        exapiChoice = x.mode === 'preset' ? String(x.presetId || '') : (x.mode === 'custom' ? 'legacy-custom' : 'global');
        exapiMode = exapiChoice === 'global' ? 'follow' : 'custom';
        const pc = promptCfg();
        exsWorld = { mode: pc.world.mode, ids: Array.isArray(pc.world.ids) ? pc.world.ids.slice() : [] };
        exsCot = { mode: pc.cot.mode, presetId: pc.cot.presetId || '' };
        exsPreset = { mode: pc.preset.mode === 'preset' ? 'preset' : 'none', presetId: pc.preset.presetId || '' };
        exsOpenFolders.clear(); wbOpenSelected();
        exapiRenderChoices();
        exsRender();
        openSheet('extras-api');
    }
    async function saveExapi() {
        if (exapiMode === 'custom' && !exapiChoice) { showToast('请先选一个 API 预设，或改成跟随全局'); return; }
        if (exsCot.mode === 'preset' && !exsCot.presetId) { showToast('请先选一组思维链，或改成其他选项'); return; }
        if (exsPreset.mode === 'preset' && !exsPreset.presetId) { showToast('请先选一个预设，或改成不使用'); return; }
        if (exapiChoice === 'legacy-custom') db.extrasApi = db.extrasApi || {};
        else if (exapiChoice === 'global') db.extrasApi = { mode: 'global' };
        else db.extrasApi = { mode: 'preset', presetId: exapiChoice };
        db.extrasApi.prompt = { world: { mode: exsWorld.mode, ids: exsWorld.ids.slice() }, cot: { mode: exsCot.mode, presetId: exsCot.presetId }, preset: { mode: exsPreset.mode, presetId: exsPreset.presetId } };
        try { await saveData(); } catch (e) { }
        closeSheet('extras-api');
        showToast('已保存番外设置');
    }
    function onExsClick(e) {
        const sg = e.target.closest('[data-exs]');
        if (sg) { const [k, v] = sg.dataset.exs.split(':'); if (k === 'api') { exapiMode = v; exapiChoice = v === 'follow' ? 'global' : (exapiChoice === 'global' ? '' : exapiChoice); exapiRenderChoices(); return; } if (k === 'world') exsWorld.mode = v; else if (k === 'preset') exsPreset.mode = v; else exsCot.mode = v; exsRender(); return; }
        const w = e.target.closest('[data-exw]');
        if (w) { const id = w.dataset.exw, i = exsWorld.ids.indexOf(id); if (i >= 0) exsWorld.ids.splice(i, 1); else exsWorld.ids.push(id); exsRender(); return; }
        const fa = e.target.closest('[data-exfa]');
        if (fa) { const ids = wbModel().allUnder(fa.dataset.exfa).map(x => x.id), all = ids.every(id => exsWorld.ids.includes(id)); exsWorld.ids = exsWorld.ids.filter(id => !ids.includes(id)); if (!all) exsWorld.ids.push(...ids); exsRender(); return; }
        const fh = e.target.closest('[data-exf]');
        if (fh) { const id = fh.dataset.exf; if (exsOpenFolders.has(id)) exsOpenFolders.delete(id); else exsOpenFolders.add(id); exsRender(); return; }
        const pp = e.target.closest('[data-exp]');
        if (pp) { exsPreset.presetId = pp.dataset.exp; exsRender(); return; }
        const c = e.target.closest('[data-exc]');
        if (c) { exsCot.presetId = c.dataset.exc; exsRender(); }
    }

    // ============ 番外的上下文：只带人设、世界书、记忆，不带线上聊天的格式规则 ============
    function worldBlocks(chat) {
        const cfg = promptCfg().world;
        const ids = cfg.mode === 'none' ? [] : (cfg.mode === 'custom' ? (cfg.ids || []) : (chat.worldBookIds || []));
        const books = ids.map(id => (db.worldBooks || []).find(wb => wb && wb.id === id && wb.type !== 'folder')).filter(Boolean);
        const pick = (pos) => books.filter(wb => (wb.position || 'before') === pos).sort((a, b) => (a.depth || 100) - (b.depth || 100)).map(wb => wb.content).filter(Boolean).join('\n');
        return { limit: pick('limit_break'), before: pick('before'), after: pick('after'), guide: pick('guidelines') };
    }
    function buildExtrasContext(chat, item) {
        const w = worldBlocks(chat), out = [];
        const useMemory = !item || item.useMemory !== false;
        const journals = !useMemory ? '' : (chat.memoryJournals || []).filter(j => j && j.isFavorited).map(j => `标题：${j.title}\n内容：${j.content}`).join('\n\n---\n\n');
        if (w.limit) out.push(w.limit);
        if (w.before) out.push(w.before);
        if (currentChatType === 'private') {
            out.push(`【角色】\n名字：${chat.realName || chat.remarkName || ''}\n设定：${chat.persona || '无'}${w.after ? '\n' + w.after : ''}`);
            out.push(`【我】\n名字：${chat.myName || '我'}\n设定：${chat.myPersona || '无'}`);
        } else {
            const members = (chat.members || []).map(m => `- ${m.groupNickname || m.realName || ''}：${m.persona || '无特定人设'}`).join('\n');
            out.push(`【群聊】${chat.name || ''}\n成员：\n${members || '（无）'}${w.after ? '\n' + w.after : ''}`);
            out.push(`【我】\n名字：${(chat.me && chat.me.nickname) || '我'}\n设定：${(chat.me && chat.me.persona) || '无'}`);
        }
        if (journals) out.push(`【往事背景】\n${journals}`);
        if (w.guide) out.push(w.guide);
        return out.join('\n\n');
    }
    // 预设：非插入深度的条目放在开头的 system 之后，带插入深度的条目插到对话末尾往前 N 条
    function applyExtrasPreset(messages, chat) {
        const cfg = promptCfg().preset;
        if (!cfg || cfg.mode !== 'preset' || !cfg.presetId || !window.TavernPresets) return messages;
        const list = window.TavernPresets.messages(cfg.presetId, chat);
        if (!list.length) return messages;
        let head = 0; while (head < messages.length && messages[head].role === 'system') head++;
        messages.splice(head, 0, ...list.filter(p => p.depth == null).map(({ role, content }) => ({ role, content })));
        const floor = head + list.filter(p => p.depth == null).length;
        list.filter(p => p.depth != null).forEach(p => messages.splice(Math.max(floor, messages.length - p.depth), 0, { role: p.role, content: p.content }));
        return messages;
    }
    // 去掉模型输出里的思考过程（预设的思维链、<thinking> 等），只留剧情正文
    const THINK_TAGS = 'think|thinking|thought|thoughts|analysis|reasoning|cot|scratchpad|reflection|planning|inner_monologue|思考|思考过程|思维链|推理';
    async function extrasAiText(apiConfig, requestBody, headers, endpoint, signal, chat) {
        const A = window.UwUBackendAdapter;
        if (A && A.fetchAIText) {
            const bg = await A.fetchAIText({ requestBody, aiConfig: apiConfig, kind: 'extra', chatId: '', chatType: 'private',
                chatName: chat ? (chat.remarkName || chat.realName || chat.name || '') : '', signal });
            if (bg) { if (A.ackAIJob) A.ackAIJob(bg.jobId); return bg.text; }
        }
        return fetchAiResponse(apiConfig, requestBody, headers, endpoint, false, signal);
    }
    function stripThinking(raw) {
        let t = String(raw ?? '');
        t = t.replace(new RegExp(`<(${THINK_TAGS})(?=[\\s>/])[^>]*>[\\s\\S]*?</\\1\\s*>`, 'gi'), '');
        const closeRe = new RegExp(`</(?:${THINK_TAGS})\\s*>`, 'gi');
        let last = -1, m;
        while ((m = closeRe.exec(t))) last = m.index + m[0].length;
        if (last >= 0) t = t.slice(last);                       // 只剩结束标签：开头的标签被预填吃掉了，它之前的全是思考
        t = t.replace(new RegExp(`<(?:${THINK_TAGS})(?=[\\s>/])[^>]*>[\\s\\S]*$`, 'i'), '');   // 只有开始标签：之后都是思考
        t = t.replace(/<details\b[^>]*>[\s\S]*?<\/details\s*>/gi, blk => /think|思考|思维|推理|reason/i.test(blk) ? '' : blk);
        t = t.replace(/<!--[\s\S]*?-->/g, '').replace(/<水印[^>]*>[\s\S]*?<\/水印\s*>/g, '').replace(/<\/?丢失文稿修复\s*>/g, '').replace(/\[incipere\]/gi, '');
        return t.trim();
    }
    function extrasCotText(chat) {
        const cfg = promptCfg().cot;
        if (cfg.mode === 'none') return '';
        let preset = null;
        if (cfg.mode === 'preset') preset = (db.cotPresets || []).find(x => x.id === cfg.presetId);
        else if (db.cotSettings && db.cotSettings.enabled) {
            const activeId = chat.exclusiveCotPreset || db.cotSettings.activePresetId || 'default';
            preset = (db.cotPresets || []).find(x => x.id === activeId);
        }
        return preset ? (preset.items || []).filter(i => i.enabled).map(i => i.content).filter(Boolean).join('\n\n') : '';
    }
    function extrasRequestApiConfig(chat) {
        return extrasApiConfig(chat);
    }
    async function generatePlayCandidate(reroll) {
        if (playBusy || !playItemId) return;
        const chat = chatEntity(), item = findItem(playItemId);
        if (!chat || !item) return;
        const apiConfig = extrasRequestApiConfig(chat);
        if (!apiConfig.url || !apiConfig.model || !apiConfig.key) {
            $('extras-play-status').textContent = 'API 設定不完整，請先到 API 設定裡確認。';
            $('extras-play-cancel').style.display = 'none';
            $('extras-play-close').style.display = '';
            return;
        }
        playBusy = true;
        playFailed = false;
        $('extras-play-status').textContent = reroll ? '重新創作中…' : '創作中…';
        $('extras-play-actions').style.display = 'none';
        $('extras-play-cancel').disabled = false;
        $('extras-play-cancel').style.display = '';
        $('extras-play-close').style.display = 'none';
        playAbortController = new AbortController();
        try {
            let system = buildExtrasContext(chat, item);
            system += `\n\n【番外創作】請根據以下番外起因，在目前角色／群聊人設與世界觀下，直接創作一段完整、可閱讀、適合繼續玩的劇情。只輸出劇情正文，不要解釋或重述規則。這是獨立番外，不會進入一般聊天。\n【起因】\n${item.content || ''}`;
            const messages = [{ role: 'system', content: system }];
            const cotText = extrasCotText(chat);
            if (cotText) messages.push({ role: 'system', content: cotText });
            if (reroll && playCandidate) messages.push({ role: 'user', content: `請為同一個番外起因重新創作一個明顯不同的版本，避免重複以下版本的情節與措辭：\n${playCandidate.slice(0, 4000)}` });
            else messages.push({ role: 'user', content: '現在開始創作番外劇情。' });
            applyExtrasPreset(messages, chat);
            const { requestBody, endpoint, headers } = buildChatApiRequest(apiConfig, messages, { temperature: apiConfig.temperatureEnabled && apiConfig.temperature !== undefined ? apiConfig.temperature : 1 });
            // 番外不会当成聊天消息：开了 Cloudflare 后台时，用 kind:'extra' 的任务生成（Worker 只保存结果并通知，不写入未读聊天）。
            const answerText = await extrasAiText(apiConfig, requestBody, headers, endpoint, playAbortController.signal, chat);
            const answer = stripThinking(answerText);
            if (!answer) throw new Error('沒有生成出內容');
            playCandidate = answer;
            $('extras-play-result').textContent = answer;
            $('extras-play-result').style.display = '';
            $('extras-play-note-label').style.display = '';
            $('extras-play-note').style.display = '';
            $('extras-play-status').textContent = '完成了，要把這個版本加入結果，還是再抽一次？';
            $('extras-play-actions').style.display = 'flex';
            $('extras-play-cancel').style.display = 'none';
            $('extras-play-close').style.display = '';
            if (!$('extras-overlay').classList.contains('visible')) { updatePlayFloat('done'); showToast('番外創作完成，點擊懸浮提示查看'); }
        } catch (e) {
            if (e?.name === 'AbortError') {
                playBusy = false; playAbortController = null;
                $('extras-play-cancel').disabled = false;
                closePlay(); showToast('已取消番外生成'); return;
            }
            console.warn('[extras] create failed', e);
            playFailed = true;
            $('extras-play-status').textContent = friendlyPlayError(e);
            $('extras-play-cancel').style.display = 'none';
            $('extras-play-close').style.display = '';
            if (!$('extras-overlay').classList.contains('visible')) { updatePlayFloat('failed'); showToast('番外創作失敗，點擊懸浮提示查看'); }
        } finally {
            playBusy = false;
            playAbortController = null;
            $('extras-play-cancel').disabled = false;
        }
    }
    async function addPlayResult() {
        if (!playItemId || !playCandidate || playBusy) return;
        const chat = chatEntity(), item = findItem(playItemId);
        if (!chat || !item) return;
        const note = $('extras-play-note').value.trim() || '番外創作';
        resultsRef(chat, item.id).push({ id: newId('res'), note, text: playCandidate, savedAt: Date.now() });
        await saveData();
        closePlay();
        fillReader(item);
        render();
        showToast('已加入番外結果');
    }

    // ============ 结果：手动添加 / 编辑 ============
    function openResultEditor(itemId, resultId) {
        const chat = chatEntity();
        const item = findItem(itemId);
        if (!chat || !item) return;
        resultEditing = { itemId, resultId: resultId || null };
        const r = resultId ? resultsOf(chat, itemId).find(x => x.id === resultId) : null;
        $('extras-result-title').textContent = r ? '编辑结果' : '添加结果';
        $('extras-result-del').style.display = r ? '' : 'none';
        $('extras-result-note').value = r ? (r.note || '') : '';
        $('extras-result-text').value = r ? (r.text || '') : '';
        openSheet('extras-result');
        if (!r) setTimeout(() => { try { $('extras-result-text').focus(); } catch (e) { } }, 280);
    }

    async function saveResult() {
        if (!resultEditing) return;
        const chat = chatEntity();
        if (!chat) return;
        const text = $('extras-result-text').value.replace(/\r\n/g, '\n').trim();
        const note = $('extras-result-note').value.trim();
        if (!text) { showToast('结果内容不能为空'); return; }
        const arr = resultsRef(chat, resultEditing.itemId);
        let savedId = resultEditing.resultId;
        if (savedId) {
            const r = arr.find(x => x.id === savedId);
            if (r) { r.text = text; r.note = note; }
        } else {
            savedId = newId('res');
            arr.push({ id: savedId, note, text, savedAt: Date.now() });
        }
        await saveData();
        closeSheet('extras-result');
        const itemId = resultEditing.itemId;
        resultEditing = null;
        const item = findItem(itemId);
        if (item) fillReader(item);
        if (novel && novel.itemId === itemId) { novel.resultId = savedId; fillNovel(); }
        render();
        showToast('已保存');
    }

    async function deleteResult(itemId, resultId) {
        const chat = chatEntity();
        if (!chat || !resultId) return false;
        if (!confirm('确定删除这份结果吗？')) return false;
        chat.extraResults[itemId] = resultsOf(chat, itemId).filter(x => x.id !== resultId);
        await saveData();
        const item = findItem(itemId);
        if (item) fillReader(item);
        render();
        return true;
    }

    // ============ 全屏阅读（像读小说） ============
    function novelPrefs() {
        return { size: Math.min(28, Math.max(14, parseInt(lsGet('extras_nv_size', '18'), 10) || 18)), theme: NOVEL_THEMES.includes(lsGet('extras_nv_theme', 'ins')) ? lsGet('extras_nv_theme', 'ins') : 'paper' };
    }
    // ===== 阅读字体：和全局共用同一批字体预设（db.fontPresets），这里选了就优先于全局，只作用于阅读正文 =====
    const nvFontLoaded = new Set();
    function nvHash(str) { let h = 5381; for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) | 0; return Math.abs(h); }
    function nvFontStack() {
        const name = lsGet('extras_nv_font', '');
        if (!name) return '';   // 跟随全局
        const p = (db.fontPresets || []).find(x => x.name === name);
        if (!p) return '';
        const tail = "var(--font-family, -apple-system, 'PingFang SC', 'Microsoft YaHei', sans-serif)";
        if (p.isCustom && p.fontFamily) {
            if (!nvFontLoaded.has(p.id) && typeof injectCustomFont === 'function') {
                nvFontLoaded.add(p.id);
                Promise.resolve(injectCustomFont(p)).then(() => applyNovelPrefs()).catch(() => { });
            }
            return `'${String(p.fontFamily).replace(/'/g, '')}', ${tail}`;
        }
        if (p.url) {
            const fam = 'NvFont_' + nvHash(String(p.url)).toString(36);
            if (!nvFontLoaded.has(fam)) {
                nvFontLoaded.add(fam);
                let st = $('nv-font-style');
                if (!st) { st = document.createElement('style'); st.id = 'nv-font-style'; document.head.appendChild(st); }
                st.textContent += `@font-face{font-family:'${fam}';src:url('${String(p.url).replace(/'/g, '%27')}');font-display:swap;}\n`;
                try { new FontFace(fam, `url("${String(p.url).replace(/"/g, '%22')}")`).load().then(f => { document.fonts.add(f); applyNovelPrefs(); }).catch(() => { }); } catch (e) { }
            }
            return `'${fam}', ${tail}`;
        }
        return '';
    }
    function renderFontPop() {
        const pop = $('nv-fontpop');
        if (!pop) return;
        const cur = lsGet('extras_nv_font', '');
        const list = (Array.isArray(db.fontPresets) ? db.fontPresets : []);
        const row = (name, label) => `<button type="button" class="nv-fp-item${cur === name ? ' on' : ''}" data-font="${esc(name)}"><span>${esc(label)}</span><i>${cur === name ? '✓' : ''}</i></button>`;
        pop.innerHTML = `<div class="nv-fp-title">阅读字体</div>`
            + `<div class="nv-fp-list">${row('', '跟随全局')}${list.map(p => row(p.name, p.name)).join('')}</div>`
            + (list.length ? '' : '<div class="nv-fp-tip">还没有字体预设，先到「自定义」里添加</div>')
            + '<div class="nv-fp-tip">选了之后优先于全局字体，只作用于阅读正文</div>';
    }
    function toggleFontPop(force) {
        const pop = $('nv-fontpop');
        if (!pop) return;
        const show = typeof force === 'boolean' ? force : !pop.classList.contains('visible');
        if (show) renderFontPop();
        pop.classList.toggle('visible', show);
        pop.setAttribute('aria-hidden', show ? 'false' : 'true');
    }
    function applyNovelPrefs() {
        const pf = novelPrefs();
        const el = $('extras-novel');
        el.dataset.theme = pf.theme;
        el.style.setProperty('--nv-size', pf.size + 'px');
        const ff = nvFontStack();
        if (ff) { el.style.setProperty('--nv-font', ff); el.dataset.nvfont = '1'; } else { el.style.removeProperty('--nv-font'); delete el.dataset.nvfont; }
    }
    function openNovel(itemId, resultId) {
        novel = { itemId, resultId };
        applyNovelPrefs();
        const el = $('extras-novel');
        el.classList.remove('bars-hidden');
        el.classList.add('visible');
        el.setAttribute('aria-hidden', 'false');
        fillNovel(true);
    }
    function closeNovel() {
        const el = $('extras-novel');
        if (!el) return;
        toggleFontPop(false);
        el.classList.remove('visible');
        el.setAttribute('aria-hidden', 'true');
        novel = null;
    }
    // 把一行文字里的「对话 / 内心想法」标出来，给样式用；段落本身保持原样，不拆开。
    const NV_QUOTE = /(“[^”\n]*”|「[^」\n]*」|『[^』\n]*』|"[^"\n]+"|（[^）\n]*）)/g;
    function novelLine(line) {
        const t = line.trim();
        const isQuote = (seg) => seg.length > 1 && /^[“「『"]/.test(seg.charAt(0)) && /[”」』"]$/.test(seg);
        const html = t.split(NV_QUOTE).map(seg => {
            if (!seg) return '';
            if (isQuote(seg)) {
                return `<span class="q"><i class="qm">${esc(seg.charAt(0))}</i>${esc(seg.slice(1, -1))}<i class="qm">${esc(seg.charAt(seg.length - 1))}</i></span>`;
            }
            if (seg.charAt(0) === '（' && seg.length > 1 && seg.charAt(seg.length - 1) === '）') return `<span class="th">${esc(seg)}</span>`;
            return esc(seg);
        }).join('');
        return `<p>${html}</p>`;
    }
    function fillNovel(toTop) {
        if (!novel) return;
        const chat = chatEntity();
        const item = findItem(novel.itemId);
        const loc = item && locate(chat, novel.itemId, novel.resultId);
        if (!loc) { closeNovel(); return; }
        const { threads, ti, th, ci } = loc;
        const r = th[ci];
        const title = (item.title || '').trim() || cardLabel(item);
        const name = th[0].note || `结果 ${ti + 1}`;
        $('nv-top-title').textContent = title;
        $('nv-h').textContent = th.length > 1 ? `${name} · 第 ${ci + 1} 章` : name;
        const bits = [title, fmtDateTime(r.savedAt)];
        if (th.length > 1) bits.push(`第 ${ci + 1} / ${th.length} 章`);
        if (threads.length > 1) bits.push(`第 ${ti + 1} / ${threads.length} 份`);
        $('nv-meta').textContent = bits.join(' · ');
        $('nv-text').innerHTML = String(r.text || '').split('\n').map(l => l.trim() ? novelLine(l) : '<p class="gap"></p>').join('');
        // 同一份里有多章才显示「上一章 / 下一章」；有多份才显示「上一份 / 下一份」
        $('nv-nav-ch').style.display = th.length > 1 ? '' : 'none';
        $('nv-nav-th').style.display = threads.length > 1 ? '' : 'none';
        $('nv-prev').disabled = ci === 0;
        $('nv-next').disabled = ci === th.length - 1;
        $('nv-prev-th').disabled = ti === 0;
        $('nv-next-th').disabled = ti === threads.length - 1;
        $('extras-novel').classList.toggle('has-nav', th.length > 1 || threads.length > 1);
        if (toTop) { $('nv-scroll').scrollTop = 0; updatePct(); }
    }
    function updatePct() {
        const sc = $('nv-scroll');
        const max = sc.scrollHeight - sc.clientHeight;
        const pct = max <= 0 ? 100 : Math.min(100, Math.round(sc.scrollTop / max * 100));
        $('nv-pct').textContent = pct + '%';
        $('extras-novel')?.style.setProperty('--nv-p', pct + '%');
    }
    function novelStep(d) {   // 同一份里切换章
        if (!novel) return;
        const loc = locate(chatEntity(), novel.itemId, novel.resultId);
        if (!loc) return;
        const t = loc.th[loc.ci + d];
        if (!t) return;
        novel.resultId = t.id;
        fillNovel(true);
    }
    function novelThreadStep(d) {   // 切换到上一份 / 下一份（从那一份的第一章开始看）
        if (!novel) return;
        const loc = locate(chatEntity(), novel.itemId, novel.resultId);
        if (!loc) return;
        const t = loc.threads[loc.ti + d];
        if (!t) return;
        novel.resultId = t[0].id;
        fillNovel(true);
    }
    function novelFont(d) {
        const pf = novelPrefs();
        lsSet('extras_nv_size', String(Math.min(28, Math.max(14, pf.size + d))));
        applyNovelPrefs();
        updatePct();
    }
    function novelTheme() {
        const pf = novelPrefs();
        lsSet('extras_nv_theme', NOVEL_THEMES[(NOVEL_THEMES.indexOf(pf.theme) + 1) % NOVEL_THEMES.length]);
        applyNovelPrefs();
    }


    // ============ 续写（调用 API，接着当前这一章往下写，存成新的一章） ============
    let contBusy = false;
    let contFailed = false;
    let contAbortController = null;
    let contNovelRef = null;
    let contChatId = null;
    let contChatType = null;
    const CONT_CTX_MAX = 9000;

    let contW = 800;   // 选中的字数：点预设按钮，或在「自定义」框里填
    function contWords() { return Math.min(6000, Math.max(50, contW || 0)) || 0; }
    function syncWordChips(fromInput) {
        const custom = $('cont-words');
        $('cont-words-chips').querySelectorAll('button').forEach(b => b.classList.toggle('on', !fromInput && Number(b.dataset.w) === contW));
        if (!fromInput) custom.value = [300, 500, 800, 1200, 2000].includes(contW) ? '' : String(contW);
        custom.classList.toggle('on', !![300, 500, 800, 1200, 2000].indexOf(contW) < 0 || !!fromInput);
    }
    function openContinue() {
        if (!novel) return;
        contNovelRef = { itemId: novel.itemId, resultId: novel.resultId };
        contChatId = currentChatId;
        contChatType = currentChatType;
        const float = $('extras-play-float');
        if (float?.dataset.task === 'continue') hidePlayFloat();
        const chat = chatEntity();
        const loc = locate(chat, novel.itemId, novel.resultId);
        if (!loc) return;
        $('cont-hint').textContent = `只会根据这一份结果（截至第 ${loc.ci + 1} 章）往下写，不会参考这条番外里的其他结果。生成后存成这一份的新一章，用「上一章 / 下一章」切换。想先改前文，可以先点「编辑」。`;
        contW = parseInt(lsGet('extras_cont_words', '800'), 10) || 800;
        syncWordChips();
        $('cont-out').value = '';
        $('cont-out-wrap').style.display = 'none';
        $('cont-save').style.display = 'none';
        $('cont-gen').textContent = '生成';
        $('cont-gen').disabled = false;
        contFailed = false;
        openSheet('extras-cont');
        setTimeout(() => { try { $('cont-plot').focus(); } catch (e) { } }, 280);
    }

    function buildContinuePrompt(chat, item, list, idx, plot, words, extra) {
        const clip = (t, n) => { t = String(t || '').trim(); return t.length > n ? t.slice(0, n) + '…' : t; };
        let story = list.slice(0, idx + 1).map(r => r.text).join('\n\n———\n\n');
        if (story.length > CONT_CTX_MAX) story = story.slice(0, 1500) + '\n……（中间部分略）……\n' + story.slice(-(CONT_CTX_MAX - 1500));
        const sys = buildExtrasContext(chat, item) + '\n\n你是一位擅长续写故事的作者。你会严格延续已有文本的人称、文风、格式和人物性格，只输出续写出来的正文本身，不输出标题、前言、解释、字数统计或任何多余的话。';
        const user = [
            `【番外起因】${(item.title || '').trim() ? `「${item.title.trim()}」\n` : ''}${item.content}`,
            `【已有剧情（这一份结果，到当前章为止）】\n${story}`,
            `【续写要求】`,
            `1. 紧接着【已有剧情】的最后一句继续往下写，不要重复或总结前文。`,
            `2. 剧情走向：${plot || '没有指定，请合理自然地推进，人物言行要符合设定。'}`,
            `3. 字数：约 ${words} 字（可上下浮动 10%）。`,
            extra ? `4. 补充要求：${extra}` : '',
            `${extra ? 5 : 4}. 保持与已有文本一致的人称、文风与排版（如果已有文本是「名字：内容」这样的对话记录体，就继续用这个格式；段落之间用换行分隔）。`,
            `现在直接输出续写的正文：`
        ].filter(Boolean).join('\n');
        return [{ role: 'system', content: sys }, { role: 'user', content: user }];
    }

    async function generateContinue() {
        if (contBusy || !novel) return;
        const chat = chatEntity();
        const item = findItem(novel.itemId);
        const loc = chat && item && locate(chat, novel.itemId, novel.resultId);
        if (!loc) return;
        const list = loc.th, idx = loc.ci;   // 只取这一份结果里的章节
        const words = contWords();
        if (!words) { showToast('请选择或填写字数'); return; }
        lsSet('extras_cont_words', String(words));

        const apiConfig = extrasRequestApiConfig(chat);
        if (!apiConfig || !apiConfig.url || !apiConfig.key || !apiConfig.model) { showToast('API 设置不完整，请先到 API 设置里填好'); return; }

        contBusy = true;
        contFailed = false;
        contAbortController = new AbortController();
        const genBtn = $('cont-gen');
        genBtn.disabled = true; genBtn.textContent = '生成中…';
        $('cont-cancel').disabled = true;
        $('cont-stop').style.display = '';
        $('cont-stop').disabled = false;
        $('cont-stop').textContent = '取消生成';
        try {
            const messages = buildContinuePrompt(chat, item, list, idx, $('cont-plot').value.trim(), words, $('cont-extra').value.trim());
            const contCot = extrasCotText(chat);
            if (contCot) messages.splice(1, 0, { role: 'system', content: contCot });
            applyExtrasPreset(messages, chat);
            const { requestBody, endpoint, headers } = buildChatApiRequest(apiConfig, messages, { temperature: 0.85 });
            let text = await extrasAiText(apiConfig, requestBody, headers, endpoint, contAbortController.signal, chat);
            text = stripThinking(text);
            if (!text) throw new Error('没有生成出内容，再试一次');
            $('cont-out').value = text;
            $('cont-out-wrap').style.display = '';
            $('cont-save').style.display = '';
            genBtn.textContent = '重新生成';
            if (!$('extras-cont').classList.contains('visible')) {
                updateContinueFloat('done');
                showToast('番外續寫完成，點擊懸浮提示查看');
            }
            setTimeout(() => { try { $('cont-out').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (e) { } }, 60);
        } catch (e) {
            console.warn('[extras] continue failed', e);
            if (e?.name === 'AbortError') {
                contFailed = false;
                $('cont-hint').textContent = '已取消生成，可以重新生成或关闭此视窗。';
                genBtn.textContent = '重新生成';
                if (!$('extras-cont').classList.contains('visible')) {
                    updateContinueFloat('cancelled');
                    showToast('番外續寫已取消');
                }
                return;
            }
            contFailed = true;
            if (!$('extras-cont').classList.contains('visible')) {
                updateContinueFloat('failed');
                showToast('番外續寫失敗，點擊懸浮提示查看');
            }
            showToast('续写失败：' + String(e && e.message || e).slice(0, 80));
            genBtn.textContent = $('cont-out').value ? '重新生成' : '生成';
        } finally {
            contBusy = false;
            contAbortController = null;
            genBtn.disabled = false;
            $('cont-cancel').disabled = false;
            $('cont-stop').style.display = 'none';
            $('cont-stop').disabled = false;
        }
    }

    async function saveContinue() {
        if (!novel) return;
        const chat = chatEntity();
        const text = $('cont-out').value.replace(/\r\n/g, '\n').trim();
        if (!chat || !text) { showToast('内容不能为空'); return; }
        const itemId = novel.itemId;
        const loc = locate(chat, itemId, novel.resultId);
        if (!loc) return;
        // 插在当前这一章后面（排序用 savedAt：取当前和同一份里下一章中间的时间）
        const cur = loc.th[loc.ci], next = loc.th[loc.ci + 1];
        const savedAt = next ? cur.savedAt + (next.savedAt - cur.savedAt) / 2 : Math.max(Date.now(), cur.savedAt + 1);
        const rec = { id: newId('res'), note: '', text, savedAt, threadId: threadOf(cur) };
        resultsRef(chat, itemId).push(rec);
        await saveData();
        closeSheet('extras-cont');
        novel.resultId = rec.id;
        contNovelRef = { itemId, resultId: rec.id };
        fillNovel(true);
        const item = findItem(itemId);
        if (item) fillReader(item);
        render();
        showToast('已存为新的一章');
    }

    // ============ 导出 TXT ============
    function downloadTxt(filename, text) {
        const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url; a.download = filename;
        document.body.appendChild(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 2000);
    }
    function safeName(s) { return String(s || '').replace(/[\\/:*?"<>|\s]+/g, '_').slice(0, 30) || 'chat'; }
    function stamp() { const d = new Date(); return `${d.getFullYear()}${p2(d.getMonth() + 1)}${p2(d.getDate())}`; }

    function itemToText(chat, x) {
        const out = [`【番外】${(x.title || '').trim() || '（无标题）'}`, `创建：${fmtDateTime(x.createdAt)}`, '', x.content || ''];
        getThreads(chat, x.id).forEach((th, i) => {
            out.push('', `—— 结果 ${i + 1}${th[0].note ? `（${th[0].note}）` : ''} · ${fmtDateTime(th[0].savedAt)} ——`);
            th.forEach((r, ci) => {
                if (th.length > 1) out.push('', `【第 ${ci + 1} 章】`);
                out.push(r.text || '');
            });
        });
        return out.join('\n');
    }

    async function exportAll() {
        const chat = chatEntity();
        const all = sortedLibrary();
        if (!all.length) { showToast('还没有可导出的番外'); return; }
        const name = chatDisplayName(chat);
        const head = `UmU 番外导出\n聊天：${name}\n导出时间：${fmtDateTime(Date.now())}\n共 ${all.length} 条番外（结果只含「${name}」保存的）\n`;
        const body = all.map(x => itemToText(chat, x)).join('\n\n==========\n\n');
        downloadTxt(`番外_${safeName(name)}_${stamp()}.txt`, `${head}\n==========\n\n${body}\n`);
        showToast('已导出 TXT');

        const nRes = all.reduce((n, x) => n + resultsOf(chat, x.id).length, 0);
        if (nRes && confirm(`已导出。要把「${name}」在 App 里保存的 ${nRes} 份结果清掉，减小备份体积吗？\n（番外原文会保留，TXT 里已有完整结果；请先确认文件已保存好）`)) {
            chat.extraResults = {};
            await saveData();
            render();
            showToast('已清除这个聊天的结果');
        }
    }

    function exportOne() {
        const item = findItem(readingId);
        if (!item) return;
        downloadTxt(`番外_${safeName(cardLabel(item))}_${stamp()}.txt`, itemToText(chatEntity(), item) + '\n');
        showToast('已导出 TXT');
    }

    function exportNovelResult() {   // 导出当前这一份（含它的所有章）
        if (!novel) return;
        const item = findItem(novel.itemId);
        const loc = item && locate(chatEntity(), novel.itemId, novel.resultId);
        if (!loc) return;
        const th = loc.th;
        const body = th.map((r, i) => (th.length > 1 ? `【第 ${i + 1} 章】\n` : '') + (r.text || '')).join('\n\n');
        downloadTxt(`番外结果_${safeName(cardLabel(item))}_${stamp()}.txt`,
            `【番外】${(item.title || '').trim() || '（无标题）'}${th[0].note ? `\n备注：${th[0].note}` : ''}\n\n${body}\n`);
        showToast('已导出 TXT');
    }

    // 键盘弹出时手机会把可视区域缩小；让弹层跟着可视区域走，避免弹层顶部被状态栏盖住
    function syncViewport() {
        const ov = $('extras-overlay');
        const vv = window.visualViewport;
        if (!ov) return;
        // 只有键盘真的顶起来时才收缩弹层；键盘收起后 iOS 经常不再触发 resize，
        // 所以平时一律清掉覆盖值，让弹层贴满整个屏幕
        const shrunk = vv && (window.innerHeight - vv.height > 90 || vv.offsetTop > 2);
        const focused = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
        if (shrunk && focused) {
            ov.style.setProperty('--ex-vh', vv.height + 'px');
            ov.style.setProperty('--ex-vt', vv.offsetTop + 'px');
        } else {
            ov.style.removeProperty('--ex-vh');
            ov.style.removeProperty('--ex-vt');
        }
    }
    function syncViewportSoon() { [0, 120, 350, 800].forEach(t => setTimeout(syncViewport, t)); }

    // ============ 初始化 ============
    window.setupExtrasFeature = function () {
        if (window.visualViewport) {
            window.visualViewport.addEventListener('resize', syncViewport);
            window.visualViewport.addEventListener('scroll', syncViewport);
        }
        window.addEventListener('resize', syncViewport);
        window.addEventListener('orientationchange', syncViewportSoon);
        document.addEventListener('focusout', syncViewportSoon, true);
        document.addEventListener('focusin', syncViewportSoon, true);
        syncViewport();
        migrateOld();
        injectUi();
        if (window.__extrasBound) return;
        window.__extrasBound = true;

        $('extras-btn')?.addEventListener('click', openPanel);
        $('extras-close').addEventListener('click', closePanel);
        document.querySelector('.extras-stack')?.addEventListener('click', (e) => shuffleStack(e.currentTarget));
        $('extras-add').addEventListener('click', () => openEditor(null));
        $('extras-settings').addEventListener('click', openExapi);
        $('exapi-list').addEventListener('click', (e) => {
            const button = e.target.closest('button[data-api-choice]');
            if (!button) return;
            exapiChoice = button.dataset.apiChoice;
            exapiRenderChoices();
        });
        $('extras-api').addEventListener('click', onExsClick);
        $('exapi-cancel').addEventListener('click', () => closeSheet('extras-api'));
        $('exapi-save').addEventListener('click', saveExapi);
        $('extras-export-all').addEventListener('click', exportAll);
        $('extras-search').addEventListener('input', (e) => { keyword = e.target.value; render(); });

        // 筛选菜单
        $('extras-filter').addEventListener('click', (e) => { e.stopPropagation(); $('extras-filter-menu').classList.toggle('visible'); });
        $('extras-filter-menu').addEventListener('click', (e) => {
            const b = e.target.closest('button[data-f]');
            if (!b) return;
            filterMode = b.dataset.f;
            closeFilterMenu();
            render();
        });
        $('extras-overlay').addEventListener('click', (e) => {
            const grip = e.target.closest('.extras-sheet-grip');
            if (grip) {
                const sheet = grip.closest('.extras-sheet-mask');
                if (sheet?.id) closeSheet(sheet.id);
                return;
            }
            if (!e.target.closest('#extras-filter-menu, #extras-filter')) closeFilterMenu();
            if (e.target.id === 'extras-overlay') closePanel();
        });

        $('extras-list').addEventListener('click', (e) => {
            const actEl = e.target.closest('[data-act]');
            if (!actEl) return;
            const act = actEl.dataset.act;
            if (act === 'new') { openEditor(null); return; }
            const id = actEl.closest('.extras-card')?.dataset.id;
            if (!id) return;
            if (act === 'send') openPlay(id);
            else if (act === 'read') openReader(id);
        });

        // 编辑
        $('extras-editor').addEventListener('click', (e) => { if (e.target.id === 'extras-editor') closeSheet('extras-editor'); });
        $('extras-editor-cancel').addEventListener('click', () => closeSheet('extras-editor'));
        $('extras-editor-save').addEventListener('click', saveEditor);
        $('extras-editor-content').addEventListener('input', updateCount);

        // 回看
        $('extras-reader').addEventListener('click', (e) => { if (e.target.id === 'extras-reader') closeSheet('extras-reader'); });
        $('extras-reader-pin').addEventListener('click', togglePin);
        $('extras-reader-del').addEventListener('click', deleteItem);
        $('extras-reader-edit').addEventListener('click', () => openEditor(readingId));
        $('extras-reader-export').addEventListener('click', exportOne);
        $('extras-reader-send').addEventListener('click', () => { if (readingId) openPlay(readingId); });
        $('extras-play-close').addEventListener('click', closePlay);
        $('extras-play-cancel').addEventListener('click', cancelPlay);
        $('extras-play-minimize').addEventListener('click', minimizePlay);
        bindPlayFloat();
        $('extras-play-reroll').addEventListener('click', () => generatePlayCandidate(true));
        $('extras-play-add').addEventListener('click', addPlayResult);
        $('extras-reader-add-result').addEventListener('click', () => { if (readingId) openResultEditor(readingId, null); });
        $('extras-result-list').addEventListener('click', (e) => {
            const row = e.target.closest('.extras-result-row');
            if (row && readingId) openNovel(readingId, row.dataset.rid);
        });

        // 结果编辑
        $('extras-result').addEventListener('click', (e) => { if (e.target.id === 'extras-result') closeSheet('extras-result'); });
        $('extras-result-cancel').addEventListener('click', () => closeSheet('extras-result'));
        $('extras-result-save').addEventListener('click', saveResult);
        $('extras-result-del').addEventListener('click', async () => {
            if (!resultEditing) return;
            const { itemId, resultId } = resultEditing;
            if (await deleteResult(itemId, resultId)) {
                closeSheet('extras-result');
                resultEditing = null;
                if (novel && novel.resultId === resultId) closeNovel();
            }
        });

        // 全屏阅读
        const nv = $('extras-novel');
        $('nv-back').addEventListener('click', closeNovel);
        $('nv-theme').addEventListener('click', novelTheme);
        $('nv-font').addEventListener('click', (e) => { e.stopPropagation(); toggleFontPop(); });
        $('nv-fontpop').addEventListener('click', (e) => {
            e.stopPropagation();
            const b = e.target.closest('.nv-fp-item');
            if (!b) return;
            lsSet('extras_nv_font', b.dataset.font || '');
            applyNovelPrefs();
            updatePct();
            toggleFontPop(false);
        });
        $('nv-smaller').addEventListener('click', () => novelFont(-1));
        $('nv-bigger').addEventListener('click', () => novelFont(1));
        $('nv-prev').addEventListener('click', () => novelStep(-1));
        $('nv-next').addEventListener('click', () => novelStep(1));
        $('nv-prev-th').addEventListener('click', () => novelThreadStep(-1));
        $('nv-next-th').addEventListener('click', () => novelThreadStep(1));
        $('nv-export').addEventListener('click', exportNovelResult);
        $('nv-edit').addEventListener('click', () => { if (novel) openResultEditor(novel.itemId, novel.resultId); });
        $('nv-del').addEventListener('click', async () => {
            if (!novel) return;
            if (await deleteResult(novel.itemId, novel.resultId)) closeNovel();
        });
        $('nv-continue').addEventListener('click', openContinue);
        $('cont-minimize').addEventListener('click', minimizeContinue);
        $('cont-stop').addEventListener('click', () => {
            if (!contBusy || !contAbortController) return;
            $('cont-stop').disabled = true;
            $('cont-stop').textContent = '正在取消…';
            contAbortController.abort();
        });
        $('cont-cancel').addEventListener('click', () => { if (!contBusy) closeSheet('extras-cont'); });
        $('extras-cont').addEventListener('click', (e) => { if (e.target.id === 'extras-cont' && !contBusy) closeSheet('extras-cont'); });
        $('cont-gen').addEventListener('click', generateContinue);
        $('cont-save').addEventListener('click', saveContinue);
        $('cont-words').addEventListener('input', () => { const v = parseInt($('cont-words').value, 10); if (Number.isFinite(v)) contW = v; syncWordChips(true); });
        $('cont-words-chips').addEventListener('click', (e) => {
            const b = e.target.closest('button[data-w]');
            if (!b) return;
            contW = Number(b.dataset.w);
            syncWordChips();
        });
        $('nv-scroll').addEventListener('scroll', updatePct, { passive: true });
        // 点一下正文：隐藏 / 显示上下栏（读小说的手感）
        $('nv-scroll').addEventListener('click', (e) => {
            if (e.target.closest('button')) return;
            if (window.getSelection && String(window.getSelection()).length) return;
            nv.classList.toggle('bars-hidden');
        });
    };
})();
