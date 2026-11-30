// 阅读摘录：段落划线、摘录集、转发给角色。
// 与 umu 自带的「段评」并列：段评存 reader_comments，摘录存在书籍行的 highlights 字段里。
(() => {
'use strict';

const uid = () => 'q_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const clean = el => {
    if (!el) return '';
    const clone = el.cloneNode(true);
    clone.querySelectorAll('.reader-inline-comment-icon, .rx-badge').forEach(n => n.remove());
    return clone.textContent.replace(/\s+\n/g, '\n').trim();
};

let cached = null;       // 最近一次长按选中的段落
let currentQuery = '';
let modalEl = null;

function context() {
    try { return window.readerView?.context?.() || null; } catch (e) { return null; }
}

function state() {
    const c = context();
    if (!c || !c.book) return null;
    c.book.highlights = Array.isArray(c.book.highlights) ? c.book.highlights : [];
    return c;
}

function fillBook(c) {
    c.book.highlights = Array.isArray(c.book.highlights) ? c.book.highlights : [];
    return c.book;
}

function paint(book, chapterIndex, root) {
    if (!book || !root) return;
    const rows = (book.highlights || []).filter(q => q.chapterIndex === chapterIndex);
    const map = new Map(rows.map(q => [q.paragraphIndex, q]));
    root.querySelectorAll('p[data-index]').forEach(p => {
        const q = map.get(Number(p.dataset.index));
        p.classList.toggle('rx-marked', !!q);
        if (q) p.dataset.excerptId = q.id; else delete p.dataset.excerptId;
    });
}

function repaint() {
    const c = state();
    if (!c) return;
    paint(c.book, c.chapterIndex, document.getElementById('reader-text-content'));
}

async function bookById(id) {
    return dexieDB.reader_books.get(id);
}

async function rowsOf(bookId) {
    const b = await bookById(bookId);
    return Array.isArray(b?.highlights) ? b.highlights : [];
}

async function putRows(bookId, rows) {
    await dexieDB.reader_books.update(bookId, { highlights: rows });
}

function quoteFrom(p) {
    const c = state();
    if (!c || !p) throw Error('先打开一本书，再长按一段正文');
    const chapterIndex = c.chapterIndex;
    const chapter = c.chapters?.[chapterIndex]?.title || '';
    return {
        id: uid(), bookId: c.book.id, title: c.book.title, author: c.book.author || '未知作者',
        chapterIndex, paragraphIndex: Number(p.dataset.index), chapter,
        text: clean(p), note: '', createdAt: Date.now()
    };
}

async function save(p) {
    const q = quoteFrom(p);
    if (!q.text) throw Error('这一段没有文字');
    const rows = await rowsOf(q.bookId);
    if (rows.some(x => x.chapterIndex === q.chapterIndex && x.paragraphIndex === q.paragraphIndex)) {
        showToast('这一段已经收录过了');
        return null;
    }
    const merged = [...rows, q];
    await putRows(q.bookId, merged);
    const cc = state();
    if (cc && cc.book.id === q.bookId) {
        cc.book.highlights = merged;
        paint(cc.book, cc.chapterIndex, document.getElementById('reader-text-content'));
    }
    if (cached) cached = null;
    repaint();
    showToast('已加入摘录集');
    return q;
}

async function remove(bookId, id) {
    const rows = (await rowsOf(bookId)).filter(x => x.id !== id);
    await putRows(bookId, rows);
    const c = state();
    if (c && c.book.id === bookId) { c.book.highlights = rows; repaint(); }
    await renderList();
}

async function saveNote(bookId, id, note) {
    const rows = await rowsOf(bookId);
    const row = rows.find(x => x.id === id);
    if (!row) return;
    row.note = note;
    await putRows(bookId, rows);
    const c = state();
    if (c && c.book.id === bookId) { c.book.highlights = rows; }
}

/* ---------------- 摘录集页面 ---------------- */
function ensureScreen() {
    if ($('reader-excerpts-screen')) return;
    const root = document.createElement('div');
    root.id = 'reader-excerpts-screen';
    root.className = 'screen rx-screen';
    root.innerHTML = `
      <header class="app-header">
        <button class="back-btn" id="rx-back">‹</button>
        <div class="title-container"><h1 class="title">摘录集</h1></div>
        <div class="action-btn-group"><button class="action-btn" id="rx-manage" title="管理">✎</button></div>
      </header>
      <main class="content rx-content">
        <div class="rx-toolbar"><input type="search" id="rx-search" placeholder="搜索原文、书名、标注" autocomplete="off"></div>
        <div class="rx-count" id="rx-count"></div>
        <div class="rx-list" id="rx-list"></div>
      </main>`;
    document.querySelector('.phone-screen').append(root);
    $('rx-back').onclick = () => { if (window.__rxFromBook) { window.__rxFromBook = false; switchScreen('reader-view-screen'); } else switchScreen('reader-bookshelf-screen'); };
    $('rx-search').oninput = () => { currentQuery = $('rx-search').value.trim().toLowerCase(); renderList(); };
    $('rx-manage').onclick = () => showToast('长按或点开摘录即可编辑、转发或删除');
}

async function renderList() {
    ensureScreen();
    const list = $('rx-list');
    if (!list) return;
    const books = await dexieDB.reader_books.toArray();
    let rows = books.flatMap(b => (Array.isArray(b.highlights) ? b.highlights : []).map(q => ({ book: b, q })));
    if (currentQuery) rows = rows.filter(({ book, q }) => (q.text + ' ' + (q.note || '') + ' ' + (q.chapter || '') + ' ' + book.title + ' ' + (book.author || '')).toLowerCase().includes(currentQuery));
    rows.sort((a, b) => (b.q.createdAt || 0) - (a.q.createdAt || 0));
    $('rx-count').textContent = rows.length + ' 条摘录 · ' + new Set(rows.map(x => x.book.id)).size + ' 本书';
    list.innerHTML = '';
    if (!rows.length) {
        list.innerHTML = '<div class="rx-empty">长按书里的段落，点「划线」就会收进这里。\n之后可以转发到任意一段对话里。</div>';
        return;
    }
    for (const { book, q } of rows) {
        const item = document.createElement('article');
        item.className = 'rx-item';
        item.innerHTML = `
          <button type="button" class="rx-open">
            <div class="rx-meta"><strong>${esc(book.title)}</strong><small>${esc(book.author || '未知作者')} · ${esc(q.chapter || '')}</small></div>
            <blockquote>${esc(q.text)}</blockquote>
            ${q.note ? '<div class="rx-note"><small>我的标注</small><p>' + esc(q.note) + '</p></div>' : ''}
          </button>
          <div class="rx-foot">
            <small>${esc(new Date(q.createdAt || Date.now()).toLocaleDateString())}</small>
            <button type="button" class="rx-btn" data-act="locate">定位</button>
            <button type="button" class="rx-btn" data-act="share">转发</button>
          </div>`;
        item.querySelector('.rx-open').onclick = () => detail(book, q, () => renderList());
        item.querySelector('[data-act="locate"]').onclick = () => locate(book, q);
        item.querySelector('[data-act="share"]').onclick = () => sharePanel(q);
        list.append(item);
    }
}

function openCollection() {
    window.__rxFromBook = true;
    ensureScreen();
    currentQuery = ''; const s = $('rx-search'); if (s) s.value = '';
    switchScreen('reader-excerpts-screen');
    renderList().catch(e => showToast(e.message));
}

async function locate(book, q) {
    try {
        if (window.readerView?.context?.()?.book?.id !== book.id) {
            window.readerBookshelf?.openBook ? window.readerBookshelf.openBook(book.id) : window.readerView.loadBook(book.id);
        }
        switchScreen('reader-view-screen');
        await new Promise(r => setTimeout(r, 300));
        const view = window.readerView;
        if (view.jump) view.jump(q.chapterIndex, q.paragraphIndex);
        else {
            const c = context();
            if (c && c.chapterIndex !== q.chapterIndex && view.loadChapter) await view.loadChapter(q.chapterIndex);
            setTimeout(() => {
                document.querySelectorAll('#reader-text-content p.rx-jump').forEach(p => p.classList.remove('rx-jump'));
                const p = document.querySelector(`#reader-text-content p[data-index="${q.paragraphIndex}"]`);
                if (p) { p.classList.add('rx-jump'); p.scrollIntoView({ block: 'center' }); setTimeout(() => p.classList.remove('rx-jump'), 2200); }
            }, 350);
        }
    } catch (e) { showToast(e.message); }
}

/* ---------------- 弹窗 ---------------- */
function closeModal() { if (modalEl) { modalEl.remove(); modalEl = null; } }

function modal(html) {
    closeModal();
    modalEl = document.createElement('div');
    modalEl.className = 'rx-overlay';
    modalEl.innerHTML = '<section class="rx-panel" role="dialog" aria-modal="true">' + html + '<button type="button" class="rx-close" aria-label="关闭">×</button></section>';
    modalEl.addEventListener('click', e => { if (e.target === modalEl || e.target.closest('.rx-close')) closeModal(); });
    document.body.append(modalEl);
    return modalEl;
}

function detail(book, q, refresh) {
    const m = modal(`
      <h3>${esc(book.title)}</h3>
      <p class="rx-sub">${esc(book.author || '未知作者')} · ${esc(q.chapter || '')}</p>
      <blockquote class="rx-full">${esc(q.text)}</blockquote>
      <label class="rx-field"><span>我的标注</span><textarea rows="4" id="rx-note-input" placeholder="写下你的想法……">${esc(q.note || '')}</textarea></label>
      <div class="rx-actions">
        <button type="button" class="rx-btn primary" id="rx-detail-save">保存标注</button>
        <button type="button" class="rx-btn" id="rx-detail-locate">定位原文</button>
        <button type="button" class="rx-btn" id="rx-detail-share">转发摘录</button>
        <button type="button" class="rx-btn danger" id="rx-detail-del">删除</button>
      </div>`);
    m.querySelector('#rx-detail-save').onclick = async () => {
        await saveNote(book.id, q.id, m.querySelector('#rx-note-input').value);
        showToast('标注已保存'); refresh?.(); 
    };
    m.querySelector('#rx-detail-locate').onclick = () => { closeModal(); locate(book, q); };
    m.querySelector('#rx-detail-share').onclick = async () => {
        q.note = m.querySelector('#rx-note-input').value;
        await saveNote(book.id, q.id, q.note);
        closeModal(); sharePanel(q);
    };
    m.querySelector('#rx-detail-del').onclick = async () => {
        if (!confirm('删除这条摘录？')) return;
        await remove(book.id, q.id); closeModal(); refresh?.();
    };
}

function citation(q) {
    return '《' + q.title + '》\n作者：' + (q.author || '未知作者') + (q.chapter ? '\n章节：' + q.chapter : '') + '\n\n' + q.text;
}

function sharePanel(q) {
    if (!q) return showToast('先选一段正文');
    const chars = (db.characters || []).map(c => `<option value="${esc(c.id)}">${esc(c.remarkName || c.realName || c.name)}</option>`).join('');
    const m = modal(`
      <h3>转发摘录</h3>
      <blockquote class="rx-full">${esc(citation(q))}</blockquote>
      <label class="rx-field"><span>发给</span><select id="rx-share-char">${chars || '<option value="">还没有角色</option>'}</select></label>
      <label class="rx-field"><span>附言（可选）</span><textarea rows="3" id="rx-share-note" placeholder="另外想对 TA 说点什么">${esc(q.note ? '' : '')}</textarea></label>
      <div class="rx-actions">
        <label class="rx-check"><input type="checkbox" id="rx-share-annotation" ${q.note ? 'checked' : ''} ${q.note ? '' : 'disabled'}> 带上我的标注</label>
        <button type="button" class="rx-btn primary" id="rx-share-send">发送给角色</button>
      </div>`);
    m.querySelector('#rx-share-send').onclick = async () => {
        const charId = m.querySelector('#rx-share-char').value;
        const note = m.querySelector('#rx-share-note').value.trim();
        const withNote = m.querySelector('#rx-share-annotation').checked;
        const c = db.characters.find(x => x.id === charId);
        if (!c) return showToast('还没有可发送的角色');
        const text = '[分享阅读摘录]\n' + citation(q) + (withNote && q.note ? '\n\n我的标注：' + q.note : '') + (note ? '\n\n' + note : '') + '\n\n（TA 把这段话转给你了，可以顺着聊聊你怎么看。）';
        c.history = Array.isArray(c.history) ? c.history : [];
        c.history.push({ id: 'rx_' + Date.now() + Math.random().toString(36).slice(2, 6), role: 'user', content: text, timestamp: Date.now() });
        await saveData();
        closeModal();
        currentChatId = c.id; currentChatType = 'private';
        if (typeof openChatRoom === 'function') await openChatRoom(c.id, 'private');
        else if (typeof renderMessages === 'function') renderMessages();
        showToast('已发给 ' + (c.remarkName || c.realName || c.name));
    };
}

/* ---------------- 注入 ---------------- */
function addMenuButton() {
    const menu = $('reader-paragraph-menu');
    if (!menu || $('reader-menu-highlight')) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'reader-menu-btn';
    btn.id = 'reader-menu-highlight';
    btn.textContent = '✎ 划线';
    const copy = $('reader-menu-copy');
    if (copy) copy.before(btn); else menu.append(btn);
    const col = document.createElement('button');
    col.type = 'button';
    col.className = 'reader-menu-btn';
    col.id = 'reader-menu-excerpts';
    col.textContent = '❏ 摘录集';
    btn.after(col);

    for (const id of ['reader-menu-highlight', 'reader-menu-excerpts']) {
        $(id).addEventListener('pointerdown', e => {
            const p = document.querySelector('#reader-text-content p.selected');
            if (p) cached = p;
            e.preventDefault();
        });
    }
    btn.addEventListener('click', async () => {
        const p = cached || document.querySelector('#reader-text-content p.selected');
        if (!p) return showToast('先长按一段正文');
        btn.disabled = true;
        try { await save(p); } finally { btn.disabled = false; cached = null; }
    });
    col.addEventListener('click', () => { cached = null; openCollection(); });
}

function addShelfButton() {
    const shelf = $('reader-bookshelf-screen');
    if (!shelf || $('rx-shelf-btn')) return;
    const group = shelf.querySelector('.action-btn-group');
    if (!group) return;
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'action-btn';
    btn.id = 'rx-shelf-btn';
    btn.title = '摘录集';
    btn.textContent = '❏';
    group.prepend(btn);
    btn.onclick = () => openCollection();
}

function hookReaderView() {
    const view = window.readerView;
    if (!view) return;
    if (!view.__rxWrapped) {
        view.__rxWrapped = true;
        const origLoad = view.loadChapter;
        if (typeof origLoad === 'function') {
            view.loadChapter = async function (index, progress) {
                const r = await origLoad.apply(this, arguments);
                try {
                    const c = state();
                    if (c) paint(c.book, c.chapterIndex, document.getElementById('reader-text-content'));
                } catch (e) { }
                return r;
            };
        }
        if (!view.context) {
            view.context = () => ({ book: window.__rxBook, chapterIndex: window.__rxChapterIndex, chapters: window.__rxChapters });
        }
    }
}

function setup() {
    addMenuButton();
    addShelfButton();
    hookReaderView();
    // 长按选中后记录段落引用，供「划线」使用
    const content = $('reader-text-content');
    if (content && !content.__rxBound) {
        content.__rxBound = true;
        content.addEventListener('contextmenu', e => { const p = e.target.closest('p[data-index]'); if (p) cached = p; }, true);
        content.addEventListener('click', e => {
            const id = e.target.closest('p[data-index]')?.dataset.excerptId;
            if (!id) return;
            const c = state(); if (!c) return;
            const q = (c.book.highlights || []).find(x => x.id === id);
            if (q) detail(c.book, q);
        }, true);
    }
}

window.ReaderExcerpts = { setup, paint, repaint, save, detail, sharePanel, openCollection, renderList, citation, state };

function boot() {
    let n = 0;
    const t = setInterval(() => {
        n++;
        if (window.readerView && document.getElementById('reader-paragraph-menu')) { clearInterval(t); setup(); }
        else if (n > 160) clearInterval(t);
    }, 500);
}

try {
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot);
    else boot();
} catch (e) { console.error('reader excerpts boot', e); }
})();
