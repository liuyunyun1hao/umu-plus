// 字体预览室：把「字体预设」做成一列列的试写卡片，不用一个个套用就能直接看每个字体长什么样，点一下才套用。
// 入口有两个：「自定义 → 自定义字体」弹窗顶部、聊天设置里「快捷字体」展开后的「字体预览室」。
// 和「自定义」「快捷字体」共用同一套数据：db.fontPresets（预设）、db.fontUrl（当前字体），套用后两边会一起同步。
// 预览用独立的 FontFace（family 名 UmuFontPrev_n），不会动到全局字体；远程字体只在卡片滚进可视区才下载；载入过的在 App 开着期间一直保留，再开预览室不用重下。
(function () {
    const MAX_PARALLEL = 2;                      // 同时下载的远程字体数（中文字体动辄几 MB，别一次全拉）
    const DEFAULT_SAMPLE = '今天也要好好说话 Aa 123';
    const SYS_STACK = "-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif";

    const st = { q: '', sample: DEFAULT_SAMPLE, origin: null, changed: false };
    let overlay = null, observer = null, queue = [], running = 0, token = 0;
    const remote = new Map();                    // 预设 key(url) -> { family, face, status: 'loading'|'ok'|'fail' }
    let seq = 0;

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const presets = () => (Array.isArray(db.fontPresets) ? db.fontPresets : []);
    const presetKey = (p) => (p.isCustom ? p.fontFamily : p.url) || '';
    const curKey = () => db.fontUrl || '';

    // ---------- 样式（只注入一次） ----------
    function injectStyle() {
        if (document.getElementById('fg-style')) return;
        const s = document.createElement('style');
        s.id = 'fg-style';
        s.textContent = `
        #fg-overlay{position:fixed;inset:0;z-index:100000;background:var(--sh-overlay,rgba(0,0,0,.45));-webkit-backdrop-filter:blur(3px);backdrop-filter:blur(3px);display:flex;align-items:flex-end;justify-content:center;}
        #fg-overlay .fg-sheet{background:var(--sh-bg,#fff);color:var(--sh-text,#333);border:1px solid var(--sh-line,rgba(0,0,0,.08));border-bottom:0;width:100%;max-width:520px;height:84%;border-radius:20px 20px 0 0;display:flex;flex-direction:column;overflow:hidden;padding-bottom:env(safe-area-inset-bottom,0px);box-shadow:0 -10px 36px rgba(60,58,50,.14);}
        #fg-overlay .fg-top{display:flex;align-items:center;gap:8px;padding:12px 14px 6px;flex:none;}
        #fg-overlay .fg-title{font-size:14px;font-weight:500;letter-spacing:.06em;color:var(--sh-text,#333);}
        #fg-overlay .fg-sub{font-size:11px;color:var(--sh-sub,#999);margin-top:2px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        #fg-overlay .fg-x{border:0;background:var(--sh-chip,#eef1f3);color:var(--sh-sub,#667);width:26px;height:26px;border-radius:50%;font-size:16px;line-height:26px;padding:0;cursor:pointer;flex:none;}
        #fg-overlay .fg-tools{display:flex;flex-direction:column;gap:6px;padding:0 12px 8px;flex:none;}
        #fg-overlay .fg-input{width:100%;box-sizing:border-box;border:1px solid transparent;border-radius:11px;padding:7px 11px;font-size:12.5px;background:var(--sh-field,#f5f5f5);color:var(--sh-text,#333);outline:none;}
        #fg-overlay .fg-input::placeholder{color:var(--sh-faint,#bbb);}
        #fg-overlay .fg-input:focus{border-color:var(--sh-sel-line,#ddd);}
        #fg-overlay .fg-restore-slot{background:var(--sh-field,#f1f4f6);color:var(--sh-sub,#556);}
        #fg-overlay .fg-restore-slot button{color:var(--sh-text,#4a6f8a);}
        #fg-overlay .fg-scroll{flex:1;overflow-y:auto;-webkit-overflow-scrolling:touch;padding:2px 12px 16px;}
        .fg-card{position:relative;border-radius:12px;background:var(--sh-card,#fff);border:1px solid var(--sh-line,#e8ebed);padding:8px 11px 9px;margin-bottom:8px;cursor:pointer;-webkit-tap-highlight-color:transparent;transition:transform .12s ease,border-color .15s ease,background .15s ease;}
        .fg-card:active{transform:scale(.985);}
        .fg-card.cur{border-color:var(--sh-sel-line,#bbb);background:var(--sh-sel-bg,#fff);box-shadow:0 0 0 1px var(--sh-sel-line,#bbb);}
        .fg-meta{display:flex;align-items:center;gap:6px;margin-bottom:4px;font-family:${SYS_STACK};}
        .fg-name{flex:1;min-width:0;font-size:11px;color:var(--sh-sub,#8a9496);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        .fg-badge{flex:none;background:var(--sh-ink,#8a8985);color:var(--sh-ink-text,#fff);font-size:9.5px;line-height:1;padding:3px 6px;border-radius:7px;letter-spacing:.04em;}
        .fg-state{flex:none;font-size:10.5px;color:var(--sh-faint,#b5bcbf);}
        .fg-state.fail{color:var(--sh-danger,#d9534f);}
        .fg-err{display:none;margin-top:5px;font-size:10.5px;line-height:1.5;color:var(--sh-danger,#d9534f);font-family:${SYS_STACK};word-break:break-all;}
        .fg-sample{font-size:17px;line-height:1.45;color:var(--sh-text,#333);word-break:break-all;min-height:24px;}
        .fg-sample.pending{opacity:.35;}
        .fg-hint{font-size:10.5px;color:var(--sh-faint,#b5bcbf);margin-top:8px;line-height:1.6;text-align:center;font-family:${SYS_STACK};}
        .fg-chip{border:0;background:var(--sh-chip,#eef1f3);color:var(--sh-sub,#667);font-size:12px;border-radius:14px;padding:5px 12px;cursor:pointer;}
        `;
        document.head.appendChild(s);
    }

    // ---------- 字体载入 ----------
    function hasFace(family) {
        try { return Array.from(document.fonts).some(f => String(f.family).replace(/["']/g, '') === family); } catch (e) { return false; }
    }
    function setState(card, state, text, detail) {
        const sample = card.querySelector('.fg-sample'), tip = card.querySelector('.fg-state'), err = card.querySelector('.fg-err');
        if (sample) sample.classList.toggle('pending', state === 'loading');
        if (tip) { tip.textContent = text || ''; tip.classList.toggle('fail', state === 'fail'); }
        if (err) { err.style.display = state === 'fail' ? 'block' : 'none'; err.textContent = state === 'fail' ? (detail || '') : ''; }
    }
    const sleep = (ms) => new Promise(r => setTimeout(r, ms));

    // 失败后查一下到底是为什么，给出人看得懂的原因
    async function diagnose(url) {
        const ctl = ('AbortController' in window) ? new AbortController() : null;
        const timer = ctl ? setTimeout(() => ctl.abort(), 8000) : 0;
        try {
            let res;
            try { res = await fetch(url, { mode: 'cors', signal: ctl && ctl.signal }); }
            catch (e) {
                if (e && e.name === 'AbortError') return '连线超时（8 秒内没有回应）';
                try { await fetch(url, { mode: 'no-cors', signal: ctl && ctl.signal }); return '链接连得到，但对方不允许跨域读取（CORS）。这个图床不能直接当字体来源'; }
                catch (e2) { return '连不到这个链接（网络问题、链接失效或被挡）'; }
            }
            if (!res.ok) return '链接回传 HTTP ' + res.status + '（文件不存在或被防盗链挡掉）';
            const ct = (res.headers.get('content-type') || '').toLowerCase();
            if (ct.includes('text/html')) return '链接回传的是网页，不是字体文件（可能是分享页或防盗链）';
            return '文件下载成功但无法解析，可能不是有效字体、已损坏，或此设备不支援该格式' + (ct ? '（' + ct.split(';')[0] + '）' : '');
        } catch (e) { return '无法判断原因'; }
        finally { if (timer) clearTimeout(timer); }
    }
    function setFamily(card, family) {
        const sample = card.querySelector('.fg-sample');
        if (sample) sample.style.fontFamily = `'${family}', ${SYS_STACK}`;
    }

    async function loadCard(card) {
        const p = presets()[Number(card.dataset.i)];
        if (!p) return;
        const key = presetKey(p);
        if (p.isCustom) {                                   // 本地上传的字体：启动时已注入，没有的话补注入一次
            try { if (!hasFace(p.fontFamily) && typeof injectCustomFont === 'function') await injectCustomFont(p); } catch (e) { }
            if (hasFace(p.fontFamily)) { setFamily(card, p.fontFamily); setState(card, 'ok', '本地字体'); }
            else setState(card, 'fail', '读取失败');
            return;
        }
        let rec = remote.get(key);
        if (!rec) {
            const family = 'UmuFontPrev_' + (++seq);
            rec = { family, status: 'loading', face: null, promise: null };
            remote.set(key, rec);
            try {
                const src = 'url("' + String(p.url || '').replace(/["\\\n\r]/g, c => encodeURIComponent(c)) + '")';
                rec.face = new FontFace(family, src);
                rec.promise = rec.face.load().then(f => { document.fonts.add(f); rec.status = 'ok'; })
                    .catch(() => { rec.status = 'fail'; });
            } catch (e) { rec.status = 'fail'; rec.promise = Promise.resolve(); }
        }
        const t0 = Date.now(), isRetry = card.dataset.retry === '1';
        setState(card, 'loading', isRetry ? '重试中…' : '载入中…');
        await rec.promise;
        if (rec.status !== 'ok' && !rec.reason) rec.reason = await diagnose(p.url);
        if (isRetry) { card.dataset.retry = ''; const wait = 600 - (Date.now() - t0); if (wait > 0) await sleep(wait); }   // 重试至少显示一下，别一闪而过
        if (!overlay || !overlay.contains(card)) return;    // 期间已关闭
        if (rec.status === 'ok') { setFamily(card, rec.family); setState(card, 'ok', ''); }
        else setState(card, 'fail', '载入失败', (rec.reason || '') + ' · 点此卡片重试预览');
    }

    function pump() {
        while (running < MAX_PARALLEL && queue.length) {
            const card = queue.shift();
            running++;
            const my = token;
            loadCard(card).catch(() => { }).finally(() => { if (my === token) { running--; pump(); } });
        }
    }
    function enqueue(card) {
        if (card.dataset.queued === '1') return;
        card.dataset.queued = '1';
        queue.push(card);
        pump();
    }
    function observeCards() {
        if (!overlay) return;
        const root = overlay.querySelector('.fg-scroll');
        if (observer) observer.disconnect();
        const cards = Array.from(root.querySelectorAll('.fg-card'));
        if (!('IntersectionObserver' in window)) { cards.forEach(enqueue); return; }
        observer = new IntersectionObserver((entries) => {
            entries.forEach(en => { if (en.isIntersecting) { observer.unobserve(en.target); enqueue(en.target); } });
        }, { root, rootMargin: '300px 0px' });
        cards.forEach(c => observer.observe(c));
    }

    // ---------- 弹窗 ----------
    function cardHtml(p, i) {
        const isDef = i === -1;
        const key = isDef ? '' : presetKey(p);
        const cur = curKey() === key;
        const name = isDef ? '默认字体' : p.name;
        const fam = isDef ? ` style="font-family:${SYS_STACK}"` : '';
        return `<div class="fg-card${cur ? ' cur' : ''}" data-i="${i}" role="button" tabindex="0" aria-label="套用 ${esc(name)}">
            <div class="fg-meta"><span class="fg-name">${esc(name)}</span><span class="fg-state"></span>${cur ? '<span class="fg-badge">使用中</span>' : ''}</div>
            <div class="fg-sample"${fam}>${esc(st.sample || DEFAULT_SAMPLE)}</div>
            <div class="fg-err"></div>
        </div>`;
    }
    function listItems() {
        const q = st.q.trim().toLowerCase();
        const all = presets();
        const out = [];
        if (!q || '默认字体'.includes(q) || 'default'.includes(q)) out.push({ p: null, i: -1 });
        all.forEach((p, i) => { if (!q || String(p.name || '').toLowerCase().includes(q)) out.push({ p, i }); });
        return out;
    }
    function renderList() {
        if (!overlay) return;
        token++; running = 0; queue = [];
        const scroll = overlay.querySelector('.fg-scroll');
        const items = listItems();
        const all = presets();
        scroll.innerHTML = items.length
            ? items.map(o => cardHtml(o.p, o.i)).join('')
            : '<div style="font-size:12px;color:var(--sh-faint,#999);text-align:center;padding:24px 0;">没有符合的字体</div>';
        if (!all.length) scroll.innerHTML += '<div class="fg-hint" style="margin-top:4px;">还没有字体预设。<br>到「自定义 → 自定义字体」上传字体或贴链接后点「保存」，这里就会出现。</div>';
        else scroll.innerHTML += '<div class="fg-hint">点一下卡片即套用为全局字体，可用上方「恢复原字体」退回。<br>链接字体载入失败，代表它实际也用不了（链接失效或不允许跨域）。</div>';
        refreshSub();
        observeCards();
    }
    function curName() {
        const k = curKey();
        if (!k) return '默认字体';
        const hit = presets().find(p => presetKey(p) === k);
        return hit ? hit.name : '自定义链接（未存为预设）';
    }
    function refreshSub() {
        const sub = overlay && overlay.querySelector('.fg-sub');
        if (sub) sub.textContent = `共 ${presets().length} 个预设 · 使用中：${curName()}`;
    }
    function refreshMarks() {
        if (!overlay) return;
        const k = curKey();
        overlay.querySelectorAll('.fg-card').forEach(card => {
            const i = Number(card.dataset.i);
            const key = i === -1 ? '' : presetKey(presets()[i] || {});
            const on = key === k;
            card.classList.toggle('cur', on);
            const meta = card.querySelector('.fg-meta'), b = meta.querySelector('.fg-badge');
            if (on && !b) { const s = document.createElement('span'); s.className = 'fg-badge'; s.textContent = '使用中'; meta.appendChild(s); }
            else if (!on && b) b.remove();
        });
        refreshSub();
        const rb = overlay.querySelector('.fg-restore-slot');
        if (rb) rb.style.display = (st.changed && curKey() !== st.origin) ? 'flex' : 'none';
    }

    function destroyRoom() {
        token++; queue = []; running = 0;
        if (observer) { observer.disconnect(); observer = null; }
        if (overlay) { overlay.remove(); overlay = null; }
        // 已载入的预览字体不释放，App 开着期间再开预览室可直接显示
    }
    function closeRoom() {
        destroyRoom();
        if (typeof window.quickFontRefresh === 'function') { try { window.quickFontRefresh(); } catch (e) { } }
    }

    function openRoom() {
        if (typeof db === 'undefined') return;
        injectStyle();
        destroyRoom();
        remote.forEach((rec, k) => { if (rec.status !== 'ok') remote.delete(k); });   // 失败的下次打开重新尝试
        st.q = ''; st.origin = curKey(); st.changed = false;
        overlay = document.createElement('div');
        overlay.id = 'fg-overlay';
        overlay.innerHTML = `
            <div class="fg-sheet" role="dialog" aria-label="字体预览室">
                <div class="fg-top">
                    <div style="flex:1;min-width:0;">
                        <div class="fg-title">字体预览室</div>
                        <div class="fg-sub"></div>
                    </div>
                    <button type="button" class="fg-x" data-act="close" aria-label="关闭">×</button>
                </div>
                <div class="fg-tools">
                    <input type="text" class="fg-input fg-sample-input" maxlength="60" placeholder="输入你想试的字（留空用默认示例）" value="${esc(st.sample === DEFAULT_SAMPLE ? '' : st.sample)}">
                    <input type="text" class="fg-input fg-search" placeholder="搜索字体名称…">
                    <div class="fg-restore-slot" style="display:none;align-items:center;justify-content:space-between;gap:8px;border-radius:10px;padding:6px 10px;font-size:11.5px;">
                        <span style="min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;">已换字体</span>
                        <button type="button" data-act="restore" style="border:0;background:none;font-size:11.5px;text-decoration:underline;text-underline-offset:3px;cursor:pointer;padding:2px 0;flex:none;">恢复原字体</button>
                    </div>
                </div>
                <div class="fg-scroll"></div>
            </div>`;
        document.body.appendChild(overlay);
        overlay.addEventListener('click', (e) => { if (e.target === overlay) closeRoom(); });
        renderList();
    }

    // ---------- 套用（与「自定义」「快捷字体」保持同一套数据） ----------
    function syncOtherUi() {
        const input = document.getElementById('customize-font-url');
        if (input) {
            const cur = curKey();
            const hit = presets().find(p => presetKey(p) === cur);
            input.value = hit && hit.isCustom ? '[本地字体] ' + hit.name : (cur.startsWith('CustomFont_') ? '[本地字体] 已应用' : cur);
        }
        const sel = document.getElementById('font-preset-select');
        if (sel) { const hit = presets().find(p => presetKey(p) === curKey()); sel.value = hit ? hit.name : ''; }
        if (typeof window.quickFontRefresh === 'function') { try { window.quickFontRefresh(); } catch (e) { } }
    }
    async function setFont(key, isCustom) {
        db.fontUrl = key || '';
        await saveData();
        applyGlobalFont(key || '', !!(key && isCustom));
        syncOtherUi();
    }
    async function applyIndex(i) {
        if (i === -1) {
            if (curKey() === '') { showToast('已经是默认字体'); return; }
            await setFont('', false);
            st.changed = true; refreshMarks();
            showToast('已恢复默认字体');
            return;
        }
        const p = presets()[i];
        if (!p) return;
        if (curKey() === presetKey(p)) { showToast('这个字体已经在使用中'); return; }
        await setFont(presetKey(p), p.isCustom);
        st.changed = true; refreshMarks();
        showToast(`已切换字体：${p.name}`);
    }
    async function restoreOrigin() {
        const k = st.origin || '';
        const hit = k ? presets().find(p => presetKey(p) === k) : null;
        await setFont(k, hit ? hit.isCustom : k.startsWith('CustomFont_'));
        st.changed = false; refreshMarks();
        showToast('已恢复为进入预览室前的字体');
    }

    // ---------- 事件 ----------
    function onClick(e) {
        const t = e.target;
        if (!t.closest) return;
        if (t.closest('.fg-open')) { openRoom(); return; }
        if (!overlay || !overlay.contains(t)) return;
        const act = t.closest('[data-act]');
        if (act) {
            if (act.dataset.act === 'close') closeRoom();
            else if (act.dataset.act === 'restore') restoreOrigin();
            return;
        }
        const card = t.closest('.fg-card');
        if (!card) return;
        const st2 = card.querySelector('.fg-state');
        if (st2 && st2.classList.contains('fail') && Number(card.dataset.i) !== -1) {   // 预览失败时点卡片 = 重试预览，不套用
            const p = presets()[Number(card.dataset.i)];
            if (p && !p.isCustom) {
                remote.delete(presetKey(p));
                card.dataset.queued = ''; card.dataset.retry = '1';
                setState(card, 'loading', '重试中…');          // 立刻有反应
                enqueue(card);
                return;
            }
        }
        applyIndex(Number(card.dataset.i));
    }
    function onKey(e) {
        if (e.key === 'Escape' && overlay) { closeRoom(); return; }
        if (e.key !== 'Enter' && e.key !== ' ') return;
        const t = e.target;
        if (overlay && overlay.contains(t) && t.classList && t.classList.contains('fg-card')) { e.preventDefault(); t.click(); }
    }
    let timer = null;
    function onInput(e) {
        const t = e.target;
        if (!overlay || !t.classList) return;
        if (t.classList.contains('fg-sample-input')) {
            st.sample = t.value.trim() || DEFAULT_SAMPLE;
            overlay.querySelectorAll('.fg-sample').forEach(el => { el.textContent = st.sample; });   // 只改文字，不重载字体
        } else if (t.classList.contains('fg-search')) {
            clearTimeout(timer);
            timer = setTimeout(() => { st.q = t.value; renderList(); }, 200);
        }
    }
    document.addEventListener('click', onClick);
    document.addEventListener('keydown', onKey);
    document.addEventListener('input', onInput);

    window.openFontGallery = openRoom;
})();
