// --- 语音合成 (tts_fish.js)：Fish Audio / MiniMax / ElevenLabs 三选一 ---
// 放到 js/modules/tts_fish.js 即可（index.html 已经引用了这个路径）。
// 作用：点击聊天里的语音气泡 → 调用 Fish Audio 把转文字内容合成成声音并播放。
// 使用：
//   1) 打开某个角色的 聊天设置 → 功能，最下面会出现「语音」
//   2) 打开开关，点右上角的设置，先选「语音来源」（Fish Audio 或 MiniMax，每个角色各自选），再填 API Key 和这个角色的音色 ID，可点「试听」
//   3) 回到聊天，点语音气泡播放（再点停止）；原本的「展开转文字」照常保留
(function () {
    'use strict';

    const API_URL = 'https://api.fish.audio/compat/v1/audio/speech';   // OpenAI 兼容接口，浏览器可直连
    const DEFAULT_MODEL = 'fish-audio/s2.1-pro-free';
    const MM_DEFAULT_MODEL = 'speech-2.8-hd';
    const MM_BASES = { intl: 'https://api.minimax.io', cn: 'https://api.minimaxi.com' };
    const EL_DEFAULT_MODEL = 'eleven_multilingual_v2';
    const EL_BASE = 'https://api.elevenlabs.io';
    const LONG_PRESS_MS = 600;
    const SILENT_WAV = 'data:audio/wav;base64,UklGRiQAAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQAAAAA=';

    const cache = new Map();         // key -> blob url
    const blobOf = new Map();        // blob url -> blob（播放失败时改用 data URL，不能再 fetch blob 网址）
    let audioEl = null;
    let silentUnlock = false;          // 正在播放「解锁用的静音片段」时，忽略它的 ended/error 事件
    let playingBubble = null;
    let abortCtl = null;

    // ---------- 语音消息的说话要求（注入系统提示词）----------
    const DEFAULT_VOICE_PROMPT = '语音消息要像真人开口说话：口语化短句，可有语气词、停顿、轻微犹豫，用逗号、省略号控制节奏；不要书面语、括号动作、表情符号和颜文字（会被一字不差地念出来）；一条别太长，长内容拆成几条。';
    function voicePromptOf(chat) {
        const custom = String((chat && chat.fishVoicePrompt) || '').trim();
        const base = custom || DEFAULT_VOICE_PROMPT;
        const bi = (chat && chat.bilingualModeEnabled) ? '\n双语模式下语音也要写成：外语原文「中文翻译」；播放时只念原文，别因此省略译文。' : '';
        return base + bi;
    }
    // 由 chat_ai_prompt.js 调用：tt 版放在「消息格式库」的语音消息下面，uwu 版放在「互动功能」区（不再包装 generatePrivateSystemPrompt）
    window.fishVoicePromptText = function (character) {
        try { return (character && character.fishTtsEnabled) ? voicePromptOf(character) : ''; } catch (e) { return ''; }
    };

    // ---------- 设置读写 ----------
    function getChat() {
        try {
            if (typeof currentChatId === 'undefined' || !window.db) return null;
            return (db.characters || []).find(c => c.id === currentChatId) || null;
        } catch (e) { return null; }
    }
    // 每个角色各自选语音来源：chat.ttsProvider = 'fish'（默认） | 'minimax' | 'elevenlabs'
    function providerOf(chat) {
        const c = chat === undefined ? getChat() : chat;
        const p = c && c.ttsProvider;
        return (p === 'minimax' || p === 'elevenlabs') ? p : 'fish';
    }
    function pname(chat) { const p = providerOf(chat); return p === 'minimax' ? 'MiniMax' : (p === 'elevenlabs' ? 'ElevenLabs' : 'Fish Audio'); }
    // MiniMax 的 Key / 站点 / 自定义地址 / GroupId：双保险存储
    // 宿主的 saveData 似乎只保存已知字段，新增的顶层字段 db.minimaxKey 等重开就丢，
    // 所以改存进 db.apiSettings（已知会保存），并同时备份一份到 localStorage
    const MM_FIELDS = ['minimaxKey', 'minimaxRegion', 'minimaxCustomUrl', 'minimaxGroupId', 'elevenKey'];   // ElevenLabs 的 Key 也用同一套存法
    function mmGet(name) {
        const d = window.db || {};
        let v = d.apiSettings && d.apiSettings[name];
        if (v == null || v === '') { try { v = localStorage.getItem('tts_' + name); } catch (e) {} }
        if (v == null || v === '') v = d[name];   // 兼容旧版本曾经存在顶层的值
        return v == null ? '' : String(v);
    }
    function mmSet(name, val) {
        if (!window.db) return;
        db.apiSettings = db.apiSettings || {};
        db.apiSettings[name] = val;
        try { localStorage.setItem('tts_' + name, val); } catch (e) {}
        persist();
    }
    function getKey(chat) {
        const p = providerOf(chat);
        return String((window.db && (p === 'minimax' ? mmGet('minimaxKey') : (p === 'elevenlabs' ? mmGet('elevenKey') : db.fishAudioKey))) || '').trim();
    }
    function getVoiceId(chat) {
        const c = chat === undefined ? getChat() : chat;
        if (providerOf(c) === 'minimax') return String((c && c.minimaxVoiceId) || '').trim();
        if (providerOf(c) === 'elevenlabs') return String((c && c.elevenVoiceId) || '').trim();
        const raw = String((c && c.fishVoiceId) || '').trim();
        return raw ? parseVoiceId(raw) : '';
    }
    function getModel(chat) {
        const st = (window.db && db.apiSettings) || {};
        const p = providerOf(chat);
        if (p === 'elevenlabs') return String(st.elevenModel || EL_DEFAULT_MODEL);
        return p === 'minimax' ? String(st.minimaxModel || MM_DEFAULT_MODEL) : String(st.fishModel || DEFAULT_MODEL);
    }
    function getSpeed(chat) {
        const c = chat === undefined ? getChat() : chat;
        if (providerOf(c) === 'elevenlabs') {
            const ev = parseFloat(c && c.elevenSpeed);
            return (ev >= 0.7 && ev <= 1.2) ? ev : 1;   // ElevenLabs 语速范围 0.7~1.2
        }
        const v = parseFloat(c && c.minimaxSpeed);
        return (v >= 0.5 && v <= 2) ? v : 1;
    }
    // MiniMax 请求地址：国际站 / 国内站 / 自己填的中转地址
    function mmEndpoint() {
        const d = window.db || {};
        const region = mmGet('minimaxRegion') || 'intl';
        let url;
        if (region === 'custom') {
            url = String(mmGet('minimaxCustomUrl')).trim().replace(/\/+$/, '');
            if (!url) throw new Error('请先填 MiniMax 的自定义请求地址');
            if (!/t2a_v2/.test(url)) url += '/v1/t2a_v2';
        } else url = (MM_BASES[region] || MM_BASES.intl) + '/v1/t2a_v2';
        const gid = String(mmGet('minimaxGroupId')).trim();
        return gid ? url + (url.indexOf('?') < 0 ? '?' : '&') + 'GroupId=' + encodeURIComponent(gid) : url;
    }
    // 音色栏可填 ID，也可贴 Fish Audio 的分享链接（取链接最后一段当作 ID）
    function parseVoiceId(value) {
        const raw = String(value || '').trim();
        if (!raw) return '';
        if (!/^https?:\/\//i.test(raw)) return raw;
        let u;
        try { u = new URL(raw); } catch (err) { throw new Error('音色链接格式不对'); }
        if (!/fish\.audio$/i.test(u.hostname)) throw new Error('这不是 Fish Audio 的链接');
        const parts = u.pathname.split('/').filter(Boolean);
        if (!parts.length) throw new Error('链接里找不到音色 ID');
        return decodeURIComponent(parts[parts.length - 1]);
    }
    function isEnabled() {
        const chat = getChat();
        return !!(chat && chat.fishTtsEnabled);
    }
    function persist() {
        try { if (typeof saveData === 'function') saveData(); } catch (e) { console.warn('[fish] save failed', e); }
    }

    function toast(msg) {
        let el = document.getElementById('fish-tts-toast');
        if (!el) {
            el = document.createElement('div');
            el.id = 'fish-tts-toast';
            el.style.cssText = 'position:fixed;left:50%;bottom:90px;transform:translateX(-50%);max-width:80vw;' +
                'background:rgba(0,0,0,.78);color:#fff;padding:8px 14px;border-radius:14px;font-size:13px;' +
                'line-height:1.5;z-index:999999;pointer-events:none;transition:opacity .2s;opacity:0;word-break:break-all;';
            document.body.appendChild(el);
        }
        el.textContent = msg;
        el.style.opacity = '1';
        clearTimeout(el._t);
        el._t = setTimeout(() => { el.style.opacity = '0'; }, 3200);
    }

    // ---------- 聊天设置 → 功能 里的 UI ----------
    const SELECT_CSS = 'border:none;background:transparent;text-align:right;direction:rtl;appearance:none;-webkit-appearance:none;font-size:inherit;color:inherit;';
    const INPUT_CSS = 'border:none;background:transparent;text-align:right;width:100%;font-size:inherit;color:inherit;outline:none;';

    function buildUI() {
        const host = document.getElementById('tts-settings-host');
        if (!host || host.dataset.fishReady) return !!host;
        host.dataset.fishReady = '1';
        host.innerHTML =
            '<div class="kkt-group">' +
              '<div id="setting-fish-container">' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">语音来源</div>' +
                  '<div class="kkt-item-control">' +
                    '<select id="setting-tts-provider" style="' + SELECT_CSS + '">' +
                      '<option value="fish">Fish Audio</option>' +
                      '<option value="minimax">MiniMax</option>' +
                      '<option value="elevenlabs">ElevenLabs</option>' +
                    '</select>' +
                  '</div>' +
                '</div>' +
                // ---- Fish Audio ----
                '<div class="tts-only-fish">' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">API Key</div>' +
                  '<div class="kkt-item-control" style="flex:1;max-width:60%;">' +
                    '<input type="password" id="setting-fish-key" autocomplete="new-password" placeholder="Fish Audio API Key" style="' + INPUT_CSS + '">' +
                  '</div>' +
                '</div>' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">语音模型</div>' +
                  '<div class="kkt-item-control">' +
                    '<select id="setting-fish-model" style="' + SELECT_CSS + '">' +
                      '<option value="fish-audio/s2.1-pro-free">S2.1 Pro（免费版）</option>' +
                      '<option value="fish-audio/s2.1-pro">S2.1 Pro（付费）</option>' +
                      '<option value="fish-audio/s2-pro">S2 Pro（付费）</option>' +
                    '</select>' +
                  '</div>' +
                '</div>' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">音色 ID</div>' +
                  '<div class="kkt-item-control" style="flex:1;max-width:60%;">' +
                    '<input type="text" id="setting-fish-voice" autocomplete="off" placeholder="音色 ID 或分享链接（留空=默认）" style="' + INPUT_CSS + '">' +
                  '</div>' +
                '</div>' +
                '</div>' +
                // ---- MiniMax ----
                '<div class="tts-only-mm" style="display:none;">' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">API Key</div>' +
                  '<div class="kkt-item-control" style="flex:1;max-width:60%;">' +
                    '<input type="password" id="setting-mm-key" autocomplete="new-password" placeholder="MiniMax API Key" style="' + INPUT_CSS + '">' +
                  '</div>' +
                '</div>' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">接口地址</div>' +
                  '<div class="kkt-item-control">' +
                    '<select id="setting-mm-region" style="' + SELECT_CSS + '">' +
                      '<option value="intl">国际站 api.minimax.io</option>' +
                      '<option value="cn">国内站 api.minimaxi.com</option>' +
                      '<option value="custom">自定义（中转）</option>' +
                    '</select>' +
                  '</div>' +
                '</div>' +
                '<div class="kkt-item" id="setting-mm-custom-row" style="display:none;">' +
                  '<div class="kkt-item-label">自定义地址</div>' +
                  '<div class="kkt-item-control" style="flex:1;max-width:60%;">' +
                    '<input type="text" id="setting-mm-custom" autocomplete="off" placeholder="https://你的中转/v1/t2a_v2" style="' + INPUT_CSS + '">' +
                  '</div>' +
                '</div>' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">语音模型</div>' +
                  '<div class="kkt-item-control">' +
                    '<select id="setting-mm-model" style="' + SELECT_CSS + '">' +
                      '<option value="speech-2.8-hd">speech-2.8-hd（音质优先）</option>' +
                      '<option value="speech-2.8-turbo">speech-2.8-turbo（速度优先）</option>' +
                      '<option value="speech-2.6-hd">speech-2.6-hd</option>' +
                      '<option value="speech-2.6-turbo">speech-2.6-turbo</option>' +
                      '<option value="speech-02-hd">speech-02-hd</option>' +
                      '<option value="speech-02-turbo">speech-02-turbo</option>' +
                    '</select>' +
                  '</div>' +
                '</div>' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">音色 ID</div>' +
                  '<div class="kkt-item-control" style="flex:1;max-width:60%;">' +
                    '<input type="text" id="setting-mm-voice" autocomplete="off" placeholder="MiniMax 音色 ID（必填）" style="' + INPUT_CSS + '">' +
                  '</div>' +
                '</div>' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">语速</div>' +
                  '<div class="kkt-item-control" style="flex:1;max-width:40%;">' +
                    '<input type="number" id="setting-mm-speed" step="0.05" min="0.5" max="2" placeholder="1.0" style="' + INPUT_CSS + '">' +
                  '</div>' +
                '</div>' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">Group ID（选填）</div>' +
                  '<div class="kkt-item-control" style="flex:1;max-width:50%;">' +
                    '<input type="text" id="setting-mm-group" autocomplete="off" placeholder="旧账号才需要" style="' + INPUT_CSS + '">' +
                  '</div>' +
                '</div>' +
                '</div>' +
                // ---- ElevenLabs ----
                '<div class=\"tts-only-el\" style=\"display:none;\">' +
                '<div class=\"kkt-item\">' +
                  '<div class=\"kkt-item-label\">API Key</div>' +
                  '<div class=\"kkt-item-control\" style=\"flex:1;max-width:60%;\">' +
                    '<input type=\"password\" id=\"setting-el-key\" autocomplete=\"new-password\" placeholder=\"ElevenLabs API Key\" style=\"' + INPUT_CSS + '\">' +
                  '</div>' +
                '</div>' +
                '<div class=\"kkt-item\">' +
                  '<div class=\"kkt-item-label\">语音模型</div>' +
                  '<div class=\"kkt-item-control\">' +
                    '<select id=\"setting-el-model\" style=\"' + SELECT_CSS + '\">' +
                      '<option value=\"eleven_multilingual_v2\">Multilingual v2（音质稳定）</option>' +
                      '<option value=\"eleven_flash_v2_5\">Flash v2.5（速度快、便宜）</option>' +
                      '<option value=\"eleven_turbo_v2_5\">Turbo v2.5</option>' +
                      '<option value=\"eleven_v3\">v3（最有表现力）</option>' +
                      '<option value=\"eleven_v4\">v4（最新模型）</option>' +
                    '</select>' +
                  '</div>' +
                '</div>' +
                '<div class=\"kkt-item\">' +
                  '<div class=\"kkt-item-label\">音色 ID</div>' +
                  '<div class=\"kkt-item-control\" style=\"flex:1;max-width:60%;\">' +
                    '<input type=\"text\" id=\"setting-el-voice\" autocomplete=\"off\" placeholder=\"ElevenLabs Voice ID（必填）\" style=\"' + INPUT_CSS + '\">' +
                  '</div>' +
                '</div>' +
                '<div class=\"kkt-item\">' +
                  '<div class=\"kkt-item-label\">语速</div>' +
                  '<div class=\"kkt-item-control\" style=\"flex:1;max-width:40%;\">' +
                    '<input type=\"number\" id=\"setting-el-speed\" step=\"0.05\" min=\"0.7\" max=\"1.2\" placeholder=\"1.0（0.7~1.2）\" style=\"' + INPUT_CSS + '\">' +
                  '</div>' +
                '</div>' +
                '</div>' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">语音缓存</div>' +
                  '<div class="kkt-item-control">' +
                    '<span id="setting-fish-cache-info" style="color:#999;margin-right:10px;">…</span>' +
                    '<span id="setting-fish-cache-clear" style="cursor:pointer;color:var(--primary-color);">清除</span>' +
                  '</div>' +
                '</div>' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">通话朗读</div>' +
                  '<div class="kkt-item-control">' +
                    '<select id="setting-fish-callmode" style="' + SELECT_CSS + '">' +
                      '<option value="off">关闭</option>' +
                      '<option value="auto">自动播放</option>' +
                      '<option value="tap">点击气泡播放</option>' +
                    '</select>' +
                  '</div>' +
                '</div>' +
                '<div style="font-size:11px;color:#aaa;line-height:1.5;padding:0 16px 10px;">开启后，通话里 TA 说的每一句话都会调用所选的语音服务合成语音，会消耗你的对应额度（听过的句子会缓存，重听不再扣）。自动播放会一句一句连续念；点击气泡播放则只在你点的时候才合成，更省额度。通话中自动播放会临时启动音频保活，挂断后自动关闭。</div>' +
                '<div class="kkt-item" style="flex-direction:column;align-items:stretch;">' +
                  '<div id="setting-fish-prompt-head" style="display:flex;align-items:center;justify-content:space-between;gap:8px;cursor:pointer;">' +
                    '<div class="kkt-item-label">语音提示词</div>' +
                    '<span style="display:flex;align-items:center;gap:10px;">' +
                      '<span id="setting-fish-prompt-reset" style="display:none;cursor:pointer;color:var(--primary-color);font-size:12px;">恢复默认</span>' +
                      '<svg id="setting-fish-prompt-arrow" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#aaa" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" style="transition:transform .2s;"><path d="M6 9l6 6 6-6"/></svg>' +
                    '</span>' +
                  '</div>' +
                  '<div id="setting-fish-prompt-body" style="display:none;margin-top:8px;">' +
                  '<textarea id="setting-fish-prompt" rows="5" spellcheck="false" style="width:100%;box-sizing:border-box;border:1px solid rgba(128,128,128,0.25);border-radius:8px;padding:8px 10px;font-size:13px;line-height:1.5;background:transparent;color:inherit;resize:vertical;min-height:90px;font-family:inherit;"></textarea>' +
                  '<div style="font-size:11px;color:#aaa;margin-top:6px;line-height:1.5;">告诉 TA 发语音时怎么说话，会加进 TA 的提示词里。留空就用上面这段默认说明，写了就完全按你写的。</div>' +
                  '</div>' +
                '</div>' +
                '<div class="kkt-item">' +
                  '<div class="kkt-item-label">试听</div>' +
                  '<div class="kkt-item-control">' +
                    '<span id="setting-fish-test" style="cursor:pointer;color:var(--primary-color);">点击试听</span>' +
                  '</div>' +
                '</div>' +
              '</div>' +
            '</div>';

        const $ = id => document.getElementById(id);
        const sw = $('setting-fish-enabled');
        const keyIn = $('setting-fish-key'), voiceIn = $('setting-fish-voice'), testBtn = $('setting-fish-test');

        sw.addEventListener('change', () => {
            applyCard(sw.checked);
            const chat = getChat();
            if (chat) { chat.fishTtsEnabled = sw.checked; persist(); }
        });
        keyIn.addEventListener('input', () => {
            if (window.db) { db.fishAudioKey = keyIn.value.trim(); persist(); }
        });
        voiceIn.addEventListener('input', () => {
            const chat = getChat();
            if (chat) { chat.fishVoiceId = voiceIn.value.trim(); persist(); }
        });
        // ---- 语音来源 + MiniMax ----
        $('setting-tts-provider').addEventListener('change', (e) => {
            const chat = getChat();
            if (chat) { chat.ttsProvider = e.target.value; persist(); }
            applyProvider(e.target.value);
        });
        $('setting-mm-key').addEventListener('input', (e) => { mmSet('minimaxKey', e.target.value.trim()); });
        $('setting-mm-region').addEventListener('change', (e) => {
            mmSet('minimaxRegion', e.target.value);
            $('setting-mm-custom-row').style.display = e.target.value === 'custom' ? 'flex' : 'none';
        });
        $('setting-mm-custom').addEventListener('input', (e) => { mmSet('minimaxCustomUrl', e.target.value.trim()); });
        $('setting-mm-model').addEventListener('change', (e) => { if (window.db) { db.apiSettings = db.apiSettings || {}; db.apiSettings.minimaxModel = e.target.value; persist(); } });
        $('setting-mm-voice').addEventListener('input', (e) => { const chat = getChat(); if (chat) { chat.minimaxVoiceId = e.target.value.trim(); persist(); } });
        $('setting-mm-speed').addEventListener('input', (e) => { const chat = getChat(); if (chat) { chat.minimaxSpeed = e.target.value.trim(); persist(); } });
        $('setting-mm-group').addEventListener('input', (e) => { mmSet('minimaxGroupId', e.target.value.trim()); });
        // ---- ElevenLabs ----
        $('setting-el-key').addEventListener('input', (e) => { mmSet('elevenKey', e.target.value.trim()); });
        $('setting-el-model').addEventListener('change', (e) => { if (window.db) { db.apiSettings = db.apiSettings || {}; db.apiSettings.elevenModel = e.target.value; persist(); } });
        $('setting-el-voice').addEventListener('input', (e) => { const chat = getChat(); if (chat) { chat.elevenVoiceId = e.target.value.trim(); persist(); } });
        $('setting-el-speed').addEventListener('input', (e) => { const chat = getChat(); if (chat) { chat.elevenSpeed = e.target.value.trim(); persist(); } });
        $('setting-fish-prompt-head').addEventListener('click', (e) => {
            if (e.target.closest('#setting-fish-prompt-reset')) return;
            const body = $('setting-fish-prompt-body');
            const open = body.style.display === 'none';
            body.style.display = open ? 'block' : 'none';
            $('setting-fish-prompt-reset').style.display = open ? 'inline' : 'none';
            $('setting-fish-prompt-arrow').style.transform = open ? 'rotate(180deg)' : '';
        });
        const promptIn = $('setting-fish-prompt');
        promptIn.placeholder = DEFAULT_VOICE_PROMPT;
        promptIn.addEventListener('input', () => {
            const chat = getChat();
            if (chat) { chat.fishVoicePrompt = promptIn.value; persist(); }
        });
        $('setting-fish-prompt-reset').addEventListener('click', () => {
            promptIn.value = '';
            const chat = getChat();
            if (chat) { chat.fishVoicePrompt = ''; persist(); }
        });
        $('setting-fish-callmode').addEventListener('change', (e) => {
            const chat = getChat();
            if (chat) { chat.fishCallMode = e.target.value; persist(); }
        });
        const modelSel = $('setting-fish-model');
        modelSel.addEventListener('change', () => {
            if (window.db) { db.apiSettings = db.apiSettings || {}; db.apiSettings.fishModel = modelSel.value; persist(); }
        });
        $('setting-fish-cache-clear').addEventListener('click', async () => {
            if (!window.confirm('清除所有已缓存的语音？（之后再听会重新合成、重新扣额度）')) return;
            await clearCache();
            refreshCacheInfo();
            toast('语音缓存已清除');
        });
        testBtn.addEventListener('click', async () => {
            if (!getKey()) { toast('先填 ' + pname() + ' 的 API Key'); return; }
            unlockAudio();
            toast('合成中…');
            try {
                const url = await fetchAudio('你好呀，这是一条试听语音。', getChat());
                const a = ensureAudio();
                stopPlaying();
                await playUrl(a, url);
            } catch (err) { toast(describeError(err, getChat())); console.error('[TTS]', err); }
        });
        return true;
    }

    // 把当前聊天的值填进输入框（打开设置页 / 切到「功能」Tab 时调用）
    async function refreshCacheInfo() {
        const el = document.getElementById('setting-fish-cache-info');
        if (!el) return;
        const s = await cacheStats();
        el.textContent = (s.bytes / 1048576).toFixed(1) + ' MB';
    }

    function applyProvider(p) {
        const host = document.getElementById('tts-settings-host');
        if (!host) return;
        const mm = p === 'minimax', el11 = p === 'elevenlabs';
        host.querySelectorAll('.tts-only-fish').forEach(el => { el.style.display = (mm || el11) ? 'none' : ''; });
        host.querySelectorAll('.tts-only-mm').forEach(el => { el.style.display = mm ? '' : 'none'; });
        host.querySelectorAll('.tts-only-el').forEach(el => { el.style.display = el11 ? '' : 'none'; });
    }

    function applyCard(on) {
        const sw = document.getElementById('setting-fish-enabled');
        const card = sw && sw.closest('.feature-card');
        if (card) card.classList.toggle('is-on', !!on);
    }

    window.fishTtsRefresh = function (chat) {
        if (!buildUI()) return;
        chat = chat || getChat();
        const $ = id => document.getElementById(id);
        const sw = $('setting-fish-enabled');
        if (!sw) return;
        sw.checked = !!(chat && chat.fishTtsEnabled);
        applyCard(sw.checked);
        const card = sw.closest('.feature-card');
        const ttl = card && card.querySelector('.feature-card-title');
        if (ttl && ttl.textContent !== '语音') ttl.textContent = '语音';      // 卡片名：Fish Audio语音 → 语音
        const prov = providerOf(chat);
        $('setting-tts-provider').value = prov;
        applyProvider(prov);
        $('setting-mm-key').value = mmGet('minimaxKey');
        $('setting-mm-region').value = mmGet('minimaxRegion') || 'intl';
        $('setting-mm-custom').value = mmGet('minimaxCustomUrl');
        $('setting-mm-custom-row').style.display = $('setting-mm-region').value === 'custom' ? 'flex' : 'none';
        $('setting-mm-model').value = (window.db && db.apiSettings && db.apiSettings.minimaxModel) || MM_DEFAULT_MODEL;
        $('setting-mm-voice').value = (chat && chat.minimaxVoiceId) || '';
        $('setting-mm-speed').value = (chat && chat.minimaxSpeed) || '';
        $('setting-mm-group').value = mmGet('minimaxGroupId');
        $('setting-el-key').value = mmGet('elevenKey');
        $('setting-el-model').value = (window.db && db.apiSettings && db.apiSettings.elevenModel) || EL_DEFAULT_MODEL;
        $('setting-el-voice').value = (chat && chat.elevenVoiceId) || '';
        $('setting-el-speed').value = (chat && chat.elevenSpeed) || '';
        $('setting-fish-key').value = (window.db && db.fishAudioKey) || '';
        $('setting-fish-voice').value = (chat && chat.fishVoiceId) || '';
        $('setting-fish-prompt').value = (chat && chat.fishVoicePrompt) || '';
        $('setting-fish-model').value = (window.db && db.apiSettings && db.apiSettings.fishModel) || DEFAULT_MODEL;
        $('setting-fish-callmode').value = (chat && chat.fishCallMode) || 'off';
        refreshCacheInfo();
    };

    function initUI() {
        buildUI();
        try { const t = document.querySelector('.feature-card[data-feature="fish"] .feature-card-title'); if (t) t.textContent = '语音'; } catch (e) { }
        document.addEventListener('click', (e) => {
            const tab = e.target && e.target.closest && e.target.closest('[data-tab="setting-tab-func"]');
            if (tab) setTimeout(() => window.fishTtsRefresh(), 0);
            // 点卡片右上角 ⚙ 打开的底部弹层，标题是设置页在启动时记下的老名字，这里等它画出来后改成「语音设置」
            const more = e.target && e.target.closest && e.target.closest('.fc-more[data-target="tts-settings-host"]');
            if (more) setTimeout(() => {
                const t = document.querySelector('#fc-sheet .fc-sheet-title');
                if (t && /Fish Audio/.test(t.textContent)) t.textContent = '语音设置';
            }, 0);
        }, true);
    }
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', initUI);
    else initUI();

    // ---------- 播放 ----------
    function ensureAudio() {
        if (!audioEl) {
            audioEl = new Audio();
            audioEl.preload = 'auto';
            audioEl.addEventListener('ended', () => { if (!silentUnlock) stopPlaying(); });
            audioEl.addEventListener('error', () => { if (!silentUnlock && audioEl.getAttribute('src')) stopPlaying(); });
        }
        return audioEl;
    }

    let playResolve = null;
    function stopPlaying() {
        if (playResolve) { const r = playResolve; playResolve = null; try { r(); } catch (e) {} }
        if (abortCtl) { try { abortCtl.abort(); } catch (e) {} abortCtl = null; }
        if (audioEl) { try { audioEl.pause(); } catch (e) {} }
        if (playingBubble) {
            playingBubble.classList.remove('fish-playing', 'fish-loading');
            playingBubble.style.opacity = '';
            playingBubble = null;
        }
    }

    // iOS/Safari：必须在用户点击的同一个调用栈里先 play() 一次，之后异步拿到音频才允许播放
    function unlockAudio() {
        const a = ensureAudio();
        try {
            silentUnlock = true;
            a.src = SILENT_WAV;
            const p = a.play();
            if (p && p.catch) p.catch(() => {});
        } catch (e) {}
    }

    // ---------- 持久缓存：单独一个 IndexedDB，不在 app 的主数据库里，也不会进备份 ----------
    const IDB_NAME = 'uwu_fish_tts_cache';
    const IDB_STORE = 'audio';
    const MAX_ENTRIES = 300;                 // 最多保留多少句
    const MAX_BYTES = 150 * 1024 * 1024;     // 最多占用多少空间（超出就删最久没听的）
    let idbPromise = null;

    function openIdb() {
        if (idbPromise) return idbPromise;
        idbPromise = new Promise((resolve) => {
            try {
                if (typeof indexedDB === 'undefined') { resolve(null); return; }
                const req = indexedDB.open(IDB_NAME, 1);
                req.onupgradeneeded = () => {
                    const d = req.result;
                    if (!d.objectStoreNames.contains(IDB_STORE)) d.createObjectStore(IDB_STORE, { keyPath: 'key' });
                };
                req.onsuccess = () => resolve(req.result);
                req.onerror = () => resolve(null);
                req.onblocked = () => resolve(null);
            } catch (e) { resolve(null); }
        });
        return idbPromise;
    }

    function idbRun(mode, fn) {
        return openIdb().then(d => new Promise((resolve) => {
            if (!d) { resolve(null); return; }
            try {
                const tx = d.transaction(IDB_STORE, mode);
                const st = tx.objectStore(IDB_STORE);
                let out = null;
                fn(st, (v) => { out = v; });
                tx.oncomplete = () => resolve(out);
                tx.onerror = () => resolve(null);
                tx.onabort = () => resolve(null);
            } catch (e) { resolve(null); }
        }));
    }

    // 把「模型+音色+文字」变成一个短 key
    function hashKey(s) {
        let h1 = 0xdeadbeef, h2 = 0x41c6ce57;
        for (let i = 0; i < s.length; i++) {
            const c = s.charCodeAt(i);
            h1 = Math.imul(h1 ^ c, 2654435761);
            h2 = Math.imul(h2 ^ c, 1597334677);
        }
        h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
        h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
        return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36) + '_' + s.length;
    }

    function readBuf(blob) {
        return new Promise((resolve) => {
            try {
                const r = new FileReader();
                r.onload = () => resolve(r.result);
                r.onerror = () => resolve(null);
                r.readAsArrayBuffer(blob);
            } catch (e) { resolve(null); }
        });
    }

    // 缓存存成 ArrayBuffer（iOS Safari 存在 IndexedDB 里的 Blob 可能失效，读取时报「The object can not be found here」）
    async function idbGetAudio(key, sig) {
        let rec = null;
        await idbRun('readonly', (st, set) => { st.get(key).onsuccess = (e) => set(e.target.result || null); }).then(v => { rec = v; });
        if (!rec || rec.sig !== sig) return null;
        let buf = rec.buf || null;
        if (!buf && rec.blob) {
            buf = await readBuf(rec.blob);      // 旧格式：先确认读得出来
            if (!buf || buf.byteLength < 200) buf = null;
        }
        if (!buf || buf.byteLength < 200) {
            idbRun('readwrite', (st) => { st.delete(key); });   // 坏掉的缓存删掉，之后重新合成
            return null;
        }
        const out = new Blob([buf], { type: 'audio/mpeg' });
        idbRun('readwrite', (st) => { st.put({ key: key, sig: sig, buf: buf, size: buf.byteLength, ts: Date.now() }); });   // 记录最近听过的时间，旧格式顺便升级
        return out;
    }

    async function idbPutAudio(key, sig, blob) {
        const buf = await readBuf(blob);
        if (!buf || buf.byteLength < 200) return;
        await idbRun('readwrite', (st) => { st.put({ key: key, sig: sig, buf: buf, size: buf.byteLength, ts: Date.now() }); });
        trimCache();
    }

    // 超过上限时，删掉最久没听的
    async function trimCache() {
        const all = await idbRun('readonly', (st, set) => {
            const items = [];
            st.openCursor().onsuccess = (e) => {
                const c = e.target.result;
                if (c) { items.push({ key: c.value.key, size: c.value.size || 0, ts: c.value.ts || 0 }); c.continue(); }
                else set(items);
            };
        });
        if (!all) return;
        let total = all.reduce((n, x) => n + x.size, 0);
        if (all.length <= MAX_ENTRIES && total <= MAX_BYTES) return;
        all.sort((a, b) => a.ts - b.ts);
        const drop = [];
        let count = all.length;
        for (const it of all) {
            if (count <= MAX_ENTRIES && total <= MAX_BYTES) break;
            drop.push(it.key); count--; total -= it.size;
        }
        await idbRun('readwrite', (st) => { drop.forEach(k => st.delete(k)); });
    }

    async function cacheStats() {
        const r = await idbRun('readonly', (st, set) => {
            let n = 0, bytes = 0;
            st.openCursor().onsuccess = (e) => {
                const c = e.target.result;
                if (c) { n++; bytes += c.value.size || 0; c.continue(); }
                else set({ n: n, bytes: bytes });
            };
        });
        return r || { n: 0, bytes: 0 };
    }

    async function clearCache() {
        cache.forEach(u => { try { URL.revokeObjectURL(u); } catch (e) {} });
        cache.clear(); blobOf.clear();
        await idbRun('readwrite', (st) => { st.clear(); });
    }

    // 从错误响应里尽量找出一句可读的说明
    function pickMessage(x, depth) {
        if (typeof x === 'string') return x;
        if (!x || typeof x !== 'object' || (depth || 0) > 3) return '';
        for (const k of ['message', 'detail', 'error']) {
            if (k in x) {
                const r = pickMessage(x[k], (depth || 0) + 1);
                if (r) return r;
            }
        }
        return '';
    }
    async function readErrorText(res) {
        let raw = '';
        try { raw = await res.text(); } catch (e) { return ''; }
        try { return pickMessage(JSON.parse(raw)).slice(0, 160); }
        catch (e) { return raw.slice(0, 160); }
    }

    // iOS Safari 对没有型别/型别不对的 Blob 会报 NotSupportedError，统一标成 audio/mpeg
    function asMp3(blob) {
        if (!blob) return blob;
        return blob.type === 'audio/mpeg' ? blob : new Blob([blob], { type: 'audio/mpeg' });
    }
    function blobToDataUrl(blob) {
        return new Promise((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => resolve(r.result);
            r.onerror = () => reject(r.error || new Error('读取音频失败'));
            r.readAsDataURL(blob);
        });
    }
    // 播放；遇到 NotSupportedError（iOS 常见）就改用 data URL 再试一次；最终失败会带上诊断信息
    async function playUrl(a, url) {
        silentUnlock = false;
        a.src = url;
        try { a.currentTime = 0; } catch (e) {}
        try {
            await a.play();
            return;
        } catch (err) {
            if (!err || (err.name !== 'NotSupportedError' && err.name !== 'AbortError')) throw err;
            if (err.name === 'AbortError') throw err;
            console.warn('[TTS] blob url 播放失败，改用 data URL 重试', err);
            const blob = blobOf.get(url);
            let head = '', size = -1, type = '';
            try {
                if (blob) {
                    size = blob.size; type = blob.type;
                    const buf = await new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(r.result); r.onerror = rej; r.readAsArrayBuffer(blob.slice(0, 4)); });
                    head = Array.from(new Uint8Array(buf)).map(b => ('0' + b.toString(16)).slice(-2)).join('');
                }
            } catch (e2) {}
            try {
                if (!blob) throw err;
                a.src = await blobToDataUrl(asMp3(blob));
                try { a.currentTime = 0; } catch (e) {}
                await a.play();
            } catch (err2) {
                const e3 = new Error('播放失败（' + (err2 && err2.name) + '）：' + (err2 && err2.message) + ' ｜来源=' + providerOf() + ' 大小=' + size + ' 类型=' + type + ' 开头=' + head);
                e3.playFail = true;
                throw e3;
            }
        }
    }

    function hexToBlob(hex, type) {
        const clean = String(hex || '').replace(/[^0-9a-fA-F]/g, '');
        const n = clean.length >> 1, bytes = new Uint8Array(n);
        for (let i = 0; i < n; i++) bytes[i] = parseInt(clean.substr(i * 2, 2), 16);
        return new Blob([bytes], { type: type || 'audio/mpeg' });
    }

    // 合成一句话，返回可播放的 blob url。chat 决定用哪个来源、哪个音色；同一句话（同来源/模型/音色）会走缓存
    async function fetchAudio(text, chat, signal) {
        if (chat === undefined) chat = getChat();
        const prov = providerOf(chat), voiceId = getVoiceId(chat), model = getModel(chat);
        const speed = prov !== 'fish' ? getSpeed(chat) : 1;
        if (prov === 'minimax' && !voiceId) throw new Error('请先到 聊天设置 → 功能 填写 MiniMax 的音色 ID');
        if (prov === 'elevenlabs' && !voiceId) throw new Error('请先到 聊天设置 → 功能 填写 ElevenLabs 的音色 ID（Voice ID）');
        const sig = sigOf(prov, model, voiceId, speed, text);
        const cacheKey = sig;
        if (cache.has(cacheKey)) return cache.get(cacheKey);

        // 先看硬盘缓存：听过的句子重开 app 也不用重新合成
        const diskKey = hashKey(sig);
        const saved = await idbGetAudio(diskKey, sig);
        if (saved) {
            const sb = asMp3(saved);
            const u = URL.createObjectURL(sb);
            blobOf.set(u, sb);
            cache.set(cacheKey, u);
            return u;
        }

        const blob = asMp3(prov === 'minimax' ? await synthMiniMax(text, model, voiceId, speed, signal, chat)
            : (prov === 'elevenlabs' ? await synthEleven(text, model, voiceId, speed, signal, chat)
            : await synthFish(text, model, voiceId, signal, chat)));
        const url = URL.createObjectURL(blob);
        blobOf.set(url, blob);
        cache.set(cacheKey, url);
        idbPutAudio(diskKey, sig, blob);   // 不等它，失败也不影响播放
        return url;
    }
    // Fish 的缓存 key 保持老格式（已有的硬盘缓存继续有效）；MiniMax 另加前缀，互不串
    function sigOf(prov, model, voiceId, speed, text) {
        if (prov === 'elevenlabs') return 'eleven||' + model + '||' + voiceId + '||' + speed + '||' + text;
        return prov === 'minimax' ? ('minimax||' + model + '||' + voiceId + '||' + speed + '||' + text) : (model + '||' + voiceId + '||' + text);
    }

    async function synthFish(text, model, voiceId, signal, chat) {
        const body = { model: model, input: text, response_format: 'mp3' };
        if (voiceId) body.voice = voiceId;

        const res = await fetch(API_URL, {
            method: 'POST',
            signal: signal,
            headers: {
                'Authorization': 'Bearer ' + getKey(chat),
                'Content-Type': 'application/json',
                'Accept': 'audio/mpeg'
            },
            body: JSON.stringify(body)
        });

        if (!res.ok) {
            const err = new Error('HTTP ' + res.status);
            err.status = res.status;
            err.detail = await readErrorText(res);
            if (err.detail) err.message += '：' + err.detail;
            throw err;
        }
        const blob = new Blob([await res.arrayBuffer()], { type: 'audio/mpeg' });
        const ctype = res.headers.get('content-type') || '';
        if (blob.size < 200 || (ctype && !/audio|octet-stream/i.test(ctype))) {
            throw new Error('Fish Audio 返回的不是音频');
        }
        return blob;
    }

    // MiniMax T2A v2：POST /v1/t2a_v2，返回 JSON，音频是 hex 字符串（data.audio）
    async function synthMiniMax(text, model, voiceId, speed, signal, chat) {
        const body = {
            model: model,
            text: text,
            stream: false,
            output_format: 'hex',
            voice_setting: { voice_id: voiceId, speed: speed, vol: 1, pitch: 0 },
            audio_setting: { sample_rate: 32000, bitrate: 128000, format: 'mp3', channel: 1 }
        };
        const res = await fetch(mmEndpoint(), {
            method: 'POST',
            signal: signal,
            headers: { 'Authorization': 'Bearer ' + getKey(chat), 'Content-Type': 'application/json' },
            body: JSON.stringify(body)
        });
        let data = null, raw = '';
        try { raw = await res.text(); data = JSON.parse(raw); } catch (e) { }
        if (!res.ok) {
            const err = new Error('HTTP ' + res.status);
            err.status = res.status;
            err.detail = ((data && data.base_resp && data.base_resp.status_msg) || pickMessage(data) || raw || '').toString().slice(0, 160);
            if (err.detail) err.message += '：' + err.detail;
            throw err;
        }
        const br = data && data.base_resp;
        if (br && br.status_code) {
            const err = new Error('MiniMax 错误 ' + br.status_code + (br.status_msg ? '：' + br.status_msg : ''));
            err.mmCode = br.status_code;
            err.detail = br.status_msg || '';
            throw err;
        }
        const hex = data && data.data && data.data.audio;
        if (!hex) throw new Error('MiniMax 没有返回音频');
        const blob = hexToBlob(hex, 'audio/mpeg');
        if (blob.size < 200) throw new Error('MiniMax 返回的不是音频');
        return blob;
    }

    // ElevenLabs：POST /v1/text-to-speech/{voice_id}，用 xi-api-key，直接返回 mp3 二进制
    async function synthEleven(text, model, voiceId, speed, signal, chat) {
        const body = { text: text, model_id: model };
        // v3 不支持 speed；其余模型只有不是 1.0 时才带上
        if (model !== 'eleven_v3' && model !== 'eleven_v4' && speed && speed !== 1) body.voice_settings = { speed: speed };
        const url = EL_BASE + '/v1/text-to-speech/' + encodeURIComponent(voiceId) + '?output_format=mp3_44100_128';
        const res = await fetch(url, {
            method: 'POST',
            signal: signal,
            headers: { 'xi-api-key': getKey(chat), 'Content-Type': 'application/json', 'Accept': 'audio/mpeg' },
            body: JSON.stringify(body)
        });
        if (!res.ok) {
            const err = new Error('HTTP ' + res.status);
            err.status = res.status;
            err.elevenlabs = true;
            err.detail = await readErrorText(res);
            if (err.detail) err.message += '：' + err.detail;
            throw err;
        }
        const blob = new Blob([await res.arrayBuffer()], { type: 'audio/mpeg' });
        const ctype = res.headers.get('content-type') || '';
        if (blob.size < 200 || (ctype && !/audio|octet-stream/i.test(ctype))) throw new Error('ElevenLabs 返回的不是音频');
        return blob;
    }

    // 双语消息「外语原文「中文翻译」」只念原文：行尾的「…」或（…）里全是中文、前面是外语时，当作译文去掉
    const FOREIGN_RE = /[A-Za-z\u00C0-\u024F\u0400-\u04FF\u0E00-\u0E7F\u0600-\u06FF\u3040-\u30FF\uAC00-\uD7AF]/g;
    const HAN_RE = /[\u4E00-\u9FFF]/;
    function stripTranslation(t) {
        const s = String(t || '');
        const re = /「([^」]*)」|[（(]([^）)]*)[）)]/g;
        let out = '', from = 0, m;
        while ((m = re.exec(s))) {
            const inner = m[1] !== undefined ? m[1] : m[2];
            const before = s.slice(from, m.index);
            const after = s.slice(m.index + m[0].length);
            const atLineEnd = /^[ \t]*(?:\r?\n|$)/.test(after);
            const isTrans = atLineEnd && HAN_RE.test(inner) && !FOREIGN_RE.test(inner) && (before.match(FOREIGN_RE) || []).length >= 2;
            FOREIGN_RE.lastIndex = 0;
            out += isTrans ? before : before + m[0];
            from = m.index + m[0].length;
        }
        return out + s.slice(from);
    }
    function cleanText(t) {
        return stripTranslation(t)
            .replace(/\[[^\]]*\]/g, '')   // 去掉 [xxx] 这类标记
            .replace(/[（(][^）)]{0,30}[）)]/g, '')   // 括号里的动作、神态不念
            .replace(/\*[^*]{0,40}\*/g, '')          // *动作*
            .replace(/[\p{Extended_Pictographic}\uFE0F]/gu, '')   // 表情符号不念
            .replace(/\s+/g, ' ')
            .trim();
    }

    function describeError(err, chat) {
        if (err && err.playFail) return err.message;
        const nm = pname(chat);
        if (err && err.mmCode) {
            const c = err.mmCode, d = err.detail ? '：' + err.detail : '';
            if (c === 1004 || c === 2049) return 'MiniMax 的 API Key 不正确或已失效 (' + c + ')';
            if (c === 1008) return 'MiniMax 账户余额不足 (1008)';
            if (c === 1002 || c === 1039) return 'MiniMax 请求太频繁 (' + c + ')，等一下再试';
            if (c === 2013) return 'MiniMax 参数不对 (2013)' + d + '，多半是音色 ID 或模型不对';
            if (c === 2042) return '你没有权限使用这个音色 (2042)';
            return 'MiniMax 合成失败 (' + c + ')' + d;
        }
        if (err && err.elevenlabs) {
            const d = err.detail ? '：' + err.detail : '';
            if (err.status === 401) return 'ElevenLabs 的 API Key 不正确、已失效，或没开 Text to Speech 权限 (401)' + d;
            if (err.status === 402) return 'ElevenLabs 额度不够，或这个音色是库里的付费音色（免费账户的 API 不能用库音色，先把音色加进「我的音色」或升级）(402)';
            if (err.status === 404) return '找不到这个音色 ID (404)：请确认 Voice ID 正确，且已加到你账户的「我的音色」';
            if (err.status === 422) return 'ElevenLabs 参数不对 (422)' + d + '，多半是音色 ID、模型或语速超出范围';
            if (err.status === 429) return 'ElevenLabs 请求太频繁或并发超限 (429)，等一下再试';
        }
        if (err && err.status === 401) return 'API Key 不正确或已失效 (401)';
        if (err && err.status === 402) return '账户额度不够，或这个模型需要付费 (402)';
        if (err && err.status === 403) return '没有权限使用这个音色 (403)';
        if (err && err.status === 404) return '找不到这个模型或音色 (404)';
        if (err && err.status === 422) return '音色 ID 或参数不对 (422)：' + (err.message || '');
        if (err && err.status === 429) return '请求太频繁 (429)，等一下再试';
        if (err && err.status) return '合成失败：' + err.message;
        if (err && err.name === 'NotAllowedError') return '浏览器拦截了自动播放，再点一次试试';
        if (err && err.name === 'TypeError') return providerOf(chat) === 'minimax'
            ? '连不上 MiniMax：可能是网络，也可能是浏览器跨域限制。可以在设置里把「接口地址」换成国内站，或填自己的中转地址；把 F12 Console 红字发给我'
            : '无法连接 ' + nm + '，请检查网络；把 F12 Console 红字发给我';
        return err && err.message ? err.message : '无法连接 ' + nm + '，请检查网络；把 F12 Console 红字发给我';
    }

    // 只有对方（角色）发的语音才用 Fish Audio 朗读；我自己发的语音不连 Fish Audio
    function isMine(bubble) {
        const w = bubble && bubble.closest ? bubble.closest('.message-wrapper') : null;
        return !!(w && w.classList.contains('sent'));
    }

    async function playBubble(bubble) {
        if (isMine(bubble)) return;
        // 再点一次 = 停止
        if (playingBubble === bubble) { stopPlaying(); return; }
        stopPlaying();
        if (!isEnabled()) return;   // 没开 Fish Audio 的聊天：不提示，点击只展开 / 收起转文字

        const wrapper = bubble.closest('.message-wrapper');
        const tEl = wrapper && wrapper.querySelector('.voice-transcript');
        const text = cleanText(tEl ? tEl.textContent : '');
        if (!text) { toast('这条语音没有文字内容'); return; }

        const chatNow = getChat();
        if (!getKey(chatNow)) {
            toast('请到 聊天设置 → 功能 填写 ' + pname(chatNow) + ' 的 API Key');
            return;
        }

        console.info('[TTS ' + pname(chatNow) + '] 开始合成', { model: getModel(chatNow), voice: getVoiceId(chatNow) || '(默认)', chars: text.length });
        unlockAudio();
        playingBubble = bubble;
        bubble.classList.add('fish-loading');
        bubble.style.opacity = '.6';
        abortCtl = (typeof AbortController !== 'undefined') ? new AbortController() : null;
        const myBubble = bubble;

        try {
            const url = await fetchAudio(text, chatNow, abortCtl && abortCtl.signal);
            if (playingBubble !== myBubble) return;          // 期间被用户停止了
            const a = ensureAudio();
            myBubble.classList.remove('fish-loading');
            myBubble.classList.add('fish-playing');
            myBubble.style.opacity = '';
            await playUrl(a, url);
        } catch (err) {
            if (err && err.name === 'AbortError') return;
            console.error('[Fish Audio]', err && err.name, err && err.message, err);
            const msg = describeError(err, chatNow);
            toast(msg);
            if (playingBubble === myBubble) stopPlaying();
        }
    }

    // ---------- 事件：点击播放 ----------
    function bubbleOf(e) {
        return e.target && e.target.closest ? e.target.closest('.voice-bubble') : null;
    }

    // capture 阶段：不 stopPropagation，原来 chat.js 展开/收起转文字的点击逻辑照常运行
    document.addEventListener('click', function (e) {
        const b = bubbleOf(e);
        if (!b) return;
        if (isMine(b)) return;   // 我发的语音：只展开 / 收起转文字，不朗读
        // 多选模式下不要播放
        if (typeof isInMultiSelectMode !== 'undefined' && isInMultiSelectMode) return;
        playBubble(b);
    }, true);

    // ---------- 给通话用的接口 ----------
    // 接口名沿用 FishTTS（通话、收藏等模块都在用），内部会按角色选的语音来源分发
    window.FishTTS = {
        // 当前聊天的通话朗读方式：'off' | 'auto' | 'tap'（没开语音、没填 Key 一律 off）
        mode(chat) {
            if (!chat || !chat.fishTtsEnabled || !getKey(chat)) return 'off';
            const m = chat.fishCallMode;
            return (m === 'auto' || m === 'tap') ? m : 'off';
        },
        unlock() { unlockAudio(); },
        // 合成，返回音频 url；没有可念的文字时返回 null；失败会 throw
        async prepare(text, chat, signal) {
            const t = cleanText(text);
            if (!t) return null;
            return fetchAudio(t, chat, signal);
        },
        // 播放，播完 / 被 stop / 出错时 resolve（不会 reject）
        play(url) {
            return new Promise(resolve => {
                stopPlaying();
                const a = ensureAudio();
                playResolve = resolve;
                playUrl(a, url).catch(err => { console.warn('[TTS] 通话播放失败', err); stopPlaying(); });
            });
        },
        // 收藏用：只查硬盘缓存里有没有这句的音频（不会合成、不花额度）。没有返回 null
        async cachedBlob(text, chat) {
            const t = cleanText(text);
            if (!t) return null;
            const prov = providerOf(chat);
            const sig = sigOf(prov, getModel(chat), getVoiceId(chat), prov !== 'fish' ? getSpeed(chat) : 1, t);
            return idbGetAudio(hashKey(sig), sig);
        },
        // 收藏用：拿到音频 Blob（有缓存直接用，没有才合成）。没有可念的文字返回 null；失败会 throw
        async synthBlob(text, chat, signal) {
            if (!getKey(chat)) throw new Error('请先到 聊天设置 → 功能 填写 ' + pname(chat) + ' 的 API Key');
            const url = await this.prepare(text, chat, signal);
            if (!url) return null;
            return blobOf.get(url) || (await fetch(url)).blob();
        },
        speakable: cleanText,
        stop() { stopPlaying(); },
        describeError(err, chat) { return describeError(err, chat === undefined ? getChat() : chat); },
        provider: providerOf,
        toast,
        callPrompt(chat) {
            return this.mode(chat) === 'off' ? '' : voicePromptOf(chat);
        }
    };

    // 切换聊天时停止播放
    window.addEventListener('pagehide', stopPlaying);

    // 播放中的小动画（不依赖你现有的 css）
    const style = document.createElement('style');
    style.textContent =
        '.voice-bubble.fish-playing .play-icon{animation:fishPulse 1s ease-in-out infinite;}' +
        '@keyframes fishPulse{0%,100%{transform:scale(1);opacity:1}50%{transform:scale(1.25);opacity:.6}}' +
        '.vc-text-voice.vc-fish-tap{cursor:pointer;-webkit-tap-highlight-color:transparent;}' +
        '.vc-text-voice.vc-fish-loading{opacity:.6;}' +
        '.vc-text-voice.vc-fish-tap,.vc-text-voice.vc-fish-playing,.vc-text-voice.vc-fish-loading{outline:none;box-shadow:none;animation:none;}';
    document.head.appendChild(style);
})();
