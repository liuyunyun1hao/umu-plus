// 天气与位置：给每个角色一个所在城市，聊天时知道当地天气与当地时间。
// 数据来自 Open-Meteo（免密钥）。移植思路参考 UwU 的 weather/location_time 模块，按 UmU 的结构重写。
(() => {
'use strict';

const CACHE_TTL = 180 * 60 * 1000;
const NAMES = {
    0: '晴', 1: '少云', 2: '多云', 3: '阴', 45: '有雾', 48: '雾凇',
    51: '小毛毛雨', 53: '毛毛雨', 55: '大毛毛雨', 56: '冻毛毛雨', 57: '冻毛毛雨',
    61: '小雨', 63: '中雨', 65: '大雨', 66: '冻雨', 67: '冻雨',
    71: '小雪', 73: '中雪', 75: '大雪', 77: '米雪',
    80: '小阵雨', 81: '阵雨', 82: '强阵雨', 85: '小阵雪', 86: '大阵雪',
    95: '雷阵雨', 96: '雷阵雨伴冰雹', 99: '强雷暴伴冰雹'
};

const $ = id => document.getElementById(id);
const esc = s => String(s ?? '').replace(/[&<>"']/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
const validZone = z => { try { if (!z) return ''; new Intl.DateTimeFormat('en', { timeZone: z }); return z; } catch (e) { return ''; } };

function state(c) {
    if (!c) return { enabled: true, city: '', country: '', lat: null, lon: null, timeZone: '', place: '', cache: null };
    const s = c.uwuWeather = Object.assign({ enabled: true, city: '', country: '', lat: null, lon: null, timeZone: '', place: '', cache: null }, c.uwuWeather || {});
    return s;
}

function timeZoneOf(c) {
    return validZone(state(c).timeZone) || validZone(state(c).cache?.timezone) || Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
}

function localTime(c, now = new Date()) {
    try {
        return new Intl.DateTimeFormat('zh-CN', {
            timeZone: timeZoneOf(c), month: 'long', day: 'numeric', weekday: 'long',
            hour: '2-digit', minute: '2-digit', hourCycle: 'h23'
        }).format(now);
    } catch (e) { return ''; }
}

function dayPeriod(c, now = new Date()) {
    let h = now.getHours();
    try {
        h = Number(new Intl.DateTimeFormat('en-GB', { timeZone: timeZoneOf(c), hour: '2-digit', hourCycle: 'h23' }).format(now));
    } catch (e) { }
    return h < 5 ? '凌晨' : h < 8 ? '清晨' : h < 11 ? '上午' : h < 13 ? '中午' : h < 17 ? '下午' : h < 19 ? '傍晚' : h < 23 ? '晚上' : '深夜';
}

function fresh(s) {
    return s.cache && Date.now() - s.cache.at < CACHE_TTL && s.cache.lat === s.lat && s.cache.lon === s.lon;
}

async function fetchJSON(url) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    try {
        const r = await fetch(url, { signal: ctl.signal, credentials: 'omit' });
        if (!r.ok) throw Error('天气服务返回 ' + r.status);
        const d = await r.json();
        if (d.error) throw Error(d.reason || '天气服务出错');
        return d;
    } finally { clearTimeout(timer); }
}

async function geocode(name) {
    const d = await fetchJSON('https://geocoding-api.open-meteo.com/v1/search?name=' + encodeURIComponent(name) + '&count=5&language=zh&format=json');
    return (d.results || []).map(r => ({
        name: r.name, admin: r.admin1 || '', country: r.country || '', code: r.country_code || '',
        lat: r.latitude, lon: r.longitude, timeZone: r.timezone || '', place: [r.name, r.admin1, r.country].filter(Boolean).join(' · ')
    }));
}

async function refresh(c, force = false) {
    const s = state(c);
    if (!s.enabled || s.lat == null || s.lon == null) return null;
    if (!force && fresh(s)) return s.cache;
    try {
        const url = 'https://api.open-meteo.com/v1/forecast?latitude=' + s.lat + '&longitude=' + s.lon
            + '&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,wind_speed_10m,is_day'
            + '&daily=temperature_2m_max,temperature_2m_min,precipitation_probability_max'
            + '&timezone=auto&forecast_days=1';
        const d = await fetchJSON(url);
        const cur = d.current || {}, day = (d.daily || {});
        const cache = {
            at: Date.now(), lat: s.lat, lon: s.lon, timezone: d.timezone || s.timeZone,
            temp: Math.round(cur.temperature_2m), feel: Math.round(cur.apparent_temperature),
            code: cur.weather_code, humidity: Math.round(cur.relative_humidity_2m),
            wind: Math.round(cur.wind_speed_10m), isDay: cur.is_day === 1,
            max: Math.round(day.temperature_2m_max?.[0]), min: Math.round(day.temperature_2m_min?.[0]),
            rain: day.precipitation_probability_max?.[0] ?? null
        };
        s.cache = cache;
        if (!s.timeZone && cache.timezone) s.timeZone = cache.timezone;
        if (typeof saveData === 'function') await saveData().catch(() => {});
        return cache;
    } catch (e) {
        s.cache = Object.assign({}, s.cache, { failed: Date.now(), error: e.message });
        return null;
    }
}

function describe(c, now = new Date()) {
    const s = state(c);
    const x = s.cache;
    if (!s.city || !x || x.failed) return '';
    const label = NAMES[x.code] || '天气不明';
    const parts = [label + (x.isDay === false && /晴|少云|多云/.test(label) ? '（夜）' : '')];
    if (x.temp != null) parts.push(x.temp + '°C');
    if (x.feel != null && x.temp != null && Math.abs(x.feel - x.temp) >= 2) parts.push('体感 ' + x.feel + '°C');
    if (x.max != null && x.min != null) parts.push('今日 ' + x.min + '~' + x.max + '°C');
    if (x.rain != null && x.rain >= 30) parts.push('降水概率 ' + x.rain + '%');
    if (x.humidity != null) parts.push('湿度 ' + x.humidity + '%');
    if (x.wind != null) parts.push('风速 ' + x.wind + 'km/h');
    return parts.join('，');
}

function promptText(c) {
    if (!c) return '';
    const s = state(c);
    if (s.enabled === false || !s.city) return '';
    const time = localTime(c);
    const tz = timeZoneOf(c);
    const wx = describe(c);
    if (!wx && !fresh(s)) void refresh(c);
    const lines = ['【' + (s.place || s.city) + '】'];
    if (time) lines.push('当地时间：' + time + '（' + dayPeriod(c) + '，时区 ' + tz + '）');
    if (wx) lines.push('现在天气：' + wx);
    else lines.push('现在天气：暂时没有取到（可在角色设置 → 天气与位置里刷新）');
    lines.push('这是角色所在地的日期、时间与天气，可自然参考，不必每句都提，也不要凭空编造与它矛盾的天气。');
    return '<当地天气>\n' + lines.join('\n') + '\n</当地天气>\n\n';
}

function defaultsUI() {
    return `
    <div id="wx-ov" class="modal-overlay wx-ov" aria-hidden="true">
      <div class="wx-sheet" role="dialog" aria-modal="true" aria-label="天气与位置">
        <div class="wx-head"><h3>天气与位置</h3><button type="button" class="wx-x" id="wx-x" aria-label="关闭">✕</button></div>
        <div class="wx-body" id="wx-body"></div>
      </div>
    </div>`;
}

let editingId = null;

async function render() {
    const body = $('wx-body');
    if (!body) return;
    const c = db.characters.find(x => x.id === editingId);
    if (!c) return;
    const s = state(c);
    body.innerHTML = `
      <p class="wx-note">角色住在哪个城市，聊天时就知道那儿的天气和当地日期。<br>天气来自 Open-Meteo，免密钥、不经过任何第三方；城市名会用于查询坐标，不会上传聊天内容。</p>
      <label class="wx-sw"><span>让 TA 知道当地天气</span><input type="checkbox" id="wx-en" ${s.enabled !== false ? 'checked' : ''}></label>
      <div class="wx-field"><label for="wx-city">所在城市</label>
        <div class="wx-row"><input id="wx-city" type="text" placeholder="例如：杭州 / 京都 / Paris" value="${esc(s.city || '')}" autocomplete="off">
        <button type="button" class="wx-btn" id="wx-find">查找并设置</button></div>
        <div class="wx-hint" id="wx-hint">${s.city ? esc('当前：' + (s.place || s.city) + (s.timeZone ? ' · ' + s.timeZone : '')) : '还没设置城市'}</div>
      </div>
      <div class="wx-pick" id="wx-pick"></div>
      <div class="wx-card">
        <div class="wx-card-line" id="wx-now">${s.city ? esc(describe(c) || '还没有天气数据，点下面刷新') : '设置城市后再刷新'}</div>
        <div class="wx-card-line wx-muted" id="wx-time">${s.city ? esc(localTime(c) + ' · ' + dayPeriod(c)) : ''}</div>
        <div class="wx-actions">
          <button type="button" class="wx-btn" id="wx-refresh">刷新天气</button>
          <button type="button" class="wx-btn ghost" id="wx-clear">清除城市</button>
        </div>
      </div>
      <p class="wx-note">提示：角色时区默认取城市坐标的时区，也可以在保存后由当地日期决定书影音里体验时长。</p>`;
}

async function choose(g) {
    const c = db.characters.find(x => x.id === editingId);
    if (!c) return;
    const s = state(c);
    Object.assign(s, {
        city: g.name || s.city, country: g.country || '', lat: g.lat, lon: g.lon,
        timeZone: validZone(g.timeZone) || s.timeZone, place: g.place || g.name, cache: null
    });
    s.place = g.place || g.name;
    await saveData();
    const pick = $('wx-pick');
    if (pick) pick.innerHTML = '';
    const hint = $('wx-hint');
    if (hint) hint.textContent = '已设置：' + (g.place || g.name);
    await refresh(c, true);
    await render();
}

async function search() {
    const input = $('wx-city');
    const pick = $('wx-pick');
    if (!input || !pick) return;
    const q = input.value.trim();
    if (!q) return;
    const hint = $('wx-hint');
    if (hint) hint.textContent = '正在查找…';
    try {
        const list = await geocode(q);
        if (!list.length) { hint.textContent = '没有找到这个地名，换个说法试试'; return; }
        if (list.length === 1 || (list[0].name === q && list.filter(x => x.country === list[0].country).length === 1)) {
            await choose(list[0]);
            return;
        }
        hint.textContent = '找到多个地方，选一个：';
        pick.innerHTML = '';
        for (const g of list) {
            const b = document.createElement('button');
            b.type = 'button';
            b.className = 'wx-pick-item';
            b.textContent = g.place;
            b.onclick = () => choose(g).catch(e => showToast(e.message || '设置失败'));
            pick.append(b);
        }
    } catch (e) {
        hint.textContent = e.message || '查找失败';
    }
}

function bind() {
    if (!editingId) return;
    const c = db.characters.find(x => x.id === editingId);
    if (!c) return;
    const s = state(c);
    const en = $('wx-en');
    if (en) en.onchange = async () => { s.enabled = en.checked; await saveData(); };
    const find = $('wx-find');
    if (find) find.onclick = () => search().catch(e => showToast(e.message));
    const refreshBtn = $('wx-refresh');
    if (refreshBtn) refreshBtn.onclick = async () => {
        if (!s.city) return showToast('先设置城市');
        refreshBtn.disabled = true;
        await refresh(c, true);
        refreshBtn.disabled = false;
        await render();
    };
    const clear = $('wx-clear');
    if (clear) clear.onclick = async () => {
        Object.assign(s, { city: '', country: '', lat: null, lon: null, place: '', cache: null });
        await saveData();
        await render();
    };
    const input = $('wx-city');
    if (input) input.onkeydown = e => { if (e.key === 'Enter') { e.preventDefault(); search().catch(err => showToast(err.message)); } };
}

function open(c) {
    if (!c) return showToast('请先进入一个单人聊天');
    editingId = c.id;
    state(c);
    const ov = $('wx-ov');
    if (ov) { ov.classList.add('visible'); ov.setAttribute('aria-hidden', 'false'); }
    render().then(async () => {
        bind();
        await refresh(c);
        const s = state(c);
        const now = $('wx-now'), time = $('wx-time');
        if (now && s.city) now.textContent = describe(c) || '还没有天气数据，点下面刷新';
        if (time && s.city) time.textContent = localTime(c) + ' · ' + dayPeriod(c);
        if (s.cache?.error && now) now.textContent = '取天气失败：' + s.cache.error;
    });
}

function close() {
    editingId = null;
    const ov = $('wx-ov');
    if (ov) { ov.classList.remove('visible'); ov.setAttribute('aria-hidden', 'true'); }
    refreshCard();
}

function refreshCard() {
    const card = document.querySelector('.feature-card[data-feature="weather"]');
    if (!card) return;
    const c = db.characters.find(x => x.id === currentChatId);
    const s = state(c);
    const desc = card.querySelector('.feature-card-desc');
    if (desc) desc.textContent = s.city ? (s.city + (s.cache?.temp != null && fresh(s) ? ' · ' + s.cache.temp + '°C' : '')) : '设置角色所在城市';
    const sw = card.querySelector('input');
    if (sw && c) sw.checked = s.enabled !== false;
    card.classList.toggle('is-on', !!(c && s.enabled !== false && s.city));
}

function injectCard() {
    const grid = document.querySelector('.feature-grid.fc-tiles');
    if (!grid || grid.querySelector('.feature-card[data-feature="weather"]')) { if (grid) refreshCard(); return; }
    const card = document.createElement('div');
    card.className = 'feature-card';
    card.dataset.feature = 'weather';
    card.innerHTML = `
      <div class="feature-card-header">
        <div class="feature-card-icon"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M17.5 19a4.5 4.5 0 0 0 .4-8.98A6.5 6.5 0 0 0 5.2 11.2 4 4 0 0 0 6 19z"></path><path d="M8 19v2M12 19v3M16 19v2"></path></svg></div>
        <label class="kkt-switch"><input type="checkbox" id="setting-weather-enabled"><span class="kkt-slider"></span></label>
      </div>
      <div class="feature-card-body">
        <div class="feature-card-title">天气与位置</div>
        <div class="feature-card-desc">设置角色所在城市</div>
      </div>
      <button type="button" class="fc-more" data-wx-open="1" aria-label="详细设置"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg></button>`;
    const phone = grid.querySelector('.feature-card[data-feature="phone"]');
    if (phone) phone.after(card); else grid.append(card);
    refreshCard();
}

function bindCard() {
    if (window.__wxCardBound) return;
    window.__wxCardBound = true;
    document.addEventListener('click', e => {
        const card = e.target && e.target.closest && e.target.closest('.feature-card[data-feature="weather"]');
        if (!card) return;
        if (e.target.closest('[data-wx-open]')) {
            e.stopImmediatePropagation();
            e.preventDefault();
            open(db.characters.find(x => x.id === currentChatId));
        }
    }, true);
    document.addEventListener('change', async e => {
        if (!e.target || e.target.id !== 'setting-weather-enabled') return;
        const c = db.characters.find(x => x.id === currentChatId);
        if (!c) return;
        const s = state(c);
        s.enabled = e.target.checked;
        await saveData();
        refreshCard();
        if (s.enabled && s.city) void refresh(c);
    }, true);
    const ov = document.getElementById('wx-ov');
    if (ov) ov.addEventListener('click', e => { if (e.target === ov || e.target.id === 'wx-x') close(); });
}

function setup() {
    try {
        if (typeof document === 'undefined') return;
        if (!document.getElementById('wx-ov')) document.body.insertAdjacentHTML('beforeend', defaultsUI());
        bindCard();
        injectCard();
        if (!document.querySelector('.feature-card[data-feature="weather"]')) {
            let n = 0;
            const t = setInterval(() => {
                injectCard();
                if (document.querySelector('.feature-card[data-feature="weather"]') || ++n > 20) clearInterval(t);
            }, 1200);
        }
        // 切到聊天设置页时刷新卡片上的城市/温度
        if (!window.__wxSwitchWrapped && typeof window.switchScreen === 'function') {
            window.__wxSwitchWrapped = true;
            const orig = window.switchScreen;
            window.switchScreen = function (id) {
                const r = orig.apply(this, arguments);
                if (id === 'chat-settings-screen') setTimeout(refreshCard, 80);
                return r;
            };
        }
        // 聊天设置页是后渲染的：一旦出现就补上天气卡
        const host = document.getElementById('chat-settings-screen');
        if (host && !host.__wxObserved) {
            host.__wxObserved = true;
            new MutationObserver(() => injectCard()).observe(host, { childList: true });
        }
        // 卡片文案跟着当前会话角色走：轻量轮询兜底（无卡片时立刻返回）
        setInterval(refreshCard, 3000);
        setInterval(injectCard, 5000);
        // 打开会话时在后台预热天气
        document.addEventListener('click', e => {
            if (!e.target.closest) return;
            if (!e.target.closest('#chat-list-item, .chat-list-item')) return;
            setTimeout(() => {
                const c = db.characters.find(x => x.id === currentChatId);
                if (c) void refresh(c);
            }, 800);
        }, true);
        setTimeout(() => { db.characters.forEach(c => { const s = state(c); if (s.enabled !== false && s.city && !fresh(s)) void refresh(c); }); }, 4000);
    } catch (e) { console.error('setupWeatherFeature failed:', e); }
}

window.weatherPromptText = promptText;
window.UwUWeather = {
    state, refresh, promptText, localTime, timeZoneOf, describe, geocode, open, setup, refreshCard,
    get(c) { return state(c); },
    async ensure(c) { return refresh(c); }
};

(function boot() {
    let n = 0;
    const t = setInterval(() => {
        n++;
        if (typeof db !== 'undefined' && db && Array.isArray(db.characters) && document.body) {
            clearInterval(t);
            setTimeout(setup, 1200);
        } else if (n > 120) clearInterval(t);
    }, 500);
})();
})();
