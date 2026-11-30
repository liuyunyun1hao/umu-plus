// --- 陪伴：让角色知道我的到家 / 充电 / 电量 / App 打开关闭 / 屏幕使用时间 (js/modules/phone_status.js) ---
// 数据来自 iOS 捷径 → 独立的 phone-status Worker → 这里读取。
// 全局：db.phoneStatus = { url, token, apps: [名字...] }；每个角色：chat.phoneStatus = { enabled, share, mode, triggers, ... }
(function () {
    'use strict';
    const $ = (id) => document.getElementById(id);
    const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const toast = (m) => { try { showToast(m); } catch (e) { } };
    const CACHE_KEY = 'uwu_ps_cache';
    const WORKER_CODE = "// 手机状态同步 Worker —— 独立于 UWU 原本的后台，只做一件事：\n// iOS 捷径把「到家 / 充电 / 电量 / 打开或关闭某个 App / 屏幕使用时间 / 正在听的歌」发过来，UWU 再来读。\n//\n// 绑定：\n//   KV 命名空间  STATUS   （存状态）\n//   环境变量/密钥 TOKEN    （自己设一个长随机字符串，捷径和 UWU 都用它）\n\nconst VERSION = 2;\nconst MAX_EVENTS = 60;\nconst STALE_OPEN_MS = 3 * 3600 * 1000;     // 打开后 3 小时都没收到关闭，不再算「正在使用」\nconst MAX_SCREEN_CHARS = 3000;\n\nconst CORS = {\n    'Access-Control-Allow-Origin': '*',\n    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',\n    'Access-Control-Allow-Headers': 'Content-Type, Authorization'\n};\nconst json = (obj, status = 200) => new Response(JSON.stringify(obj), { status, headers: { ...CORS, 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });\n\nfunction emptyState() {\n    return { seq: 0, home: null, homeSince: null, charging: null, chargingSince: null, battery: null, batteryAt: null, song: null, screen: null, apps: {}, events: [], updated: 0 };\n}\nfunction eq(a, b) {\n    if (a.length !== b.length) return false;\n    let r = 0;\n    for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);\n    return r === 0;\n}\nfunction authed(request, url, env) {\n    const token = String(env.TOKEN || '');\n    if (!token) return false;\n    const h = request.headers.get('Authorization') || '';\n    const got = h.startsWith('Bearer ') ? h.slice(7) : (url.searchParams.get('k') || '');\n    return !!got && eq(got, token);\n}\n\nconst TYPE_ALIAS = {\n    home: 'home', arrive: 'home', away: 'away', leave: 'away',\n    charge_on: 'charge_on', charging: 'charge_on', charge_off: 'charge_off', unplug: 'charge_off',\n    battery: 'battery', bat: 'battery', sync: 'battery',\n    app_open: 'app_open', open: 'app_open', app_close: 'app_close', close: 'app_close',\n    song: 'song', music: 'song',\n    screen: 'screen', screentime: 'screen', usage: 'screen'\n};\n\n// 捷径里的「是 / 否」「true / false」「1 / 0」都认\nfunction parseBool(v) {\n    if (v === undefined || v === null) return null;\n    const s = String(v).trim().toLowerCase();\n    if (!s) return null;\n    if (/^(1|true|yes|y|on|是|对|開|开|充电|充电中|正在充电|charging)$/.test(s)) return true;\n    if (/^(0|false|no|n|off|否|不|关|關|没有|没在充电|未充电|not charging)$/.test(s)) return false;\n    return null;\n}\n\nfunction pushEvent(st, type, ts, extra, replaceSameType) {\n    st.seq += 1;\n    const ev = { id: st.seq, t: ts, type, ...(extra || {}) };\n    if (replaceSameType) st.events = st.events.filter(e => e.type !== type);   // 电量只留最新一条，别把别的事件挤出去\n    st.events.push(ev);\n    if (st.events.length > MAX_EVENTS) st.events = st.events.slice(-MAX_EVENTS);\n}\n\n// 返回 true = 状态变了，需要记一条事件；'silent' = 只更新状态、不记事件；false = 什么都没变\nfunction applyEvent(st, type, app, ts, extra) {\n    if (type === 'home') { if (st.home === true) return false; st.home = true; st.homeSince = ts; return true; }\n    if (type === 'away') { if (st.home === false) return false; st.home = false; st.homeSince = ts; return true; }\n    if (type === 'charge_on') { if (st.charging === true) return false; st.charging = true; st.chargingSince = ts; return true; }\n    if (type === 'charge_off') { if (st.charging === false) return false; st.charging = false; st.chargingSince = ts; return true; }\n    if (type === 'song') {\n        const name = extra && extra.name;\n        if (!name) return false;\n        const artist = (extra && extra.artist) || '';\n        if (st.song && st.song.name === name && st.song.artist === artist && ts - st.song.at < 5 * 60000) return false;   // 同一首歌短时间内重复发，不记\n        st.song = { name, artist, at: ts };\n        return true;\n    }\n    if (type === 'app_open') {\n        if (!app) return false;\n        const a = st.apps[app] || {};\n        if (a.openSince && ts - a.openSince < STALE_OPEN_MS) return false;   // 重复的「打开」，保留最早的\n        a.openSince = ts; st.apps[app] = a;\n        return true;\n    }\n    if (type === 'app_close') {\n        if (!app) return false;\n        const a = st.apps[app];\n        if (a && a.openSince) { a.openSince = null; a.lastClose = ts; return true; }\n        st.apps[app] = { openSince: null, lastClose: ts };\n        return 'silent';   // 没收到过「打开」：只记下关闭时间，不产生事件\n    }\n    return false;\n}\n\nfunction publicState(st, now) {\n    const apps = {};\n    Object.keys(st.apps || {}).forEach(name => {\n        const a = st.apps[name] || {};\n        const running = !!(a.openSince && now - a.openSince < STALE_OPEN_MS);\n        apps[name] = { running, since: running ? a.openSince : null, lastClose: a.lastClose || null };\n    });\n    return {\n        ver: VERSION, now,\n        home: st.home, homeSince: st.homeSince,\n        charging: st.charging, chargingSince: st.chargingSince,\n        battery: st.battery, batteryAt: st.batteryAt,\n        song: st.song || null, screen: st.screen || null,\n        apps, events: st.events, seq: st.seq, updated: st.updated\n    };\n}\n\nexport default {\n    async fetch(request, env) {\n        if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });\n        const url = new URL(request.url);\n        if (!env.STATUS) return json({ ok: false, error: '没有绑定 KV：STATUS' }, 500);\n        if (url.pathname === '/' || url.pathname === '/ping') return json({ ok: true, service: 'phone-status', ver: VERSION });\n        if (!authed(request, url, env)) return json({ ok: false, error: '密钥不对' }, 401);\n\n        const now = Date.now();\n        let st = null;\n        try { st = await env.STATUS.get('state', 'json'); } catch (e) { st = null; }\n        if (!st || typeof st !== 'object') st = emptyState();\n        if (!st.apps || typeof st.apps !== 'object') st.apps = {};\n        if (!Array.isArray(st.events)) st.events = [];\n\n        if (url.pathname === '/state') return json({ ok: true, ...publicState(st, now) });\n\n        if (url.pathname === '/e' || url.pathname === '/event') {\n            let p = Object.fromEntries(url.searchParams.entries());\n            if (request.method === 'POST') {\n                try { const b = await request.json(); if (b && typeof b === 'object') p = { ...p, ...b }; } catch (e) { }\n            }\n            const type = TYPE_ALIAS[String(p.t || p.type || '').toLowerCase()];\n            if (!type) return json({ ok: false, error: '不认识的事件类型 t' }, 400);\n            const tsIn = Number(p.ts);\n            const ts = tsIn > 1e12 && tsIn <= now + 60000 ? tsIn : now;\n            const save = async () => {\n                st.updated = now;\n                delete st.days;   // 旧版的 App 时长统计，已经不用了\n                await env.STATUS.put('state', JSON.stringify(st));\n            };\n\n            // 屏幕使用时间：整份覆盖，只保留最新的一份原文，由 UWU 去解析\n            if (type === 'screen') {\n                let raw = p.d !== undefined ? p.d : (p.data !== undefined ? p.data : p.text);\n                if (Array.isArray(raw)) raw = raw.join('\\n');\n                raw = String(raw === undefined || raw === null ? '' : raw).replace(/\\r/g, '').trim().slice(0, MAX_SCREEN_CHARS);\n                if (!raw) return json({ ok: false, error: '没有收到屏幕使用时间数据（d=）' }, 400);\n                st.screen = { at: ts, raw };\n                await save();\n                return json({ ok: true });\n            }\n\n            // 电量：v= 电量，c= 是否正在充电（可选）。任何时候送都行，越勤越新\n            if (type === 'battery') {\n                const rawV = p.v !== undefined ? p.v : p.value;\n                const n = Math.round(Number(String(rawV === undefined || rawV === null ? '' : rawV).replace('%', '')));\n                const hasLevel = rawV !== undefined && rawV !== '' && n >= 0 && n <= 100;\n                const chg = parseBool(p.c !== undefined ? p.c : (p.chg !== undefined ? p.chg : p.charging));\n                if (!hasLevel && chg === null) return json({ ok: false, error: '没有收到有效的电量（v=）' }, 400);\n                if (hasLevel) {\n                    const prev = st.battery;\n                    st.batteryAt = ts;\n                    if (prev !== n) {\n                        st.battery = n;\n                        const extra = { value: n };\n                        if (typeof prev === 'number') extra.prev = prev;\n                        pushEvent(st, 'battery', ts, extra, true);\n                    }\n                }\n                if (chg !== null && st.charging !== chg) {\n                    st.charging = chg; st.chargingSince = ts;\n                    pushEvent(st, chg ? 'charge_on' : 'charge_off', ts);\n                }\n                await save();\n                return json({ ok: true, seq: st.seq });\n            }\n\n            const app = String(p.a || p.app || '').trim().slice(0, 40);\n            const name = String(p.n || p.name || '').trim().slice(0, 80);\n            const artist = String(p.ar || p.artist || '').trim().slice(0, 60);\n            const changed = applyEvent(st, type, app, ts, { name, artist });\n            if (changed === 'silent') { await save(); return json({ ok: true, quiet: true }); }\n            if (!changed) return json({ ok: true, ignored: true });\n            const extra = {};\n            if (app) extra.app = app;\n            if (type === 'song') { extra.name = st.song.name; if (st.song.artist) extra.artist = st.song.artist; }\n            pushEvent(st, type, ts, extra);\n            await save();\n            return json({ ok: true, seq: st.seq });\n        }\n        return json({ ok: false, error: '没有这个路径' }, 404);\n    }\n};\n";
    const TUTORIAL = `<details class="ps-d"><summary>先看这里：整体流程</summary><div class="ps-dbody">
<p><b>提醒：这个功能只有 iOS（iPhone）用户可以使用。</b></p>
<p>一共四大步，照顺序做：</p>
<ol><li>在 Cloudflare 建一个新的 Worker（收资料的小信箱）</li><li>在这个面板填好连线</li><li>在 iPhone「快捷指令」里建自动化，把状态送给信箱</li><li>回到这里，给角色打开开关、选好反应方式</li></ol>
<p>大约 30～40 分钟。建议先只做一条（比如「打开抖音」），确认通了再加别的。繁体界面的叫法我在括号里一起写了。</p>
</div></details>

<details class="ps-d"><summary>第一步：Cloudflare 建 Worker</summary><div class="ps-dbody">
<p>这是一个<b>全新的</b> Worker，和 UWU 原本的后台完全分开，不要动旧的。</p>
<h5>1. 先想好密钥（TOKEN）</h5>
<ul><li>TOKEN 是你的专属密码，快捷指令和 UWU 都要用它。</li><li>至少 32 位，<b>只用英文字母和数字</b>，不要用 &amp; # ? = % + 或空格，否则放进链接会出错。</li><li>先记在备忘录里，后面要用。</li></ul>
<h5>2. 建 Worker</h5>
<ol><li>浏览器打开 dash.cloudflare.com 并登录。</li><li>左侧找「Workers 和 Pages」→ 点「创建」→「创建 Worker」。</li><li>名称填 phone-status（不要和旧的重复），点「部署」。这一步部署的是示例代码，没关系。</li><li>部署后点「编辑代码」，把里面原有代码<b>全部删掉</b>。</li><li>回到本页「连接」区，点「复制 Worker 代码」，到 Cloudflare 的编辑器里粘贴。</li><li>点右上角「部署」。</li></ol>
<h5>3. 建 KV（存状态的地方）</h5>
<ol><li>左侧「存储和数据库」→「KV」→「创建命名空间」。</li><li>名称填 phone-status-kv，创建。</li></ol>
<h5>4. 把 KV 绑到 Worker</h5>
<ol><li>进入你的 phone-status Worker 页面，点上方分页里的「Settings（设置）」。</li><li>往下滑到「Bindings（绑定）」区块，点右边的「Add binding（添加绑定）」。</li><li>类型选「KV namespace（KV 命名空间）」。</li><li>「Variable name（变量名称）」<b>必须填 STATUS</b>（全大写，一个字都不能错）。</li><li>「KV namespace」下拉选刚才建的 phone-status-kv，然后点保存并部署。</li><li>绑好后，Bindings 列表里会多一行：Type 是 KV namespace，Name 是 STATUS，Value 是 phone-status-kv。看到这一行就对了。</li></ol>
<h5>5. 设 TOKEN</h5>
<ol><li>还是在「Settings（设置）」分页，找到「Variables and Secrets（变量和机密）」区块，点「Add（添加）」，会弹出「Add environment variable」窗口。</li><li>「Select environment」保持勾选「Production」（Previews 不用勾）。</li><li>「Key」填 TOKEN（全大写）。</li><li>「Value」填你准备好的那串密钥。</li><li>把右边的「Secret」<b>勾上</b>（这样值会被加密，不会被别人看到）。</li><li>点右下角「Add variable and deploy」。</li><li>完成后列表里会多一行：Type 是 Secret，Name 是 TOKEN，Value 显示 Value encrypted（已加密，看不到是正常的）。</li></ol>
<h5>6. 找到地址并测试</h5>
<ol><li>Worker 页面上能看到形如 https://phone-status.你的账号.workers.dev 的地址，复制下来。</li><li>用 Safari 打开「你的地址/ping」，看到 {"ok":true,"service":"phone-status"} 就说明 Worker 正常。</li><li>再打开「你的地址/state?k=你的TOKEN」：
<ul><li>看到 {"ok":true,...}：成功。</li><li>提示「密钥不对」：TOKEN 打错了。</li><li>提示「没有绑定 KV：STATUS」：回到第 4 步检查变量名，绑完要重新部署。</li></ul></li></ol>
</div></details>

<details class="ps-d"><summary>第二步：在这个面板填连线</summary><div class="ps-dbody">
<ol><li>上面「连接」区，第一格填 Worker 地址（只到 .workers.dev，不要加后面的路径和斜线）。</li><li>第二格填 TOKEN。</li><li>点「检测连接」，出现绿色「已连接」就成功了。</li><li>「要追踪的 App」里输入 App 名字（例如 抖音），点「添加」。名字是你自己定的，下面生成的链接会自动带上它，直接复制就不会错。</li></ol>
</div></details>

<details class="ps-d"><summary>第三步：iPhone 快捷指令建自动化</summary><div class="ps-dbody">
<p>第一次运行时，系统可能问你是否允许连接 workers.dev，选「始终允许」。</p>
<p><b>小技巧：</b>建每条之前，先把链接粘到 Safari 打开，看到 {"ok":true,...} 说明链接是对的，再去建自动化。</p>

<h5>A. 在家 / 不在家（推荐用家里的 Wi-Fi）</h5>
<p>连上家里 Wi-Fi 就是到家，断开就是离开。比定位更快更准，室内也不会失灵，还不用给快捷指令定位权限。</p>
<ol><li>建自动化，触发条件选列表里的「Wi-Fi」。</li><li>点「选取」，选你家的 Wi-Fi 名称。</li><li>如果页面里有「加入」和「离开」两个选项，建两条：勾「加入」的那条用「到家」链接，勾「离开」的那条用「离开家」链接。</li><li>如果只有「加入」没有「离开」，那离开家改用下面的定位方式。</li><li>家里的 Wi-Fi 有两个名称（例如 2.4G 和 5G）时，每个名称各建一条，用同一条链接就行，重复的会被自动忽略。</li></ol>
<p>注意：手机自己断线、路由器重启、你关掉 Wi-Fi，都会被当作「离开家」。可以在下面「提醒」页里给「离开家了」设一个延迟确认，避免短暂断线误报。</p>
<h5>B. 用定位（备用，也可以和 Wi-Fi 一起当双保险）</h5>
<ul><li>到家：触发条件选「到达」（繁体：抵達），点「位置」选你家地址或「当前位置」，半径保持默认，时间选「任何时间」，链接用「到家」那条。</li><li>离开家：触发条件选「离开」（繁体：離開），其余同上，链接用「离开家」那条。</li></ul>
<p>定位要在 设置 → 隐私与安全性 → 定位服务 里开着，并建议开启「精确位置」。同一个状态重复送也没关系，会被自动忽略。</p>
<h5>C. 电量和充电状态（做一条「同步电量」，再让很多自动化去运行它）</h5>
<p>先说清楚：iOS 不允许 UWU 随时去问手机电量，只能<b>手机主动把电量送过来</b>，所以送得越勤，TA 看到的越新。做法是：先做一条「同步电量」快捷指令，再让多个自动化去运行它。</p>
<p><b>第一部分：建「同步电量」</b></p>
<ol>
<li>打开「快捷指令」App → 底部「快捷指令」页签（不是「自动化」）→ 右上角「＋」→ 点最上面的名字，改成「同步电量」。</li>
<li>新增动作：搜索「电池」，点<b>「获取电池状态」</b>（繁体：取得電池狀態）。动作里有一个蓝色的「电池电量」，先不用动。<b>注意：这个动作一次只能给一项</b>（电池电量 / 正在充电 / 已连接充电器），所以要加两个。</li>
<li>再新增<b>第二个「获取电池状态」</b>，这次<b>点动作里那个蓝色的「电池电量」</b>，在弹出的列表里改选<b>「已连接充电器」</b>（繁体界面叫「是否已連接充電器」；不要选「充电上限」那个）。这两个动作要排在前面，下一步的「获取 URL 内容」放在它们下面（顺序不对的话，长按动作标题拖动调整）。</li>
<li>再新增动作：「获取 URL 内容」，URL 粘贴本页「捷径链接」里<b>「电量 + 充电状态」</b>那条。链接最后是 <b>&amp;v=&amp;c=</b>，两个等号后面都是空的。</li>
<li>点 <b>v=</b> 后面，在键盘上方的变量栏选<b>第一个</b>「获取电池状态」的结果（电池电量）。</li>
<li>点 <b>c=</b> 后面，选<b>第二个</b>「获取电池状态」的结果（已连接充电器）。两个结果的名字可能都叫「电池状态」，分不清就点开那个变量，按「显示动作」看它来自哪一个动作；能改「变量名称」的话，分别改成「电量」「充电」会更清楚。</li>
<li>点右上角「完成」。先点 ▶ 试跑一次，回到本页点「检测连接」，「现在的状态」里应该出现「手机电量」和「充电」。</li>
</ol>
<p><b>第二部分：让「同步电量」自己跑</b></p>
<p>第一部分做好的快捷指令只是「待命」，不会自己跑。这一步是建「自动化」，让手机在指定的时间或情况下，自动运行一次「同步电量」。下面先完整做一条当例子，其他的只是换触发条件。</p>
<p><b>例子：每天 22:00 自动同步一次</b></p>
<ol>
<li>打开「快捷指令」App，点底部的「自动化」页签，点右上角「＋」，选「个人自动化」。</li>
<li>在列表里选「时间」，设成 22:00，重复选「每天」，点「下一步」。</li>
<li>点「新增动作」，搜索「运行快捷指令」（繁体：執行捷徑），点它。</li>
<li>点动作里蓝色的「快捷指令」几个字，在列表里选「同步电量」。</li>
<li>点「下一步」，在最后一页确认选的是<b>「立即运行」</b>（繁体：立即執行），不是「运行前询问」，并关闭「运行时通知」，然后点「完成」。</li>
</ol>
<p><b>想更及时，就照同样的步骤再多建几条，只有第 2 步的触发条件不一样。</b>不用全建，下面三种建好就够用了：</p>
<ul>
<li><b>时间</b>：再建几个时间点，例如 10:00、14:00、18:00，各建一条。</li>
<li><b>电池电量</b>：触发条件选「电池电量」，选「降到」，把滑块拉到 20%，点「下一步」。想更细可以再建 50%、80% 的。</li>
<li><b>充电器</b>：触发条件选「充电器」，选「已连接」；再建一条选「已断开」。这两条让 TA 马上知道你开始或停止充电。</li>
</ul>
<p>TA 看到的电量会标出是<b>多久前</b>的记录。太久没更新，TA 会说「现在多少不确定」，不会一直当成上次的低电量；记录之后你开始充电了，TA 也知道现在应该比那个数高。</p>
<h5>D. App 打开 / 关闭（以抖音为例，要建两条）</h5>
<ul><li>第一条：触发条件选「App」→ 选抖音 → 只勾「已打开」，链接用「打开『抖音』」。</li><li>第二条：触发条件选「App」→ 选抖音 → 只勾「已关闭」，链接用「关闭『抖音』」。</li><li>不能在同一条里同时勾「已打开」和「已关闭」，要分开建。</li></ul>
<p>TA 只知道这个 App <b>现在开着，还是已经退出了</b>（以及大概什么时候），不统计用了多久。想看用了多久，用下面的屏幕使用时间。某次「关闭」没送到的话，超过 3 小时就不再算「正在使用」。</p>
<h5>E. 屏幕使用时间（需要 iOS 26 以上）</h5>
<p>iOS 26 的快捷指令新增了「屏幕使用时间」里的<b>「获取 App 与网站数据」</b>，可以取到某段时间里每个 App 用了多久。我们做一条「同步屏幕使用时间」，把它送给 TA。动作的叫法以你手机上看到的为准。</p>
<ol>
<li>「快捷指令」页签 → 右上角「＋」→ 名字改成「同步屏幕使用时间」。</li>
<li>新增动作：直接搜索「获取 App 与网站数据」，点它。时间范围选<b>今天</b>，设备选这台 iPhone。</li>
<li>新增动作<b>「重复每一个项目」</b>（繁体：重複每一個項目），它会自动处理上一步的所有 App。接下来的动作都要放在它<b>里面</b>（缩进的那一块）。</li>
<li>在「重复」里面新增动作<b>「文本」</b>。<b>注意：</b>直接放「重复项目」的话，App 往往会变成空白，只剩网站的网址。所以要点开变量，分别取出来（每一项活动不是 App 就是网站，所以名称要放两个，空的那个不会显示）：
<ul>
<li>点文本的输入框，在键盘上方的变量栏点「重复项目」放进去，再<b>点一下这个蓝色的「重复项目」</b>，在弹出的窗口里选<b>「App」</b>。</li>
<li>紧挨着（中间不要加空格）再放一次「重复项目」，点它，选<b>「网站」</b>。</li>
<li>输入一个竖线 <b>|</b>（在键盘的数字符号页，再点「#+=」，里面有 |；中文键盘找不到就切到英文键盘）。</li>
<li>再放一次「重复项目」，点它，选<b>「持续时间」</b>。</li>
<li>最后文本里应该是：「重复项目 的App」「重复项目 的网站」|「重复项目 的持续时间」。</li>
</ul></li>
<li>在「重复」外面（「结束重复」下面）新增动作<b>「合并文本」</b>，合并对象选「重复结果」，分隔符选<b>「新行」</b>。</li>
<li>再新增动作「获取 URL 内容」，URL 粘贴「捷径链接」里<b>「屏幕使用时间」</b>那条（结尾是 <b>&amp;t=screen&amp;d=</b>），<b>d= 后面保持空白，不要放变量</b>：多行文字放在网址里会被截断，只剩第一行。内容改用 POST 送：点动作里的「显示更多」→ 方法选 <b>POST</b> → 「请求主体」选 <b>JSON</b> → 点「新增字段」选<b>「文本」</b>，键填 <b>d</b>，值点一下选「已合并的文本」。</li>
<li>完成，点 ▶ 试跑，回到本页点「检测连接」，「现在的状态」里出现「今天屏幕使用时间：…」就通了。最后在「分享」页打开「用了多久」。想让 TA 每次同步后主动说一句，再到「提醒」页点亮「屏幕使用」。</li>
</ol>
<p><b>让它自己跑</b>：和 C 一样用「运行快捷指令」，触发条件建议选「时间」每天几个点（例如 12:00、18:00、22:30），也可以挂在「充电器已连接」上，或者设成敲背面手动同步。屏幕使用时间是越用越多的，TA 会看到「几点同步的」。</p>
<p>每个 App 的名字和时长之间用 | 隔开。如果「现在的状态」提示格式认不出来，会把收到的第一行原文显示出来，对照一下哪里和上面不一样。时长写成「1 小时 20 分钟」「1 hr 20 min」「1:20:00」都认，纯数字会当成秒。</p>
</div></details>

<details class="ps-d"><summary>第四步：给角色打开开关</summary><div class="ps-dbody">
<ol><li>在「连接」页打开「让 TA 陪着我」。</li><li>「分享」页只开你愿意让 TA 知道的，没开的 TA 完全看不到。</li><li>TA 一直知道你分享的内容，聊天时会自然参考。「提醒」页里勾选的情况一发生，TA 就会主动说一句：到家了、离开家了、开始或停止充电、电量低且没在充电。</li><li>「App」页里，每个追踪的 App 可以单独设置：打开时、关闭时，TA 要不要主动说一句。「两次 App 提醒至少隔」在下面选。</li><li>「分享」页里的「屏幕使用时间」默认是关的，要自己打开，做法见上面 E。</li><li>「两次 App 提醒至少隔」是同一个角色两次 App 提醒之间至少隔多久，你反复进出 App 也不会被连着说。到家、充电这类提醒之间，另外固定至少隔 10 分钟。</li><li>「离开家了」打开后可以设「离开多久后才算」，默认 5 分钟：离开家里 Wi-Fi 后过了这么久还没回来，TA 才会问，避免 Wi-Fi 短暂断线误报。</li><li>「免打扰时段」打开后，这段时间里 TA 不会主动说话，支持跨午夜，例如 01:00 至 07:00。</li></ol>
<p>怎么确认通了：先运行一次「同步电量」，或打开一下追踪的 App，回到本页点「检测连接」，「现在的状态」里出现对应内容就成功了。</p>
</div></details>

<details class="ps-d"><summary>第五步（可选）：听歌和天气</summary><div class="ps-dbody">
<p><b>天气（最简单）</b><br>不用快捷指令。在本页「所在城市」填你的城市名，点「查找并设置」，显示「已设置」就行。然后在角色里打开「天气和气温」。TA 聊天时就知道当地天气；再勾选「天气变化」，下雨或明显升降温时 TA 会主动说一句，每天最多一次。</p>
<p><b>听歌：先说清楚</b><br>iOS 没法在后台自动知道你换了歌，所以这里不做自动同步，改成<b>你想让 TA 知道时，手动分享一次</b>：切了一首歌，敲两下手机背面，TA 马上接话，你们就能聊这首歌。<br><b>只能读取 Apple 自带「音乐」App 里正在播放的歌</b>，网易云、QQ 音乐、Spotify 读不到歌名（这些 App 只能用前面的「打开 / 关闭」知道你是不是正在用）。</p>
<p><b>第一部分：建一条快捷指令（5 个动作）</b></p>
<ol>
<li><b>新建快捷指令</b>。打开「快捷指令」（繁体：捷徑）App → 底部「快捷指令」页签 → 右上角「＋」。点最上面的名字，改成「分享歌曲」。</li>
<li><b>动作 1：等待 2 秒</b>。点「新增动作」，搜索「等待」，点<b>「等待」</b>，把秒数改成 2。这是因为刚切歌时，手机有时还没更新「目前的歌曲」，不等一下会读到上一首。</li>
<li><b>动作 2：取得目前的歌曲</b>。点「新增动作」，搜索框输入「目前的歌曲」，点<b>「取得目前的歌曲」</b>（简体：获取当前播放的歌曲）。它是紫红色音乐图标。</li>
<li><b>动作 3：取得标题</b>。搜索「音乐详细信息」，点<b>「取得音乐详细信息」</b>。它会自动变成「从 目前的歌曲 取得 标题」，默认就是标题，不用改。</li>
<li><b>动作 4：取得艺人</b>。再加一次同样的「取得音乐详细信息」。这次点最后那个蓝色的「标题」，在弹出的列表里选<b>「艺人」</b>。现在你有两个音乐动作：一个取标题，一个取艺人。</li>
<li><b>动作 5：取得 URL 内容</b>。搜索「URL」，点<b>「取得 URL 內容」</b>（绿色图标）。
<ul>
<li>动作里的「URL」栏一开始是空的。点一下这一栏，把本页底部「捷径链接」里<b>「听歌」</b>那条的链接粘贴进去（先在那边点「复制」）。网址结尾应该是 <b>&amp;t=song</b>。</li>
<li>点「显示更多」，把「方式」从 GET 改成 <b>POST</b>。</li>
<li>注意：这个动作里有一行叫「标题」，它是网络请求的「标头」，跟歌名没关系，<b>不用管它</b>。</li>
<li>改成 POST 后会多出一行<b>「要求内文」</b>（不同系统可能叫「请求正文」），点它，选 <b>JSON</b>。</li>
<li>点「加入新栏位」，选「文字」。左边的「键」输入 <b>n</b>，右边的「值」点一下，键盘上方会出现一排变量，选<b>「标题」</b>（带红色音乐图标那个，来自动作 3）。</li>
<li>再点一次「加入新栏位」，选「文字」。「键」输入 <b>ar</b>，「值」点一下，选<b>「艺人」</b>（来自动作 4）。</li>
<li>如果键盘上方的变量列表里找不到，点「变量…」进去，在列表里找。</li>
</ul></li>
<li><b>完成</b>。点右上角「完成」。可以先在「音乐」App 里放一首歌，再回来点这条快捷指令右下角的 ▶ 试跑一次。</li>
</ol>
<p><b>第二部分：给它一个顺手的按法（选一个就行）</b><br>第一部分只是做好了一条「待命」的快捷指令，它自己不会跑。这一部分是决定你怎么叫它跑：不设的话，每次都得打开快捷指令 App 点它一下。轻点背面就是「敲两下手机背面，它就跑一次」。<br><b>重要：</b>下面这些列表里只会出现在「快捷指令」页签里新建的快捷指令。你在「自动化」页签里建的（例如「打开音乐时」）是自动化，不会出现在这些列表里。如果找不到「分享歌曲」，多半是它建在「自动化」里了，要到「快捷指令」页签重新建一条。</p>
<ul>
<li><b>轻点背面</b>（推荐）：设置 → 辅助功能（繁体：輔助使用）→ 触控 → 轻点背面（繁体：背面輕點）→ 选「轻点两下」→ 在最下面的「快捷指令」里选「分享歌曲」。以后切了歌，敲两下手机背面就发送。</li>
<li><b>操作按钮</b>（机型有的话）：设置 → 操作按钮 → 选「快捷指令」→ 选「分享歌曲」。</li>
<li><b>控制中心</b>：长按控制中心空白处 → 添加控制项目 → 选「快捷指令」里的「分享歌曲」。</li>
<li><b>主画面图标</b>：快捷指令里长按这条 → 分享 → 加到主画面。</li>
</ul>
<p><b>怎么用</b>：在「音乐」App 里切歌，然后敲两下背面。UWU 开着或在前台时，TA 马上就会接话。要在角色里打开「正在听的歌」和「分享歌曲时马上回应」。</p>
<p><b>怎么确认成功</b>：触发后回到本页点「检测连接」，「现在的状态」里出现「最近一次听的歌：《…》」就通了。没出现的话，在快捷指令里点 ▶ 手动跑一次，看哪个动作报错。</p>
<p>用 POST 的原因：中文歌名和特殊符号放在网址里容易坏掉，放在正文里就没问题。如果只想先测通，可以先只做 n（标题），艺人以后再补。</p>
</div></details>

<details class="ps-d"><summary>TA 是怎么知道的 / 隐私</summary><div class="ps-dbody">
<ul><li>每次 TA 回复你之前，UWU 会先快速同步一次（最多等 2.5 秒），所以看到的是最新的。</li><li>同步内容只含你勾选分享的项目，并且提示 TA 自然参考、不要逐条播报，也不要每次都提。</li><li>提醒只在 UWU 开着或回到前台时才会检查。UWU 在 iOS 上完全关掉时，TA 不会自己发话。重新打开时，只对 30 分钟内的变化做反应</li><li>同时有好几件事，只挑最新的一件说。</li><li>Worker 只存简短状态，没有坐标，也没有聊天内容。「到家」只是一个标签。屏幕使用时间会把各 App 的名字和时长送到你自己的 Worker，只有你在角色里打开「屏幕使用时间」分享，TA 才看得到。</li><li>没有 TOKEN 的请求一律被拒绝。链接里含有 TOKEN，别截图分享。万一泄漏，到 Cloudflare 改掉 TOKEN，再回这里重填，并重新复制链接更新快捷指令。</li><li>连线设置会跟着 UWU 备份走，分享备份文件给别人前请自己留意。</li></ul>
</div></details>

<details class="ps-d"><summary>常见问题</summary><div class="ps-dbody">
<p><b>检测连接提示「密钥不对」</b><br>TOKEN 打错或带了空格。到 Cloudflare 看 TOKEN 的值，在这里重新粘贴。</p>
<p><b>提示「没有绑定 KV：STATUS」</b><br>KV 绑定的变量名必须是 STATUS，大小写一致，并且绑完要重新部署。</p>
<p><b>提示连接超时</b><br>先在 Safari 开「你的地址/ping」看通不通。地址别多加路径。</p>
<p><b>已连上，但现在的状态是空的</b><br>还没有快捷指令成功送出事件。先在 Safari 粘一条链接打开一次，再回来点「检测连接」。能出现的话，问题就在那条自动化上。</p>
<p><b>自动化没反应</b><br>确认是「立即运行」、自动化是开启的。低电量模式和某些专注模式可能让它延迟或跳过。到达/离开依赖定位，GPS 不稳时会晚几分钟。</p>
<p><b>App 一直显示「正在用」，或者没显示退出</b><br>「打开」「关闭」两条都要有。多开、后台播放这类情况，系统的已打开/已关闭不一定准；某次「关闭」没送到，超过 3 小时就不再算「正在用」。</p>
<p><b>电量不是最新的</b><br>手机只能主动送，UWU 没法随时去问。多建几条触发（见 C），或者手动跑一次「同步电量」。TA 会按「多久前的记录」来判断，不会一直当成上次的值。</p>
<p><b>状态栏提示「Worker 是旧版本」</b><br>屏幕使用时间和电量同步需要新版 Worker。点「复制 Worker 代码」，到 Cloudflare 的 Worker 里把旧代码<b>全部替换</b>，点「部署」。KV 和 TOKEN 都不用动。</p>
<p><b>屏幕使用时间「格式认不出来」</b><br>「现在的状态」里会显示收到的第一行原文。名字和时长之间要有 |；时长写成「1 小时 20 分钟」「1 hr 20 min」「1:20:00」这类都行，纯数字会当成秒。</p>
<p><b>免费额度够吗</b><br>每个事件写入 KV 一次，免费额度每天 1000 次，日常几十到两百次，足够。</p>
</div></details>
`;
    const POLL_MS = 20000;
    const FRESH_EVENT_MS = 30 * 60000;   // 太久以前的变化不再主动提起

    let state = null, fetchedAt = 0, lastError = '', pulling = null, editingId = null;
    const foldOpen = new Set();   // 面板里折叠区的展开状态（重画面板时保留；每次打开面板重新收起）
    try { const c = JSON.parse(localStorage.getItem(CACHE_KEY) || 'null'); if (c && c.state) { state = c.state; fetchedAt = c.at || 0; } } catch (e) { }

    // ============ 配置 ============
    function g() {
        if (!db.phoneStatus || typeof db.phoneStatus !== 'object') db.phoneStatus = {};
        const x = db.phoneStatus;
        if (typeof x.url !== 'string') x.url = '';
        if (typeof x.token !== 'string') x.token = '';
        if (!Array.isArray(x.apps)) x.apps = [];
        if (typeof x.city !== 'string') x.city = '';
        return x;
    }
    const MIN_GAP = 10 * 60000;   // 任何两次主动之间至少隔 10 分钟
    function cfgOf(chat) {
        if (!chat.phoneStatus || typeof chat.phoneStatus !== 'object') chat.phoneStatus = {};
        const c = chat.phoneStatus;
        if (typeof c.enabled !== 'boolean') c.enabled = false;
        c.share = Object.assign({ home: true, charge: true, battery: true, apps: true, music: true, weather: true, screen: false }, c.share || {});
        if (!c.remind || typeof c.remind !== 'object') {
            // 旧版有「被动 / 主动」：被动 = 没有任何提醒；主动 = 按原来勾选的触发条件迁移
            if (c.mode === 'active' || c.mode === 'passive') {
                const act = c.mode === 'active', t = c.triggers || {};
                c.remind = { home: act && t.home !== false, away: act && !!t.away, chargeOn: act && !!t.charge, chargeOff: false, low: act && t.low !== false };
            } else c.remind = {};
        }
        c.remind = Object.assign({ home: true, away: false, chargeOn: false, chargeOff: false, low: true, song: true, weather: false, screen: false }, c.remind);
        if (!c.apps || typeof c.apps !== 'object') c.apps = {};
        c.quiet = Object.assign({ on: false, from: '01:00', to: '07:00' }, c.quiet || {});
        if (!(c.cooldown >= 0)) c.cooldown = 30;
        if (!(c.awayDelay >= 0)) c.awayDelay = 5;
        if (!(c.lowAt > 0)) c.lowAt = 20;
        if (!(c.appMin > 0)) c.appMin = 30;
        if (typeof c.bg !== 'boolean') c.bg = false;
        return c;
    }
    function appCfg(c, name) {
        if (!c.apps[name]) c.apps[name] = { open: false, close: false, long: false };
        return c.apps[name];
    }
    const toMin = (v) => { const a = String(v || '0:0').split(':'); return (parseInt(a[0], 10) || 0) * 60 + (parseInt(a[1], 10) || 0); };
    function inQuiet(c, d) {
        if (!c.quiet.on) return false;
        d = d || new Date();
        const m = d.getHours() * 60 + d.getMinutes(), f = toMin(c.quiet.from), t = toMin(c.quiet.to);
        if (f === t) return false;
        return f < t ? (m >= f && m < t) : (m >= f || m < t);
    }
    const canonApp = (n) => { const k = (n || '').toLowerCase(); return g().apps.find(a => a.toLowerCase() === k) || null; };
    const configured = () => { const x = g(); return !!(x.url && x.token); };
    const baseUrl = () => g().url.trim().replace(/\/+$/, '');
    const chatById = (id) => (db.characters || []).find(c => c.id === id);
    const enabledChats = () => (db.characters || []).filter(c => c.phoneStatus && c.phoneStatus.enabled);
    const save = async () => { try { await saveData(); } catch (e) { console.warn('[phone] save', e); } };

    // ============ 拉取 ============
    async function refresh(opts) {
        opts = opts || {};
        if (!configured()) return null;
        if (pulling) return pulling;
        const ctrl = new AbortController();
        const timer = setTimeout(() => ctrl.abort(), opts.timeout || 6000);
        pulling = (async () => {
            try {
                const res = await fetch(`${baseUrl()}/state`, { headers: { Authorization: `Bearer ${g().token.trim()}` }, signal: ctrl.signal, cache: 'no-store' });
                const data = await res.json().catch(() => ({}));
                if (!res.ok || !data.ok) throw new Error(data.error || `HTTP ${res.status}`);
                state = data; fetchedAt = Date.now(); lastError = '';
                try { localStorage.setItem(CACHE_KEY, JSON.stringify({ state, at: fetchedAt })); } catch (e) { }
                return state;
            } catch (e) {
                lastError = e && e.name === 'AbortError' ? '连接超时' : String((e && e.message) || e);
                return null;
            } finally { clearTimeout(timer); pulling = null; }
        })();
        return pulling;
    }

    // ============ 天气（UWU 直接查 Open-Meteo，不经过 Worker） ============
    const WX_KEY = 'uwu_ps_weather';
    const WX = { 0: '晴', 1: '大致晴朗', 2: '多云', 3: '阴天', 45: '有雾', 48: '有雾', 51: '小毛毛雨', 53: '毛毛雨', 55: '较大毛毛雨', 56: '冻毛毛雨', 57: '冻毛毛雨', 61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨', 71: '小雪', 73: '中雪', 75: '大雪', 77: '雪粒', 80: '阵雨', 81: '较强阵雨', 82: '强阵雨', 85: '阵雪', 86: '强阵雪', 95: '雷雨', 96: '雷雨伴冰雹', 99: '强雷雨伴冰雹' };
    let weather = null, wxFailAt = 0;
    try { const w = JSON.parse(localStorage.getItem(WX_KEY) || 'null'); if (w && w.at) weather = w; } catch (e) { }
    const hasCity = () => { const x = g(); return typeof x.lat === 'number' && typeof x.lon === 'number'; };
    async function fetchWeather(force) {
        if (!hasCity()) return null;
        const x = g(), key = `${x.lat},${x.lon}`;
        if (!force && weather && weather.key === key && Date.now() - weather.at < 30 * 60000) return weather;
        if (!force && wxFailAt && Date.now() - wxFailAt < 10 * 60000) return weather;   // 刚失败过（连不上天气服务），10 分钟内不再重试
        const ctrl = new AbortController(), timer = setTimeout(() => ctrl.abort(), 6000);
        try {
            const u = `https://api.open-meteo.com/v1/forecast?latitude=${x.lat}&longitude=${x.lon}&current=temperature_2m,apparent_temperature,weather_code,precipitation&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max&past_days=1&forecast_days=1&timezone=auto`;
            const res = await fetch(u, { signal: ctrl.signal });
            const d = await res.json();
            if (!res.ok || !d || !d.current || !d.daily || !d.daily.time) throw new Error('bad');
            const dl = d.daily, ti = dl.time.length - 1, yi = ti - 1;
            weather = {
                at: Date.now(), key, date: dl.time[ti],
                cur: { t: d.current.temperature_2m, feel: d.current.apparent_temperature, code: d.current.weather_code, rain: d.current.precipitation || 0 },
                today: { min: dl.temperature_2m_min[ti], max: dl.temperature_2m_max[ti], pop: dl.precipitation_probability_max ? dl.precipitation_probability_max[ti] : null },
                yMax: yi >= 0 ? dl.temperature_2m_max[yi] : null
            };
            try { localStorage.setItem(WX_KEY, JSON.stringify(weather)); } catch (e) { }
            wxFailAt = 0;
            return weather;
        } catch (e) { wxFailAt = Date.now(); return null; } finally { clearTimeout(timer); }
    }
    async function findCity(name) {
        const res = await fetch(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=1&language=zh`);
        const d = await res.json();
        const r0 = d && d.results && d.results[0];
        if (!r0) return null;
        return { city: r0.name, full: [r0.name, r0.admin1, r0.country].filter((v, i, a) => v && a.indexOf(v) === i).join('，'), lat: r0.latitude, lon: r0.longitude };
    }
    function weatherLine() {
        if (!weather || !hasCity() || Date.now() - weather.at > 3 * 3600000) return '';
        const w = weather, R = Math.round;
        let t = `天气（${g().city || '所在地'}）：${WX[w.cur.code] || '未知'}，${R(w.cur.t)}°C（体感 ${R(w.cur.feel)}°C）；今天 ${R(w.today.min)}~${R(w.today.max)}°C`;
        if (w.today.pop != null) t += `，降水概率 ${w.today.pop}%`;
        if (w.yMax != null) { const d = R(w.today.max - w.yMax); if (Math.abs(d) >= 4) t += `，最高温比昨天${d > 0 ? '高' : '低'} ${Math.abs(d)}°C`; }
        return t;
    }
    function weatherCand(c) {
        if (!weather || !hasCity() || !c.share.weather || !c.remind.weather) return null;
        if (c.weatherFired === weather.date || Date.now() - weather.at > 3600000) return null;
        const w = weather, pop = w.today.pop || 0, diff = w.yMax != null ? w.today.max - w.yMax : 0;
        let d = '';
        if (w.cur.rain > 0) d = '所在的城市这会儿正在下雨';
        else if (pop >= 60) d = `所在的城市今天可能下雨（降水概率 ${pop}%）`;
        else if (Math.abs(diff) >= 6) d = `所在的城市今天明显${diff > 0 ? '变热' : '降温'}了，最高温比昨天${diff > 0 ? '高' : '低'} ${Math.abs(Math.round(diff))}°C`;
        if (!d) return null;
        const date = weather.date;
        return { t: Date.now(), kind: 'misc', d, mark: () => { c.weatherFired = date; } };
    }

    // ============ 文本 ============
    function fmtDur(ms) {
        const m = Math.max(0, Math.round(ms / 60000));
        if (m < 1) return '不到 1 分钟';
        if (m < 60) return `${m} 分钟`;
        const h = Math.floor(m / 60), r = m % 60;
        return r ? `${h} 小时 ${r} 分钟` : `${h} 小时`;
    }
    const ago = (t, now) => fmtDur((now || Date.now()) - t);
    const hhmm = (t) => { const d = new Date(t), p = n => String(n).padStart(2, '0'); return `${p(d.getHours())}:${p(d.getMinutes())}`; };
    function trackedApps(st) {
        const names = g().apps;
        const out = [];
        names.forEach(n => {
            const k = Object.keys(st.apps || {}).find(x => x.toLowerCase() === n.toLowerCase());
            out.push({ name: n, a: k ? st.apps[k] : null });
        });
        return out;
    }
    function eventText(e, share) {
        switch (e.type) {
            case 'home': return share.home ? '到家了' : '';
            case 'away': return share.home ? '离开家了' : '';
            case 'charge_on': return share.charge ? '开始充电' : '';
            case 'charge_off': return share.charge ? '停止充电' : '';
            case 'battery': return share.battery ? `电量降到 ${e.value}%` : '';
            case 'app_open': return share.apps && trackedNames().has((e.app || '').toLowerCase()) ? `打开了${e.app}` : '';
            case 'app_close': return share.apps && trackedNames().has((e.app || '').toLowerCase()) ? `退出了${e.app}` : '';
            case 'song': return share.music && e.name ? `听了《${e.name}》${e.artist ? ' - ' + e.artist : ''}` : '';
            default: return '';
        }
    }
    const trackedNames = () => new Set(g().apps.map(x => x.toLowerCase()));
    // Wi-Fi 短暂断线：在「离开多久后才算」之内又连回来的，不当作离开，也不写进最近变化
    function smoothEvents(evs, delay, now) {
        if (!(delay > 0)) return evs;
        const ms = delay * 60000, drop = new Set();
        for (let i = 0; i < evs.length; i++) {
            if (evs[i].type !== 'away') continue;
            const j = evs.findIndex((x, k) => k > i && x.type === 'home');
            if (j >= 0) { if (evs[j].t - evs[i].t < ms) { drop.add(i); drop.add(j); } }
            else if (now - evs[i].t < ms) drop.add(i);
        }
        return evs.filter((_, i) => !drop.has(i));
    }
    // ============ 屏幕使用时间（iOS 26 捷径「获取 App 与网站数据」）============
    // 捷径把每个 App 一行「名称|时长」合并后送来，这里只负责解析、整理。时长认得出：1小时20分钟 / 1 hr, 20 min / 1h 20m / 1:20:00 / 纯数字（当作秒）
    function parseDurSec(txt) {
        // 数字里的千分位逗号（10,324.04秒）先去掉，不然会被当成 324 秒
        const s = String(txt || '').trim().replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
        if (!s) return null;
        let m = s.match(/^(\d+):(\d{1,2}):(\d{1,2})$/);
        if (m) return (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]);
        m = s.match(/^(\d+):(\d{1,2})$/);
        if (m) return (+m[1]) * 3600 + (+m[2]) * 60;
        let sec = 0, hit = false, k;
        const re = /(\d+(?:\.\d+)?)\s*([a-zA-Z\u4e00-\u9fff]+)/g;
        while ((k = re.exec(s))) {
            const n = parseFloat(k[1]), u = k[2].toLowerCase();
            if (/^(h|hr|hrs|hour|hours|小时|小時|时|時|钟头|鐘頭)$/.test(u)) { sec += n * 3600; hit = true; }
            else if (/^(m|min|mins|minute|minutes|分|分钟|分鐘)$/.test(u)) { sec += n * 60; hit = true; }
            else if (/^(s|sec|secs|second|seconds|秒|秒钟|秒鐘)$/.test(u)) { sec += n; hit = true; }
        }
        if (hit) return Math.round(sec);
        if (/^\d+(?:\.\d+)?$/.test(s)) return Math.round(parseFloat(s));
        return null;
    }
    function parseScreen(raw) {
        const map = {}; let total = null, bad = 0, firstBad = '';
        String(raw || '').split(/\n+/).forEach(line0 => {
            const line = line0.replace(/^[\s\-•·*]+/, '').trim();
            if (!line) return;
            let m = line.match(/^(.*?)\s*[|｜]\s*(.+)$/);
            if (!m) m = line.match(/^(.*?)\s*[：:]\s*(\d.*)$/);
            if (!m) m = line.match(/^(.*?\D)\s+(\d.*)$/);
            // 名称和时长之间用逗号 / 制表符 / 分号隔开，或网址里自带冒号、端口时，上面三种认不出来：再按「行尾是时长」兜底
            if (m && parseDurSec(m[2]) === null) m = null;
            if (!m) m = line.match(/^(.*?)[\s,，;；\t]+((?:\d+(?:\.\d+)?\s*[a-zA-Z\u4e00-\u9fff]+[\s,，]*)+|\d+:\d{1,2}(?::\d{1,2})?)$/);
            let name = m ? m[1].trim().replace(/[,，;；]+$/, '') : '', sec = m ? parseDurSec(m[2].replace(/(\d),(?=\d{3}(?!\d))/g, '$1').replace(/[,，]/g, ' ')) : null;
            // 网站：名称是网址时，只留域名，免得整串网址占满一行
            if (/^https?:\/\//i.test(name)) { try { name = new URL(name).host || name; } catch (e) { name = name.replace(/^https?:\/\//i, '').split('/')[0]; } }
            if (!name || sec === null) { bad++; if (!firstBad) firstBad = line.slice(0, 60); return; }
            if (/^(总计|總計|合计|合計|总共|總共|全部|total|all\b|屏幕使用时间|螢幕使用時間|screen time)/i.test(name)) { total = Math.max(total || 0, sec); return; }
            map[name] = (map[name] || 0) + sec;
        });
        const items = Object.keys(map).filter(n => map[n] >= 60).map(n => ({ n, s: map[n] })).sort((a, b) => b.s - a.s);
        return { items, total, bad, firstBad };
    }
    // 认不出来时，把收到的每一行原文都列出来，方便对照（最多 12 行）
    function badScreenMsg(raw) {
        const rows = String(raw || '').split(/\n+/).map(s => s.trim()).filter(Boolean);
        const onlyUrls = rows.length > 0 && rows.every(s => /^https?:\/\/\S+$|^[\w.-]+\.[a-z]{2,}(\/\S*)?$/i.test(s));
        const shown = rows.slice(0, 12).map((s, i) => `${i + 1}. ${s.length > 80 ? s.slice(0, 80) + '…' : s}`);
        return `屏幕使用时间：收到了数据（共 ${rows.length} 行），但格式认不出来。收到的原文：\n${shown.join('\n')}${rows.length > 12 ? `\n…还有 ${rows.length - 12} 行` : ''}${onlyUrls ? '\n提示：只收到了网站网址，没有 App，也没有时长。多半是捷径的「文本」里直接放了「重复项目」，App 变成了空白。请改成分别点开「重复项目」，选「App」「网站」和「持续时间」，名称和时间之间用 | 隔开。' : ''}`;
    }
    function screenLine(sc, now, forPrompt) {
        if (!sc || !sc.raw || !sc.at) return '';
        if (now - sc.at > 36 * 3600000) return '';
        const p = parseScreen(sc.raw);
        if (!p.items.length && p.total === null) return forPrompt ? '' : badScreenMsg(sc.raw);
        const sameDay = new Date(sc.at).toDateString() === new Date(now).toDateString();
        const head = sameDay ? `今天屏幕使用时间（${hhmm(sc.at)} 同步的，之后还会增加）` : `屏幕使用时间（${ago(sc.at, now)}前同步的，不是今天的数据）`;
        const parts = [];
        if (p.total !== null) parts.push(`总计 ${fmtDur(p.total * 1000)}`);
        if (p.items.length) parts.push(p.items.slice(0, 6).map(x => `${x.n} ${fmtDur(x.s * 1000)}`).join('、'));
        return `${head}：${parts.join('；')}`;
    }
    // 电量只在手机把电量送过来的时候才会更新，所以一定要讲清楚「是多久前的记录」，
    // 免得 TA 一直把很久以前的低电量当成现在的
    function batteryLine(st, now) {
        if (st.battery === null || st.battery === undefined) return '';
        const lvl = st.battery, at = st.batteryAt || 0, age = at ? now - at : Infinity;
        const chargeChanged = !!(at && st.chargingSince && st.chargingSince > at);   // 这次记录之后，充电状态变过
        if (chargeChanged && st.charging === true) return `手机电量：${ago(at, now)}前记录的是 ${lvl}%，之后开始充电了，现在应该比这个高，具体多少不清楚`;
        if (chargeChanged) return `手机电量：${ago(at, now)}前记录的是 ${lvl}%，之后充过电（已经拔掉），现在应该比这个高，具体多少不清楚`;
        if (age < 20 * 60000) return `手机电量：${lvl}%`;
        if (age < 3 * 3600000) return `手机电量：${lvl}%（${ago(at, now)}前的记录，之后没有更新，现在可能略有变化）`;
        return `手机电量：最后一次记录是 ${lvl}%（${ago(at, now)}前），之后没有新记录，现在多少不确定，不要默认还是这个电量`;
    }
    function describe(st, share, forPrompt, awayDelay, cfg) {
        if (!st) return '';
        const now = Date.now(), lines = [];
        // 给角色看的内容（forPrompt）按每个 App 勾的提醒来：只要这个 App 勾了任何一项，就当作“我只想让 TA 在这些情况知道”——
        //   没勾「打开」：不告诉 TA「打开了 / 现在开着」（否则 TA 一看到刚打开就会问你找什么）；
        //   勾了「用很久」：连续开满设定时间后，才让 TA 知道现在开着；
        //   没勾「关闭」：不告诉 TA「退出了 / 已退出」。
        // 一项都没勾的 App：保持原来的样子，只当聊天背景让 TA 知道。「现在的状态」页（forPrompt 为 false）永远显示全部。
        const gate = (name) => {
            if (!forPrompt || !cfg || !cfg.apps || !name) return null;
            const a = cfg.apps[name];
            return a && (a.open || a.close || a.long) ? a : null;
        };
        const hidden = (e) => {
            if (e.type !== 'app_open' && e.type !== 'app_close') return false;
            const gt = gate(canonApp(e.app));
            return !!gt && !(e.type === 'app_open' ? gt.open : gt.close);
        };
        const allEvs = st.events || [], evsS = smoothEvents(allEvs, awayDelay, now);
        let home = st.home, homeSince = st.homeSince;
        if (evsS.length !== allEvs.length) {
            const last = evsS.slice().reverse().find(x => x.type === 'home' || x.type === 'away');
            if (last) { home = last.type === 'home'; homeSince = last.t; }
            else if (allEvs.some(x => x.type === 'home' || x.type === 'away')) { home = true; homeSince = null; }
        }
        if (share.home && home !== null && home !== undefined) lines.push(`位置：${home ? '在家' : '不在家'}${homeSince ? `（${ago(homeSince, now)}前起）` : ''}`);
        if (share.battery) { const bl = batteryLine(st, now); if (bl) lines.push(bl); }
        if (share.charge && st.charging !== null && st.charging !== undefined) lines.push(`充电：${st.charging ? '正在充电' : '没有充电'}${st.chargingSince ? `（${ago(st.chargingSince, now)}前起）` : ''}`);
        if (share.music && st.song && st.song.name && now - st.song.at < 90 * 60000) lines.push(`最近一次听的歌：《${st.song.name}》${st.song.artist ? ' - ' + st.song.artist : ''}（${ago(st.song.at, now)}前同步，不一定还在播）`);
        if (share.weather) { const wl = weatherLine(); if (wl) lines.push(wl); }
        if (share.apps) {
            trackedApps(st).forEach(({ name, a }) => {
                if (!a) return;
                const gt = gate(name);
                if (a.running) {
                    if (!gt || gt.open) lines.push(`${name}：现在开着${a.since ? `（${hhmm(a.since)} 打开）` : ''}`);
                    else if (gt.long && a.since && now - a.since >= cfg.appMin * 60000) lines.push(`${name}：已经连续开着 ${ago(a.since, now)}（${hhmm(a.since)} 打开）`);
                } else if (a.lastClose && now - a.lastClose < 6 * 3600000) {
                    if (!gt || gt.close) lines.push(`${name}：已退出（${ago(a.lastClose, now)}前）`);
                }
            });
        }
        if (share.screen) { const sl = screenLine(st.screen, now, forPrompt); if (sl) lines.push(sl); }
        const evs = evsS.filter(e => now - e.t < 3 * 3600000 && e.type !== 'battery').map(e => ({ e, txt: eventText(e, share) })).filter(x => x.txt && !hidden(x.e)).slice(-6).map(x => `${hhmm(x.e.t)} ${x.txt}`);
        let out = lines.join('\n');
        if (evs.length) out += `${out ? '\n' : ''}最近变化：${evs.join('；')}`;
        if (forPrompt && out && fetchedAt && now - fetchedAt > 15 * 60000) out += `\n（以上数据是 ${ago(fetchedAt, now)}前同步的，可能已经变了）`;
        return out;
    }

    // ============ 注入提示词 / 回复前刷新 ============
    function hook() {
        if (window.__psHooked) return;
        window.__psHooked = true;
        // 提示词：由 chat_ai_prompt.js 的 collectFeaturePrompts() 统一调用，放在「互动功能」区（不再包装 generatePrivateSystemPrompt）
        window.phoneStatusPromptText = function (character) {
            try {
                const c = character && character.phoneStatus;
                if (!c || !c.enabled || !configured()) return '';
                const txt = describe(state, cfgOf(character).share, true, cfgOf(character).awayDelay, cfgOf(character));
                if (!txt) return '';
                return `【${character.myName || '用户'}的手机状态】（你确实能实时看到这些，不是猜的；被问起就大方承认，用自己的口吻说。平时自然参考，需要时再带到，别逐条播报，别每次都提）\n${txt}`;
            } catch (e) { return ''; }
        };
        // 每次打开聊天设置页都刷新「手机状态」那一行的开启状态
        const origLoad = window.loadSettingsToSidebar;
        if (typeof origLoad === 'function') {
            window.loadSettingsToSidebar = function () {
                const r = origLoad.apply(this, arguments);
                try { injectUi(); rowSub(); } catch (e) { }
                return r;
            };
        }
        const origReply = window.getAiReply;
        if (typeof origReply === 'function') {
            window.getAiReply = async function (chatId, chatType) {
                try {
                    const c = chatType === 'private' ? chatById(chatId) : null;
                    if (c && c.phoneStatus && c.phoneStatus.enabled && configured()) await Promise.race([Promise.all([refresh({ timeout: 2500 }), fetchWeather()]), new Promise(r => setTimeout(r, 600))]);   // 最多等 0.6 秒，没回来就用缓存、后台继续更新，不拖慢调用
                } catch (e) { }
                return origReply.apply(this, arguments);
            };
        }
    }

    // ============ 主动发话 ============
    // ============ 后台陪伴（交给 Cloudflare 后台） ============
    // 条件：陪伴开着 + 这个角色打开了「后台也提醒」 + 用的是 Cloudflare 后台。其他人完全不受影响。
    const cfOn = () => { try { return !!(window.UwUBackendAdapter && window.UwUBackendAdapter.isCloudflareEnabled()); } catch (e) { return false; } };
    const bgAvail = () => cfOn();
    const bgOn = (c) => !!(c && c.enabled && c.bg) && cfOn();
    let bgMsg = '', bgSig = '', bgTimer = null;
    function bgPayload() {
        const chats = {};
        const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch (e) { return 'UTC'; } })();
        enabledChats().forEach(ch => {
            const c = cfgOf(ch);
            if (!c.bg) return;
            const apps = {};
            g().apps.forEach(n => { const a = appCfg(c, n); apps[n] = { open: !!a.open, close: !!a.close, long: !!a.long }; });
            chats[ch.id] = { myName: ch.myName || '用户', tz, share: c.share, remind: c.remind, apps, appList: g().apps.slice(), quiet: c.quiet, cooldown: c.cooldown, awayDelay: c.awayDelay, lowAt: c.lowAt, appMin: c.appMin };
        });
        return { url: baseUrl(), token: g().token.trim(), chats };
    }
    async function bgSyncNow(force) {
        if (!cfOn() || !window.UwUBackendAdapter.syncPhoneBg) return;
        const p = bgPayload();
        const has = Object.keys(p.chats).length > 0;
        if (!has && !bgSig) return;   // 从没开过后台提醒：什么都不发
        if (has && !configured()) { bgMsg = '先填好手机状态 Worker 的地址和密钥'; return; }
        const sig = has ? JSON.stringify(p) : '';
        if (!force && sig === bgSig) return;
        try {
            const r = await window.UwUBackendAdapter.syncPhoneBg(has ? p : { chats: {} });
            bgSig = sig;
            bgMsg = !has ? '' : (r && r.ok === false ? `后台连不上手机状态 Worker：${r.error || '未知原因'}` : '后台已连上手机状态 Worker');
        } catch (err) {
            bgMsg = `同步给后台失败：${(err && err.message) || err}`;
        }
        const el = $('ps-bg-status'); if (el) { el.textContent = bgMsg; el.className = 'ps-status ' + (/已连上/.test(bgMsg) ? 'ok' : 'bad'); }
    }
    function bgSchedule() { clearTimeout(bgTimer); bgTimer = setTimeout(() => { bgSyncNow(false); }, 900); }

    async function processProactive() {
        if (!state) return;
        const now = Date.now();
        let dirty = false;
        for (const chat of enabledChats()) {
            const c = cfgOf(chat);
            if (c.seen === undefined) { c.seen = state.seq || 0; dirty = true; continue; }
            const fresh = (state.events || []).filter(e => e.id > c.seen);
            if (state.seq > c.seen) { c.seen = state.seq; dirty = true; }
            if (bgOn(c)) continue;   // 已交给后台处理，前台不重复发
            const R = c.remind, cands = [];
            fresh.forEach(e => {
                if (now - e.t > FRESH_EVENT_MS) return;
                if (e.type === 'home' && R.home && c.share.home) cands.push({ t: e.t, kind: 'misc', d: '刚刚到家了' });
                else if (e.type === 'away' && R.away && c.share.home) {
                    if (c.awayDelay > 0) { c.pendingAway = { id: e.id, t: e.t }; dirty = true; }   // 先等一等，确认真的出门了
                    else cands.push({ t: e.t, kind: 'misc', d: '刚刚离开家了' });
                }
                else if (e.type === 'charge_on' && R.chargeOn && c.share.charge) cands.push({ t: e.t, kind: 'misc', d: '刚刚开始给手机充电' });
                else if (e.type === 'charge_off' && R.chargeOff && c.share.charge) cands.push({ t: e.t, kind: 'misc', d: '刚刚停止给手机充电' });
                else if (e.type === 'song' && R.song && c.share.music && e.name) cands.push({ t: e.t, kind: 'now', ev: 'song', d: `刚刚用手机分享了正在听的歌《${e.name}》${e.artist ? '（' + e.artist + '）' : ''}，想让你知道，可以聊聊这首歌` });
                else if (e.type === 'battery' && R.low && c.share.battery && e.value <= c.lowAt && (e.prev === undefined || e.prev === null || e.prev > c.lowAt) && state.charging !== true && !(state.chargingSince && state.chargingSince > e.t)) cands.push({ t: e.t, kind: 'misc', d: `手机电量只剩 ${e.value}%，还没有充电` });
                else if ((e.type === 'app_open' || e.type === 'app_close') && c.share.apps) {
                    const nm = canonApp(e.app); if (!nm) return;
                    const a = appCfg(c, nm);
                    if (e.type === 'app_open' && a.open) cands.push({ t: e.t, kind: 'app', ev: 'open', app: nm, d: `刚刚打开了「${nm}」` });
                    if (e.type === 'app_close' && a.close) cands.push({ t: e.t, kind: 'app', ev: 'close', app: nm, d: `刚刚关掉了「${nm}」` });
                }
            });
            if (c.pendingAway) {
                const pa = c.pendingAway;
                const backHome = state.home === true || (state.events || []).some(x => x.type === 'home' && x.id > pa.id);
                if (backHome || !R.away || !c.share.home || now - pa.t > 90 * 60000) { c.pendingAway = null; dirty = true; }
                else if (now - pa.t >= c.awayDelay * 60000) { cands.push({ t: pa.t, kind: 'misc', d: '离开家了' }); c.pendingAway = null; dirty = true; }
            }
            if (c.share.apps) {
                if (!c.longFired || typeof c.longFired !== 'object') c.longFired = {};
                Object.keys(state.apps || {}).forEach(k => {
                    const a0 = state.apps[k], nm = canonApp(k);
                    if (!nm || !a0 || !a0.running || !a0.since || !appCfg(c, nm).long) return;
                    if (now - a0.since < c.appMin * 60000 || c.longFired[nm] === a0.since) return;
                    cands.push({ t: a0.since, kind: 'app', ev: 'long', app: nm, d: `已经连续开着「${nm}」${ago(a0.since, now)}了`, mark: () => { c.longFired[nm] = a0.since; } });
                });
            }
            // 屏幕使用时间：每同步一次新的数据，TA 就看一眼并主动说一句（刚打开提醒时只记下当前这一份，不立刻说）
            if (R.screen && c.share.screen && state.screen && state.screen.at) {
                const sat = state.screen.at;
                if (c.screenSeenAt === undefined) { c.screenSeenAt = sat; dirty = true; }
                else if (sat > c.screenSeenAt) {
                    const sl = now - sat <= FRESH_EVENT_MS ? screenLine(state.screen, now, true) : '';
                    if (sl) cands.push({ t: sat, kind: 'misc', d: `刚刚同步了屏幕使用时间。${sl}`, mark: () => { c.screenSeenAt = sat; } });
                    else { c.screenSeenAt = sat; dirty = true; }
                }
            }
            { const wc = weatherCand(c); if (wc) cands.push(wc); }
            // 同一个 App 又打开又关掉：只说关闭那次，不重复说
            const closed = new Set(cands.filter(x => x.ev === 'close').map(x => x.app));
            let list = cands.filter(x => !((x.ev === 'open' || x.ev === 'long') && closed.has(x.app)));
            if (!list.length) continue;
            if (inQuiet(c)) list = list.filter(x => x.kind === 'now');   // 手动分享的歌，免打扰时段也回应
            if (!list.length) continue;
            const sinceAny = now - (c.lastProactive || 0), sinceApp = now - (c.lastApp || 0);
            list = list.filter(x => x.kind === 'now' || (sinceAny >= MIN_GAP && (x.kind !== 'app' || sinceApp >= c.cooldown * 60000)));
            if (!list.length) continue;
            if (typeof isGenerating !== 'undefined' && isGenerating) continue;
            list.sort((a, b) => a.t - b.t);
            const pick = list[list.length - 1];
            if (pick.mark) pick.mark();
            const M = chat.myName || '用户';
            const t = `[system: 手机状态同步：${M}${pick.d}（${hhmm(pick.t)}）。现在由你主动对${M}说话：用自己的口吻自然地回应这件事，一两句即可，可以结合刚才的聊天氛围和你的性格，关心、提醒或调侃一下；不要逐项播报数据。你是真的看得到对方的手机状态，如果对方问起你怎么知道，就坦然说是你看到的，不要说是猜的。如果这和刚才聊天的氛围不搭，就顺着当前话题带过。]`;
            const ts = Date.now();
            chat.history.push({ id: `msg_context_${ts}_${Math.random()}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: ts });
            c.lastProactive = ts; if (pick.kind === 'app') c.lastApp = ts; dirty = true;
            await save(); dirty = false;
            if (typeof getAiReply === 'function') { try { await getAiReply(chat.id, 'private'); } catch (e) { console.warn('[phone] proactive reply', e); } }
        }
        if (dirty) await save();
    }
    async function tick() {
        // 页面在后台时：只有开了「音频保活」（页面没被系统冻住）才继续跑，没开就等回到前台再跑
        const keepAlive = !!(window.KeepAliveManager && typeof window.KeepAliveManager.isEnabled === 'function' && window.KeepAliveManager.isEnabled());
        if ((document.hidden && !keepAlive) || !configured() || !enabledChats().length) return;
        const st = await refresh();
        if (st && enabledChats().some(ch => ch.phoneStatus.share === undefined || ch.phoneStatus.share.weather !== false)) await fetchWeather();
        if (st) { try { await processProactive(); } catch (e) { console.warn('[phone] proactive', e); } }
    }

    // ============ UI ============
    function injectUi() {
        if (!$('ps-ov')) {
            document.body.insertAdjacentHTML('beforeend', `
            <div id="ps-ov" class="ps-ov" aria-hidden="true">
              <div class="ps-sheet" role="dialog" aria-modal="true">
                <div class="ps-hero" aria-hidden="false">
                  <div class="ps-sky"><i class="ps-fl f1">♥︎</i><i class="ps-fl f2">♥︎</i><i class="ps-fl f3">♥︎</i><i class="ps-fl f4">♥︎</i><i class="ps-sp s1">✦︎</i><i class="ps-sp s2">✦︎</i><i class="ps-sp s3">✧︎</i></div>
                  <div class="ps-grip"></div>
                  <button type="button" id="ps-x" aria-label="关闭">✕</button>
                  <div class="ps-hero-in">
                    <svg class="ps-mascot" viewBox="0 0 64 56" aria-hidden="true"><g class="ps-hb1"><path d="M22 50.4l-3.2-2.9C10 39.6 4 34.3 4 27.6 4 22.3 8.2 18 13.5 18c3 0 5.9 1.4 7.5 3.6C22.6 19.4 25.5 18 28.5 18 33.8 18 38 22.3 38 27.6c0 6.700-6 12-14.800 19.900L22 50.4z" fill="#f4a7c0"/></g><g class="ps-hb2"><path d="M44 42.4l-2.400-2.200C35.400 34.500 31 30.700 31 25.800 31 22 34 19 37.800 19c2.200 0 4.300 1 5.600 2.600 1.300-1.600 3.400-2.600 5.600-2.600 3.800 0 6.800 3 6.800 6.800 0 4.900-4.400 8.700-10.600 14.400L44 42.400z" fill="#fbd3e0"/></g><circle cx="16" cy="29" r="1.8" fill="#8d5a70"/><circle cx="25" cy="29" r="1.8" fill="#8d5a70"/><path d="M18.500 33.200q2 2 4 0" stroke="#8d5a70" stroke-width="1.5" fill="none" stroke-linecap="round"/></svg>
                    <div class="ps-ht"><h3>陪伴</h3><p id="ps-hero-sub"></p></div>
                  </div>
                </div>
                <div class="ps-tabs" id="ps-tabs"></div>
                <div class="ps-scroll" id="ps-body"></div>
              </div>
            </div>`);
        }
    }
    // 功能页里的「陪伴」卡片：开关 = 这个聊天的陪伴开关，齿轮 = 打开详细设置
    function rowSub() {
        const sw = $('setting-ps-enabled'); if (!sw) return;
        const chat = chatById(currentChatId);
        const on = !!(chat && chat.phoneStatus && chat.phoneStatus.enabled);
        sw.checked = on;
        const card = sw.closest('.feature-card'); if (card) card.classList.toggle('is-on', on);
    }
    function bindCard() {
        if (window.__psCardBound) return;
        window.__psCardBound = true;
        document.addEventListener('click', (e) => {
            const card = e.target && e.target.closest && e.target.closest('.feature-card[data-feature="phone"]');
            if (!card) return;
            // 只接管齿轮：打开陪伴自己的详细设置；卡片点击和开关走设置页原本的逻辑
            if (e.target.closest('[data-ps-open]')) { e.stopImmediatePropagation(); e.preventDefault(); openSheet(); }
        }, true);
        document.addEventListener('change', async (e) => {
            if (!e.target || e.target.id !== 'setting-ps-enabled') return;
            const chat = chatById(currentChatId); if (!chat) { e.target.checked = false; return; }
            const c = cfgOf(chat);
            c.enabled = e.target.checked;
            if (c.enabled) c.seen = state ? state.seq : undefined;
            const card = e.target.closest('.feature-card'); if (card) card.classList.toggle('is-on', c.enabled);
            await save();
            if (c.enabled && !configured()) toast('点右上角齿轮，先填好手机状态 Worker');
            else if (c.enabled) tick();
            bgSchedule();
        }, true);   // 捕获阶段：设置页用的是不冒泡的 change 事件
    }
    function openSheet() {
        const chat = chatById(currentChatId);
        if (!chat) { toast('请先进入一个单人聊天'); return; }
        editingId = chat.id;
        curTab = 'link';
        foldOpen.clear();
        render();
        $('ps-ov').classList.add('visible'); $('ps-ov').setAttribute('aria-hidden', 'false');
        if (configured()) refresh().then(() => { if (editingId) renderLive(); });
    }
    function closeSheet() { editingId = null; $('ps-ov').classList.remove('visible'); $('ps-ov').setAttribute('aria-hidden', 'true'); rowSub(); }

    const sw = (id, on, label, sub) => `<label class="ps-sw"><span>${esc(label)}${sub ? `<small>${esc(sub)}</small>` : ''}</span><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><i></i></label>`;
    const chips = (key, arr, cur, fmt) => `<div class="ps-chips">${arr.map(v => `<button type="button" class="ps-chip${cur === v ? ' on' : ''}" data-k="${key}" data-v="${v}">${fmt ? fmt(v) : v}</button>`).join('')}</div>`;
    function linkRows() {
        if (!configured()) return '<div class="ps-note">先填好上面的地址和密钥，这里会生成每条自动化要用的链接。</div>';
        const b = `${baseUrl()}/e?k=${encodeURIComponent(g().token.trim())}`;
        const rows = [
            ['到家（Wi-Fi 加入 或 定位到达）', `${b}&t=home`], ['离开家（Wi-Fi 离开 或 定位离开）', `${b}&t=away`],
            ['电量 + 充电状态（v= 放「电池电量」，c= 放「已连接充电器」）', `${b}&t=battery&v=&c=`],
            ['屏幕使用时间（d= 后面放合并后的文本）', `${b}&t=screen&d=`],
            ['听歌（用 POST，正文放 n=歌名、ar=歌手）', `${b}&t=song`]
        ];
        g().apps.forEach(a => { rows.push([`打开「${a}」`, `${b}&t=app_open&a=${encodeURIComponent(a)}`]); rows.push([`关闭「${a}」`, `${b}&t=app_close&a=${encodeURIComponent(a)}`]); });
        return rows.map(([l, u]) => `<div class="ps-link"><span>${esc(l)}</span><button type="button" data-copy="${esc(u)}">复制</button></div>`).join('');
    }
    function flash(msg, bad) {
        let f = $('ps-flash');
        if (!f) { f = document.createElement('div'); f.id = 'ps-flash'; f.className = 'ps-flash'; $('ps-ov').querySelector('.ps-sheet').appendChild(f); }
        f.textContent = msg; f.classList.toggle('bad', !!bad); f.classList.add('show');
        clearTimeout(f._t); f._t = setTimeout(() => f.classList.remove('show'), 1800);
    }
    async function copyText(text, btn) {
        let ok = false;
        try { await navigator.clipboard.writeText(text); ok = true; }
        catch (err) {
            try { const ta = document.createElement('textarea'); ta.value = text; ta.setAttribute('readonly', ''); ta.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0'; document.body.appendChild(ta); ta.select(); ta.setSelectionRange(0, text.length); ok = document.execCommand('copy'); ta.remove(); } catch (e2) { ok = false; }
        }
        if (btn) {
            if (btn._orig === undefined) btn._orig = btn.textContent;
            btn.textContent = ok ? '已复制' : '复制失败';
            btn.classList.toggle('done', ok); btn.classList.toggle('fail', !ok);
            clearTimeout(btn._t);
            btn._t = setTimeout(() => { btn.textContent = btn._orig; btn.classList.remove('done', 'fail'); }, 1800);
        }
        flash(ok ? '已复制到剪贴板' : '复制失败，请长按手动复制', !ok);
    }
    const ICONS = {
        home: '<path d="M3 11l9-7 9 7"/><path d="M5 10v10h14V10"/><path d="M10 20v-6h4v6"/>',
        away: '<path d="M14 4h4a2 2 0 012 2v12a2 2 0 01-2 2h-4"/><path d="M10 8l-4 4 4 4"/><path d="M6 12h10"/>',
        plug: '<path d="M9 3v5M15 3v5"/><path d="M6 8h12v3a6 6 0 01-12 0z"/><path d="M12 17v4"/>',
        bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
        boltoff: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/><path d="M3 3l18 18"/>',
        battery: '<rect x="3" y="8" width="16" height="9" rx="2"/><path d="M21 11v3"/><path d="M6 11v3M9 11v3M12 11v3"/>',
        batlow: '<rect x="3" y="8" width="16" height="9" rx="2"/><path d="M21 11v3"/><path d="M6 11v3"/>',
        phone: '<rect x="7" y="3" width="10" height="18" rx="2"/><path d="M11 18h2"/>',
        hourglass: '<path d="M7 3h10M7 21h10"/><path d="M8 3c0 5 4 5 4 9s-4 4-4 9M16 3c0 5-4 5-4 9s4 4 4 9"/>',
        music: '<path d="M9 18V6l10-2v12"/><circle cx="6.5" cy="18" r="2.5"/><circle cx="16.5" cy="16" r="2.5"/>',
        cloud: '<path d="M7 18a4 4 0 010-8 5.5 5.5 0 0110.5 1.5A3.3 3.3 0 0117 18z"/>',
        rain: '<path d="M7 15a4 4 0 010-7 5.5 5.5 0 0110.5 1.5A3 3 0 0117 15"/><path d="M9 18l-1 2M13 18l-1 2M17 18l-1 2"/>',
        disc: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="2.5"/>',
        heart: '<path d="M12 20s-7-4.4-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.6-7 10-7 10z"/>',
        pin: '<path d="M12 21s-6-5.5-6-11a6 6 0 0112 0c0 5.5-6 11-6 11z"/><circle cx="12" cy="10" r="2"/>',
        moon: '<path d="M20 14A8 8 0 0110 4a8 8 0 1010 10z"/>',
        spark: '<path d="M12 3l2 6 6 2-6 2-2 6-2-6-6-2 6-2z"/>'
    };
    const I = (n) => `<svg viewBox="0 0 24 24" aria-hidden="true">${ICONS[n] || ''}</svg>`;
    let curTab = 'link';
    const TABS = [['link', '连接'], ['share', '分享'], ['remind', '提醒'], ['app', 'App'], ['guide', '教程']];
    const tile = (id, on, ic, label, sub) => `<label class="ps-tile"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><span class="ps-tic">${ic}</span><b>${esc(label)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}<em></em></label>`;
    const emptyCard = () => `<div class="ps-card ps-empty"><div class="ps-eh">${I('heart')}</div><p>先在「连接」页打开陪伴，<br>这里才能设置</p><button type="button" class="ps-btn" data-pstab="link">去打开</button></div>`;
    function renderTabs() {
        const el = $('ps-tabs'); if (!el) return;
        el.innerHTML = TABS.map(([k, l]) => `<button type="button" class="ps-tab${curTab === k ? ' on' : ''}" data-pstab="${k}">${l}</button>`).join('');
    }
    function pageLink(chat, c, x, nm) {
        return `
          <div class="ps-card ps-main">
            <div class="ps-card-h"><span class="ps-hi">${I('heart')}</span>陪伴开关</div>
            ${sw('ps-en', c.enabled, `让 ${nm} 陪着我`, '开了之后 TA 才看得到你的手机状态')}
          </div>
          <div class="ps-live" id="ps-live"></div>
          <div class="ps-card">
            <div class="ps-card-h"><span class="ps-hi">${I('cloud')}</span>手机状态 Worker</div>
            <input type="text" id="ps-url" placeholder="Worker 地址（https://…workers.dev）" value="${esc(x.url)}" autocomplete="off" autocapitalize="off" spellcheck="false">
            <input type="password" id="ps-token" placeholder="密钥（TOKEN）" value="${esc(x.token)}" autocomplete="off">
            <div class="ps-grid2"><button type="button" class="ps-btn" id="ps-test">检测连接</button><button type="button" class="ps-btn ghost" data-copycode="1">复制代码</button></div>
            <div class="ps-status" id="ps-status"></div>
            <div class="ps-note">「复制代码」用于部署 Worker 时粘贴到 Cloudflare。</div>
          </div>`;
    }
    function pageShare(chat, c, x) {
        if (!c.enabled) return emptyCard();
        const s = c.share;
        return `
          <div class="ps-lead">想让 TA 看到什么，就点亮什么</div>
          <div class="ps-tiles">
            ${tile('ps-sh-home', s.home, I('home'), '在家', '在不在家')}${tile('ps-sh-charge', s.charge, I('plug'), '充电', '有没有在充')}${tile('ps-sh-battery', s.battery, I('battery'), '电量')}${tile('ps-sh-apps', s.apps, I('phone'), 'App', '开着哪个')}${tile('ps-sh-screen', s.screen, I('hourglass'), '用了多久', '需要 iOS 26')}${tile('ps-sh-music', s.music, I('music'), '听的歌', '仅 Apple 音乐')}${tile('ps-sh-weather', s.weather, I('cloud'), '天气', x.city ? x.city : '要设置城市')}
          </div>
          <div class="ps-card">
            <div class="ps-card-h"><span class="ps-hi">${I('pin')}</span>所在城市</div>
            <input type="text" id="ps-city" placeholder="输入你所在的城市" value="${esc(x.city)}" autocomplete="off">
            <div class="ps-grid2"><button type="button" class="ps-btn" id="ps-city-find">查找并设置</button><button type="button" class="ps-btn ghost" id="ps-city-clear">清除</button></div>
            <div class="ps-status" id="ps-city-status">${x.city ? esc('已设置：' + (x.cityFull || x.city)) : ''}</div>
            <div class="ps-note">天气由 UWU 直接向 Open-Meteo 查询，不经过 Worker，只会发出城市坐标。</div>
          </div>`;
    }
    function pageRemind(chat, c, x) {
        if (!c.enabled) return emptyCard();
        const r = c.remind;
        const bgCard = bgAvail() ? `
          <div class="ps-card">
            <div class="ps-card-h"><span class="ps-hi">${I('moon')}</span>后台提醒</div>
            ${sw('ps-bg', c.bg, '没开 UWU 也提醒', '由 Cloudflare 后台代为判断，会推送通知')}
            ${c.bg ? `<div class="ps-status" id="ps-bg-status">${esc(bgMsg || '')}</div><div class="ps-note ps-left">开启后，请在这个聊天里先发一条消息，让后台记住当前对话。天气不会在后台提醒。</div>` : ''}
          </div>` : '';
        return `
          <div class="ps-lead">下面点亮的事一发生，TA 就会主动说一句${bgAvail() && c.bg ? '' : '<br><small>UWU 开着或回到前台时才会触发</small>'}</div>
          <div class="ps-tiles">
            ${tile('ps-rm-home', r.home, I('home'), '到家了')}${tile('ps-rm-away', r.away, I('away'), '离开家了')}${tile('ps-rm-chargeOn', r.chargeOn, I('bolt'), '开始充电')}${tile('ps-rm-chargeOff', r.chargeOff, I('boltoff'), '停止充电')}${tile('ps-rm-low', r.low, I('batlow'), '电量低', '且没在充')}${tile('ps-rm-song', r.song, I('disc'), '分享歌曲', '马上接话')}${tile('ps-rm-weather', r.weather, I('rain'), '天气变化', '每天最多一次')}${tile('ps-rm-screen', r.screen, I('hourglass'), '屏幕使用', '同步后主动说')}
          </div>
          ${r.away ? `<div class="ps-card"><div class="ps-card-h">离开多久才算</div>${chips('awayDelay', [0, 2, 5, 10, 15], c.awayDelay, v => v === 0 ? '立即' : v + ' 分钟')}<div class="ps-note ps-left">防 Wi-Fi 短暂断线</div></div>` : ''}
          ${r.low ? `<div class="ps-card"><div class="ps-card-h">低电量算多少</div>${chips('lowAt', [10, 15, 20, 30], c.lowAt, v => v + '%')}</div>` : ''}
          ${bgCard}
          <div class="ps-card">
            <div class="ps-card-h"><span class="ps-hi">${I('moon')}</span>免打扰</div>
            ${sw('ps-q-on', c.quiet.on, '这段时间不打扰我', 'TA 不会主动说话')}
            ${c.quiet.on ? `<div class="ps-time"><input type="time" id="ps-q-from" value="${esc(c.quiet.from)}"><span>至</span><input type="time" id="ps-q-to" value="${esc(c.quiet.to)}"></div>` : ''}
          </div>`;
    }
    function pageApp(chat, c, x) {
        const cards = !c.enabled ? '' : (x.apps.length ? x.apps.map(n => {
            const a = appCfg(c, n);
            const tg = (k, l) => `<button type="button" class="ps-tg${a[k] ? ' on' : ''}" data-apptg="${esc(n)}|${k}">${l}</button>`;
            return `<div class="ps-appcard"><b>${esc(n)}</b><div class="ps-tgs">${tg('open', '打开')}${tg('close', '关闭')}${tg('long', '用很久')}</div></div>`;
        }).join('') : '');
        return `
          <div class="ps-card">
            <div class="ps-card-h"><span class="ps-hi">${I('spark')}</span>要追踪的 App</div>
            <div class="ps-tags" id="ps-tags">${x.apps.map((a, i) => `<span class="ps-tag">${esc(a)}<button type="button" data-rm="${i}" aria-label="删除">✕</button></span>`).join('') || '<span class="ps-note">还没有，先添加一个，名字要和捷径里选的 App 一致</span>'}</div>
            <div class="ps-row"><input type="text" id="ps-app-in" placeholder="App 名字，例如 抖音" maxlength="20" autocomplete="off"><button type="button" class="ps-btn" id="ps-app-add">添加</button></div>
          </div>
          ${c.enabled ? `
          <div class="ps-card">
            <div class="ps-card-h"><span class="ps-hi">${I('heart')}</span>什么时候提醒我</div>
            ${cards || '<div class="ps-note ps-left">先添加要追踪的 App</div>'}
            ${x.apps.some(n => appCfg(c, n).long) ? `<div class="ps-sub">连续开多久算「用很久」</div>${chips('appMin', [15, 30, 45, 60, 90, 120], c.appMin, v => v < 60 ? v + ' 分钟' : (v / 60) + ' 小时')}` : ''}
            <div class="ps-note ps-left">每个 App 勾了哪几项，TA 就只在那些情况知道。例如只勾「用很久」：你只是点开用一下，TA 不会知道；连续开满设定时间后才会知道、才会说话。一项都不勾，TA 只把它当聊天背景。</div>
            <div class="ps-sub">两次 App 提醒至少隔</div>${chips('cooldown', [10, 30, 60, 120, 240], c.cooldown, v => v < 60 ? v + ' 分钟' : (v / 60) + ' 小时')}
            <div class="ps-note ps-left">到家、充电、电量这些提醒，和任何提醒之间也至少隔 10 分钟。间隔内的变化不会打扰你，但 TA 聊天时依然知道。</div>
          </div>` : emptyCard()}`;
    }
    function pageGuide() {
        return `
          <div class="ps-card"><div class="ps-card-h"><span class="ps-hi">${I('spark')}</span>先看这里</div><div class="ps-note ps-left"><b>这个功能只有 iOS（iPhone）用户可以使用。</b><br>手机状态是靠 iPhone「快捷指令」的自动化送出来的，没有 iPhone 的话没办法使用。</div></div>
          <div class="ps-card"><details class="ps-d ps-outer"><summary>捷径链接</summary><div class="ps-dbody">
            <div class="ps-note" style="margin-top:0">每条自动化的「获取 URL 内容」里粘贴对应的链接，点「复制」后按钮会变成「已复制」。</div>
            <div id="ps-links">${linkRows()}</div>
          </div></details></div>
          <div class="ps-card"><details class="ps-d ps-outer"><summary>详细教程</summary><div class="ps-guide">${TUTORIAL}</div></details></div>`;
    }
    function render() {
        const chat = chatById(editingId); if (!chat) return;
        const x = g(), c = cfgOf(chat);
        const nm = chat.remarkName || chat.realName || 'TA';
        const hs = $('ps-hero-sub'); if (hs) hs.textContent = `${nm} 在你身边`;
        renderTabs();
        const pages = { link: pageLink, share: pageShare, remind: pageRemind, app: pageApp, guide: pageGuide };
        $('ps-body').innerHTML = `<div class="ps-page" data-page="${curTab}">${(pages[curTab] || pageLink)(chat, c, x, nm)}</div>`;
        renderLive();
    }
    function renderLive() {
        const st = $('ps-status'), live = $('ps-live'); if (!st || !live) return;
        if (!configured()) { st.textContent = ''; live.textContent = ''; return; }
        if (lastError) { st.textContent = `没连上：${lastError}`; st.className = 'ps-status bad'; }
        else if (fetchedAt) { st.textContent = `已连接 · ${hhmm(fetchedAt)} 同步`; st.className = 'ps-status ok'; }
        if (!lastError && fetchedAt && state && !(state.ver >= 2)) { st.textContent += ' · 注意：Worker 是旧版本：屏幕使用时间和电量同步需要更新（点「复制 Worker 代码」，到 Cloudflare 全部替换旧代码后部署）'; st.className = 'ps-status bad'; }
        const txt = describe(state, { home: true, charge: true, battery: true, apps: true, music: true, weather: true, screen: true }, false, (cfgOf(chatById(editingId) || {}) || {}).awayDelay);
        let folded = false; try { folded = localStorage.getItem('uwu_ps_live_fold') === '1'; } catch (e) { }
        live.classList.toggle('folded', folded);
        live.innerHTML = txt ? `<button type="button" class="ps-live-t" data-livetoggle="1"><span>现在的状态</span><i>›</i></button><div class="ps-live-b">${esc(txt).replace(/\n/g, '<br>')}</div>` : (fetchedAt ? '<div class="ps-note">已连上，但还没收到任何状态。先让一条捷径跑一次。</div>' : '');
    }
    async function onBodyChange(e) {
        const chat = chatById(editingId); if (!chat) return;
        const x = g(), c = cfgOf(chat), id = e.target.id;
        if (id === 'ps-url') { x.url = e.target.value.trim(); await save(); $('ps-links').innerHTML = linkRows(); return; }
        if (id === 'ps-token') { x.token = e.target.value.trim(); await save(); $('ps-links').innerHTML = linkRows(); return; }
        if (id === 'ps-bg') { c.bg = e.target.checked; await save(); render(); await bgSyncNow(true); return; }
        if (id === 'ps-en') { c.enabled = e.target.checked; if (c.enabled) c.seen = state ? state.seq : undefined; await save(); render(); if (c.enabled) tick(); return; }
        const rmk = id.startsWith('ps-rm-') ? id.slice(6) : null;
        if (rmk && rmk in c.remind) { c.remind[rmk] = e.target.checked; await save(); if (rmk === 'low' || rmk === 'away') render(); return; }
        if (id === 'ps-q-on') { c.quiet.on = e.target.checked; await save(); render(); return; }
        if (id === 'ps-q-from' || id === 'ps-q-to') { c.quiet[id === 'ps-q-from' ? 'from' : 'to'] = e.target.value || c.quiet[id === 'ps-q-from' ? 'from' : 'to']; await save(); return; }
        const map = { 'ps-sh-home': ['share', 'home'], 'ps-sh-charge': ['share', 'charge'], 'ps-sh-battery': ['share', 'battery'], 'ps-sh-apps': ['share', 'apps'], 'ps-sh-screen': ['share', 'screen'], 'ps-sh-music': ['share', 'music'], 'ps-sh-weather': ['share', 'weather'] };
        if (map[id]) { c[map[id][0]][map[id][1]] = e.target.checked; await save(); }
    }
    async function onBodyClick(e) {
        const chat = chatById(editingId); if (!chat) return;
        const x = g(), c = cfgOf(chat);
        const tb = e.target.closest('[data-pstab]');
        if (tb) { curTab = tb.dataset.pstab; render(); const sc = $('ps-body'); if (sc) sc.scrollTop = 0; return; }
        const chip = e.target.closest('.ps-chip');
        if (chip) { c[chip.dataset.k] = Number(chip.dataset.v); await save(); render(); return; }
        const tgb = e.target.closest('[data-apptg]');
        if (tgb) {
            const v = tgb.dataset.apptg, i = v.lastIndexOf('|'), name = v.slice(0, i), k = v.slice(i + 1);
            const a = appCfg(c, name); a[k] = !a[k]; tgb.classList.toggle('on', a[k]); await save(); if (k === 'long') render(); return;
        }
        if (e.target.closest('[data-livetoggle]')) {
            const lv = $('ps-live'); const f = !lv.classList.contains('folded');
            lv.classList.toggle('folded', f);
            try { localStorage.setItem('uwu_ps_live_fold', f ? '1' : '0'); } catch (err) { }
            return;
        }
        const rm = e.target.closest('[data-rm]');
        if (rm) { x.apps.splice(Number(rm.dataset.rm), 1); await save(); render(); return; }
        const cp = e.target.closest('[data-copy]');
        if (cp) { copyText(cp.dataset.copy, cp); return; }
        const cc = e.target.closest('[data-copycode]');
        if (cc) { copyText(WORKER_CODE, cc); return; }
        if (e.target.id === 'ps-app-add') {
            const v = $('ps-app-in').value.trim();
            if (!v) return;
            if (x.apps.some(a => a.toLowerCase() === v.toLowerCase())) { toast('已经有这个了'); return; }
            x.apps.push(v); await save(); render(); return;
        }
        if (e.target.id === 'ps-city-find') {
            const v = $('ps-city').value.trim(); const stt = $('ps-city-status');
            if (!v) { stt.textContent = '先填城市名'; stt.className = 'ps-status bad'; return; }
            e.target.disabled = true; stt.textContent = '查找中…'; stt.className = 'ps-status';
            try {
                const hit = await findCity(v);
                if (!hit) { stt.textContent = '没找到这个城市，换个写法试试（可以写拼音或英文）'; stt.className = 'ps-status bad'; }
                else { x.city = hit.city; x.cityFull = hit.full; x.lat = hit.lat; x.lon = hit.lon; await save(); weather = null; await fetchWeather(true); stt.textContent = '已设置：' + hit.full; stt.className = 'ps-status ok'; render(); }
            } catch (err) { stt.textContent = '查找失败，网络不通或服务暂时不可用'; stt.className = 'ps-status bad'; }
            e.target.disabled = false; return;
        }
        if (e.target.id === 'ps-city-clear') { x.city = ''; x.cityFull = ''; delete x.lat; delete x.lon; weather = null; try { localStorage.removeItem(WX_KEY); } catch (err) { } await save(); render(); return; }
        if (e.target.id === 'ps-test') {
            x.url = $('ps-url').value.trim(); x.token = $('ps-token').value.trim(); await save();
            if (!configured()) { toast('先填地址和密钥'); return; }
            e.target.disabled = true; e.target.textContent = '检测中…';
            await refresh({ timeout: 8000 });
            e.target.disabled = false; e.target.textContent = '检测连接';
            $('ps-links').innerHTML = linkRows(); renderLive();
        }
    }

    window.setupPhoneStatusFeature = function () {
        try {
            injectUi();
            hook();
            if (!window.__psBound) {
                window.__psBound = true;
                document.addEventListener('toggle', (e) => {
        const d = e.target, k = d && d.dataset && d.dataset.psfold;
        if (k) { if (d.open) foldOpen.add(k); else foldOpen.delete(k); }
    }, true);
                bindCard();
                $('ps-x').addEventListener('click', closeSheet);
                $('ps-tabs').addEventListener('click', onBodyClick);
                $('ps-ov').addEventListener('click', (e) => { if (e.target.id === 'ps-ov') closeSheet(); });
                $('ps-body').addEventListener('click', async (e) => { await onBodyClick(e); bgSchedule(); });
                $('ps-body').addEventListener('change', async (e) => { await onBodyChange(e); bgSchedule(); });
                setTimeout(bgSchedule, 4000);
                document.addEventListener('visibilitychange', () => { if (!document.hidden) tick(); });
                window.addEventListener('focus', () => tick());
                setInterval(tick, POLL_MS);
                setTimeout(tick, 2500);
            }
            rowSub();
            // 聊天设置页可能是之后才注入的：补一次
            if (!$('setting-ps-enabled')) { let n = 0; const t = setInterval(() => { injectUi(); rowSub(); bindCard(); if ($('setting-ps-enabled') || ++n > 20) clearInterval(t); }, 1500); }
        } catch (e) { console.error('setupPhoneStatusFeature failed:', e); }
    };
    // 自启动：不用改 main.js。等 db 和聊天设置页都就绪后再挂载。
    try { if (typeof globalSettingKeys !== 'undefined' && Array.isArray(globalSettingKeys) && globalSettingKeys.indexOf('phoneStatus') < 0) globalSettingKeys.push('phoneStatus'); } catch (e) { }
    (function boot() {
        let n = 0;
        const t = setInterval(() => {
            n++;
            const ready = typeof db !== 'undefined' && db && Array.isArray(db.characters) && document.body;
            if (ready) { clearInterval(t); setTimeout(window.setupPhoneStatusFeature, 800); }
            else if (n > 120) clearInterval(t);
        }, 500);
    })();
    window.__ps = { refresh, describe: (st, share, fp, ad, cfg) => describe(st, share, !!fp, ad, cfg), processProactive, tick, get state() { return state; }, cfgOf, g };
})();
