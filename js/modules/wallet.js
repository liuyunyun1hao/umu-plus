// 钱包：我的钱包（更多页，取代日历入口）+ 角色钱包（查手机里的「钱包」App）。
//
// 我的钱包  db.wallet = { cards:[{id,type:'cash'|'bank'|'family',name,tail,balance,charId,monthlyLimit,perLimit,color,frozen}], ledger:[...], activeCardId, syncChat, autoReact }
//   - 零钱 / 银行卡：有余额，花超了会被拦下。
//   - 亲属卡：角色给我绑的卡，花的是「Ta 的钱」，有月额度、单笔上限；刷卡后 Ta 会收到扣款通知。
//   - 我给角色开的亲属卡存在 db.wallet.given：Ta 在聊天里收下后，可用 [FAMILY_SPEND:金额|用途] 刷卡，扣的是我选的零钱/银行卡。
// 角色钱包  char.wallet = { balance, bankName, tail, income, note, seed:[…生成的流水], ledger:[…实际发生的流水], generatedAt }
//   - 余额、流水由 AI 按人设生成（也可手动改）；之后和我的互动（亲属卡被刷、转账）会真实地改它的余额。
//
// 对其它模块只做「包一层函数」的挂接，不改它们的代码：confirmPurchase（商城结算）、sendMyTransfer / respondToTransfer（转账）、
// generatePrivateSystemPrompt（让角色知道自己的余额）、generateAndRenderPeekContent（查手机里多一个钱包 App）。
(function () {
    'use strict';
    try { if (typeof globalSettingKeys !== 'undefined' && Array.isArray(globalSettingKeys) && globalSettingKeys.indexOf('wallet') < 0) globalSettingKeys.push('wallet'); } catch (e) { }

    // ===================== 小工具 =====================
    const GRADS = [['#dcaab4', '#b9798a'], ['#aa9cc4', '#7b6c9a'], ['#9dbcae', '#6c9282'], ['#dcc6a3', '#b39469'], ['#97aac6', '#627895'], ['#656b75', '#2c3037']];
    const IC = (d, sz) => `<svg viewBox="0 0 24 24" width="${sz || 20}" height="${sz || 20}" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">${d.split('|').map(x => `<path d="${x}"/>`).join('')}</svg>`;
    const P = {
        '餐饮': 'M7 3v7a2 2 0 0 0 4 0V3|M9 10v11|M17 3c-2.2 1.6-3 4.2-3 7h3v11',
        '购物': 'M6 8h12l1 12H5L6 8z|M9 8V6.5a3 3 0 0 1 6 0V8',
        '转账': 'M4 8h14|M14 4l4 4-4 4|M20 16H6|M10 12l-4 4 4 4',
        '交通': 'M5 16l1.5-5a2 2 0 0 1 1.9-1.4h7.2a2 2 0 0 1 1.9 1.4L19 16|M4 16h16v3h-2v-1H6v1H4v-3z|M8 13.5h.01|M16 13.5h.01',
        '娱乐': 'M7 9h10a4 4 0 0 1 4 4v1a3 3 0 0 1-5 2l-1-1H9l-1 1a3 3 0 0 1-5-2v-1a4 4 0 0 1 4-4z|M8 11v4|M6 13h4|M16 12.5h.01|M18 14.5h.01',
        '亲属卡': 'M3 7a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7z|M3 10h18|M7 15h4',
        '红包': 'M6 3h12a1 1 0 0 1 1 1v16a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1z|M5 9c3 2.6 11 2.6 14 0|M12 11.5v3',
        '收入': 'M12 19V5|M6 11l6-6 6 6',
        '医疗': 'M12 5v14|M5 12h14',
        '调整': 'M4 7h9|M17 7h3|M4 17h3|M11 17h9|M15 5v4|M9 15v4',
        '退回': 'M9 14L4 9l5-5|M4 9h10a6 6 0 0 1 0 12h-3',
        '其他': 'M6 3h12v18l-3-2-3 2-3-2-3 2V3z|M9 8h6|M9 12h6',
        star: 'M12 3.5l2.6 5.4 5.9.8-4.3 4.2 1 5.9L12 16.9 6.8 19.8l1-5.9L3.5 9.7l5.9-.8L12 3.5z',
        edit: 'M4 20h4L19 9l-4-4L4 16v4z|M13.5 6.5l4 4',
        trash: 'M5 7h14|M10 7V4h4v3|M7 7l1 13h8l1-13',
        pause: 'M9 5v14|M15 5v14',
        play: 'M8 5l11 7-11 7V5z',
        refresh: 'M20 11a8 8 0 1 0-2.3 5.7|M20 5v6h-6',
        gift: 'M4 11h16v9H4z|M3 8h18v3H3z|M12 8v12|M12 8c-2-3-5-3-5-1s3 1 5 1zm0 0c2-3 5-3 5-1s-3 1-5 1z'
    };
    const CAT_ICON = {}; Object.keys(P).forEach(k => { CAT_ICON[k] = IC(P[k], 19); });
    const CAT_TINT = { '餐饮': ['#f6ede1', '#a98a5c'], '购物': ['#f4e6e9', '#b1788a'], '转账': ['#e5ebf3', '#6a82a6'], '交通': ['#e3eeea', '#689086'], '娱乐': ['#ece7f3', '#8678a6'], '亲属卡': ['#f3e4e6', '#b0707e'], '红包': ['#f5e2df', '#bb716a'], '收入': ['#e3eee6', '#5c8f6d'], '医疗': ['#e3edf3', '#648ea6'], '调整': ['#eaecee', '#7a848c'], '退回': ['#e8eee3', '#78946a'], '其他': ['#edeeef', '#80888e'] };
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const num = (v) => { const n = parseFloat(String(v == null ? '' : v).replace(/[,，¥￥\s]/g, '')); return isFinite(n) ? n : 0; };
    const r2 = (n) => Math.round(n * 100) / 100;
    const fmt = (n, sign) => (sign && n > 0 ? '+' : '') + (n < 0 ? '-' : '') + '¥' + Math.abs(n).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    const uid = (p) => `${p}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
    const mkey = (ts) => { const d = new Date(ts); return d.getFullYear() * 100 + d.getMonth(); };
    const pad = (n) => String(n).padStart(2, '0');
    const chars = () => (typeof db !== 'undefined' && Array.isArray(db.characters)) ? db.characters : [];
    const charById = (id) => chars().find(c => c.id === id);
    const cname = (c) => c ? (c.remarkName || c.name || c.realName || 'Ta') : '（已删除的角色）';
    const toast = (m) => { if (typeof showToast === 'function') showToast(m); };
    const persist = () => { try { return typeof saveData === 'function' ? saveData() : null; } catch (e) { console.warn(e); } };

    function fmtTime(ts) {
        const d = new Date(ts), n = new Date();
        const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
        return d.toDateString() === n.toDateString() ? hm : `${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${hm}`;
    }
    function dayLabel(ts) {
        const d = new Date(ts), n = new Date(), y = new Date(Date.now() - 86400000);
        if (d.toDateString() === n.toDateString()) return '今天';
        if (d.toDateString() === y.toDateString()) return '昨天';
        return `${d.getMonth() + 1}月${d.getDate()}日`;
    }

    // ===================== 数据层 =====================
    function W() {
        if (!db.wallet || !Array.isArray(db.wallet.cards)) {
            db.wallet = { v: 1, cards: [], ledger: [], activeCardId: '', syncChat: true, autoReact: false };
        }
        const w = db.wallet;
        if (!Array.isArray(w.ledger)) w.ledger = [];
        if (!w.cards.some(c => c.type === 'cash')) w.cards.unshift({ id: 'w_cash', type: 'cash', name: '零钱', balance: 3000, color: 0, createdAt: Date.now() });
        if (!w.cards.some(c => c.id === w.activeCardId)) w.activeCardId = w.cards[0].id;
        if (w.syncChat === undefined) w.syncChat = true;
        if (w.askGiftPrice === undefined) w.askGiftPrice = true;
        if (!Array.isArray(w.given)) w.given = [];   // 我给角色开的亲属卡
        if (!w.since) w.since = Date.now();      // 只统计这之后角色自己的下单/送礼，旧聊天记录不会被追扣
        return w;
    }
    const cardById = (id) => W().cards.find(c => c.id === id);
    const cashCard = () => W().cards.find(c => c.type === 'cash');
    function ensureCW(ch) {
        if (!ch.wallet || typeof ch.wallet !== 'object') ch.wallet = { balance: null, bankName: '', tail: '', income: '', note: '', seed: [], ledger: [], generatedAt: 0 };
        const cw = ch.wallet;
        if (!Array.isArray(cw.seed)) cw.seed = [];
        if (!Array.isArray(cw.ledger)) cw.ledger = [];
        return cw;
    }
    function usedThisMonth(card) {
        const k = mkey(Date.now());
        const net = W().ledger.filter(r => r.cardId === card.id && mkey(r.ts) === k).reduce((s, r) => s + r.amount, 0);
        return Math.max(0, r2(-net));
    }
    function available(card) {
        if (card.type === 'family') return Math.max(0, r2((card.monthlyLimit || 0) - usedThisMonth(card)));
        return card.balance || 0;
    }
    // 返回空字符串表示可以用；否则是不能用的原因
    function whyNot(card, amount, ctx) {
        ctx = ctx || {};
        if (card.frozen) return '已暂停使用';
        if (card.type === 'family') {
            const ch = charById(card.charId);
            if (!ch) return '这个角色已不在了';
            if (ctx.noFamily || ctx.kind === 'transfer') return '亲属卡只能用于购物消费';
            if (card.perLimit && amount > card.perLimit) return `超过单笔上限 ${fmt(card.perLimit)}`;
            if (amount > available(card)) return `本月额度不足（剩 ${fmt(available(card))}）`;
            const cw = ch.wallet;
            if (cw && typeof cw.balance === 'number' && cw.balance < amount) return `${cname(ch)}的余额不足`;
            return '';
        }
        if (amount > (card.balance || 0)) return `余额不足（剩 ${fmt(card.balance || 0)}）`;
        return '';
    }
    function pushLedger(rec) {
        const w = W();
        w.ledger.unshift(rec);
        if (w.ledger.length > 400) w.ledger.length = 400;
        return rec;
    }

    // 聊天里留一条小字通知（只显示，不发给角色）+ 一条只给角色看的系统提示
    function chatNotice(ch, displayText, ctxText) {
        try {
            if (!ch || !Array.isArray(ch.history)) return;
            const dm = { id: `msg_wl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, role: 'system', content: `[system-display:${displayText}]`, parts: [], timestamp: Date.now(), isContextDisabled: true };
            ch.history.push(dm);
            if (ctxText) {
                const c = `[system: ${ctxText}]`;
                ch.history.push({ id: `msg_wl_ctx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`, role: 'user', content: c, parts: [{ type: 'text', text: c }], timestamp: Date.now() });
            }
            if (typeof currentChatId !== 'undefined' && currentChatId === ch.id && typeof addMessageBubble === 'function') {
                try { addMessageBubble(dm, ch.id, 'private'); } catch (e) { }
            }
            if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { } }
        } catch (e) { console.warn('wallet chatNotice', e); }
    }

    // 亲属卡被刷：扣角色余额、记角色流水、通知角色
    function familyCharge(card, amount, info, rec) {
        const ch = charById(card.charId);
        if (!ch) return;
        const cw = ensureCW(ch);
        if (typeof cw.balance === 'number') cw.balance = r2(Math.max(0, cw.balance - amount));
        cw.ledger.unshift({ id: uid('cl'), ts: rec.ts, title: `亲属卡消费 · ${ch.myName || '我'}`, sub: info.title || '', amount: -amount, cat: '亲属卡', unread: true });
        const w = W();
        const used = usedThisMonth(card);
        if (w.syncChat !== false) {
            const me = ch.myName || '我';
            chatNotice(ch,
                `你使用了 ${cname(ch)} 的亲属卡消费 ${fmt(amount)}${info.title ? '（' + info.title + '）' : ''}，Ta 已收到扣款通知`,
                `银行扣款通知：你给${me}开通的亲属卡刚刚被使用，消费 ${fmt(amount)}${info.title ? '（' + info.title + '）' : ''}；本月已用 ${fmt(used)} / 月额度 ${fmt(card.monthlyLimit || 0)}`
                + (typeof cw.balance === 'number' ? `；你的钱包余额还剩 ${fmt(cw.balance)}` : '')
                + `。这是自动扣款提醒，请按你的人设和与${me}的关系自然地回应（可以调侃、关心、打趣，也可以不放在心上），不必刻意强调金额。`);
        }
        if (w.autoReact && typeof getAiReply === 'function') {
            setTimeout(() => { try { getAiReply(ch.id, 'private', true); } catch (e) { } }, 600);
        }
    }

    function applyPay(card, amount, info) {
        amount = r2(amount);
        if (card.type !== 'family') card.balance = r2((card.balance || 0) - amount);
        const rec = pushLedger({ id: uid('tx'), ts: Date.now(), cardId: card.id, amount: -amount, title: info.title || '消费', cat: info.cat || '其他', charId: info.charId || null, kind: info.kind || 'shop', settled: info.kind === 'transfer_out' ? !!info.settled : undefined });
        if (card.type === 'family') familyCharge(card, amount, info, rec);
        return rec;
    }
    function receiveMoney(amount, info) {
        amount = r2(amount);
        const card = cashCard();
        card.balance = r2((card.balance || 0) + amount);
        return pushLedger({ id: uid('tx'), ts: Date.now(), cardId: card.id, amount, title: info.title || '收入', cat: info.cat || '收入', charId: info.charId || null, kind: info.kind || 'income' });
    }

    // ===================== 选卡支付 =====================
    function openOverlay(html, cls) {
        const ov = document.createElement('div');
        ov.className = 'wl-overlay ' + (cls || '');
        ov.innerHTML = html;
        document.body.appendChild(ov);
        return ov;
    }
    function chooseCard(opts) {
        return new Promise((resolve) => {
            const w = W();
            const amount = r2(opts.amount);
            const rows = w.cards.map(c => ({ c, why: whyNot(c, amount, opts) }));
            let sel = (rows.find(r => r.c.id === w.activeCardId && !r.why) || rows.find(r => !r.why) || {}).c;
            sel = sel ? sel.id : '';
            const ov = openOverlay(`
                <div class="wl-sheet">
                    <div class="wl-sheet-title">选择支付方式</div>
                    <div class="wl-pay-amount">${fmt(amount)}</div>
                    <div class="wl-pay-sub">${esc(opts.title || '')}</div>
                    <div class="wl-pay-list">${rows.map(r => `
                        <div class="wl-pay-row${r.why ? ' off' : ''}${r.c.id === sel ? ' on' : ''}" data-id="${esc(r.c.id)}">
                            <span class="wl-chip" style="background:linear-gradient(135deg,${GRADS[(r.c.color || 0) % GRADS.length][0]},${GRADS[(r.c.color || 0) % GRADS.length][1]})"></span>
                            <div class="wl-pay-info"><div class="wl-pay-name">${esc(r.c.name)}${r.c.type === 'family' ? `<em>亲属卡 · ${esc(cname(charById(r.c.charId)))}</em>` : ''}</div>
                                <div class="wl-pay-hint">${r.why ? esc(r.why) : (r.c.type === 'family' ? '本月剩余额度 ' + fmt(available(r.c)) : '余额 ' + fmt(r.c.balance || 0))}</div></div>
                            <span class="wl-radio"></span>
                        </div>`).join('')}</div>
                    <div class="wl-sheet-btns"><button class="wl-btn ghost" data-x>取消</button><button class="wl-btn primary" data-ok ${sel ? '' : 'disabled'}>确认支付</button></div>
                </div>`);
            const done = (v) => { ov.remove(); resolve(v); };
            ov.addEventListener('click', (e) => {
                if (e.target === ov || e.target.closest('[data-x]')) return done(null);
                const row = e.target.closest('.wl-pay-row');
                if (row && !row.classList.contains('off')) {
                    sel = row.dataset.id;
                    ov.querySelectorAll('.wl-pay-row').forEach(x => x.classList.toggle('on', x === row));
                    ov.querySelector('[data-ok]').disabled = false;
                    return;
                }
                if (e.target.closest('[data-ok]') && sel) done(cardById(sel));
            });
        });
    }

    // 对外：弹出选卡 → 扣款 → 记账。成功返回流水，取消/失败返回 null。
    async function checkout(opts) {
        const card = await chooseCard(opts);
        if (!card) return null;
        const why = whyNot(card, r2(opts.amount), opts);
        if (why) { toast(why); return null; }
        const rec = applyPay(card, opts.amount, opts);
        await persist();
        toast(`已用「${card.name}」支付 ${fmt(opts.amount)}`);
        return rec;
    }

    // ===================== 转账对账（对方退回 → 退款；对方收下 → 记到对方钱包） =====================
    function reconcileTransfers() {
        let changed = false;
        const w = W();
        w.ledger.slice().forEach(rec => {
            if (rec.kind !== 'transfer_out' || rec.settled || !rec.charId) return;
            const ch = charById(rec.charId);
            if (!ch || !Array.isArray(ch.history)) return;
            const amt = r2(-rec.amount);
            const m = ch.history.find(x => x.role === 'user' && x.transferStatus && x.transferStatus !== 'pending'
                && Math.abs((x.timestamp || 0) - rec.ts) < 30000
                && (() => { const mm = /给你转账[：:]([\d.,]+)元/.exec(x.content || ''); return mm && Math.abs(num(mm[1]) - amt) < 0.005; })());
            if (!m) return;
            rec.settled = true;
            changed = true;
            if (m.transferStatus === 'returned') {
                const card = cardById(rec.cardId) || cashCard();
                card.balance = r2((card.balance || 0) + amt);
                pushLedger({ id: uid('tx'), ts: Date.now(), cardId: card.id, amount: amt, title: `${cname(ch)}退回了转账`, cat: '退回', charId: ch.id, kind: 'refund' });
            } else if (m.transferStatus === 'received') {
                const cw = ensureCW(ch);
                if (typeof cw.balance === 'number') cw.balance = r2(cw.balance + amt);
                cw.ledger.unshift({ id: uid('cl'), ts: Date.now(), title: `收到 ${ch.myName || '我'} 的转账`, amount: amt, cat: '转账' });
            }
        });
        if (changed) persist();
        return changed;
    }

    // ===================== 挂接其它模块 =====================
    function hookAll() {
        // 1) 商城结算：先选卡付款，付成功了才真正下单
        if (typeof window.confirmPurchase === 'function' && !window.confirmPurchase.__wl) {
            const orig = window.confirmPurchase;
            const wrapped = async function () {
                try {
                    if (typeof shopState === 'undefined' || !shopState.cart || !shopState.cart.length) return orig.apply(this, arguments);
                    const chat = chars().find(c => c.id === currentChatId);
                    const active = document.querySelector('.delivery-option-card.active');
                    const type = active ? active.dataset.type : 'timed';
                    if (!chat || type === 'pay-for-me') return orig.apply(this, arguments);                        // 代付：不是我掏钱
                    if (type === 'pickup' && !(document.getElementById('shop-pickup-code') || {}).value?.trim()) return orig.apply(this, arguments);   // 口令没填，让原逻辑提示
                    const total = r2(shopState.cart.reduce((s, i) => s + parseFloat(i.item.price) * i.quantity, 0));
                    if (!(total > 0)) return orig.apply(this, arguments);
                    const itemsStr = shopState.cart.map(e => `${e.item.name}x${e.quantity}`).join('、');
                    const rec = await checkout({ amount: total, title: itemsStr, cat: '购物', charId: chat.id, kind: 'shop' });
                    if (!rec) return;
                } catch (e) { console.warn('wallet checkout', e); }
                return orig.apply(this, arguments);
            };
            wrapped.__wl = true;
            window.confirmPurchase = wrapped;
        }

        // 2) 我给角色/群成员转账：从零钱或银行卡扣
        if (typeof window.sendMyTransfer === 'function' && !window.sendMyTransfer.__wl) {
            const orig = window.sendMyTransfer;
            const wrapped = async function (amount, remark) {
                const args = arguments;
                try {
                    const isPrivate = (typeof currentChatType !== 'undefined' && currentChatType === 'private');
                    const per = r2(num(amount));
                    const count = isPrivate ? 1 : Math.max(1, ((typeof currentGroupAction !== 'undefined' && currentGroupAction.recipients) || []).length);
                    const total = r2(per * count);
                    const ch = isPrivate ? charById(currentChatId) : null;
                    const rec = await checkout({ amount: total, title: isPrivate ? `转账给${cname(ch)}` : `群转账 ×${count}`, cat: '转账', kind: 'transfer', noFamily: true, charId: ch ? ch.id : null });
                    if (!rec) return;
                    rec.kind = 'transfer_out';
                    rec.settled = !isPrivate;      // 群转账没有「收下/退回」流程
                    await persist();
                } catch (e) { console.warn('wallet transfer', e); }
                return orig.apply(this, args);
            };
            wrapped.__wl = true;
            window.sendMyTransfer = wrapped;
        }

        // 3) 我收下角色的转账：进零钱，扣角色余额
        if (typeof window.respondToTransfer === 'function' && !window.respondToTransfer.__wl) {
            const orig = window.respondToTransfer;
            const wrapped = async function (action) {
                let ch = null, msg = null, was = false;
                try {
                    ch = charById(currentChatId);
                    msg = ch && ch.history.find(m => m.id === currentTransferMessageId);
                    was = !!msg && msg.transferStatus === 'pending' && !msg.walletCredited;
                } catch (e) { }
                const r = await orig.apply(this, arguments);
                try {
                    if (was && action === 'received') {
                        const mm = /转账[：:]([\d.,]+)元/.exec(msg.content || '');
                        const amt = mm ? r2(num(mm[1])) : 0;
                        if (amt > 0) {
                            msg.walletCredited = true;
                            W();
                            receiveMoney(amt, { title: `${cname(ch)}的转账`, cat: '转账', charId: ch.id, kind: 'transfer_in' });
                            const cw = ensureCW(ch);
                            if (typeof cw.balance === 'number') cw.balance = r2(Math.max(0, cw.balance - amt));
                            cw.ledger.unshift({ id: uid('cl'), ts: Date.now(), title: `转账给 ${ch.myName || '我'}`, amount: -amt, cat: '转账' });
                            await persist();
                            toast(`已收入零钱 ${fmt(amt)}`);
                        }
                    }
                } catch (e) { console.warn('wallet receive', e); }
                return r;
            };
            wrapped.__wl = true;
            window.respondToTransfer = wrapped;
        }

        // 4) 角色的余额 / 亲属卡提示词：由 chat_ai_prompt.js 通过 UmuWallet.promptText 统一放进「互动功能」区，这里不再包装 generatePrivateSystemPrompt

        // 5) 查手机里多一个「钱包」
        try {
            if (typeof peekScreenApps !== 'undefined' && !peekScreenApps.wallet) {
                const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120"><rect x="26" y="20" width="60" height="30" rx="9" fill="#fff"/><rect x="12" y="36" width="96" height="68" rx="14" fill="#fff"/><path d="M26 50h60" stroke="#c9c9c9" stroke-width="3" stroke-linecap="round"/><rect x="70" y="58" width="46" height="28" rx="11" fill="#d6d6d6"/><circle cx="86" cy="72" r="5" fill="#fff"/></svg>`;
                peekScreenApps.wallet = { name: '钱包', url: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg) };
            }
            if (typeof window.generateAndRenderPeekContent === 'function' && !window.generateAndRenderPeekContent.__wl) {
                const orig = window.generateAndRenderPeekContent;
                const wrapped = function (appType) {
                    if (appType === 'wallet') return openCharWallet();
                    return orig.apply(this, arguments);
                };
                wrapped.__wl = true;
                window.generateAndRenderPeekContent = wrapped;
            }
            if (typeof window.generateBatchPeekContent === 'function' && !window.generateBatchPeekContent.__wl) {
                const orig = window.generateBatchPeekContent;
                const wrapped = function (types) {
                    const list = (types || []).filter(t => t !== 'wallet');
                    if (!list.length) { toast('钱包需要单独点开，不支持批量生成'); return; }
                    return orig.call(this, list);
                };
                wrapped.__wl = true;
                window.generateBatchPeekContent = wrapped;
            }
        } catch (e) { console.warn('wallet peek hook', e); }
    }

    // ===================== 我给角色开亲属卡：我发出 → Ta 收下 / 婉拒 → Ta 刷卡花我的钱 =====================
    // db.wallet.given = [{ id, charId, monthlyLimit, perLimit, fundId, note, status:'pending'|'active'|'declined', frozen, color, createdAt }]
    // 聊天里的三种消息：我发出 [我给你开通亲属卡：每月额度N元；留言：…]；Ta 回应 [亲属卡回应：收下|婉拒]；Ta 刷卡 [亲属卡消费：N元；用途：…]
    const G_INVITE_RE = /^\[[^\]]*?给你开通亲属卡[：:]\s*每月额度\s*([\d.,]+)\s*元(?:[；;]\s*留言[：:]([\s\S]*?))?\]$/;
    const G_REPLY_RE = /^\[亲属卡回应[：:]\s*(收下|婉拒)\s*\]$/;
    const G_SPEND_RE = /^\[亲属卡消费[：:]\s*([\d.,]+)\s*元(?:[；;]\s*用途[：:]([\s\S]*?))?\]$/;
    const givenList = () => { const w = W(); if (!Array.isArray(w.given)) w.given = []; return w.given; };
    const givenOf = (ch) => givenList().filter(g => ch && g.charId === ch.id);
    const givenById = (id) => givenList().find(g => g.id === id);
    function fundOf(g) { const c = cardById(g.fundId); return (c && c.type !== 'family') ? c : cashCard(); }
    function givenUsed(g) {
        const k = mkey(Date.now());
        const net = W().ledger.filter(r => r.givenId === g.id && mkey(r.ts) === k).reduce((a, r) => a + r.amount, 0);
        return Math.max(0, r2(-net));
    }
    const givenAvail = (g) => Math.max(0, r2((g.monthlyLimit || 0) - givenUsed(g)));
    // 返回空字符串表示这笔可以刷；否则是被拦下的原因
    function givenWhy(g, amount) {
        if (g.frozen) return '这张卡已被暂停使用';
        if (g.perLimit && amount > g.perLimit) return `超过单笔上限 ${fmt(g.perLimit)}`;
        if (amount > givenAvail(g)) return `本月额度不足（剩 ${fmt(givenAvail(g))}）`;
        const f = fundOf(g);
        if (amount > (f.balance || 0)) return `「${f.name}」里的余额不够`;
        return '';
    }
    function sendGivenInvite(ch, g) {
        const me = ch.myName || '我';
        const note = String(g.note || '').replace(/[\[\]【】]/g, '').trim();
        const content = `[${me}给你开通亲属卡：每月额度${g.monthlyLimit}元${note ? '；留言：' + note : ''}]`;
        const message = { id: `msg_${Date.now()}`, role: 'user', content, parts: [{ type: 'text', text: content }], timestamp: Date.now(), wlGivenId: g.id };
        ch.history.push(message);
        try { if (typeof currentChatId !== 'undefined' && currentChatId === ch.id && typeof addMessageBubble === 'function') addMessageBubble(message, ch.id, 'private'); } catch (e) { }
        if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { } }
    }
    // 扫描角色的回复：收下 / 婉拒 / 刷卡。刷卡会真的从我选的零钱或银行卡里扣钱
    function reconcileGiven(ch) {
        if (!ch || !Array.isArray(ch.history)) return false;
        const gs = givenOf(ch);
        if (!gs.length) return false;
        const w = W(), me = ch.myName || '我';
        let changed = false;
        ch.history.forEach(m => {
            if (!m || m.role !== 'assistant' || typeof m.content !== 'string' || m.wlGivenDone) return;
            const c = m.content.trim();
            let x;
            if ((x = G_REPLY_RE.exec(c))) {
                const g = gs.filter(v => v.status === 'pending' && v.createdAt <= (m.timestamp || Date.now()) + 5000).pop();
                m.wlGivenDone = true; changed = true;
                if (g) { g.status = x[1] === '收下' ? 'active' : 'declined'; toast(x[1] === '收下' ? `${cname(ch)} 收下了你的亲属卡` : `${cname(ch)} 婉拒了你的亲属卡`); }
            } else if ((x = G_SPEND_RE.exec(c))) {
                m.wlGivenDone = true; changed = true;
                const amt = r2(num(x[1])), what = (x[2] || '').trim().slice(0, 30) || '消费';
                const g = gs.filter(v => v.status === 'active').pop();
                const why = !g ? '你手里没有可用的亲属卡' : (!(amt > 0) ? '金额无效' : givenWhy(g, amt));
                if (!why) {
                    const f = fundOf(g);
                    f.balance = r2((f.balance || 0) - amt);
                    pushLedger({ id: uid('tx'), ts: m.timestamp || Date.now(), cardId: f.id, givenId: g.id, amount: -amt, title: `${cname(ch)}刷亲属卡 · ${what}`, what, cat: '亲属卡', charId: ch.id, kind: 'given_spend' });
                    m.wlSpend = { ok: true };
                    if (w.syncChat !== false) chatNotice(ch, `${cname(ch)} 刷了你的亲属卡 ${fmt(amt)}（${what}），本月已用 ${fmt(givenUsed(g))} / ${fmt(g.monthlyLimit || 0)}`,
                        `你刚刷了${me}给你的亲属卡：${what} ${fmt(amt)}，扣的是${me}的钱；本月已用 ${fmt(givenUsed(g))} / 月额度 ${fmt(g.monthlyLimit || 0)}。`);
                } else {
                    m.wlSpend = { ok: false, reason: why };
                    if (w.syncChat !== false) chatNotice(ch, `${cname(ch)} 刷亲属卡没成功：${why}`,
                        `你刚才刷${me}给你的亲属卡没有成功（${what} ${fmt(amt)}）：${why}。请按你的人设自然地回应，不要再重复刷。`);
                }
            }
        });
        if (changed) {
            persist();
            try { if (typeof currentChatId !== 'undefined' && currentChatId === ch.id && typeof renderMessages === 'function') renderMessages(false, false); } catch (e) { }
        }
        return changed;
    }
    // 聊天里的三种小卡片（替换掉文字气泡）
    function givenBubble(message, wrapper) {
        const c = String(message.content || '').trim();
        const bubble = wrapper && (wrapper.querySelector('.message-bubble') || wrapper.querySelector('.message-bubble-row'));
        if (!bubble) return;
        const mine = message.role === 'user';
        let x, t = '', sub = '', foot = '', cls = '';
        if (mine && (x = G_INVITE_RE.exec(c))) {
            const g = givenById(message.wlGivenId), st = g ? g.status : 'gone';
            t = '送出亲属卡'; sub = `每月额度 ${fmt(r2(num(x[1])))}`;
            foot = st === 'pending' ? '等待 Ta 收下' : st === 'active' ? 'Ta 已收下' : st === 'declined' ? 'Ta 已婉拒' : '已撤回';
            if (st !== 'pending') cls = ' done';
        } else if (!mine && (x = G_REPLY_RE.exec(c))) {
            t = x[1] === '收下' ? 'Ta 收下了亲属卡' : 'Ta 婉拒了亲属卡'; foot = '回应'; cls = ' done';
        } else if (!mine && (x = G_SPEND_RE.exec(c))) {
            const what = (x[2] || '').trim();
            t = '刷了你的亲属卡'; sub = `${fmt(r2(num(x[1])))}${what ? ' · ' + what : ''}`;
            const sp = message.wlSpend;
            foot = sp ? (sp.ok ? '已扣款' : '未成功 · ' + sp.reason) : '处理中';
            cls = sp && !sp.ok ? ' done fail' : ' done';
        } else return;
        const card = document.createElement('div');
        card.className = 'wl-invite wl-gv' + (mine ? ' mine' : '') + cls;
        card.innerHTML = `<div class="wl-invite-main"><span class="wl-invite-ic">${IC(P['亲属卡'], 20)}</span>
            <div class="wl-invite-tx"><div class="wl-invite-t">${esc(t)}</div>${sub ? `<div class="wl-invite-s">${esc(sub)}</div>` : ''}</div></div>
            <div class="wl-invite-foot"><span>亲属卡</span><em>${esc(foot)}</em></div>`;
        if (bubble.classList.contains('message-bubble')) bubble.replaceWith(card);
        else bubble.appendChild(card);
    }

    // ===================== 角色主动开亲属卡：邀请 → 我接受 / 婉拒 =====================
    const INVITE_RE = /^\[亲属卡邀请[：:]\s*([\d.,]+)\s*元(?:[；;]\s*留言[：:]([\s\S]*?))?\]$/;
    function inviteAccept(msg, ch, accept) {
        if (!msg || !ch || msg.wlInviteStatus) return;
        const m = INVITE_RE.exec(String(msg.content || '').trim());
        if (!m) return;
        const lim = r2(num(m[1]));
        const me = ch.myName || '我';
        msg.wlInviteStatus = accept ? 'accepted' : 'declined';
        if (accept) {
            const w = W();
            let card = w.cards.find(c => c.type === 'family' && c.charId === ch.id);
            if (card) { card.monthlyLimit = lim; card.frozen = false; }
            else w.cards.push({ id: uid('fm'), type: 'family', name: `${cname(ch)}的亲属卡`, charId: ch.id, monthlyLimit: lim, perLimit: 0, color: (w.cards.length + 1) % GRADS.length, createdAt: Date.now() });
            chatNotice(ch, `你收下了 ${cname(ch)} 的亲属卡，每月额度 ${fmt(lim)}`,
                `${me}收下了你给Ta开通的亲属卡（每月额度 ${fmt(lim)}）。之后${me}刷这张卡消费，扣的是你的钱，你会收到扣款通知。请自然地回应一句。`);
            toast('已收下亲属卡，可在「更多 → 钱包」里查看');
        } else {
            chatNotice(ch, `你婉拒了 ${cname(ch)} 的亲属卡`, `${me}婉拒了你想开通的亲属卡。请按你的人设自然地回应，不要强行再给。`);
        }
        persist();
        try { if (typeof renderMessages === 'function') renderMessages(false, false); } catch (e) { }
        if (W().autoReact && typeof getAiReply === 'function') setTimeout(() => { try { getAiReply(ch.id, 'private', true); } catch (e) { } }, 600);
    }
    function inviteBubble(message, wrapper) {
        const m = INVITE_RE.exec(String(message.content || '').trim());
        if (!m || !wrapper || message.role === 'user') return;
        const bubble = wrapper.querySelector('.message-bubble') || wrapper.querySelector('.message-bubble-row');
        if (!bubble) return;
        const st = message.wlInviteStatus;
        const card = document.createElement('div');
        card.className = 'wl-invite' + (st ? ' done' : '');
        card.dataset.wlInviteOpen = message.id;
        card.innerHTML = `<div class="wl-invite-main"><span class="wl-invite-ic">${IC(P['亲属卡'], 20)}</span>
            <div class="wl-invite-tx"><div class="wl-invite-t">送你一张亲属卡</div><div class="wl-invite-s">每月额度 ${fmt(r2(num(m[1])))}</div></div></div>
            <div class="wl-invite-foot"><span>亲属卡</span><em>${st === 'accepted' ? '已收下' : st === 'declined' ? '已婉拒' : '点击处理'}</em></div>`;
        // 和转账卡、问卷卡一样：整个替换掉文字气泡，卡片自己独立显示
        if (bubble.classList.contains('message-bubble')) bubble.replaceWith(card);
        else bubble.appendChild(card);
    }
    function inviteDialog(msg, ch) {
        const m = INVITE_RE.exec(String(msg.content || '').trim());
        if (!m) return;
        if (msg.wlInviteStatus) return toast(msg.wlInviteStatus === 'accepted' ? '这张亲属卡已经收下了' : '已婉拒过这张亲属卡');
        const note = (m[2] || '').trim();
        const ov = openOverlay(`<div class="wl-dialog">
            <div class="wl-dialog-ic">${IC(P['亲属卡'], 26)}</div>
            <div class="wl-dialog-t">${esc(cname(ch))} 想送你一张亲属卡</div>
            <div class="wl-dialog-amt">${fmt(r2(num(m[1])))}<small>每月额度</small></div>
            ${note ? `<div class="wl-dialog-note">“${esc(note)}”</div>` : ''}
            <div class="wl-dialog-d">收下后可在「更多 → 钱包」里使用，刷卡花的是 Ta 的钱，Ta 会收到扣款通知。</div>
            <div class="wl-sheet-btns"><button class="wl-btn ghost" data-wl-invite="decline">婉拒</button><button class="wl-btn dark" data-wl-invite="accept">收下</button></div></div>`, 'center');
        ov.addEventListener('click', (e) => {
            if (e.target === ov) return ov.remove();
            const b = e.target.closest('[data-wl-invite]');
            if (!b) return;
            ov.remove();
            inviteAccept(msg, ch, b.dataset.wlInvite === 'accept');
        });
    }

    // ===================== 角色自己的花销：下单 / 送礼物 / 同意代付 → 扣 Ta 的余额 =====================
    function reconcileCharSpend(ch) {
        if (!ch || !Array.isArray(ch.history)) return false;
        const cw = ensureCW(ch);
        if (typeof cw.balance !== 'number') return false;
        const since = W().since || 0;
        let changed = false;
        const charge = (m, amount, title, cat) => {
            amount = r2(amount);
            if (!(amount > 0)) return;
            cw.balance = r2(Math.max(0, cw.balance - amount));
            cw.ledger.unshift({ id: uid('cl'), ts: m.timestamp || Date.now(), title, sub: `给 ${ch.myName || '我'}`, amount: -amount, cat, unread: true });
            changed = true;
        };
        let lastPayReq = null;
        ch.history.forEach(m => {
            if (!m || typeof m.content !== 'string' || (m.timestamp || 0) < since) return;
            const c = m.content;
            if (m.role === 'user') {
                if (/发起了代付请求[：:]/.test(c) && !m.walletCharged) lastPayReq = m;
                return;
            }
            if (m.role !== 'assistant' || m.walletCharged) return;
            let x;
            if ((x = /\[(.*?)为(.*?)下单了[：:](.*?)\|(.*?)\|(.*?)\]/.exec(c))) {
                m.walletCharged = true;
                charge(m, num(x[4]), `下单 · ${x[5].trim().slice(0, 24)}`, '购物');
            } else if ((x = /送来的礼物[：:]([\s\S]*?)\]/.exec(c))) {
                const p = /[（(]\s*(?:约|价值约?)?\s*[¥￥]\s*([\d.,]+)\s*元?\s*[）)]/.exec(x[1]);
                m.walletCharged = true;
                if (p) charge(m, num(p[1]), `送礼物 · ${x[1].replace(p[0], '').trim().slice(0, 20)}`, '购物');
            } else if (/同意了.*?的代付请求/.test(c) && lastPayReq) {
                const q = /发起了代付请求[：:]\s*([\d.,]+)\|([\s\S]*?)\]/.exec(lastPayReq.content);
                m.walletCharged = true; lastPayReq.walletCharged = true;
                if (q) charge(m, num(q[1]), `帮 ${ch.myName || '我'} 代付 · ${q[2].trim().slice(0, 20)}`, '购物');
                lastPayReq = null;
            }
        });
        if (changed) persist();
        return changed;
    }

    // ===================== 红包：发出时扣款，揭晓后把没人领的 / 自己抢到的退回零钱 =====================
    function reconcileRedPackets() {
        let changed = false;
        (typeof db !== 'undefined' && Array.isArray(db.groups) ? db.groups : []).forEach(g => {
            (g.history || []).forEach(m => {
                if (m.type !== 'red-packet' || !m.walletPaid || m.walletSettled || !m.isRevealed) return;
                const mine = r2(num((m.distributions || {}).user_me));
                const left = r2((m.pool || []).reduce((s, v) => s + num(v), 0));
                const back = r2(mine + left);
                m.walletSettled = true;
                changed = true;
                if (back > 0) {
                    W();
                    receiveMoney(back, { title: `红包退回 · ${g.name || '群聊'}`, cat: '退回', kind: 'refund' });
                }
            });
        });
        if (changed) persist();
        return changed;
    }
    function hookRedPacketForm() {
        const form = document.getElementById('send-red-packet-form');
        if (!form || form.dataset.wlBound) return;
        form.dataset.wlBound = '1';
        form.addEventListener('submit', async (e) => {
            if (form.__wlPass) return;
            e.preventDefault();
            e.stopImmediatePropagation();
            const amount = r2(num((document.getElementById('red-packet-amount-input') || {}).value));
            const count = parseInt((document.getElementById('red-packet-count-input') || {}).value, 10);
            if (!(amount > 0)) return toast('请输入有效的金额');
            if (!(count > 0)) return toast('请输入有效的个数');
            const g = (typeof db !== 'undefined' ? db.groups : []).find(x => x.id === currentChatId);
            const rec = await checkout({ amount, title: `红包 · ${g ? g.name : '群聊'}`, cat: '红包', kind: 'redpacket', noFamily: true });
            if (!rec) return;
            const before = g ? g.history.length : 0;
            form.__wlPass = true;
            try { form.dispatchEvent(new Event('submit', { cancelable: true, bubbles: true })); } finally { form.__wlPass = false; }
            if (g) {
                const msg = g.history.slice(before).reverse().find(x => x.type === 'red-packet');
                if (msg) { msg.walletPaid = amount; rec.rpId = msg.id; persist(); }
            }
        }, true);
    }

    // ===================== 送礼物：可填价格并扣款 =====================
    function hookGift() {
        if (typeof window.sendMyGift !== 'function' || window.sendMyGift.__wl) return;
        const orig = window.sendMyGift;
        const wrapped = function (description) {
            const w = W();
            if (!description || w.askGiftPrice === false) return orig.apply(this, arguments);
            const isPrivate = (typeof currentChatType !== 'undefined' && currentChatType === 'private');
            const count = isPrivate ? 1 : Math.max(1, ((typeof currentGroupAction !== 'undefined' && currentGroupAction.recipients) || []).length);
            const ch = isPrivate ? charById(currentChatId) : null;
            const self = this;
            return new Promise((resolve) => {
                let sent = false;
                const ov = openForm({
                    title: '这份礼物的价格', submit: '送出',
                    fields: [
                        { key: 'price', label: `价格${isPrivate ? '' : '（每份）'}`, type: 'number', value: '', placeholder: '0 或留空 = 心意无价，不扣款' },
                        { key: 'tip', type: 'note', text: '填了价格会从你选的零钱/银行卡扣款（亲属卡不能买礼物），Ta 也会知道这份礼物值多少。可在「钱包设置」里关掉这个询问。' }
                    ],
                    onSubmit: async (v) => {
                        const price = r2(num(v.price));
                        let desc = description;
                        if (price > 0) {
                            const rec = await checkout({ amount: r2(price * count), title: `礼物 · ${description.slice(0, 18)}`, cat: '购物', kind: 'gift', noFamily: true, charId: ch ? ch.id : null });
                            if (!rec) return '已取消，没有送出';
                            desc = `${description}（约¥${price}）`;
                        }
                        sent = true;
                        resolve(orig.call(self, desc));
                    }
                });
                // 点取消/空白处关闭：不送出
                const watch = new MutationObserver(() => { if (!document.body.contains(ov)) { watch.disconnect(); if (!sent) resolve(); } });
                watch.observe(document.body, { childList: true });
            });
        };
        wrapped.__wl = true;
        window.sendMyGift = wrapped;
    }

    function hookChatFlow() {
        // 我同意代付：先选卡付款，付成功才真正回复
        if (typeof window.sendPayResponse === 'function' && !window.sendPayResponse.__wl) {
            const orig = window.sendPayResponse;
            const wrapped = async function (msgId, action) {
                try {
                    if (action === 'pay') {
                        const ch = charById(currentChatId);
                        const msg = ch && ch.history.find(m => m.id === msgId);
                        const q = msg && /发起了代付请求[：:]\s*([\d.,]+)\|([\s\S]*?)\]/.exec(msg.content || '');
                        if (q && num(q[1]) > 0) {
                            const rec = await checkout({ amount: num(q[1]), title: `代付 · ${q[2].trim().slice(0, 24)}`, cat: '购物', kind: 'shop', noFamily: true, charId: ch.id });
                            if (!rec) return;
                        }
                    }
                } catch (e) { console.warn('wallet payfor', e); }
                return orig.apply(this, arguments);
            };
            wrapped.__wl = true;
            window.sendPayResponse = wrapped;
        }
        // AI 回完话：结算角色的花销 / 红包 / 转账
        if (typeof window.getAiReply === 'function' && !window.getAiReply.__wl) {
            const orig = window.getAiReply;
            const wrapped = async function (chatId, chatType) {
                try { return await orig.apply(this, arguments); }
                finally {
                    try {
                        W();
                        if (chatType === 'private') { reconcileCharSpend(charById(chatId)); reconcileGiven(charById(chatId)); }
                        else reconcileRedPackets();
                        reconcileTransfers();
                    } catch (e) { console.warn('wallet post-reply', e); }
                }
            };
            wrapped.__wl = true;
            window.getAiReply = wrapped;
        }
        // 把 AI 的 [FAMILY_CARD:额度|留言] 转成卡片消息
        if (typeof window.getMixedContent === 'function' && !window.getMixedContent.__wl) {
            const orig = window.getMixedContent;
            const wrapped = function () {
                const list = orig.apply(this, arguments);
                try {
                    (list || []).forEach(it => {
                        if (!it || typeof it.content !== 'string') return;
                        const m = /^[\[【［]\s*FAMILY_CARD\s*[:：]\s*([\d.,]+)\s*(?:[|｜]\s*([\s\S]*?))?\s*[\]】］]$/i.exec(it.content.trim());
                        if (m && num(m[1]) > 0) { it.content = `[亲属卡邀请：${r2(num(m[1]))}元；留言：${(m[2] || '').trim()}]`; return; }
                        // 我给 Ta 开的卡：Ta 回应 / Ta 刷卡
                        const a = /^[\[【［]\s*FAMILY_(ACCEPT|DECLINE)\s*[\]】］]$/i.exec(it.content.trim());
                        if (a) { it.content = `[亲属卡回应：${a[1].toUpperCase() === 'ACCEPT' ? '收下' : '婉拒'}]`; return; }
                        const sp = /^[\[【［]\s*FAMILY_SPEND\s*[:：]\s*([\d.,]+)\s*(?:[|｜]\s*([\s\S]*?))?\s*[\]】］]$/i.exec(it.content.trim());
                        if (sp && num(sp[1]) > 0) it.content = `[亲属卡消费：${r2(num(sp[1]))}元；用途：${(sp[2] || '').trim().replace(/[\[\]【】]/g, '')}]`;
                    });
                } catch (e) { }
                return list;
            };
            wrapped.__wl = true;
            window.getMixedContent = wrapped;
        }
        // 渲染气泡：邀请消息换成卡片
        if (typeof window.createMessageBubbleElement === 'function' && !window.createMessageBubbleElement.__wl) {
            const orig = window.createMessageBubbleElement;
            const wrapped = function (message) {
                const el = orig.apply(this, arguments);
                try {
                    if (el && message && typeof message.content === 'string') {
                        const mc = message.content;
                        if (mc.indexOf('[亲属卡邀请') === 0) inviteBubble(message, el);
                        else if (mc.indexOf('[亲属卡回应') === 0 || mc.indexOf('[亲属卡消费') === 0 || G_INVITE_RE.test(mc.trim())) givenBubble(message, el);
                    }
                } catch (e) { console.warn(e); }
                return el;
            };
            wrapped.__wl = true;
            window.createMessageBubbleElement = wrapped;
        }
        // 点开红包详情时顺便结算
        if (typeof window.showRedPacketDetails === 'function' && !window.showRedPacketDetails.__wl) {
            const orig = window.showRedPacketDetails;
            const wrapped = function () { const r = orig.apply(this, arguments); try { reconcileRedPackets(); } catch (e) { } return r; };
            wrapped.__wl = true;
            window.showRedPacketDetails = wrapped;
        }
    }

    function promptText(ch) {
        const cw = ch && ch.wallet;
        const w = W();
        const fam = w.cards.filter(c => c.type === 'family' && c.charId === ch.id && !c.frozen);
        const known = cw && typeof cw.balance === 'number';
        const me = ch.myName || '我';
        let t = '【钱包与花销】';
        if (known) t += `你的余额约 ${fmt(cw.balance)}${cw.income ? '（' + cw.income + '）' : ''}。转账、买东西、送礼物、开亲属卡、替${me}代付都会真实扣你的余额，要量力而行：金额超出承受能力时就犹豫、减少、婉拒或换个方式，别凭空有花不完的钱。`;
        t += `\n送礼物时在描述末尾标价：[${ch.realName}送来的礼物：一束白玫瑰（约¥168）]。`;
        fam.forEach(c => { t += `\n你已给${me}开了亲属卡（月额度 ${fmt(c.monthlyLimit || 0)}，本月已用 ${fmt(usedThisMonth(c))}），${me}刷卡时你会收到扣款通知，按人设自然回应。`; });
        const pending = (ch.history || []).slice(-30).some(m => m.role === 'assistant' && typeof m.content === 'string' && m.content.indexOf('[亲属卡邀请') === 0 && !m.wlInviteStatus);
        if (!fam.length && !pending) t += `\n若按人设和关系，你想主动给${me}开亲属卡（让TA花你的钱），可单独发一条：[FAMILY_CARD:每月额度数字|一句留言]，如 [FAMILY_CARD:3000|想花什么就花，别替我省]。额度量力而行，别频繁发，每次最多一条，对方没回应前别重复。`;
        else if (pending) t += `\n你刚给${me}发了一张亲属卡邀请，对方还没回应，不要重复发。`;
        // 我（用户）给 Ta 开的亲属卡
        const gl = givenOf(ch);
        const gp = gl.filter(g => g.status === 'pending').pop(), ga = gl.filter(g => g.status === 'active').pop();
        if (gp) t += `\n${me}刚给你开通了一张亲属卡（每月额度 ${fmt(gp.monthlyLimit || 0)}${gp.perLimit ? '，单笔上限 ' + fmt(gp.perLimit) : ''}${gp.note ? '，留言：' + gp.note : ''}），正在等你回应。请按你的人设和与${me}的关系决定：收下就单独发一条 [FAMILY_ACCEPT]，婉拒就单独发一条 [FAMILY_DECLINE]（二选一，只发一条），再用一条普通消息自然地说出你的想法。`;
        else if (ga && !ga.frozen) t += `\n${me}给你开了一张亲属卡（月额度 ${fmt(ga.monthlyLimit || 0)}，本月已用 ${fmt(givenUsed(ga))}，还剩 ${fmt(givenAvail(ga))}${ga.perLimit ? '，单笔上限 ' + fmt(ga.perLimit) : ''}）。刷这张卡花的是${me}的钱，不是你自己的余额。想用它买自己的东西时，单独发一条：[FAMILY_SPEND:金额数字|用途]，如 [FAMILY_SPEND:68|买了杯奶茶]。要懂分寸：别频繁刷、别一次花光、别超过额度；刷卡失败会收到通知，按人设自然回应。`;
        else if (ga && ga.frozen) t += `\n${me}暂时停用了给你的那张亲属卡，现在刷不了。`;
        return t;
    }

    // ===================== 界面：公共 =====================
    const state = { mode: 'me', charId: '', idx: 0, all: false, generating: false };

    function screenEl(mode) { return document.getElementById(mode === 'me' ? 'wallet-screen' : 'peek-wallet-screen'); }

    function viewCards() {
        if (state.mode === 'me') {
            const w = W();
            const mine = w.cards.map(c => ({
                id: c.id, ref: c, kind: c.type, grad: GRADS[(c.color || 0) % GRADS.length],
                title: c.name, tag: c.type === 'family' ? '亲属卡' : (c.type === 'bank' ? '储蓄卡' : '电子钱包'), tail: c.tail || '',
                bigLabel: c.type === 'family' ? '本月可用额度' : '余额', big: fmt(available(c)),
                foot: c.type === 'family' ? `来自 ${cname(charById(c.charId))} · 月额度 ${fmt(c.monthlyLimit || 0)}` : (c.id === w.activeCardId ? '默认支付' : ''),
                frozen: !!c.frozen
            }));
            // 我给角色开的亲属卡：排在自己的卡后面
            const given = givenList().map(g => {
                const gch = charById(g.charId), st = g.status;
                return {
                    id: g.id, ref: g, kind: 'given', grad: GRADS[(g.color || 2) % GRADS.length],
                    title: `亲属卡 → ${cname(gch)}`, tag: '亲属卡 · 送出', tail: '',
                    bigLabel: st === 'active' ? '本月 Ta 已刷' : '状态', big: st === 'active' ? fmt(givenUsed(g)) : (st === 'pending' ? '等 Ta 收下' : 'Ta 已婉拒'),
                    foot: `月额度 ${fmt(g.monthlyLimit || 0)}${g.frozen ? ' · 已暂停' : ''}`, frozen: !!g.frozen || st === 'declined'
                };
            });
            return mine.concat(given);
        }
        const ch = charById(state.charId), cw = ensureCW(ch);
        const list = [{
            id: 'main', kind: 'bank', grad: GRADS[5], title: cw.bankName || '钱包', tag: '银行卡', tail: cw.tail || '',
            bigLabel: '余额', big: typeof cw.balance === 'number' ? fmt(cw.balance) : '—', foot: cw.income || ''
        }];
        W().cards.filter(c => c.type === 'family' && c.charId === ch.id).forEach(c => list.push({
            id: c.id, ref: c, kind: 'family', grad: GRADS[(c.color || 1) % GRADS.length], title: `亲属卡 → ${ch.myName || '我'}`, tag: '亲属卡', tail: '',
            bigLabel: '本月已被刷', big: fmt(usedThisMonth(c)), foot: `月额度 ${fmt(c.monthlyLimit || 0)}${c.frozen ? ' · 已暂停' : ''}`, frozen: !!c.frozen
        }));
        // Ta 手里我给的亲属卡（Ta 收下后才出现）
        givenOf(ch).filter(g => g.status === 'active').forEach(g => list.push({
            id: g.id, ref: g, kind: 'given-peek', grad: GRADS[(g.color || 2) % GRADS.length], title: `亲属卡 ← ${ch.myName || '我'}`, tag: '亲属卡', tail: '',
            bigLabel: '本月已刷', big: fmt(givenUsed(g)), foot: `月额度 ${fmt(g.monthlyLimit || 0)}${g.frozen ? ' · 已暂停' : ''}`, frozen: !!g.frozen
        }));
        return list;
    }

    function viewRecords(cur) {
        let out = [];
        if (state.mode === 'me') {
            const w = W();
            out = w.ledger.filter(r => state.all || (cur.kind === 'given' ? r.givenId === cur.id : r.cardId === cur.id)).map(r => {
                const c = cardById(r.cardId);
                return { ts: r.ts, title: r.title, sub: `${fmtTime(r.ts)}${state.all && c ? ' · ' + c.name : ''}`, amount: r.amount, cat: r.cat };
            });
        } else {
            const ch = charById(state.charId), cw = ensureCW(ch);
            if (cur.id === 'main') {
                out = cw.seed.concat(cw.ledger).map(r => ({ ts: r.ts, title: r.title, sub: `${fmtTime(r.ts)}${r.sub ? ' · ' + r.sub : ''}`, amount: r.amount, cat: r.cat, fresh: !!r.unread }));
            } else {
                out = W().ledger.filter(r => r.cardId === cur.id || r.givenId === cur.id).map(r => ({ ts: r.ts, title: r.givenId ? `刷卡 · ${r.what || '消费'}` : `${ch.myName || '我'}消费 · ${r.title}`, sub: fmtTime(r.ts), amount: r.amount, cat: '亲属卡' }));
            }
        }
        return out.sort((a, b) => b.ts - a.ts);
    }

    function cardHtml(v, i) {
        return `<div class="wl-card${v.frozen ? ' frozen' : ''}" data-i="${i}" style="--g0:${v.grad[0]};--g1:${v.grad[1]}">
            <div class="wl-card-top"><span class="wl-card-name">${esc(v.title)}</span><span class="wl-card-tag">${esc(v.tag)}${v.frozen ? ' · 已暂停' : ''}</span></div>
            <div class="wl-card-mid"><div class="wl-card-label">${esc(v.bigLabel)}</div><div class="wl-card-big">${esc(v.big)}</div></div>
            <div class="wl-card-foot"><span class="wl-card-l"><i class="wl-emv"></i>${v.tail ? '<b>•••• ' + esc(v.tail) + '</b>' : ''}</span><span class="wl-card-foot-r">${esc(v.foot || '')}</span></div>
        </div>`;
    }

    function panelHtml(v) {
        const me = state.mode === 'me';
        const k = mkey(Date.now());
        let stat = '';
        if (v.kind === 'family') {
            const c = v.ref, used = usedThisMonth(c), lim = c.monthlyLimit || 0;
            const pct = lim > 0 ? Math.min(100, Math.round(used / lim * 100)) : 0;
            stat = `<div class="wl-limit"><div class="wl-limit-row"><span>本月已用 ${fmt(used)}</span><span>额度 ${fmt(lim)}</span></div>
                <div class="wl-bar"><i style="width:${pct}%"></i></div>
                <div class="wl-limit-sub">${c.perLimit ? '单笔上限 ' + fmt(c.perLimit) + ' · ' : ''}${me ? '花的是 ' + esc(cname(charById(c.charId))) + ' 的钱，刷卡后 Ta 会收到通知' : '每次被刷，你都会收到一条扣款通知'}</div></div>`;
        } else if (v.kind === 'given' || v.kind === 'given-peek') {
            const g = v.ref, used = givenUsed(g), lim = g.monthlyLimit || 0;
            const pct = lim > 0 ? Math.min(100, Math.round(used / lim * 100)) : 0;
            const gch = charById(g.charId), who = cname(gch), mn = (gch && gch.myName) || '我';
            const sub = !me ? `刷这张卡花的是 ${mn} 的钱` : g.status === 'pending' ? `${who} 还没回应这张卡，Ta 回应后才能刷` : g.status === 'declined' ? `${who} 婉拒了这张卡，可以撤回后重新开` : `Ta 刷卡会从「${fundOf(g).name}」扣你的钱，每次你都会在聊天里收到通知`;
            stat = `<div class="wl-limit"><div class="wl-limit-row"><span>本月已刷 ${fmt(used)}</span><span>额度 ${fmt(lim)}</span></div>
                <div class="wl-bar"><i style="width:${pct}%"></i></div>
                <div class="wl-limit-sub">${g.perLimit ? '单笔上限 ' + fmt(g.perLimit) + ' · ' : ''}${esc(sub)}</div></div>`;
        } else {
            let out = 0, inn = 0;
            const list = me ? W().ledger.filter(r => r.cardId === v.id) : (() => { const cw = ensureCW(charById(state.charId)); return cw.seed.concat(cw.ledger); })();
            list.forEach(r => { if (mkey(r.ts) === k) { if (r.amount < 0) out += -r.amount; else inn += r.amount; } });
            stat = `<div class="wl-stat"><div><span>本月支出</span><b>${fmt(out)}</b></div><i></i><div><span>本月收入</span><b>${fmt(inn)}</b></div></div>`;
        }
        const note = (!me && v.id === 'main' && ensureCW(charById(state.charId)).note) ? `<div class="wl-note">“${esc(ensureCW(charById(state.charId)).note)}”</div>` : '';
        const A = (act, label, ic, cls) => `<button class="${cls || ''}" data-act="${act}"><i>${IC(P[ic], 20)}</i><span>${label}</span></button>`;
        let acts = '';
        if (me && v.kind === 'given') {
            const g = v.ref;
            acts = [
                g.status === 'pending' ? A('activate', '直接生效', 'play') : '',
                g.status === 'active' ? A('freeze', g.frozen ? '恢复使用' : '暂停使用', g.frozen ? 'play' : 'pause') : '',
                A('edit', '编辑', 'edit'),
                A('del', '撤回', 'trash', 'danger')
            ].join('');
        } else if (me) {
            const c = v.ref, w = W();
            acts = [
                c.id !== w.activeCardId ? A('default', '设为默认', 'star') : `<button class="on" disabled><i>${IC(P.star, 20)}</i><span>默认支付</span></button>`,
                c.type !== 'family' ? A('adjust', '调整余额', '调整') : '',
                c.type === 'family' ? A('freeze', c.frozen ? '恢复使用' : '暂停使用', c.frozen ? 'play' : 'pause') : '',
                A('edit', '编辑', 'edit'),
                c.type !== 'cash' ? A('del', c.type === 'family' ? '解除绑定' : '删除', 'trash', 'danger') : ''
            ].join('');
        } else if (v.id === 'main') {
            acts = A('cw-edit', '修改', 'edit') + A('cw-regen', '重新生成', 'refresh');
        } else {
            acts = `<button data-act="cw-regen" style="display:none"></button>`;
        }
        return `${note}${stat}<div class="wl-acts">${acts}</div>`;
    }

    function recordsHtml(cur) {
        const recs = viewRecords(cur);
        const me = state.mode === 'me';
        const head = `<div class="wl-rec-head"><span>消费记录</span>${me ? `<button class="wl-link" data-act="toggle-all">${state.all ? '只看当前卡' : '查看全部卡片'}</button>` : ''}</div>`;
        if (!recs.length) return head + `<div class="wl-empty"><div class="wl-empty-ic">${CAT_ICON['其他']}</div>还没有记录</div>`;
        const groups = [];
        recs.slice(0, 150).forEach(r => {
            const dl = dayLabel(r.ts);
            let g = groups[groups.length - 1];
            if (!g || g.dl !== dl) { g = { dl, list: [], out: 0 }; groups.push(g); }
            g.list.push(r);
            if (r.amount < 0) g.out += -r.amount;
        });
        return head + groups.map(g => `<div class="wl-day"><span>${esc(g.dl)}</span>${g.out > 0 ? `<em>支出 ${fmt(g.out)}</em>` : ''}</div>`
            + g.list.map(r => `<div class="wl-rec${r.fresh ? ' fresh' : ''}"><span class="wl-rec-ic" style="background:${(CAT_TINT[r.cat] || CAT_TINT['其他'])[0]};color:${(CAT_TINT[r.cat] || CAT_TINT['其他'])[1]}">${CAT_ICON[r.cat] || CAT_ICON['其他']}</span>
                <div class="wl-rec-info"><div class="wl-rec-title">${esc(r.title)}</div><div class="wl-rec-sub">${esc(r.sub)}</div></div>
                <div class="wl-rec-amt ${r.amount > 0 ? 'plus' : ''}">${fmt(r.amount, true)}</div></div>`).join('')).join('');
    }

    function renderBelow() {
        const root = screenEl(state.mode);
        if (!root) return;
        const cards = viewCards();
        if (state.idx >= cards.length) state.idx = Math.max(0, cards.length - 1);
        const cur = cards[state.idx];
        const dots = root.querySelector('.wl-dots');
        if (dots) dots.innerHTML = cards.length > 1 ? cards.map((c, i) => `<i class="${i === state.idx ? 'on' : ''}" data-i="${i}"></i>`).join('') : '';
        const hint = root.querySelector('.wl-hint');
        if (hint) hint.textContent = cards.length > 1 ? `${state.idx + 1} / ${cards.length} · 左右滑动切换卡片` : '';
        const below = root.querySelector('.wl-below');
        if (below && cur) below.innerHTML = panelHtml(cur) + `<div class="wl-rec-wrap">${recordsHtml(cur)}</div>`;
    }

    // 叠放卡堆：当前卡在最上，后面的卡露出一点边；滑走的卡飞到左边
    function styleCard(el, d) {
        const st = el.style, k = Math.abs(d), sg = d < 0 ? -1 : 1, kk = Math.min(k, 1);
        st.transform = d === 0 ? 'translate3d(0,0,0) scale(1)' : `translate3d(${sg * kk * 46}px,0,0) scale(${1 - kk * 0.07})`;
        st.opacity = k > 1 ? '0' : '1';
        st.zIndex = String(20 - k);
        st.pointerEvents = k > 1 ? 'none' : '';
        st.filter = k ? 'brightness(.94)' : '';
    }
    function layoutDeck(root) {
        const deck = root && root.querySelector('.wl-deck');
        if (!deck) return;
        Array.from(deck.children).forEach((el, i) => { el.classList.remove('drag'); el.classList.toggle('top', i === state.idx); styleCard(el, i - state.idx); });
    }
    function setIdx(i) {
        const n = viewCards().length;
        i = Math.max(0, Math.min(n - 1, i));
        const root = screenEl(state.mode);
        state.idx = i;
        layoutDeck(root);
        renderBelow();
    }

    function render() {
        const root = screenEl(state.mode);
        if (!root) return;
        const me = state.mode === 'me';
        if (me) { reconcileTransfers(); reconcileRedPackets(); chars().forEach(c => { reconcileCharSpend(c); reconcileGiven(c); }); }
        const cards = viewCards();
        if (state.idx >= cards.length) state.idx = Math.max(0, cards.length - 1);
        const ch = me ? null : charById(state.charId);
        root.innerHTML = `
            <header class="app-header">
                <button class="back-btn" data-target="${me ? 'more-screen' : 'peek-screen'}">‹</button>
                <div class="title-container"><h1 class="title">${me ? '钱包' : esc(cname(ch)) + ' 的钱包'}</h1></div>
                ${me ? '<button class="action-btn wl-head-btn" data-act="add" title="添加卡片">＋</button>' : '<button class="action-btn wl-head-btn" data-act="cw-regen" title="重新生成">↻</button>'}
            </header>
            <main class="content wl-main">
                <div class="wl-deck-wrap"><div class="wl-deck">${cards.map(cardHtml).join('')}</div></div>
                <div class="wl-dots"></div>
                <div class="wl-hint"></div>
                <div class="wl-below"></div>
                ${me ? '<div class="wl-foot"><button class="wl-link" data-act="settings">钱包设置</button></div>' : ''}
            </main>`;
        layoutDeck(root);
        renderBelow();
    }

    // 拖动手势：只有最上面那张能被拖
    function bindDeck(root) {
        let drag = null;
        root.addEventListener('pointerdown', (e) => {
            const card = e.target.closest && e.target.closest('.wl-card');
            if (!card || !root.contains(card) || e.target.closest('[data-act]')) return;
            if (Number(card.dataset.i) !== state.idx) return;
            drag = { el: card, x: e.clientX, y: e.clientY, dx: 0, on: false, id: e.pointerId };
        });
        root.addEventListener('pointermove', (e) => {
            if (!drag || e.pointerId !== drag.id) return;
            const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
            if (!drag.on) {
                if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy)) return;
                drag.on = true; drag.el.classList.add('drag');
                try { drag.el.setPointerCapture(e.pointerId); } catch (_) { }
            }
            // 到头了还硬拖：加一点阻力
            const n = viewCards().length;
            const edge = (dx < 0 && state.idx >= n - 1) || (dx > 0 && state.idx <= 0);
            drag.dx = edge ? dx * 0.25 : dx;
            drag.el.style.transform = `translate3d(${drag.dx}px,0,0)`;
        });
        const end = () => {
            if (!drag) return;
            const d = drag; drag = null;
            if (!d.on) return;
            d.el.classList.remove('drag');
            if (d.dx < -50) setIdx(state.idx + 1);
            else if (d.dx > 50) setIdx(state.idx - 1);
            else layoutDeck(root);
        };
        root.addEventListener('pointerup', end);
        root.addEventListener('pointercancel', end);
    }

    // ===================== 表单 / 选择弹窗 =====================
    function openChoice(title, items) {
        const ov = openOverlay(`<div class="wl-sheet"><div class="wl-sheet-title">${esc(title)}</div>
            ${items.map((it, i) => `<div class="wl-choice" data-i="${i}"><div class="wl-choice-t">${esc(it.label)}</div><div class="wl-choice-d">${esc(it.desc || '')}</div></div>`).join('')}
            <div class="wl-sheet-btns"><button class="wl-btn ghost" data-x style="flex:1">取消</button></div></div>`);
        ov.addEventListener('click', (e) => {
            if (e.target === ov || e.target.closest('[data-x]')) { ov.remove(); return; }
            const c = e.target.closest('.wl-choice');
            if (c) { ov.remove(); items[Number(c.dataset.i)].fn(); }
        });
    }
    function openForm(cfg) {
        const fields = cfg.fields || [];
        const body = fields.map(f => {
            const id = 'wl-f-' + f.key;
            if (f.type === 'note') return `<div class="wl-f-note">${f.html || esc(f.text || '')}</div>`;
            if (f.type === 'checkbox') return `<label class="wl-f-check"><input type="checkbox" id="${id}" ${f.value ? 'checked' : ''}><span>${esc(f.label)}${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</span></label>`;
            if (f.type === 'select') return `<div class="wl-f"><label for="${id}">${esc(f.label)}</label><select id="${id}">${(f.options || []).map(o => `<option value="${esc(o.v)}" ${String(o.v) === String(f.value) ? 'selected' : ''}>${esc(o.l)}</option>`).join('')}</select></div>`;
            return `<div class="wl-f"><label for="${id}">${esc(f.label)}</label><input id="${id}" type="${f.type === 'number' ? 'number' : 'text'}" ${f.type === 'number' ? 'step="0.01" inputmode="decimal"' : ''} value="${esc(f.value == null ? '' : f.value)}" placeholder="${esc(f.placeholder || '')}" ${f.maxlength ? `maxlength="${f.maxlength}"` : ''}>${f.hint ? `<small>${esc(f.hint)}</small>` : ''}</div>`;
        }).join('');
        const ov = openOverlay(`<div class="wl-sheet"><div class="wl-sheet-title">${esc(cfg.title)}</div><div class="wl-form">${body}</div>
            <div class="wl-sheet-btns"><button class="wl-btn ghost" data-x>取消</button><button class="wl-btn primary" data-ok>${esc(cfg.submit || '确定')}</button></div></div>`);
        ov.addEventListener('click', async (e) => {
            if (e.target === ov || e.target.closest('[data-x]')) { ov.remove(); return; }
            if (!e.target.closest('[data-ok]')) return;
            const vals = {};
            fields.forEach(f => {
                if (f.type === 'note') return;
                const el = ov.querySelector('#wl-f-' + f.key);
                vals[f.key] = f.type === 'checkbox' ? el.checked : el.value.trim();
            });
            const res = await cfg.onSubmit(vals);
            if (typeof res === 'string' && res) { toast(res); return; }
            ov.remove();
        });
        return ov;
    }

    // ===================== 我的钱包：操作 =====================
    function addCardFlow() {
        openChoice('添加卡片', [
            { label: '银行卡', desc: '自己的储蓄卡，有余额，花超了会被拦下', fn: addBankForm },
            { label: '亲属卡（Ta 给我）', desc: '某个角色给你绑的卡，花 Ta 的钱，有月额度；刷卡后 Ta 会收到通知', fn: addFamilyForm },
            { label: '亲属卡（我给 Ta）', desc: '你给某个角色开一张卡，Ta 收下后可以花你的钱，有月额度；Ta 每次刷卡你都会收到通知', fn: giveFamilyForm }
        ]);
    }
    function addBankForm() {
        openForm({
            title: '添加银行卡', submit: '添加',
            fields: [
                { key: 'name', label: '卡名', value: '储蓄卡', maxlength: 12 },
                { key: 'tail', label: '卡号尾号（选填）', placeholder: '4 位数字', maxlength: 4 },
                { key: 'balance', label: '初始余额', type: 'number', value: '1000' }
            ],
            onSubmit: async (v) => {
                if (!v.name) return '请填写卡名';
                const w = W();
                w.cards.push({ id: uid('bk'), type: 'bank', name: v.name, tail: v.tail.replace(/\D/g, '').slice(0, 4), balance: Math.max(0, r2(num(v.balance))), color: w.cards.length % GRADS.length, createdAt: Date.now() });
                state.idx = w.cards.length - 1;
                await persist(); render(); toast('已添加银行卡');
            }
        });
    }
    function addFamilyForm() {
        const list = chars();
        if (!list.length) return toast('还没有角色，先去添加一个吧');
        openForm({
            title: '绑定亲属卡', submit: '绑定',
            fields: [
                { key: 'charId', label: '谁给你绑的', type: 'select', value: list[0].id, options: list.map(c => ({ v: c.id, l: cname(c) })) },
                { key: 'monthlyLimit', label: '每月额度', type: 'number', value: '2000' },
                { key: 'perLimit', label: '单笔上限（选填，0 为不限）', type: 'number', value: '0' },
                { key: 'sync', label: '在聊天里留一条开通通知，并让 Ta 知道', type: 'checkbox', value: true, hint: '关闭则只是你自己记着，Ta 不会知道' },
                { key: 'tip', type: 'note', text: '刷这张卡花的是 Ta 的钱：Ta 的余额不够会被拦下；每次被刷，Ta 都会收到扣款通知。Ta 的余额可在「查手机 → 钱包」里查看。' }
            ],
            onSubmit: async (v) => {
                const ch = charById(v.charId);
                const lim = r2(num(v.monthlyLimit));
                if (!ch) return '请选择角色';
                if (!(lim > 0)) return '请填写大于 0 的月额度';
                const w = W();
                w.cards.push({ id: uid('fm'), type: 'family', name: `${cname(ch)}的亲属卡`, charId: ch.id, monthlyLimit: lim, perLimit: Math.max(0, r2(num(v.perLimit))), color: (w.cards.length + 1) % GRADS.length, createdAt: Date.now() });
                state.idx = w.cards.length - 1;
                if (v.sync) chatNotice(ch, `${cname(ch)} 为你开通了亲属卡，每月额度 ${fmt(lim)}`, `${ch.realName || cname(ch)}给${ch.myName || '我'}开通了亲属卡（每月额度 ${fmt(lim)}）。之后${ch.myName || '我'}刷这张卡消费，扣的是你的钱，你会收到扣款通知。`);
                await persist(); render(); toast('已绑定亲属卡');
            }
        });
    }
    function giveFamilyForm() {
        const list = chars();
        if (!list.length) return toast('还没有角色，先去添加一个吧');
        const w = W();
        const funds = w.cards.filter(c => c.type !== 'family');
        openForm({
            title: '给 Ta 开亲属卡', submit: '发给 Ta',
            fields: [
                { key: 'charId', label: '开给谁', type: 'select', value: list[0].id, options: list.map(c => ({ v: c.id, l: cname(c) })) },
                { key: 'monthlyLimit', label: '每月额度', type: 'number', value: '2000' },
                { key: 'perLimit', label: '单笔上限（选填，0 为不限）', type: 'number', value: '0' },
                { key: 'fundId', label: 'Ta 刷卡从哪里扣', type: 'select', value: (cashCard() || funds[0]).id, options: funds.map(c => ({ v: c.id, l: `${c.name}（余额 ${fmt(c.balance || 0)}）` })) },
                { key: 'note', label: '留言（选填）', value: '', maxlength: 30, placeholder: '例如：想吃什么就买' },
                { key: 'tip', type: 'note', text: 'Ta 在聊天里收下后才能用。Ta 刷这张卡花的是你的钱：额度或余额不够会被拦下，每次刷卡你都会收到通知；你可以随时暂停或撤回。' }
            ],
            onSubmit: async (v) => {
                const ch = charById(v.charId);
                const lim = r2(num(v.monthlyLimit));
                if (!ch) return '请选择角色';
                if (!(lim > 0)) return '请填写大于 0 的月额度';
                if (givenOf(ch).some(g => g.status !== 'declined')) return '你已经给 Ta 开过一张亲属卡了，可以在卡片里修改额度';
                w.given = givenList().filter(g => !(g.charId === ch.id && g.status === 'declined'));
                const g = { id: uid('gv'), charId: ch.id, monthlyLimit: lim, perLimit: Math.max(0, r2(num(v.perLimit))), fundId: v.fundId, note: v.note || '', status: 'pending', frozen: false, color: (w.cards.length + 2) % GRADS.length, createdAt: Date.now() };
                w.given.push(g);
                sendGivenInvite(ch, g);
                state.mode = 'me';
                state.idx = viewCards().length - 1;
                await persist(); render(); toast('已发给 Ta，等 Ta 回应');
                if (w.autoReact && typeof getAiReply === 'function') setTimeout(() => { try { getAiReply(ch.id, 'private', true); } catch (e) { } }, 600);
            }
        });
    }
    function editGivenForm(g) {
        const funds = W().cards.filter(c => c.type !== 'family');
        openForm({
            title: '编辑送出的亲属卡', submit: '保存',
            fields: [
                { key: 'monthlyLimit', label: '每月额度', type: 'number', value: g.monthlyLimit || 0 },
                { key: 'perLimit', label: '单笔上限（0 为不限）', type: 'number', value: g.perLimit || 0 },
                { key: 'fundId', label: 'Ta 刷卡从哪里扣', type: 'select', value: fundOf(g).id, options: funds.map(c => ({ v: c.id, l: `${c.name}（余额 ${fmt(c.balance || 0)}）` })) },
                { key: 'color', label: '卡面颜色', type: 'select', value: g.color || 0, options: GRADS.map((x, i) => ({ v: i, l: ['蜜桃粉', '梦幻紫', '薄荷渐变', '日落橙', '靛蓝', '石墨黑'][i] })) }
            ],
            onSubmit: async (v) => {
                const lim = r2(num(v.monthlyLimit));
                if (!(lim > 0)) return '月额度需大于 0';
                g.monthlyLimit = lim; g.perLimit = Math.max(0, r2(num(v.perLimit))); g.fundId = v.fundId; g.color = Number(v.color) || 0;
                await persist(); render();
            }
        });
    }
    // 对送出的卡做 暂停 / 恢复 / 撤回 / 直接生效；有改动时在聊天里留一条通知让 Ta 知道
    function givenAct(act, g) {
        const ch = charById(g.charId), me = (ch && ch.myName) || '我', w = W();
        const tell = (disp, ctx) => { if (ch && w.syncChat !== false) chatNotice(ch, disp, ctx); };
        if (act === 'activate') { g.status = 'active'; persist(); render(); return toast('已设为生效，Ta 现在可以刷这张卡'); }
        if (act === 'freeze') {
            g.frozen = !g.frozen;
            tell(g.frozen ? `你暂停了 ${cname(ch)} 的亲属卡` : `你恢复了 ${cname(ch)} 的亲属卡`, g.frozen ? `${me}暂时停用了给你的亲属卡，现在刷不了。请自然地回应。` : `${me}恢复了给你的亲属卡，又可以刷了。`);
            persist(); render(); return;
        }
        if (act === 'del') {
            if (!confirm(`撤回给 ${cname(ch)} 的亲属卡吗？\n（已经发生的消费记录会保留）`)) return;
            w.given = givenList().filter(x => x.id !== g.id);
            if (g.status !== 'declined') tell(`你撤回了给 ${cname(ch)} 的亲属卡`, `${me}撤回了给你的亲属卡，之后刷不了了。请按人设自然地回应。`);
            state.idx = 0; persist(); render();
        }
    }
    function editCardForm(c) {
        const fam = c.type === 'family';
        openForm({
            title: '编辑卡片', submit: '保存',
            fields: [
                { key: 'name', label: '卡名', value: c.name, maxlength: 12 },
                ...(fam ? [
                    { key: 'monthlyLimit', label: '每月额度', type: 'number', value: c.monthlyLimit || 0 },
                    { key: 'perLimit', label: '单笔上限（0 为不限）', type: 'number', value: c.perLimit || 0 }
                ] : [{ key: 'tail', label: '卡号尾号', value: c.tail || '', maxlength: 4 }]),
                { key: 'color', label: '卡面颜色', type: 'select', value: c.color || 0, options: GRADS.map((g, i) => ({ v: i, l: ['蜜桃粉', '梦幻紫', '薄荷渐变', '日落橙', '靛蓝', '石墨黑'][i] })) }
            ],
            onSubmit: async (v) => {
                if (!v.name) return '请填写卡名';
                c.name = v.name; c.color = Number(v.color) || 0;
                if (fam) { const lim = r2(num(v.monthlyLimit)); if (!(lim > 0)) return '月额度需大于 0'; c.monthlyLimit = lim; c.perLimit = Math.max(0, r2(num(v.perLimit))); }
                else c.tail = v.tail.replace(/\D/g, '').slice(0, 4);
                await persist(); render();
            }
        });
    }
    function adjustForm(c) {
        openForm({
            title: `调整「${c.name}」余额`, submit: '确定',
            fields: [
                { key: 'bal', label: '调整后的余额', type: 'number', value: c.balance || 0 },
                { key: 'tip', type: 'note', text: '用于充值、补钱或手动校准，会留下一条「余额调整」记录。' }
            ],
            onSubmit: async (v) => {
                const nb = Math.max(0, r2(num(v.bal))), delta = r2(nb - (c.balance || 0));
                if (!delta) return;
                c.balance = nb;
                pushLedger({ id: uid('tx'), ts: Date.now(), cardId: c.id, amount: delta, title: delta > 0 ? '余额调整（增加）' : '余额调整（减少）', cat: '调整', kind: 'adjust' });
                await persist(); render();
            }
        });
    }
    function settingsForm() {
        const w = W();
        openForm({
            title: '钱包设置', submit: '保存',
            fields: [
                { key: 'sync', label: '亲属卡开通/被刷时，在聊天里留通知', type: 'checkbox', value: w.syncChat !== false, hint: '会写一行小字给你看，同时让 Ta 知道' },
                { key: 'gift', label: '送礼物时询问价格并扣款', type: 'checkbox', value: w.askGiftPrice !== false, hint: '关闭则送礼物不扣钱（和以前一样）' },
                { key: 'react', label: '被刷后立即让 Ta 回应', type: 'checkbox', value: !!w.autoReact, hint: '会立刻调用一次 API 让 Ta 发消息；关闭则等你下次聊天时 Ta 才会提起' }
            ],
            onSubmit: async (v) => { w.syncChat = !!v.sync; w.autoReact = !!v.react; w.askGiftPrice = !!v.gift; await persist(); toast('已保存'); }
        });
    }

    function handleAct(act) {
        const me = state.mode === 'me';
        const cards = viewCards(), cur = cards[state.idx];
        const c = cur && cur.ref;
        if (me && cur && cur.kind === 'given' && c) {
            if (act === 'edit') return editGivenForm(c);
            if (act === 'activate' || act === 'freeze' || act === 'del') return givenAct(act, c);
            if (act !== 'add' && act !== 'settings' && act !== 'toggle-all') return;
        }
        switch (act) {
            case 'add': return addCardFlow();
            case 'settings': return settingsForm();
            case 'toggle-all': state.all = !state.all; return renderBelow();
            case 'default': if (c) { W().activeCardId = c.id; persist(); render(); toast(`默认支付：${c.name}`); } return;
            case 'adjust': return c && adjustForm(c);
            case 'edit': return c && editCardForm(c);
            case 'freeze': if (c) { c.frozen = !c.frozen; persist(); render(); } return;
            case 'del':
                if (c && confirm(c.type === 'family' ? `解除「${c.name}」的绑定吗？\n（消费记录会保留）` : `删除「${c.name}」吗？\n卡内余额会一并清除，记录会保留。`)) {
                    const w = W();
                    w.cards = w.cards.filter(x => x.id !== c.id);
                    if (w.activeCardId === c.id) w.activeCardId = '';
                    state.idx = 0; persist(); render();
                }
                return;
            case 'cw-edit': return charEditForm();
            case 'cw-regen':
                if (!me) { const ch = charById(state.charId); if (ch && confirm('重新生成会覆盖 Ta 的余额和生成的流水（我们之间发生的真实记录会保留）。继续吗？')) regenChar(ch); }
                return;
        }
    }

    // ===================== 角色钱包 =====================
    function charEditForm() {
        const ch = charById(state.charId); if (!ch) return;
        const cw = ensureCW(ch);
        openForm({
            title: `修改 ${cname(ch)} 的钱包`, submit: '保存',
            fields: [
                { key: 'bal', label: '余额', type: 'number', value: typeof cw.balance === 'number' ? cw.balance : '' },
                { key: 'bank', label: '银行/钱包名称', value: cw.bankName || '', maxlength: 14 },
                { key: 'tail', label: '卡号尾号', value: cw.tail || '', maxlength: 4 },
                { key: 'income', label: '收入来源（一句话）', value: cw.income || '', maxlength: 30 }
            ],
            onSubmit: async (v) => {
                if (v.bal === '') return '请填写余额';
                cw.balance = Math.max(0, r2(num(v.bal))); cw.bankName = v.bank; cw.tail = v.tail.replace(/\D/g, '').slice(0, 4); cw.income = v.income;
                cw.generatedAt = cw.generatedAt || Date.now();
                await persist(); render();
            }
        });
    }

    function parseSeedTime(str, i) {
        const m = /(\d{1,2})[-\/月](\d{1,2})[日\s]*(\d{1,2}):(\d{2})/.exec(String(str || ''));
        if (m) {
            const n = new Date();
            let d = new Date(n.getFullYear(), +m[1] - 1, +m[2], +m[3], +m[4]);
            if (d.getTime() > Date.now()) d = new Date(n.getFullYear() - 1, +m[1] - 1, +m[2], +m[3], +m[4]);
            return d.getTime();
        }
        return Date.now() - (i + 1) * 86400000 * 1.3;
    }
    function buildWalletPrompt(ch) {
        let history = (ch.history || []).slice(-30);
        try { if (typeof filterHistoryForAI === 'function') history = filterHistoryForAI(ch, history); } catch (e) { }
        const ctx = history.map(m => m.content).join('\n');
        let p = `你正在模拟一个名为 ${ch.realName} 的角色的手机钱包。该角色的核心人设是：${ch.persona || '（无）'}。\n`;
        if (ch.myPersona) p += `作为参考，我（用户）的人设是：${ch.myPersona}\n`;
        p += `最近，我（称呼为 ${ch.myName}）和 ${ch.realName} 的对话如下：\n---\n${ctx}\n---\n`;
        p += `现在我正在偷看 Ta 手机里的「钱包」。请严格根据 Ta 的人设（职业、收入、家境、消费习惯、是否有挥霍/节俭的特点）和世界观，设定 Ta 合理的钱包余额和近期流水：\n`
            + `- 余额必须符合身份：学生/普通上班族通常几百到几万；高收入者几十万；富豪可达数百万甚至更高；不要一律给整数大数字，要有零头。\n`
            + `- 流水共 8 条，覆盖最近约两周，有收入也有支出，金额符合人设的消费水平，并可自然地呼应我们的聊天内容。支出金额为负数，收入为正数。\n`
            + `- 不要在文本里使用 & < > 这些符号。\n`
            + `你的输出必须只有 XML，以 <result> 为根节点，不要有任何额外解释：\n`
            + `<result><wallet>\n  <balance>12345.67</balance>\n  <bankName>银行或钱包名称</bankName>\n  <cardTail>4 位数字</cardTail>\n  <income>收入来源一句话，例如：月薪约 2.8 万</income>\n  <note>Ta 看到自己余额时的一句内心话（15 字内，可空）</note>\n`
            + `  <records>\n    <record><title>商家或事由</title><amount>-38.5</amount><time>MM-DD HH:mm</time><cat>餐饮</cat></record>\n  </records>\n</wallet></result>\n`
            + `cat 只能是：餐饮、购物、转账、交通、娱乐、医疗、收入、其他。`;
        return p;
    }
    function parseWalletXML(str) {
        const m = String(str).match(/<result>[\s\S]*<\/result>/i);
        const doc = new DOMParser().parseFromString(m ? m[0] : String(str), 'text/xml');
        if (doc.getElementsByTagName('parsererror').length) throw new Error('XML 解析错误');
        const root = doc.querySelector('wallet') || doc;
        const t = (tag, n) => { const e = (n || root).querySelector(tag); return e ? e.textContent.trim() : ''; };
        const bal = num(t('balance'));
        if (!isFinite(bal) || t('balance') === '') throw new Error('没有解析到余额');
        const seed = Array.from(root.querySelectorAll('record')).map((r, i) => {
            const cat = t('cat', r) || '其他';
            let amt = num(t('amount', r));
            if (cat === '收入' && amt < 0) amt = -amt;
            return { id: uid('sd'), ts: parseSeedTime(t('time', r), i), title: t('title', r) || '消费', amount: r2(amt), cat: CAT_TINT[cat] ? cat : '其他' };
        }).filter(x => x.amount !== 0);
        return { balance: Math.max(0, r2(bal)), bankName: t('bankName'), tail: t('cardTail').replace(/\D/g, '').slice(0, 4), income: t('income'), note: t('note'), seed };
    }

    async function regenChar(ch) {
        if (state.generating) return toast('正在生成中，请稍候…');
        let cfg;
        try { cfg = resolveAuxiliaryApiConfig('peek'); } catch (e) { cfg = null; }
        if (!cfg || !cfg.url || !cfg.key || !cfg.model) {
            toast('还没配置 API，已为你打开手动设置');
            return charEditForm();
        }
        state.generating = true;
        const root = screenEl('char');
        const below = root && root.querySelector('.wl-below');
        if (below) below.innerHTML = '<div class="wl-empty">正在按 Ta 的人设生成钱包…</div>';
        try {
            const prompt = buildWalletPrompt(ch);
            const { requestBody, endpoint, headers } = buildChatApiRequest(cfg, [{ role: 'user', content: prompt }], { temperature: 0.8, topP: 0.9 });
            const str = await fetchAiResponse(cfg, requestBody, headers, endpoint);
            const d = parseWalletXML(str);
            const cw = ensureCW(ch);
            cw.balance = d.balance; cw.bankName = d.bankName; cw.tail = d.tail; cw.income = d.income; cw.note = d.note; cw.seed = d.seed; cw.generatedAt = Date.now();
            await persist();
        } catch (e) {
            console.warn('wallet generate', e);
            if (typeof showApiError === 'function') { try { showApiError(e); } catch (_) { toast('生成失败：' + (e.message || e)); } } else toast('生成失败：' + (e.message || e));
        } finally {
            state.generating = false;
            if (state.mode === 'char' && state.charId === ch.id) render();
        }
    }

    async function openCharWallet() {
        const ch = chars().find(c => c.id === currentChatId);
        if (!ch) return toast('无法找到当前角色');
        state.mode = 'char'; state.charId = ch.id; state.idx = 0; state.all = false;
        ensureCW(ch);
        reconcileCharSpend(ch);
        reconcileGiven(ch);
        render();
        switchScreen('peek-wallet-screen');
        if (!ch.wallet.generatedAt) await regenChar(ch);
    }
    function openMyWallet() {
        state.mode = 'me'; state.charId = ''; state.idx = 0; state.all = false;
        W();
        render();
        switchScreen('wallet-screen');
    }

    // ===================== 初始化 =====================
    function ensureScreens() {
        const more = document.getElementById('more-screen');
        if (!more) return false;
        ['wallet-screen', 'peek-wallet-screen'].forEach(id => {
            if (document.getElementById(id)) return;
            const d = document.createElement('div');
            d.id = id; d.className = 'screen wl-screen';
            more.parentNode.appendChild(d);
        });
        return true;
    }
    function init() {
        if (!ensureScreens()) return;
        hookAll();
        hookChatFlow();
        hookGift();
        hookRedPacketForm();
        // 更多页：日历位置 → 钱包
        const grid = document.querySelector('.menu-grid');
        if (grid && !grid.dataset.wlBound) {
            grid.dataset.wlBound = '1';
            grid.addEventListener('click', (e) => { const it = e.target.closest('.menu-item'); if (it && it.dataset.action === 'wallet') openMyWallet(); });
        }
        ['wallet-screen', 'peek-wallet-screen'].forEach(id => {
            const root = document.getElementById(id);
            root.addEventListener('click', (e) => {
                const dot = e.target.closest('.wl-dots i');
                if (dot) return setIdx(Number(dot.dataset.i));
                const card = e.target.closest('.wl-card');
                if (card && !e.target.closest('[data-act]')) { const i = Number(card.dataset.i); if (i !== state.idx) setIdx(i); return; }
                const btn = e.target.closest('[data-act]');
                if (btn && !btn.disabled) handleAct(btn.dataset.act);
            });
            bindDeck(root);
        });
        document.addEventListener('visibilitychange', () => { if (!document.hidden && typeof db !== 'undefined' && db.wallet) { reconcileTransfers(); reconcileRedPackets(); } });
        document.addEventListener('click', (e) => {
            const b = e.target.closest && e.target.closest('[data-wl-invite-open]');
            if (!b) return;
            e.preventDefault(); e.stopPropagation();
            const ch = charById(currentChatId);
            const msg = ch && ch.history.find(m => m.id === b.dataset.wlInviteOpen);
            if (msg) inviteDialog(msg, ch);
        }, true);
    }

    window.UmuWallet = { checkout, chooseCard, receive: receiveMoney, reconcile: reconcileTransfers, openMyWallet, openCharWallet, promptText, _W: W, _usedThisMonth: usedThisMonth, _available: available, _whyNot: whyNot, _applyPay: applyPay, _init: init, _reconcileCharSpend: reconcileCharSpend, _reconcileGiven: reconcileGiven, _reconcileRedPackets: reconcileRedPackets, _inviteAccept: inviteAccept, _inviteDialog: inviteDialog };

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init); else init();
})();
