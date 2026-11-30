/* ===== 置顶消息：长按气泡置顶 / 取消置顶，顶部折叠条，每次请求都会告诉角色 =====
 * 数据：chat.pinnedMessages = [{ id, msgId, sender:'user'|'assistant', name, text, at }]（按置顶先后，最新在最后）
 * 设置：chat.pinEnabled / chat.pinOffset(px) / chat.pinTheme('day'|'night') / chat.pinCss('' = 默认)
 * 角色也可以用隐藏指令置顶 / 取消置顶（见 pinHandleAiItem）
 */
(function () {
    'use strict';
    const MAX = 5;
    const DEFAULT_OFFSET = 8;

    const PIN_D = 'M5.9 14.38c-2-2-3-3.01-2.76-4.09c.24-1.07 1.57-1.55 4.25-2.5l5.34-1.91l.22-.08a2 2 0 0 0 1.23-1.82q.03-.49.06-.62a2 2 0 0 1 3.22-1.2l.45.44l3.42 3.43c.33.33.5.5.6.62a2 2 0 0 1-1.04 3.1c-.15.04-.38.08-.85.14l-.3.05a2 2 0 0 0-1.5 1.37l-2.13 5.37c-1.01 2.56-1.52 3.84-2.58 4.05c-1.05.22-2.02-.75-3.97-2.7z';
    const ICON_PIN = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M0 0h24v24H0z" fill="none"/><g fill="none"><path fill="currentColor" d="${PIN_D}" opacity=".2"/><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="${PIN_D}M1.8 22.2l5.97-5.96"/></g></svg>`;
    const ICON_UNPIN = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M0 0h24v24H0z" fill="none"/><g fill="none"><path fill="currentColor" d="${PIN_D}" opacity=".2"/><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="m2.7 2.7l18.6 18.6M7.62 7.74l-.18.07c-2.7.94-4.04 1.42-4.29 2.5c-.24 1.07.76 2.08 2.78 4.1l3.64 3.64c1.94 1.94 2.91 2.9 3.97 2.69c1.05-.22 1.56-1.49 2.58-4.03l.16-.4M1.8 22.2l5.97-5.96m2.8-9.6l2.16-.77l.21-.08a2 2 0 0 0 1.22-1.58l.02-.23c.02-.34.04-.51.06-.62a2 2 0 0 1 3.22-1.2l.44.44l3.43 3.42c.33.34.5.5.6.63a2 2 0 0 1-1.04 3.1c-.15.04-.38.08-.85.14l-.3.05a2 2 0 0 0-1.5 1.36l-.9 2.25"/></g></svg>`;
    const ICON_CARD = ICON_PIN;
    const ICON_EYE = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M0 0h24v24H0z" fill="none"/><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="M2.5 12S6 5.5 12 5.5S21.5 12 21.5 12S18 18.5 12 18.5S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.8"/></g></svg>`;
    const ICON_EYE_OFF = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M0 0h24v24H0z" fill="none"/><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5"><path d="M3 3l18 18M10.6 5.7A9.6 9.6 0 0 1 12 5.5C18 5.5 21.5 12 21.5 12a17 17 0 0 1-3 3.9M6.3 6.8C3.9 8.6 2.5 12 2.5 12S6 18.5 12 18.5c1.5 0 2.8-.4 4-1M9.9 9.9a2.8 2.8 0 0 0 4.2 3.7"/></g></svg>`;
    const ICON_FOLD = `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 15l6-6 6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

    const DEFAULT_CSS = `/* 置顶框样式：可以直接改变量，也可以按类名自己写样式
   .pin-bar      整个置顶区域（.pin-day 日间 / .pin-night 夜间 / .is-open 已展开）
   .pin-surface  底色那一整块（面板）
   .pin-card     最上面一条（折叠、展开都是它，位置固定）
   .pin-shadow   折叠时卡片下方的叠影（2 条以上才有）
   .pin-list     展开后，其余几条所在的列表
   .pin-item     展开后，下面的每一条
   .pin-ico      左侧图标
   .pin-name     昵称
   .pin-text     内容
   .pin-remove   移除按钮（.is-confirm 为二次确认状态）
   .pin-fold     底部收起按钮 */
.pin-bar.pin-day {
  --pin-panel: #e0e0e0;
  --pin-card: #ffffff;
  --pin-text: #1f1f1f;
  --pin-name: #1f1f1f;
  --pin-icon: #FDBA07;
  --pin-remove: #556e96;
  --pin-confirm-bg: #ececec;
  --pin-confirm-text: #111111;
  --pin-fold-bg: #d2d2d2;
  --pin-fold-icon: #111111;
  --pin-radius: 12px;
  --pin-panel-radius: 8px;
  --pin-font-size: 13px;
}
.pin-bar.pin-night {
  --pin-panel: #111111;
  --pin-card: #2c2c2c;
  --pin-text: #dcdcdc;
  --pin-name: #dcdcdc;
  --pin-icon: #c99d2e;
  --pin-remove: #7e8cab;
  --pin-confirm-bg: #3b3b3b;
  --pin-confirm-text: #ececec;
  --pin-fold-bg: #1e1e1e;
  --pin-fold-icon: #dcdcdc;
  --pin-radius: 12px;
  --pin-panel-radius: 8px;
  --pin-font-size: 13px;
}
`;

    // ---------- 数据 ----------
    const chatNow = () => {
        try {
            if (typeof currentChatId === 'undefined' || !currentChatId) return null;
            return currentChatType === 'private' ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
        } catch (e) { return null; }
    };
    const pins = c => { if (!Array.isArray(c.pinnedMessages)) c.pinnedMessages = []; return c.pinnedMessages; };
    const enabled = c => !!(c && c.pinEnabled);
    const flat = s => String(s == null ? '' : s).replace(/\s+/g, ' ').trim();
    const save = () => { try { if (typeof saveData === 'function') return saveData(); } catch (e) {} };
    const uid = () => 'pin_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);

    // 显示用：优先备注，和聊天气泡里的叫法一致
    const myNameOf = c => (c.myRemarkName && c.myRemarkName.trim()) || c.myName || '我';
    const charNameOf = c => (c.remarkName && c.remarkName.trim()) || c.realName || c.name || '对方';
    const shownName = (c, p) => c ? (p.sender === 'user' ? myNameOf(c) : charNameOf(c)) : (p.name || '');

    function plainText(message) {
        const c = String(message.content || '');
        if (message.parts && message.parts.some(p => p.type === 'image') && !/^\[/.test(c)) return '[图片]';
        let m = c.match(/^\[[^\[\]]*?的(?:消息|訊息|信息)[：:]([\s\S]*)\]$/);
        if (m) return flat(m[1]).slice(0, 200);
        m = c.match(/^\[[^\[\]]*?的(?:语音|語音)[：:]([\s\S]*)\]$/);
        if (m) return '[语音] ' + flat(m[1]).slice(0, 190);
        if (/表情包[：:]/.test(c)) return '[表情包]';
        return flat(c.replace(/^\[|\]$/g, '')).slice(0, 200);
    }

    // 简繁互通地比对（只用来找消息，不改任何显示的文字）
    const zhS = s => (typeof zhToSimplified === 'function' ? zhToSimplified(s) : String(s == null ? '' : s));
    const looseHit = (text, key) => { const a = zhS(text), b = zhS(key); return !!b && (a === b || a.includes(b) || (b.length > 12 && b.includes(a.slice(0, 12)))); };

    const isPinnedMsg = (c, msgId) => pins(c).some(p => p.msgId === msgId);

    // 气泡被编辑后，置顶里的文字跟着变。
    // 每条置顶记一份 srcText（置顶时原消息的文字）：原消息现在的文字和它不一样，才视为“被编辑过”并更新；
    // 角色自己置顶时写的摘要，只要原消息没被改就不会被动到。
    function syncPins(c) {
        let changed = false;
        const hist = c.history || [];
        pins(c).forEach(p => {
            if (!p.msgId) return;
            const m = hist.find(x => x.id === p.msgId);
            if (!m || m.isWithdrawn) return;
            const t = plainText(m);
            if (p.srcText === undefined) { p.srcText = t; changed = true; return; }
            if (t && t !== p.srcText) { p.srcText = t; p.text = t; changed = true; }
        });
        return changed;
    }

    function addPin(c, entry, opts) {
        opts = opts || {};
        const list = pins(c);
        if (entry.msgId && list.some(p => p.msgId === entry.msgId)) return 'dup';
        if (list.length >= MAX) {
            if (!opts.autoReplace) {
                if (!confirm(`最多置顶 ${MAX} 条，是否替换最早的那一条？`)) return 'cancel';
            }
            list.shift();
        }
        list.push(Object.assign({ id: uid(), at: Date.now() }, entry));
        return 'ok';
    }

    // 聊天里留一条小字通知：「xx置顶了一条消息」「xx移除了一条置顶消息」（只显示，不会发给角色）
    function notify(c, who, added, text) {
        try {
            if (!c || !Array.isArray(c.history)) return;
            const name = who === 'user' ? '我' : charNameOf(c);
            const m = { id: `msg_pin_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, role: 'system', content: `[system-display:${name}${added ? '置顶了一条消息' : '移除了一条置顶消息'}]`, parts: [], timestamp: Date.now(), isContextDisabled: true };
            c.history.push(m);
            // 用户的操作还要让角色知道（和拍一拍一样，写一条只给角色看的系统提示）；角色自己的操作他本来就知道
            if (who === 'user') {
                const clip = String(text || '').replace(/\s+/g, ' ').slice(0, 60);
                const ctx = `[system: ${c.myName || '用户'}${added ? '置顶了' : '移除了'}一条${added ? '消息' : '置顶消息'}${clip ? '：“' + clip + '”' : ''}。当前置顶列表见上方的置顶消息，自然留意即可，不必刻意回应。]`;
                c.history.push({ id: `msg_pin_ctx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`, role: 'user', content: ctx, parts: [{ type: 'text', text: ctx }], timestamp: Date.now() });
            }
            if (typeof addMessageBubble === 'function' && typeof currentChatId !== 'undefined' && currentChatId === c.id) addMessageBubble(m, c.id, 'private');
        } catch (e) { console.warn('[pin notify]', e); }
    }

    function togglePinMessage(messageId) {
        const c = chatNow(); if (!c || !enabled(c)) return;
        const msg = (c.history || []).find(m => m.id === messageId); if (!msg) return;
        const list = pins(c);
        const idx = list.findIndex(p => p.msgId === messageId);
        if (idx >= 0) {
            const gone = list[idx];
            list.splice(idx, 1);
            notify(c, 'user', false, gone && gone.text);
            if (typeof showToast === 'function') showToast('已移除置顶');
        } else {
            const mine = msg.role === 'user';
            const r = addPin(c, { msgId: messageId, sender: mine ? 'user' : 'assistant', name: mine ? myNameOf(c) : charNameOf(c), text: plainText(msg) });
            if (r !== 'ok') return;
            notify(c, 'user', true, plainText(msg));
            if (typeof showToast === 'function') showToast('已置顶');
            state.justAdded = true;
        }
        save(); render();
    }

    // ---------- 长按菜单 ----------
    window.pinMenuItems = function (chat, message) {
        if (!enabled(chat) || chat.type === 'group') return [];
        const pinned = isPinnedMsg(chat, message.id);
        const out = [{ label: pinned ? '移除置顶' : '置顶', icon: pinned ? ICON_UNPIN : ICON_PIN, action: () => togglePinMessage(message.id) }];
        if (pins(chat).length) out.push({ label: chat.pinHidden ? '显示置顶框' : '隐藏置顶框', icon: chat.pinHidden ? ICON_EYE : ICON_EYE_OFF, action: () => togglePinHidden() });
        return out;
    };
    window.pinMenuItem = function (chat, message) { return window.pinMenuItems(chat, message)[0] || null; };
    function togglePinHidden(force) {
        const c = chatNow(); if (!c || !enabled(c)) return;
        c.pinHidden = typeof force === 'boolean' ? force : !c.pinHidden;
        save(); render();
        if (typeof showToast === 'function') showToast(c.pinHidden ? '已隐藏置顶框' : '已显示置顶框');
    }

    // ---------- 渲染 ----------
    const state = { open: false, justAdded: false, confirmId: null };

    function h(tag, cls, text) {
        const e = document.createElement(tag);
        if (cls) e.className = cls;
        if (text != null) e.textContent = text;
        return e;
    }
    function iconEl() { const s = h('span', 'pin-ico'); s.innerHTML = ICON_CARD; return s; }
    function lineEl(p) {
        const wrap = h('span', 'pin-line');
        wrap.appendChild(h('span', 'pin-name', shownName(chatNow(), p)));
        wrap.appendChild(h('span', 'pin-colon', ':'));
        wrap.appendChild(h('span', 'pin-text', p.text || ''));
        return wrap;
    }

    function applyUserCss(c) {
        let st = document.getElementById('pin-user-css');
        const css = c && c.pinCss ? String(c.pinCss) : '';
        if (!css.trim()) { if (st) st.remove(); return; }
        if (!st) { st = document.createElement('style'); st.id = 'pin-user-css'; document.head.appendChild(st); }
        st.textContent = css;
    }

    function removeBar() {
        const old = document.getElementById('pin-bar');
        if (old) old.remove();
        const st = document.getElementById('pin-user-css');
        if (st) st.remove();
    }

    function render() {
        const c = chatNow();
        try { if (c && syncPins(c)) save(); } catch (e) { console.warn('[pin sync]', e); }
        const host = document.querySelector('#chat-room-screen .content');
        if (!host) return;
        if (!c || !enabled(c) || c.pinHidden || !pins(c).length) { state.open = false; removeBar(); return; }
        applyUserCss(c);
        const list = pins(c).slice().reverse(); // 最新在最上面
        let bar = document.getElementById('pin-bar');
        const fresh = !bar;
        if (!bar) { bar = h('div', 'pin-bar'); bar.id = 'pin-bar'; host.insertBefore(bar, host.firstChild); }
        bar.className = 'pin-bar ' + (c.pinTheme === 'night' ? 'pin-night' : 'pin-day') + (state.open ? ' is-open' : '') + (list.length > 1 ? ' has-stack' : '');
        const off = Number.isFinite(Number(c.pinOffset)) ? Number(c.pinOffset) : DEFAULT_OFFSET;
        bar.style.setProperty('--pin-top', off + 'px');
        bar.innerHTML = '';

        const surface = h('div', 'pin-surface');
        // 移除按钮：第一次点变成“移除置顶”，再点才真的移除
        const makeRemove = (p, rowEl) => {
            const rm = h('button', 'pin-remove', state.confirmId === p.id ? '移除置顶' : '移除');
            rm.type = 'button';
            if (state.confirmId === p.id) rm.classList.add('is-confirm');
            rm.addEventListener('click', ev => {
                ev.stopPropagation();
                if (state.confirmId !== p.id) {
                    state.confirmId = p.id;
                    surface.querySelectorAll('.pin-remove').forEach(b => { b.classList.remove('is-confirm'); b.textContent = '移除'; });
                    rm.classList.add('is-confirm'); rm.textContent = '移除置顶';
                    return;
                }
                state.confirmId = null;
                rowEl.classList.add('is-leaving');
                setTimeout(() => removeById(p.id), 260);
            });
            return rm;
        };
        // 最上面一条：固定不动，折叠和展开都是它；展开时右侧出现“移除”
        const top = h('div', 'pin-top');
        if (list.length > 1) top.appendChild(h('div', 'pin-shadow'));
        const card = h('div', 'pin-card' + (state.justAdded ? ' is-new' : ''));
        card.setAttribute('role', 'button');
        card.appendChild(iconEl());
        card.appendChild(lineEl(list[0]));
        card.appendChild(makeRemove(list[0], card));
        card.addEventListener('click', () => { if (!state.open) setOpen(true); else jumpTo(list[0]); });
        top.appendChild(card);
        surface.appendChild(top);

        // 其余几条 + 收起按钮：从最上面一条下方滑出 / 滑回
        const lw = h('div', 'pin-list-wrap');
        const li = h('div', 'pin-list-inner');
        const ul = h('div', 'pin-list');
        list.slice(1).forEach((p, i) => {
            const it = h('div', 'pin-item');
            it.style.setProperty('--i', i);
            it.dataset.pinId = p.id;
            it.appendChild(iconEl());
            it.appendChild(lineEl(p));
            it.appendChild(makeRemove(p, it));
            it.addEventListener('click', () => jumpTo(p));
            ul.appendChild(it);
        });
        li.appendChild(ul);
        const fold = h('button', 'pin-fold'); fold.type = 'button'; fold.setAttribute('aria-label', '收起'); fold.innerHTML = ICON_FOLD;
        fold.addEventListener('click', () => setOpen(false));
        li.appendChild(fold);
        lw.appendChild(li);
        surface.appendChild(lw);
        bar.appendChild(surface);
        state.justAdded = false;
        if (fresh) bar.classList.add('is-fresh');
    }

    // 点击置顶内容：跳到原消息（已经渲染就直接滚过去；没渲染就用搜索的定位逻辑载入）
    function jumpTo(p) {
        const c = chatNow(); if (!c || !p) return;
        if (!p.msgId) { if (typeof showToast === 'function') showToast('这条是角色自己置顶的内容，没有对应的原消息'); return; }
        if (!(c.history || []).some(m => m.id === p.msgId)) { if (typeof showToast === 'function') showToast('找不到原消息（可能已被删除）'); return; }
        setOpen(false);
        const area = document.getElementById('message-area');
        const el = area && area.querySelector('.message-wrapper[data-id="' + p.msgId + '"]');
        if (el) {
            el.scrollIntoView({ block: 'center', behavior: 'smooth' });
            el.classList.remove('search-jump-flash'); void el.offsetWidth; el.classList.add('search-jump-flash');
            setTimeout(() => el.classList.remove('search-jump-flash'), 3200);
        } else if (window.SearchSystem && typeof SearchSystem.jumpToMessage === 'function') {
            SearchSystem.jumpToMessage(currentChatId, currentChatType, p.msgId);
        }
    }

    function setOpen(v) {
        state.open = !!v; state.confirmId = null;
        const bar = document.getElementById('pin-bar');
        if (!bar) return;
        bar.classList.toggle('is-open', state.open);
        bar.querySelectorAll('.pin-remove').forEach(b => { b.classList.remove('is-confirm'); b.textContent = '移除'; });
    }

    function removeById(id) {
        const c = chatNow(); if (!c) return;
        const list = pins(c); const i = list.findIndex(p => p.id === id);
        if (i >= 0) { const gone = list[i]; list.splice(i, 1); notify(c, 'user', false, gone && gone.text); save(); }
        if (!list.length) state.open = false;
        render();
        if (list.length && state.open) { const b = document.getElementById('pin-bar'); if (b) b.classList.add('is-open'); }
    }

    // 点别处取消“移除置顶”确认
    document.addEventListener('pointerdown', e => {
        if (!state.confirmId) return;
        if (e.target.closest && e.target.closest('.pin-remove')) return;
        state.confirmId = null;
        document.querySelectorAll('#pin-bar .pin-remove').forEach(b => { b.classList.remove('is-confirm'); b.textContent = '移除'; });
    }, true);

    window.pinRender = render;

    // 进入聊天室时重画
    (function hookOpen() {
        const o = window.openChatRoom;
        if (typeof o !== 'function' || o.__pin) return;
        const w = function () {
            state.open = false; state.confirmId = null;
            const r = o.apply(this, arguments);
            try { render(); } catch (e) { console.warn('[pin]', e); }
            return r;
        };
        w.__pin = true;
        window.openChatRoom = w;
    })();

    // 编辑气泡保存后：置顶内容同步更新
    (function hookEdit() {
        const wrap = () => {
            const o = window.saveMessageEdit;
            if (typeof o !== 'function') return false;
            if (o.__pin) return true;
            const w = async function () {
                const r = await o.apply(this, arguments);
                try { render(); } catch (e) { console.warn('[pin edit sync]', e); }
                return r;
            };
            w.__pin = true;
            window.saveMessageEdit = w;
            return true;
        };
        if (!wrap()) {
            document.addEventListener('DOMContentLoaded', wrap);
            window.addEventListener('load', wrap);
            setTimeout(wrap, 0);
        }
    })();

    // ---------- 角色：隐藏指令 ----------
    const ADD_RE = /\[([^\[\]：:]{1,40}?)置[顶頂]了(?:消息|訊息|信息)[：:]\s*([\s\S]+?)\]/;
    const DEL_RE = /\[([^\[\]：:]{1,40}?)取消置[顶頂][：:]\s*([\s\S]+?)\]/;
    window.pinHandleAiItem = function (chat, text, chatId, chatType, item) {
        try {
            if (chatType !== 'private' || !enabled(chat)) return false;
            const raw = String(text || '');
            let touched = false;
            let rest = raw;
            const add = rest.match(ADD_RE);
            if (add) {
                // 只能置顶聊天记录里已经存在的消息：按原文（可只写开头一段）从最近往前找
                const key = flat(add[2]).replace(/^["“「『]|["”」』]$/g, '');
                if (key.length >= 2) {
                    const hist = chat.history || [];
                    for (let i = hist.length - 1; i >= 0; i--) {
                        const m = hist[i];
                        if (!m || m.isWithdrawn || /^\[(?:system|system-display):/.test(String(m.content || ''))) continue;
                        const pt = plainText(m);
                        if (pt && (pt === key || pt.includes(key) || (key.length > 12 && key.includes(pt.slice(0, 12))) || looseHit(pt, key))) {
                            const mine = m.role === 'user';
                            addPin(chat, { msgId: m.id, sender: mine ? 'user' : 'assistant', name: mine ? myNameOf(chat) : charNameOf(chat), text: pt }, { autoReplace: true });
                            notify(chat, 'ai', true);
                            touched = true;
                            break;
                        }
                    }
                }
                rest = rest.replace(ADD_RE, '');
            }
            const del = rest.match(DEL_RE);
            if (del) {
                const key = flat(del[2]);
                const list = pins(chat);
                let idx = -1;
                if (/^\d+$/.test(key)) idx = Number(key) - 1;
                else idx = list.findIndex(p => p.text.includes(key) || looseHit(p.text, key));
                if (idx >= 0 && idx < list.length) { list.splice(idx, 1); notify(chat, 'ai', false); touched = true; }
                rest = rest.replace(DEL_RE, '');
            }
            if (!add && !del) return false;
            if (touched) { save(); if (currentChatId === chatId) render(); }
            rest = rest.trim();
            if (rest && item && typeof item === 'object') { item.content = rest; return false; }
            return true;
        } catch (e) { return false; }
    };

    // ---------- 提示词：每次都把置顶内容送给角色 ----------
    // 由 chat_ai_prompt.js 的 collectFeaturePrompts() 统一调用，放在「互动功能」区里（不再自己包装 generatePrivateSystemPrompt）
    window.pinPromptText = function (c) {
        if (!enabled(c)) return '';
        const list = pins(c);
        const R = c.realName || c.name || '你';
        let s = '<置顶消息>\n';
        if (list.length) {
            s += `聊天顶部有 ${list.length} 条置顶（我和你都能加或移除，序号越大越新），请一直记着，可当作提醒、约定或重点：\n`;
            s += list.map((p, i) => `${i + 1}. ${p.sender === 'user' ? (c.myName || '我') : R}：${p.text}`).join('\n') + '\n';
        } else {
            s += '聊天顶部目前没有置顶消息。\n';
        }
        s += `你也可以用单独一条隐藏指令（不显示在聊天里）置顶/取消。只能置顶聊天记录里已有的消息，写原文（可只写开头）；最多 ${MAX} 条，超出时替换最早的：\n`;
        s += `置顶：[${R}置顶了消息：那条消息的原文]　取消置顶：[${R}取消置顶：序号]\n`;
        s += '对方让你提醒/记住某事，或出现需要一直记着的约定、待办时，必须输出置顶指令，光说“我会提醒你”不会生效；有具体日期的事仍按日历规则写进日历（也可同时置顶）；事情完成后取消置顶。\n';
        s += '</置顶消息>';
        return s;
    };

    // ---------- 聊天设置（读 / 写） ----------
    const $ = id => document.getElementById(id);
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
    try { if (typeof globalSettingKeys !== 'undefined' && Array.isArray(globalSettingKeys) && globalSettingKeys.indexOf('pinPresets') < 0) globalSettingKeys.push('pinPresets'); } catch (e) {}
    const presets = () => { if (!Array.isArray(db.pinPresets)) db.pinPresets = []; return db.pinPresets; };
    const toast = m => { if (typeof showToast === 'function') showToast(m); };

    function syncSeg(v) {
        document.querySelectorAll('#setting-pin-theme button').forEach(b => b.classList.toggle('active', b.dataset.v === v));
    }
    function setOffsetUi(v) {
        const val = Math.min(160, Math.max(0, parseInt(v, 10)));
        const n = Number.isFinite(val) ? val : DEFAULT_OFFSET;
        if ($('setting-pin-offset')) $('setting-pin-offset').value = n;
        if ($('setting-pin-offset-value')) $('setting-pin-offset-value').textContent = String(n);
        return n;
    }
    // 表单里当前的样式值（预设保存的就是这三项）
    function formStyle() {
        const act = document.querySelector('#setting-pin-theme button.active');
        const ta = $('setting-pin-css');
        const v = ta ? ta.value : '';
        return {
            theme: act && act.dataset.v === 'night' ? 'night' : 'day',
            offset: setOffsetUi($('setting-pin-offset') ? $('setting-pin-offset').value : DEFAULT_OFFSET),
            css: (!v.trim() || v.trim() === DEFAULT_CSS.trim()) ? '' : v
        };
    }
    function fillForm(s) {
        setOffsetUi(s.offset == null ? DEFAULT_OFFSET : s.offset);
        syncSeg(s.theme === 'night' ? 'night' : 'day');
        const ta = $('setting-pin-css'); if (ta) ta.value = s.css || DEFAULT_CSS;
    }
    function fillPresetSelect(selId) {
        const sel = $('setting-pin-preset'); if (!sel) return;
        sel.innerHTML = '<option value="">不使用预设（自定义）</option>' + presets().map(p => `<option value="${esc(p.id)}">${esc(p.name)}</option>`).join('');
        sel.value = selId || '';
        if (sel.value !== (selId || '')) sel.value = '';
        const nm = $('pin-preset-name'); if (nm) { const cur = presets().find(x => x.id === sel.value); nm.textContent = cur ? cur.name : '未使用'; }
        const has = !!sel.value;
        ['pin-preset-save', 'pin-preset-rename', 'pin-preset-del'].forEach(id => { const b = $(id); if (b) b.disabled = !has; });
    }
    window.pinLoadSettings = function (c) {
        const cb = $('setting-pin-enabled');
        if (cb) { cb.checked = !!c.pinEnabled; cb.dispatchEvent(new Event('change')); }
        const vis = $('setting-pin-visible'); if (vis) vis.checked = !c.pinHidden;
        fillForm({ offset: c.pinOffset == null ? DEFAULT_OFFSET : c.pinOffset, theme: c.pinTheme, css: c.pinCss });
        fillPresetSelect(c.pinPresetId);
    };
    window.pinSaveSettings = function (c) {
        const cb = $('setting-pin-enabled'); if (!cb) return;
        c.pinEnabled = cb.checked;
        const vis = $('setting-pin-visible'); if (vis) c.pinHidden = !vis.checked;
        const s = formStyle();
        c.pinOffset = s.offset; c.pinTheme = s.theme; c.pinCss = s.css;
        const sel = $('setting-pin-preset'); c.pinPresetId = sel ? sel.value : '';
        pins(c);
        try { render(); } catch (e) {}
    };

    // 切换预设：马上套用到当前聊天并保存（“保存所有更改”也会存同样的值）
    function applyPresetNow(id) {
        const p = presets().find(x => x.id === id);
        const c = chatNow();
        if (p) fillForm(p);
        if (c) {
            c.pinPresetId = p ? p.id : '';
            if (p) { c.pinTheme = p.theme === 'night' ? 'night' : 'day'; c.pinOffset = p.offset == null ? DEFAULT_OFFSET : p.offset; c.pinCss = p.css || ''; }
            save(); render();
        }
        fillPresetSelect(p ? p.id : '');
    }

    document.addEventListener('input', e => {
        if (e.target && e.target.id === 'setting-pin-offset') {
            const n = setOffsetUi(e.target.value);
            const b = document.getElementById('pin-bar'); if (b) b.style.setProperty('--pin-top', n + 'px');
        }
    });
    document.addEventListener('change', e => {
        if (e.target && e.target.id === 'setting-pin-preset') applyPresetNow(e.target.value);
        if (e.target && e.target.id === 'setting-pin-visible') { const c = chatNow(); if (c) { c.pinHidden = !e.target.checked; save(); render(); } }
    });
    document.addEventListener('click', e => {
        const t = e.target.closest ? e.target : null; if (!t) return;
        const seg = t.closest('#setting-pin-theme button');
        if (seg) { syncSeg(seg.dataset.v); return; }
        if (t.closest('#setting-pin-offset-reset')) { setOffsetUi(DEFAULT_OFFSET); return; }
        if (t.closest('#setting-pin-css-reset')) { const ta = $('setting-pin-css'); if (ta) ta.value = DEFAULT_CSS; return; }
        const sel = $('setting-pin-preset');
        if (t.closest('#pin-preset-new')) {
            const name = (prompt('给这套置顶样式取个名字', '') || '').trim().slice(0, 20);
            if (!name) return;
            const p = Object.assign({ id: uid(), name }, formStyle());
            presets().push(p); save();
            const c = chatNow(); if (c) { c.pinPresetId = p.id; save(); }
            fillPresetSelect(p.id); toast('已保存为新预设');
            return;
        }
        if (!sel || !sel.value) return;
        const cur = presets().find(x => x.id === sel.value); if (!cur) return;
        if (t.closest('#pin-preset-save')) {
            if (!confirm(`用当前样式覆盖预设「${cur.name}」？`)) return;
            Object.assign(cur, formStyle()); save(); toast('已更新预设');
        } else if (t.closest('#pin-preset-rename')) {
            const name = (prompt('预设名称', cur.name) || '').trim().slice(0, 20);
            if (!name) return;
            cur.name = name; save(); fillPresetSelect(cur.id);
        } else if (t.closest('#pin-preset-del')) {
            if (!confirm(`删除预设「${cur.name}」？已套用的样式不会改变。`)) return;
            db.pinPresets = presets().filter(x => x.id !== cur.id);
            (db.characters || []).forEach(ch => { if (ch.pinPresetId === cur.id) ch.pinPresetId = ''; });
            save(); fillPresetSelect('');
        }
    });
})();
