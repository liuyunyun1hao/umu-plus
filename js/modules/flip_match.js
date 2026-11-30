// 小游戏：翻牌配对（Memory）——两个人玩，可以边玩边聊。牌由系统摆、系统管。
// 规则：所有牌盖着，轮到谁就翻两张；一样就收走（算一对）并继续翻，不一样就盖回去换人；全部配完，收到对数多的人赢。
// 流程：你翻牌；翻错后轮到 TA——TA 回复你之前系统会替 TA 翻好（TA 的记性由程序模拟，不会作弊），结果写进提示词，TA 直接对结果做出反应。
// 牌面：柔和图案 / 小动物 / 自订（从相册选图，缩成小图存在本机浏览器里）。
// 状态：chat.flipGame = { status:'playing'|'over', set, n, lv, cols, fk, imgs, cards, owner, seen, turn, up, pairs, log, replay, ... }
(function () {
    'use strict';
    const ID = 'flip', STYLE_ID = 'fm-style', CFG_KEY = 'uwu_flip_cfg', IMG_KEY = 'uwu_flip_imgs';
    const FLIP_ICON = `<svg xmlns="http://www.w3.org/2000/svg" width="1em" height="1em" viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none" /><g fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="2"><rect x="3" y="6" width="11" height="14" rx="2.2" transform="rotate(-9 8.5 13)" /><rect x="10" y="4" width="11" height="14" rx="2.2" transform="rotate(9 15.5 11)" /><circle cx="15.5" cy="11" r="1.6" /></g></svg>`;
    window.__gmIcons = Object.assign(window.__gmIcons || {}, { flip: FLIP_ICON });

    const LEVELS = [{ name: '健忘', keep: 0.35 }, { name: '普通', keep: 0.7 }, { name: '过目不忘', keep: 0.97 }];
    const SIZES = { 6: { cols: 4, label: '12 张' }, 10: { cols: 5, label: '20 张' }, 15: { cols: 6, label: '30 张' } };
    const SETS = [['soft', '柔和图案'], ['animal', '小动物'], ['custom', '自订']];

    // ---------- 牌面：柔和图案 ----------
    const S = b => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${b}</svg>`;
    const poly = (cx, cy, R, r, n, rot = -90) => Array.from({ length: n * 2 }, (_, i) => { const a = (rot + i * 180 / n) * Math.PI / 180, rr = i % 2 ? r : R; return (cx + rr * Math.cos(a)).toFixed(1) + ',' + (cy + rr * Math.sin(a)).toFixed(1); }).join(' ');
    const SOFT = [
        { n: '花朵', bg: ['#fde4ec', '#fff6f9'], svg: S([0, 72, 144, 216, 288].map(a => { const r = (a - 90) * Math.PI / 180; return `<circle cx="${(24 + 9.5 * Math.cos(r)).toFixed(1)}" cy="${(24 + 9.5 * Math.sin(r)).toFixed(1)}" r="7.6" fill="#f7a9c0"/>`; }).join('') + '<circle cx="24" cy="24" r="5.4" fill="#ffd978"/>') },
        { n: '星星', bg: ['#fff1c9', '#fffaec'], svg: S(`<polygon points="${poly(24, 25.5, 19, 8.2, 5)}" fill="#ffd36a" stroke="#f4b740" stroke-width="2" stroke-linejoin="round"/>`) },
        { n: '水滴', bg: ['#dcecfb', '#f3f9ff'], svg: S('<path d="M24 5C24 5 10.5 20.5 10.5 30a13.5 13.5 0 0 0 27 0C37.5 20.5 24 5 24 5z" fill="#8fc7f4"/><ellipse cx="18.5" cy="30" rx="2.6" ry="4.4" fill="#fff" opacity=".6" transform="rotate(20 18.5 30)"/>') },
        { n: '叶子', bg: ['#dff3e5', '#f4fbf6'], svg: S('<path d="M8 40C6 20 20 7 41 7c1 20-10 35-33 33z" fill="#98d8a8"/><path d="M9 39C19 28 27 21 36 13" stroke="#5db476" stroke-width="2" fill="none" stroke-linecap="round"/>') },
        { n: '月亮', bg: ['#e9e2fa', '#f8f5fe'], svg: S('<path d="M31 6a18 18 0 1 0 12 28A15 15 0 0 1 31 6z" fill="#c8b6f2"/><circle cx="38" cy="12" r="2" fill="#e6dcfa"/><circle cx="33" cy="19" r="1.3" fill="#e6dcfa"/>') },
        { n: '云朵', bg: ['#d9e4f8', '#eef3fc'], svg: S('<path d="M13 35a8.5 8.5 0 0 1 .6-17A11.5 11.5 0 0 1 36 20.5 7.3 7.3 0 0 1 35 35z" fill="#fff" stroke="#b8c7e8" stroke-width="2" stroke-linejoin="round"/>') },
        { n: '爱心', bg: ['#ffdfe6', '#fff5f7'], svg: S('<path d="M24 40C7 28.5 7.5 14.5 17.5 12.2 21.3 11.3 24 14 24 16.5 24 14 26.7 11.3 30.5 12.2 40.5 14.5 41 28.5 24 40z" fill="#f48ca4"/>') },
        { n: '四叶草', bg: ['#eaf4cd', '#f8fbea'], svg: S([[-6.5, -6.5], [6.5, -6.5], [-6.5, 6.5], [6.5, 6.5]].map(([x, y]) => `<circle cx="${24 + x}" cy="${22 + y}" r="7.2" fill="#8fd07a"/>`).join('') + '<path d="M24 24Q25 36 31 42" stroke="#5fae55" stroke-width="2.4" fill="none" stroke-linecap="round"/>') },
        { n: '太阳', bg: ['#ffecd5', '#fff8ef'], svg: S('<circle cx="24" cy="24" r="9.5" fill="#ffb868"/>' + Array.from({ length: 8 }, (_, i) => { const a = i * 45 * Math.PI / 180; return `<path d="M${(24 + 14.5 * Math.cos(a)).toFixed(1)} ${(24 + 14.5 * Math.sin(a)).toFixed(1)}L${(24 + 19.5 * Math.cos(a)).toFixed(1)} ${(24 + 19.5 * Math.sin(a)).toFixed(1)}" stroke="#ffb868" stroke-width="3.2" stroke-linecap="round"/>`; }).join('')) },
        { n: '钻石', bg: ['#e2e8ff', '#f3f5ff'], svg: S('<path d="M13 9h22l9 11-20 21L4 20z" fill="#a9bdff"/><path d="M4 20h40M13 9l11 11 11-11M24 41L16 20M24 41l8-21" stroke="#fff" stroke-width="1.6" stroke-linejoin="round" fill="none" opacity=".8"/>') },
        { n: '泡泡', bg: ['#d8f2f4', '#eefafb'], svg: S('<circle cx="19" cy="28" r="12" fill="#d3f1f4" stroke="#7fd1d9" stroke-width="2"/><circle cx="34" cy="16" r="7" fill="#d3f1f4" stroke="#7fd1d9" stroke-width="2"/><circle cx="35" cy="35" r="4.5" fill="#d3f1f4" stroke="#7fd1d9" stroke-width="2"/><path d="M13 24q1.5-4 5-5" stroke="#fff" stroke-width="2.4" stroke-linecap="round" fill="none"/>') },
        { n: '波浪', bg: ['#f6ecd9', '#fcf8ef'], svg: S('<path d="M5 18q6-7 12 0t12 0t14 0M5 31q6-7 12 0t12 0t14 0" stroke="#5fa8d3" stroke-width="4" fill="none" stroke-linecap="round"/>') },
        { n: '闪光', bg: ['#e0f5ee', '#f3fbf8'], svg: S('<path d="M24 4c1.8 11 6.6 17.2 18 20-11.4 2.8-16.2 9-18 20-1.8-11-6.6-17.2-18-20C17.4 21.2 22.2 15 24 4z" fill="#6fd3b8"/><circle cx="38" cy="10" r="2.4" fill="#b6ecdc"/><circle cx="10" cy="38" r="1.8" fill="#b6ecdc"/>') },
        { n: '圆环', bg: ['#fde5de', '#fff4f1'], svg: S('<circle cx="24" cy="24" r="14" fill="none" stroke="#ee9078" stroke-width="6"/><circle cx="24" cy="24" r="4" fill="#f6b8a6"/>') },
        { n: '彩虹', bg: ['#f1eeff', '#fbfaff'], svg: S('<path d="M6 36a18 18 0 0 1 36 0" stroke="#ff9aa8" stroke-width="4.5" fill="none" stroke-linecap="round"/><path d="M12 36a12 12 0 0 1 24 0" stroke="#ffd36e" stroke-width="4.5" fill="none" stroke-linecap="round"/><path d="M18 36a6 6 0 0 1 12 0" stroke="#8ec5f5" stroke-width="4.5" fill="none" stroke-linecap="round"/>') }
    ];

    // ---------- 牌面：小动物 ----------
    const INK = '#3b3b44';
    const eyes = (y, dx = 6.5, r = 2) => `<circle cx="${24 - dx}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${24 + dx}" cy="${y}" r="${r}" fill="${INK}"/><circle cx="${24 - dx + 0.7}" cy="${y - 0.8}" r=".7" fill="#fff"/><circle cx="${24 + dx + 0.7}" cy="${y - 0.8}" r=".7" fill="#fff"/>`;
    const cheeks = (y, dx = 11.5) => `<circle cx="${24 - dx}" cy="${y}" r="2.8" fill="#f6a5b4" opacity=".5"/><circle cx="${24 + dx}" cy="${y}" r="2.8" fill="#f6a5b4" opacity=".5"/>`;
    const mouth = y => `<path d="M24 ${y}v1.5M24 ${y + 1.5}q-2.2 2-4.2.5M24 ${y + 1.5}q2.2 2 4.2.5" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round"/>`;
    const whisk = y => `<path d="M5 ${y}l8 1.6M5 ${y + 5}l8-1.2M43 ${y}l-8 1.6M43 ${y + 5}l-8-1.2" stroke="#b9a58c" stroke-width="1" stroke-linecap="round" fill="none"/>`;
    const ANIMAL = [
        { n: '小猫', bg: ['#fbe7d2', '#fff6ec'], svg: S(`<path d="M7 21L9 4l11 8z" fill="#f2c9a0"/><path d="M41 21l-2-17-11 8z" fill="#f2c9a0"/><path d="M10.5 15l.8-6 5 3.6z" fill="#f4a6b0"/><path d="M37.5 15l-.8-6-5 3.6z" fill="#f4a6b0"/><ellipse cx="24" cy="28" rx="18" ry="15" fill="#f2c9a0"/>${eyes(27)}${cheeks(32.5)}<path d="M22 30.4h4l-2 2.4z" fill="#e6798c"/>${mouth(33)}${whisk(27)}`) },
        { n: '小狗', bg: ['#f3e3cc', '#fbf4e8'], svg: S(`<ellipse cx="8.5" cy="24" rx="5.5" ry="10.5" fill="#b68a62" transform="rotate(12 8.5 24)"/><ellipse cx="39.5" cy="24" rx="5.5" ry="10.5" fill="#b68a62" transform="rotate(-12 39.5 24)"/><ellipse cx="24" cy="27" rx="16.5" ry="15" fill="#efd6b0"/><ellipse cx="24" cy="33.5" rx="8" ry="6" fill="#fbeedb"/>${eyes(24.5, 7)}<ellipse cx="24" cy="30.2" rx="3.4" ry="2.5" fill="${INK}"/><path d="M24 32.6v2M24 34.6q-2.4 2-4.8.4M24 34.6q2.4 2 4.8.4" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round"/><path d="M22 37h4v2.6a2 2 0 0 1-4 0z" fill="#f08a9a"/>`) },
        { n: '兔子', bg: ['#f1ecf4', '#faf8fb'], svg: S(`<ellipse cx="16.5" cy="11" rx="4.6" ry="10" fill="#f6f0ee"/><ellipse cx="16.5" cy="11.5" rx="2.2" ry="7" fill="#f7bfc9"/><ellipse cx="31.5" cy="11" rx="4.6" ry="10" fill="#f6f0ee"/><ellipse cx="31.5" cy="11.5" rx="2.2" ry="7" fill="#f7bfc9"/><ellipse cx="24" cy="30" rx="16" ry="13.5" fill="#f6f0ee" stroke="#e6dcd8" stroke-width="1"/>${eyes(29, 6.5)}${cheeks(34, 10.5)}<ellipse cx="24" cy="33" rx="2" ry="1.5" fill="#f08fa0"/><path d="M24 34.5q-2 2.2-4 .5M24 34.5q2 2.2 4 .5" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round"/>`) },
        { n: '小熊', bg: ['#efdfce', '#faf3ea'], svg: S(`<circle cx="10" cy="13" r="6.4" fill="#c49a70"/><circle cx="10" cy="13" r="3.3" fill="#e9c9a8"/><circle cx="38" cy="13" r="6.4" fill="#c49a70"/><circle cx="38" cy="13" r="3.3" fill="#e9c9a8"/><ellipse cx="24" cy="27" rx="17" ry="15" fill="#c49a70"/><ellipse cx="24" cy="32.5" rx="7.5" ry="5.5" fill="#ecd3b6"/>${eyes(25, 7)}<ellipse cx="24" cy="30.4" rx="2.7" ry="2" fill="${INK}"/><path d="M24 32.4v1.5M24 33.9q-2 1.8-4 .4M24 33.9q2 1.8 4 .4" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round"/>`) },
        { n: '熊猫', bg: ['#e7e8ee', '#f6f6f9'], svg: S(`<circle cx="10" cy="12" r="6.2" fill="${INK}"/><circle cx="38" cy="12" r="6.2" fill="${INK}"/><ellipse cx="24" cy="27" rx="17" ry="15" fill="#fff" stroke="#dcdce2" stroke-width="1"/><ellipse cx="16.3" cy="26" rx="4.2" ry="5.4" transform="rotate(-18 16.3 26)" fill="${INK}"/><ellipse cx="31.7" cy="26" rx="4.2" ry="5.4" transform="rotate(18 31.7 26)" fill="${INK}"/><circle cx="16.8" cy="25.6" r="1.7" fill="#fff"/><circle cx="31.2" cy="25.6" r="1.7" fill="#fff"/><ellipse cx="24" cy="31.5" rx="2.7" ry="2" fill="${INK}"/><path d="M24 33.4v1.5M24 34.9q-2 1.8-4 .4M24 34.9q2 1.8 4 .4" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round"/>`) },
        { n: '狐狸', bg: ['#fbe3cd', '#fff4ea'], svg: S(`<path d="M6 24L9 4l12 9z" fill="#f09a4e"/><path d="M42 24l-3-20-12 9z" fill="#f09a4e"/><path d="M10 15l1-6 5 4z" fill="#8a4b2a"/><path d="M38 15l-1-6-5 4z" fill="#8a4b2a"/><path d="M5 26C5 17 14 12 24 12s19 5 19 14c0 9-8 17-19 17S5 35 5 26z" fill="#f09a4e"/><path d="M5.6 29c4 4.5 10 6 18.4 6s14.400-1.500 18.400-6c-1 9-8.500 14-18.400 14S6.600 38 5.600 29z" fill="#fff6ea"/>${eyes(25.5, 7.2)}<ellipse cx="24" cy="33.5" rx="2.4" ry="1.8" fill="${INK}"/>`) },
        { n: '青蛙', bg: ['#dff3dc', '#f4fbf2'], svg: S(`<ellipse cx="24" cy="29" rx="18" ry="14.5" fill="#9ad49a"/><circle cx="14" cy="15" r="7" fill="#9ad49a"/><circle cx="34" cy="15" r="7" fill="#9ad49a"/><circle cx="14" cy="15" r="4.6" fill="#fff"/><circle cx="34" cy="15" r="4.6" fill="#fff"/><circle cx="14.6" cy="15.6" r="2.4" fill="${INK}"/><circle cx="33.4" cy="15.6" r="2.4" fill="${INK}"/>${cheeks(30, 12.5)}<path d="M12 31q12 9 24 0" fill="none" stroke="${INK}" stroke-width="1.5" stroke-linecap="round"/><circle cx="22" cy="24.5" r=".9" fill="#5fa06a"/><circle cx="26" cy="24.5" r=".9" fill="#5fa06a"/>`) },
        { n: '小猪', bg: ['#fde3e8', '#fff5f7'], svg: S(`<path d="M9 19L8 6l11 5z" fill="#f2a1b0"/><path d="M39 19l1-13-11 5z" fill="#f2a1b0"/><ellipse cx="24" cy="28" rx="17.5" ry="15" fill="#f8c3cc"/><ellipse cx="24" cy="32.5" rx="7.5" ry="5.6" fill="#f2a1b0"/><ellipse cx="21.3" cy="32.5" rx="1.2" ry="1.9" fill="#c9677a"/><ellipse cx="26.7" cy="32.5" rx="1.2" ry="1.9" fill="#c9677a"/>${eyes(24.5, 8)}${cheeks(30, 13)}`) },
        { n: '老鼠', bg: ['#e4e7ee', '#f5f6f9'], svg: S(`<circle cx="9" cy="13" r="7.5" fill="#c9cfd9"/><circle cx="9" cy="13" r="4.4" fill="#f6b8c4"/><circle cx="39" cy="13" r="7.5" fill="#c9cfd9"/><circle cx="39" cy="13" r="4.4" fill="#f6b8c4"/><ellipse cx="24" cy="28" rx="16" ry="14.5" fill="#d6dbe4"/>${eyes(26, 6.8)}${cheeks(32, 11)}<circle cx="24" cy="31.4" r="2" fill="#f08fa0"/><path d="M24 33.2q-2 2-4 .4M24 33.2q2 2 4 .4" fill="none" stroke="${INK}" stroke-width="1.1" stroke-linecap="round"/>${whisk(28)}`) },
        { n: '小鸡', bg: ['#fff2c4', '#fffbea'], svg: S(`<circle cx="24" cy="27" r="18" fill="#ffdf7e"/><path d="M24 10q-1-5 2-6M24 10q2-4 5-3M24 10q-3-3-5-1" stroke="#f2c14e" stroke-width="2" fill="none" stroke-linecap="round"/><ellipse cx="6.500" cy="31" rx="3.500" ry="6" fill="#f6cf62" transform="rotate(18 6.5 31)"/><ellipse cx="41.500" cy="31" rx="3.500" ry="6" fill="#f6cf62" transform="rotate(-18 41.5 31)"/>${eyes(25, 8)}${cheeks(30.5, 12.5)}<path d="M20.500 29h7l-3.500 4.600z" fill="#f59a3d"/>`) },
        { n: '企鹅', bg: ['#dde6f2', '#f1f5fa'], svg: S(`<ellipse cx="24" cy="24" rx="16" ry="18" fill="#4c566a"/><ellipse cx="24" cy="29" rx="10.500" ry="13" fill="#f5f6fa"/><circle cx="18" cy="19" r="3.100" fill="#fff"/><circle cx="30" cy="19" r="3.100" fill="#fff"/><circle cx="18.500" cy="19.400" r="1.500" fill="${INK}"/><circle cx="29.500" cy="19.400" r="1.500" fill="${INK}"/><path d="M20.500 23.500h7L24 28z" fill="#f5a04b"/><ellipse cx="17" cy="43" rx="4.500" ry="2" fill="#f5a04b"/><ellipse cx="31" cy="43" rx="4.500" ry="2" fill="#f5a04b"/>`) },
        { n: '猫头鹰', bg: ['#efe3d4', '#faf5ee'], svg: S(`<path d="M8 19L7 5l10 7z" fill="#b98f6c"/><path d="M40 19l1-14-10 7z" fill="#b98f6c"/><ellipse cx="24" cy="28" rx="17" ry="16" fill="#c9a27c"/><ellipse cx="24" cy="34" rx="10" ry="9" fill="#ecd9c0"/><circle cx="16" cy="24" r="7" fill="#fff7e6"/><circle cx="32" cy="24" r="7" fill="#fff7e6"/><circle cx="16" cy="24" r="3.300" fill="${INK}"/><circle cx="32" cy="24" r="3.300" fill="${INK}"/><circle cx="17" cy="23" r="1" fill="#fff"/><circle cx="33" cy="23" r="1" fill="#fff"/><path d="M21.500 28h5L24 32.500z" fill="#f59a3d"/>`) },
        { n: '考拉', bg: ['#e5e8ee', '#f5f6f9'], svg: S(`<circle cx="8.500" cy="17" r="8" fill="#b7bcc8"/><circle cx="8.500" cy="17" r="4.600" fill="#f3d9e0"/><circle cx="39.500" cy="17" r="8" fill="#b7bcc8"/><circle cx="39.500" cy="17" r="4.600" fill="#f3d9e0"/><ellipse cx="24" cy="28" rx="15.500" ry="14.500" fill="#c4c9d4"/>${eyes(25.500, 7.500)}<ellipse cx="24" cy="31" rx="4" ry="5.200" fill="#4a4a55"/>`) },
        { n: '狮子', bg: ['#fbe6c8', '#fff6e8'], svg: S(Array.from({ length: 12 }, (_, i) => { const a = i * 30 * Math.PI / 180; return `<circle cx="${(24 + 15.500 * Math.cos(a)).toFixed(1)}" cy="${(25 + 15.500 * Math.sin(a)).toFixed(1)}" r="7" fill="#e8a45a"/>`; }).join('') + `<circle cx="24" cy="25" r="15" fill="#e8a45a"/><circle cx="24" cy="26" r="12.500" fill="#fbdcaa"/>${eyes(24.500, 5.500)}<path d="M21.800 29h4.400l-2.200 2.600z" fill="#c9677a"/><path d="M24 31.600q-2 2-4 .4M24 31.600q2 2 4 .4" fill="none" stroke="${INK}" stroke-width="1.100" stroke-linecap="round"/>${cheeks(30, 9)}`) },
        { n: '小羊', bg: ['#ecebf6', '#f8f8fc'], svg: S(`<g fill="#fff" stroke="#d8dbe6" stroke-width="1.200"><circle cx="14" cy="17" r="8"/><circle cx="24" cy="12.500" r="8"/><circle cx="34" cy="17" r="8"/><circle cx="10" cy="27" r="8"/><circle cx="38" cy="27" r="8"/><circle cx="15" cy="35" r="8"/><circle cx="33" cy="35" r="8"/><circle cx="24" cy="25" r="11"/></g><ellipse cx="12.500" cy="29" rx="5" ry="2.800" fill="#59596a" transform="rotate(-20 12.500 29)"/><ellipse cx="35.500" cy="29" rx="5" ry="2.800" fill="#59596a" transform="rotate(20 35.500 29)"/><ellipse cx="24" cy="30" rx="10" ry="11.500" fill="#59596a"/><circle cx="20" cy="28" r="1.800" fill="#fff"/><circle cx="28" cy="28" r="1.800" fill="#fff"/><circle cx="20.300" cy="28.300" r=".9" fill="${INK}"/><circle cx="28.300" cy="28.300" r=".9" fill="${INK}"/><ellipse cx="24" cy="34" rx="2.200" ry="1.600" fill="#f2a1b0"/>`) }
    ];
    const FACES = { soft: SOFT, animal: ANIMAL };

    // ---------- 工具 ----------
    const getChat = () => (typeof currentChatId === 'undefined' || currentChatType !== 'private') ? null : (db.characters || []).find(c => c.id === currentChatId);
    const game = chat => chat && chat.flipGame;
    const me = chat => chat.myName || '我';
    const nm = chat => chat.remarkName || chat.realName || 'TA';
    const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const shuffle = a => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
    const pick = a => a[Math.floor(Math.random() * a.length)];
    const toast = t => { if (typeof showToast === 'function') showToast(t); };
    const save = () => { try { return saveData(); } catch (e) { } };
    const pos = (g, i) => `第${Math.floor(i / g.cols) + 1}行第${i % g.cols + 1}列`;
    const fname = (g, k) => g.set === 'custom' ? `图片${k + 1}` : (FACES[g.set][g.fk[k]] || {}).n || '图案';
    const addLog = (g, t) => { g.log.push(t); if (g.log.length > 60) g.log.shift(); };
    function pushHidden(chat, text, show) {
        const t = `[system: ${text}]`, now = Date.now();
        const msg = { id: `msg_context_${now}_${Math.random()}`, role: 'user', content: t, parts: [{ type: 'text', text: t }], timestamp: now };
        chat.history.push(msg);
        if (show) { try { addMessageBubble(msg, chat.id, 'private'); } catch (e) { } }
    }
    function loadCfg() { let c = null; try { c = JSON.parse(localStorage.getItem(CFG_KEY) || 'null'); } catch (e) { } c = c || {}; return { set: SETS.some(s => s[0] === c.set) ? c.set : 'soft', n: SIZES[c.n] ? c.n : 10, lv: LEVELS[c.lv] ? c.lv : 1 }; }
    function saveCfg() { try { localStorage.setItem(CFG_KEY, JSON.stringify(cfg)); } catch (e) { } }
    function loadImgs() { try { const a = JSON.parse(localStorage.getItem(IMG_KEY) || '[]'); return Array.isArray(a) ? a.filter(x => x && x.u) : []; } catch (e) { return []; } }
    function saveImgs(a) { try { localStorage.setItem(IMG_KEY, JSON.stringify(a)); return true; } catch (e) { toast('存不下了，请删掉几张图再试'); return false; } }
    // 自订可用的牌数：上传了几张图，就开放哪些盘面
    const allowedSizes = cnt => [6, 10, 15].filter(n => n <= cnt);
    let cfg = loadCfg(), busy = false, replaying = false, token = 0, endAsk = false;

    // ---------- 流程 ----------
    async function start(chat) {
        let n = cfg.n, imgs = null, fk = null;
        if (cfg.set === 'custom') {
            const all = loadImgs(), ok = allowedSizes(all.length);
            if (!ok.length) { toast('至少需要上传 6 张图片'); return; }
            if (!ok.includes(n)) n = ok[ok.length - 1];
            const chosen = shuffle(all.slice()).slice(0, n);
            imgs = chosen.map(x => x.u); fk = chosen.map((_, i) => i);
        } else fk = shuffle(Array.from({ length: 15 }, (_, i) => i)).slice(0, n);
        const g = { status: 'playing', set: cfg.set, n, lv: cfg.lv, cols: SIZES[n].cols, fk, imgs, cards: shuffle(Array.from({ length: n * 2 }, (_, i) => i % n)), owner: Array(n * 2).fill(null), seen: [], turn: 'user', up: null, pairs: { user: 0, ai: 0 }, log: [], tn: [], hintUsed: {}, mark: [], forgetNext: false, replay: null, startAt: Date.now() };
        addLog(g, `牌已摆好：${n} 对，共 ${n * 2} 张。你先翻。`);
        chat.flipGame = g;
        const faceDesc = g.set === 'custom' ? me(chat) + '自己选的图片' : g.set === 'soft' ? '柔和的小图案' : '可爱的小动物';
        pushHidden(chat, `${me(chat)}想和你玩翻牌配对，系统已摆好 ${n * 2} 张牌（${n} 对，牌面是${faceDesc}）。规则：每轮翻两张，一样就收走算一对并继续翻，不一样就盖回去换人，最后对数多的人赢。先由${me(chat)}翻牌，你的每一轮系统会在你回复前替你翻好。自然地开始这局游戏就好。`);
        await save();
    }
    function checkEnd(chat) {
        const g = game(chat); if (!g || g.status !== 'playing') return false;
        if (g.owner.some(o => o == null)) return false;
        const pu = g.pairs.user, pa = g.pairs.ai, w = pu > pa ? 'user' : pa > pu ? 'ai' : '';
        g.status = 'over'; g.winner = w; g.endAt = Date.now();
        g.endNote = `${me(chat)}收了 ${pu} 对，你收了 ${pa} 对，${w === 'user' ? me(chat) + '赢了' : w === 'ai' ? '你赢了' : '平局'}`;
        addLog(g, `全部配完：你 ${pu} 对，${nm(chat)} ${pa} 对，${w === 'user' ? '你赢了！' : w === 'ai' ? nm(chat) + '赢了。' : '平局。'}`);
        if (typeof gameAddRecord === 'function') gameAddRecord(chat, '翻牌配对', w, `${pu}:${pa}`);
        pushHidden(chat, `翻牌配对结束：${g.endNote}。可以自然回应（愿赌服输、撒娇耍赖都行）。`);
        return true;
    }
    // TA 的一整轮：记性由程序模拟（每轮开始时，每张见过的牌只有一定概率还记得），配对成功就继续翻，翻错换人
    function aiTurn(chat) {
        const g = game(chat); if (!g || g.status !== 'playing' || g.turn !== 'ai') return false;
        const keep = LEVELS[g.lv] ? LEVELS[g.lv].keep : .7, forget = !!g.forgetNext; g.forgetNext = false;
        const before = g.owner.slice(), moves = [], know = new Set();
        if (!forget) g.seen.forEach(i => { if (g.owner[i] == null && Math.random() < keep) know.add(i); });
        const free = () => g.owner.map((o, i) => o == null ? i : -1).filter(i => i >= 0);
        let guard = 0;
        while (guard++ < 80) {
            const rem = free(); if (rem.length < 2) break;
            let a = -1, b = -1;
            const by = {}; know.forEach(i => { if (g.owner[i] == null) (by[g.cards[i]] = by[g.cards[i]] || []).push(i); });
            const pr = Object.values(by).find(l => l.length >= 2);
            if (pr) { a = pr[0]; b = pr[1]; }
            else {
                const unk = rem.filter(i => !know.has(i)); a = pick(unk.length ? unk : rem);
                const m = Array.from(know).find(i => i !== a && g.owner[i] == null && g.cards[i] === g.cards[a]);
                if (m != null) b = m;
                else { const rest = rem.filter(i => i !== a), unk2 = rest.filter(i => !know.has(i)); b = pick(unk2.length ? unk2 : rest); }
            }
            const ok = g.cards[a] === g.cards[b]; moves.push({ i: a, j: b, ok });
            if (ok) { g.owner[a] = g.owner[b] = 'ai'; g.pairs.ai++; know.delete(a); know.delete(b); g.seen = g.seen.filter(x => x !== a && x !== b); g.mark = (g.mark || []).filter(x => x !== a && x !== b); }
            else { [a, b].forEach(x => { know.add(x); if (!g.seen.includes(x)) g.seen.push(x); }); break; }
        }
        if (!moves.length) { g.turn = 'user'; return false; }
        const N = nm(chat), parts = moves.map(m => `翻开${pos(g, m.i)}和${pos(g, m.j)}，${m.ok ? '配成一对' : '不一样'}`), lg0 = g.log.length;
        moves.forEach(m => addLog(g, `${N}翻开 ${pos(g, m.i)}、${pos(g, m.j)}，${m.ok ? '配成一对' : '不一样'}`));
        g.replay = { moves, before, lg: lg0 };
        const okN = moves.filter(m => m.ok).length;
        g.aiNote = `你这一轮：${parts.join('；')}。${okN ? '你这轮配成了 ' + okN + ' 对。' : '这轮没配成。'}现在比分：${me(chat)} ${g.pairs.user} 对，你 ${g.pairs.ai} 对`;
        g.turn = 'user';
        const ended = checkEnd(chat);
        pushHidden(chat, `系统执行了你的翻牌：${parts.join('；')}。${ended ? '牌已全部配完，游戏结束。' : '现在轮到' + me(chat) + '翻牌。'}`, true);
        save();
        try { if (window.GameWindow && GameWindow.isOpen(ID)) GameWindow.update(ID); } catch (e) { }
        return true;
    }

    // ---------- 提示词（只在游戏进行中才发；轮到 TA 时，在这次调用前由系统替 TA 翻好） ----------
    window.flipPromptText = function (character) {
        try {
            const g = character && character.flipGame; if (!g) return '';
            const M = character.myName || '对方';
            if (g.status === 'playing' && g.turn === 'ai') aiTurn(character);
            if (g.status === 'over') {
                if (g.endAt && Date.now() - g.endAt < 600000 && g.endNote) return `[翻牌配对刚刚结束] ${g.aiNote && g.replay ? g.aiNote + '。' : ''}${g.endNote}。请自然地回应这个结果。\n\n`;
                return '';
            }
            const rem = g.n - g.pairs.user - g.pairs.ai;
            return `[翻牌配对进行中] ${g.aiNote ? '刚刚发生的事：' + g.aiNote + '。' : ''}规则：${g.n * 2} 张牌盖着，每轮翻两张，一样就收走（算一对）并继续翻，不一样盖回换人，对数多的赢。比分：${M} ${g.pairs.user} 对，你 ${g.pairs.ai} 对，还剩 ${rem} 对没配。翻牌由系统在你回复前替你完成，结果在“刚刚发生的事”里，你不能发翻牌指令，直接对结果反应；别编造系统没发生的结果，也别报还没翻开的牌。像真人一起玩那样边玩边聊。现在轮到${M}翻牌，自然聊天即可。\n\n`;
        } catch (e) { return ''; }
    };

    // ---------- 窗口 ----------
    function css() {
        if (document.getElementById(STYLE_ID)) return;
        const s = document.createElement('style'); s.id = STYLE_ID;
        s.textContent = `
        #gw-overlay .fm-sub{font-size:12px;color:#999;line-height:1.8;margin:4px 0 6px;text-align:center;}
        #gw-overlay .fm-sec{font-size:12px;color:#9a9aa1;letter-spacing:1px;margin:14px 0 8px;display:flex;justify-content:space-between;align-items:baseline;}
        #gw-overlay .fm-sec small{font-size:11px;color:#b5b5ba;letter-spacing:0;}
        #gw-overlay .fm-opts{display:flex;gap:8px;}
        #gw-overlay .fm-o{flex:1;text-align:center;padding:9px 0;border-radius:12px;background:#f4f4f6;color:#6c6c74;font-size:13px;cursor:pointer;user-select:none;-webkit-user-select:none;transition:background .15s,color .15s,transform .12s;-webkit-tap-highlight-color:transparent;}
        #gw-overlay .fm-o:active{transform:scale(.97);}
        #gw-overlay .fm-o.on{background:#2a2a2e;color:#fff;}
        #gw-overlay .fm-o.dis{opacity:.4;pointer-events:none;}
        #gw-overlay .fm-prev{display:flex;gap:6px;margin-top:10px;}
        #gw-overlay .fm-prev .fm-face{flex:1;aspect-ratio:5/6;}
        #gw-overlay .fm-ups{display:grid;grid-template-columns:repeat(5,1fr);gap:6px;margin-top:10px;}
        #gw-overlay .fm-up{position:relative;aspect-ratio:1;border-radius:10px;overflow:hidden;background:#f4f4f6;}
        #gw-overlay .fm-up img{width:100%;height:100%;object-fit:cover;display:block;}
        #gw-overlay .fm-up i{position:absolute;right:3px;top:3px;width:17px;height:17px;border-radius:50%;background:rgba(0,0,0,.45);color:#fff;font-style:normal;font-size:12px;line-height:17px;text-align:center;cursor:pointer;}
        #gw-overlay .fm-add{display:flex;align-items:center;justify-content:center;aspect-ratio:1;border-radius:10px;border:1.5px dashed #d4d4da;color:#b0b0b6;font-size:22px;cursor:pointer;user-select:none;-webkit-user-select:none;}
        #gw-overlay .fm-btn{display:block;text-align:center;padding:12px 0;border-radius:14px;background:#2a2a2e;color:#fff;font-size:14px;letter-spacing:1px;margin-top:16px;cursor:pointer;user-select:none;-webkit-user-select:none;transition:transform .12s,opacity .12s;}
        #gw-overlay .fm-btn:active{transform:scale(.98);opacity:.85;}
        #gw-overlay .fm-btn.off{background:#f0f0f2;color:#b5b5ba;}
        #gw-overlay .fm-btn.soft{background:#f0f0f4;color:#3a3a42;margin-top:12px;}
        #gw-overlay .fm-link{font-size:12px;color:#b5b5ba;text-align:center;margin-top:12px;cursor:pointer;}
        #gw-overlay .fm-note{font-size:12px;color:#a0a0a6;text-align:center;margin-top:10px;line-height:1.6;}
        #gw-overlay .fm-hud{display:flex;align-items:center;gap:8px;}
        #gw-overlay .fm-chip{flex:1;min-width:0;display:flex;align-items:center;gap:7px;padding:7px 10px;border-radius:14px;background:#f4f4f6;border:1px solid transparent;transition:background .2s,border-color .2s,box-shadow .2s;}
        #gw-overlay .fm-chip.on{background:#fff;border-color:#2a2a2e;box-shadow:0 3px 10px rgba(40,40,60,.08);}
        #gw-overlay .fm-chip .av{width:22px;height:22px;border-radius:50%;background:#e6e6ea;color:#555;font-size:11px;font-weight:600;display:flex;align-items:center;justify-content:center;flex:none;}
        #gw-overlay .fm-chip b{flex:1;min-width:0;font-size:12px;font-weight:500;color:#555;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;}
        #gw-overlay .fm-chip em{font-style:normal;font-size:19px;font-weight:600;color:#222;line-height:1;}
        #gw-overlay .fm-chip small{font-size:10px;color:#a0a0a6;}
        #gw-overlay .fm-st{display:flex;align-items:center;justify-content:center;gap:10px;margin:10px 0;min-height:24px;font-size:12px;color:#a0a0a6;}
        #gw-overlay .fm-pill{background:#fff;border:1px solid #e8e8ec;border-radius:14px;padding:3px 13px;font-size:12px;color:#8c8c93;letter-spacing:.5px;}
        #gw-overlay .fm-pill.me{background:#2a2a2e;border-color:#2a2a2e;color:#fff;animation:fm-in .35s ease-out;}
        @keyframes fm-in{from{opacity:0;transform:translateY(4px)}}
        #gw-overlay .fm-dots i{display:inline-block;width:3px;height:3px;border-radius:50%;background:#aaa;margin-left:3px;animation:fm-dot 1.2s ease-in-out infinite;}
        #gw-overlay .fm-dots i:nth-child(2){animation-delay:.18s}#gw-overlay .fm-dots i:nth-child(3){animation-delay:.36s}
        @keyframes fm-dot{0%,80%,100%{opacity:.3}40%{opacity:1}}
        #gw-overlay .fm-grid{display:grid;grid-template-columns:repeat(var(--cols),minmax(0,1fr));gap:6px;}
        #gw-overlay .fm-c{position:relative;aspect-ratio:5/6;perspective:520px;-webkit-perspective:520px;cursor:pointer;-webkit-tap-highlight-color:transparent;user-select:none;-webkit-user-select:none;}
        #gw-overlay .fm-in{position:absolute;inset:0;transform-style:preserve-3d;-webkit-transform-style:preserve-3d;transition:transform .42s cubic-bezier(.3,1.25,.4,1);}
        #gw-overlay .fm-b,#gw-overlay .fm-f{position:absolute;inset:0;backface-visibility:hidden;-webkit-backface-visibility:hidden;}
        #gw-overlay .fm-f{transform:rotateY(180deg);}
        #gw-overlay .fm-c.up .fm-in{transform:rotateY(180deg);}
        #gw-overlay .fm-c:not(.up):not(.gone):active .fm-in{transform:scale(.94);}
        #gw-overlay .fm-b{border-radius:10px;box-sizing:border-box;background:radial-gradient(circle at 50% 50%,rgba(255,255,255,.6) 0 2px,transparent 2.6px) 0 0/12px 12px,linear-gradient(150deg,#d4dbf1,#eaedf9);border:1px solid rgba(255,255,255,.9);box-shadow:inset 0 0 0 3px rgba(255,255,255,.5),0 2px 6px rgba(60,70,120,.13);}
        #gw-overlay .fm-face{border-radius:10px;box-sizing:border-box;overflow:hidden;display:flex;align-items:center;justify-content:center;background:linear-gradient(150deg,var(--c1,#fff),var(--c2,#f6f6f8));border:1px solid rgba(255,255,255,.95);box-shadow:inset 0 0 0 1px rgba(0,0,0,.04),0 2px 6px rgba(60,70,120,.13);}
        #gw-overlay .fm-face svg{width:76%;height:76%;display:block;}
        #gw-overlay .fm-face img{width:100%;height:100%;object-fit:cover;display:block;}
        #gw-overlay .fm-c.mk .fm-b::after{content:"";position:absolute;left:50%;top:50%;width:12px;height:12px;margin:-6px 0 0 -6px;border-radius:50%;background:#a3acd9;box-shadow:0 0 0 3px #fff,0 0 0 6px rgba(163,172,217,.35);animation:fm-mk 1.6s ease-in-out infinite;}
        @keyframes fm-mk{50%{opacity:.35}}
        #gw-overlay .fm-c.done{pointer-events:none;}
        #gw-overlay .fm-c.done .fm-in{animation:fm-done .75s ease forwards;}
        #gw-overlay .fm-c.done .fm-f{box-shadow:0 0 0 3px rgba(255,214,120,.9),0 0 18px rgba(255,214,120,.85);}
        @keyframes fm-done{0%{transform:rotateY(180deg) scale(1)}30%{transform:rotateY(180deg) scale(1.14)}100%{transform:rotateY(180deg) scale(.5);opacity:0}}
        #gw-overlay .fm-c.gone{cursor:default;border-radius:10px;background:rgba(0,0,0,.025);pointer-events:none;}
        #gw-overlay .fm-c.gone::after{content:"";position:absolute;left:50%;top:50%;width:6px;height:6px;margin:-3px 0 0 -3px;border-radius:50%;background:var(--oc);}
        .fm-fly{position:fixed;z-index:9800;pointer-events:none;margin:0;}
        .fm-fly svg{width:76%;height:76%;display:block;}.fm-fly img{width:100%;height:100%;object-fit:cover;display:block;}
        #gw-overlay .fm-log{margin-top:12px;background:#fafafb;border-radius:12px;padding:0 10px;font-size:12px;color:#a0a0a6;line-height:20px;height:60px;overflow-y:auto;-webkit-overflow-scrolling:touch;box-sizing:content-box;}
        #gw-overlay .fm-log div:last-child{color:#333;}
        #gw-overlay .fm-log::before,#gw-overlay .fm-log::after{content:"";display:block;height:6px;}
        #gw-overlay .fm-res{position:relative;text-align:center;padding:22px 0 4px;overflow:hidden;}
        #gw-overlay .fm-res h3{margin:0;font-size:22px;font-weight:600;letter-spacing:4px;color:#222;animation:fm-pop .7s cubic-bezier(.2,1.4,.4,1) both;}
        #gw-overlay .fm-res .sc{display:flex;align-items:center;justify-content:center;gap:16px;margin:16px 0 6px;font-size:13px;color:#8c8c93;}
        #gw-overlay .fm-res .sc div{display:flex;flex-direction:column;align-items:center;gap:4px;}
        #gw-overlay .fm-res .sc em{font-style:normal;font-size:34px;font-weight:600;color:#222;line-height:1;}
        #gw-overlay .fm-res .sc span{font-size:20px;color:#c4c4ca;}
        @keyframes fm-pop{from{opacity:0;transform:scale(.6)}}
        #gw-overlay .fm-res .cf{position:absolute;top:-10px;width:7px;height:7px;border-radius:2px;opacity:0;animation:fm-fall 2.2s ease-in var(--d) both;}
        @keyframes fm-fall{0%{opacity:0;transform:translateY(0) rotate(0)}12%{opacity:1}100%{opacity:0;transform:translateY(190px) rotate(300deg)}}`;
        document.head.appendChild(s);
    }
    const faceInner = (g, k) => g.set === 'custom' ? `<img src="${g.imgs && g.imgs[k] ? g.imgs[k] : ''}" draggable="false">` : FACES[g.set][g.fk[k]].svg;
    const faceStyle = (g, k) => g.set === 'custom' ? '' : `--c1:${FACES[g.set][g.fk[k]].bg[0]};--c2:${FACES[g.set][g.fk[k]].bg[1]}`;
    const dots = '<span class="fm-dots"><i></i><i></i><i></i></span>';
    const rectOf = el => el ? el.getBoundingClientRect() : null;

    function boardHtml(g, ownerView) {
        const up = new Set(g.up || []), mk = new Set(g.mark || []);
        return `<div class="fm-grid" style="--cols:${g.cols}">` + g.cards.map((k, i) => {
            const ow = ownerView[i];
            if (ow) return `<div class="fm-c gone" style="--oc:${ow === 'user' ? 'rgba(42,42,46,.28)' : 'rgba(228,128,160,.6)'}"></div>`;
            return `<div class="fm-c${up.has(i) ? ' up' : ''}${mk.has(i) ? ' mk' : ''}" data-fm="card" data-i="${i}"><div class="fm-in"><div class="fm-b"></div><div class="fm-f fm-face" style="${faceStyle(g, k)}">${faceInner(g, k)}</div></div></div>`;
        }).join('') + '</div>';
    }
    function statusHtml(g, chat) {
        if (g.status !== 'playing' && !g.replay) return '';
        const rem = g.n - g.pairs.user - g.pairs.ai + (g.replay ? g.replay.moves.filter(m => m.ok).length : 0);
        let pill;
        if (g.replay) pill = `<span class="fm-pill">${esc(nm(chat))}正在翻牌${dots}</span>`;
        else if (g.turn === 'user') pill = `<span class="fm-pill me">${g.up ? '再翻一张' : '轮到你翻牌'}</span>`;
        else pill = `<span class="fm-pill">等${esc(nm(chat))}翻牌${dots}</span>`;
        return pill + `<span>还剩 ${rem} 对</span>`;
    }
    function setHud(body, chat, g, pu, pa, replayLive) {
        const on = replayLive ? 'ai' : (g.status === 'playing' && !g.replay ? g.turn : '');
        const mine = body.querySelector('.fm-chip.me'), ai = body.querySelector('.fm-chip.ai');
        if (mine) { mine.classList.toggle('on', on === 'user'); mine.querySelector('em').textContent = pu; }
        if (ai) { ai.classList.toggle('on', on === 'ai'); ai.querySelector('em').textContent = pa; }
        const st = body.querySelector('.fm-st'); if (st) st.innerHTML = replayLive ? `<span class="fm-pill">${esc(nm(chat))}正在翻牌${dots}</span><span>还剩 ${g.n - pu - pa} 对</span>` : statusHtml(g, chat);
    }
    // 一张牌飞向得分的一边
    function flyTo(cardEl, chipEl) {
        return;   // 已取消飞牌动画
        const f = cardEl && cardEl.querySelector('.fm-f'), r = rectOf(cardEl), t = rectOf(chipEl); if (!f || !r || !t || !r.width) return;
        const el = document.createElement('div'); el.className = 'fm-face fm-fly'; el.setAttribute('style', f.getAttribute('style') || ''); el.innerHTML = f.innerHTML;
        el.style.left = r.left + 'px'; el.style.top = r.top + 'px'; el.style.width = r.width + 'px'; el.style.height = r.height + 'px';
        document.body.appendChild(el);
        const dx = t.left + t.width / 2 - r.left - r.width / 2, dy = t.top + t.height / 2 - r.top - r.height / 2;
        const a = el.animate([{ transform: 'translate(0,0) scale(1)', opacity: 1 }, { transform: `translate(${dx * .35}px,${dy * .35 - 22}px) scale(1.15)`, opacity: 1, offset: .35 }, { transform: `translate(${dx}px,${dy}px) scale(.25)`, opacity: .2 }], { duration: 760, delay: 280, easing: 'cubic-bezier(.4,.1,.3,1)', fill: 'both' });
        a.onfinish = () => el.remove(); setTimeout(() => el.remove(), 2000);
    }
    function markDone(body, a, b, who) {
        const chip = body.querySelector(who === 'user' ? '.fm-chip.me' : '.fm-chip.ai');
        [a, b].forEach(el => { if (!el) return; flyTo(el, chip); el.classList.add('done'); });
    }

    // ---------- 你翻牌 ----------
    function userFlip(body, idx) {
        const chat = getChat(), g = game(chat);
        if (!g || g.status !== 'playing' || busy || g.replay) return;
        if (g.turn !== 'user') { toast(`现在轮到${nm(chat)}翻牌，点“请他翻牌”或回聊天点发送`); return; }
        if (g.owner[idx] != null || (g.up && g.up.includes(idx))) return;
        const el = body.querySelector(`.fm-c[data-i="${idx}"]`); if (!el) return;
        el.classList.add('up');
        if (!g.up) { g.up = [idx]; setHud(body, chat, g, g.pairs.user, g.pairs.ai); save(); return; }
        const i = g.up[0], j = idx; g.up = [i, j]; busy = true;
        { const st = body.querySelector('.fm-st'); if (st) st.innerHTML = '<span class="fm-pill">对比中…</span>'; }
        const my = token;
        setTimeout(async () => {
            if (my !== token) { busy = false; return; }
            const c = getChat(), gg = game(c); if (!gg || gg.status !== 'playing') { busy = false; return; }
            const ei = body.querySelector(`.fm-c[data-i="${i}"]`), ej = body.querySelector(`.fm-c[data-i="${j}"]`);
            const ok = gg.cards[i] === gg.cards[j], desc = `${pos(gg, i)}和${pos(gg, j)}`;
            gg.up = null;
            if (ok) {
                gg.owner[i] = gg.owner[j] = 'user'; gg.pairs.user++; gg.seen = gg.seen.filter(x => x !== i && x !== j); gg.mark = (gg.mark || []).filter(x => x !== i && x !== j);
                gg.tn.push(`翻开${desc}，配成一对`); addLog(gg, `你翻开 ${pos(gg, i)}、${pos(gg, j)}，配成一对`);
                markDone(body, ei, ej, 'user'); setHud(body, c, gg, gg.pairs.user, gg.pairs.ai);
                if (checkEnd(c)) { await save(); setTimeout(() => { busy = false; try { GameWindow.update(ID); } catch (e) { } }, 1300); return; }
                await save(); busy = false;
                const lg = body.querySelector('.fm-log'); if (lg) { lg.insertAdjacentHTML('beforeend', `<div>${esc(gg.log[gg.log.length - 1])}</div>`); lg.scrollTop = lg.scrollHeight; }
                return;
            }
            [i, j].forEach(x => { if (!gg.seen.includes(x)) gg.seen.push(x); });
            gg.tn.push(`翻开${desc}，不一样`); addLog(gg, `你翻开 ${pos(gg, i)}、${pos(gg, j)}，不一样`);
            if (ei) ei.classList.remove('up'); if (ej) ej.classList.remove('up');
            gg.turn = 'ai';
            pushHidden(c, `${me(c)}这一轮翻牌：${gg.tn.join('；')}。比分：${me(c)} ${gg.pairs.user} 对，你 ${gg.pairs.ai} 对。现在轮到你翻牌——系统会在你回复时替你翻好，你不用做什么，自然聊天并对${me(c)}刚才的翻牌反应一下就行。`);
            gg.tn = []; await save();
            setTimeout(() => { busy = false; try { GameWindow.update(ID); } catch (e) { } }, 480);
        }, 820);
    }

    // ---------- TA 翻牌的回放：把系统替 TA 翻好的牌，一步一步翻给你看 ----------
    function runReplay(body) {
        const chat = getChat(), g = game(chat); if (!g || !g.replay || replaying) return;
        replaying = true; busy = true; const my = ++token, moves = g.replay.moves;
        let pa = g.pairs.ai - moves.filter(m => m.ok).length; const pu = g.pairs.user;
        setHud(body, chat, g, pu, pa, true);
        const el = i => body.querySelector(`.fm-c[data-i="${i}"]`), live = () => my === token && body.isConnected;
        let t = 450;
        moves.forEach(m => {
            setTimeout(() => { if (live()) { const e = el(m.i); if (e) e.classList.add('up'); } }, t);
            setTimeout(() => { if (live()) { const e = el(m.j); if (e) e.classList.add('up'); } }, t + 700);
            setTimeout(() => {
                if (!live()) return;
                const a = el(m.i), b = el(m.j);
                if (m.ok) { markDone(body, a, b, 'ai'); pa++; setTimeout(() => { if (live()) setHud(body, chat, g, pu, pa, true); }, 900); }
                else { if (a) a.classList.remove('up'); if (b) b.classList.remove('up'); }
            }, t + 1600);
            t += 2300;
        });
        setTimeout(() => {
            if (my !== token) return;
            replaying = false; busy = false; g.replay = null; save();
            try { if (window.GameWindow && GameWindow.isOpen(ID)) GameWindow.update(ID); } catch (e) { }
        }, t + 150);
    }
    function tryReplay(body) {
        const g = game(getChat()); if (!g || !g.replay || replaying) return;
        const ov = document.getElementById('gw-overlay');
        if (!ov || !ov.classList.contains('show') || !body.isConnected) return;
        runReplay(body);
    }

    // ---------- 界面 ----------
    function readImg(file) {
        return new Promise((res, rej) => {
            const fr = new FileReader();
            fr.onload = () => { const im = new Image(); im.onload = () => { const S = 112, c = document.createElement('canvas'); c.width = c.height = S; const m = Math.min(im.width, im.height); c.getContext('2d').drawImage(im, (im.width - m) / 2, (im.height - m) / 2, m, m, 0, 0, S, S); res(c.toDataURL('image/jpeg', .82)); }; im.onerror = rej; im.src = fr.result; };
            fr.onerror = rej; fr.readAsDataURL(file);
        });
    }
    function renderSetup(body, chat) {
        const imgs = loadImgs(), custom = cfg.set === 'custom', ok = allowedSizes(imgs.length);
        if (custom && ok.length && !ok.includes(cfg.n)) cfg.n = ok[ok.length - 1];
        const opt = (k, v, label, on, dis) => `<div class="fm-o${on ? ' on' : ''}${dis ? ' dis' : ''}" data-fm="cfg" data-k="${k}" data-v="${v}">${label}</div>`;
        let prev = '';
        if (!custom) prev = `<div class="fm-prev">${FACES[cfg.set].slice(0, 6).map(f => `<div class="fm-face" style="--c1:${f.bg[0]};--c2:${f.bg[1]}">${f.svg}</div>`).join('')}</div>`;
        else prev = `<div class="fm-ups">${imgs.map((x, i) => `<div class="fm-up"><img src="${x.u}" draggable="false"><i data-fm="delimg" data-i="${i}">×</i></div>`).join('')}${imgs.length < 15 ? '<div class="fm-add" data-fm="addimg">+</div>' : ''}</div><div class="fm-note" style="margin-top:8px;">已选 ${imgs.length} / 15 张${imgs.length < 6 ? '，至少 6 张才能开局' : ''}。图片会自动裁成方形缩小，存在这台设备上。</div>`;
        const can = !custom || ok.length > 0;
        const hs = FACES[custom ? 'soft' : cfg.set].slice(0, 3), rots = [-12, 0, 12];
        body.innerHTML = `<div class="gx-hero"><div class="gx-stage" style="min-height:84px">${hs.map((f, i) => `<div class="fm-face" style="--c1:${f.bg[0]};--c2:${f.bg[1]};width:58px;height:70px;margin:0 -7px;transform:translateY(${i === 1 ? -6 : 2}px) rotate(${rots[i]}deg);box-shadow:0 10px 18px rgba(28,28,52,.14);position:relative;z-index:${i === 1 ? 2 : 1}">${f.svg}</div>`).join('')}</div><div class="gx-h1">翻牌配对</div><div class="gx-p">翻到一样的就收走并继续翻，翻错换对方，最后收得最多的人赢</div></div>
            <div class="fm-sec">牌面</div><div class="fm-opts">${SETS.map(s => opt('set', s[0], s[1], cfg.set === s[0])).join('')}</div>${prev}
            <div class="fm-sec">牌数${custom ? '<small>按上传的图片数量开放</small>' : ''}</div><div class="fm-opts">${[6, 10, 15].map(n => opt('n', n, SIZES[n].label, cfg.n === n, custom && !ok.includes(n))).join('')}</div>
            <div class="fm-sec">${esc(nm(chat))}的记性</div><div class="fm-opts">${LEVELS.map((l, i) => opt('lv', i, l.name, cfg.lv === i)).join('')}</div>
            <div class="fm-btn${can ? '' : ' off'}" data-fm="start">${can ? '开始游戏' : '先上传至少 6 张图片'}</div>`;
    }
    function renderResult(body, chat, g) {
        if (!g.resultShown) { g.resultShown = true; save(); }   // 结算页看过一次之后，下次再打开就回到开局页
        const N = esc(nm(chat)), w = g.winner, colors = ['#f7b6c8', '#ffd978', '#9fcdf5', '#a8dcb4', '#c8b6f2'];
        const cf = w === 'user' ? Array.from({ length: 16 }, (_, i) => `<i class="cf" style="left:${6 + i * 5.8}%;background:${colors[i % 5]};--d:${(i % 6) * .12}s"></i>`).join('') : '';
        body.innerHTML = `<div class="fm-res">${cf}<h3>${w === 'user' ? '你赢了' : w === 'ai' ? N + ' 赢了' : '平局'}</h3><div class="sc"><div><em>${g.pairs.user}</em>你</div><span>:</span><div><em>${g.pairs.ai}</em>${N}</div></div></div><div class="fm-btn" data-fm="again">再来一局</div>`;
    }
    function renderPlay(body, chat, g) {
        const ownerView = g.replay ? g.replay.before : g.owner;
        const pu = g.pairs.user, pa = g.pairs.ai - (g.replay ? g.replay.moves.filter(m => m.ok).length : 0);
        const myTurn = g.status === 'playing' && g.turn === 'user' && !g.replay, aiTurnNow = g.status === 'playing' && g.turn === 'ai' && !g.replay;
        const on = g.status === 'playing' && !g.replay ? g.turn : (g.replay ? 'ai' : '');
        let foot = '';
        if (myTurn) foot = `<div class="fm-note">翻两张牌，一样就收走并继续；翻错就换${esc(nm(chat))}。可以随时回聊天说话。</div>`;
        else if (aiTurnNow) foot = `<div class="fm-btn soft" data-fm="ask">请${esc(nm(chat))}翻牌</div><div class="fm-note" style="margin-top:8px;">也可以直接回聊天点发送，${esc(nm(chat))}回复时系统会替它翻好，这里会更新。</div>`;
        const link = g.status === 'playing' ? `<div class="fm-link" data-fm="end">${endAsk ? '再点一次确认结束' : '结束这局'}</div>` : '';
        body.innerHTML = `<div class="fm-hud"><div class="fm-chip me${on === 'user' ? ' on' : ''}"><span class="av">我</span><b>你</b><em>${pu}</em><small>对</small></div><div class="fm-chip ai${on === 'ai' ? ' on' : ''}"><span class="av">${esc(Array.from(nm(chat))[0] || 'T')}</span><b>${esc(nm(chat))}</b><em>${pa}</em><small>对</small></div></div>
            <div class="fm-st">${g.replay ? `<span class="fm-pill">${esc(nm(chat))}正在翻牌${dots}</span><span>还剩 ${g.n - pu - pa} 对</span>` : statusHtml(g, chat)}</div>
            ${boardHtml(g, ownerView)}
            <div class="fm-log">${(g.replay && g.replay.lg != null ? g.log.slice(0, g.replay.lg) : g.log).map(t => `<div>${esc(t)}</div>`).join('')}</div>${foot}${link}`;
        const lg = body.querySelector('.fm-log'), toEnd = () => { if (lg) lg.scrollTop = lg.scrollHeight; };
        toEnd(); setTimeout(toEnd, 30); setTimeout(toEnd, 200);
        if (g.replay) setTimeout(() => tryReplay(body), 150);
    }
    function bind(body) {
        if (body.dataset.boundFm) return; body.dataset.boundFm = '1';
        body.addEventListener('click', async e => {
            const t = e.target.closest('[data-fm]'); if (!t) return;
            const chat = getChat(); if (!chat) return;
            const a = t.dataset.fm, g = game(chat);
            if (a === 'card') { userFlip(body, +t.dataset.i); return; }
            if (a === 'cfg') { const k = t.dataset.k; cfg[k] = k === 'set' ? t.dataset.v : +t.dataset.v; saveCfg(); }
            else if (a === 'addimg') {
                const inp = document.createElement('input'); inp.type = 'file'; inp.accept = 'image/*'; inp.multiple = true;
                inp.onchange = async () => {
                    const list = loadImgs(); let bad = 0;
                    for (const f of Array.from(inp.files || [])) { if (list.length >= 15) break; try { list.push({ id: Date.now() + '_' + Math.random().toString(36).slice(2, 6), u: await readImg(f) }); } catch (er) { bad++; } }
                    saveImgs(list); if (bad) toast(bad + ' 张图片读取失败'); GameWindow.update(ID);
                };
                inp.click(); return;
            }
            else if (a === 'delimg') { const list = loadImgs(); list.splice(+t.dataset.i, 1); saveImgs(list); }
            else if (a === 'start') { if (t.classList.contains('off')) { toast('先上传至少 6 张图片'); return; } busy = false; replaying = false; token++; endAsk = false; await start(chat); }
            else if (a === 'again') { if (g) { g.dismissed = true; g.resultShown = true; g.imgs = null; await save(); } }
            else if (a === 'ask') {
                if (typeof isGenerating !== 'undefined' && isGenerating) { toast('对方正在回复，稍后再试'); return; }
                const chatId = chat.id; GameWindow.minimize();
                if (typeof getAiReply === 'function') { try { await getAiReply(chatId, 'private'); } catch (er) { console.warn('[flip] ask', er); } }
                return;
            }
            else if (a === 'end') {
                if (!endAsk) { endAsk = true; GameWindow.update(ID); return; }
                endAsk = false;
                if (g && g.status === 'playing') {
                    g.status = 'over'; g.winner = ''; g.dismissed = true; g.replay = null; g.imgs = null; g.endNote = ''; addLog(g, '这局已结束。');
                    if (typeof gameAddRecord === 'function') gameAddRecord(chat, '翻牌配对', '', '中途结束');
                    pushHidden(chat, `${me(chat)}中途结束了这局翻牌配对。游戏结束，可以自然回应。`); await save();
                }
            }
            GameWindow.update(ID);
        });
    }
    function render(body) {
        css();
        const chat = getChat(); if (!chat) { body.innerHTML = '<div class="fm-sub" style="margin:18px 0;">翻牌配对目前只支持私聊</div>'; return; }
        if (replaying) return;   // 回放进行中：别动 DOM，免得把正在翻的牌刷掉
        bind(body);
        const g = game(chat);
        if (!g || (g.status === 'over' && g.dismissed)) return renderSetup(body, chat);
        if (g.status === 'over' && !g.replay) return renderResult(body, chat, g);
        renderPlay(body, chat, g);
    }

    window.openFlipMatch = function () {
        const chat = getChat();
        if (!chat) { toast('翻牌配对目前只支持私聊'); return; }
        busy = false; replaying = false; token++; endAsk = false; cfg = loadCfg();
        const og = game(chat); if (og && og.status === 'over' && og.resultShown && !og.dismissed && !og.replay) { og.dismissed = true; og.imgs = null; save(); }   // 上一局的结算页已经看过，直接回到开局页
        GameWindow.open({
            id: ID, chatId: currentChatId, title: '翻牌配对', icon: FLIP_ICON, render,
            hintInfo: { help: '对方告诉你一对一样的牌在哪两个位置，窗口里也会在那两张牌上亮一个点', ease: '对方下一轮完全失忆，只能随便乱翻' },
            hint: kind => {
                const c = getChat(), g = c && c.flipGame; if (!g || g.status !== 'playing') return null;
                const M = c.myName || '对方'; g.hintUsed = g.hintUsed || {};
                if (g.hintUsed[kind]) return { no: '这一局已经用过了' };
                if (kind === 'help') {
                    const open = Array.from(new Set(g.cards.filter((k, i) => g.owner[i] == null)));
                    if (!open.length) return { no: '没有可提示的牌了' };
                    const k = pick(open), idx = g.cards.map((v, i) => v === k && g.owner[i] == null ? i : -1).filter(i => i >= 0);
                    g.mark = idx; g.hintUsed.help = true; save();
                    return `桌上有一对一样的牌，在${pos(g, idx[0])}和${pos(g, idx[1])}。系统已在${M}的窗口里把这两张牌标了出来。`;
                }
                g.forgetNext = true; g.hintUsed.ease = true; save();
                return `已按放水处理：你下一轮翻牌时会完全失忆，只能随便乱翻，不会记得之前翻开过的任何牌。`;
            },
            canClose: () => { const c = getChat(); return !(c && c.flipGame && c.flipGame.status === 'playing'); }
        });
    };
})();
