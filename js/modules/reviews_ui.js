// 书影音界面：首页 / 收藏架 / 关于 / 评价详情 / 留言 / 封面与设置。
// 移植自 UwU 20261124 的 reviews_ui.js，改为 UmU 的屏幕与弹层风格。
(() => {
'use strict';

const R = () => window.UwUReviews;
let owner = null, tab = 'home', filter = 'all', status = 'all', detail = null, workFilter = null, replyTo = null;

const icons = {
    back: '<path d="m14 6-6 6 6 6"/>',
    more: '<circle cx="5" cy="12" r="1"/><circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/>',
    home: '<path d="m3 10 9-7 9 7v11h-7v-7h-4v7H3z"/>',
    shelf: '<path d="M4 4h4v16H4zM10 3h4v17h-4zM16 6l4-1 3 14-4 1z"/>',
    about: '<circle cx="12" cy="7" r="4"/><path d="M4 22v-3a8 8 0 0 1 16 0v3z"/>',
    send: '<path d="m3 3 18 8-8 3-3 8zM3 3l10 11"/>'
};

const E = (tag, t, cls) => {
    const e = document.createElement(tag);
    if (t !== undefined) e.textContent = t;
    if (cls) e.className = cls;
    return e;
};

function B(t, fn, cls = 'sy-button') {
    const b = E('button', t, cls);
    b.type = 'button';
    b.onclick = () => Promise.resolve().then(fn).catch(e => showToast(e.message || '操作未完成'));
    return b;
}

function I(icon, label, fn) {
    const b = B('', fn, 'sy-icon');
    b.setAttribute('aria-label', label);
    b.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.45" stroke-linecap="round" stroke-linejoin="round">' + icons[icon] + '</svg>';
    return b;
}

const current = () => R().byId(owner);
const active = () => document.getElementById('uwu-reviews-screen')?.classList.contains('active');

function modal(title, build) {
    const over = E('div', undefined, 'modal-overlay visible sy-overlay');
    const box = E('div', undefined, 'sy-dialog');
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-label', title);
    const head = E('div', undefined, 'sy-dialog-head');
    head.append(E('h3', title), B('关闭', () => over.remove()));
    box.append(head);
    over.append(box);
    document.body.append(over);
    over.onclick = e => { if (e.target === over) over.remove(); };
    over.onkeydown = e => { if (e.key === 'Escape') over.remove(); };
    build(box, () => over.remove());
    return box;
}

function field(box, label, value, tag = 'input') {
    const l = E('label', label, 'sy-field');
    const f = E(tag);
    f.value = value || '';
    l.append(f);
    box.append(l);
    return f;
}

function avatar(c, role, authorId, size = '') {
    const s = R().state(c);
    const f = role === 'friend' ? s.friends.find(x => x.id === authorId) : null;
    const name = role === 'char' ? s.nickname : role === 'user' ? (c.myName || '我') : (f?.name || '访客');
    const url = role === 'char' ? c.avatar : role === 'user' ? c.myAvatar : f?.avatar;
    const a = E('span', name.slice(0, 1), 'sy-avatar ' + size);
    if (url && /^(https?:|data:image\/)/.test(url)) {
        const img = new Image();
        img.alt = name;
        img.src = url;
        img.onerror = () => img.remove();
        a.append(img);
    }
    return a;
}

function displayName(c, comment) {
    const s = R().state(c);
    return comment.role === 'char' ? s.nickname
        : comment.role === 'user' ? (c.myName || '我')
        : (s.friends.find(f => f.id === comment.authorId)?.name || '访客');
}

function cover(c, w, kind = '') {
    const box = E('div', undefined, 'sy-cover ' + (w.type === 'music' ? 'sy-square ' : 'sy-portrait ') + kind);
    box.style.background = R().color(w);
    box.append(E('span', w.name));
    const enabled = R().config().enabled || w.cover?.manual;
    if (enabled && w.cover?.url && /^(https:\/\/|data:image\/)/.test(w.cover.url)) {
        const img = new Image();
        img.loading = 'lazy';
        img.alt = w.name + '封面';
        img.referrerPolicy = 'no-referrer';
        img.src = w.cover.url;
        img.onerror = () => img.remove();
        box.append(img);
    }
    return box;
}

const rating = e => e.rating ? '★'.repeat(e.rating) + '☆'.repeat(5 - e.rating) : '';
const date = t => new Date(t).toLocaleDateString('zh-CN', { month: '2-digit', day: '2-digit' });
const ordered = s => [...s.entries].sort((a, b) => (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) || b.timestamp - a.timestamp);

function open(id, entryId = null) {
    const c = R().byId(id);
    if (!c) return showToast('该角色不存在');
    if (String(owner) !== String(id) || !entryId) {
        tab = 'home'; filter = 'all'; status = 'all'; workFilter = null;
    }
    owner = id;
    detail = entryId;
    replyTo = null;
    R().state(c);
    build();
    switchScreen('uwu-reviews-screen');
    render();
    void saveData().catch(() => showToast('书影音资料尚未保存'));
}

function build() {
    if (document.getElementById('uwu-reviews-screen')) return;
    const screen = E('section', undefined, 'screen sy-screen');
    screen.id = 'uwu-reviews-screen';
    (document.querySelector('.phone-screen') || document.body).append(screen);
}

function goTab(next) {
    tab = next;
    filter = 'all'; status = 'all'; workFilter = null; detail = null; replyTo = null;
    render();
}

function backToChat() {
    switchScreen('chat-room-screen');
    if (typeof renderMessages === 'function') renderMessages(false, true);
}

function header(screen, c) {
    const s = R().state(c);
    const h = E('header', undefined, 'sy-top');
    h.append(
        I('back', '返回', () => {
            if (detail || workFilter) { detail = null; workFilter = null; replyTo = null; render(); }
            else backToChat();
        }),
        E('span', detail
            ? (R().types[s.works.find(w => w.id === s.entries.find(e => e.id === detail)?.workId)?.type] || '书影音')
            : tab === 'home' ? '' : '书影音'),
        I('more', '更多', () => detail ? entryMenu(c, s.entries.find(e => e.id === detail)) : settings(c))
    );
    screen.append(h);
}

function render() {
    const c = current();
    const screen = document.getElementById('uwu-reviews-screen');
    if (!c || !screen) return;
    screen.replaceChildren();
    header(screen, c);
    const body = E('main', undefined, 'sy-body');
    screen.append(body);
    const s = R().state(c);
    if (detail) {
        const e = s.entries.find(e => e.id === detail);
        if (e) renderDetail(c, e, body);
        else { body.append(E('p', '这篇评价已删除。', 'sy-empty')); detail = null; }
        return;
    }
    if (tab === 'home') home(c, body);
    else if (tab === 'shelf') shelf(c, body);
    else about(c, body);

    const nav = E('nav', undefined, 'sy-nav');
    nav.setAttribute('aria-label', '书影音页面');
    for (const [key, label, icon] of [['home', '首页', 'home'], ['shelf', '收藏架', 'shelf'], ['about', '关于', 'about']]) {
        const b = I(icon, label, () => goTab(key));
        b.classList.add('sy-nav-item');
        if (tab === key) b.classList.add('selected');
        b.append(E('span', label));
        b.setAttribute('aria-current', tab === key ? 'page' : 'false');
        nav.append(b);
    }
    screen.append(nav);

    const ids = tab === 'home'
        ? ordered(s).slice(0, 6).map(e => e.workId)
        : tab === 'shelf' ? s.works.slice(0, 12).map(w => w.id) : [];
    if (ids.length && R().config().enabled) void R().hydrate(c, [...new Set(ids)]);
}

function home(c, body) {
    const s = R().state(c);
    body.append(E('h1', '书影音', 'sy-heading'), E('div', 'NOTES ON WHAT MOVES ME', 'sy-eyebrow'));
    const entries = ordered(s);
    if (!entries.length) {
        body.append(E('p', '听过的旋律，看过的故事，读过的字句。\n他发表的书影音评价会留在这里。', 'sy-empty'));
        return;
    }
    entries.forEach((e, i) => {
        const w = s.works.find(w => w.id === e.workId);
        if (!w) return;
        const b = B('', () => { detail = e.id; render(); }, i === 0 ? 'sy-feature' : 'sy-entry-row');
        const img = cover(c, w, i === 0 ? (w.type === 'music' ? 'sy-album-feature' : 'sy-landscape') : 'sy-thumb');
        const t = E('div', undefined, 'sy-entry-text');
        const meta = E('small',
            (w.type === 'movie' ? (w.workType || '影视') : R().types[w.type]) + ' · ' + date(e.timestamp)
            + (e.comments.length ? '　◇ ' + e.comments.length : ''), 'sy-muted');
        const name = E('h2', w.name, 'sy-work-name');
        const rt = E('div', rating(e) + '　' + e.status, 'sy-rating');
        t.append(meta, name, rt);
        const timing = window.UwUReviewTiming.describe(e.timing105);
        if (timing) t.append(E('small', timing, 'sy-muted'));
        if (e.title) t.append(E('h3', e.title, 'sy-review-title'));
        else t.append(E('p', e.content, 'sy-short'));
        b.append(img, t);
        body.append(b);
    });
}

function tabs(body, value, onChange, items) {
    const row = E('div', undefined, 'sy-tabs');
    for (const [v, label] of items) {
        const b = B(label, () => onChange(v), 'sy-tab' + (v === value ? ' selected' : ''));
        b.setAttribute('aria-pressed', String(v === value));
        row.append(b);
    }
    body.append(row);
}

const typeTabs = [['all', '全部'], ['music', '音乐'], ['movie', '影视'], ['book', '书籍']];

function shelf(c, body) {
    const s = R().state(c);
    body.append(E('h1', workFilter ? (s.works.find(w => w.id === workFilter)?.name || '作品记录') : '收藏架', 'sy-heading'));
    if (workFilter) {
        const entries = s.entries.filter(e => e.workId === workFilter);
        const w = s.works.find(w => w.id === workFilter);
        const timing = window.UwUReviewTiming.describe(w?.timing105);
        if (timing) body.append(E('p', timing, 'sy-muted'));
        for (const e of entries) body.append(B((e.title || e.content) + '　' + date(e.timestamp), () => { detail = e.id; render(); }, 'sy-history-item'));
        return;
    }
    tabs(body, filter, v => { filter = v; render(); }, typeTabs);
    tabs(body, status, v => { status = v; render(); }, [['all', '全部'], ['done', '已体验'], ['wish', '想体验'], ['doing', '体验中']]);
    const grid = E('div', undefined, 'sy-grid');
    for (const w of [...s.works].reverse()) {
        const entries = s.entries.filter(e => e.workId === w.id);
        const e = entries[0];
        const st = w.timing105?.status || e?.status;
        if (!e || (filter !== 'all' && w.type !== filter)) continue;
        if (status === 'done' && !['听过', '看过', '读过'].includes(st)) continue;
        if (status === 'wish' && !['想看', '想读', '想听'].includes(st)) continue;
        if (status === 'doing' && !['在读', '在看', '在听'].includes(st)) continue;
        const b = B('', () => { if (entries.length === 1) detail = e.id; else workFilter = w.id; render(); }, 'sy-shelf-item');
        const slot = E('div', undefined, 'sy-cover-slot');
        slot.append(cover(c, w));
        b.append(slot, E('div', w.name, 'sy-grid-name'),
            E('small', (w.type === 'movie' ? (w.workType || '影视') : R().types[w.type]) + ' · ' + st, 'sy-muted'));
        const timing = window.UwUReviewTiming.describe(w.timing105);
        if (timing) b.append(E('small', timing, 'sy-muted'));
        grid.append(b);
    }
    body.append(grid);
    if (!grid.childElementCount) body.append(E('p', '这里还没有作品记录。', 'sy-empty'));
}

function about(c, body) {
    const s = R().state(c);
    body.append(E('h1', '关于', 'sy-heading'));
    const info = E('section', undefined, 'sy-profile');
    const names = E('div');
    names.append(E('h2', s.nickname, 'sy-profile-name'), E('p', s.signature || '暂时没有签名。', 'sy-muted'));
    info.append(names, avatar(c, 'char', null, 'sy-profile-avatar'));
    body.append(info);
    const counts = E('div', undefined, 'sy-counts');
    for (const [type, label] of [['music', '听过'], ['movie', '看过'], ['book', '读过']]) {
        counts.append(E('span', s.works.filter(w => w.type === type
            && s.entries.some(e => e.workId === w.id && e.status === label)).length + '　' + label));
    }
    body.append(counts, E('h2', '发表记录', 'sy-section-title'));
    tabs(body, filter, v => { filter = v; render(); }, typeTabs);
    let month = '';
    for (const e of [...s.entries].sort((a, b) => b.timestamp - a.timestamp)) {
        const w = s.works.find(w => w.id === e.workId);
        if (!w || (filter !== 'all' && w.type !== filter)) continue;
        const d = new Date(e.timestamp);
        const m = d.getFullYear() + '年' + (d.getMonth() + 1) + '月';
        if (m !== month) { body.append(E('h3', m, 'sy-month')); month = m; }
        const b = B('', () => { detail = e.id; render(); }, 'sy-history-item');
        const t = E('div');
        t.append(E('small', (w.type === 'movie' ? (w.workType || '影视') : R().types[w.type]) + ' · ' + w.name, 'sy-muted'),
            E('div', e.title || e.content || e.status, 'sy-history-title'));
        b.append(E('time', String(d.getMonth() + 1).padStart(2, '0') + '.' + String(d.getDate()).padStart(2, '0')), t, E('span', '›'));
        body.append(b);
    }
    if (!month) body.append(E('p', '发表之后，记录会按时间留在这里。', 'sy-empty'));
}

function renderDetail(c, e, body) {
    const s = R().state(c);
    const w = s.works.find(w => w.id === e.workId);
    if (!w) return;
    const work = E('div', undefined, 'sy-detail-work');
    const info = E('div');
    info.append(E('h2', w.name, 'sy-work-name'),
        E('small', [w.type === 'movie' ? (w.workType || '影视') : R().types[w.type], e.status, w.creator, w.year].filter(Boolean).join(' · '), 'sy-muted'));
    const timing = window.UwUReviewTiming.describe(e.timing105 || w.timing105);
    if (timing) {
        const d = E('small', timing, 'sy-muted');
        d.title = '按角色当地日期含首尾计算，不代表连续体验时长';
        info.append(d);
    }
    work.append(cover(c, w, 'sy-detail-cover'), info);
    body.append(work);
    if (e.title) body.append(E('h1', e.title, 'sy-detail-title'));
    body.append(E('div', [rating(e), date(e.timestamp)].filter(Boolean).join('　'), 'sy-rating'),
        E('article', e.content, 'sy-article'));

    const comments = E('section', undefined, 'sy-comments');
    comments.append(E('h2', '留言 ' + e.comments.length, 'sy-section-title'));
    for (const comment of e.comments) {
        const row = E('div', undefined, 'sy-comment' + (comment.replyTo ? ' sy-reply' : ''));
        const a = avatar(c, comment.role, comment.authorId);
        const ci = E('div');
        if (comment.role === 'friend') a.onclick = () => friendAvatar(c, comment.authorId);
        ci.append(E('strong', displayName(c, comment)));
        if (comment.replyTo) {
            const prev = e.comments.find(x => x.id === comment.replyTo);
            if (prev) ci.append(E('small', '回复 ' + displayName(c, prev), 'sy-muted'));
        }
        ci.append(E('p', comment.content),
            B('回复 · ' + date(comment.timestamp), () => {
                replyTo = comment.id; render(); document.getElementById('sy-comment-input')?.focus();
            }, 'sy-comment-reply'));
        row.append(a, ci);
        comments.append(row);
    }
    body.append(comments);

    const composer = E('form', undefined, 'sy-composer');
    composer.onsubmit = event => { event.preventDefault(); void sendComment(c, e, input).catch(err => showToast(err.message)); };
    if (replyTo) {
        const target = e.comments.find(x => x.id === replyTo);
        composer.append(B('回复 ' + (target ? displayName(c, target) : '') + ' ×', () => { replyTo = null; render(); }, 'sy-reply-target'));
    }
    const input = E('textarea');
    input.id = 'sy-comment-input';
    input.rows = 1;
    input.maxLength = 4000;
    input.placeholder = '留下你的想法…';
    input.setAttribute('aria-label', '留言');
    const send = I('send', '发送留言', () => sendComment(c, e, input));
    composer.append(input, send);
    document.getElementById('uwu-reviews-screen').append(composer);
}

async function sendComment(c, e, input) {
    const content = input.value.trim();
    if (!content) return;
    const s = R().state(c);
    if (!s.entries.includes(e)) throw Error('这篇评价已删除');
    const comment = { id: R().uid(), role: 'user', authorId: 'user', content, replyTo, timestamp: Date.now() };
    const w = s.works.find(w => w.id === e.workId);
    e.comments.push(comment);
    c.history.push({
        id: R().uid(),
        role: 'user',
        content: '[system: ' + (c.myName || '我') + '在书影音《' + w.name + '》的评价“' + (e.title || e.content.slice(0, 30)) + '”下留言：' + content + ']',
        timestamp: Date.now(),
        uwuReviewComment: { entryId: e.id, commentId: comment.id }
    });
    input.value = '';
    replyTo = null;
    await saveData();
    render();
    showToast('留言已保存，对方会在下次回复时看到');
}

function entryMenu(c, e) {
    if (!e) return;
    modal('评价选项', (box, close) => {
        box.append(
            B('分享到聊天', async () => { close(); await window.UwUReviewShare.share(c, e); }),
            B(e.pinned ? '取消首页置顶' : '首页置顶', async () => { e.pinned = !e.pinned; await saveData(); close(); render(); }),
            B('更换作品封面', () => { close(); coverMenu(c, R().state(c).works.find(w => w.id === e.workId)); }),
            B('删除这篇评价', async () => {
                if (!confirm('删除这篇评价及留言？其他作品和记录会保留。')) return;
                const s = R().state(c);
                s.entries = s.entries.filter(x => x !== e);
                if (!s.entries.some(x => x.workId === e.workId)) s.works = s.works.filter(w => w.id !== e.workId);
                c.history = c.history.filter(m => m.uwuReviewNotice?.entryId !== e.id);
                await saveData();
                close(); detail = null; render();
            })
        );
    });
}

function upload(fn) {
    const input = E('input');
    input.type = 'file';
    input.accept = 'image/*';
    input.onchange = () => {
        const file = input.files?.[0];
        if (!file) return;
        if (file.size > 8 * 1024 * 1024) return showToast('请选择8MB以内的图片');
        const r = new FileReader();
        r.onload = () => Promise.resolve(fn(r.result)).catch(e => showToast(e.message));
        r.readAsDataURL(file);
    };
    input.click();
}

function friendAvatar(c, id) {
    modal('好友头像', (box, close) => {
        box.append(E('p', '这是该角色独立模拟的好友，默认显示网名首字。', 'sy-muted'),
            B('上传头像', () => upload(async url => {
                const f = R().state(c).friends.find(f => f.id === id);
                if (f) { f.avatar = url; await saveData(); close(); render(); }
            })));
    });
}

function coverMenu(c, w) {
    if (!w) return;
    modal('作品封面', (box, close) => {
        const apply = async cover => {
            if (!R().state(c).works.includes(w)) throw Error('作品已删除');
            w.cover = cover;
            await saveData();
            close(); render();
        };
        box.append(
            B('上传图片', () => upload(url => apply({ url, manual: true, source: '上传' }))),
            (() => {
                const url = field(box, '图片链接（HTTPS）', '');
                return B('使用链接', () => {
                    const u = R().validURL(url.value.trim());
                    if (!u || u.protocol !== 'https:') throw Error('请填写 HTTPS 图片地址');
                    return apply({ url: u.href, manual: true, source: '自定义' });
                });
            })(),
            B('还原纯色封面', () => apply({ manual: true, url: '', source: '纯色' })),
            B('自动匹配封面', async () => {
                w.cover = null; w.coverAttempt = 0;
                await R().lookup(c, w, true);
                await saveData(); close(); render();
            }),
            B('搜索并选择网络封面', async () => {
                if (!R().config().enabled) throw Error('请先在设置里开启封面后端');
                const d = await R().coverRequest('/search', { type: w.type, q: w.name });
                const results = E('div');
                for (const item of d.items || []) {
                    const image = R().coverCandidate(item.cover);
                    if (image) results.append(B([item.title, item.year, item.author, item.source].filter(Boolean).join(' · '),
                        () => apply({ url: image, manual: true, source: item.source })));
                }
                box.append(results);
                if (!results.childElementCount) showToast('没有可选封面');
            })
        );
    });
}

function settings(c) {
    const s = R().state(c);
    modal('书影音设置', (box, close) => {
        const label = E('label', '允许角色自主发表　', 'sy-field');
        const enabled = E('input');
        enabled.type = 'checkbox';
        enabled.checked = s.enabled !== false;
        enabled.onchange = async () => { s.enabled = enabled.checked; await saveData(); };
        label.append(enabled);

        const cfg = R().config();
        const cfgBox = E('div', undefined, 'sy-api');
        const cfgLabel = E('label', '开启封面获取　', 'sy-field');
        const cfgEnabled = E('input');
        cfgEnabled.type = 'checkbox';
        cfgEnabled.checked = cfg.enabled === true;
        cfgLabel.append(cfgEnabled);
        const url = E('input');
        url.type = 'url';
        url.placeholder = 'https://你的书影音封面后端域名';
        url.value = cfg.url || '';
        const urlLabel = E('label', '封面接口地址（可选，自己部署 Cloudflare Worker）', 'sy-field');
        urlLabel.append(url);
        cfgBox.append(cfgLabel, urlLabel,
            E('p', '关闭时使用低饱和纯色封面。封面后端是可选的：只影响书籍与影视的封面，不影响评价本身。', 'sy-muted'),
            B('保存封面设置', async () => {
                const value = url.value.trim();
                if (cfgEnabled.checked && !value) throw Error('请填写封面接口地址');
                if (value && (!R().validURL(value) || R().validURL(value).protocol !== 'https:')) throw Error('请输入 HTTPS 地址');
                db.uwuReviewCovers = { enabled: cfgEnabled.checked, url: value ? R().validURL(value).origin : '' };
                await saveData();
                showToast('封面设置已保存');
            }),
            B('测试连接', async () => {
                const base = R().validURL(url.value.trim());
                if (!base) throw Error('请填写封面后端地址');
                const r = await fetch(base.origin + '/health', { credentials: 'omit', signal: AbortSignal.timeout(12000) });
                const d = await r.json();
                if (!r.ok || !d.ok) throw Error(d.message || '连接失败');
                showToast('封面连接成功 · v' + (d.version || '?'));
            }));

        box.append(label,
            E('p', '头像跟随当前角色；网名与签名由角色自主更改。评价与好友仅属于此角色。', 'sy-muted'),
            cfgBox,
            E('p', '书籍与影视封面来自你配置的后端；音乐没有公开封面查询，保持纯色。', 'sy-muted'));
    });
}

function refreshIf(id) {
    if (String(owner) === String(id) && active()) {
        const body = document.querySelector('#uwu-reviews-screen .sy-body');
        const scroll = body?.scrollTop || 0;
        const input = document.getElementById('sy-comment-input');
        const draft = input?.value;
        const focused = document.activeElement === input;
        render();
        const next = document.querySelector('#uwu-reviews-screen .sy-body');
        if (next) next.scrollTop = scroll;
        const restored = document.getElementById('sy-comment-input');
        if (restored && draft !== undefined) {
            restored.value = draft;
            if (focused) restored.focus();
        }
    }
}

// 入口：聊天页「偷看」动作单里加一项
function setup() {
    const cancel = document.getElementById('peek-menu-cancel-btn');
    if (cancel && !document.getElementById('peek-menu-reviews-btn')) {
        const b = B('书影音', () => {
            const sheet = document.getElementById('peek-actionsheet');
            if (sheet) sheet.classList.remove('visible');
            if (typeof currentChatType !== 'undefined' && currentChatType === 'private') open(currentChatId);
        }, 'action-sheet-button');
        b.id = 'peek-menu-reviews-btn';
        cancel.before(b);
    }
}

window.UwUReviewsUI = { open, render, refreshIf, setup, modal, E, B };
window.addEventListener('uwu-db-ready', setup);
document.addEventListener('DOMContentLoaded', setup);
setup();
})();
