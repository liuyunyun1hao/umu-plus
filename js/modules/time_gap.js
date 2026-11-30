// 时间感知加强：距离上次发消息超过 30 分钟，在这条新消息前插一条“距离上次聊天已经过去 X”。
// 以前只有发文字才会触发；现在用户发的任何消息（表情包、图片、语音、骰子……）都会触发。
// “隐藏时间提示”开启后：不在聊天里显示，改成一条 [system: …] 隐藏消息（调试里可见，仍会给 AI 看）。
(function () {
    'use strict';
    const GAP = 30 * 60 * 1000;
    window.syncTimeHintRow = function () {
        const on = document.getElementById('time-perception-switch'), row = document.getElementById('time-hint-row');
        if (row) row.style.display = (on && on.checked) ? '' : 'none';
    };
    document.addEventListener('change', e => { if (e.target && e.target.id === 'time-perception-switch') window.syncTimeHintRow(); });

    const orig = window.addMessageBubble;
    if (typeof orig !== 'function') return;
    function check(msg, chatId, chatType) {
        if (!db.apiSettings || !db.apiSettings.timePerceptionEnabled) return;
        if (!msg || msg.role !== 'user' || !msg.timestamp) return;
        if (Date.now() - msg.timestamp > 5000) return;                 // 重新渲染历史记录，不是刚发的
        if (/^\s*\[system/.test(String(msg.content || ''))) return;    // 游戏等产生的隐藏消息、拍一拍等不算
        const chat = chatType === 'private' ? (db.characters || []).find(c => c.id === chatId) : (db.groups || []).find(g => g.id === chatId);
        if (!chat || !Array.isArray(chat.history)) return;
        const idx = chat.history.indexOf(msg); if (idx < 0) return;
        const now = msg.timestamp, last = chat.lastUserMessageTimestamp;
        chat.lastUserMessageTimestamp = now;
        if (!last || now - last <= GAP || typeof formatTimeGap !== 'function') return;
        const text = `距离上次聊天已经过去 ${formatTimeGap(now - last)}`;
        let note;
        if (db.apiSettings.timeHintHidden) {
            const t = `[system: ${text}]`;
            note = { id: `msg_context_timesense_${now}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now - 2 };
        } else {
            note = { id: `msg_visual_timesense_${now}`, role: 'system', content: `[system-display:${text}]`, parts: [], timestamp: now - 2 };
        }
        if (chatType === 'group') note.senderId = 'user_me';
        chat.history.splice(idx, 0, note);   // 放在这条消息前面
        orig.call(window, note, chatId, chatType);
    }
    window.addMessageBubble = function (message, chatId, chatType) {
        try { check(message, chatId, chatType); } catch (e) { console.warn('[time_gap]', e); }
        return orig.apply(this, arguments);
    };
})();
