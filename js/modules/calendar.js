// 共享日历：聊天拓展面板里的“日历”。用户和 char 都能给某一天添加/修改/删除事项，增减改都会通知对方。
// 数据存在每个私聊角色上：chat.calendarEvents = [{id, date:'YYYY-MM-DD', title, note, color, yearly, by:'user'|'char'}]
(function () {
    try { if (typeof globalSettingKeys !== 'undefined' && Array.isArray(globalSettingKeys) && globalSettingKeys.indexOf('calendarHoliday') < 0) globalSettingKeys.push('calendarHoliday'); } catch (e) { }
    const COLORS = ['#7aa7e6', '#f08ca0', '#7bc99a', '#f2b35e', '#a98be0', '#e86b6b', '#5cc4c4', '#8a8f98'];
    const DOT_SVG = (c, size) => `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" style="color:${c};font-size:${size || 18}px;flex-shrink:0;"><path d="M0 0h24v24H0z" fill="none" /><path fill="currentColor" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M13.23 12a1.23 1.23 0 1 1-2.46 0a1.23 1.23 0 0 1 2.46 0" /></svg>`;
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const clean = (s, n) => String(s || '').replace(/[\[\]|\r\n]+/g, ' ').trim().slice(0, n);
    const cnDate = ds => `${+ds.slice(0, 4)}年${+ds.slice(5, 7)}月${+ds.slice(8)}日`;

    function getChat() { return (typeof currentChatId !== 'undefined') ? db.characters.find(c => c.id === currentChatId) : null; }
    function events(chat) { if (!Array.isArray(chat.calendarEvents)) chat.calendarEvents = []; return chat.calendarEvents; }
    function isYearly(e) { return !!(e.yearly || e.kind === 'anniv'); } // 兼容旧版的“纪念日”
    function colorOf(e) { return e.color || (e.kind === 'anniv' ? COLORS[1] : COLORS[0]); }
    function normDate(s) {
        const m = String(s).match(/(\d{4})\D{1,2}(\d{1,2})\D{1,2}(\d{1,2})/);
        if (!m) return '';
        const d = new Date(+m[1], +m[2] - 1, +m[3]);
        return (d.getMonth() === +m[2] - 1 && d.getDate() === +m[3]) ? ymd(d) : '';
    }
    const toD = ds => new Date(ds.replace(/-/g, '/'));
    function span(e) { return (e.endDate && e.endDate > e.date) ? Math.round((toD(e.endDate) - toD(e.date)) / 864e5) : 0; }
    // 事项在 ds 这天对应的那一次（多日、每年重复都算）：返回 {start,end} 或 null
    function occurrence(e, ds) {
        const dur = span(e);
        if (!isYearly(e)) return (ds >= e.date && ds <= (dur ? e.endDate : e.date)) ? { start: e.date, end: dur ? e.endDate : e.date } : null;
        const y = +ds.slice(0, 4);
        for (const yy of [y, y - 1]) {
            if (yy < +e.date.slice(0, 4)) continue;
            const st = new Date(yy, +e.date.slice(5, 7) - 1, +e.date.slice(8)), s1 = ymd(st), en = ymd(new Date(st.getFullYear(), st.getMonth(), st.getDate() + dur));
            if (ds >= s1 && ds <= en) return { start: s1, end: en };
        }
        return null;
    }
    function eventsOn(chat, date) { return events(chat).filter(e => occurrence(e, date)); }
    const md = ds => `${+ds.slice(5, 7)}/${+ds.slice(8)}`;
    function rangeText(e) { return span(e) ? `${e.date}~${e.endDate}` : e.date; }
    function charName(chat) { return chat.remarkName || chat.realName; }
    function nameOf(e, chat) { return e.by === 'char' ? charName(chat) : (chat.myName || '我'); }
    function fmt(e) { return `${rangeText(e)} 「${e.title}」${e.note ? '（备注：' + e.note + '）' : ''}${isYearly(e) ? '（每年重复）' : ''}`; }
    function hashColor(t) { let h = 0; for (const ch of String(t)) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return COLORS[h % COLORS.length]; }

    function notifyBoth(chat, displayText, contextText) {
        const now = Date.now();
        const disp = { id: `msg_cal_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'system', content: `[system-display:${displayText}]`, timestamp: now, isContextDisabled: true };
        chat.history.push(disp);
        if (contextText) {
            const c = `[system: ${contextText}]`;
            chat.history.push({ id: `msg_context_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'user', content: c, parts: [{ type: 'text', text: c }], timestamp: now + 1 });
        }
        try { if (currentChatId === chat.id && typeof addMessageBubble === 'function') addMessageBubble(disp, chat.id, 'private'); } catch (e) { }
    }

    // ================= 节日（中国版：内置、不可编辑；开关在日历右上角的设置里） =================
    // db.calendarHoliday = { on:boolean }；每个聊天可单独关闭：chat.calendarHolidayAware === false
    const HOL_REGION = 'CN';
    const F = (m, d, name, key) => ({ t: 'f', m, d, name, key: key || name });                      // 固定日期
    const N = (m, n, w, name, key, off) => ({ t: 'n', m, n, w, name, key: key || name, off: off || 0 }); // 第 n 个星期 w（n=-1 为最后一个，w: 0 日 … 6 六）
    const L = (m, d, name, key) => ({ t: 'l', m, d, name, key: key || name });                      // 农历
    const S = (t, name, extra) => Object.assign({ t, name, key: name }, extra || {});               // 特殊：eve 除夕 / qm 清明 / dz 冬至 / easter 复活节
    const NY = F(1, 1, '元旦', 'ny');
    const HOL = {
        INTL: [NY, F(2, 14, '情人节'), F(4, 1, '愚人节'), S('easter', '复活节'), N(5, 2, 0, '母亲节', 'mother'), F(10, 31, '万圣节'), F(12, 24, '平安夜'), F(12, 25, '圣诞节'), F(12, 31, '跨年夜')],
        CN: [S('eve', '除夕'), L(1, 1, '春节'), L(1, 15, '元宵节'), L(2, 2, '龙抬头'), F(3, 8, '妇女节'), F(3, 12, '植树节'), S('qm', '清明节'), F(5, 1, '劳动节'), F(5, 4, '青年节'), F(5, 12, '护士节'), F(5, 20, '520'), F(6, 1, '儿童节'), F(6, 18, '618'), N(6, 3, 0, '父亲节', 'father'), L(5, 5, '端午节'), L(7, 7, '七夕'), L(7, 15, '中元节'), F(8, 1, '建军节'), L(8, 15, '中秋节'), L(9, 9, '重阳节'), F(9, 10, '教师节'), F(10, 1, '国庆节'), F(11, 11, '双十一'), S('dz', '冬至'), L(12, 8, '腊八节'), L(12, 23, '小年')]
    };
    const defaultHolCfg = () => ({ on: false });
    function holCfg() {
        const c = (typeof db !== 'undefined' && db.calendarHoliday) || null;
        return { on: !!(c && c.on), regions: [HOL_REGION, 'INTL'] };
    }
    function saveHolCfg(c) { db.calendarHoliday = { on: !!c.on }; holCache = {}; try { saveData(); } catch (e) { } }
    let holCache = {}, lunarCache = {};
    function lunarMap(y) {   // 公历 y 年里，每个「农历月-日」（非闰月）对应的公历日期
        if (lunarCache[y]) return lunarCache[y];
        const map = {};
        try {
            const f = new Intl.DateTimeFormat('en-u-ca-chinese', { month: 'numeric', day: 'numeric' });
            for (let i = 0; i < 366; i++) {
                const d = new Date(y, 0, 1 + i, 12); if (d.getFullYear() !== y) break;
                const p = f.formatToParts(d), mo = (p.find(x => x.type === 'month') || {}).value, da = +((p.find(x => x.type === 'day') || {}).value);
                if (/^\d+$/.test(mo || '')) { const k = (+mo) + '-' + da; if (!map[k]) map[k] = ymd(d); }
            }
        } catch (e) { }
        return lunarCache[y] = map;
    }
    function easterDate(y) {
        const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451), mo = Math.floor((h + l - 7 * m + 114) / 31), da = ((h + l - 7 * m + 114) % 31) + 1;
        return new Date(y, mo - 1, da);
    }
    const addDays = (ds, n) => { const d = toD(ds); d.setDate(d.getDate() + n); return ymd(d); };
    function holDate(h, y) {
        switch (h.t) {
            case 'f': return ymd(new Date(y, h.m - 1, h.d));
            case 'n': {
                let day;
                if (h.n > 0) { const first = new Date(y, h.m - 1, 1); day = 1 + ((h.w - first.getDay() + 7) % 7) + 7 * (h.n - 1); }
                else { const last = new Date(y, h.m, 0); day = last.getDate() - ((last.getDay() - h.w + 7) % 7); }
                return ymd(new Date(y, h.m - 1, day + (h.off || 0)));
            }
            case 'l': return lunarMap(y)[h.m + '-' + h.d] || '';
            case 'eve': { const n1 = lunarMap(y)['1-1']; return n1 ? addDays(n1, -1) : ''; }
            case 'qm': { const yy = y % 100; return ymd(new Date(y, 3, Math.floor(yy * 0.2422 + 4.81) - Math.floor((yy - 1) / 4))); }
            case 'dz': { const yy = y % 100; return ymd(new Date(y, 11, Math.floor(yy * 0.2422 + 21.94) - Math.floor((yy - 1) / 4))); }
            case 'cf': return ymd(new Date(y, 2, Math.floor(20.8431 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4))));
            case 'qf': return ymd(new Date(y, 8, Math.floor(23.2488 + 0.242194 * (y - 1980) - Math.floor((y - 1980) / 4))));
            case 'easter': { const e = easterDate(y); return ymd(new Date(e.getFullYear(), e.getMonth(), e.getDate() + (h.off || 0))); }
        }
        return '';
    }
    function holYear(y) {   // { 'YYYY-MM-DD': [{name,key,region,rname}] }
        const cfg = holCfg(), ck = y + '|' + cfg.regions.join(',');
        if (holCache[ck]) return holCache[ck];
        const out = {}, order = cfg.regions.filter(r => r !== 'INTL').concat(cfg.regions.includes('INTL') ? ['INTL'] : []);   // 地区自己的叫法优先，通用的垫底
        order.forEach(r => (HOL[r] || []).forEach(h => {
            const ds = holDate(h, y);
            if (!ds || +ds.slice(0, 4) !== y) return;
            const arr = out[ds] || (out[ds] = []);
            if (!arr.some(x => x.key === h.key)) arr.push({ name: h.name, key: h.key, region: r, rname: '节日' });
        }));
        return holCache[ck] = out;
    }
    function holidaysOn(ds) { return holCfg().on ? (holYear(+ds.slice(0, 4))[ds] || []) : []; }
    function holidayPrompt(character) {
        try {
            if (!holCfg().on || character.calendarHolidayAware === false) return '';
            const t0 = new Date(); t0.setHours(0, 0, 0, 0);
            const rows = [];
            for (let i = 0; i <= 3; i++) {
                const ds = ymd(new Date(t0.getTime() + i * 864e5));
                holidaysOn(ds).forEach(h => rows.push(`- ${i === 0 ? '今天' : i === 1 ? '明天' : i + '天后'}（${md(ds)}）：${h.name}`));
            }
            if (!rows.length) return '';
            return `[节日提醒·按人设和世界观自然决定提不提，别生硬报幕]\n${rows.join('\n')}\n\n`;
        } catch (e) { return ''; }
    }

    window.CalendarHolidays = { on: holidaysOn, year: holYear, config: holCfg, save: saveHolCfg };

    // —— 给 prompt 用：当前共享日历 ——
    window.calendarPromptText = function (character) {
        let base = '';
        try {
            const list = (character.calendarEvents || []);
            if (list.length) {
                const today = new Date(); today.setHours(0, 0, 0, 0);
                const from = ymd(today), to = ymd(new Date(today.getTime() + 60 * 86400000));
                const rows = list.filter(e => isYearly(e) || ((span(e) ? e.endDate : e.date) >= from && e.date <= to))
                    .sort((a, b) => a.date.localeCompare(b.date)).slice(0, 25)
                    .map(e => `- ${rangeText(e)}${isYearly(e) ? '（每年）' : ''} ${e.title}${e.note ? '（' + e.note + '）' : ''}【${e.by === 'char' ? '你添加' : character.myName + '添加'}】`);
                if (rows.length) base = `[共享日历·与${character.myName}共用，临近或相关时才提]\n${rows.join('\n')}\n\n`;
            }
        } catch (e) { }
        return base + holidayPrompt(character);
    };

    // 日期或日期范围：2026-11-06 / 2026-11-06~2026-11-09 / 2026-11-06~11-09 / 11月6日至9日
    function splitRange(d) {
        const parts = String(d).split(/\s*(?:[~～至到]|—|–)\s*/);
        const start = normDate(parts[0]); if (!start) return { start: '', end: '' };
        let end = '';
        if (parts[1]) {
            const t = parts[1].trim();
            if (/^\d{4}\D/.test(t)) end = normDate(t);
            else { const m = t.match(/^(\d{1,2})\D+(\d{1,2})/); const m2 = t.match(/^(\d{1,2})日?$/);
                if (m) end = normDate(`${start.slice(0, 4)}-${m[1]}-${m[2]}`);
                else if (m2) end = normDate(`${start.slice(0, 7)}-${m2[1]}`); }
        }
        return { start, end: (end && end > start) ? end : '' };
    }
    // —— AI 指令：[xx添加了日历事项：日期|标题|备注|每年] / [xx删除了日历事项：日期|标题] ——
    window.calendarApplyAiCommands = function (chat, text) {
        if (!chat || typeof text !== 'string' || !/日[历曆歷]事[项項]/.test(text)) return text;
        let changed = false;
        const addRe = /[\[【][^\[\]【】]*?(?:添加|新增|加入)了?日[历曆歷]事[项項]\s*[：:]\s*([^|\]]+?)\s*\|\s*([^|\]]+?)\s*(?:\|\s*([^|\]】]*?)\s*)?(?:\|\s*([^|\]】]*?)\s*)?[\]】]/g;
        const delRe = /[\[【][^\[\]【】]*?[删刪]除了?日[历曆歷]事[项項]\s*[：:]\s*([^|\]]+?)\s*\|\s*([^|\]】]+?)\s*[\]】]/g;
        text = text.replace(addRe, (all, d, title, note, flag) => {
            const rg = splitRange(d), date = rg.start; title = clean(title, 30);
            if (!date || !title) return '';
            // 备注和“每年”两栏顺序不固定：含“每年/重复”的当作重复标记
            let n = note || '', f = flag || '';
            if (/每年|重复|yearly/i.test(n) && !/每年|重复|yearly/i.test(f)) { const t = n; n = f; f = t; }
            const yearly = /每年|重复|yearly/i.test(f) || /纪念日|生日/.test(title);
            if (events(chat).some(e => e.date === date && e.title === title)) return '';
            events(chat).push({ id: 'cal_' + Date.now() + Math.random().toString(36).slice(2, 6), date, title, note: clean(n, 60), color: hashColor(title), yearly, by: 'char', ...(rg.end ? { endDate: rg.end } : {}) });
            changed = true;
            notifyBoth(chat, `${charName(chat)}在日历添加了：${rg.end ? date + '~' + rg.end : date} ${title}`, null);
            return '';
        });
        text = text.replace(delRe, (all, d, title) => {
            const date = splitRange(d).start; title = clean(title, 30);
            const list = events(chat);
            const i = list.findIndex(e => e.date === date && (e.title === title || e.title.includes(title) || title.includes(e.title)));
            if (i < 0) return '';
            const ev = list.splice(i, 1)[0]; changed = true;
            notifyBoth(chat, `${charName(chat)}从日历删除了：${ev.date} ${ev.title}`, null);
            return '';
        });
        if (changed) { try { saveData(); } catch (e) { } refreshIfOpen(); }
        return text.replace(/\n{3,}/g, '\n\n');
    };

    // —— UI ——
    let view = null, sel = null, formOpen = false, editId = null, formColor = COLORS[0], searchOpen = false, searchText = '';
    function css() {
        if (document.getElementById('cal-style')) return;
        const st = document.createElement('style'); st.id = 'cal-style';
        st.textContent = `
        #cal-modal{align-items:center;justify-content:center;}
        #cal-modal .cal-win{position:relative;width:84%;max-width:330px;box-sizing:border-box;height:74%;max-height:74%;display:flex;flex-direction:column;overflow:hidden;
            padding:0;border-radius:22px;background:#fbfbfc;box-shadow:0 18px 50px rgba(0,0,0,.22);animation:calSheet .28s cubic-bezier(.2,.8,.2,1);}
        @keyframes calSheet{from{transform:scale(.94) translateY(8px);opacity:0}to{transform:none;opacity:1}}
        #cal-modal .cal-win.editing .cal-grid{display:none;}
        #cal-modal .cal-grab{display:none;}
        #cal-modal .cal-top{display:flex;align-items:flex-end;justify-content:space-between;padding:14px 14px 6px;flex:none;}
        #cal-modal .cal-year{font-size:10px;letter-spacing:.14em;color:#9aa3a6;line-height:1;}
        #cal-modal .cal-month{font-size:21px;font-weight:700;color:var(--text-color,#2a3032);line-height:1.15;margin-top:3px;letter-spacing:.02em;}
        #cal-modal .cal-tools{display:flex;align-items:center;gap:6px;padding-bottom:3px;}
        #cal-modal .cal-ic,#cal-modal .cal-pill{border:0;background:#eff1f2;color:#5b6568;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;font-family:inherit;padding:0;-webkit-tap-highlight-color:transparent;}
        #cal-modal .cal-ic{width:27px;height:27px;border-radius:50%;font-size:16px;line-height:1;}
        #cal-modal .cal-pill{height:27px;padding:0 11px;border-radius:14px;font-size:11px;}
        #cal-modal .cal-ic:active,#cal-modal .cal-pill:active{background:#e3e6e8;}
        #cal-modal .cal-ic.on{background:var(--primary-color);color:var(--text-color,#2a3032);}
        #cal-modal .cal-search{padding:0 14px 6px;flex:none;}
        #cal-modal .cal-search input{margin:0;border-radius:12px;background:#f1f3f4;border:0;height:32px;padding:0 12px;font-size:12px;}
        #cal-modal .cal-grid{display:grid;grid-template-columns:repeat(7,1fr);text-align:center;padding:0 8px;flex:none;}
        #cal-modal .cal-wd{font-size:10px;color:#a3abae;padding:4px 0 2px;letter-spacing:.06em;}
        #cal-modal .cal-wd:first-child,#cal-modal .cal-wd:last-child{color:#d9928f;}
        #cal-modal .cal-days{touch-action:pan-y;row-gap:2px;}
        #cal-modal .cal-days.slide-l{animation:calSlideL .24s ease;}
        #cal-modal .cal-days.slide-r{animation:calSlideR .24s ease;}
        @keyframes calSlideL{from{opacity:.2;transform:translateX(30px)}to{opacity:1;transform:none}}
        @keyframes calSlideR{from{opacity:.2;transform:translateX(-30px)}to{opacity:1;transform:none}}
        #cal-modal .cal-day{position:relative;height:37px;display:flex;flex-direction:column;align-items:center;justify-content:flex-start;padding-top:3px;cursor:pointer;-webkit-tap-highlight-color:transparent;}
        #cal-modal .cal-num{width:25px;height:25px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:12px;color:#3a4346;transition:background .15s,color .15s,transform .15s;}
        #cal-modal .cal-day.out .cal-num{color:#cfd4d6;}
        #cal-modal .cal-day.today .cal-num{background:var(--primary-color);color:var(--text-color,#2a3032);font-weight:700;}
        #cal-modal .cal-day.sel .cal-num{background:var(--text-color,#2a3032);color:#fff;font-weight:700;transform:scale(1.04);box-shadow:0 4px 10px rgba(0,0,0,.18);}
        #cal-modal .cal-dots{display:flex;gap:2px;height:4px;margin-top:2px;justify-content:center;}
        #cal-modal .cal-dot{width:4px;height:4px;border-radius:50%;}
        #cal-modal .cal-days.has-hol .cal-day{height:43px;padding-top:2px;}
        #cal-modal .cal-hl{height:10px;line-height:10px;font-size:8px;color:#c4868d;max-width:100%;overflow:hidden;white-space:nowrap;margin-top:1px;letter-spacing:0;}
        #cal-modal .cal-day.out .cal-hl{opacity:.45;}
        #cal-modal .cal-ev.cal-hol{background:#f9f2f3;}
        #cal-modal .cal-ev.cal-hol .cal-ev-t{color:#8d5961;}
        #cal-modal .cal-up.cal-holup .cal-up-d{background:#f6ebed;}
        #cal-modal .cal-set{position:absolute;inset:0;z-index:5;background:#fbfbfc;display:none;flex-direction:column;border-radius:22px;}
        #cal-modal .cal-set-h{display:flex;align-items:center;justify-content:space-between;padding:16px 16px 8px;flex:none;}
        #cal-modal .cal-set-h b{font-size:16px;color:var(--text-color,#2a3032);letter-spacing:.04em;}
        #cal-modal .cal-set-b{flex:1;min-height:0;overflow-y:auto;padding:4px 16px 18px;}
        #cal-modal .cal-set-b .cal-yr{margin-top:0;padding:13px 0;border-bottom:1px solid #f0f1f2;font-size:13px;}
        #cal-modal .cal-set-b .cal-yr small{font-size:10px;line-height:1.5;margin-top:3px;max-width:200px;}
        #cal-modal .cal-set-tip{font-size:10px;color:#a3abae;line-height:1.7;margin-top:14px;}
        #cal-modal .cal-body{flex:1;min-height:0;overflow-y:auto;-webkit-overflow-scrolling:touch;margin-top:6px;padding:11px 13px 8px;background:#fff;border-radius:18px 18px 0 0;box-shadow:0 -1px 0 rgba(0,0,0,.04),0 -8px 24px rgba(0,0,0,.04);}
        #cal-modal .cal-dh{display:flex;align-items:center;gap:12px;margin-bottom:12px;}
        #cal-modal .cal-dn{font-size:26px;font-weight:700;line-height:1;color:var(--text-color,#2a3032);min-width:34px;text-align:center;}
        #cal-modal .cal-dw{font-size:12px;font-weight:600;color:#3a4346;}
        #cal-modal .cal-dm{font-size:10px;color:#9aa3a6;margin-top:2px;}
        #cal-modal .cal-cnt{margin-left:auto;font-size:10px;color:#8a9496;background:#f1f3f4;border-radius:10px;padding:3px 9px;white-space:nowrap;}
        #cal-modal .cal-ev{position:relative;display:flex;align-items:center;gap:8px;padding:8px 8px 8px 13px;margin-bottom:7px;border-radius:12px;font-size:12px;background:color-mix(in srgb,var(--c,#7aa7e6) 11%,#fff);overflow:hidden;font-size:14px;}
        #cal-modal .cal-bar{position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--c,#7aa7e6);}
        #cal-modal .cal-ev-main{flex:1;min-width:0;word-break:break-all;}
        #cal-modal .cal-ev-t{font-weight:600;color:#2f383b;line-height:1.35;}
        #cal-modal .cal-ev-tags{display:flex;flex-wrap:wrap;gap:5px;align-items:center;margin-top:5px;}
        #cal-modal .cal-who{display:inline-block;font-size:9px;padding:1px 7px;border-radius:8px;background:#fff;color:#6d777a;box-shadow:0 0 0 1px rgba(0,0,0,.05);}
        #cal-modal .cal-ev small{color:#8a9496;font-size:10px;}
        #cal-modal .cal-note{font-size:10px;color:#7d878a;margin-top:4px;line-height:1.5;}
        #cal-modal .cal-ev-act{display:flex;gap:2px;flex:none;}
        #cal-modal .cal-act{width:26px;height:26px;border:0;border-radius:50%;background:transparent;color:#98a1a4;display:inline-flex;align-items:center;justify-content:center;cursor:pointer;padding:0;}
        #cal-modal .cal-act:active{background:rgba(0,0,0,.06);}
        #cal-modal .cal-act.del{color:#df8b88;}
        #cal-modal .cal-empty{text-align:center;color:#a3abae;font-size:11px;padding:18px 0 10px;line-height:1.7;}
        #cal-modal .cal-empty svg{display:block;margin:0 auto 6px;color:#d3d8da;}
        #cal-modal .cal-sec{font-size:10px;letter-spacing:.1em;color:#a3abae;margin:14px 0 6px;}
        #cal-modal .cal-up{display:flex;align-items:center;gap:12px;padding:8px 2px;cursor:pointer;}
        #cal-modal .cal-up-d{flex:none;width:38px;text-align:center;border-radius:12px;padding:5px 0 4px;background:color-mix(in srgb,var(--c,#7aa7e6) 14%,#fff);}
        #cal-modal .cal-up-d b{display:block;font-size:13px;line-height:1.1;color:#2f383b;}
        #cal-modal .cal-up-d span{font-size:9px;color:#8a9496;}
        #cal-modal .cal-up-t{min-width:0;font-size:12px;color:#3a4346;}
        #cal-modal .cal-up-t small{display:block;color:#9aa3a6;font-size:10px;margin-top:2px;}
        #cal-modal .cal-hit{cursor:pointer;}
        #cal-modal .cal-foot{flex:none;padding:6px 13px 9px;background:#fff;}
        #cal-modal .cal-add{width:100%;height:36px;border:0;border-radius:18px;background:var(--text-color,#2a3032);color:#fff;font-size:13px;font-family:inherit;letter-spacing:.06em;cursor:pointer;box-shadow:0 8px 18px rgba(0,0,0,.16);}
        #cal-modal .cal-add:active{transform:scale(.98);}
        #cal-modal .cal-form{background:#f6f7f8;border-radius:15px;padding:11px;margin-top:2px;}
        #cal-modal .cal-form label.cal-lb{display:block;font-size:10px;color:#8a9496;margin:9px 0 0;letter-spacing:.04em;}
        #cal-modal input[type=text],#cal-modal input[type=date]{border:0;border-radius:12px;padding:0 10px;font-size:12px;box-sizing:border-box;width:100%;margin-top:5px;background:#fff;height:33px;font-family:inherit;color:#2f383b;}
        #cal-modal input[type=date]{min-width:0;max-width:100%;display:block;-webkit-appearance:none;appearance:none;padding:0 6px;font-size:11px;}
        #cal-modal input[type=date]::-webkit-date-and-time-value{text-align:left;min-width:0;}
        #cal-modal .cal-sw{display:flex;gap:9px;margin-top:10px;align-items:center;flex-wrap:wrap;}
        #cal-modal .cal-sw span{width:21px;height:21px;border-radius:50%;cursor:pointer;box-sizing:border-box;transition:transform .12s;}
        #cal-modal .cal-sw span.on{box-shadow:0 0 0 2px #fff,0 0 0 4px currentColor;transform:scale(1.05);}
        #cal-modal .cal-yr{display:flex;align-items:center;justify-content:space-between;margin-top:11px;font-size:11px;color:#4b5659;}
        #cal-modal .cal-yr small{display:block;color:#9aa3a6;font-size:9px;margin-top:1px;}
        #cal-modal .cal-sws{position:relative;width:44px;height:26px;flex:none;}
        #cal-modal .cal-sws input{position:absolute;inset:0;opacity:0;margin:0;width:100%;height:100%;z-index:2;cursor:pointer;}
        #cal-modal .cal-sws i{position:absolute;inset:0;border-radius:13px;background:#d9dee0;transition:background .2s;}
        #cal-modal .cal-sws i::after{content:'';position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:50%;background:#fff;box-shadow:0 1px 3px rgba(0,0,0,.2);transition:transform .2s;}
        #cal-modal .cal-sws input:checked + i{background:var(--text-color,#2a3032);}
        #cal-modal .cal-sws input:checked + i::after{transform:translateX(18px);}
        #cal-modal .cal-fbtn{display:flex;gap:8px;margin-top:16px;}
        #cal-modal .cal-fbtn button{height:34px;border:0;border-radius:17px;font-size:12px;font-family:inherit;cursor:pointer;}
        #cal-modal .cal-save{flex:1;background:var(--text-color,#2a3032);color:#fff;}
        #cal-modal .cal-cancel{flex:0 0 88px;background:#e9ecee;color:#5b6568;}
        html[data-ui="dark"] #cal-modal .cal-set{background:#2b2b2b;}
        html[data-ui="dark"] #cal-modal .cal-set-h b{color:#e0e0e0;}
        html[data-ui="dark"] #cal-modal .cal-ev.cal-hol{background:#35292b;}
        html[data-ui="dark"] #cal-modal .cal-ev.cal-hol .cal-ev-t{color:#e3b9bf;}
        html[data-ui="dark"] #cal-modal .cal-hl{color:#d49aa1;}
        `;
        document.head.appendChild(st);
    }
    function ensureModal() {
        if (document.getElementById('cal-modal')) return;
        css();
        document.body.insertAdjacentHTML('beforeend', `
        <div id="cal-modal" class="modal-overlay"><div class="modal-window cal-win">
            <div class="cal-grab"></div>
            <div class="cal-top">
                <div><div class="cal-year"></div><div class="cal-month"></div></div>
                <div class="cal-tools">
                    <button type="button" class="cal-ic" data-act="search" title="搜索"><svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg></button>
                    <button type="button" class="cal-pill" data-nav="today">今天</button>
                    <button type="button" class="cal-ic" data-nav="-1" aria-label="上个月">‹</button>
                    <button type="button" class="cal-ic" data-nav="1" aria-label="下个月">›</button>
                    <button type="button" class="cal-ic" data-act="hset" title="节日设置" aria-label="节日设置"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg></button>
                </div>
            </div>
            <div class="cal-search" style="display:none;"><input type="text" class="cal-q" placeholder="搜索事项，或输入日期如 2026-12-25 / 12-25"></div>
            <div class="cal-grid cal-weekdays"></div>
            <div class="cal-grid cal-days"></div>
            <div class="cal-body cal-detail"></div>
            <div class="cal-foot"></div>
            <div class="cal-set"></div>
        </div></div>`);
        const m = document.getElementById('cal-modal');
        m.addEventListener('click', e => {
            if (e.target === m) { m.classList.remove('visible'); return; }
            const t = e.target;
            const nav = t.closest('[data-nav]');
            if (nav) {
                if (nav.dataset.nav === 'today') { view = new Date(); view.setDate(1); sel = ymd(new Date()); closeForm(); render(); }
                else shiftMonth(+nav.dataset.nav);
                return;
            }
            if (t.closest('[data-act="search"]')) {
                searchOpen = !searchOpen; searchText = '';
                m.querySelector('.cal-search').style.display = searchOpen ? 'block' : 'none';
                m.querySelector('.cal-q').value = '';
                const sb = t.closest('[data-act="search"]'); if (sb) sb.classList.toggle('on', searchOpen);
                if (searchOpen) m.querySelector('.cal-q').focus();
                render(); return;
            }
            if (t.closest('[data-act="hset"]')) { openHolSet(); return; }
            if (t.closest('[data-hact="close"]')) { closeHolSet(); return; }
            const day = t.closest('.cal-day');
            if (day) { sel = day.dataset.date; closeForm(); render(); return; }
            const hit = t.closest('.cal-hit');
            if (hit) { jumpTo(hit.dataset.date); return; }
            const sw = t.closest('.cal-sw span');
            if (sw) { formColor = sw.dataset.c; m.querySelectorAll('.cal-sw span').forEach(x => x.classList.toggle('on', x === sw)); return; }
            const del = t.closest('.cal-act.del'); if (del) { removeEvent(del.dataset.id); return; }
            const ed = t.closest('.cal-act.edit'); if (ed) { openForm(ed.dataset.id); return; }
            if (t.closest('.cal-show')) { openForm(null); return; }
            if (t.closest('.cal-cancel')) { closeForm(); render(); return; }
            if (t.closest('.cal-save')) saveForm();
        });
        m.addEventListener('change', e => {
            const t = e.target;
            if (!t.closest('.cal-set')) return;
            const cfg = holCfg();
            if (t.classList.contains('cal-hs-on')) cfg.on = t.checked;
            else if (t.classList.contains('cal-hs-aware')) { const chat = getChat(); if (chat) { chat.calendarHolidayAware = t.checked; try { saveData(); } catch (_) { } } return; }
            saveHolCfg(cfg);
        });
        m.querySelector('.cal-q').addEventListener('input', e => {
            searchText = e.target.value.trim();
            const d = parseDateQuery(searchText);
            if (d) jumpTo(d, true);
            render();
        });
        // 左右滑动切换月份（向左滑=下个月，向右滑=上个月）
        let tx = 0, ty = 0, tracking = false;
        const sw = m.querySelector('.cal-days'), swWd = m.querySelector('.cal-weekdays');
        [sw, swWd].forEach(el => {
            el.addEventListener('touchstart', e => { if (e.touches.length !== 1) { tracking = false; return; } tracking = true; tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
            el.addEventListener('touchend', e => {
                if (!tracking) return; tracking = false;
                const t = e.changedTouches[0], dx = t.clientX - tx, dy = t.clientY - ty;
                if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) { e.preventDefault(); shiftMonth(dx < 0 ? 1 : -1); }
            });
        });
        m.querySelector('.cal-weekdays').innerHTML = ['日', '一', '二', '三', '四', '五', '六'].map(d => `<div class="cal-wd">${d}</div>`).join('');
    }
    function openHolSet() {
        const m = document.getElementById('cal-modal'), chat = getChat(), cfg = holCfg();
        const box = m.querySelector('.cal-set');
        box.innerHTML = `<div class="cal-set-h"><b>节日设置</b><button type="button" class="cal-pill" data-hact="close">完成</button></div>
            <div class="cal-set-b">
                <div class="cal-yr"><div>显示节日<small>在日历上标出节日，是内置的，不占用你自己的事项</small></div><label class="cal-sws"><input type="checkbox" class="cal-hs-on" ${cfg.on ? 'checked' : ''}><i></i></label></div>
                <div class="cal-yr"><div>让 Ta 知道节日<small>节日当天和前 3 天，会提醒 Ta，由 Ta 按人设自然地提起。只对当前聊天生效</small></div><label class="cal-sws"><input type="checkbox" class="cal-hs-aware" ${chat && chat.calendarHolidayAware === false ? '' : 'checked'}><i></i></label></div>
                <div class="cal-set-tip">只做节日，不含放假和补班安排（那些每年由政府公布）。农历节日由系统自动换算。</div>
            </div>`;
        box.style.display = 'flex';
    }
    function closeHolSet() { const box = document.querySelector('#cal-modal .cal-set'); if (box) box.style.display = 'none'; render(); }
    function shiftMonth(d) {
        view = new Date(view.getFullYear(), view.getMonth() + d, 1);
        closeForm(); render();
        const g = document.querySelector('#cal-modal .cal-days');
        if (g) { g.classList.remove('slide-l', 'slide-r'); void g.offsetWidth; g.classList.add(d > 0 ? 'slide-l' : 'slide-r'); }
    }
    // 支持 2026-12-25 / 2026/12/25 / 12-25 / 12/25 / 12月25日
    function parseDateQuery(q) {
        let m = q.match(/^(\d{4})\D(\d{1,2})\D(\d{1,2})日?$/);
        if (m) return normDate(`${m[1]}-${m[2]}-${m[3]}`);
        m = q.match(/^(\d{1,2})\D(\d{1,2})日?$/);
        if (m) return normDate(`${(view || new Date()).getFullYear()}-${m[1]}-${m[2]}`);
        return '';
    }
    function jumpTo(ds, keepSearch) {
        const d = new Date(ds.replace(/-/g, '/'));
        view = new Date(d.getFullYear(), d.getMonth(), 1); sel = ds; closeForm();
        if (!keepSearch) { searchOpen = false; searchText = ''; const m = document.getElementById('cal-modal'); m.querySelector('.cal-search').style.display = 'none'; }
        render();
    }
    function closeForm() { formOpen = false; editId = null; }
    function openForm(id) {
        const chat = getChat(); if (!chat) return;
        // 正在用关键词搜索时点「添加事项」：先退出搜索结果，回到当天的视图再打开表单（搜日期的话本来就在当天视图，不用动）
        if (searchText && !parseDateQuery(searchText)) {
            searchText = '';
            const q = document.querySelector('#cal-modal .cal-q'); if (q) q.value = '';
            if (!sel) { const n = new Date(); sel = ymd(n); view = new Date(n.getFullYear(), n.getMonth(), 1); }
        }
        formOpen = true; editId = id;
        const ev = id ? events(chat).find(e => e.id === id) : null;
        formColor = ev ? colorOf(ev) : COLORS[0];
        render();
        const m = document.getElementById('cal-modal');
        if (ev) { m.querySelector('.cal-t').value = ev.title; m.querySelector('.cal-n').value = ev.note || ''; m.querySelector('.cal-d').value = ev.date; m.querySelector('.cal-e').value = span(ev) ? ev.endDate : ''; m.querySelector('.cal-y').checked = isYearly(ev); }
        else m.querySelector('.cal-t').focus();
    }
    const WD = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
    const IC_EDIT = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>';
    const IC_DEL = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/><path d="M10 11v6M14 11v6"/><path d="M9 6V4a1 1 0 0 1 1-1h4a1 1 0 0 1 1 1v2"/></svg>';
    const IC_EMPTY = '<svg viewBox="0 0 24 24" width="40" height="40" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="16" rx="4"/><path d="M8 3v4M16 3v4M3 10h18"/><path d="M9 15h6"/></svg>';
    function evCard(e, chat, ds) {
        const oc = ds ? occurrence(e, ds) : null;
        const tags = [`<span class="cal-who">${esc(nameOf(e, chat))}</span>`];
        if (oc && isYearly(e)) { const n = +oc.start.slice(0, 4) - +e.date.slice(0, 4); tags.push(`<small>${n > 0 ? '第' + n + '年' : '每年'}</small>`); }
        else if (!ds && isYearly(e)) tags.push('<small>每年</small>');
        if (oc && span(e)) { const n = Math.round((toD(ds) - toD(oc.start)) / 864e5) + 1; tags.push(`<small>${md(oc.start)}~${md(oc.end)} · 第${n}/${span(e) + 1}天</small>`); }
        return { tags: tags.join(''), color: colorOf(e) };
    }
    function render() {
        const chat = getChat(); if (!chat) return;
        const m = document.getElementById('cal-modal');
        m.querySelector('.cal-year').textContent = `${view.getFullYear()}`;
        m.querySelector('.cal-month').textContent = `${view.getMonth() + 1}月`;
        const first = new Date(view.getFullYear(), view.getMonth(), 1), start = new Date(first); start.setDate(1 - first.getDay());
        const today = ymd(new Date()); let h = '';
        const hcfg = holCfg();
        for (let i = 0; i < 42; i++) {
            const d = new Date(start); d.setDate(start.getDate() + i);
            if (i >= 35 && d.getMonth() !== view.getMonth()) break;   // 末行全是下个月就不画
            const ds = ymd(d), cols = eventsOn(chat, ds).map(colorOf).slice(0, 3);
            const hs = hcfg.on ? holidaysOn(ds) : [];
            h += `<div class="cal-day${d.getMonth() !== view.getMonth() ? ' out' : ''}${ds === today ? ' today' : ''}${ds === sel ? ' sel' : ''}" data-date="${ds}"><div class="cal-num">${d.getDate()}</div>${hcfg.on ? `<div class="cal-hl">${hs.length ? esc(hs[0].name.slice(0, 4)) : ''}</div>` : ''}<div class="cal-dots">${cols.map(c => `<i class="cal-dot" style="background:${c}"></i>`).join('')}</div></div>`;
        }
        m.querySelector('.cal-days').innerHTML = h;
        m.querySelector('.cal-days').classList.toggle('has-hol', hcfg.on);
        m.querySelector('.cal-win').classList.toggle('editing', !!formOpen);
        const det = m.querySelector('.cal-detail'), foot = m.querySelector('.cal-foot');
        foot.innerHTML = formOpen ? '' : '<button type="button" class="cal-add cal-show">＋ 添加事项</button>';
        // 搜索结果
        if (searchOpen && searchText && !parseDateQuery(searchText)) {
            const kw = searchText.toLowerCase();
            const hits = events(chat).filter(e => (e.title + ' ' + (e.note || '') + ' ' + e.date).toLowerCase().includes(kw)).sort((a, b) => a.date.localeCompare(b.date));
            const hhits = [];
            if (hcfg.on) [view.getFullYear(), view.getFullYear() + 1].forEach(y => { const ym = holYear(y); Object.keys(ym).sort().forEach(ds => ym[ds].forEach(hh => { if (hh.name.toLowerCase().includes(kw)) hhits.push({ ds, hh }); })); });
            const holRows = hhits.slice(0, 12).map(({ ds, hh }) => `<div class="cal-ev cal-hol cal-hit" data-date="${ds}" style="--c:#d9a0a8"><i class="cal-bar"></i><div class="cal-ev-main"><div class="cal-ev-t">${esc(hh.name)}</div><div class="cal-ev-tags"><span class="cal-who">${esc(hh.rname)}</span><small>${cnDate(ds)}</small></div></div></div>`).join('');
            det.innerHTML = `<div class="cal-sec" style="margin-top:0;">搜索结果 · ${hits.length + hhits.length}</div>` + holRows + (hits.length ? hits.map(e => {
                const c = evCard(e, chat, null);
                return `<div class="cal-ev cal-hit" data-date="${e.date}" style="--c:${c.color}"><i class="cal-bar"></i><div class="cal-ev-main"><div class="cal-ev-t">${esc(e.title)}</div><div class="cal-ev-tags">${c.tags}<small>${cnDate(e.date)}${span(e) ? '~' + cnDate(e.endDate) : ''}</small></div>${e.note ? `<div class="cal-note">${esc(e.note)}</div>` : ''}</div></div>`;
            }).join('') : (hhits.length ? '' : `<div class="cal-empty">${IC_EMPTY}没有找到相关事项</div>`));
            return;
        }
        if (!sel) { det.innerHTML = `<div class="cal-empty">${IC_EMPTY}点一个日期，查看或添加事项</div>`; return; }
        const evs = eventsOn(chat, sel), sd = toD(sel), hols = formOpen ? [] : holidaysOn(sel);
        let html = `<div class="cal-dh"><div class="cal-dn">${sd.getDate()}</div><div><div class="cal-dw">${WD[sd.getDay()]}${sel === today ? ' · 今天' : ''}</div><div class="cal-dm">${sd.getFullYear()}年${sd.getMonth() + 1}月</div></div>${evs.length ? `<span class="cal-cnt">${evs.length} 项</span>` : ''}</div>`;
        html += hols.map(hh => `<div class="cal-ev cal-hol" style="--c:#d9a0a8"><i class="cal-bar"></i><div class="cal-ev-main"><div class="cal-ev-t">${esc(hh.name)}</div><div class="cal-ev-tags"><span class="cal-who">${esc(hh.rname)}</span></div></div></div>`).join('');
        html += evs.length ? evs.map(e => {
            const c = evCard(e, chat, sel);
            return `<div class="cal-ev" style="--c:${c.color}"><i class="cal-bar"></i><div class="cal-ev-main"><div class="cal-ev-t">${esc(e.title)}</div><div class="cal-ev-tags">${c.tags}</div>${e.note ? `<div class="cal-note">${esc(e.note)}</div>` : ''}</div><div class="cal-ev-act"><button type="button" class="cal-act edit" data-id="${esc(e.id)}" aria-label="编辑">${IC_EDIT}</button><button type="button" class="cal-act del" data-id="${esc(e.id)}" aria-label="删除">${IC_DEL}</button></div></div>`;
        }).join('') : ((formOpen || hols.length) ? '' : `<div class="cal-empty">${IC_EMPTY}这天还没有安排</div>`);
        if (formOpen) {
            html += `<div class="cal-form"><input class="cal-t" type="text" maxlength="30" placeholder="事项标题" style="margin-top:0;">
                <input class="cal-n" type="text" maxlength="60" placeholder="备注（可不填）">
                <div style="display:flex;gap:8px;"><div style="flex:1;min-width:0;"><label class="cal-lb">开始日期</label><input class="cal-d" type="date" style="margin-top:4px;"></div><div style="flex:1;min-width:0;"><label class="cal-lb">结束日期（多日才填）</label><input class="cal-e" type="date" style="margin-top:4px;"></div></div>
                <label class="cal-lb">颜色</label>
                <div class="cal-sw">${COLORS.map(c => `<span data-c="${c}" class="${c === formColor ? 'on' : ''}" style="background:${c};color:${c};"></span>`).join('')}</div>
                <div class="cal-yr"><div>每年重复<small>生日、纪念日</small></div><label class="cal-sws"><input type="checkbox" class="cal-y"><i></i></label></div>
                <div class="cal-fbtn"><button type="button" class="cal-cancel">取消</button><button type="button" class="cal-save">${editId ? '保存修改' : '添加'}</button></div></div>`;
        } else {
            // 接下来的安排（未来 60 天内，每个事项只列最近一次；节日也会列进来，一共最多 4 条）
            const up = [], seen = new Set(), t0 = new Date(); t0.setHours(0, 0, 0, 0);
            for (let i = 0; i <= 60 && up.length < 4; i++) {
                const ds = ymd(new Date(t0.getTime() + i * 864e5));
                if (ds === sel) continue;
                eventsOn(chat, ds).forEach(e => { if (!seen.has(e.id) && up.length < 4) { seen.add(e.id); up.push({ e, ds }); } });
                holidaysOn(ds).forEach(hh => { if (up.length < 4) up.push({ hh, ds }); });
            }
            if (up.length) html += `<div class="cal-sec">接下来</div>` + up.map(({ e, hh, ds }) => { const d = toD(ds);
                if (hh) return `<div class="cal-up cal-hit cal-holup" data-date="${ds}" style="--c:#d9a0a8"><div class="cal-up-d"><b>${d.getDate()}</b><span>${d.getMonth() + 1}月</span></div><div class="cal-up-t">${esc(hh.name)}<small><span class="cal-who">${esc(hh.rname)}</span> ${WD[d.getDay()]}</small></div></div>`;
                return `<div class="cal-up cal-hit" data-date="${ds}" style="--c:${colorOf(e)}"><div class="cal-up-d"><b>${d.getDate()}</b><span>${d.getMonth() + 1}月</span></div><div class="cal-up-t">${esc(e.title)}<small><span class="cal-who">${esc(nameOf(e, chat))}</span> ${WD[d.getDay()]}${isYearly(e) ? ' · 每年' : ''}</small></div></div>`; }).join('');
        }
        det.innerHTML = html;
        if (formOpen && !editId) det.querySelector('.cal-d').value = sel;
    }
    function saveForm() {
        const chat = getChat(), m = document.getElementById('cal-modal'); if (!chat) return;
        const title = clean(m.querySelector('.cal-t').value, 30), note = clean(m.querySelector('.cal-n').value, 60);
        const date = normDate(m.querySelector('.cal-d').value), endRaw = m.querySelector('.cal-e').value, endDate = endRaw ? normDate(endRaw) : '', yearly = m.querySelector('.cal-y').checked;
        if (!title) { showToast('请先写标题'); return; }
        if (!date) { showToast('请选择日期'); return; }
        if (endDate && endDate < date) { showToast('结束日期不能早于开始日期'); return; }
        const me = chat.myName || '用户';
        if (editId) {
            const ev = events(chat).find(e => e.id === editId); if (!ev) return;
            const before = fmt(ev);
            Object.assign(ev, { title, note, date, yearly, color: formColor });
            if (endDate && endDate > date) ev.endDate = endDate; else delete ev.endDate;
            notifyBoth(chat, `你修改了日历事项：${rangeText(ev)} ${title}`, `${me}在共享日历修改了事项：${before} → ${fmt(ev)}`);
        } else {
            if (events(chat).some(e => e.date === date && e.title === title)) { showToast('这天已经有同名事项了'); return; }
            const ev = { id: 'cal_' + Date.now() + Math.random().toString(36).slice(2, 6), date, title, note, color: formColor, yearly, by: 'user' };
            if (endDate && endDate > date) ev.endDate = endDate;
            events(chat).push(ev);
            notifyBoth(chat, `你在日历添加了：${rangeText(ev)} ${title}`, `${me}在共享日历添加了事项：${fmt(ev)}`);
        }
        saveData(); closeForm();
        const d = new Date(date.replace(/-/g, '/')); view = new Date(d.getFullYear(), d.getMonth(), 1); sel = date;
        render();
    }
    function removeEvent(id) {
        const chat = getChat(); if (!chat) return;
        const list = events(chat), i = list.findIndex(e => e.id === id); if (i < 0) return;
        const ev = list[i];
        if (!confirm(`确定删除“${ev.title}”吗？${isYearly(ev) ? '（每年重复的事项所有年份都会删除）' : ''}`)) return;
        list.splice(i, 1);
        notifyBoth(chat, `你从日历删除了：${rangeText(ev)} ${ev.title}`, `${chat.myName || '用户'}从共享日历删除了事项：${fmt(ev)}`);
        saveData(); closeForm(); render();
    }
    function refreshIfOpen() { const m = document.getElementById('cal-modal'); if (m && m.classList.contains('visible')) render(); }
    function openCalendar() {
        if (currentChatType !== 'private') { showToast('日历目前只支持私聊'); return; }
        ensureModal();
        const now = new Date(); view = new Date(now.getFullYear(), now.getMonth(), 1); sel = ymd(now);
        closeForm(); searchOpen = false; searchText = '';
        const m = document.getElementById('cal-modal'); m.querySelector('.cal-search').style.display = 'none'; m.querySelector('.cal-q').value = '';
        render();
        m.classList.add('visible');
        try { if (typeof showPanel === 'function') showPanel('none'); } catch (err) { }
    }

    window.setupCalendarFeature = function () {
        const grid = document.querySelector('#chat-expansion-panel .expansion-grid');
        if (grid && !document.getElementById('calendar-btn')) {
            grid.insertAdjacentHTML('beforeend', `
            <div class="expansion-item" id="calendar-btn">
                <div class="expansion-item-icon">
                    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24" style="color:#555;"><path d="M0 0h24v24H0z" fill="none" /><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><rect width="20" height="18" x="2" y="4" rx="4" /><path d="M8 2v4m8-4v4M2 10h20" /></g></svg>
                </div>
                <span class="expansion-item-name">日历</span>
            </div>`);
            const btn = document.getElementById('calendar-btn'), rp = grid.querySelector('#red-packet-btn');
            if (rp) grid.insertBefore(btn, rp);
        }
        document.getElementById('calendar-btn')?.addEventListener('click', openCalendar);
    };
})();
