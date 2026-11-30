// 健康：聊天拓展面板里的“健康”——经期记录 + 用药追踪。
// 数据是全局一份：db.healthData = { periods:[{id,start,end}], meds:[{id,name,dose,times:['08:00'],note,active}], logs:{ 'YYYY-MM-DD': { [medId]: ['08:00'] } } }
// 每个私聊各有一个开关 chat.healthShare：开了，char 才能在提示词里看到摘要，并可用指令帮忙记录。
(function () {
    'use strict';
    const PINK = '#f08ca0';
    const HEART_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none" /><g fill="none"><path fill="currentColor" d="M17.25 3.35c-1.8 0-3.27.9-4.23 1.8c-.55.52-.82.78-1.02.78s-.47-.26-1.02-.78a6.3 6.3 0 0 0-4.23-1.8C3.4 3.35.88 7.17 1.96 11.2c.98 3.67 6.36 6.72 9.25 9.4c.4.38.6.57.79.57s.4-.19.8-.56c2.88-2.69 8.26-5.74 9.24-9.41c1.08-4.04-1.44-7.86-4.79-7.86" opacity=".2" /><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M17.25 3.35c-1.8 0-3.27.9-4.23 1.8c-.55.52-.82.78-1.02.78s-.47-.26-1.02-.78a6.3 6.3 0 0 0-4.23-1.8C3.4 3.35.88 7.17 1.96 11.2c.98 3.67 6.36 6.72 9.25 9.4c.4.38.6.57.79.57s.4-.19.8-.56c2.88-2.69 8.26-5.74 9.24-9.41c1.08-4.04-1.44-7.86-4.79-7.86" /></g></svg>';
    const PILL_SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none" /><g fill="currentColor" fill-rule="evenodd" clip-rule="evenodd"><path d="m19.873 12.3l-8.033 7.998a5.678 5.678 0 0 1-8.012-8.047l8.033-7.998a5.678 5.678 0 0 1 8.012 8.047m-1.4-6.618a3.68 3.68 0 0 0-5.2-.012l-8.034 7.998a3.678 3.678 0 0 0 5.19 5.213l8.033-7.998a3.68 3.68 0 0 0 .012-5.201Z" /><path d="M8.118 8.524a1 1 0 0 1 1.414 0l6.05 6.05a1 1 0 0 1-1.414 1.414l-6.05-6.05a1 1 0 0 1 0-1.414" /></g></svg>';
    const pad = n => String(n).padStart(2, '0');
    const ymd = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
    const toD = s => new Date(String(s).replace(/-/g, '/'));
    const addDays = (s, n) => { const d = toD(s); d.setDate(d.getDate() + n); return ymd(d); };
    const diff = (a, b) => Math.round((toD(a) - toD(b)) / 864e5); // a - b 天数
    const md = s => `${+s.slice(5, 7)}月${+s.slice(8)}日`;
    const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
    const clean = (s, n) => String(s || '').replace(/[\[\]|\r\n]+/g, ' ').trim().slice(0, n);
    const today = () => ymd(new Date());
    const uid = p => p + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5);

    function hd() {
        if (!db.healthData || typeof db.healthData !== 'object') db.healthData = {};
        const h = db.healthData;
        if (!Array.isArray(h.periods)) h.periods = [];
        if (!Array.isArray(h.meds)) h.meds = [];
        if (!h.logs || typeof h.logs !== 'object') h.logs = {};
        return h;
    }
    function getChat() { return (typeof currentChatId !== 'undefined') ? db.characters.find(c => c.id === currentChatId) : null; }
    const charName = chat => chat.remarkName || chat.realName;

    // ---------- 经期统计 ----------
    function periodStats() {
        const ps = hd().periods.slice().sort((a, b) => a.start.localeCompare(b.start));
        const t = today();
        const starts = ps.map(p => p.start);
        const gaps = [];
        for (let i = 1; i < starts.length; i++) gaps.push(diff(starts[i], starts[i - 1]));
        const good = gaps.slice(-6).filter(g => g >= 15 && g <= 60);
        const cycle = good.length ? Math.round(good.reduce((a, b) => a + b, 0) / good.length) : 28;
        const durs = ps.filter(p => p.end && p.end >= p.start).map(p => diff(p.end, p.start) + 1).filter(d => d >= 1 && d <= 14);
        const dur = durs.length ? Math.round(durs.reduce((a, b) => a + b, 0) / durs.length) : 5;
        const last = ps[ps.length - 1] || null;
        let ongoing = null, day = 0;
        if (last) {
            const d0 = diff(t, last.start);
            if (d0 >= 0 && ((!last.end && d0 <= 14) || (last.end && t <= last.end))) { ongoing = last; day = d0 + 1; }
        }
        const next = last ? addDays(last.start, cycle) : '';
        return { ps, last, cycle, dur, ongoing, day, next, estimated: !good.length, daysTo: next ? diff(next, t) : null };
    }
    function periodSummary() {
        const s = periodStats();
        if (!s.last) return '';
        if (s.ongoing) return `经期：今天是经期第${s.day}天（${md(s.ongoing.start)}开始）`;
        const lastTxt = `上次${md(s.last.start)}开始`;
        if (s.daysTo > 0) return `经期：${lastTxt}，平均周期约${s.cycle}天，预计${s.daysTo}天后（${md(s.next)}）再来`;
        if (s.daysTo === 0) return `经期：${lastTxt}，预计就是今天（${md(s.next)}）来`;
        return `经期：${lastTxt}，平均周期约${s.cycle}天，已比预计（${md(s.next)}）推迟${-s.daysTo}天`;
    }

    // ---------- 用药 ----------
    function parseTimes(str) {
        const out = new Set(); let m; const re = /(\d{1,2})\s*[:：点點时時]\s*(\d{1,2})?/g;
        while ((m = re.exec(String(str || '')))) { const h = +m[1], mi = m[2] ? +m[2] : 0; if (h < 24 && mi < 60) out.add(`${pad(h)}:${pad(mi)}`); }
        return [...out].sort().slice(0, 6);
    }
    function takenSlots(medId, date) { const l = hd().logs[date || today()]; return (l && l[medId]) || []; }
    function setTaken(medId, slot, on, date) {
        const h = hd(), d = date || today();
        if (!h.logs[d]) h.logs[d] = {};
        const arr = h.logs[d][medId] || (h.logs[d][medId] = []);
        const i = arr.indexOf(slot);
        if (on && i < 0) arr.push(slot);
        if (!on && i >= 0) arr.splice(i, 1);
        // 只保留最近 120 天的打卡，避免越攒越大
        const keys = Object.keys(h.logs);
        if (keys.length > 130) { keys.sort(); keys.slice(0, keys.length - 120).forEach(k => delete h.logs[k]); }
    }
    const nowMin = () => { const n = new Date(); return n.getHours() * 60 + n.getMinutes(); };
    const slotMin = s => +s.slice(0, 2) * 60 + +s.slice(3);
    const WD = '日一二三四五六';
    function sched(m) { return (m && m.schedule && m.schedule.type) ? m.schedule : { type: 'daily' }; }
    function isDue(m, date) {
        const sc = sched(m), d = date || today();
        if (sc.type === 'weekly') return (sc.days || []).includes(toD(d).getDay());
        if (sc.type === 'interval') { const n = Math.max(+sc.every || 1, 1), k = diff(d, sc.from || d); return k >= 0 && k % n === 0; }
        return true;
    }
    function schedText(m) {
        const sc = sched(m);
        if (sc.type === 'weekly') return '每周' + (sc.days || []).slice().sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7)).map(x => WD[x]).join('、');
        if (sc.type === 'interval') return `每${sc.every}天一次`;
        return '每天';
    }
    function nextDueText(m) {
        for (let i = 1; i <= 60; i++) { const d = addDays(today(), i); if (isDue(m, d)) return i === 1 ? '明天' : `${md(d)}（周${WD[toD(d).getDay()]}）`; }
        return '';
    }
    function medSummary() {
        const meds = hd().meds.filter(m => m.active !== false && m.times && m.times.length && isDue(m));
        if (!meds.length) return '';
        const nm = nowMin();
        const lines = meds.map(m => {
            const taken = takenSlots(m.id);
            const parts = m.times.map(t => taken.includes(t) ? `${t}已吃` : (slotMin(t) <= nm ? `${t}还没吃（已过点）` : `${t}未到`));
            return `- ${m.name}${m.dose ? '（' + m.dose + '）' : ''}${m.note ? '〔' + m.note + '〕' : ''}[${schedText(m)}]：${parts.join('、')}`;
        });
        return `用药·今天要吃的（现在${pad(Math.floor(nm / 60))}:${pad(nm % 60)}）：\n${lines.join('\n')}`;
    }

    // 有在用的药，但今天不用吃：明确告诉 char，免得它不知道排期、天天问「吃药了吗」
    function medIdleSummary(me) {
        const meds = hd().meds.filter(m => m.active !== false && m.times && m.times.length);
        if (!meds.length || meds.some(m => isDue(m))) return '';
        const lines = meds.map(m => `- ${m.name}${m.dose ? '（' + m.dose + '）' : ''}[${schedText(m)} ${m.times.join('、')}]：今天不用吃，下次${nextDueText(m) || '待定'}`);
        return `用药·今天没有要吃的药：\n${lines.join('\n')}\n（今天不用吃药：不要提醒${me}吃药，也不要问${me}吃药了没有；到下次要吃的日子再说。）`;
    }

    // ---------- 给提示词 ----------
    window.healthPromptText = function (character) {
        try {
            if (!character || !character.healthShare) return '';
            const me = character.myName || '对方';
            const p = periodSummary(), m = medSummary() || medIdleSummary(me);
            let s = `[健康信息·${me}已授权你知道。只用于关心陪伴：不诊断、不给用药建议，合适时自然提起，别每句都提、别照念]\n`;
            s += (p ? p + '\n' : '') + (m ? m + '\n' : '');
            if (m && /已过点）/.test(m)) s += `（有已过点没吃的药：这次自然提醒${me}一下，关心语气，别说教。）\n`;
            if (!p && !m) s += '（暂无记录）\n';
            s += `${me}说起“经期来了/结束了”或“药吃了”时，可另起一行帮TA记录（不用解释）：[健康记录：经期开始|YYYY-MM-DD(可省=今天)] / [健康记录：经期结束|YYYY-MM-DD(可省=今天)]`;
            if (hd().meds.some(x => x.active !== false)) s += ` / [健康记录：吃药|药名|HH:MM(可省)]`;
            return s + '\n\n';
        } catch (e) { return ''; }
    };

    // ---------- AI 记录指令 ----------
    window.healthApplyAiCommands = function (chat, text) {
        if (!chat || typeof text !== 'string' || !/健康(?:记录|記錄|紀錄|纪录)/.test(text)) return text;
        const re = /[\[【][^\[\]【】]*?健康(?:记录|記錄|紀錄|纪录)\s*[：:]\s*([^|\]】]+?)\s*(?:\|\s*([^|\]】]*?)\s*)?(?:\|\s*([^|\]】]*?)\s*)?[\]】]/g;
        let changed = false;
        text = text.replace(re, (all, kind, a, b) => {
            if (!chat.healthShare) return '';
            const h = hd(), who = charName(chat);
            if (/吃药|服药|吃藥|服藥/.test(kind)) {
                const name = clean(a, 20); if (!name) return '';
                const med = h.meds.find(m => m.active !== false && (m.name === name || m.name.includes(name) || name.includes(m.name)));
                if (!med) return '';
                let slot = parseTimes(b)[0];
                if (!slot || !med.times.includes(slot)) {
                    const t = parseTimes(b)[0];
                    const pending = med.times.filter(x => !takenSlots(med.id).includes(x));
                    if (t && pending.length) slot = pending.reduce((best, x) => Math.abs(slotMin(x) - slotMin(t)) < Math.abs(slotMin(best) - slotMin(t)) ? x : best, pending[0]);
                    else slot = pending.find(x => slotMin(x) <= nowMin() + 60) || pending[0];
                }
                if (!slot) return '';
                setTaken(med.id, slot, true); changed = true;
                notifyDisplay(chat, `${who}帮你记录：${med.name} ${slot} 已吃`);
            } else if (/经期|經期|月经|生理期/.test(kind)) {
                const isStart = /开始|開始|来了|來了/.test(kind), isEnd = /结束|結束|走了|完了/.test(kind);
                let date = (String(a || '').match(/(\d{4})\D{1,2}(\d{1,2})\D{1,2}(\d{1,2})/) || []);
                date = date.length ? `${date[1]}-${pad(+date[2])}-${pad(+date[3])}` : today();
                if (date > today()) date = today();
                if (isStart) {
                    if (h.periods.some(p => Math.abs(diff(p.start, date)) <= 7)) return '';
                    h.periods.push({ id: uid('per'), start: date, end: '' }); changed = true;
                    notifyDisplay(chat, `${who}帮你记录：经期从 ${md(date)} 开始`);
                } else if (isEnd) {
                    const open = h.periods.slice().sort((x, y) => y.start.localeCompare(x.start)).find(p => !p.end && p.start <= date);
                    if (!open) return '';
                    open.end = date; changed = true;
                    notifyDisplay(chat, `${who}帮你记录：经期在 ${md(date)} 结束`);
                }
            }
            return '';
        });
        if (changed) { try { saveData(); } catch (e) { } refreshIfOpen(); }
        return text.replace(/\n{3,}/g, '\n\n');
    };
    function notifyChange(text) {
        try {
            const now = Date.now();
            (db.characters || []).forEach(chat => {
                if (!chat.healthShare) return;
                if (!Array.isArray(chat.history)) chat.history = [];
                const c = `[system: ${chat.myName || '用户'}更新了健康记录：${text}]`;
                const msg = { id: `msg_context_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'user', content: c, parts: [{ type: 'text', text: c }], timestamp: now };
                chat.history.push(msg);
                try { if (typeof currentChatId !== 'undefined' && currentChatId === chat.id && typeof addMessageBubble === 'function') addMessageBubble(msg, chat.id, 'private'); } catch (e) { }
            });
        } catch (e) { console.warn('health notify', e); }
    }
    const perTxt = p => `${md(p.start)}${p.end ? '~' + md(p.end) : '开始（还没结束）'}`;
    const medTxt = m => `「${m.name}」${m.dose ? '（' + m.dose + '）' : ''}${schedText(m)}${(m.times || []).length ? ' ' + m.times.join('、') : ''}${m.active === false ? '（已暂停）' : ''}`;
    function notifyDisplay(chat, txt) {
        const now = Date.now();
        const msg = { id: `msg_health_${now}_${Math.random().toString(36).slice(2, 6)}`, role: 'system', content: `[system-display:${txt}]`, timestamp: now, isContextDisabled: true };
        chat.history.push(msg);
        try { if (currentChatId === chat.id && typeof addMessageBubble === 'function') addMessageBubble(msg, chat.id, 'private'); } catch (e) { }
    }

    // ---------- UI ----------
    let view = null, form = null, page = 'hub', histOpen = false, legalOpen = false; // form: {type:'period'|'med', id}; page: 'hub'|'period'|'med'
    function css() {
        if (document.getElementById('health-style')) return;
        const st = document.createElement('style'); st.id = 'health-style';
        st.textContent = `
        #health-modal.modal-overlay{align-items:center;justify-content:center;background:rgba(20,24,26,.42);}
        #health-modal .hl-win{width:86%;max-width:340px;max-height:82%;box-sizing:border-box;padding:0;border-radius:24px;background:#f5f6f7;overflow-y:auto;overflow-x:hidden;box-shadow:0 18px 50px rgba(0,0,0,.22);animation:hlPop .28s cubic-bezier(.2,.8,.2,1);-webkit-overflow-scrolling:touch;}
        @keyframes hlPop{from{transform:scale(.94) translateY(8px);opacity:0}to{transform:none;opacity:1}}
        #health-modal .hl-pad{padding:0 14px 16px;}
        #health-modal .hl-head{position:sticky;top:0;z-index:2;display:flex;align-items:center;justify-content:space-between;margin:0;padding:16px 16px 10px;background:#f5f6f7;}
        #health-modal .hl-title{font-size:17px;font-weight:700;color:var(--text-color,#2a3032);letter-spacing:.04em;}
        #health-modal .hl-back,#health-modal .hl-x{cursor:pointer;width:28px;height:28px;border-radius:50%;background:#e9ecee;color:#6d777a;display:flex;align-items:center;justify-content:center;font-size:17px;line-height:1;padding:0;}
        #health-modal .hl-entry{display:flex;align-items:center;gap:12px;border:0;border-radius:18px;padding:14px;margin-top:10px;cursor:pointer;background:#fff;box-shadow:0 1px 0 rgba(0,0,0,.03),0 6px 16px rgba(0,0,0,.04);transition:transform .12s;}
        #health-modal .hl-entry:active{transform:scale(.98);}
        #health-modal .hl-dot{width:42px;height:42px;border-radius:50%;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:21px;}
        #health-modal .hl-entry b{font-size:14px;color:var(--text-color,#2a3032);}
        #health-modal .hl-entry small{display:block;color:#8a9496;font-size:12px;margin-top:3px;}
        #health-modal .hl-go{margin-left:auto;color:#c3c9cb;font-size:18px;}
        #health-modal .hl-share{display:flex;align-items:center;justify-content:space-between;background:#fff;border-radius:16px;padding:11px 13px;font-size:13px;margin-top:10px;color:#3a4346;}
        #health-modal .hl-share .kkt-switch{flex-shrink:0;margin-left:10px;}
        #health-modal .hl-share small{display:block;color:#9aa3a6;font-size:10.5px;margin-top:3px;line-height:1.5;}
        #health-modal .hl-card{background:#fff;border:0;border-radius:18px;padding:13px;margin-top:10px;box-shadow:0 1px 0 rgba(0,0,0,.03),0 6px 16px rgba(0,0,0,.04);}
        #health-modal .hl-card b{font-size:14px;color:var(--text-color,#2a3032);}
        #health-modal .hl-hero{background:linear-gradient(150deg,${PINK}2e 0%,#fff 70%);}
        #health-modal .hl-big{font-size:20px;font-weight:700;color:var(--text-color,#2a3032);letter-spacing:.02em;}
        #health-modal .hl-sub{font-size:11.5px;color:#8a9496;margin-top:3px;line-height:1.5;}
        #health-modal .hl-btn{display:inline-block;padding:6px 13px;border-radius:15px;font-size:12px;cursor:pointer;background:var(--text-color,#2a3032);color:#fff;margin:8px 6px 0 0;letter-spacing:.04em;}
        #health-modal .hl-btn.ghost{background:#eef0f1;color:#6d777a;}
        #health-modal .hl-grid{display:grid;grid-template-columns:repeat(7,1fr);gap:3px 0;text-align:center;margin-top:8px;}
        #health-modal .hl-wd{font-size:10px;color:#a3abae;padding-bottom:3px;}
        #health-modal .hl-d{height:30px;font-size:12px;display:flex;align-items:center;justify-content:center;color:#3a4346;}
        #health-modal .hl-d.per,#health-modal .hl-d.pred,#health-modal .hl-d.today{position:relative;}
        #health-modal .hl-d.per::before,#health-modal .hl-d.pred::before,#health-modal .hl-d.today::before{content:'';position:absolute;left:50%;top:50%;width:27px;height:27px;margin:-13.5px 0 0 -13.5px;border-radius:50%;z-index:-1;}
        #health-modal .hl-d.per{color:#fff;z-index:1;}
        #health-modal .hl-d.per::before{background:${PINK};}
        #health-modal .hl-d.pred::before{border:1.5px dashed ${PINK};box-sizing:border-box;}
        #health-modal .hl-d.pred{color:${PINK};}
        #health-modal .hl-d.today::before{box-shadow:0 0 0 1.5px var(--text-color,#2a3032) inset;box-sizing:border-box;}
        #health-modal .hl-d.today.per::before{box-shadow:0 0 0 2px #fff,0 0 0 3.5px ${PINK};}
        #health-modal .hl-d{isolation:isolate;}
        #health-modal .hl-nav{cursor:pointer;width:26px;height:26px;border-radius:50%;background:#f1f3f4;display:flex;align-items:center;justify-content:center;font-size:15px;color:#6d777a;user-select:none;}
        #health-modal .hl-row{display:flex;align-items:center;justify-content:space-between;font-size:12.5px;padding:8px 0;border-bottom:1px solid #f2f3f4;color:#3a4346;}
        #health-modal .hl-row:last-child{border-bottom:0;}
        #health-modal .hl-act{color:#8a9496;cursor:pointer;font-size:11.5px;margin-left:10px;}
        #health-modal .hl-act.del{color:#d98c89;}
        #health-modal .hl-chip{display:inline-block;padding:5px 11px;border-radius:14px;font-size:12px;margin:6px 6px 0 0;background:#f1f3f4;color:#6d777a;cursor:pointer;border:0;}
        #health-modal .hl-chip.on{background:var(--text-color,#2a3032);color:#fff;}
        #health-modal .hl-chip svg{width:11px;height:11px;vertical-align:-1px;margin-left:2px;}
        #health-modal .hl-wchip{display:inline-flex;width:30px;height:30px;border-radius:50%;align-items:center;justify-content:center;font-size:12px;margin:6px 4px 0 0;background:#f1f3f4;color:#6d777a;cursor:pointer;}
        #health-modal .hl-wchip.on{background:var(--text-color,#2a3032);color:#fff;}
        #health-modal input[type=text],#health-modal input[type=date],#health-modal input[type=number]{border:0;border-radius:11px;padding:0 11px;height:36px;font-size:13px;box-sizing:border-box;width:100%;margin-top:7px;min-width:0;max-width:100%;display:block;background:#f1f3f4;font-family:inherit;color:#2f383b;}
        #health-modal input[type=date]{-webkit-appearance:none;appearance:none;font-size:12px;}
        #health-modal input:focus{outline:2px solid color-mix(in srgb,var(--primary-color,#cee4f1) 90%,#000 10%);background:#fff;}
        #health-modal small{color:#9aa3a6;font-size:10.5px;}
        #health-modal .hl-tip{font-size:10.5px;color:#a3abae;margin-top:10px;line-height:1.6;}
        #health-modal .hl-legal-toggle{font-size:11px;color:#9aa3a6;margin-top:8px;cursor:pointer;display:inline-block;}
        #health-modal .hl-legal{font-size:10.5px;color:#9aa3a6;line-height:1.7;margin-top:6px;}
        #health-modal .hl-legal h5{font-size:11.5px;color:#7d878a;margin:8px 0 3px;}
        #health-modal .hl-legal ul{margin:0;padding-left:16px;}
        #health-modal .hl-legal li{margin-bottom:3px;}`;
        document.head.appendChild(st);
    }
    function ensureModal() {
        if (document.getElementById('health-modal')) return;
        css();
        document.body.insertAdjacentHTML('beforeend', `<div id="health-modal" class="modal-overlay"><div class="modal-window hl-win"></div></div>`);
        const m = document.getElementById('health-modal');
        m.addEventListener('click', e => {
            if (e.target === m) { m.classList.remove('visible'); return; }
            const t = e.target, A = sel => t.closest(sel);
            const h = hd();
            let el;
            if (A('[data-hclose]')) { m.classList.remove('visible'); return; }
            if (A('[data-legal]')) { legalOpen = !legalOpen; render(); return; }
            if ((el = A('[data-go]'))) { page = el.dataset.go; form = null; render(); return; }
            if ((el = A('[data-nav]'))) { view = new Date(view.getFullYear(), view.getMonth() + (+el.dataset.nav), 1); render(); return; }
            if (A('.hl-p-more')) { histOpen = !histOpen; render(); return; }
            if (A('.hl-p-add')) { form = { type: 'period', id: null }; render(); return; }
            if ((el = A('.hl-p-edit'))) { form = { type: 'period', id: el.dataset.id }; render(); return; }
            if ((el = A('.hl-p-del'))) { if (confirm('删除这条经期记录？')) { const old = h.periods.find(p => p.id === el.dataset.id); h.periods = h.periods.filter(p => p.id !== el.dataset.id); if (old) notifyChange(`删除了一条经期记录（${perTxt(old)}）`); saveData(); render(); } return; }
            if ((el = A('.hl-chip[data-med]'))) { const on = !el.classList.contains('on'), med = h.meds.find(x => x.id === el.dataset.med); setTaken(el.dataset.med, el.dataset.slot, on); if (med) notifyChange(on ? `「${med.name}」${el.dataset.slot} 已吃` : `取消了「${med.name}」${el.dataset.slot} 的已吃打卡`); saveData(); render(); return; }
            if (A('.hl-m-add')) { form = { type: 'med', id: null, sc: { type: 'daily' } }; render(); return; }
            if ((el = A('.hl-m-edit'))) { const x = h.meds.find(v => v.id === el.dataset.id); form = { type: 'med', id: el.dataset.id, sc: JSON.parse(JSON.stringify(sched(x))) }; render(); return; }
            if ((el = A('.hl-m-del'))) { if (confirm('删除这个药物？（打卡记录也会清掉）')) { const old = h.meds.find(x => x.id === el.dataset.id); if (old) notifyChange(`删除了药物${medTxt(old)}`); h.meds = h.meds.filter(x => x.id !== el.dataset.id); Object.values(h.logs).forEach(l => delete l[el.dataset.id]); saveData(); render(); } return; }
            // 用药表单里的频率选择
            if ((el = A('[data-sc]'))) { readMedForm(); form.sc = el.dataset.sc === 'weekly' ? { type: 'weekly', days: form.sc.days || [] } : el.dataset.sc === 'interval' ? { type: 'interval', every: form.sc.every || 2, from: form.sc.from || today() } : { type: 'daily' }; render(); return; }
            if ((el = A('.hl-wchip'))) { readMedForm(); const d = +el.dataset.d, days = form.sc.days || []; form.sc.days = days.includes(d) ? days.filter(x => x !== d) : days.concat(d); render(); return; }
            if (A('.hl-cancel')) { form = null; render(); return; }
            if (A('.hl-save')) { saveForm(); return; }
        });
        m.addEventListener('change', e => {
            if (e.target.id === 'hl-share-sw') { const chat = getChat(); if (chat) { chat.healthShare = e.target.checked; saveData(); render(); } }
        });
    }
    function readMedForm() { // 切换频率/星期时先把已填的文字存回 form，避免重绘后丢失
        const m = document.getElementById('health-modal'); if (!form || form.type !== 'med') return;
        const g = id => { const x = m.querySelector(id); return x ? x.value : ''; };
        form.draft = { name: g('#hl-mn'), dose: g('#hl-md'), times: g('#hl-mt'), note: g('#hl-mo'), active: !!(m.querySelector('#hl-ma') || {}).checked };
        const ev = m.querySelector('#hl-ev'), fr = m.querySelector('#hl-fr');
        if (ev && form.sc.type === 'interval') form.sc.every = Math.max(+ev.value || 2, 1);
        if (fr && fr.value && form.sc.type === 'interval') form.sc.from = fr.value;
    }
    function monthGrid(stats) {
        const y = view.getFullYear(), mo = view.getMonth();
        const first = new Date(y, mo, 1), startOffset = first.getDay(), days = new Date(y, mo + 1, 0).getDate();
        const pers = hd().periods;
        const inPeriod = ds => pers.some(p => ds >= p.start && ds <= (p.end || p.start));
        const predicted = ds => stats.next && ds >= stats.next && ds <= addDays(stats.next, stats.dur - 1) && ds > today();
        let cells = '';
        for (let i = 0; i < startOffset; i++) cells += '<div class="hl-d"></div>';
        for (let d = 1; d <= days; d++) {
            const ds = `${y}-${pad(mo + 1)}-${pad(d)}`;
            cells += `<div class="hl-d ${inPeriod(ds) ? 'per' : (predicted(ds) ? 'pred' : '')} ${ds === today() ? 'today' : ''}">${d}</div>`;
        }
        return `<div style="display:flex;align-items:center;justify-content:space-between;margin-top:10px;"><span class="hl-nav" data-nav="-1">‹</span><span style="font-size:13px;">${y}年${mo + 1}月</span><span class="hl-nav" data-nav="1">›</span></div>
        <div class="hl-grid">${WD.split('').map(w => `<div class="hl-wd">${w}</div>`).join('')}${cells}</div>
        <div class="hl-tip" style="margin-top:6px;">粉色=经期　虚线框=预计经期</div>`;
    }
    function periodStatusText() {
        const s = periodStats();
        if (!s.last) return '还没有记录';
        if (s.ongoing) return `经期第 ${s.day} 天`;
        if (s.daysTo > 0) return `预计 ${s.daysTo} 天后`;
        if (s.daysTo === 0) return '预计今天';
        return `推迟 ${-s.daysTo} 天`;
    }
    function medStatusText() {
        const meds = hd().meds.filter(m => m.active !== false);
        if (!meds.length) return '还没有添加药物';
        let total = 0, done = 0;
        meds.filter(m => isDue(m)).forEach(m => (m.times || []).forEach(t => { total++; if (takenSlots(m.id).includes(t)) done++; }));
        return total ? `今天已吃 ${done}/${total}` : '今天没有要吃的药';
    }
    function renderPeriod(h) {
        const s = periodStats();
        let html = `<div class="hl-card hl-hero"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;"><div style="min-width:0;">`;
        if (!s.last) html += `<div class="hl-big">还没有记录</div><div class="hl-sub">添加一次经期记录，就能开始预测</div>`;
        else if (s.ongoing) html += `<div class="hl-big">经期第 ${s.day} 天</div><div class="hl-sub">${md(s.ongoing.start)}开始${s.ongoing.end ? '，' + md(s.ongoing.end) + '结束' : ''}</div>`;
        else if (s.daysTo > 0) html += `<div class="hl-big">还有 ${s.daysTo} 天</div><div class="hl-sub">预计 ${md(s.next)}（周期约${s.cycle}天${s.estimated ? '，按28天估算' : ''}）</div>`;
        else if (s.daysTo === 0) html += `<div class="hl-big">预计今天</div><div class="hl-sub">周期约${s.cycle}天</div>`;
        else html += `<div class="hl-big">推迟 ${-s.daysTo} 天</div><div class="hl-sub">原预计 ${md(s.next)}</div>`;
        html += `</div>${form ? '' : '<span class="hl-btn hl-p-add" style="margin:0;flex-shrink:0;">+ 添加记录</span>'}</div>`;
        if (form && form.type === 'period') {
            const p = form.id ? h.periods.find(x => x.id === form.id) : null;
            html += `<div style="margin-top:8px;"><div style="display:flex;gap:6px;"><div style="flex:1;min-width:0;"><small style="white-space:nowrap;">开始日期</small><input type="date" id="hl-ps" value="${p ? p.start : today()}" max="${today()}"></div><div style="flex:1;min-width:0;"><small style="white-space:nowrap;">结束日期</small><input type="date" id="hl-pe" value="${p ? p.end : ''}" max="${today()}"></div></div><div class="hl-tip" style="margin-top:6px;">还没结束的话，结束日期留空就行</div><div style="margin-top:8px;"><span class="hl-btn hl-save">保存</span><span class="hl-btn ghost hl-cancel">取消</span></div></div>`;
        }
        html += `</div>`;
        if (!view) { const n = new Date(); view = new Date(n.getFullYear(), n.getMonth(), 1); }
        html += `<div class="hl-card">${monthGrid(s)}</div>`;
        const hist = s.ps.slice().reverse();
        if (hist.length) {
            const rowOf = p => `<div class="hl-row"><span>${md(p.start)} ~ ${p.end ? md(p.end) + '（' + (diff(p.end, p.start) + 1) + '天）' : '进行中'}</span><span><span class="hl-act hl-p-edit" data-id="${p.id}">编辑</span><span class="hl-act del hl-p-del" data-id="${p.id}">删除</span></span></div>`;
            html += `<div class="hl-card"><div class="hl-sub" style="margin:0 0 4px;">最近一次</div>${rowOf(hist[0])}`;
            if (hist.length > 1) {
                if (histOpen) html += `<div class="hl-sub" style="margin:8px 0 4px;">更早的记录</div>${hist.slice(1).map(rowOf).join('')}`;
                html += `<div style="text-align:center;"><span class="hl-btn ghost hl-p-more" style="margin-top:8px;">${histOpen ? '收起' : '查看更早记录（' + (hist.length - 1) + '）'}</span></div>`;
            }
            html += `</div>`;
        }
        return html;
    }
    function renderMed(h) {
        let html = `<div style="text-align:right;">${form ? '' : '<span class="hl-btn hl-m-add" style="margin:0;">+ 添加药物</span>'}</div>`;
        if (form && form.type === 'med') {
            const md0 = form.id ? h.meds.find(x => x.id === form.id) : null, dr = form.draft;
            const v = (k, d) => esc(dr ? dr[k] : (md0 ? (k === 'times' ? (md0.times || []).join(',') : md0[k]) : d));
            const sc = form.sc || { type: 'daily' };
            html += `<div class="hl-card"><input type="text" id="hl-mn" placeholder="药名" value="${v('name', '')}" maxlength="20"><input type="text" id="hl-md" placeholder="剂量（选填，如 1片）" value="${v('dose', '')}" maxlength="20">
            <div style="margin-top:10px;font-size:12px;color:#888;">吃药频率</div>
            <div><span class="hl-chip ${sc.type === 'daily' ? 'on' : ''}" data-sc="daily">每天</span><span class="hl-chip ${sc.type === 'weekly' ? 'on' : ''}" data-sc="weekly">每周指定几天</span><span class="hl-chip ${sc.type === 'interval' ? 'on' : ''}" data-sc="interval">每隔几天</span></div>`;
            if (sc.type === 'weekly') html += `<div>${WD.split('').map((w, i) => `<span class="hl-wchip ${(sc.days || []).includes(i) ? 'on' : ''}" data-d="${i}">${w}</span>`).join('')}</div>`;
            if (sc.type === 'interval') html += `<div style="display:flex;gap:6px;"><div style="flex:1;min-width:0;"><small>每隔几天吃一次</small><input type="number" id="hl-ev" min="1" max="60" value="${sc.every || 2}"></div><div style="flex:1;min-width:0;"><small>从哪天开始算</small><input type="date" id="hl-fr" value="${sc.from || today()}"></div></div>`;
            html += `<input type="text" id="hl-mt" placeholder="吃药时间，逗号隔开，如 08:00,20:00" value="${v('times', '')}"><input type="text" id="hl-mo" placeholder="备注（选填，如 饭后）" value="${v('note', '')}" maxlength="30"><label style="display:flex;align-items:center;gap:6px;font-size:12px;color:#777;margin-top:8px;"><input type="checkbox" id="hl-ma" style="width:auto;margin:0;" ${(dr ? dr.active : (!md0 || md0.active !== false)) ? 'checked' : ''}> 正在服用（取消勾选=暂停）</label><div style="margin-top:8px;"><span class="hl-btn hl-save">保存</span><span class="hl-btn ghost hl-cancel">取消</span></div></div>`;
        }
        if (!h.meds.length && !form) html += `<div class="hl-sub" style="padding:10px 0;text-align:center;">还没有添加药物</div>`;
        h.meds.forEach(md1 => {
            const taken = takenSlots(md1.id), paused = md1.active === false, due = isDue(md1);
            let right = '';
            if (!paused && md1.times && md1.times.length) {
                if (due) right = md1.times.map(t => `<span class="hl-chip ${taken.includes(t) ? 'on' : ''}" data-med="${md1.id}" data-slot="${t}" style="margin:0;display:block;text-align:center;">${t} ${taken.includes(t) ? '已吃<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>' : '打卡'}</span>`).join('');
                else right = `<span class="hl-sub" style="text-align:right;display:block;">今天不用吃<br>下次：${nextDueText(md1)}</span>`;
            } else if (!paused) right = `<span class="hl-sub" style="text-align:right;display:block;">没设时间</span>`;
            html += `<div class="hl-card" style="${paused ? 'opacity:.55;' : ''}display:flex;align-items:center;justify-content:space-between;gap:10px;"><div style="min-width:0;"><div><b>${esc(md1.name)}</b>${md1.dose ? ' · ' + esc(md1.dose) : ''}</div><div class="hl-sub">${schedText(md1)}${md1.note ? ' · ' + esc(md1.note) : ''}${paused ? ' · 已暂停' : ''}</div><div style="margin-top:4px;"><span class="hl-act hl-m-edit" data-id="${md1.id}" style="margin-left:0;">编辑</span><span class="hl-act del hl-m-del" data-id="${md1.id}">删除</span></div></div><div style="flex-shrink:0;display:flex;flex-direction:column;gap:6px;align-items:flex-end;">${right}</div></div>`;
        });
        return html;
    }
    function render() {
        const m = document.getElementById('health-modal'); if (!m) return;
        const win = m.querySelector('.hl-win'), chat = getChat(), h = hd();
        const keep = win.scrollTop;
        let html = '';
        if (page === 'hub') {
            html += `<div class="hl-head"><span class="hl-title">健康</span><span class="hl-x" data-hclose="1">×</span></div><div class="hl-pad">`;
            html += `<div class="hl-entry" data-go="period"><span class="hl-dot" style="background:${PINK}26;color:${PINK};">${HEART_SVG}</span><div><b>经期</b><small>${periodStatusText()}</small></div><span class="hl-go">›</span></div>`;
            html += `<div class="hl-entry" data-go="med"><span class="hl-dot" style="background:#7aa7e626;color:#5b8fd6;">${PILL_SVG}</span><div><b>用药</b><small>${medStatusText()}</small></div><span class="hl-go">›</span></div>`;
            html += `<div class="hl-share"><div>让 ${esc(chat ? charName(chat) : 'TA')} 知道<small>开启后 TA 能看到你记录的内容，也能帮你记录。关闭则完全不知道。</small></div><label class="kkt-switch"><input type="checkbox" id="hl-share-sw" ${chat && chat.healthShare ? 'checked' : ''}><span class="kkt-slider"></span></label></div>`;
            html += `<div class="hl-tip">用不到的功能不用管，比如不吃药就不用点“用药”。预测和提醒仅供参考，不是医疗建议。</div><div class="hl-legal-toggle" data-legal="1">隐私与免责声明 ${legalOpen ? '▴' : '▾'}</div>${legalOpen ? `<div class="hl-legal"><h5>隐私声明</h5><ul><li>经期、用药和打卡记录只保存在本机浏览器的本地数据库里，不会上传到开发者的服务器，开发者也看不到。</li><li>这些数据会包含在你导出的备份文件和你自己设置的备份（如 GitHub 备份）里，请妥善保管备份，不要发给不信任的人。</li><li>只有在该聊天里打开「让 TA 知道」后，经期与用药的摘要（日期、药名、剂量、服药时间、是否已吃）才会随聊天内容发送到你自己在设置里填写的 AI 接口，并由该接口的服务商按其隐私政策处理。关闭后不再发送，已发出的内容无法收回。</li><li>开启后，TA 帮你记录或你修改记录时产生的提示会留在该聊天记录里，也会进入备份。</li><li>每个聊天的开关各自独立，只有打开了的角色才会知道。</li><li>清除浏览器数据或删除主屏幕应用会丢失这些记录，请先备份。</li></ul><h5>免责声明</h5><ul><li>本功能只是记录与提醒工具，不是医疗器械，不提供诊断、治疗或用药建议。</li><li>经期预测只根据你自己记录的日期估算，存在误差，不能用作避孕或备孕依据。</li><li>用药提醒可能因没打开应用、网络或系统限制而延迟或不出现，请不要完全依赖。用药请遵医嘱，剂量、停药等问题请咨询医生或药师。</li><li>角色（AI）的回复由模型生成，可能出错，不代表专业意见；它帮你记录的内容请自行核对。</li></ul></div>` : ''}`;
        } else {
            html += `<div class="hl-head"><span class="hl-back" data-go="hub">‹</span><span class="hl-title">${page === 'period' ? '经期' : '用药'}</span><span style="width:28px;"></span></div><div class="hl-pad">`;
            html += page === 'period' ? renderPeriod(h) : renderMed(h);
        }
        html += '</div>';
        win.innerHTML = html;
        win.scrollTop = keep;
    }
    function saveForm() {
        const m = document.getElementById('health-modal'), h = hd();
        if (!form) return;
        if (form.type === 'period') {
            const s = m.querySelector('#hl-ps').value, e = m.querySelector('#hl-pe').value;
            if (!s) { showToast('请选择开始日期'); return; }
            if (e && e < s) { showToast('结束日期不能早于开始日期'); return; }
            if (form.id) { const p = h.periods.find(x => x.id === form.id); if (p) { const before = perTxt(p); p.start = s; p.end = e || ''; notifyChange(`修改了经期记录（${before} → ${perTxt(p)}）`); } }
            else { const np = { id: uid('per'), start: s, end: e || '' }; h.periods.push(np); notifyChange(`新增了经期记录（${perTxt(np)}）`); }
        } else {
            readMedForm();
            const dr = form.draft;
            const name = clean(dr.name, 20);
            if (!name) { showToast('请填写药名'); return; }
            const times = parseTimes(dr.times);
            let sc = form.sc || { type: 'daily' };
            if (sc.type === 'weekly' && !(sc.days || []).length) { showToast('请至少选一个星期几'); return; }
            if (sc.type === 'interval') sc = { type: 'interval', every: Math.min(Math.max(+sc.every || 2, 1), 60), from: sc.from || today() };
            const obj = { name, dose: clean(dr.dose, 20), times, note: clean(dr.note, 30), active: dr.active, schedule: sc };
            if (form.id) { const x = h.meds.find(v => v.id === form.id); if (x) { Object.assign(x, obj); notifyChange(`修改了药物${medTxt(x)}`); } }
            else { const nm = { id: uid('med'), ...obj }; h.meds.push(nm); notifyChange(`添加了药物${medTxt(nm)}`); }
        }
        form = null; saveData(); render();
    }
    function refreshIfOpen() { const m = document.getElementById('health-modal'); if (m && m.classList.contains('visible')) render(); }
    function openHealth() {
        if (currentChatType !== 'private') { showToast('健康目前只支持私聊'); return; }
        ensureModal(); form = null; view = null; page = 'hub'; histOpen = false;
        render();
        document.getElementById('health-modal').classList.add('visible');
        try { if (typeof showPanel === 'function') showPanel('none'); } catch (err) { }
    }

    window.setupHealthFeature = function () {
        const grid = document.querySelector('#chat-expansion-panel .expansion-grid');
        if (grid && !document.getElementById('health-btn')) {
            grid.insertAdjacentHTML('beforeend', `
            <div class="expansion-item" id="health-btn">
                <div class="expansion-item-icon">
                    <svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 2048 2048" style="color:#555;"><path d="M0 0h2048v2048H0z" fill="none" /><path fill="currentColor" d="M1504 128q113 0 212 42t172 116t116 173t43 212q0 58-12 115t-36 110h-463l-192-200l-320 320l-448-448l-320 328H49q-24-53-36-110T1 671q0-113 42-212t116-172t173-116t212-43q109 0 208 41t177 118l95 96l95-96q77-77 176-118t209-41m-96 896h510l-14 16q-7 8-15 17l-865 864l-865-864q-8-8-15-16t-14-17h254l192-184l448 448l320-320z" /></svg>
                </div>
                <span class="expansion-item-name">健康</span>
            </div>`);
            const btn = document.getElementById('health-btn'), cal = grid.querySelector('#calendar-btn');
            if (cal && cal.nextSibling) grid.insertBefore(btn, cal.nextSibling);
        }
        document.getElementById('health-btn')?.addEventListener('click', openHealth);
    };
})();
