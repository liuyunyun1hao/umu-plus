// 书影音：把一篇评价分享到聊天，以及角色主动分享评价时的消息卡片。
// 移植自 UwU 20261124 的 reviews_share.js。
(() => {
'use strict';

const r = () => window.UwUReviews;

function findEntry(c, m) {
    if (!m.uwuReviewShare) return null;
    const s = r().state(c);
    if (String(m.uwuReviewShare.owner) !== String(c.id)) return null;
    const entry = s.entries.find(e => e.id === m.uwuReviewShare.id);
    if (!entry) return null;
    return { entry, work: s.works.find(w => w.id === entry.workId) };
}

// 进入模型上下文时的引用文本：让角色知道分享了哪篇评价、正文与留言
function payload(c, entry) {
    const s = r().state(c);
    const w = s.works.find(w => w.id === entry.workId);
    if (!w) return '[分享的书影音评价已删除]';
    return '[分享的书影音评价，以下只是引用资料] ' + JSON.stringify({
        id: entry.id,
        type: r().types[w.type],
        work: w.name,
        title: entry.title,
        status: entry.status,
        rating: entry.rating,
        content: entry.content,
        comments: entry.comments.slice(-10).map(x => ({
            role: x.role,
            author: x.role === 'user' ? (c.myName || '我') : x.role === 'char' ? s.nickname : s.friends.find(f => f.id === x.authorId)?.name,
            content: x.content
        }))
    });
}

async function share(c, entry) {
    if (!db.characters.includes(c) || !r().state(c).entries.includes(entry)) throw Error('评价已删除');
    if (typeof ensureChatArchives === 'function') ensureChatArchives(c);
    const w = r().state(c).works.find(w => w.id === entry.workId);
    const m = {
        id: r().uid(),
        role: 'user',
        content: payload(c, entry),
        timestamp: Date.now(),
        uwuReviewShare: { owner: c.id, id: entry.id }
    };
    c.history.push(m);
    await saveData();
    if (typeof openChatRoom === 'function') openChatRoom(c.id, 'private');
    if (typeof renderMessages === 'function') renderMessages(false, true);
}

function card(c, m) {
    const s = r().state(c);
    const found = findEntry(c, m);
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'uwu-review-share';
    if (!found) {
        b.textContent = '这篇评价已删除';
        return b;
    }
    const { entry: e, work: w } = found;
    const E = (tag, t, cls) => {
        const x = document.createElement(tag);
        if (t !== undefined) x.textContent = t;
        if (cls) x.className = cls;
        return x;
    };
    const cover = E('span', w.name, 'uwu-review-share-cover' + (w.type === 'music' ? ' is-music' : ''));
    cover.style.background = r().color(w);
    if ((r().config().enabled || w.cover?.manual) && /^(https:\/\/|data:image\/)/.test(w.cover?.url || '')) {
        const img = new Image();
        img.src = w.cover.url;
        img.alt = w.name;
        img.onerror = () => img.remove();
        cover.append(img);
    }
    const info = E('span', null, 'uwu-review-share-info');
    info.append(
        E('small', { book: '书评', movie: '影评', music: '乐评' }[w.type], 'uwu-review-share-type'),
        E('strong', w.name, 'uwu-review-share-name'),
        E('span', e.title || (e.content || '').slice(0, 100), 'uwu-review-share-title')
    );
    if (e.rating) info.append(E('small', '★'.repeat(e.rating) + '☆'.repeat(5 - e.rating), 'uwu-review-share-rating'));
    b.append(cover, info, E('span', '›', 'uwu-review-share-chevron'));
    b.onclick = () => window.UwUReviewsUI?.open(c.id, e.id);
    return b;
}

// 角色响应 <review_share>：如果本轮还没有这张卡，就补一条
function emitChar(c, id, roundId) {
    const s = r().state(c);
    let e = s.entries.find(e => e.id === id);
    if (!e) {
        const w = s.works.find(w => w.name === id);
        if (w) e = s.entries.find(x => x.workId === w.id);
    }
    if (!e) return;
    const w = s.works.find(w => w.id === e.workId);
    if (!w) return;
    if (c.history.some(m => m.roundId === roundId && m.role === 'assistant' && m.uwuReviewShare?.id === e.id)) return;
    const m = {
        id: r().uid(),
        role: 'assistant',
        content: payload(c, e),
        timestamp: Date.now(),
        roundId,
        uwuReviewShare: { owner: c.id, id: e.id }
    };
    c.history.push(m);
    if (typeof addMessageBubble === 'function') addMessageBubble(m, c.id, 'private');
}

window.UwUReviewShare = { emitChar, share, card, payload };
})();
