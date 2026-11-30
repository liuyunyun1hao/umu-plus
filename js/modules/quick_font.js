// 快捷字体：聊天设置（私聊 / 群聊）里直接切换全局字体、调整全局字号。
// 和「自定义」页面共用同一套数据：db.fontPresets（字体预设）、db.fontUrl（当前字体）、db.fontSizeScale（字号倍数）。
// 这里改了，自定义页面里的字体、字号也会跟着变，反之亦然。
(function () {
    const MIN = 0.8, MAX = 1.5, STEP = 0.1;

    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const presets = () => (Array.isArray(db.fontPresets) ? db.fontPresets : []);
    const presetKey = (p) => (p.isCustom ? p.fontFamily : p.url) || '';
    const scale = () => Math.min(MAX, Math.max(MIN, Number(db.fontSizeScale) || 1));

    function currentPresetName() {
        const cur = db.fontUrl || '';
        if (!cur) return '';
        const hit = presets().find(p => presetKey(p) === cur);
        return hit ? hit.name : '__other__';
    }

    let open = false;   // 平时收起，点一下才展开；每次进入聊天设置都会重新收起

    function render(host) {
        if (!host) return;
        const sc = scale(), cur = currentPresetName();
        const opts = [`<option value="" ${cur === '' ? 'selected' : ''}>默认字体</option>`]
            .concat(presets().map(p => `<option value="${esc(p.name)}" ${cur === p.name ? 'selected' : ''}>${esc(p.name)}</option>`));
        if (cur === '__other__') opts.push('<option value="__other__" selected>自定义链接（未存为预设）</option>');
        const fontName = cur === '' ? '默认字体' : (cur === '__other__' ? '自定义链接' : cur);
        const btn = 'border:0;background:#eef1f3;color:#555;border-radius:50%;width:28px;height:28px;font-size:12px;flex:none;padding:0;cursor:pointer;';
        host.innerHTML = `
            <div class="qf-box" style="margin-top:12px;padding-top:4px;border-top:1px solid #eee;">
                <div class="qf-head" role="button" tabindex="0" aria-expanded="${open}" style="display:flex;align-items:center;gap:8px;padding:8px 0;cursor:pointer;-webkit-tap-highlight-color:transparent;">
                    <div style="font-size:14px;flex:none;">快捷字体</div>
                    <div class="qf-sum" data-font="${esc(fontName)}" style="flex:1;min-width:0;text-align:right;font-size:12px;color:#999;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${esc(fontName)} · ${sc.toFixed(1)}x</div>
                    <span style="flex:none;color:#bbb;font-size:18px;line-height:1;display:inline-block;transition:transform .2s ease;transform:rotate(${open ? 90 : 0}deg);">›</span>
                </div>
                <div class="qf-body" style="display:${open ? 'block' : 'none'};">
                    <div style="background:#f7f8f9;border-radius:12px;padding:12px;">
                        <div style="display:flex;align-items:center;justify-content:space-between;margin-bottom:6px;">
                            <span style="font-size:12px;color:#8a9496;">字体</span>
                            <button type="button" class="fg-open" style="border:0;background:none;color:var(--primary-color);font-size:12px;padding:2px 0;cursor:pointer;">字体预览室 ›</button>
                        </div>
                        <select class="qf-font" style="width:100%;box-sizing:border-box;padding:8px 10px;border-radius:9px;border:1px solid #e3e6e8;font-size:13px;background:#fff;color:#333;">${opts.join('')}</select>
                        ${presets().length ? '' : '<div style="font-size:11px;color:#b5bcbf;margin-top:6px;line-height:1.5;">还没有字体预设，先到「自定义」里保存一个，这里就能直接切换</div>'}

                        <div style="display:flex;align-items:center;justify-content:space-between;margin:14px 0 6px;">
                            <span style="font-size:12px;color:#8a9496;">字号</span>
                            <span class="qf-size-val" style="color:var(--primary-color);font-weight:600;font-size:13px;">${sc.toFixed(1)}x</span>
                        </div>
                        <div style="display:flex;align-items:center;gap:10px;">
                            <button type="button" class="qf-minus" style="${btn}">A−</button>
                            <input type="range" class="qf-size" min="${MIN}" max="${MAX}" step="${STEP}" value="${sc}" style="flex:1;min-width:0;accent-color:var(--primary-color);">
                            <button type="button" class="qf-plus" style="${btn}">A+</button>
                        </div>

                        <div class="qf-preview" style="margin-top:12px;padding:10px 12px;border-radius:10px;background:#fff;color:#444;font-family:var(--font-family);font-size:calc(14px * var(--app-font-scale));line-height:1.6;">今天也要好好说话 Aa 123</div>

                        <div style="display:flex;align-items:center;justify-content:space-between;margin-top:10px;">
                            <span style="font-size:11px;color:#b5bcbf;">与「自定义」共用，全局生效</span>
                            <button type="button" class="qf-reset" style="border:0;background:none;color:#8a9496;font-size:12px;padding:2px 0;cursor:pointer;text-decoration:underline;text-underline-offset:3px;">恢复默认</button>
                        </div>
                    </div>
                </div>
            </div>`;
    }

    function renderAll() {
        render(document.getElementById('quick-font-host-private'));
        render(document.getElementById('quick-font-host-group'));
    }

    // 其它位置（自定义页面）如果正开着，顺手同步它的控件
    function syncCustomizeUi() {
        const sc = scale();
        const slider = document.getElementById('font-size-slider');
        const val = document.getElementById('font-size-value');
        if (slider) slider.value = sc;
        if (val) val.textContent = sc.toFixed(1) + 'x';
        const input = document.getElementById('customize-font-url');
        if (input) {
            const cur = db.fontUrl || '';
            const hit = presets().find(p => presetKey(p) === cur);
            input.value = hit && hit.isCustom ? '[本地字体] ' + hit.name : (cur.startsWith('CustomFont_') ? '[本地字体] 已应用' : cur);
        }
        const sel = document.getElementById('font-preset-select');
        if (sel) { const n = currentPresetName(); sel.value = (n && n !== '__other__') ? n : ''; }
    }

    function setScaleUi(root, sc) {
        document.querySelectorAll('.qf-sum').forEach(el => { el.textContent = (el.dataset.font || '') + ' · ' + sc.toFixed(1) + 'x'; });
        document.querySelectorAll('.qf-size-val').forEach(el => { el.textContent = sc.toFixed(1) + 'x'; });
        document.querySelectorAll('.qf-size').forEach(el => { el.value = sc; });
    }

    async function commitScale(sc) {
        db.fontSizeScale = sc;
        await saveData();
        syncCustomizeUi();
    }

    async function applyFont(name) {
        if (name === '__other__') return;
        if (!name) {
            db.fontUrl = '';
            await saveData();
            applyGlobalFont('', false);
        } else {
            const p = presets().find(x => x.name === name);
            if (!p) { showToast('未找到该字体预设'); return; }
            if (p.isCustom) { db.fontUrl = p.fontFamily; await saveData(); applyGlobalFont(p.fontFamily, true); }
            else { db.fontUrl = p.url; await saveData(); applyGlobalFont(p.url, false); }
        }
        syncCustomizeUi();
        renderAll();
        showToast(name ? `已切换字体：${name}` : '已恢复默认字体');
    }

    function onInput(e) {
        if (!e.target.classList || !e.target.classList.contains('qf-size')) return;
        const sc = parseFloat(e.target.value);
        setScaleUi(null, sc);
        applyFontSize(sc);   // 实时预览
    }
    function onChange(e) {
        const t = e.target;
        if (!t.classList) return;
        if (t.classList.contains('qf-size')) commitScale(parseFloat(t.value));
        else if (t.classList.contains('qf-font')) applyFont(t.value);
    }
    function onClick(e) {
        const head = e.target.closest && e.target.closest('.qf-head');
        if (head) { open = !open; renderAll(); return; }
        const t = e.target.closest && e.target.closest('.qf-minus, .qf-plus, .qf-reset');
        if (!t) return;
        if (t.classList.contains('qf-reset')) {
            if (!confirm('恢复默认字体和默认字号（1.0x）吗？\n（字体预设不会被删除）')) return;
            applyFontSize(1.0);
            setScaleUi(null, 1.0);
            commitScale(1.0).then(() => applyFont(''));
            return;
        }
        const d = t.classList.contains('qf-plus') ? STEP : -STEP;
        const sc = Math.min(MAX, Math.max(MIN, Math.round((scale() + d) * 10) / 10));
        applyFontSize(sc);
        setScaleUi(null, sc);
        commitScale(sc);
    }

    document.addEventListener('input', onInput);
    document.addEventListener('change', onChange);
    document.addEventListener('click', onClick);

    // 每次载入聊天设置页时（重新）渲染
    ['loadSettingsToSidebar', 'loadGroupSettingsToSidebar'].forEach(name => {
        const orig = window[name];
        if (typeof orig !== 'function') return;
        window[name] = function () { const r = orig.apply(this, arguments); try { open = false; renderAll(); } catch (e) { console.warn(e); } return r; };
    });
    window.quickFontRefresh = renderAll;
})();
