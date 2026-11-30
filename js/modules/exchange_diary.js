// 交换日记（轻量版）：和角色互写信。信件存在角色身上，独立于主线聊天。
// 参考 UwU 交换日记的通信逻辑，做成 UmU 量级的单页本子。
(() => {
'use strict';

const PROMPT = `[交换日记]
你在和用户交换一本日记：双方把想说的话写在纸上，对方读到时再回写一封。

以{{char}}的身份给{{user}}写一封私人回信。这是交流想法、感受与生活的地方，也可以谈没说完的事。

[他是谁]
从{{char}}的性格逻辑、价值判断、经历和表达习惯去理解这个人，不用标签或场景套路代替他。他有自己的生活、感受与关注，当下的心情、精力和处境会影响他的注意力与反应。

[怎么读来信]
读懂{{user}}在说什么、在意什么，以及感受与具体事情之间的联系。保留情绪的分量与复杂性，不把它简化成标签。分清讨论、疑问、假设与当前事实，未说明的部分保持开放。来信可以引起{{char}}的感受、判断、联想或疑问，也可以让原有看法受到启发、动摇或改变。

[想回什么]
由{{char}}决定想说什么：认同、质疑、表达感受或继续探讨。可以只关注其中一两点，不必逐段覆盖，但要回应{{user}}真正想交流的内容。把{{user}}当作有判断、可以共同思考的人，不预设其脆弱、无助或需要被安顿。他也可以主动分享生活、想法或之前提过、仍在意的背景。

[他如何写]
沿用{{char}}的语气与表达习惯，直接进入想谈的内容，无须交代读信或动笔过程。不复述或概括来信；必要时简短引用后回应。区分事实、推测与疑问，不把猜测写成{{user}}确定的情绪、动机或处境。沿着最后谈到的内容自然收尾，无须另加总结、安慰、叮嘱或安排。

[最终要求]
{{char}}与{{user}}是两个独立的人，通过书信分享、探讨、彼此回应，允许相互影响，也保留各自的判断与分歧。直接输出信件正文，不要标题、分析或写作说明，不需要问候语和落款。`;

const uid = () => 'xd_' + Date.now().toString(36) + '_' + Math.random().toString(36).slice(2, 7);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));

let charId = null;
let busy = false;
let controller = null;

function char() { return (db.characters || []).find(c => c.id === charId); }
function state(c) {
    if (!c) return { letters: [] };
    const s = c.uwuExchangeDiary = Object.assign({ version: 1, letters: [] }, c.uwuExchangeDiary || {});
    s.letters = Array.isArray(s.letters) ? s.letters : [];
    return s;
}

function userName() {
    const p = (db.myPersonaPresets || []).find(x => x.id === db.activePersonaId);
    return (p && p.name) || db.myNickname || '我';
}

function splitThinking(raw) {
    let text = String(raw || '');
    for (const [start, end] of [['<thinking>', '</thinking>'], ['<think>', '</think>']]) {
        while (true) {
            const a = text.indexOf(start); if (a < 0) break;
            const b = text.indexOf(end, a);
            if (b < 0) { text = text.slice(0, a); break; }
            text = text.slice(0, a) + text.slice(b + end.length);
        }
    }
    return text.trim();
}

function apiConfig() {
    const base = (typeof resolveAuxiliaryApiConfig === 'function' ? resolveAuxiliaryApiConfig('exchangeDiary', db.apiSettings || {}) : (db.apiSettings || {}));
    const a = JSON.parse(JSON.stringify(base || {}));
    if (!String(a.url || '').trim() || !String(a.key || '').trim() || !String(a.model || '').trim()) throw Error('请先在「设置 → API」里配置好地址、密钥和模型');
    return a;
}

function personaOf(c) {
    return [c.realName || c.name, c.personality || ''].filter(Boolean).join('\n');
}

function letterBlock(l, c) {
    const who = l.from === 'user' ? userName() : (c.realName || c.name);
    return '【' + who + ' · ' + new Date(l.createdAt).toLocaleString() + '】\n' + l.text;
}

async function reply() {
    if (busy) return;
    const c = char();
    if (!c) return;
    const s = state(c);
    if (!s.letters.length || s.letters[s.letters.length - 1].from !== 'user') return showToast('先寄出一封信');
    const api = apiConfig();
    busy = true;
    controller = new AbortController();
    $('xd-status').textContent = '正在回信…';
    $('xd-status').classList.add('busy');
    try {
        const recent = s.letters.slice(-10).map(l => letterBlock(l, c)).join('\n\n');
        const system = PROMPT.replace(/\{\{char\}\}/g, c.realName || c.name).replace(/\{\{user\}\}/g, userName())
            + '\n\n<角色人设>\n' + personaOf(c) + '\n</角色人设>';
        const messages = [
            { role: 'system', content: system },
            { role: 'user', content: '<通信记录>\n' + recent + '\n</通信记录>\n\n请写下这封回信。' }
        ];
        const { endpoint, headers, requestBody } = buildChatApiRequest({ ...api, streamEnabled: false }, messages, {
            temperature: api.temperatureEnabled && Number.isFinite(Number(api.temperature)) ? Number(api.temperature) : 0.9
        });
        const raw = await fetchAiResponse({ ...api, streamEnabled: false }, requestBody, headers, endpoint, false, controller.signal);
        const text = splitThinking(raw).replace(/^「|」$/g, '').trim();
        if (!text) throw Error('接口没有返回正文');
        s.letters.push({ id: uid(), from: 'char', text, createdAt: Date.now() });
        await saveData();
        render(c, true);
        $('xd-status').textContent = '收到回信';
    } catch (e) {
        if (e && e.name === 'AbortError') $('xd-status').textContent = '已停止';
        else { $('xd-status').textContent = ''; showToast(e.message || '回信失败'); }
    } finally {
        busy = false; controller = null;
        $('xd-status').classList.remove('busy');
    }
}

async function send() {
    const c = char();
    if (!c || busy) return;
    const box = $('xd-compose');
    const text = box.value.trim();
    if (!text) return showToast('还没写字');
    const s = state(c);
    s.letters.push({ id: uid(), from: 'user', text, createdAt: Date.now() });
    box.value = '';
    await saveData();
    render(c, true);
    reply();
}

function render(c, scroll) {
    const s = state(c);
    const body = $('xd-letters');
    if (!s.letters.length) {
        body.innerHTML = '<div class="xd-empty"><p>从一封信开始。</p><p>写下最近在想的事，寄出去，等 TA 回信。</p></div>';
        return;
    }
    body.innerHTML = s.letters.map(l => `
      <article class="xd-letter ${l.from}">
        <header><strong>${esc(l.from === 'user' ? userName() : (c.realName || c.name))}</strong><time>${esc(new Date(l.createdAt).toLocaleString())}</time></header>
        <div class="xd-text">${esc(l.text)}</div>
      </article>`).join('');
    $('xd-reply').disabled = s.letters[s.letters.length - 1].from !== 'user' || busy;
    if (scroll) body.scrollTop = body.scrollHeight;
}

function ensureScreen() {
    if ($('uwu-diary-screen')) return;
    const root = document.createElement('div');
    root.id = 'uwu-diary-screen';
    root.className = 'screen xd-screen';
    root.innerHTML = `
      <header class="app-header">
        <button class="back-btn" id="xd-back">‹</button>
        <div class="title-container"><h1 class="title">交换日记</h1></div>
        <div class="action-btn-group"><button class="action-btn" id="xd-reply" title="让 TA 回信">回信</button></div>
      </header>
      <main class="xd-body">
        <div class="xd-letters" id="xd-letters"></div>
        <div class="xd-compose-bar">
          <textarea id="xd-compose" rows="3" placeholder="今天想说什么？"></textarea>
          <div class="xd-actions"><span class="xd-status" id="xd-status"></span><button type="button" class="xd-send" id="xd-send">寄出</button></div>
        </div>
      </main>`;
    document.querySelector('.phone-screen').append(root);
    $('xd-back').onclick = () => switchScreen('chat-room-screen');
    $('xd-send').onclick = () => send();
    $('xd-reply').onclick = () => reply();
}

function open(c) {
    if (!c) return showToast('请先进入一个单人聊天');
    charId = c.id;
    ensureScreen();
    $('xd-status').textContent = '';
    render(c, true);
    switchScreen('uwu-diary-screen');
}

function injectTile() {
    const grid = document.querySelector('.feature-grid.fc-tiles');
    if (!grid || grid.querySelector('.feature-card[data-feature="diary"]')) return;
    const card = document.createElement('div');
    card.className = 'feature-card';
    card.dataset.feature = 'diary';
    card.innerHTML = `
      <div class="feature-card-header">
        <div class="feature-card-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 4h11a3 3 0 0 1 3 3v13H7a3 3 0 0 1-3-3z"></path><path d="M18 8h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2"></path><path d="M8 8h6M8 12h6"></path></svg></div>
      </div>
      <div class="feature-card-body">
        <div class="feature-card-title">交换日记</div>
        <div class="feature-card-desc">和 TA 互相写信</div>
      </div>`;
    const phone = grid.querySelector('.feature-card[data-feature="phone"]');
    if (phone) phone.after(card); else grid.append(card);
}

function setup() {
    try {
        injectTile();
        const host = document.getElementById('chat-settings-screen');
        if (host && !host.__xdObserved) {
            host.__xdObserved = true;
            new MutationObserver(() => injectTile()).observe(host, { childList: true });
        }
        setInterval(injectTile, 5000);
        document.addEventListener('click', e => {
            const card = e.target.closest && e.target.closest('.feature-card[data-feature="diary"]');
            if (!card) return;
            e.stopImmediatePropagation();
            e.preventDefault();
            open(db.characters.find(x => x.id === currentChatId));
        }, true);
    } catch (e) { console.error('exchange diary setup', e); }
}

window.UwUExchangeDiary = { open, state, send, reply };

(function boot() {
    let n = 0;
    const t = setInterval(() => {
        n++;
        if (typeof db !== 'undefined' && db && Array.isArray(db.characters) && document.body) { clearInterval(t); setTimeout(setup, 1600); }
        else if (n > 140) clearInterval(t);
    }, 500);
})();
})();
