// 更换应用图标：改的是网页的 apple-touch-icon / favicon / manifest 图标。
// 注意：iOS 是在「添加到主屏幕」那一刻把图标存下来的，已经在桌面的图标不会自动变，需要删掉后重新添加。
// 选择保存在本机 localStorage（图标属于“这台设备上的这个桌面图标”，不进备份）。
(function () {
    'use strict';
    const KEY = 'uwu_app_icon';
    // 内置图标。新增只需把图片放进 icons/ 并在这里加一行。
    const ICONS = [
        { id: 'default', name: 'UwU（原版）', src: 'https://i.postimg.cc/DZHdV88x/chan-135.png' },
        { id: 'umu-white', name: 'UmU 白', src: 'icons/umu-white.png' },
        { id: 'umu-cat-white', name: 'UmU 猫猫 白', src: 'icons/umu-cat-white.png' },
        { id: 'umu-black', name: 'UmU 黑', src: 'icons/umu-black.png' },
        { id: 'umu-cat-black', name: 'UmU 猫猫 黑', src: 'icons/umu-cat-black.png' },
        { id: 'umu-sky', name: 'UmU 云朵 蓝', src: 'icons/umu-sky.png' },
        { id: 'umu-star', name: 'UmU 星夜 紫', src: 'icons/umu-star.png' },
        { id: 'umu-bow', name: 'UmU 蝴蝶结 黑', src: 'icons/umu-bow.png' },
        { id: 'umu-jar', name: 'UmU 玻璃罐 绿', src: 'icons/umu-jar.png' }
    ];
    const find = id => ICONS.find(i => i.id === id) || ICONS[0];
    const get = () => { try { return localStorage.getItem(KEY) || 'default'; } catch (e) { return 'default'; } };
    const set = v => { try { localStorage.setItem(KEY, v); } catch (e) { } };
    const abs = u => { try { return new URL(u, location.href).href; } catch (e) { return u; } };

    function setLink(rel, href, extra) {
        let el = document.querySelector(`link[rel="${rel}"]`);
        if (!el) { el = document.createElement('link'); el.rel = rel; document.head.appendChild(el); }
        el.href = href;
        if (extra) Object.keys(extra).forEach(k => el.setAttribute(k, extra[k]));
    }
    let blobUrl = null;
    function apply(id) {
        const ic = find(id), src = abs(ic.src);
        setLink('apple-touch-icon', src);
        setLink('icon', src);
        // 默认图标沿用原来的 manifest.json；换了图标就生成一份带新图标的 manifest（安卓安装时用）
        const mf = document.querySelector('link[rel="manifest"]');
        if (!mf) return;
        if (!mf.dataset.orig) mf.dataset.orig = mf.getAttribute('href');
        if (blobUrl) { try { URL.revokeObjectURL(blobUrl); } catch (e) { } blobUrl = null; }
        if (ic.id === 'default') { mf.setAttribute('href', mf.dataset.orig); return; }
        const base = new URL('.', location.href).href;
        const manifest = {
            name: 'UwU', short_name: 'UwU', start_url: base, scope: base, display: 'fullscreen', orientation: 'portrait',
            background_color: '#ffffff', theme_color: '#ffffff', description: '一个有趣的网页应用',
            icons: ['144x144', '192x192', '512x512'].map(s => ({ src, sizes: s, type: 'image/png' }))
        };
        blobUrl = URL.createObjectURL(new Blob([JSON.stringify(manifest)], { type: 'application/manifest+json' }));
        mf.setAttribute('href', blobUrl);
    }
    // 页面一加载就套用上次的选择（iOS 添加到主屏幕时读的就是当时页面上的图标）
    try { if (get() !== 'default') apply(get()); } catch (e) { }

    function css() {
        if (document.getElementById('app-icon-style')) return;
        const s = document.createElement('style'); s.id = 'app-icon-style';
        s.textContent = `
        #app-icon-modal .ai-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px 10px;margin-top:12px;}
        #app-icon-modal .ai-item{display:flex;flex-direction:column;align-items:center;cursor:pointer;gap:6px;font-size:12px;color:#666;}
        #app-icon-modal .ai-item img{width:68px;height:68px;border-radius:16px;object-fit:cover;box-shadow:0 2px 8px rgba(0,0,0,.12);border:2px solid transparent;box-sizing:border-box;}
        #app-icon-modal .ai-item.on img{border-color:var(--primary-color);}
        #app-icon-modal .ai-item.on span{color:var(--text-color,#333);font-weight:600;}
        #app-icon-modal .ai-tip{font-size:11.5px;color:#999;line-height:1.7;margin-top:14px;background:#f7f7f7;border-radius:10px;padding:8px 10px;}`;
        document.head.appendChild(s);
    }
    function render() {
        const m = document.getElementById('app-icon-modal'); if (!m) return;
        const cur = get();
        m.querySelector('.ai-grid').innerHTML = ICONS.map(i => `<div class="ai-item ${i.id === cur ? 'on' : ''}" data-id="${i.id}"><img src="${i.src}" alt=""><span>${i.name}${i.id === cur ? ' ✓' : ''}</span></div>`).join('');
    }
    window.openAppIconModal = function () {
        css();
        let m = document.getElementById('app-icon-modal');
        if (!m) {
            document.body.insertAdjacentHTML('beforeend', `<div id="app-icon-modal" class="modal-overlay"><div class="modal-window" style="max-height:84vh;overflow-y:auto;-webkit-overflow-scrolling:touch;">
                <h3 style="margin:0;">更换应用图标</h3>
                <div class="ai-grid"></div>
                <div class="ai-tip"><b>怎么让桌面图标变？（一定要在浏览器里选）</b><br>
                桌面上已经有的图标不会自动变，图标是在「添加到主屏幕」的那一刻保存的；而且要在<b>浏览器</b>里选图标，在桌面旧图标里选没有用。步骤：<br>
                <b>1.</b> 先在桌面旧的 UwU 里，到「存储」导出备份。<br>
                <b>2.</b> 用手机浏览器打开 UmU 的网址，不要点桌面上的图标。<br>
                <b>3.</b> 在浏览器里进入「自定义」→「更换应用图标」，选好想要的图标。<br>
                <b>4.</b> 选好后，iPhone 点底部「分享」→「添加到主屏幕」；安卓点浏览器菜单→「添加到主屏幕」或「安装应用」。<br>
                <b>5.</b> 打开桌面上新添加的 UwU，在「存储」里导入第 1 步的备份。<br>
                <b>6.</b> 确认数据都在了，再删掉旧的图标。<br>
                新旧两个是各自独立的，数据不会自动同步，所以一定要先备份、导入确认没问题后再删旧的。</div>
                <div class="ai-tip" style="background:#fff3f0;color:#c0392b;margin-top:12px;"><b>⚠ 删除桌面图标前，请先导出备份！</b><br>iPhone 上删除桌面的 UwU，会把里面的聊天等数据一起清掉；用备份文件导入才能恢复。</div>
                <div style="text-align:center;margin-top:12px;"><button class="btn btn-neutral" id="app-icon-close" style="padding:6px 22px;">关闭</button></div>
            </div></div>`);
            m = document.getElementById('app-icon-modal');
            m.addEventListener('click', e => {
                if (e.target === m || e.target.closest('#app-icon-close')) { m.classList.remove('visible'); return; }
                const it = e.target.closest('.ai-item'); if (!it) return;
                set(it.dataset.id); apply(it.dataset.id); render();
                if (typeof showToast === 'function') showToast('已选好。接着在浏览器里点「添加到主屏幕」，桌面图标才会变');
            });
        }
        render();
        m.classList.add('visible');
    };
})();
