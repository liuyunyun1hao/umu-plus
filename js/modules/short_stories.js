// 小剧场：和角色一起写独立短篇。不进入主线聊天，故事独立存在。
// 参考 UwU 的短打创作面板，按 UmU 的 API 层与存储结构重写。
(() => {
'use strict';

const PROMPT = `[独立短打创作]
根据提供的资料与本次指令，创作一篇独立的短打小说；续写时承接本篇已有内容。

[资料读取]
请先阅读并理解以下标签内的资料：
<char_persona>：char的人设。
<user_persona>：user的人设。
<worldbook>：本篇绑定的世界书。
<writing_style>：本篇绑定的文风。
<story_instruction>：本次创作或续写指令。
<story_context>：本篇提供的前文。

未提供或为空的资料不假装已知；未指定的故事细节可以合理创作。

[人物与创作要求]
 - 理解双方人设中的性格、语气、动机与行为逻辑，并落实到人物言行。
 - 本次指令可以调整双方关系、社会身份、背景与人物变化；明确改动按指令执行，其余沿用所提供的设定。
 - 叙述方式、描写、节奏和语言遵循所选文风；本次指令明确提出的具体要求优先。
 - 根据故事需要描写双方人物，不替人物强加缺少依据的反应。情节与人物变化保持合理衔接。
 - 本篇故事独立于主线聊天。

[描写人称]
 - char与user分别使用本次设置的第一、第二或第三人称。
 - 人物对话中的人称按说话者与交谈对象正常使用，不受叙述人称限制。

[篇幅]
 - 设置了目标字数范围时，以该范围作为本次生成的篇幅要求。
 - 未设置时，根据内容自然安排篇幅。字数要求针对本次生成，不用重复内容凑字数。

[输出]
 - 首次输出标题和正文：第一行单独输出作品标题，空一行后输出正文；续写不重复标题。
 - 使用普通文字和正常标点，段落间空一行，不加格式标记、代码块或字面的换行转义符。
 - 只输出作品，不附分析、解释或字数汇报。

[续写]
 - 依据本篇提供的最新正文和新指令继续创作，承接已发生事件、人物状态与未完情节。
 - 新指令明确要求改变走向、跳转时间或切换场景时，按要求推进；否则自然接续，不重新开篇或大段复述前文。`;

const uid = () => 'ss_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 8);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const tag = (n, t) => t ? '<' + n + '>\n' + t + '\n</' + n + '>' : '';
const clone = v => JSON.parse(JSON.stringify(v));

let charId = null;
let busy = false;
let controller = null;
let draftId = null;   // 当前编辑的草稿

function char() { return (db.characters || []).find(c => c.id === charId); }

function state(c) {
    if (!c) return { drafts: [] };
    const s = c.uwuShortStories = Object.assign({ version: 1, drafts: [], lastSettings: null }, c.uwuShortStories || {});
    s.drafts = Array.isArray(s.drafts) ? s.drafts : [];
    return s;
}

function draftOf(c, create = false) {
    const s = state(c);
    let d = s.drafts.find(x => x.id === draftId);
    if (!d && create) {
        d = { id: uid(), title: '', content: '', instruction: '', settings: clone(s.lastSettings || {}), createdAt: Date.now(), updatedAt: Date.now() };
        s.drafts.push(d);
        draftId = d.id;
    }
    return d;
}

function apiConfig() {
    const base = (typeof resolveAuxiliaryApiConfig === 'function' ? resolveAuxiliaryApiConfig('shortStories', db.apiSettings || {}) : (db.apiSettings || {}));
    const a = clone(base || {});
    if (!String(a.url || '').trim() || !String(a.key || '').trim() || !String(a.model || '').trim()) {
        throw Error('请先在「设置 → API」里配置好地址、密钥和模型');
    }
    if (typeof BLOCKED_API_DOMAINS !== 'undefined' && Array.isArray(BLOCKED_API_DOMAINS) && BLOCKED_API_DOMAINS.some(d => a.url.includes(d))) {
        throw Error('此 API 地址不可使用');
    }
    return a;
}

function worldBooksFor(c) {
    const all = db.worldBooks || [];
    const own = (c.worldBookIds || []).map(id => all.find(w => w.id === id)).filter(Boolean);
    const list = [...own];
    for (const w of all) if (!list.includes(w) && !w.isGroupOnly) list.push(w);
    return list;
}

function splitThinking(raw) {
    let text = String(raw || '');
    for (const [start, end] of [['<thinking>', '</thinking>'], ['<think>', '</think>'], ['[THINK]', '[/THINK]']]) {
        while (true) {
            const a = text.indexOf(start);
            if (a < 0) break;
            const b = text.indexOf(end, a);
            if (b < 0) { text = text.slice(0, a); break; }
            text = text.slice(0, a) + text.slice(b + end.length);
        }
    }
    return text.trim();
}

function parseFirst(text) {
    const lines = String(text || '').replace(/^\uFEFF/, '').trim().split(/\r?\n/);
    const line = (lines[0] || '').replace(/^#{1,6}\s*/, '').replace(/^[《【]|[》】]$/g, '').trim();
    if (lines.length > 1 && line.length > 0 && line.length <= 60 && !/[。！？.!?]$/.test(line)) {
        return { title: line, body: lines.slice(1).join('\n').replace(/^\s*\n/, '') };
    }
    return { title: '', body: String(text || '').trim() };
}

function buildMessages(c, d, instruction) {
    const st = d.settings || {};
    const worlds = (st.worldBookIds || []).map(id => (db.worldBooks || []).find(w => w.id === id)).filter(Boolean);
    const persona = [c.realName || c.name, c.personality || ''].filter(Boolean).join('\n');
    const userPersona = [db.myNickname || '我', db.myPersona || ''].filter(Boolean).join('\n');
    const parts = [
        tag('char_persona', persona),
        tag('user_persona', userPersona),
        tag('worldbook', worlds.map(w => w.name + '\n' + String(w.content || '')).join('\n\n')),
        tag('writing_style', st.style || ''),
        tag('story_instruction', instruction),
        tag('story_context', d.content ? d.content.slice(-6000) : ''),
    ].filter(Boolean);
    const p = st.charPerson || '第三人称', q = st.userPerson || '第二人称';
    const words = [st.minWords ? '至少' + st.minWords + '字' : '', st.maxWords ? '至多' + st.maxWords + '字' : ''].filter(Boolean).join('，');
    parts.push('生成设置：char描写：' + p + '；user描写：' + q + '；' + (words ? '本次字数：' + words + '。' : '未设置字数范围。') + (d.content ? '本次为续写，不重复作品标题。' : '本次为首次创作，第一行单独输出作品标题，空一行后输出正文。'));
    return [{ role: 'system', content: PROMPT }, { role: 'user', content: parts.join('\n\n') }];
}

async function generate(continueMode) {
    if (busy) return;
    const c = char();
    if (!c) return showToast('先进一个单聊再打开小剧场');
    const d = draftOf(c, true);
    const instruction = $('ss-instruction').value.trim() || (continueMode ? '自然地继续写下去。' : '');
    if (!instruction) { showToast('先写一句创作指令'); return; }
    d.instruction = instruction;
    d.settings = {
        worldBookIds: [...$('ss-worlds').selectedOptions].map(o => o.value),
        style: $('ss-style').value.trim(),
        charPerson: $('ss-char-person').value,
        userPerson: $('ss-user-person').value,
        minWords: $('ss-min').value.trim(),
        maxWords: $('ss-max').value.trim()
    };
    state(c).lastSettings = clone(d.settings);
    await saveData().catch(() => { });
    const api = apiConfig();
    busy = true;
    controller = new AbortController();
    const out = $('ss-text');
    const titleEl = $('ss-title');
    const btn = $('ss-generate');
    btn.disabled = true;
    $('ss-status').textContent = continueMode ? '续写中…' : '创作中…';
    $('ss-status').classList.add('busy');
    try {
        const messages = buildMessages(c, d, instruction);
        const { endpoint, headers, requestBody } = buildChatApiRequest({ ...api, streamEnabled: false }, messages, {
            temperature: api.temperatureEnabled && Number.isFinite(Number(api.temperature)) ? Number(api.temperature) : 0.9
        });
        const raw = await fetchAiResponse({ ...api, streamEnabled: false }, requestBody, headers, endpoint, false, controller.signal);
        const text = splitThinking(raw);
        if (!text) throw Error('接口没有返回正文');
        if (continueMode && d.content) {
            d.content = d.content.replace(/\s+$/, '') + '\n\n' + text.trim();
        } else {
            const parsed = d.content ? { title: '', body: text.trim() } : parseFirst(text);
            d.title = parsed.title || d.title || '未命名短篇';
            d.content = parsed.body;
        }
        d.updatedAt = Date.now();
        titleEl.textContent = d.title;
        out.textContent = d.content;
        $('ss-continue').disabled = false;
        $('ss-status').textContent = '已写 ' + d.content.length + ' 字';
        await saveData();
    } catch (e) {
        if (e && e.name === 'AbortError') $('ss-status').textContent = '已停止';
        else { $('ss-status').textContent = ''; showToast(e.message || '生成失败'); }
    } finally {
        busy = false; controller = null;
        btn.disabled = false;
        $('ss-status').classList.remove('busy');
    }
}

function renderHistory(c) {
    const m = document.createElement('div');
    m.className = 'ss-overlay';
    m.innerHTML = `<section class="ss-panel"><h3>小剧场草稿</h3><div class="ss-drafts" id="ss-drafts"></div><button type="button" class="ss-close">关闭</button></section>`;
    document.body.append(m);
    m.addEventListener('click', e => { if (e.target === m || e.target.closest('.ss-close')) m.remove(); });
    const list = m.querySelector('#ss-drafts');
    const s = state(c);
    if (!s.drafts.length) list.innerHTML = '<p class="ss-empty">还没有草稿。写第一段吧。</p>';
    for (const d of [...s.drafts].reverse()) {
        const row = document.createElement('div');
        row.className = 'ss-draft-row';
        row.innerHTML = `<button type="button" class="ss-draft-open"><strong>${esc(d.title || '未命名短篇')}</strong><small>${esc(new Date(d.updatedAt || d.createdAt).toLocaleString())} · ${(d.content || '').length} 字</small></button><button type="button" class="ss-draft-del" aria-label="删除">✕</button>`;
        row.querySelector('.ss-draft-open').onclick = () => { draftId = d.id; m.remove(); fill(c); };
        row.querySelector('.ss-draft-del').onclick = async () => {
            if (!confirm('删除这篇草稿？')) return;
            s.drafts = s.drafts.filter(x => x.id !== d.id);
            if (draftId === d.id) draftId = null;
            await saveData();
            m.remove(); fill(c);
        };
        list.append(row);
    }
}

function fill(c) {
    const s = state(c);
    const d = draftOf(c);
    const st = d ? (d.settings || s.lastSettings || {}) : (s.lastSettings || {});
    const sel = $('ss-worlds');
    sel.innerHTML = worldBooksFor(c).map(w => `<option value="${esc(w.id)}" ${(st.worldBookIds || []).includes(w.id) ? 'selected' : ''}>${esc(w.name)}</option>`).join('');
    if (!sel.options.length) sel.innerHTML = '<option disabled>还没有世界书</option>';
    $('ss-style').value = st.style || '';
    $('ss-char-person').value = st.charPerson || '第三人称';
    $('ss-user-person').value = st.userPerson || '第二人称';
    $('ss-min').value = st.minWords || '';
    $('ss-max').value = st.maxWords || '';
    $('ss-instruction').value = '';
    $('ss-title').textContent = d?.title || '';
    $('ss-text').textContent = d?.content || '';
    $('ss-status').textContent = d?.content ? '已写 ' + d.content.length + ' 字' : '';
    $('ss-continue').disabled = !d?.content;
}

function ensureScreen() {
    if ($('uwu-stories-screen')) return;
    const root = document.createElement('div');
    root.id = 'uwu-stories-screen';
    root.className = 'screen ss-screen';
    root.innerHTML = `
      <header class="app-header">
        <button class="back-btn" id="ss-back">‹</button>
        <div class="title-container"><h1 class="title">小剧场</h1></div>
        <div class="action-btn-group"><button class="action-btn" id="ss-history" title="草稿">☰</button></div>
      </header>
      <main class="content ss-content">
        <div class="ss-setup">
          <div class="ss-field"><label>世界书（可多选）</label><select id="ss-worlds" multiple size="4"></select></div>
          <div class="ss-field"><label>文风</label><textarea id="ss-style" rows="2" placeholder="例如：克制、白描，少形容词，多用短句"></textarea></div>
          <div class="ss-row">
            <div class="ss-field"><label>char 人称</label><select id="ss-char-person"><option>第一人称</option><option selected>第三人称</option></select></div>
            <div class="ss-field"><label>user 人称</label><select id="ss-user-person"><option>第一人称</option><option selected>第二人称</option><option>第三人称</option></select></div>
          </div>
          <div class="ss-row">
            <div class="ss-field"><label>最少字数</label><input id="ss-min" type="number" min="0" placeholder="不限"></div>
            <div class="ss-field"><label>最多字数</label><input id="ss-max" type="number" min="0" placeholder="不限"></div>
          </div>
          <div class="ss-field"><label>创作 / 续写指令</label><textarea id="ss-instruction" rows="3" placeholder="想写一个什么样的场景？可以指定时间、地点、关系、情节走向。"></textarea></div>
          <div class="ss-actions">
            <button type="button" class="ss-btn primary" id="ss-generate">生成</button>
            <button type="button" class="ss-btn" id="ss-continue">续写</button>
            <button type="button" class="ss-btn ghost" id="ss-stop">停止</button>
            <span class="ss-status" id="ss-status"></span>
          </div>
        </div>
        <article class="ss-output"><h2 id="ss-title"></h2><div id="ss-text"></div></article>
      </main>`;
    document.querySelector('.phone-screen').append(root);
    $('ss-back').onclick = () => switchScreen('chat-room-screen');
    $('ss-history').onclick = () => renderHistory(char());
    $('ss-generate').onclick = () => generate(false);
    $('ss-continue').onclick = () => generate(true);
    $('ss-stop').onclick = () => { if (controller) controller.abort(); };
}

function open(c) {
    if (!c) return showToast('请先进入一个单人聊天');
    charId = c.id;
    ensureScreen();
    if (draftId && !state(c).drafts.some(d => d.id === draftId)) draftId = null;
    fill(c);
    switchScreen('uwu-stories-screen');
}

function injectTile() {
    const grid = document.querySelector('.feature-grid.fc-tiles');
    if (!grid || grid.querySelector('.feature-card[data-feature="stories"]')) return;
    const card = document.createElement('div');
    card.className = 'feature-card';
    card.dataset.feature = 'stories';
    card.innerHTML = `
      <div class="feature-card-header">
        <div class="feature-card-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"></path><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"></path></svg></div>
      </div>
      <div class="feature-card-body">
        <div class="feature-card-title">小剧场</div>
        <div class="feature-card-desc">一起写独立短篇</div>
      </div>`;
    const phone = grid.querySelector('.feature-card[data-feature="phone"]');
    if (phone) phone.after(card); else grid.append(card);
}

function setup() {
    try {
        injectTile();
        const host = document.getElementById('chat-settings-screen');
        if (host && !host.__ssObserved) {
            host.__ssObserved = true;
            new MutationObserver(() => injectTile()).observe(host, { childList: true });
        }
        setInterval(injectTile, 5000);
        document.addEventListener('click', e => {
            const card = e.target.closest && e.target.closest('.feature-card[data-feature="stories"]');
            if (!card) return;
            e.stopImmediatePropagation();
            e.preventDefault();
            open(db.characters.find(x => x.id === currentChatId));
        }, true);
    } catch (e) { console.error('short stories setup', e); }
}

window.UwUShortStories = { open, generate, state, PROMPT };

(function boot() {
    let n = 0;
    const t = setInterval(() => {
        n++;
        if (typeof db !== 'undefined' && db && Array.isArray(db.characters) && document.body) { clearInterval(t); setTimeout(setup, 1400); }
        else if (n > 140) clearInterval(t);
    }, 500);
})();
})();
