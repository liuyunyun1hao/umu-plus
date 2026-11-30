/* 预设：酒馆 Chat Completion 预设的统一管理（更多 › 预设）。
   数据沿用 db.offlineTheaterPresets（已在存档与备份清单里），各功能通过 window.TavernPresets 读取：
   TavernPresets.list()                 -> [{id,name,total,enabled}]
   TavernPresets.optionsHtml(selectedId)-> <option> 列表
   TavernPresets.messages(id, chat)     -> [{role,content,depth}]  只含已开启条目，已展开宏；depth 为 null 表示放在对话前，数字表示插到对话末尾往前 N 条
   TavernPresets.open()                 -> 打开预设管理页 */
(function () {
    const SCREEN_ID = 'preset-screen';
    const ICON = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" class="tp-ico"><path d="M0 0h24v24H0z" fill="none"/><path fill="currentColor" d="M3.5 19A1.5 1.5 0 0 1 5 20.5A1.5 1.5 0 0 1 3.5 22A1.5 1.5 0 0 1 2 20.5A1.5 1.5 0 0 1 3.5 19m5-3a2.5 2.5 0 0 1 2.5 2.5A2.5 2.5 0 0 1 8.5 21A2.5 2.5 0 0 1 6 18.5A2.5 2.5 0 0 1 8.5 16m6-1c-1.19 0-2.27-.5-3-1.35c-.73.85-1.81 1.35-3 1.35c-1.96 0-3.59-1.41-3.93-3.26A4.02 4.02 0 0 1 2 8a4 4 0 0 1 4-4l.77.07C7.5 3.41 8.45 3 9.5 3c1.19 0 2.27.5 3 1.35c.73-.85 1.81-1.35 3-1.35c1.96 0 3.59 1.41 3.93 3.26A4.02 4.02 0 0 1 22 10a4 4 0 0 1-4 4l-.77-.07c-.73.66-1.68 1.07-2.73 1.07M6 6a2 2 0 0 0-2 2a2 2 0 0 0 2 2c.33 0 .64-.08.92-.22A2 2 0 0 0 6.5 11a2 2 0 0 0 2 2c.6 0 1.14-.27 1.5-.69l1.47-1.68L13 12.34c.38.4.91.66 1.5.66c1 0 1.83-.74 2-1.7c.34.43.89.7 1.5.7a2 2 0 0 0 2-2a2 2 0 0 0-2-2c-.33 0-.64.08-.92.22A2 2 0 0 0 17.5 7a2 2 0 0 0-2-2c-.59 0-1.12.26-1.5.66l-1.53 1.71L11 5.69c-.36-.42-.9-.69-1.5-.69c-1 0-1.83.74-2 1.7C7.16 6.27 6.61 6 6 6m2.5 11.5a1 1 0 0 0-1 1a1 1 0 0 0 1 1a1 1 0 0 0 1-1a1 1 0 0 0-1-1"/></svg>';
    const esc = v => String(v ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const uid = () => `tp_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
    let el = null, view = 'list', curId = '', openSet = new Set(), saveTimer = 0;

    function store() { if (!Array.isArray(db.offlineTheaterPresets)) db.offlineTheaterPresets = []; return db.offlineTheaterPresets; }
    function find(id) { return store().find(p => p.id === id); }
    // 未通过酒馆玩家认证 = 预设整体锁定：不能看、不能编辑、不能被相遇 / 番外等功能使用（数据保留，认证后自动恢复）
    function locked() { return !db.stUnlocked; }
    function persist(now) { clearTimeout(saveTimer); const run = () => { try { Promise.resolve(saveData()).catch(() => {}); } catch (e) {} }; if (now) run(); else saveTimer = setTimeout(run, 400); }
    function toast(t) { if (typeof showToast === 'function') showToast(t); }

    /* ---------- 对外读取 ---------- */
    function expand(text, c) {
        c = c || {};
        const map = { char: c.realName || c.name || c.remarkName || '', user: c.myName || c.myRemarkName || '我', scenario: c.scenario || '', personality: c.persona || '', description: c.persona || '', systemprompt: c.systemPrompt || '', persona: c.myPersona || '' };
        return String(text || '')
            .replace(/\{\{\s*\/\/[\s\S]*?\}\}/g, '')
            .replace(/\{\{\s*(char|user|scenario|personality|description|systemPrompt|persona)\s*\}\}/gi, (m, k) => map[k.toLowerCase()] ?? '')
            .replace(/<\s*(user|bot|char)\s*>/gi, (m, k) => k.toLowerCase() === 'user' ? map.user : map.char)
            .replace(/\{\{\s*newline\s*\}\}/gi, '\n')
            .replace(/\s*\{\{\s*trim\s*\}\}\s*/gi, '');
    }
    function messages(id, c) {
        if (locked()) return [];
        const preset = find(id); if (!preset) return [];
        return (preset.prompts || []).filter(p => p && p.enabled !== false)
            .map(p => ({ role: ['assistant', 'user', 'system'].includes(p.role) ? p.role : 'system', content: expand(p.content, c), depth: Number.isFinite(p.depth) ? p.depth : null }))
            .filter(p => p.content.trim());
    }
    function list() { if (locked()) return []; return store().map(p => ({ id: p.id, name: p.name, total: (p.prompts || []).length, enabled: (p.prompts || []).filter(x => x.enabled !== false).length })); }
    function optionsHtml(selectedId) { return `<option value="">不使用预设</option>` + (locked() ? [] : store()).map(p => `<option value="${esc(p.id)}" ${p.id === selectedId ? 'selected' : ''}>${esc(p.name)}</option>`).join(''); }

    /* ---------- 导入 ---------- */
    function parsePreset(data, fileName) {
        if (!data || !Array.isArray(data.prompts)) throw new Error('这不是带有 prompts 列表的酒馆 Chat Completion 预设');
        const groups = (Array.isArray(data.prompt_order) ? data.prompt_order : []).filter(g => Array.isArray(g?.order));
        const def = groups.find(g => g.character_id === 100001 || g.character_id === '100001') || groups[0];
        const order = def?.order || [];
        const on = v => v !== false && v !== 0 && String(v).toLowerCase() !== 'false';
        const keyOf = x => String(typeof x === 'string' ? x : (x?.identifier || x?.id || ''));
        const state = new Map(); order.forEach(x => { const k = keyOf(x); if (k) state.set(k, typeof x === 'object' && Object.prototype.hasOwnProperty.call(x, 'enabled') ? on(x.enabled) : true); });
        const idx = new Map(order.map((x, i) => [keyOf(x), i]));
        const rows = data.prompts.filter(p => p && !p.marker && String(p.content || '').trim()).map(p => ({
            identifier: String(p.identifier || uid()),
            name: p.name || p.identifier || '条目',
            role: ['assistant', 'user', 'system'].includes(p.role) ? p.role : 'system',
            content: String(p.content || ''),
            depth: Number(p.injection_position) === 1 ? Math.max(0, Number(p.injection_depth) || 0) : null,
            enabled: state.has(String(p.identifier)) ? state.get(String(p.identifier)) : (typeof p.enabled === 'boolean' ? p.enabled : groups.length === 0)
        }));
        rows.sort((a, b) => (idx.get(a.identifier) ?? 999999) - (idx.get(b.identifier) ?? 999999));
        if (!rows.length) throw new Error('预设里没有可编辑的文字条目');
        return { id: uid(), name: String(data.name || fileName.replace(/\.json$/i, '')).slice(0, 80), prompts: rows, createdAt: Date.now() };
    }
    async function importFiles(files) {
        // 未通过酒馆玩家认证不能导入（防止非酒馆玩家直接拿酒馆预设）
        if (!db.stUnlocked) { toast('🔒 导入预设需要先通过 SillyTavern 玩家认证'); return; }
        let ok = 0;
        for (const f of Array.from(files || [])) {
            try { store().push(parsePreset(JSON.parse(await f.text()), f.name)); ok++; }
            catch (e) { console.warn('[tavern preset]', e); toast(`导入失败：${f.name}：${e.message || 'JSON 格式不正确'}`); }
        }
        if (ok) { persist(true); toast(`已导入 ${ok} 个预设`); render(); }
    }

    /* ---------- 页面 ---------- */
    function ensureScreen() {
        if (el) return el;
        el = document.getElementById(SCREEN_ID);
        if (!el) {
            el = document.createElement('div'); el.id = SCREEN_ID; el.className = 'screen tp-screen';
            el.innerHTML = `<header class="app-header"><button class="back-btn" data-target="more-screen">‹</button><div class="title-container"><h1 class="title">预设</h1></div><div class="placeholder"></div></header><main class="content tp-main"></main>`;
            const more = document.getElementById('more-screen');
            (more?.parentNode || document.body).insertBefore(el, more ? more.nextSibling : null);
            el.addEventListener('click', onClick); el.addEventListener('input', onInput); el.addEventListener('change', onInput);
        }
        return el;
    }
    function main() { return ensureScreen().querySelector('.tp-main'); }
    function open() { ensureScreen(); view = 'list'; curId = ''; render(); if (typeof switchScreen === 'function') switchScreen(SCREEN_ID); }

    function render() {
        const m = main(); if (!m) return;
        const scroll = m.scrollTop;
        if (locked()) view = 'list';
        m.innerHTML = view === 'detail' && find(curId) ? detailHtml(find(curId)) : listHtml();
        m.scrollTop = scroll;
    }
    function listHtml() {
        const lock = locked(), items = lock ? [] : store();
        return `<p class="tp-hint">导入酒馆的 Chat Completion 预设（JSON）。导入时预设里已开启的条目会保持开启。相遇等功能只在设置里选用预设，条目统一在这里编辑。</p>
        ${lock ? `<p class="tp-hint">🔒 预设需要先通过 SillyTavern 玩家认证才能使用（和导入角色卡共用，认证一次两边都解锁）。${store().length ? '你已有的预设会先保留，认证后自动恢复使用。' : ''}</p>` : ''}
        <button type="button" class="tp-btn tp-btn-main" data-act="import">${db.stUnlocked ? '导入预设 JSON' : '🔒 认证后导入预设 JSON'}</button><input id="tp-file" type="file" accept=".json,application/json" multiple hidden>
        <div class="tp-list">${items.map(p => { const en = (p.prompts || []).filter(x => x.enabled !== false).length; return `<button type="button" class="tp-card" data-act="open" data-id="${esc(p.id)}"><span class="tp-card-name">${esc(p.name)}</span><span class="tp-card-meta">${(p.prompts || []).length} 条条目 · ${en} 条已开启</span><i>›</i></button>`; }).join('') || '<div class="tp-empty">还没有预设，先导入一个吧。</div>'}</div>`;
    }
    function detailHtml(p) {
        const prompts = p.prompts || [], en = prompts.filter(x => x.enabled !== false).length;
        return `<button type="button" class="tp-back" data-act="list">‹ 全部预设</button>
        <div class="tp-head"><input class="tp-name" data-f="pname" value="${esc(p.name)}" aria-label="预设名称" maxlength="80"><button type="button" class="tp-btn tp-danger" data-act="del-preset">删除预设</button></div>
        <div class="tp-bar"><span>${en} / ${prompts.length} 已开启</span><span class="tp-bar-btns"><button type="button" data-act="expand-all">全部展开</button><button type="button" data-act="collapse-all">全部收起</button><button type="button" data-act="enable-all">全开</button><button type="button" data-act="disable-all">全关</button></span></div>
        <div class="tp-entries">${prompts.map((x, i) => entryHtml(x, i, prompts.length)).join('') || '<div class="tp-empty">没有条目</div>'}</div>
        <button type="button" class="tp-btn" data-act="add">新增条目</button>`;
    }
    function rowsFor(t) { const v = String(t || ''); return Math.min(16, Math.max(4, v.split('\n').length + 1 + Math.floor(v.length / 40))); }
    function editHtml(x) {
        return `<div class="tp-edit"><label>名称<input data-f="name" value="${esc(x.name)}"></label><div class="tp-row"><label>角色<select data-f="role">${['system', 'user', 'assistant'].map(r => `<option ${x.role === r ? 'selected' : ''}>${r}</option>`).join('')}</select></label><label>插入深度<input data-f="depth" type="number" min="0" step="1" value="${Number.isFinite(x.depth) ? x.depth : ''}" placeholder="留空＝对话前"></label></div><label>内容<textarea data-f="content" rows="${rowsFor(x.content)}">${esc(x.content)}</textarea></label></div>`;
    }
    function entryHtml(x, i, n) {
        const key = x.identifier || String(i), open = openSet.has(key);
        return `<details class="tp-entry" data-i="${i}" ${open ? 'open data-built="1"' : ''}><summary><label class="tp-sw"><input type="checkbox" data-f="enabled" ${x.enabled !== false ? 'checked' : ''}><i></i></label><span class="tp-entry-name">${esc(x.name || '条目')}</span><span class="tp-entry-tag">${esc(x.role)}${Number.isFinite(x.depth) ? ' · 深度' + x.depth : ''}</span><span class="tp-entry-ops"><button type="button" data-act="up" ${i === 0 ? 'disabled' : ''} aria-label="上移">↑</button><button type="button" data-act="down" ${i === n - 1 ? 'disabled' : ''} aria-label="下移">↓</button><button type="button" data-act="del" aria-label="删除条目">×</button></span></summary>${open ? editHtml(x) : ''}</details>`;
    }
    function buildBody(d) {
        if (d.dataset.built) return;
        const p = find(curId), x = p?.prompts[Number(d.dataset.i)]; if (!x) return;
        d.dataset.built = '1'; d.insertAdjacentHTML('beforeend', editHtml(x));
    }

    function entryOf(node) { const d = node.closest('.tp-entry'); const p = find(curId); return d && p ? { p, i: Number(d.dataset.i), d, x: p.prompts[Number(d.dataset.i)] } : null; }
    function onInput(e) {
        const t = e.target, f = t.dataset?.f; if (!f) return;
        if (f === 'pname') { const p = find(curId); if (p) { p.name = t.value.trim() || '未命名预设'; persist(); } return; }
        const ctx = entryOf(t); if (!ctx || !ctx.x) return;
        const { x, d } = ctx;
        if (f === 'enabled') { if (e.type !== 'change') return; x.enabled = t.checked; const bar = main().querySelector('.tp-bar > span'); if (bar) bar.textContent = `${ctx.p.prompts.filter(y => y.enabled !== false).length} / ${ctx.p.prompts.length} 已开启`; }
        else if (f === 'name') { x.name = t.value; d.querySelector('.tp-entry-name').textContent = t.value || '条目'; }
        else if (f === 'role') x.role = t.value;
        else if (f === 'depth') x.depth = t.value === '' ? null : Math.max(0, Math.floor(Number(t.value)) || 0);
        else if (f === 'content') { x.content = t.value; const rr = rowsFor(t.value); if (t.rows !== rr) t.rows = rr; }
        if (f === 'role' || f === 'depth') d.querySelector('.tp-entry-tag').textContent = x.role + (Number.isFinite(x.depth) ? ' · 深度' + x.depth : '');
        persist();
    }
    function onClick(e) {
        if (e.target.closest('.tp-sw')) { e.stopPropagation(); return; }
        const b = e.target.closest('[data-act]'); if (!b) return;
        const act = b.dataset.act, p = find(curId);
        if (locked() && act !== 'import') return;
        if (act === 'open') { curId = b.dataset.id; view = 'detail'; openSet = new Set(); render(); main().scrollTop = 0; return; }
        if (act === 'list') { view = 'list'; render(); return; }
        if (act === 'import') {
            const pick = () => main().querySelector('#tp-file')?.click();
            if (typeof requireStUnlock === 'function') requireStUnlock(pick, '导入预设'); else pick();
            return;
        }
        if (!p && act !== 'noop') return;
        if (['up', 'down', 'del'].includes(act)) {
            e.preventDefault(); e.stopPropagation();
            const ctx = entryOf(b); if (!ctx) return; const arr = p.prompts, i = ctx.i;
            if (act === 'del') { if (!confirm(`删除条目「${ctx.x.name || '条目'}」？`)) return; arr.splice(i, 1); }
            else { const j = act === 'up' ? i - 1 : i + 1; if (j < 0 || j >= arr.length) return;[arr[i], arr[j]] = [arr[j], arr[i]]; }
            persist(true); render(); return;
        }
        if (act === 'add') { const n = { identifier: uid(), name: '新条目', role: 'system', content: '', depth: null, enabled: true }; p.prompts.push(n); openSet.add(n.identifier); persist(true); render(); return; }
        if (act === 'del-preset') { if (!confirm(`删除预设「${p.name}」？使用它的功能会变成不使用预设。`)) return; db.offlineTheaterPresets = store().filter(x => x.id !== p.id); persist(true); view = 'list'; curId = ''; render(); return; }
        if (act === 'collapse-all') { openSet = new Set(); main().querySelectorAll('.tp-entry[open]').forEach(d => { d.open = false; }); return; }
        if (act === 'expand-all') {
            const ds = Array.from(main().querySelectorAll('.tp-entry:not([open])')); let k = 0;
            const step = () => { const stop = Math.min(ds.length, k + 6); for (; k < stop; k++) { if (!ds[k].isConnected) return; buildBody(ds[k]); ds[k].open = true; } if (k < ds.length) requestAnimationFrame(step); };
            step(); return;
        }
        if (act === 'enable-all' || act === 'disable-all') { p.prompts.forEach(x => x.enabled = act === 'enable-all'); persist(true); render(); }
    }
    function bindToggleTracking() {
        ensureScreen().addEventListener('toggle', e => {
            const d = e.target; if (!d.classList?.contains('tp-entry')) return;
            const p = find(curId), x = p?.prompts[Number(d.dataset.i)]; if (!x) return;
            const key = x.identifier || d.dataset.i; if (d.open) { openSet.add(key); buildBody(d); } else openSet.delete(key);
        }, true);
        document.addEventListener('st-unlocked', () => { if (view === 'list') render(); });
        ensureScreen().addEventListener('change', e => { if (e.target.id === 'tp-file') { importFiles(e.target.files); e.target.value = ''; } });
    }

    /* ---------- 入口：更多页 ---------- */
    function injectEntry() {
        const grid = document.querySelector('#more-screen .menu-grid'); if (!grid || grid.querySelector('[data-action="tavern-presets"]')) return;
        const item = document.createElement('div'); item.className = 'menu-item'; item.dataset.action = 'tavern-presets';
        item.innerHTML = `<div class="menu-icon-wrapper">${ICON}</div><span class="menu-item-label">预设</span>`;
        item.addEventListener('click', open);
        const anchor = grid.querySelector('[data-action="drawing-workshop"]'); anchor ? anchor.insertAdjacentElement('afterend', item) : grid.appendChild(item);
    }
    function init() { injectEntry(); ensureScreen(); bindToggleTracking(); }
    window.TavernPresets = { list, optionsHtml, messages, expand, open, find: id => (locked() ? undefined : find(id)), locked };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
