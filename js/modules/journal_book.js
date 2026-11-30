// --- 回忆日记 · 书本模式 (js/modules/journal_book.js) ---
// 在原来的「列表 → 详情」之上，多一本可以一页一页翻的日记本。
// 旧版（journal.js）一行没动：右上角的图标可以随时在「书本 / 列表」之间切换，数据是同一份（chat.memoryJournals）。
(function () {
    'use strict';
    if (window.__journalBookInit) return;
    window.__journalBookInit = true;

    const SCREEN_ID = 'memory-journal-screen';
    const LS = { view: 'uwu_journal_view', theme: 'uwu_journal_book_theme', fs: 'uwu_journal_book_fs', ff: 'uwu_journal_book_ff', pos: 'uwu_journal_book_pos' };
    const lsGet = k => { try { return localStorage.getItem(k); } catch (e) { return null; } };
    const lsSet = (k, v) => { try { localStorage.setItem(k, v); } catch (e) { } };
    const clamp = (v, a, b) => Math.min(b, Math.max(a, v));
    const reduced = () => !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const pad2 = n => String(n).padStart(2, '0');
    const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const fmtLong = ts => { const d = new Date(ts); return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 · ${WD[d.getDay()]}`; };
    const fmtShort = ts => { const d = new Date(ts); return `${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`; };
    const fmtDot = ts => { const d = new Date(ts); return `${d.getFullYear()}.${pad2(d.getMonth() + 1)}.${pad2(d.getDate())}`; };
    const kindLabel = j => j.offlineTheater ? '相遇' : (j.range ? `消息 ${j.range.start}–${j.range.end}` : (j.blank ? '手写' : '导入'));
    const toast = m => { if (typeof showToast === 'function') showToast(m); };
    const persist = () => (typeof saveData === 'function' ? Promise.resolve(saveData()) : Promise.resolve());
    const hash = s => { let h = 0; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return Math.abs(h); };

    const THEMES = [
        { id: 'classic', name: '栗棕', a: '#7a4a33', b: '#fbf4e3', pat: 'lined' },
        { id: 'navy', name: '夜航蓝', a: '#23344f', b: '#f6f2e8', pat: 'dots' },
        { id: 'sakura', name: '樱花粉', a: '#e3a1b3', b: '#fffaf6', pat: 'lined' },
        { id: 'matcha', name: '抹茶绿', a: '#4f7566', b: '#f8f6e9', pat: 'grid' },
        { id: 'lavender', name: '薰衣草', a: '#8b79b8', b: '#faf7ff', pat: 'dots' },
        { id: 'midnight', name: '午夜', a: '#16161f', b: '#262633', pat: 'lined' }
    ];
    const FONTS = [{ id: 'kai', name: '楷体' }, { id: 'song', name: '宋体' }, { id: 'sans', name: '黑体' }];
    const QUOTES = ['把今天写下来，明天它就还在。', '有些话，只适合写在纸上。', '翻到这一页的时候，我们都还记得。', '日子很长，但这一页很轻。', '慢慢写，慢慢想，慢慢喜欢。', '每一页，都是一次小小的相遇。'];

    const ICON = {
        toc: '<svg viewBox="0 0 24 24"><path d="M4 6h16M4 12h16M4 18h10"/></svg>',
        palette: '<svg viewBox="0 0 24 24"><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-1 2-2 0-1.5-1.2-1.8-1.2-3 0-1 .9-1.7 2-1.7H17a4 4 0 0 0 4-4C21 6.4 17 3 12 3z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="15" cy="7.5" r="1"/></svg>',
        mark: '<svg viewBox="0 0 24 24"><path d="M6 3h12v18l-6-4-6 4z"/></svg>',
        pen: '<svg viewBox="0 0 24 24"><path d="M4 20l1-4L16.5 4.5a2.1 2.1 0 0 1 3 3L8 19z"/><path d="M14.5 6.5l3 3"/></svg>',
        trash: '<svg viewBox="0 0 24 24"><path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v6M14 11v6"/></svg>',
        book: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="24" height="24"><path d="M4 5.5C6.5 4 9.5 4 12 5.5 14.5 4 17.5 4 20 5.5V19c-2.5-1.5-5.5-1.5-8 0-2.5-1.5-5.5-1.5-8 0z"/><path d="M12 5.5V19"/></svg>',
        list: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" width="24" height="24"><path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/></svg>'
    };

    // ====================== 状态 ======================
    const S = {
        mode: lsGet(LS.view) === 'list' ? 'list' : 'book',
        theme: lsGet(LS.theme) || '',
        fs: clamp(parseInt(lsGet(LS.fs), 10) || 17, 14, 24),
        ff: lsGet(LS.ff) || 'kai',
        screen: null, root: null, stage: null, pagesEl: null, measureEl: null, bar: null, noEl: null, editor: null, hint: null,
        chat: null, journals: [], byId: {}, entryStart: {}, items: [], cur: 0,
        leaves: new Map(), anim: false, busy: false, drag: null, editing: null,
        W: 0, H: 0, tw: 0, th: 0, gap: 36,
        pending: null, nextFocusEntry: null, nextFocusKey: null, returnToBook: false, dirty: true, pos: {}
    };
    try { S.pos = JSON.parse(lsGet(LS.pos) || '{}') || {}; } catch (e) { S.pos = {}; }

    // ====================== 取数据 ======================
    const chatKey = () => (typeof currentChatType !== 'undefined' ? currentChatType : '') + ':' + (typeof currentChatId !== 'undefined' ? currentChatId : '');
    function getChat() {
        if (typeof db === 'undefined' || typeof currentChatType === 'undefined') return null;
        return currentChatType === 'private' ? db.characters.find(c => c.id === currentChatId) : db.groups.find(g => g.id === currentChatId);
    }
    const isGen = () => typeof isGenerating !== 'undefined' && isGenerating && typeof generatingChatId !== 'undefined' && generatingChatId === currentChatId;
    const isGroup = () => typeof currentChatType !== 'undefined' && currentChatType === 'group';
    const chatName = chat => String((chat && (chat.remarkName || chat.realName || chat.name)) || (isGroup() ? '群聊' : 'TA'));
    const screenActive = () => !!(S.screen && S.screen.classList.contains('active'));
    const bookOn = () => S.mode === 'book';
    const themeId = () => {
        if (S.theme && THEMES.some(t => t.id === S.theme)) return S.theme;
        return document.documentElement.getAttribute('data-ui') === 'dark' ? 'midnight' : 'classic';
    };

    // ====================== 版面尺寸 ======================
    function fit() {
        const r = S.root, cw = r.clientWidth, ch = r.clientHeight;
        if (cw < 160 || ch < 260) return false;
        const barH = 76;
        let W = Math.min(cw - 54, 440);
        let H = Math.min(ch - barH - 30, Math.round(W / 0.64));
        if (W / H > 0.8) W = Math.round(H * 0.8);
        W = Math.max(220, W); H = Math.max(300, H);
        const fs = S.fs, lh = Math.round(fs * 1.95);
        S.W = W; S.H = H; S.gap = 36;
        S.tw = W - 30 - 24;
        S.th = Math.floor((H - 46 - 44) / lh) * lh;
        const st = r.style;
        st.setProperty('--jb-w', W + 'px'); st.setProperty('--jb-h', H + 'px');
        st.setProperty('--jb-fs', fs + 'px'); st.setProperty('--jb-lh', lh + 'px');
        st.setProperty('--jb-tw', S.tw + 'px'); st.setProperty('--jb-th', S.th + 'px'); st.setProperty('--jb-gap', S.gap + 'px');
        S.stage.style.top = Math.max(12, Math.round((ch - barH - H) / 2)) + 'px';
        return true;
    }

    // ====================== 分页：用 CSS 多列测量每篇日记要几页 ======================
    function flowHtml(j) {
        const title = String(j.title || '无题').trim() || '无题';
        const raw = String(j.content || '').replace(/\r\n?/g, '\n').replace(/\s+$/, '');
        let body;
        if (!raw.trim()) {
            body = '<p class="jb-empty">（这一页还是空白的，点下面的 ✎ 开始写吧）</p>';
        } else {
            let k = 0;
            body = raw.split('\n').map(l => {
                const t = l.replace(/^[\s\u3000]+/, '');
                if (!t) return '<p class="jb-blank"></p>';
                return `<p style="--k:${Math.min(k++, 14)}">${esc(t)}</p>`;
            }).join('');
        }
        body = body.replace(/<\/p>$/, '<i class="jb-end"></i></p>');
        return `<div class="jb-ehead" style="--k:0"><h2 class="jb-etitle">${esc(title)}</h2><div class="jb-emeta">${esc(fmtLong(j.createdAt))} · ${esc(kindLabel(j))}</div><div class="jb-orn-line"></div></div>${body}`;
    }
    function measure(j) {
        const m = S.measureEl;
        m.innerHTML = flowHtml(j);
        const end = m.querySelector('.jb-end');
        let n = 1;
        if (end) n = Math.floor((end.offsetLeft + 1) / (S.tw + S.gap)) + 1;
        return clamp(n, 1, 80);
    }

    function buildModel() {
        const chat = getChat();
        S.chat = chat;
        S.journals = (chat && Array.isArray(chat.memoryJournals) ? [...chat.memoryJournals] : []).sort((a, b) => a.createdAt - b.createdAt);
        S.byId = {}; S.journals.forEach(j => { S.byId[j.id] = j; });
        const pns = S.journals.map(measure);
        const rowH = 46;
        const perFirst = Math.max(2, Math.floor((S.th - 74) / rowH)), perNext = Math.max(3, Math.floor(S.th / rowH));
        const n = S.journals.length;
        const tp = n > perFirst ? 1 + Math.ceil((n - perFirst) / perNext) : 1;
        const items = [{ key: 'cover', kind: 'cover' }, { key: 'title', kind: 'title' }];
        const tocAt = items.length;
        for (let p = 0; p < tp; p++) items.push({ key: 'toc:' + p, kind: 'toc', part: p, rows: [] });
        S.entryStart = {};
        S.journals.forEach((j, k) => {
            S.entryStart[j.id] = items.length;
            for (let pi = 0; pi < pns[k]; pi++) items.push({ key: 'entry:' + j.id + ':' + pi, kind: 'entry', id: j.id, pi, pn: pns[k] });
        });
        if (isGen()) items.push({ key: 'gen', kind: 'gen' });
        items.push({ key: 'end', kind: 'end' });
        let k = 0;
        for (let p = 0; p < tp; p++) {
            const cap = p === 0 ? perFirst : perNext, d = items[tocAt + p];
            for (let c = 0; c < cap && k < n; c++, k++) d.rows.push({ j: S.journals[k], page: S.entryStart[S.journals[k].id] });
        }
        S.items = items;
    }

    // ====================== 各种页面的 HTML ======================
    function coverHtml() {
        const chat = S.chat, n = S.journals.length;
        const title = isGroup() ? '智能总结' : '回忆日记';
        const last = n ? fmtDot(S.journals[n - 1].createdAt) : '';
        const first = n ? fmtDot(S.journals[0].createdAt) : '';
        return `<div class="jb-cvr">
            <div class="jb-hinge"></div><div class="jb-frame"></div>
            <div class="jb-cvr-in">
                <div class="jb-cvr-top jb-foil">MEMORY JOURNAL</div>
                <svg class="jb-emblem" viewBox="0 0 100 100" aria-hidden="true"><defs><linearGradient id="jbg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff6d1"/><stop offset=".5" stop-color="#e2bd62"/><stop offset="1" stop-color="#a77a2d"/></linearGradient></defs>
                    <circle cx="50" cy="50" r="46" fill="none" stroke="url(#jbg)" stroke-width="1.6"/><circle cx="50" cy="50" r="40" fill="none" stroke="url(#jbg)" stroke-width=".8" stroke-dasharray="2 3"/>
                    <path d="M50 34C42 28 30 28 22 32v34c8-4 20-4 28 2 8-6 20-6 28-2V32c-8-4-20-4-28 2z" fill="none" stroke="url(#jbg)" stroke-width="2" stroke-linejoin="round"/><path d="M50 34v34" stroke="url(#jbg)" stroke-width="1.6"/>
                    <path d="M50 8l2.2 5 5 2.2-5 2.2-2.2 5-2.2-5-5-2.2 5-2.2z" fill="url(#jbg)"/><path d="M80 22l1.2 2.8 2.8 1.2-2.8 1.2-1.2 2.8-1.2-2.8-2.8-1.2 2.8-1.2z" fill="url(#jbg)"/><path d="M20 20l1 2.2 2.2 1-2.2 1-1 2.2-1-2.2-2.2-1 2.2-1z" fill="url(#jbg)"/></svg>
                <div class="jb-cvr-title jb-foil">${esc(title)}</div>
                <div class="jb-cvr-line"></div>
                <div class="jb-cvr-sub jb-foil">${esc(chatName(chat))}</div>
                <div class="jb-cvr-foot jb-foil" style="margin-top:26px">${n ? `${n} ENTRIES · ${esc(first.slice(0, 4))}` : 'A NEW BEGINNING'}</div>
            </div>
            <div class="jb-tail"></div>
        </div>`;
    }
    function titleHtml() {
        const chat = S.chat, n = S.journals.length;
        const name = chatName(chat);
        const av = chat && chat.avatar ? `<img src="${esc(chat.avatar)}" alt="">` : `<div style="width:100%;height:100%;border-radius:50%;background:var(--paper-lo);display:flex;align-items:center;justify-content:center;font-size:34px;color:var(--accent);border:3px solid var(--paper);box-sizing:border-box">${esc(name.slice(0, 1))}</div>`;
        const range = n ? `${fmtDot(S.journals[0].createdAt)} – ${fmtDot(S.journals[n - 1].createdAt)}` : '还没有开始';
        return `<div class="jb-center"><div class="jb-avatar">${av}</div>
            <div class="jb-t-name">${esc(name)}</div><div class="jb-t-sub">${isGroup() ? 'GROUP SUMMARIES' : 'MEMORY JOURNAL'}</div>
            <div class="jb-t-div">✦ ✦ ✦</div>
            <div class="jb-t-stat">${n ? `共 ${n} 篇` : '空白的第一页'}<small>${esc(range)}</small></div>
            <div class="jb-t-quote">“${esc(QUOTES[hash(chatKey()) % QUOTES.length])}”</div></div>`;
    }
    function tocHtml(d) {
        let h = '<div class="jb-toc">';
        if (d.part === 0) h += '<div class="jb-toc-h"><h3>目录</h3><div>CONTENTS</div></div>';
        if (!d.rows.length) h += '<div class="jb-toc-empty">还没有日记<br>翻到最后一页，写下第一篇吧</div>';
        d.rows.forEach((r, k) => {
            h += `<div class="jb-toc-row" data-go="${r.page}" style="--k:${k}"><span class="jb-toc-d">${esc(fmtShort(r.j.createdAt))}</span><span class="jb-toc-t">${esc(r.j.title || '无题')}</span><span class="jb-toc-l"></span>${r.j.isFavorited ? '<span class="jb-toc-f"></span>' : ''}<span class="jb-toc-p">${r.page}</span></div>`;
        });
        return h + '</div>';
    }
    function entryHtml(d, i) {
        const j = S.byId[d.id];
        if (!j) return '';
        const step = S.tw + S.gap;
        return `<div class="jb-page" data-eid="${esc(j.id)}">
            <div class="jb-head"><b>${esc(fmtShort(j.createdAt))} ${esc(WD[new Date(j.createdAt).getDay()])}</b><span>${d.pi > 0 ? esc(j.title || '无题') + ' · 续' : ''}</span></div>
            <div class="jb-body"><div class="jb-flow" style="transform:translateX(-${d.pi * step}px)">${flowHtml(j)}</div></div>
            <div class="jb-foot">${i}</div>
            <div class="jb-ribbon ${j.isFavorited ? 'on' : 'off'}" data-act="ribbon" role="button" aria-label="收藏"><i></i></div></div>`;
    }
    function genHtml() {
        return `<div class="jb-center"><svg class="jb-quill" viewBox="0 0 120 90" aria-hidden="true"><path class="ln" d="M14 44 H102"/><path class="ln" d="M14 62 H88"/><path class="ln" d="M14 80 H98"/>
            <g class="pen"><path d="M18 62 L40 24 C46 18 56 18 60 24 C56 34 44 52 28 66 Z" fill="currentColor" opacity=".85"/><path d="M18 62 L10 74" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></g></svg>
            <div class="jb-end-t" style="margin-top:22px;font-size:calc(var(--jb-fs)*1.15)">正在编织回忆…</div><div class="jb-end-s">新的一页马上就写好</div></div>`;
    }
    function endHtml() {
        return `<div class="jb-center"><svg class="jb-end-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"><path d="M20.24 12.24a6 6 0 0 0-8.49-8.49L5 10.5V19h8.5z"/><path d="M16 8 2 22M17.5 15H9"/></svg>
            <div class="jb-end-t">未完待续</div><div class="jb-end-s">新的故事，从下一页开始</div>
            <div class="jb-pills"><button class="jb-pill main" data-pill="blank">✎ 写下新的一页</button>
            ${isGroup() ? '' : ''}<button class="jb-pill" data-pill="manual">✦ 手动总结聊天</button><button class="jb-pill" data-pill="auto">⟳ 自动总结设置</button></div></div>`;
    }

    // ====================== 一张纸（leaf）的 DOM ======================
    function buildLeaf(i) {
        const d = S.items[i];
        const lf = el('div', 'jb-leaf' + (d.kind === 'cover' ? ' jb-cover' : ''));
        lf.dataset.i = i;
        const front = el('div', 'jb-face jb-front'), rear = el('div', 'jb-face jb-rear');
        if (d.kind === 'cover') {
            front.innerHTML = coverHtml() + '<div class="jb-shade"></div><div class="jb-hl"></div>';
            rear.innerHTML = '<div class="jb-cvr-back"></div><div class="jb-shade"></div>';
        } else {
            let inner = '';
            if (d.kind === 'title') inner = titleHtml();
            else if (d.kind === 'toc') inner = `<div class="jb-page"><div class="jb-head"><b>目录</b><span></span></div>${tocHtml(d)}<div class="jb-foot">${i}</div></div>`;
            else if (d.kind === 'entry') inner = entryHtml(d, i);
            else if (d.kind === 'gen') inner = genHtml();
            else if (d.kind === 'end') inner = endHtml();
            const showCurl = d.kind !== 'end' && i < S.items.length - 1;
            front.innerHTML = `<div class="jb-paper"></div>${inner}${showCurl ? '<div class="jb-curl"></div>' : ''}<div class="jb-shade"></div><div class="jb-hl"></div><div class="jb-cast"></div>`;
            rear.innerHTML = '<div class="jb-paper"></div><div class="jb-shade"></div>';
        }
        lf.append(front, rear);
        lf._cast = front.querySelector('.jb-cast');
        return lf;
    }

    // ====================== 翻页引擎 ======================
    function setProg(i, p) {
        const lf = S.leaves.get(i);
        if (!lf) return;
        lf._p = p;
        lf.style.transform = p <= 0 ? '' : `rotateY(${(-180 * p).toFixed(2)}deg)`;
        const s = Math.sin(Math.PI * clamp(p, 0, 1));
        lf.style.setProperty('--s', s.toFixed(3));
        const under = S.leaves.get(i + 1);
        if (under && under._cast) {
            if (p > 0.002 && p < 0.998) {
                const edge = Math.max(0, S.W * Math.cos(Math.PI * p));
                under._cast.style.opacity = '1';
                under._cast.style.background = `linear-gradient(90deg, rgba(0,0,0,0) ${edge.toFixed(0)}px, rgba(0,0,0,${(0.36 * s).toFixed(3)}) ${(edge + 2).toFixed(0)}px, rgba(0,0,0,0) ${(edge + 96).toFixed(0)}px)`;
            } else under._cast.style.opacity = '0';
        }
    }
    const easeInOut = t => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
    const easeOut = t => 1 - Math.pow(1 - t, 3);
    function animate(i, from, to, dur, ease, done) {
        if (reduced() || dur <= 0) { setProg(i, to); done && done(); return; }
        const t0 = performance.now();
        (function frame(now) {
            const t = clamp((now - t0) / dur, 0, 1);
            setProg(i, from + (to - from) * ease(t));
            if (t < 1) requestAnimationFrame(frame); else done && done();
        })(t0);
        // 第一帧立刻画出来，避免闪一下
    }
    function reveal(i) {
        const lf = S.leaves.get(i);
        if (!lf) return;
        lf.classList.remove('jb-reveal'); void lf.offsetWidth; lf.classList.add('jb-reveal');
    }
    function ensureWindow() {
        const N = S.items.length, want = new Set();
        for (let k = S.cur - 2; k <= S.cur + 2; k++) if (k >= 0 && k < N) want.add(k);
        S.leaves.forEach((lf, i) => { if (!want.has(i)) { lf.remove(); S.leaves.delete(i); } });
        want.forEach(i => { if (!S.leaves.has(i)) { const lf = buildLeaf(i); S.leaves.set(i, lf); S.pagesEl.appendChild(lf); } });
        S.leaves.forEach((lf, i) => {
            lf.style.zIndex = String(i < S.cur ? i + 1 : 1000 - i);
            lf.style.visibility = (i < S.cur - 1 || i > S.cur + 1) ? 'hidden' : '';
            lf.classList.toggle('jb-top', i === S.cur);
            if (i !== S.cur) lf.classList.remove('jb-reveal');
            setProg(i, i < S.cur ? 1 : 0);
        });
        const top = S.leaves.get(S.cur);
        if (top && !top.classList.contains('jb-reveal')) top.classList.add('jb-reveal');
    }
    function afterSettle() {
        S.anim = false; S.busy = false;
        ensureWindow(); updateUI(); remember();
        if (S.pending) { const o = S.pending; S.pending = null; rebuild(o); }
    }
    function flipOnce(dir, dur, ease) {
        return new Promise(res => {
            const i = dir === 1 ? S.cur : S.cur - 1;
            const lf = S.leaves.get(i);
            if (!lf || i < 0 || i >= S.items.length - (dir === 1 ? 1 : 0)) { res(); return; }
            S.anim = true;
            lf.style.zIndex = '3000'; lf.style.visibility = '';
            const under = S.leaves.get(dir === 1 ? i + 1 : i + 1);
            if (dir === 1) reveal(i + 1); else reveal(i);
            if (under) under.style.visibility = '';
            animate(i, dir === 1 ? 0 : 1, dir === 1 ? 1 : 0, dur, ease, () => { S.cur += dir; ensureWindow(); updateUI(); res(); });
        });
    }
    async function flipNext(dur) { if (S.anim || S.busy || S.cur >= S.items.length - 1) { if (!S.anim && !S.busy) bump(1); return; } closePops(); await flipOnce(1, dur || 760, easeInOut); afterSettle(); }
    async function flipPrev(dur) { if (S.anim || S.busy || S.cur <= 0) { if (!S.anim && !S.busy) bump(-1); return; } closePops(); await flipOnce(-1, dur || 760, easeInOut); afterSettle(); }
    async function goTo(target) {
        target = clamp(target, 0, S.items.length - 1);
        if (S.busy || S.anim || target === S.cur) return;
        S.busy = true; closePops();
        const dir = target > S.cur ? 1 : -1;
        if (Math.abs(target - S.cur) > 6) {
            // 隔得太远：书页淡出换位，再快速翻完最后几页
            S.stage.classList.add('jb-blink');
            await new Promise(r => setTimeout(r, 140));
            S.cur = target - dir * 4; ensureWindow(); updateUI();
            S.stage.classList.remove('jb-blink');
            await new Promise(r => setTimeout(r, 120));
        }
        while (S.cur !== target) {
            const left = Math.abs(target - S.cur);
            await flipOnce(dir, left > 1 ? 200 : 520, left > 1 ? easeInOut : easeOut);
        }
        afterSettle();
    }
    function bump(dir) {
        if (reduced()) return;
        S.stage.classList.remove('jb-bump-l', 'jb-bump-r'); void S.stage.offsetWidth;
        S.stage.classList.add(dir === 1 ? 'jb-bump-l' : 'jb-bump-r');
    }
    async function openCover() {
        if (S.cur !== 0 || S.anim || S.busy) return;
        S.busy = true;
        await flipOnce(1, 1000, easeInOut);
        afterSettle();
    }

    // ---- 手指拖动翻页 ----
    function onPtrDown(e) {
        if (S.busy || S.anim || S.editing) return;
        if (e.button != null && e.button !== 0) return;
        if (e.target.closest('.jb-ribbon,.jb-toc-row,.jb-pill,button,a,input,textarea')) return;
        S.drag = { id: e.pointerId, x0: e.clientX, y0: e.clientY, dir: 0, p: 0, xs: [[e.clientX, performance.now()]], li: -1 };
    }
    function onPtrMove(e) {
        const d = S.drag;
        if (!d || e.pointerId !== d.id) return;
        const dx = e.clientX - d.x0, dy = e.clientY - d.y0;
        if (!d.dir) {
            if (Math.abs(dx) < 7 && Math.abs(dy) < 7) return;
            if (Math.abs(dy) > Math.abs(dx)) { S.drag = null; return; }
            const dir = dx < 0 ? 1 : -1;
            if ((dir === 1 && S.cur >= S.items.length - 1) || (dir === -1 && S.cur <= 0)) { S.drag = null; bump(dir); return; }
            d.dir = dir; d.li = dir === 1 ? S.cur : S.cur - 1;
            const lf = S.leaves.get(d.li);
            if (!lf) { S.drag = null; return; }
            S.anim = true; closePops();
            lf.style.zIndex = '3000'; lf.style.visibility = '';
            const under = S.leaves.get(d.li + 1); if (under) under.style.visibility = '';
            reveal(dir === 1 ? d.li + 1 : d.li);
            try { S.pagesEl.setPointerCapture(e.pointerId); } catch (_) { }
        }
        const span = S.W * 0.92;
        d.p = d.dir === 1 ? clamp(-dx / span, 0, 1) : clamp(1 - dx / span, 0, 1);
        setProg(d.li, d.p);
        d.xs.push([e.clientX, performance.now()]); if (d.xs.length > 5) d.xs.shift();
    }
    function settleDrag(d, commit) {
        const target = commit ? (d.dir === 1 ? 1 : 0) : (d.dir === 1 ? 0 : 1);
        const dur = 180 + Math.abs(target - d.p) * 380;
        animate(d.li, d.p, target, dur, easeOut, () => { if (commit) S.cur += d.dir; afterSettle(); });
    }
    function onPtrUp(e) {
        const d = S.drag;
        if (!d || e.pointerId !== d.id) return;
        S.drag = null;
        if (!d.dir) {
            if (S.root.querySelector('.jb-pop.show')) { closePops(); return; }   // 浮层开着时，点页面只是关掉浮层，不翻页
            if (S.cur === 0) { openCover(); return; }
            const rc = S.pagesEl.getBoundingClientRect(), x = (e.clientX - rc.left) / rc.width;
            if (x > 0.72) flipNext(); else if (x < 0.28) flipPrev();
            return;
        }
        let v = 0;
        if (d.xs.length > 1) { const a = d.xs[0], b = d.xs[d.xs.length - 1]; v = (b[0] - a[0]) / Math.max(1, b[1] - a[1]); }
        const commit = d.dir === 1 ? (d.p > 0.33 || v < -0.45) : (d.p < 0.67 || v > 0.45);
        settleDrag(d, commit);
    }
    function onPtrCancel(e) {
        const d = S.drag;
        if (!d || e.pointerId !== d.id) return;
        S.drag = null;
        if (d.dir) settleDrag(d, false);
    }

    // ====================== 界面状态 ======================
    function curJournal() { const d = S.items[S.cur]; return d && d.kind === 'entry' ? S.byId[d.id] : null; }
    function remember() {
        const j = curJournal();
        if (j) { S.pos[chatKey()] = j.id; lsSet(LS.pos, JSON.stringify(S.pos)); }
    }
    function updateUI() {
        if (!S.root) return;
        S.root.classList.toggle('jb-on-cover', S.cur === 0);
        const N = S.items.length - 1;
        S.noEl.textContent = S.cur === 0 ? '封面' : `${S.cur} / ${N}`;
        const j = curJournal();
        S.bar.querySelectorAll('[data-act="fav"],[data-act="edit"],[data-act="del"]').forEach(b => { b.disabled = !j; });
        const fav = S.bar.querySelector('[data-act="fav"]');
        if (fav) fav.classList.toggle('on', !!(j && j.isFavorited));
    }
    function applyLook() {
        if (!S.root) return;
        const id = themeId(), t = THEMES.find(x => x.id === id) || THEMES[0];
        S.root.dataset.theme = id; S.root.dataset.pat = t.pat; S.root.dataset.ff = S.ff;
        if (S.screen) S.screen.dataset.jbTheme = id;   // 顶栏跟着书的主题色走
        const sw = S.root.querySelectorAll('.jb-sw');
        sw.forEach(b => b.classList.toggle('on', b.dataset.theme === id));
        S.root.querySelectorAll('.jb-seg [data-ff]').forEach(b => b.classList.toggle('on', b.dataset.ff === S.ff));
        const v = S.root.querySelector('.jb-pop-v'); if (v) v.textContent = S.fs;
    }

    // ====================== 重建 / 刷新 ======================
    function rebuild(opts) {
        opts = opts || {};
        if (!S.root || !screenActive() || !bookOn()) { S.dirty = true; return; }
        if (S.anim || S.busy) { S.pending = opts; return; }
        if (!fit()) { S.dirty = true; return; }
        const cur = S.items[S.cur];
        const prevKey = opts.focusKey || (cur && cur.key);
        const prevEntry = cur && cur.kind === 'entry' ? cur.id : null;
        buildModel();
        let idx = S.items.findIndex(d => d.key === prevKey);
        if (idx < 0 && prevEntry && S.entryStart[prevEntry] != null) idx = S.entryStart[prevEntry];
        if (idx < 0 && prevKey === 'gen' && S.journals.length) idx = S.entryStart[S.journals[S.journals.length - 1].id];
        if (idx < 0) idx = Math.min(S.cur, S.items.length - 1);
        if (S.nextFocusEntry && S.entryStart[S.nextFocusEntry] != null) idx = S.entryStart[S.nextFocusEntry];
        else if (S.nextFocusKey) { const k = S.items.findIndex(d => d.key === S.nextFocusKey); if (k >= 0) idx = k; }
        S.nextFocusEntry = null; S.nextFocusKey = null;
        if (opts.forceCur != null) idx = clamp(opts.forceCur, 0, S.items.length - 1);
        S.cur = idx;
        S.leaves.forEach(lf => lf.remove()); S.leaves.clear();
        ensureWindow(); applyLook(); updateUI(); remember();
        S.builtFor = chatKey();
        S.dirty = false;
    }
    function onDataChanged() {
        if (!S.root) return;
        if (S.builtFor && S.builtFor !== chatKey()) { S.items = []; S.cur = 0; }   // 换了聊天：从封面重新开始
        if (!screenActive() || !bookOn()) { S.dirty = true; return; }
        if (S.editing) { S.pending = {}; return; }
        rebuild({});
    }
    function callRenderList() {
        if (typeof window.renderJournalList === 'function') window.renderJournalList();
        if (!window.renderJournalList || !window.renderJournalList.__jb) onDataChanged();
    }

    // ====================== 操作：收藏 / 编辑 / 删除 ======================
    function burst(rib) {
        if (reduced()) return;
        for (let k = 0; k < 8; k++) {
            const s = el('span', 'jb-star'), a = (k / 8) * Math.PI * 2 + Math.random() * 0.5, r = 28 + Math.random() * 30;
            s.style.setProperty('--dx', Math.cos(a) * r + 'px'); s.style.setProperty('--dy', Math.sin(a) * r + 'px');
            rib.appendChild(s); setTimeout(() => s.remove(), 900);
        }
    }
    async function toggleFav() {
        const j = curJournal();
        if (!j) return;
        j.isFavorited = !j.isFavorited;
        await persist();
        S.leaves.forEach(lf => {
            const rib = lf.querySelector(`.jb-page[data-eid="${CSS.escape(j.id)}"] .jb-ribbon`);
            if (rib) { rib.classList.toggle('on', j.isFavorited); rib.classList.toggle('off', !j.isFavorited); if (j.isFavorited) burst(rib); }
        });
        S.leaves.forEach((lf, i) => { const d = S.items[i]; if (d && d.kind === 'toc') { const t = lf.querySelector('.jb-toc'); if (t) t.outerHTML = tocHtml(d); } });
        updateUI();
        toast(j.isFavorited ? '已收藏' : '已取消收藏');
        callOldListQuiet();
    }
    function callOldListQuiet() { /* 旧列表里的星标靠下次渲染同步 */ }
    async function delCurrent() {
        const j = curJournal();
        if (!j || !S.chat) return;
        if (!confirm('确定要删除这篇日记吗？')) return;
        const i = S.journals.findIndex(x => x.id === j.id);
        const near = S.journals[i - 1] || S.journals[i + 1] || null;
        S.chat.memoryJournals = S.chat.memoryJournals.filter(x => x.id !== j.id);
        await persist();
        toast('日记已删除');
        if (near) S.nextFocusEntry = near.id; else S.nextFocusKey = 'toc:0';
        callRenderList();
    }
    function openEditor(j) {
        if (!j) return;
        closePops();
        const ed = S.editor;
        S.editing = { id: j.id, title: j.title || '', content: j.content || '' };
        ed.querySelector('.jb-ed-title').value = j.title || '';
        ed.querySelector('.jb-ed-text').value = j.content || '';
        updateCount();
        requestAnimationFrame(() => ed.classList.add('show'));
        setTimeout(() => { const ta = ed.querySelector('.jb-ed-text'); try { ta.focus({ preventScroll: true }); } catch (_) { ta.focus(); } }, 380);
    }
    function updateCount() {
        const ta = S.editor.querySelector('.jb-ed-text');
        S.editor.querySelector('.jb-ed-count').textContent = `${ta.value.replace(/\s/g, '').length} 字`;
    }
    function closeEditor() {
        S.editor.classList.remove('show');
        const act = document.activeElement; if (act && act.blur && S.editor.contains(act)) act.blur();
        S.editing = null;
        if (S.pending) { const o = S.pending; S.pending = null; setTimeout(() => rebuild(o), 380); }
    }
    async function saveEditor() {
        const e = S.editing;
        if (!e) return;
        const j = S.byId[e.id];
        if (!j) { closeEditor(); return; }
        const title = S.editor.querySelector('.jb-ed-title').value.replace(/\s+/g, ' ').trim();
        const content = S.editor.querySelector('.jb-ed-text').value.replace(/\r\n?/g, '\n').replace(/\s+$/, '');
        j.title = title || j.title || '新日记';
        j.content = content;
        await persist();
        S.pending = null;
        S.editor.classList.remove('show'); S.editing = null;
        toast('日记已保存');
        S.nextFocusEntry = j.id;
        setTimeout(callRenderList, 320);
    }
    function cancelEditor() {
        const e = S.editing;
        if (!e) return;
        const t = S.editor.querySelector('.jb-ed-title').value, c = S.editor.querySelector('.jb-ed-text').value;
        if ((t !== e.title || c !== e.content) && !confirm('放弃这次修改吗？')) return;
        closeEditor();
    }

    // ====================== 浮层：字体 / 配色 ======================
    function closePops() { S.root && S.root.querySelectorAll('.jb-pop.show').forEach(p => p.classList.remove('show')); }
    function togglePop(name) {
        const p = S.root.querySelector('.jb-pop-' + name);
        if (!p) return;
        const was = p.classList.contains('show');
        closePops();
        if (!was) p.classList.add('show');
    }
    function setFont(delta) {
        S.fs = clamp(S.fs + delta, 14, 24); lsSet(LS.fs, S.fs);
        rebuild({ focusKey: null }); applyLook();
    }

    // ====================== 搭建 DOM ======================
    function buildRoot() {
        const root = el('div', 'jb-root jb-on-cover');
        root.id = 'journal-book-root';
        root.setAttribute('data-dmx', '');
        root.innerHTML = `<div class="jb-desk"></div><div class="jb-dust"></div>
            <div class="jb-stage"><div class="jb-hardback"></div><div class="jb-stack"></div><div class="jb-pages"></div></div>
            <div class="jb-hint">轻 触 封 面 翻 开</div>
            <div class="jb-flow jb-measure"></div>
            <div class="jb-bar">
                <button class="jb-btn" data-act="toc" aria-label="目录">${ICON.toc}</button>
                <button class="jb-btn" data-act="font" aria-label="字体与字号"><span class="aa">Aa</span></button>
                <button class="jb-btn" data-act="theme" aria-label="配色">${ICON.palette}</button>
                <span class="jb-sep"></span><span class="jb-no">封面</span><span class="jb-sep"></span>
                <button class="jb-btn" data-act="fav" aria-label="收藏">${ICON.mark}</button>
                <button class="jb-btn" data-act="edit" aria-label="编辑">${ICON.pen}</button>
                <button class="jb-btn" data-act="del" aria-label="删除">${ICON.trash}</button>
            </div>
            <div class="jb-pop jb-pop-font"><div class="jb-pop-row"><button class="jb-step" data-fs="-1">A−</button><span class="jb-pop-v">17</span><button class="jb-step" data-fs="1">A+</button></div>
                <div class="jb-pop-row"><div class="jb-seg">${FONTS.map(f => `<button data-ff="${f.id}">${f.name}</button>`).join('')}</div></div></div>
            <div class="jb-pop jb-pop-theme"><div class="jb-swatches">${THEMES.map(t => `<button class="jb-sw" data-theme="${t.id}"><i style="background:linear-gradient(135deg, ${t.a} 50%, ${t.b} 50%)"></i>${t.name}</button>`).join('')}</div></div>
            <div class="jb-editor"><div class="jb-ed-paper">
                <div class="jb-ed-bar"><button class="jb-ed-btn" data-ed="cancel">取消</button><b>写日记</b><button class="jb-ed-btn ok" data-ed="save">保存</button></div>
                <input class="jb-ed-title" maxlength="60" placeholder="给这一页起个名字…">
                <textarea class="jb-ed-text" placeholder="今天想写些什么……"></textarea>
                <div class="jb-ed-count">0 字</div></div></div>`;
        const dust = root.querySelector('.jb-dust');
        for (let k = 0; k < 16; k++) {
            const i = document.createElement('i');
            i.style.left = (Math.random() * 100).toFixed(1) + '%'; i.style.top = (30 + Math.random() * 65).toFixed(1) + '%';
            i.style.animationDelay = (Math.random() * 9).toFixed(1) + 's'; i.style.animationDuration = (7 + Math.random() * 6).toFixed(1) + 's';
            const s = 2 + Math.random() * 2.5; i.style.width = i.style.height = s.toFixed(1) + 'px';
            dust.appendChild(i);
        }
        S.root = root;
        S.stage = root.querySelector('.jb-stage'); S.pagesEl = root.querySelector('.jb-pages');
        S.measureEl = root.querySelector('.jb-measure'); S.bar = root.querySelector('.jb-bar'); S.noEl = root.querySelector('.jb-no');
        S.editor = root.querySelector('.jb-editor');

        const pg = S.pagesEl;
        pg.addEventListener('pointerdown', onPtrDown);
        pg.addEventListener('pointermove', onPtrMove);
        pg.addEventListener('pointerup', onPtrUp);
        pg.addEventListener('pointercancel', onPtrCancel);

        root.addEventListener('click', e => {
            const t = e.target;
            const go = t.closest('.jb-toc-row'); if (go) { goTo(parseInt(go.dataset.go, 10)); return; }
            const rib = t.closest('.jb-ribbon'); if (rib) { if (curJournal()) toggleFav(); return; }
            const pill = t.closest('.jb-pill');
            if (pill) {
                const id = { blank: 'journal-menu-blank', manual: 'journal-menu-manual', auto: 'journal-menu-auto' }[pill.dataset.pill];
                const b = id && document.getElementById(id); if (b) b.click(); return;
            }
            const act = t.closest('[data-act]');
            if (act && !act.disabled) {
                switch (act.dataset.act) {
                    case 'toc': { const k = S.items.findIndex(d => d.kind === 'toc'); closePops(); if (k >= 0) goTo(k); break; }
                    case 'font': togglePop('font'); break;
                    case 'theme': togglePop('theme'); break;
                    case 'fav': toggleFav(); break;
                    case 'edit': openEditor(curJournal()); break;
                    case 'del': delCurrent(); break;
                }
                return;
            }
            const st = t.closest('.jb-step'); if (st) { setFont(parseInt(st.dataset.fs, 10)); return; }
            const ff = t.closest('.jb-seg button[data-ff]'); if (ff) { S.ff = ff.dataset.ff; lsSet(LS.ff, S.ff); applyLook(); rebuild({}); return; }
            const sw = t.closest('.jb-sw'); if (sw) { S.theme = sw.dataset.theme; lsSet(LS.theme, S.theme); applyLook(); return; }
            const ed = t.closest('[data-ed]'); if (ed) { if (ed.dataset.ed === 'save') saveEditor(); else cancelEditor(); return; }
            if (!t.closest('.jb-pop,.jb-bar')) closePops();
        });
        S.editor.querySelector('.jb-ed-text').addEventListener('input', updateCount);
        // 不让手势穿到「左边缘右滑返回」
        S.editor.addEventListener('touchstart', e => e.stopPropagation(), { passive: true });
        return root;
    }

    // ====================== 与旧版对接 ======================
    function setMode(m, persistIt) {
        S.mode = m === 'list' ? 'list' : 'book';
        if (persistIt !== false) lsSet(LS.view, S.mode);
        if (S.screen) S.screen.classList.toggle('jb-on', bookOn());
        syncToggleBtn();
        if (bookOn()) { S.dirty = true; requestAnimationFrame(() => { if (S.dirty) rebuild({}); }); }
        else closePops();
    }
    function syncToggleBtn() {
        const b = document.getElementById('journal-view-toggle-btn');
        if (!b) return;
        b.innerHTML = bookOn() ? ICON.list : ICON.book;
        b.title = bookOn() ? '切换到列表' : '切换到书本';
        b.setAttribute('aria-label', b.title);
    }
    function openJournalById(id, fromBlank) {
        const j = S.byId[id] || (S.chat && (S.chat.memoryJournals || []).find(x => x.id === id));
        if (!j) return;
        const go = () => {
            if (S.cur === 0) { S.busy = true; flipOnce(1, 500, easeInOut).then(() => { afterSettle(); next(); }); } else next();
        };
        const next = () => {
            const idx = S.entryStart[id];
            const run = () => { if (idx != null) goTo(idx).then(() => { if (fromBlank && j.blank && !String(j.content || '').trim()) openEditor(j); }); };
            run();
        };
        if (S.byId[id] == null) { onDataChanged(); setTimeout(() => openJournalById(id, fromBlank), 60); return; }
        go();
    }
    function hookRender() {
        const orig = window.renderJournalList;
        if (typeof orig !== 'function') return false;
        if (orig.__jb) return true;
        const wrapped = function () {
            const r = orig.apply(this, arguments);
            try { onDataChanged(); } catch (e) { console.error('journal book refresh failed', e); }
            return r;
        };
        wrapped.__jb = true;
        window.renderJournalList = wrapped;
        return true;
    }
    function onEnter() {
        // 每次进入日记都是一本合上的书：先看到封面，轻触翻开，自动翻到上次读到的那一篇
        S.pending = null;
        if (!bookOn()) return;
        S.root.classList.add('jb-intro');
        setTimeout(() => S.root && S.root.classList.remove('jb-intro'), 1300);
        requestAnimationFrame(() => { S.anim = false; S.busy = false; rebuild({ forceCur: 0 }); });
    }

    function init() {
        const screen = document.getElementById(SCREEN_ID);
        if (!screen) return false;
        if (S.root) return true;
        S.screen = screen;
        const main = screen.querySelector(':scope > main.content');
        const root = buildRoot();
        if (main) main.after(root); else screen.appendChild(root);

        // 头部：书本 / 列表 切换按钮
        // 放在标题栏左边、向量按钮右边（右边按钮太多，手机上会压到标题）
        const hdr = screen.querySelector('.app-header');
        if (hdr && !document.getElementById('journal-view-toggle-btn')) {
            const b = el('button', 'action-btn'); b.id = 'journal-view-toggle-btn';
            b.addEventListener('click', e => { e.stopPropagation(); setMode(bookOn() ? 'list' : 'book'); });
            const anchor = document.getElementById('journal-vector-btn') || hdr.querySelector('.back-btn');
            if (anchor && anchor.parentNode === hdr) hdr.insertBefore(b, anchor.nextSibling); else hdr.insertBefore(b, hdr.firstChild);
        }
        setMode(S.mode, false);
        applyLook();

        // 进入 / 离开日记页
        let wasActive = screenActive();   // 只在「从没打开 → 打开」的那一下才算进入（自己切 jb-on 不算）
        new MutationObserver(() => {
            const now = screenActive();
            if (now && (!wasActive || (S.builtFor && S.builtFor !== chatKey()))) onEnter();   // 进入，或者换了聊天
            else if (!now && wasActive) { S.pending = null; closePops(); }
            wasActive = now;
        }).observe(screen, { attributes: true, attributeFilter: ['class'] });
        if (typeof ResizeObserver === 'function') {
            let t = null, lw = 0, lh = 0;
            new ResizeObserver(() => {
                clearTimeout(t);
                t = setTimeout(() => {
                    const w = root.clientWidth, h = root.clientHeight;
                    if (!w || !h) return;
                    if (w !== lw || h !== lh) { lw = w; lh = h; if (screenActive() && bookOn() && !S.anim && !S.busy) rebuild(S.items.length ? {} : { forceCur: 0 }); }
                }, 120);
            }).observe(root);
        }
        // 点列表里的卡片（包括「空白日记」里程序自己点的那一下）→ 在书里翻到那一篇
        const list = document.getElementById('journal-list-container');
        if (list) list.addEventListener('click', e => {
            if (!bookOn()) return;
            const card = e.target.closest && e.target.closest('.journal-card');
            if (!card || !card.dataset.id) return;
            e.stopImmediatePropagation(); e.preventDefault();
            openJournalById(card.dataset.id, !e.isTrusted);
        }, true);
        // 旧详情页的「编辑」在书本模式下不该动
        document.addEventListener('click', e => {
            if (!bookOn()) return;
            if (e.target.closest && e.target.closest('#edit-journal-detail-btn')) { e.stopImmediatePropagation(); e.preventDefault(); }
        }, true);
        // 「管理」（批量删除 / 合并 / 导入导出）只在列表里：点它就先切到列表，做完自动回到书
        document.addEventListener('click', e => {
            if (bookOn() && e.target.closest && e.target.closest('#journal-manage-btn')) { S.returnToBook = true; setMode('list', false); }
        }, true);
        const bar = document.getElementById('journal-multi-select-bar');
        if (bar) new MutationObserver(() => { if (S.returnToBook && bar.style.display === 'none') { S.returnToBook = false; setMode('book', false); } })
            .observe(bar, { attributes: true, attributeFilter: ['style'] });

        document.addEventListener('keydown', e => {
            if (!screenActive() || !bookOn() || S.editing) return;
            if (e.target && /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
            if (e.key === 'ArrowRight') { if (S.cur === 0) openCover(); else flipNext(); }
            else if (e.key === 'ArrowLeft') flipPrev();
        });
        document.addEventListener('click', e => { if (S.root && !e.target.closest('#journal-book-root')) closePops(); });
        return true;
    }

    function boot() {
        let tries = 0;
        const t = setInterval(() => {
            tries++;
            const okInit = init(), okHook = hookRender();
            if ((okInit && okHook) || tries > 60) clearInterval(t);
        }, 150);
        init(); hookRender();
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot); else boot();

    window.JournalBook = { S, setMode, rebuild, goTo, openCover, flipNext, flipPrev, openEditor, ensureWindow };
})();
