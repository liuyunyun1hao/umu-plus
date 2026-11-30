// SVG 图标库
const ShopIcons = {
    food: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M18 8h1a4 4 0 0 1 0 8h-1"></path><path d="M2 8h16v9a4 4 0 0 1-4 4H6a4 4 0 0 1-4-4V8z"></path><line x1="6" y1="1" x2="6" y2="4"></line><line x1="10" y1="1" x2="10" y2="4"></line><line x1="14" y1="1" x2="14" y2="4"></line></svg>`, // 汉堡/饮料
    gift: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 12 20 22 4 22 4 12"></polyline><rect x="2" y="7" width="20" height="5"></rect><line x1="12" y1="22" x2="12" y2="7"></line><path d="M12 7H7.5a2.5 2.5 0 0 1 0-5C11 2 12 7 12 7z"></path><path d="M12 7h4.5a2.5 2.5 0 0 0 0-5C13 2 12 7 12 7z"></path></svg>`, // 礼物盒
    gadget: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="5" y="2" width="14" height="20" rx="2" ry="2"></rect><line x1="12" y1="18" x2="12.01" y2="18"></line></svg>`, // 手机/数码
    pill: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M10.5 20.5l10-10a4.95 4.95 0 1 0-7-7l-10 10a4.95 4.95 0 1 0 7 7z"></path><line x1="8.5" y1="8.5" x2="15.5" y2="15.5"></line></svg>`, // 药丸
    mystery: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3"></path><line x1="12" y1="17" x2="12.01" y2="17"></line></svg>`, // 问号/盲盒
    flower: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 7.5a4.5 4.5 0 1 1 4.5 4.5M12 7.5A4.5 4.5 0 1 0 7.5 12M12 7.5V9m-4.5 3a4.5 4.5 0 1 1 4.5 4.5M7.5 12H9m3 4.5a4.5 4.5 0 1 1 4.5-4.5M12 16.5V15m4.5-3a4.5 4.5 0 1 0-4.5-4.5M16.5 12H15m-3 9v-6m0 0L8 12m4 6 4-6M12 21a9 9 0 1 1 0-18 9 9 0 0 1 0 18z"></path></svg>`, // 花
    clothes: `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M20.38 3.46L16 2a4 4 0 0 1-8 0L3.62 3.46a2 2 0 0 0-1.34 2.23l.58 3.47a1 1 0 0 0 .99.84H6v10c0 1.1.9 2 2 2h8a2 2 0 0 0 2-2V10h2.15a1 1 0 0 0 .99-.84l.58-3.47a2 2 0 0 0-1.34-2.23z"></path></svg>` // 衣服
};

// 全局商城状态
let shopState = {
    items: {},            // { 分类id: [商品...] }，和 chat.shopData.items 是同一个对象
    banner: null,
    currentTab: 'recommend',
    mode: 'feed',         // feed 逛 / searchhome 搜索主页 / search 搜索结果
    search: { keyword: '', items: [], exhausted: false },
    loadingMore: {},      // 正在加载的列表 key
    failed: {},           // 加载失败过的列表 key（失败后不自动重试）
    gen: 0,               // 「重新进货」时 +1，让进行中的旧请求作废
    cols: null,           // 瀑布流两列
    detail: null,
    detailCache: {},
    detailLoading: {},
    directBuy: null,      // 「立即购买」时只结算这一件
    recipient: null,
    paying: false,
    cart: []              // 购物车数组: [{ item, quantity }]
};

// 渲染 Tabs
function renderShopTabs() {
    const tabsContainer = document.querySelector('.shop-tabs');
    if (!tabsContainer) return;

    tabsContainer.innerHTML = '';
    
    let tabs = [
        { id: 'recommend', name: '推荐' },
        { id: 'food', name: '食堂' },
        { id: 'general', name: '百货' },
        { id: 'guess', name: '猜你喜欢' }
    ];

    // 合并自定义分类
    const customCategories = getCustomCategories();
    if (customCategories.length > 0) {
        tabs = tabs.concat(customCategories);
    }

    tabs.forEach(tab => {
        const el = document.createElement('div');
        el.className = `shop-tab-item ${shopState.currentTab === tab.id ? 'active' : ''}`;
        el.textContent = tab.name;
        el.dataset.id = tab.id;
        el.onclick = () => switchShopTab(tab.id);
        tabsContainer.appendChild(el);
    });
}

// 初始化商城
function initShopSystem() {
    console.log('initShopSystem called');
    // 渲染 Tab
    renderShopTabs();

    // 绑定下单按钮事件
    const confirmBtn = document.getElementById('shop-delivery-confirm');
    if (confirmBtn) {
        confirmBtn.onclick = confirmPurchase;
    }

    // 绑定刷新按钮事件
    const refreshBtn = document.getElementById('shop-refresh-btn');
    if (refreshBtn) {
        refreshBtn.onclick = forceRefreshShop;
    }

    // 绑定更多按钮事件
    const moreBtn = document.getElementById('shop-more-btn');
    console.log('Binding shop-more-btn, element found:', !!moreBtn);
    if (moreBtn) {
        moreBtn.onclick = () => {
            console.log('shop-more-btn clicked');
            const sheet = document.getElementById('shop-more-actionsheet');
            if (sheet) {
                sheet.classList.add('visible');
            } else {
                console.error('shop-more-actionsheet not found');
            }
        };
    }

    // 绑定更多菜单取消
    const moreCancelBtn = document.getElementById('shop-more-cancel-btn');
    if (moreCancelBtn) {
        moreCancelBtn.onclick = () => {
            document.getElementById('shop-more-actionsheet').classList.remove('visible');
        };
    }

    // 绑定提取商品按钮
    const pickupBtn = document.getElementById('shop-pickup-btn');
    if (pickupBtn) {
        pickupBtn.onclick = () => {
            document.getElementById('shop-more-actionsheet').classList.remove('visible');
            document.getElementById('shop-pickup-modal').classList.add('visible');
        };
    }

    // 绑定提取弹窗取消
    const pickupCancelBtn = document.getElementById('shop-pickup-cancel');
    if (pickupCancelBtn) {
        pickupCancelBtn.onclick = () => {
            document.getElementById('shop-pickup-modal').classList.remove('visible');
        };
    }

    // 绑定提取确认
    const pickupConfirmBtn = document.getElementById('shop-pickup-confirm');
    if (pickupConfirmBtn) {
        pickupConfirmBtn.onclick = handlePickupConfirm;
    }

    // 绑定分类管理按钮
    const categoryManageBtn = document.getElementById('shop-category-manage-btn');
    if (categoryManageBtn) {
        categoryManageBtn.onclick = () => {
            document.getElementById('shop-more-actionsheet').classList.remove('visible');
            openCategoryManager();
        };
    }

    // 绑定分类管理模态框按钮
    const addCategoryBtn = document.getElementById('shop-add-category-btn');
    if (addCategoryBtn) {
        addCategoryBtn.onclick = addCategory;
    }

    const closeCategoryBtn = document.getElementById('shop-category-close-btn');
    if (closeCategoryBtn) {
        closeCategoryBtn.onclick = () => {
            document.getElementById('shop-category-manage-modal').classList.remove('visible');
            // 关闭时刷新 Tab 显示（如果修改了分类）
            renderShopTabs();
        };
    }
    
    // 初始化购物车 UI
    initCartUI();

    // 搜索栏 / 无限滚动
    initShopSearch();
}

// --- 自定义分类管理 ---

function getShopSettings() {
    const chat = db.characters.find(c => c.id === currentChatId);
    if (chat && chat.shopSettings) {
        return chat.shopSettings;
    }
    return { customCategories: [], itemCount: 8 };
}

async function saveShopSettings(settings) {
    const chat = db.characters.find(c => c.id === currentChatId);
    if (!chat) return;
    chat.shopSettings = settings;
    await dexieDB.characters.update(chat.id, { shopSettings: chat.shopSettings });
}

function getCustomCategories() {
    const settings = getShopSettings();
    return settings.customCategories || [];
}

async function saveCustomCategories(categories) {
    const settings = getShopSettings();
    settings.customCategories = categories;
    await saveShopSettings(settings);
}

async function saveItemCount() {
    const countInput = document.getElementById('shop-item-count');
    if (!countInput) return;
    
    let count = parseInt(countInput.value);
    if (isNaN(count) || count < 1) count = 8;
    if (count > 50) count = 50; // 限制最大数量
    
    const settings = getShopSettings();
    settings.itemCount = count;
    await saveShopSettings(settings);
}

function openCategoryManager() {
    const modal = document.getElementById('shop-category-manage-modal');
    modal.classList.add('visible');
    
    // 填充数量设置
    const settings = getShopSettings();
    const countInput = document.getElementById('shop-item-count');
    if (countInput) {
        countInput.value = settings.itemCount || 8;
    }
    
    renderCategoryList();
}

function renderCategoryList() {
    const list = document.getElementById('shop-category-list');
    const categories = getCustomCategories();
    
    if (categories.length === 0) {
        list.innerHTML = '<div style="text-align:center; color:#999; padding:20px;">暂无自定义分类</div>';
        return;
    }

    list.innerHTML = categories.map((cat, index) => `
        <div style="display:flex; justify-content:space-between; align-items:center; padding:10px; border-bottom:1px solid #eee;">
            <div style="flex:1;">
                <div style="font-weight:bold;">${cat.name} <span style="font-weight:normal; color:#999; font-size:12px;">(${cat.id})</span></div>
                <div style="font-size:12px; color:#666;">${cat.prompt}</div>
            </div>
            <button class="btn btn-danger btn-small" onclick="deleteCategory(${index})" style="margin-left:10px;">删除</button>
        </div>
    `).join('');
}

async function addCategory() {
    const idInput = document.getElementById('shop-cat-id');
    const nameInput = document.getElementById('shop-cat-name');
    const promptInput = document.getElementById('shop-cat-prompt');
    
    const id = idInput.value.trim();
    const name = nameInput.value.trim();
    const prompt = promptInput.value.trim();

    if (!id || !name || !prompt) {
        showToast('请填写完整信息');
        return;
    }

    // 检查 ID 是否冲突 (包括默认分类)
    const defaultIds = ['recommend', 'food', 'general', 'guess', 'character_choice'];
    const currentCategories = getCustomCategories();
    if (defaultIds.includes(id) || currentCategories.some(c => c.id === id)) {
        showToast('分类 ID 已存在，请更换');
        return;
    }

    currentCategories.push({ id, name, prompt });
    await saveCustomCategories(currentCategories);
    
    // 清空输入
    idInput.value = '';
    nameInput.value = '';
    promptInput.value = '';
    
    renderCategoryList();
    showToast('添加成功');
}

async function deleteCategory(index) {
    if (!confirm('确定要删除这个分类吗？')) return;
    
    const categories = getCustomCategories();
    categories.splice(index, 1);
    await saveCustomCategories(categories);
    renderCategoryList();
}

// 将 deleteCategory 暴露给全局以便 HTML onclick 调用
window.deleteCategory = deleteCategory;

// 处理提取商品确认
async function handlePickupConfirm() {
    const input = document.getElementById('shop-pickup-input');
    const code = input.value.trim();
    
    if (!code) {
        showToast('请输入口令');
        return;
    }

    // 查找匹配的订单
    const chat = db.characters.find(c => c.id === currentChatId);
    if (!chat) return;

    let found = false;
    let foundItemName = '';

    // 遍历历史记录查找未提取的自提订单
    // 格式: [A为B下单了：自提口令: xxx|金额|商品清单]
    // 注意：口令匹配忽略大小写和空格
    for (let i = chat.history.length - 1; i >= 0; i--) {
        const msg = chat.history[i];
        if (msg.role === 'assistant' && !msg.isPickedUp) {
            const match = msg.content.match(/\[.*?为.*?下单了：自提口令:\s*(.*?)\|.*?\|(.*?)\]/);
            if (match) {
                const msgCode = match[1].trim();
                const items = match[2].trim();
                
                if (msgCode.toLowerCase() === code.toLowerCase()) {
                    // 匹配成功
                    msg.isPickedUp = true;
                    found = true;
                    foundItemName = items;
                    break; // 只提取最近的一单，或者全部提取？这里假设一次提取一单
                }
            }
        }
    }

    if (found) {
        await saveData();
        document.getElementById('shop-pickup-modal').classList.remove('visible');
        input.value = '';
        
        // 刷新聊天界面以显示商品名
        renderMessages(false, false); // 重新渲染，不强制滚动
        
        // 弹窗提示成功
        alert(`提取成功！\n你获得了：${foundItemName}`);
        
        // 可选：发送一条系统消息或用户消息确认
        // sendSystemMessage(`成功提取了 ${foundItemName}`);
    } else {
        showToast('口令无效或商品已被提取');
    }
}

function initCartUI() {
    // 移除可能存在的旧元素
    const oldFab = document.querySelector('.shop-cart-fab');
    if (oldFab) oldFab.remove();
    const oldPanel = document.querySelector('.shop-cart-panel');
    if (oldPanel) oldPanel.remove();
    const oldOverlay = document.querySelector('.shop-cart-overlay');
    if (oldOverlay) oldOverlay.remove();

    const shopScreen = document.getElementById('shop-screen');
    if (!shopScreen) return;

    // 1. 创建悬浮球 (Ins风胶囊)
    const fab = document.createElement('div');
    fab.className = 'shop-cart-fab';
    fab.innerHTML = `
        <div class="shop-cart-content">
            <div class="shop-cart-icon">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
            </div>
            <div class="shop-cart-price-group">
                <span class="shop-cart-divider"></span>
                <span class="shop-cart-total">¥0.00</span>
            </div>
        </div>
        <div class="shop-cart-badge" style="display: none;">0</div>
    `;
    fab.onclick = toggleCartPanel;
    shopScreen.appendChild(fab);

    // 2. 创建遮罩层
    const overlay = document.createElement('div');
    overlay.className = 'shop-cart-overlay';
    overlay.onclick = closeCartPanel;
    shopScreen.appendChild(overlay);

    // 3. 创建购物车面板
    const panel = document.createElement('div');
    panel.className = 'shop-cart-panel';
    panel.innerHTML = `
        <div class="cart-header">
            <span>购物清单</span>
            <span class="cart-clear-btn" onclick="clearCart()">清空</span>
        </div>
        <div class="cart-items-container">
            <!-- 动态生成 -->
            <div class="cart-empty-tip">购物车是空的</div>
        </div>
        <div class="cart-footer">
            <div class="cart-total-price">¥0.00</div>
            <button class="cart-checkout-btn" disabled onclick="openCartDeliveryModal()">去结算</button>
        </div>
    `;
    shopScreen.appendChild(panel);
}

// 购物车操作
function addToCart(item) {
    const existing = shopState.cart.find(i => i.item.name === item.name);
    if (existing) {
        existing.quantity++;
    } else {
        shopState.cart.push({ item: item, quantity: 1 });
    }
    updateCartUI();
    
    // 简单的飞入动画效果 (可选，这里先只更新数字)
    const badge = document.querySelector('.shop-cart-badge');
    badge.classList.add('bump');
    setTimeout(() => badge.classList.remove('bump'), 200);
}

function removeFromCart(itemName) {
    const index = shopState.cart.findIndex(i => i.item.name === itemName);
    if (index > -1) {
        shopState.cart[index].quantity--;
        if (shopState.cart[index].quantity <= 0) {
            shopState.cart.splice(index, 1);
        }
        updateCartUI();
    }
}

function clearCart() {
    shopState.cart = [];
    updateCartUI();
    closeCartPanel();
}

function updateCartUI() {
    const totalCount = shopState.cart.reduce((sum, i) => sum + i.quantity, 0);
    const totalPrice = shopState.cart.reduce((sum, i) => sum + (parseFloat(i.item.price) * i.quantity), 0);

    // 更新悬浮球
    const fab = document.querySelector('.shop-cart-fab');
    const badge = document.querySelector('.shop-cart-badge');
    const priceGroup = document.querySelector('.shop-cart-price-group');
    const totalEl = document.querySelector('.shop-cart-total');

    if (totalCount > 0) {
        badge.textContent = totalCount;
        badge.style.display = 'flex';
        fab.classList.add('has-items');
        if (priceGroup) priceGroup.style.display = 'flex';
        if (totalEl) totalEl.textContent = `¥${totalPrice.toFixed(2)}`;
    } else {
        badge.style.display = 'none';
        fab.classList.remove('has-items');
        if (priceGroup) priceGroup.style.display = 'none';
    }

    // 更新面板列表
    const container = document.querySelector('.cart-items-container');
    if (shopState.cart.length === 0) {
        container.innerHTML = `<div class="cart-empty-tip">购物车是空的</div>`;
        document.querySelector('.cart-checkout-btn').disabled = true;
    } else {
        container.innerHTML = shopState.cart.map((entry, idx) => `
            <div class="cart-item-row">
                <div class="cart-item-name">${shopEsc(entry.item.name)}</div>
                <div class="cart-item-price">¥${entry.item.price}</div>
                <div class="cart-item-controls">
                    <button class="cart-ctrl-btn minus" onclick="cartStep(${idx}, -1)">-</button>
                    <span class="cart-item-qty">${entry.quantity}</span>
                    <button class="cart-ctrl-btn plus" onclick="cartStep(${idx}, 1)">+</button>
                </div>
            </div>
        `).join('');
        document.querySelector('.cart-checkout-btn').disabled = false;
    }

    // 更新总价
    const panelTotal = document.querySelector('.cart-total-price');
    if (panelTotal) panelTotal.textContent = `¥${totalPrice.toFixed(2)}`;
}

function toggleCartPanel() {
    const panel = document.querySelector('.shop-cart-panel');
    const overlay = document.querySelector('.shop-cart-overlay');
    if (panel.classList.contains('active')) {
        closeCartPanel();
    } else {
        panel.classList.add('active');
        overlay.classList.add('active');
    }
}

function closeCartPanel() {
    document.querySelector('.shop-cart-panel').classList.remove('active');
    document.querySelector('.shop-cart-overlay').classList.remove('active');
}

// 将 addToCart 暴露给全局以便 HTML 字符串调用（如果需要）
window.addToCart = addToCart;
window.removeFromCart = removeFromCart;
window.clearCart = clearCart;
window.openCartDeliveryModal = openCartDeliveryModal;
window.toggleCartPanel = toggleCartPanel;
window.closeCartPanel = closeCartPanel;

// ===================== 商城：瀑布流 / 搜索 / 商品详情 =====================
const SHOP_TYPES = ['food', 'gift', 'gadget', 'pill', 'mystery', 'flower', 'clothes'];
const SHOP_SOFT = [['#f3f3f3', '#e6e6e6'], ['#efefef', '#e0e0e0'], ['#f5f5f5', '#e9e9e9'], ['#f0f0f0', '#e2e2e2'], ['#f4f4f4', '#e4e4e4'], ['#eeeeee', '#dfdfdf']];
const SHOP_TAGS = ['包邮', '正品保障', '30分钟达', '次日达', '2-4天达', '退货包运费', '热卖', '新品', '满减'];
const SHOP_SHOPS = ['喝了么优选', '小确幸杂货铺', '夜猫子商行', '晴天百货', '木子家的小店', '街角补给站'];
const SHOP_FEED_CAP = 100;     // 每个分类最多攒这么多件
const SHOP_SEARCH_CAP = 60;    // 一次搜索最多这么多件

function shopHash(s) {
    let h = 0;
    for (const ch of String(s)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
    return h;
}
function shopNorm(s) {
    return String(s || '').replace(/[\s·・,，。.!！\-—_（）()【】\[\]「」]/g, '').toLowerCase();
}
function shopUnescape(s) {
    return String(s || '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, '&');
}
function shopGuessType(name) {
    const n = String(name || '');
    if (/花|玫瑰|绿植|盆栽|向日葵/.test(n)) return 'flower';
    if (/药|维生素|感冒|口罩|创可贴|胶囊|冲剂/.test(n)) return 'pill';
    if (/衣|裙|裤|鞋|帽|袜|外套|围巾|卫衣|包包|手套/.test(n)) return 'clothes';
    if (/手机|耳机|充电|键盘|鼠标|相机|灯|音箱|数据线|投影|手表|电/.test(n)) return 'gadget';
    if (/饭|面|茶|咖啡|奶|饮|零食|蛋糕|糖|饼|肉|鸡|鱼|汉堡|披萨|水果|薯|巧克力|粥|汤|串|酒/.test(n)) return 'food';
    if (/礼|盒|玩偶|公仔|贺卡|摆件|香薰|挂件/.test(n)) return 'gift';
    return 'mystery';
}

// 商品的展示信息：AI 没给的就按名字稳定地补一个（同一件商品每次看到都一样）
// 注意：这里一律用 >>>（无符号右移），用 >> 会得到负数、取不到值
function shopView(it) {
    const h = shopHash(it.name);
    const pick = (arr, shift) => arr[(h >>> shift) % arr.length];
    const price = parseFloat(it.price) || 0;
    let tags = Array.isArray(it.tags) ? it.tags.slice(0, 2) : [];
    if (!tags.length) {
        tags = [pick(SHOP_TAGS, 0)];
        const t2 = pick(SHOP_TAGS, 5);
        if (t2 !== tags[0]) tags.push(t2);
    }
    let orig = parseFloat(it.orig);
    if (!isFinite(orig) || orig <= price) orig = Math.round(price * (1.12 + ((h >>> 9) % 45) / 100) * 10) / 10;
    const shop = it.shop || pick(SHOP_SHOPS, 0);
    return {
        grad: SHOP_SOFT[h % SHOP_SOFT.length],
        shop: shop,
        shopMono: Array.from(shop)[0] || '店',
        mono: Array.from(String(it.name || ''))[0] || '·',
        sales: it.sales || `月销${[120, 300, 800, 1200, 2000, 5000][(h >>> 5) % 6]}+`,
        rating: (it.detail && it.detail.rating) || (4.5 + ((h >>> 7) % 5) / 10).toFixed(1),
        tags: tags,
        orig: orig > price && price >= 1 ? String(orig) : ''
    };
}

// ---------- AI 输出的解析（用正则，比严格 XML 宽容） ----------
function shopTag(block, tag) {
    const m = new RegExp(`<${tag}>([\\s\\S]*?)</${tag}>`, 'i').exec(block);
    if (!m) return '';
    return shopUnescape(m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').replace(/<[^>]+>/g, '').trim());
}
function shopParseItems(xml) {
    const out = [];
    const re = /<item>([\s\S]*?)<\/item>/gi;
    let m;
    while ((m = re.exec(xml))) {
        const b = m[1];
        const name = shopTag(b, 'name') || shopTag(b, 'n') || shopTag(b, 'title');
        const price = parseFloat(shopTag(b, 'price').replace(/[,，¥￥元\s]/g, ''));
        if (!name || !isFinite(price) || price <= 0) continue;
        const type = shopTag(b, 'type').toLowerCase();
        out.push({
            name: name,
            desc: shopTag(b, 'desc'),
            price: String(Math.round(price * 100) / 100),
            type: SHOP_TYPES.includes(type) ? type : shopGuessType(name),
            tags: shopTag(b, 'tags').split(/[|｜、,，]/).map(t => t.trim()).filter(Boolean).slice(0, 2),
            shop: shopTag(b, 'shop'),
            sales: shopTag(b, 'sales'),
            isAd: /true/i.test(shopTag(b, 'isAd'))
        });
    }
    return out;
}
function shopParseBanner(xml) {
    const m = /<banner>([\s\S]*?)<\/banner>/i.exec(xml);
    if (!m) return null;
    const title = shopTag(m[1], 'title');
    if (!title) return null;
    return { title: title, desc: shopTag(m[1], 'desc'), bgStart: shopTag(m[1], 'bgStart'), bgEnd: shopTag(m[1], 'bgEnd') };
}
function shopParseDetail(xml) {
    const m = /<detail>([\s\S]*?)<\/detail>/i.exec(xml);
    if (!m) return null;
    const b = m[1];
    const reviews = [];
    const re = /<r>([\s\S]*?)<\/r>/gi;
    let r;
    while ((r = re.exec(b))) {
        const text = shopTag(r[1], 'text');
        if (!text) continue;
        reviews.push({ user: shopTag(r[1], 'user') || '匿名买家', text: text, rate: Math.min(5, Math.max(1, parseInt(shopTag(r[1], 'rate'), 10) || 5)) });
    }
    const rating = parseFloat(shopTag(b, 'rating'));
    return {
        intro: shopTag(b, 'intro'),
        skus: shopTag(b, 'skus').split(/[|｜]/).map(s => s.trim()).filter(Boolean).slice(0, 6),
        rating: isFinite(rating) && rating > 0 && rating <= 5 ? rating.toFixed(1) : '',
        reviews: reviews.slice(0, 4)
    };
}

// ---------- 调用 AI ----------
async function callShopAI(prompt) {
    const apiConfig = resolveAuxiliaryApiConfig('shop');
    try {
        const sec = db.apiSettings && db.apiSettings.secondary;
        const useSec = !!(sec && sec.enabled && sec.routes && sec.routes.shop);
        console.log(`[商城] 本次生成使用：${useSec ? '副 API' : '主 API'}（${apiConfig.model || '未设置模型'}）`);
    } catch (e) { }
    let { url, key, model, provider } = apiConfig;
    let requestBody, endpoint, headers;
    if (provider === 'gemini') {
        endpoint = `${url}/v1beta/models/${model}:generateContent?key=${key}`;
        headers = { 'Content-Type': 'application/json' };
        requestBody = {
            contents: [{ role: 'user', parts: [{ text: '你是一个只输出 XML 数据的 API 接口。' + prompt }] }],
            generationConfig: { temperature: 0.85 }
        };
    } else {
        endpoint = `${url}/v1/chat/completions`;
        headers = { 'Content-Type': 'application/json', 'Authorization': `Bearer ${key}` };
        requestBody = {
            model: model,
            messages: [
                { role: 'system', content: '你是一个只输出 XML 数据的 API 接口。' },
                { role: 'user', content: prompt }
            ],
            temperature: 0.85
        };
    }
    let content = await fetchAiResponse(apiConfig, requestBody, headers, endpoint);
    return String(content || '').replace(/```xml/g, '').replace(/```/g, '').trim();
}

function shopBatchSize() {
    const n = parseInt(getShopSettings().itemCount, 10);
    return isNaN(n) ? 8 : Math.min(20, Math.max(1, n));
}

function shopCatDesc(cat, chat) {
    const map = {
        recommend: '综合推荐：按照当前世界观，模拟购物软件的主推送页面，包含当前热门趋势、流行商品、广告等。',
        food: '食堂：外卖、食物、饮料、零食。',
        general: '百货市场：日用品、礼物、数码、服饰。',
        guess: `猜你喜欢：针对用户（${chat.myName}），模拟大数据推送，生成Ta可能会想购买的商品，这些商品应该反映Ta的兴趣、需求或我们最近聊到的话题。`
    };
    if (map[cat]) return map[cat];
    const c = getCustomCategories().find(x => x.id === cat);
    return c ? `${c.name}：${c.prompt}` : '';
}

// Ta 的购物车（查手机里那个）→ 商城里的「Ta 想要」商品
function shopWantedItems() {
    const chat = db.characters.find(c => c.id === currentChatId);
    const list = chat && chat.peekData && chat.peekData.cart && Array.isArray(chat.peekData.cart.items) ? chat.peekData.cart.items : [];
    return list.map(i => {
        const price = parseFloat(String(i.price).replace(/[^\d.]/g, ''));
        if (!i.title || !isFinite(price) || price <= 0) return null;
        const type = shopGuessType(i.title);
        return { name: i.title, desc: i.spec || '', price: String(Math.round(price * 100) / 100), type: type, shop: '', sales: '', isAd: false, wanted: true };
    }).filter(Boolean);
}

function shopBuildPrompt(o) {
    const chat = o.chat;
    const contextPrompt = generatePrivateSystemPrompt(chat);
    const now = new Date();
    const dateStr = `${now.getMonth() + 1}月${now.getDate()}日`;

    let hs = filterHistoryForAI(chat, chat.history.slice(-50));
    hs = hs.slice(-((o.cat === 'guess' || o.keyword) ? 20 : 8));
    const recentHistory = hs.map(m => `${m.role === 'user' ? '我' : chat.realName}: ${m.content}`).join('\n');

    const wanted = shopWantedItems().map(i => i.name).slice(0, 6);
    const wantedLine = (wanted.length && !o.keyword && (o.cat === 'recommend' || o.cat === 'guess'))
        ? `\n    ${chat.realName}的购物车里现在有：${wanted.join('、')}。可以让少数商品与它们同类或可搭配，但不要原样重复这些商品。`
        : '';
    const avoidLine = o.avoid && o.avoid.length ? `\n    以下商品已经出现过，不要重复：${o.avoid.join('、')}。` : '';
    const topic = o.activity
        ? `这是购物软件里正在进行的活动「${o.activity.title}」${o.activity.desc ? '（' + o.activity.desc + '）' : ''}的活动会场。请生成适合出现在这个活动会场里的商品：来自不同店铺、不同品类，价格体现活动优惠。`
        : o.keyword
        ? `用户在购物软件里搜索了「${o.keyword}」。请生成与这个关键词相关的商品搜索结果：来自不同店铺、不同价位，偶尔夹带 1 个相近的广告商品。`
        : `商品分类：${shopCatDesc(o.cat, chat)}`;
    const bannerXml = o.needBanner ? `
      <banner>
        <title>活动标题（符合今日日期或随机节日的促销语）</title>
        <desc>活动标语</desc>
      </banner>` : '';

    return `
    ${contextPrompt}

    ---

    【最近聊天记录】
    ${recentHistory}

    ---

    【任务指令】
    你需要模拟知名购物软件"喝了么"的商品流。请根据当前世界观、时代背景、今天的日期（${dateStr}），生成 ${o.count} 个商品。
    ${topic}${wantedLine}${avoidLine}

    【商品字段】
    *   name: 商品标题（像真实购物软件的标题，可带品牌感与卖点）。
    *   desc: 商品规格或卖点，一句话。（禁止学习角色口吻，需客观平然）
    *   price: 价格（数字，符合世界观和商品常识）。
    *   type: 只能从以下选择一个：'food', 'gift', 'gadget', 'pill', 'mystery', 'flower', 'clothes'。
    *   tags: 1-2 个营销小标签，用 | 分隔，如：包邮|30分钟达|满30减5。
    *   shop: 店铺名。
    *   sales: 销量文案，如"月销1000+"、"已售2.3万"。
    *   isAd: 是否为广告商品 (true/false)，广告不超过 1 成。

    【输出格式】
    只输出纯 XML 数据，不要包含 markdown 代码块标记，不要有任何其他解释文字：
    <shop>${bannerXml}
      <items>
        <item>
          <name>商品标题</name>
          <desc>商品规格</desc>
          <price>9.9</price>
          <type>food</type>
          <tags>包邮|30分钟达</tags>
          <shop>店铺名</shop>
          <sales>月销1000+</sales>
          <isAd>false</isAd>
        </item>
        ... (共 ${o.count} 个)
      </items>
    </shop>
    `;
}

// ---------- 页面状态 ----------
function shopContainer() { return document.getElementById('shop-content-container'); }
function shopFeedKey() {
    return shopState.mode === 'search' ? 'search:' + shopState.search.keyword : 'cat:' + shopState.currentTab;
}
function shopBaseList(tab) { return shopState.items[tab] || []; }

// 当前要显示的列表（推荐页顶上会混进 Ta 购物车里的东西）
function shopCurrentList() {
    if (shopState.mode === 'search') return shopState.search.items;
    const base = shopBaseList(shopState.currentTab);
    if (shopState.currentTab !== 'recommend' || !base.length) return base;
    const seen = new Set(base.map(i => shopNorm(i.name)));
    return shopWantedItems().filter(w => !seen.has(shopNorm(w.name))).slice(0, 2).concat(base);
}

// ---------- 打开商城 / 切换 Tab ----------
async function openShopScreen() {
    shopState.currentTab = 'recommend';
    shopState.mode = 'feed';
    resetShopSearchUI();
    closeShopDetail();
    closeShopMe();
    renderShopTabs();
    switchScreen('shop-screen');
    shopSettleOrders();
    updateBagBadge();

    const chat = db.characters.find(c => c.id === currentChatId);
    if (chat && chat.shopData && chat.shopData.items) {
        shopState.banner = chat.shopData.banner || null;
        shopState.items = chat.shopData.items;
    } else {
        shopState.banner = null;
        shopState.items = {};
    }
    renderShopContent();
    const c = shopContainer();
    if (c) c.scrollTop = 0;
}

function switchShopTab(tabId) {
    shopState.currentTab = tabId;
    updateTabsUI(tabId);
    renderShopContent();      // 没商品的分类会显示「开始进货」，点了才调用 API
    const c = shopContainer();
    if (c) c.scrollTop = 0;
}

function updateTabsUI(activeId) {
    const tabsContainer = document.querySelector('.shop-tabs');
    if (!tabsContainer) return;
    Array.from(tabsContainer.children).forEach(el => {
        el.classList.toggle('active', el.dataset.id === activeId);
    });
}

function getTabName(id) {
    const map = { 'recommend': '推荐', 'food': '食堂', 'general': '百货', 'guess': '猜你喜欢' };
    if (map[id]) return map[id];
    const found = getCustomCategories().find(c => c.id === id);
    return found ? found.name : id;
}

// 重新进货：清空所有商品，从推荐页重新来
async function forceRefreshShop() {
    const sheet = document.getElementById('shop-more-actionsheet');
    if (sheet) sheet.classList.remove('visible');
    const hasItems = Object.values(shopState.items || {}).some(a => a && a.length);
    if (hasItems && !confirm('确定要清空当前商品并重新进货吗？')) return;

    const chat = db.characters.find(c => c.id === currentChatId);
    if (chat) {
        delete chat.shopData;
        await dexieDB.characters.update(chat.id, { shopData: null });
    }
    shopState.gen++;
    shopState.items = {};
    shopState.banner = null;
    shopState.failed = {};
    shopState.loadingMore = {};
    shopState.currentTab = 'recommend';
    shopState.mode = 'feed';
    resetShopSearchUI();
    updateTabsUI('recommend');
    shopLoadBatch({ cat: 'recommend', initial: true });
}

// ---------- 加载一批商品 ----------
async function shopLoadBatch(o) {
    const isSearch = !!o.keyword;
    const key = isSearch ? 'search:' + o.keyword : 'cat:' + o.cat;
    if (shopState.loadingMore[key]) return;
    const chat = db.characters.find(c => c.id === currentChatId);
    if (!chat) return;

    const gen = shopState.gen, itemsRef = shopState.items, searchRef = shopState.search;
    const list = isSearch ? searchRef.items : (itemsRef[o.cat] = itemsRef[o.cat] || []);
    const cap = isSearch ? SHOP_SEARCH_CAP : SHOP_FEED_CAP;
    if (list.length >= cap) { setFeedFoot('end'); return; }

    shopState.loadingMore[key] = true;
    shopState.failed[key] = false;
    if (o.initial && !list.length) renderShopLoading(isSearch); else setFeedFoot('loading');

    let ok = false;
    try {
        const needBanner = !isSearch && o.cat === 'recommend' && !shopState.banner;
        const prompt = shopBuildPrompt({
            chat: chat, cat: o.cat, keyword: o.keyword, count: shopBatchSize(),
            avoid: list.slice(-40).map(i => i.name), needBanner: needBanner,
            activity: isSearch ? searchRef.activity : null
        });
        const content = await callShopAI(prompt);
        if (gen !== shopState.gen) return;               // 期间点了「重新进货」，这批作废

        const fresh = shopParseItems(content);
        const seen = new Set(list.map(i => shopNorm(i.name)));
        const added = [];
        fresh.forEach(it => {
            const k = shopNorm(it.name);
            if (!k || seen.has(k)) return;
            seen.add(k);
            list.push(it);
            added.push(it);
        });
        if (!added.length) throw new Error('没有解析出新商品');
        ok = true;

        if (needBanner) {
            const b = shopParseBanner(content);
            if (b) {
                chat.shopData = chat.shopData || {};
                chat.shopData.banner = b;
                if (shopState.items === itemsRef) shopState.banner = b;
            }
        }
        if (!isSearch) {
            chat.shopData = chat.shopData || {};
            chat.shopData.items = itemsRef;
            chat.shopData.lastUpdated = Date.now();
            await dexieDB.characters.update(chat.id, { shopData: chat.shopData });
        }
        if (shopState.items === itemsRef && shopState.search === searchRef && key === shopFeedKey() && shopState.mode !== 'searchhome') {
            if (o.initial) renderShopContent(); else appendShopCards(added);
        }
    } catch (e) {
        console.error('商城加载失败', e);
        shopState.failed[key] = true;
        if (gen === shopState.gen && key === shopFeedKey()) {
            if (shopCurrentList().length) setFeedFoot('fail'); else renderShopContent();
        }
        showToast('商品加载失败了，点一下重试');
    } finally {
        if (gen === shopState.gen) {      // 已被「重新进货」作废的旧请求，不去动新一轮的加载状态
            shopState.loadingMore[key] = false;
            if (ok && key === shopFeedKey()) setFeedFoot(list.length >= cap ? 'end' : 'idle');
        }
    }
}

function shopMaybeLoadMore() {
    if (shopState.mode === 'searchhome') return;
    const key = shopFeedKey();
    if (shopState.loadingMore[key] || shopState.failed[key]) return;
    if (shopState.mode === 'search') {
        if (shopState.search.items.length) shopLoadBatch({ keyword: shopState.search.keyword });
    } else if (shopBaseList(shopState.currentTab).length) {
        shopLoadBatch({ cat: shopState.currentTab });
    }
}

// 底部：不再自动加载，要点一下才会调用 API
function setFeedFoot(state) {
    const foot = document.querySelector('#shop-content-container .shop-feed-foot');
    if (!foot) return;
    foot.onclick = null;
    foot.classList.remove('is-btn');
    if (state === 'loading') foot.textContent = '加载中…';
    else if (state === 'end') foot.textContent = '— 已经到底啦 —';
    else {
        foot.classList.add('is-btn');
        foot.textContent = state === 'fail' ? '加载失败，点击重试' : '点击加载更多';
        foot.onclick = () => { shopState.failed[shopFeedKey()] = false; shopMaybeLoadMore(); };
    }
}

// ---------- 渲染 ----------
function renderShopLoading(noBanner) {
    const container = shopContainer();
    if (!container) return;
    const card = `<div class="skeleton-card"><div class="skeleton-img"></div><div class="skeleton-text"></div><div class="skeleton-text short"></div></div>`;
    container.innerHTML = `
        <div class="shop-loading-skeleton">
            ${noBanner ? '' : '<div class="skeleton-banner"></div>'}
            <div class="skeleton-grid">${card}${card}${card}${card}</div>
        </div>`;
}

function renderShopEmpty(container) {
    const isSearch = shopState.mode === 'search';
    const failed = !!shopState.failed[shopFeedKey()];
    const noCache = !isSearch && shopState.currentTab === 'recommend' && !Object.values(shopState.items).some(a => a && a.length);
    let text, btn;
    if (isSearch) { text = failed ? '搜索失败了，再试一次吧' : '没有找到相关商品'; btn = '重新搜索'; }
    else if (noCache) { text = '商城还没有进货哦'; btn = '开始进货'; }
    else { text = failed ? '进货失败了，请稍后再试' : '这个分类还没有商品'; btn = failed ? '重试' : '开始进货'; }
    container.innerHTML = `
        <div class="shop-empty-state">
            <p style="font-size: 14px;">${text}</p>
            <button class="btn btn-primary" id="shop-empty-btn" style="margin-top: 15px;">${btn}</button>
        </div>`;
    document.getElementById('shop-empty-btn').onclick = () => {
        shopState.failed[shopFeedKey()] = false;
        if (isSearch) shopLoadBatch({ keyword: shopState.search.keyword, initial: true });
        else shopLoadBatch({ cat: shopState.currentTab, initial: true });
    };
}

function renderShopContent() {
    const container = shopContainer();
    if (!container) return;
    container.innerHTML = '';
    shopState.cols = null;
    if (shopState.mode === 'searchhome') return renderShopSearchHome(container);

    const key = shopFeedKey();
    const isSearch = shopState.mode === 'search';
    const hasBase = isSearch ? shopState.search.items.length > 0 : shopBaseList(shopState.currentTab).length > 0;
    if (!hasBase) {
        if (shopState.loadingMore[key]) renderShopLoading(isSearch); else renderShopEmpty(container);
        return;
    }

    // Banner (仅推荐页)
    if (!isSearch && shopState.currentTab === 'recommend' && shopState.banner) {
        const banner = document.createElement('div');
        banner.className = 'shop-banner';
        banner.innerHTML = `
            <div class="shop-banner-tag">限时活动</div>
            <div class="shop-banner-title">${shopEsc(shopState.banner.title)}</div>
            <div class="shop-banner-desc">${shopEsc(shopState.banner.desc)}</div>
            <div class="shop-banner-go">去看看 ›</div>`;
        banner.onclick = () => runShopSearch(shopState.banner.title, { activity: { title: shopState.banner.title, desc: shopState.banner.desc || '' }, noHistory: true });
        container.appendChild(banner);
    }

    const wf = document.createElement('div');
    wf.className = 'shop-waterfall';
    wf.innerHTML = '<div class="shop-col"></div><div class="shop-col"></div>';
    container.appendChild(wf);
    const foot = document.createElement('div');
    foot.className = 'shop-feed-foot';
    container.appendChild(foot);

    shopState.cols = { els: [wf.children[0], wf.children[1]], h: [0, 0] };
    shopCurrentList().forEach(addShopCard);

    if (shopState.loadingMore[key]) setFeedFoot('loading');
    else if (shopState.failed[key]) setFeedFoot('fail');
    else setFeedFoot(shopCurrentList().length >= (isSearch ? SHOP_SEARCH_CAP : SHOP_FEED_CAP) ? 'end' : 'idle');
}

function appendShopCards(items) {
    if (!shopState.cols || !shopState.cols.els[0].isConnected) return renderShopContent();
    items.forEach(addShopCard);
}

function shopPriceHtml(price) {
    const parts = String(price).split('.');
    return `<span class="sc-yen">¥</span><span class="sc-int">${shopEsc(parts[0])}</span>${parts[1] ? `<span class="sc-dec">.${shopEsc(parts[1])}</span>` : ''}`;
}

function addShopCard(it) {
    const cols = shopState.cols;
    if (!cols) return;
    const v = shopView(it);
    const card = document.createElement('div');
    card.className = `sc-card ${it.isAd ? 'is-ad' : ''}`;
    const badges = (it.wanted ? '<span class="sc-badge wanted">Ta 想要</span>' : '') + (it.isAd ? '<span class="sc-badge ad">广告</span>' : '');
    card.innerHTML = `
        <div class="sc-main">
            ${badges ? `<div class="sc-badges">${badges}</div>` : ''}
            <div class="sc-name">${shopEsc(it.name)}</div>
            ${it.desc ? `<div class="sc-desc">${shopEsc(it.desc)}</div>` : ''}
            <div class="sc-tags">${v.tags.map(t => `<span class="sc-tag">${shopEsc(t)}</span>`).join('')}</div>
            <div class="sc-foot">
                <div class="sc-price">${shopPriceHtml(it.price)}${v.orig ? `<s>¥${shopEsc(v.orig)}</s>` : ''}</div>
                <div class="sc-add"><svg viewBox="0 0 24 24" width="14" height="14" fill="currentColor"><path d="M11 5h2v6h6v2h-6v6h-2v-6H5v-2h6z"></path></svg></div>
            </div>
            <div class="sc-shop">
                <span class="sc-mono" style="background: linear-gradient(135deg, ${v.grad[0]}, ${v.grad[1]});">${shopEsc(v.shopMono)}</span>
                <span class="sc-shopname">${shopEsc(v.shop)}</span>
                <span class="sc-sales">${shopEsc(v.sales)}</span>
            </div>
        </div>`;
    card.querySelector('.sc-add').onclick = (ev) => { ev.stopPropagation(); addToCart(it); };
    card.onclick = () => openShopDetail(it);

    // 放进当前更矮的那一列（用真实高度；量不到时才用估算）
    const e0 = cols.els[0], e1 = cols.els[1];
    const h0 = e0.offsetHeight || 0, h1 = e1.offsetHeight || 0;
    const idx = (h0 || h1) ? (h0 <= h1 ? 0 : 1) : (cols.h[0] <= cols.h[1] ? 0 : 1);
    cols.els[idx].appendChild(card);
    cols.h[idx] += 150 + (it.desc ? 18 : 0);
}

// ---------- 搜索 ----------
function resetShopSearchUI() {
    shopState.search = { keyword: '', items: [], exhausted: false };
    const input = document.getElementById('shop-search-input');
    if (input) { input.value = ''; input.blur(); }
    const clear = document.getElementById('shop-search-clear');
    if (clear) clear.style.display = 'none';
    const screen = document.getElementById('shop-screen');
    if (screen) screen.classList.remove('searching');
}

function enterShopSearch() {
    const screen = document.getElementById('shop-screen');
    if (screen) screen.classList.add('searching');
    if (shopState.mode === 'feed') {
        shopState.mode = 'searchhome';
        renderShopContent();
    }
}

function exitShopSearch() {
    resetShopSearchUI();
    shopState.mode = 'feed';
    renderShopContent();
    const c = shopContainer();
    if (c) c.scrollTop = 0;
}

async function runShopSearch(text, opts) {
    opts = opts || {};
    const kw = String(text || '').trim().slice(0, 30);
    if (!kw) return;
    const input = document.getElementById('shop-search-input');
    if (input) { input.value = kw; input.blur(); }
    const clear = document.getElementById('shop-search-clear');
    if (clear) clear.style.display = '';
    document.getElementById('shop-screen').classList.add('searching');

    // 记到搜索历史（点活动进来的不记）
    if (!opts.noHistory) {
        const st = getShopSettings();
        st.searchHistory = [kw].concat((st.searchHistory || []).filter(x => x !== kw)).slice(0, 10);
        saveShopSettings(st);
    }

    shopState.mode = 'search';
    shopState.search = { keyword: kw, items: [], exhausted: false, activity: opts.activity || null };
    const c = shopContainer();
    if (c) c.scrollTop = 0;
    shopLoadBatch({ keyword: kw, initial: true });
}

function renderShopSearchHome(container) {
    const history = getShopSettings().searchHistory || [];
    const hints = ['生日礼物', '热饮', '零食', '花', '衣服', '数码'];
    const chips = arr => arr.map(w => `<span class="ss-chip" data-w="${shopEsc(w)}">${shopEsc(w)}</span>`).join('');
    container.innerHTML = `
        <div class="ss-home">
            ${history.length ? `<div class="ss-head"><span>搜索历史</span><span class="ss-clear" id="ss-clear-history">清空</span></div><div class="ss-chips">${chips(history)}</div>` : ''}
            <div class="ss-head"><span>试试搜</span></div>
            <div class="ss-chips">${chips(hints)}</div>
            <div class="ss-tip">输入想买的东西，商城会现场进货。</div>
        </div>`;
    container.querySelectorAll('.ss-chip').forEach(el => { el.onclick = () => runShopSearch(el.dataset.w); });
    const clr = document.getElementById('ss-clear-history');
    if (clr) clr.onclick = () => {
        const st = getShopSettings();
        st.searchHistory = [];
        saveShopSettings(st);
        renderShopContent();
    };
}

function initShopSearch() {
    const input = document.getElementById('shop-search-input');
    if (!input || input.dataset.bound) return;
    input.dataset.bound = '1';
    const clear = document.getElementById('shop-search-clear');
    const cancel = document.getElementById('shop-search-cancel');
    input.addEventListener('focus', enterShopSearch);
    input.addEventListener('input', () => { if (clear) clear.style.display = input.value ? '' : 'none'; });
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter') { e.preventDefault(); runShopSearch(input.value); }
    });
    if (clear) clear.onclick = () => {
        input.value = '';
        clear.style.display = 'none';
        shopState.mode = 'searchhome';
        renderShopContent();
        input.focus();
    };
    if (cancel) cancel.onclick = exitShopSearch;
    const go = document.getElementById('shop-search-go');
    if (go) go.onclick = () => { if (input.value.trim()) runShopSearch(input.value); else input.focus(); };
}

// ---------- 商品详情 ----------
function shopDetailKey(it) { return shopNorm(it.name) + '|' + it.price; }

function closeShopDetail() {
    const el = document.getElementById('shop-detail');
    if (el) el.remove();
    shopState.detail = null;
}

function openShopDetail(item) {
    closeShopDetail();
    const screen = document.getElementById('shop-screen');
    if (!screen) return;
    const el = document.createElement('div');
    el.id = 'shop-detail';
    el.className = 'sd-page';
    screen.appendChild(el);
    shopState.detail = { item: item, sku: '', el: el, error: false, loading: false };
    el.addEventListener('click', onShopDetailClick);
    renderShopDetail();     // 只显示已有的信息；详情和评价要点按钮才会生成（已生成过的直接显示）
}

// 用户点了「查看详情」才调用 AI
async function loadShopDetail(item) {
    const st = shopState.detail;
    if (!st || st.item !== item) return;
    st.error = false;
    st.loading = true;
    renderShopDetail();
    try {
        await ensureShopDetail(item);
    } catch (e) {
        console.error('商品详情加载失败', e);
        if (shopState.detail && shopState.detail.item === item) shopState.detail.error = true;
    }
    if (shopState.detail && shopState.detail.item === item) {
        shopState.detail.loading = false;
        renderShopDetail();
    }
}

async function ensureShopDetail(item) {
    const k = shopDetailKey(item);
    if (item.detail) return item.detail;
    if (shopState.detailCache[k]) { item.detail = shopState.detailCache[k]; return item.detail; }
    if (shopState.detailLoading[k]) return shopState.detailLoading[k];

    const p = (async () => {
        const chat = db.characters.find(c => c.id === currentChatId);
        const now = new Date();
        const prompt = `
    ${generatePrivateSystemPrompt(chat)}

    ---

    【任务指令】
    你需要模拟知名购物软件"喝了么"的商品详情页。今天是${now.getMonth() + 1}月${now.getDate()}日，请结合当前世界观与时代背景，为下面这件商品生成详情页内容。

    商品：${item.name}
    规格：${item.desc || '无'}
    价格：¥${item.price}
    店铺：${item.shop || '（自拟）'}

    【要求】
    *   intro：两三句商品介绍，像真实详情页文案，客观平然，禁止学习角色口吻。
    *   skus：2-4 个可选规格（如口味、颜色、尺寸），用 | 分隔；不适合分规格的商品留空。
    *   rating：评分，4.0-5.0 的一位小数。
    *   reviews：3 条买家评价，每条有昵称、内容、星级（1-5）。内容要像真人随手写的，可有好评也可有一两句小抱怨，符合世界观。

    【输出格式】
    只输出纯 XML，不要 markdown 代码块，不要其他文字：
    <detail>
      <intro>商品介绍</intro>
      <skus>规格一|规格二|规格三</skus>
      <rating>4.8</rating>
      <reviews>
        <r><user>昵称</user><text>评价内容</text><rate>5</rate></r>
        <r><user>昵称</user><text>评价内容</text><rate>4</rate></r>
        <r><user>昵称</user><text>评价内容</text><rate>5</rate></r>
      </reviews>
    </detail>`;
        const d = shopParseDetail(await callShopAI(prompt));
        if (!d || (!d.intro && !d.reviews.length)) throw new Error('详情解析失败');
        item.detail = d;
        shopState.detailCache[k] = d;
        if (chat && chat.shopData && chat.shopData.items) {
            try { await dexieDB.characters.update(chat.id, { shopData: chat.shopData }); } catch (e) { }
        }
        return d;
    })();
    shopState.detailLoading[k] = p;
    try { return await p; } finally { delete shopState.detailLoading[k]; }
}

function renderShopDetail() {
    const st = shopState.detail;
    if (!st) return;
    const it = st.item;
    const v = shopView(it);
    const d = it.detail || shopState.detailCache[shopDetailKey(it)] || null;
    const skus = d && d.skus ? d.skus : [];
    if (skus.length && !st.sku) st.sku = skus[0];

    const oldScroll = st.el.querySelector('.sd-scroll');
    const top = oldScroll ? oldScroll.scrollTop : 0;

    let more;
    if (d) {
        more = `
            ${d.intro ? `<div class="sd-section"><div class="sd-sec-title">商品介绍</div><div class="sd-intro">${shopEsc(d.intro)}</div></div>` : ''}
            ${d.reviews.length ? `<div class="sd-section"><div class="sd-sec-title">买家评价</div>${d.reviews.map(r => `
                <div class="sd-review">
                    <div class="sd-rv-head"><span class="sd-rv-user">${shopEsc(r.user)}</span><span class="sd-rv-stars">${'★'.repeat(r.rate)}${'☆'.repeat(5 - r.rate)}</span></div>
                    <div class="sd-rv-text">${shopEsc(r.text)}</div>
                </div>`).join('')}</div>` : ''}`;
    } else if (st.loading) {
        more = `<div class="sd-section"><div class="skeleton-text" style="width:40%;margin-bottom:12px;"></div><div class="skeleton-text" style="margin-bottom:8px;"></div><div class="skeleton-text" style="width:70%;"></div></div>`;
    } else if (st.error) {
        more = `<div class="sd-gen"><p style="margin: 0 0 10px;">详情生成失败了</p><button data-act="gen">重试</button></div>`;
    } else {
        more = `<div class="sd-gen"><button data-act="gen">查看商品详情与买家评价</button><p>由 AI 现场生成，点了才会调用一次 API</p></div>`;
    }

    st.el.innerHTML = `
        <div class="sd-top">
            <button class="sd-back" data-act="back">‹</button>
            <span class="sd-top-title">商品详情</span>
            <span style="width: 40px;"></span>
        </div>
        <div class="sd-scroll">
            <div class="sd-hero" style="background: linear-gradient(135deg, ${v.grad[0]}, ${v.grad[1]});">
                <div class="sd-hero-mark">${shopEsc(v.mono)}</div>
                ${it.isAd ? '<span class="sc-badge ad" style="position:absolute;right:12px;top:12px;">广告</span>' : ''}
            </div>
            <div class="sd-body">
                <div class="sd-price-row">
                    <div class="sd-price-wrap"><span class="sc-price">${shopPriceHtml(it.price)}${v.orig ? `<s>¥${shopEsc(v.orig)}</s>` : ''}</span></div>
                    <span class="sd-sales">${shopEsc(v.sales)}</span>
                </div>
                <div class="sd-name">${shopEsc(it.name)}</div>
                ${it.desc ? `<div class="sd-desc">${shopEsc(it.desc)}</div>` : ''}
                <div class="sc-tags" style="margin-top: 10px;">${v.tags.map(t => `<span class="sc-tag">${shopEsc(t)}</span>`).join('')}${it.wanted ? '<span class="sc-badge wanted" style="margin: 0;">Ta 的购物车里也有这个</span>' : ''}</div>
                <div class="sd-shop">
                    <div class="sd-shop-ic" style="background: linear-gradient(135deg, ${v.grad[0]}, ${v.grad[1]});">${shopEsc(v.shopMono)}</div>
                    <div><div class="sd-shop-name">${shopEsc(v.shop)}</div><div class="sd-shop-sub">${shopEsc(v.rating)} 分 · 正品保障</div></div>
                </div>
                ${skus.length ? `<div class="sd-section"><div class="sd-sec-title">规格</div><div class="sd-skus">${skus.map(s => `<span class="sd-sku ${s === st.sku ? 'active' : ''}" data-act="sku" data-sku="${shopEsc(s)}">${shopEsc(s)}</span>`).join('')}</div></div>` : ''}
                ${more}
            </div>
        </div>
        <div class="sd-bar">
            <button class="sd-btn ghost" data-act="cart">加入购物车</button>
            <button class="sd-btn" data-act="buy">立即购买</button>
        </div>`;
    const sc = st.el.querySelector('.sd-scroll');
    if (sc) sc.scrollTop = top;
}

// 选了规格的话，规格写进商品名（购物车里不同规格就是不同的行）
function shopDetailCartItem() {
    const st = shopState.detail;
    const base = st.item;
    const it = Object.assign({}, base);
    delete it.detail;
    if (st.sku) {
        it.name = `${base.name}（${st.sku}）`;
        it.desc = base.desc ? `${st.sku} · ${base.desc}` : st.sku;
    }
    return it;
}

function onShopDetailClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b || !shopState.detail) return;
    const act = b.dataset.act;
    if (act === 'back') return closeShopDetail();
    if (act === 'sku') { shopState.detail.sku = b.dataset.sku; return renderShopDetail(); }
    if (act === 'gen') return loadShopDetail(shopState.detail.item);
    if (act === 'cart') { addToCart(shopDetailCartItem()); return showToast('已加入购物车'); }
    if (act === 'buy') {
        const it = shopDetailCartItem();
        closeShopDetail();
        openCartDeliveryModal([{ item: it, quantity: 1 }]);
    }
}

// ===================== 收件人 / 我的物品 / 结账 =====================
// 买给谁：自己（进「我的物品」）/ 任一角色（发小票到 Ta 的聊天）。付款统一走钱包的 UmuWallet.checkout。
try { if (typeof globalSettingKeys !== 'undefined' && Array.isArray(globalSettingKeys) && globalSettingKeys.indexOf('shopBag') < 0) globalSettingKeys.push('shopBag'); } catch (e) { }

function shopEsc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, m => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
}
function shopR2(n) { return Math.round(n * 100) / 100; }
function shopChars() { return (typeof db !== 'undefined' && Array.isArray(db.characters)) ? db.characters : []; }
function shopCharName(c) { return c ? (c.remarkName || c.name || c.realName || 'Ta') : 'Ta'; }
function shopCharsCurrentFirst() {
    return shopChars().slice().sort((a, b) => (b.id === currentChatId) - (a.id === currentChatId));
}
function shopRefreshChatList() {
    if (typeof renderChatList === 'function') { try { renderChatList(); } catch (e) { } }
}

// ---------- 购物车：按序号加减（名字里带引号也不会坏） ----------
function cartStep(idx, delta) {
    const entry = shopState.cart[idx];
    if (!entry) return;
    entry.quantity += delta;
    if (entry.quantity <= 0) shopState.cart.splice(idx, 1);
    updateCartUI();
}
window.cartStep = cartStep;

// ---------- 我的物品（数据） ----------
function getShopBag() {
    if (!db.shopBag || !Array.isArray(db.shopBag.items)) db.shopBag = { v: 1, items: [], orders: [] };
    const bag = db.shopBag;
    if (!Array.isArray(bag.orders)) bag.orders = [];
    if (!Array.isArray(bag.coupons)) bag.coupons = [];
    if (!bag.signin || typeof bag.signin !== 'object') bag.signin = { last: '', streak: 0, total: 0 };
    bag.orders.forEach(o => { if (o.confirmedAt === undefined) o.legacy = true; });   // 旧版本的订单：不需要确认收货
    return bag;
}
function addToBag(entries) {
    const bag = getShopBag();
    entries.forEach(e => {
        const it = e.item || {};
        const qty = e.quantity || 1;
        const ex = bag.items.find(x => x.name === it.name && String(x.price) === String(it.price));
        if (ex) {
            ex.qty += qty;
            ex.boughtAt = Date.now();
        } else {
            bag.items.unshift({
                id: 'bag_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
                name: it.name, desc: it.desc || '', price: it.price, type: it.type || 'mystery',
                qty: qty, boughtAt: Date.now()
            });
        }
    });
}
function takeOneFromBag(item) {
    item.qty -= 1;
    if (item.qty <= 0) {
        const bag = getShopBag();
        bag.items = bag.items.filter(x => x.id !== item.id);
    }
}
// ---------- 往角色聊天里写消息 ----------
function shopPushUserMsg(chat, content, extra) {
    const now = Date.now();
    const msg = Object.assign({
        id: `msg_${now}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user', content: content,
        parts: [{ type: 'text', text: content }], timestamp: now
    }, extra || {});
    if (!Array.isArray(chat.history)) chat.history = [];
    chat.history.push(msg);
    if (typeof currentChatId !== 'undefined' && currentChatId === chat.id && typeof currentChatType !== 'undefined' && currentChatType === 'private' && typeof addMessageBubble === 'function') {
        try { addMessageBubble(msg, chat.id, 'private'); } catch (e) { }
    }
    return msg;
}

// 调试里才看得到的隐藏消息（[system: …]，AI 仍然读得到）：告诉 Ta「你想要的东西被买了」
function shopNoteWanted(ch, names, clause) {
    const text = `[system: ${clause}：${names.map(n => `「${n}」`).join('、')}。这是你之前想买的东西，请按你的人设自然地回应，不必复述这条提示。]`;
    if (!Array.isArray(ch.history)) ch.history = [];
    ch.history.push({
        id: `msg_shopwant_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        role: 'user', content: text,
        parts: [{ type: 'text', text: text }], timestamp: Date.now()
    });
}

// 买到的东西如果在 Ta 的购物车（查手机）里：从 Ta 的购物车里拿掉，返回命中的商品名
function shopTakeFromCharCart(ch, entries) {
    const list = ch && ch.peekData && ch.peekData.cart && Array.isArray(ch.peekData.cart.items) ? ch.peekData.cart.items : null;
    if (!list || !list.length) return [];
    const norm = s => String(s || '').replace(/[\s·・,，。.!！\-—_（）()【】\[\]「」]/g, '').toLowerCase();
    const hit = [];
    entries.forEach(e => {
        const n = norm(e.item && e.item.name);
        if (n.length < 2) return;
        const idx = list.findIndex(c => { const t = norm(c.title); return t.length >= 2 && (t === n || t.includes(n) || n.includes(t)); });
        if (idx > -1) { hit.push(list[idx].title); list.splice(idx, 1); }
    });
    return hit;
}

// ---------- 结账弹窗 ----------
function renderRecipientList() {
    const box = document.getElementById('shop-recipient-list');
    if (!box) return;
    const cur = shopState.recipient;
    const selfChip = `<div class="shop-rcp ${cur === 'self' ? 'active' : ''}" data-id="self"><div class="shop-rcp-avatar shop-rcp-self">我</div><span>自己</span></div>`;
    const charChips = shopCharsCurrentFirst().map(c => `
        <div class="shop-rcp ${cur === c.id ? 'active' : ''}" data-id="${shopEsc(c.id)}">
            <div class="shop-rcp-avatar"><img src="${shopEsc(c.avatar || '')}" alt=""></div>
            <span>${shopEsc(shopCharName(c))}</span>
        </div>`).join('');
    box.innerHTML = selfChip + charChips;
    box.querySelectorAll('.shop-rcp').forEach(el => { el.onclick = () => selectShopRecipient(el.dataset.id); });
}

function selectShopRecipient(id) {
    shopState.recipient = id;
    document.querySelectorAll('#shop-recipient-list .shop-rcp').forEach(el => el.classList.toggle('active', el.dataset.id === id));
    syncShopDeliveryUI();
}

function syncShopDeliveryUI() {
    const isSelf = shopState.recipient === 'self';
    const note = document.getElementById('shop-self-note');
    const btn = document.getElementById('shop-delivery-confirm');
    ['pickup', 'pay-for-me'].forEach(t => {
        const el = document.querySelector(`.delivery-option-card[data-type="${t}"]`);
        if (el) el.style.display = isSelf ? 'none' : '';
    });
    if (isSelf) {
        const a = document.querySelector('.delivery-option-card.active');
        if (a && (a.dataset.type === 'pickup' || a.dataset.type === 'pay-for-me')) selectDeliveryOption('timed');
        const pb = document.getElementById('pickup-code-input-container');
        if (pb) pb.style.display = 'none';
    }
    if (note) note.style.display = isSelf ? 'block' : 'none';
    if (btn) btn.textContent = isSelf ? '确认购买' : '确认下单';
    shopRefreshCheckoutPrice();
}

// 这次要结算的东西：「立即购买」只结算那一件，否则结算整个购物车
function checkoutEntries() {
    return shopState.directBuy || shopState.cart.map(e => ({ item: e.item, quantity: e.quantity }));
}

// 打开结账弹窗 (购物车结算)
function openCartDeliveryModal(directEntries) {
    closeCartPanel();
    shopState.directBuy = Array.isArray(directEntries) ? directEntries : null;
    const modal = document.getElementById('shop-delivery-modal');
    const title = document.getElementById('shop-delivery-item-name');

    const entriesNow = checkoutEntries();
    const totalCount = entriesNow.reduce((sum, i) => sum + i.quantity, 0);
    const totalPrice = entriesNow.reduce((sum, i) => sum + (parseFloat(i.item.price) * i.quantity), 0);
    title.textContent = `结算 ${totalCount} 件商品 (合计 ¥${totalPrice.toFixed(2)})`;

    // 默认买给当前聊天的角色
    shopState.recipient = shopChars().some(c => c.id === currentChatId) ? currentChatId : 'self';
    renderRecipientList();

    document.querySelectorAll('.delivery-option-card').forEach(el => el.classList.remove('active'));
    document.querySelector('.delivery-option-card[data-type="timed"]').classList.add('active');
    const pickupBox = document.getElementById('pickup-code-input-container');
    if (pickupBox) pickupBox.style.display = 'none';
    shopInitCheckoutCoupon();
    syncShopDeliveryUI();

    modal.classList.add('visible');
}

// 配送选项点击逻辑 (HTML 中 onclick 绑定)
window.selectDeliveryOption = function(type) {
    document.querySelectorAll('.delivery-option-card').forEach(el => {
        el.classList.toggle('active', el.dataset.type === type);
    });
    const pickupInputContainer = document.getElementById('pickup-code-input-container');
    pickupInputContainer.style.display = (type === 'pickup') ? 'block' : 'none';
    shopRefreshCheckoutPrice();
};

// ---------- 结账核心（商城结算 / 查手机里帮 Ta 结算 共用） ----------
// entries: [{ item: {name, price, desc, type}, quantity }]
// recipientId: 'self' 或 角色 id
// 成功返回 true；取消付款 / 失败返回 false（这时什么都没发生）
async function shopCheckout(opts) {
    const entries = opts.entries || [];
    if (!entries.length) return false;
    const isSelf = opts.recipientId === 'self';
    const target = isSelf ? null : shopChars().find(c => c.id === opts.recipientId);
    if (!isSelf && !target) { showToast('找不到收件人'); return false; }

    const deliveryType = isSelf ? (opts.deliveryType === 'instant' || opts.deliveryType === 'standard' ? opts.deliveryType : 'timed') : (opts.deliveryType || 'timed');
    const total = shopR2(entries.reduce((s, e) => s + (parseFloat(e.item.price) || 0) * e.quantity, 0));
    const itemsStr = entries.map(e => `${e.item.name} x${e.quantity}`).join(', ');

    // 优惠券（代付不能用；查手机里结算没有这个选项）
    let coupon = null, discount = 0;
    if (opts.couponId && deliveryType !== 'pay-for-me') {
        const c = shopFindCoupon(opts.couponId);
        if (c && shopCouponStatus(c) === 'usable' && total >= c.min) { coupon = c; discount = shopCouponDiscount(c, total); }
    }
    const payAmount = shopR2(total - discount);
    const couponInfo = coupon ? { paid: payAmount.toFixed(2), discount: discount.toFixed(2), couponName: shopCouponTitle(coupon) } : { paid: payAmount.toFixed(2) };

    // 1) 付款（代付不是我掏钱）
    let payCard = '';
    if (deliveryType !== 'pay-for-me' && payAmount > 0 && window.UmuWallet && typeof window.UmuWallet.checkout === 'function') {
        const rec = await window.UmuWallet.checkout({
            amount: payAmount,
            title: entries.map(e => `${e.item.name}x${e.quantity}`).join('、'),
            cat: '购物', charId: target ? target.id : null, kind: 'shop'
        });
        if (!rec) return false;
        payCard = shopCardName(rec);
    }

    // 2) 买给自己：生成订单，送达后物品才会放进「我的物品」
    if (isSelf) {
        const od = shopCreateOrder(Object.assign({ entries: entries, total: total.toFixed(2), recipientId: 'self', deliveryType: deliveryType, payCard: payCard }, couponInfo));
        if (coupon) { coupon.usedAt = Date.now(); coupon.usedOrder = od.id; }
        await saveData();
        updateBagBadge();
        showToast(discount > 0 ? `优惠券立减 ¥${shopMoney(discount)}，下单成功` : '下单成功，可以在右上角「我的」里查看物流');
        return true;
    }

    // 3) 买给角色：往 Ta 的聊天里发小票
    const myName = target.myName;
    const realName = target.realName;
    let content, deliveryName = '';
    if (deliveryType === 'pay-for-me') {
        content = `[${myName}向${realName}发起了代付请求:${total.toFixed(2)}|${itemsStr}]`;
    } else {
        deliveryName = '30分钟后送达';
        if (deliveryType === 'instant') deliveryName = '即时送达';
        if (deliveryType === 'standard') deliveryName = '普通快递，预计2-4天送达';
        if (deliveryType === 'pickup') deliveryName = `自提口令: ${opts.pickupCode}`;
        content = `[${myName}为${realName}下单了：${deliveryName}|${payAmount.toFixed(2)}|${itemsStr}]`;
    }
    if (opts.fromPeek) shopPushUserMsg(target, `[system-display:${myName}帮${realName}清空了ta的购物车]`);
    shopPushUserMsg(target, content);

    // 4) 买到了 Ta 购物车里想要的东西（我付的钱才算）
    if (deliveryType !== 'pay-for-me') {
        const wanted = shopTakeFromCharCart(target, entries);
        if (wanted.length) shopNoteWanted(target, wanted, `${myName}买下了你购物车里想要的东西`);
    }

    if (deliveryType !== 'pay-for-me') {
        const od = shopCreateOrder(Object.assign({ entries: entries, total: total.toFixed(2), recipientId: target.id, recipientName: shopCharName(target), deliveryType: deliveryType, pickupCode: opts.pickupCode, payCard: payCard }, couponInfo));
        if (coupon) { coupon.usedAt = Date.now(); coupon.usedOrder = od.id; }
        updateBagBadge();
    }

    await saveData();
    shopRefreshChatList();
    if (target.id !== currentChatId) showToast(`已为 ${shopCharName(target)} 下单，去 Ta 的聊天里看看`);
    return true;
}

// 确认购买
async function confirmPurchase() {
    const entries = checkoutEntries();
    if (entries.length === 0 || shopState.paying) return;
    const recipientId = shopState.recipient || currentChatId;
    const activeOption = document.querySelector('.delivery-option-card.active');
    const deliveryType = activeOption ? activeOption.dataset.type : 'timed';

    let pickupCode = '';
    if (recipientId !== 'self' && deliveryType === 'pickup') {
        pickupCode = (document.getElementById('shop-pickup-code').value || '').trim();
        if (!pickupCode) {
            alert('请输入自提口令');
            return;
        }
    }

    shopState.paying = true;
    try {
        const ok = await shopCheckout({
            entries: entries,
            recipientId, deliveryType, pickupCode, couponId: shopState.couponId
        });
        if (!ok) return;
        shopState.couponId = null;
        document.getElementById('shop-delivery-modal').classList.remove('visible');
        if (shopState.directBuy) shopState.directBuy = null; else clearCart();
        // 买给当前聊天的角色：回到聊天里看小票；买给自己 / 别人：留在商城继续逛
        if (recipientId === currentChatId) switchScreen('chat-room-screen');
    } finally {
        shopState.paying = false;
    }
}
confirmPurchase.__wl = true; // 付款已经在 shopCheckout 里处理，钱包不要再包一层

// ---------- 查手机里的购物车「结算」：改走同一套结账 ----------
async function peekCartCheckout() {
    const char = db.characters.find(c => c.id === currentChatId);
    if (!char) return;
    const items = char.peekData && char.peekData.cart && char.peekData.cart.items;
    if (!items || items.length === 0) {
        showToast('购物车是空的');
        return;
    }
    const entries = items.map(i => ({ item: { name: i.title, price: String(parseFloat(String(i.price).replace(/[^\d.]/g, '')) || 0), desc: i.spec || '', type: shopGuessType(i.title) }, quantity: 1 }));
    const ok = await shopCheckout({ entries, recipientId: char.id, deliveryType: 'instant', fromPeek: true });
    if (!ok) return;
    char.peekData.cart.items = [];
    await saveData();
    if (typeof renderPeekCart === 'function') renderPeekCart([]);
    switchScreen('chat-room-screen');
}
// 捕获阶段拦截 peek.js 里原来的结算按钮（那边只清空购物车，不扣钱）
document.addEventListener('click', async (e) => {
    const btn = e.target && e.target.closest ? e.target.closest('#peek-cart-screen .checkout-btn') : null;
    if (!btn) return;
    e.stopPropagation();
    e.preventDefault();
    if (btn.dataset.busy) return;
    btn.dataset.busy = '1';
    try { await peekCartCheckout(); } catch (err) { console.warn('peek cart checkout', err); showToast('结算失败了'); }
    finally { delete btn.dataset.busy; }
}, true);

// ---------- 我的物品（界面） ----------
function shopPickChar(title) {
    return new Promise(resolve => {
        const chars = shopCharsCurrentFirst();
        if (!chars.length) { showToast('还没有可以送的角色'); return resolve(null); }
        const ov = document.createElement('div');
        ov.className = 'sb-overlay sb-top';
        ov.innerHTML = `
            <div class="sb-sheet">
                <div class="sb-title">${shopEsc(title)}</div>
                <div class="sb-pick-list">${chars.map(c => `
                    <div class="sb-pick-row" data-id="${shopEsc(c.id)}">
                        <img src="${shopEsc(c.avatar || '')}" alt="">
                        <span>${shopEsc(shopCharName(c))}</span>
                    </div>`).join('')}</div>
                <button class="sb-btn ghost" data-x>取消</button>
            </div>`;
        document.body.appendChild(ov);
        const done = v => { ov.remove(); resolve(v); };
        ov.addEventListener('click', e => {
            if (e.target === ov || e.target.closest('[data-x]')) return done(null);
            const row = e.target.closest('.sb-pick-row');
            if (row) done(row.dataset.id);
        });
    });
}

// ===================== 订单 / 物流 / 我的 =====================
// 订单存在 db.shopBag.orders（和「我的物品」同一个全局数据）。
// 物流进度不靠定时器：每次看的时候按「现在距离下单过了多久」算，所以关掉再开也是对的。
const SHOP_ETA = { timed: 30 * 60 * 1000, instant: 8 * 60 * 1000, pickup: 10 * 60 * 1000, standard: 3 * 24 * 3600 * 1000 };   // standard 普通快递：实际在 2-4 天之间随机，见 shopCreateOrder
const SHOP_DELIVERY_NAME = { timed: '定时送达', instant: '即时送达', pickup: '门店自提', standard: '普通快递' };
const SHOP_AUTO_CONFIRM = 3 * 24 * 3600 * 1000;   // 送达 3 天还没点确认收货，自动确认
const SHOP_STAGE_TABS = [['all', '全部'], ['pending', '待发货'], ['shipping', '待收货'], ['done', '已完成']];

function shopMoney(n) {
    return Number(n || 0).toLocaleString('zh-CN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}
function shopPad(n) { return String(n).padStart(2, '0'); }
// 时间显示：当天只显示 时:分，不是当天的加上「月日」（普通快递要好几天，光看 时:分 分不清是哪天）
function shopClock(ts) { const d = new Date(ts), n = new Date(); return d.toDateString() === n.toDateString() ? shopHM(ts) : `${d.getMonth() + 1}月${d.getDate()}日 ${shopHM(ts)}`; }
function shopHM(ts) { const d = new Date(ts); return `${shopPad(d.getHours())}:${shopPad(d.getMinutes())}`; }
function shopDT(ts) { const d = new Date(ts); return `${d.getFullYear()}-${shopPad(d.getMonth() + 1)}-${shopPad(d.getDate())} ${shopHM(ts)}`; }
function shopOrderNo(ts) {
    const d = new Date(ts);
    return `${d.getFullYear()}${shopPad(d.getMonth() + 1)}${shopPad(d.getDate())}${shopPad(d.getHours())}${shopPad(d.getMinutes())}${Math.floor(1000 + Math.random() * 9000)}`;
}

// 用的哪张卡付的钱（拿不到就空着）
function shopCardName(rec) {
    try {
        const W = window.UmuWallet && window.UmuWallet._W ? window.UmuWallet._W() : null;
        const card = W && rec && W.cards ? W.cards.find(c => c.id === rec.cardId) : null;
        return card ? card.name : '';
    } catch (e) { return ''; }
}

// ---------- 订单 ----------
function shopCreateOrder(o) {
    const bag = getShopBag();
    const now = Date.now();
    const id = 'od_' + now.toString(36) + Math.random().toString(36).slice(2, 6);
    const base = SHOP_ETA[o.deliveryType] || SHOP_ETA.timed;
    const eta = o.deliveryType === 'standard'
        ? Math.round((2 + (shopHash(id) % 1000) / 1000 * 2) * 24 * 3600 * 1000)   // 普通快递：2-4 天，每单不同
        : Math.round(base * (0.85 + (shopHash(id) % 30) / 100));   // 每单送达时间略有不同
    const isSelf = o.recipientId === 'self';
    const order = {
        id: id, no: shopOrderNo(now), createdAt: now, eta: eta,
        recipientId: o.recipientId, recipientName: isSelf ? '自己' : (o.recipientName || 'Ta'),
        deliveryType: o.deliveryType, pickupCode: o.pickupCode || '', payCard: o.payCard || '',
        total: o.total, paid: o.paid != null ? o.paid : o.total,
        discount: o.discount || '0', couponName: o.couponName || '',
        confirmedAt: null,    // 确认收货的时间；null = 还没确认
        items: o.entries.map(e => ({
            name: e.item.name, desc: e.item.desc || '', price: e.item.price, type: e.item.type || 'mystery',
            shop: e.item.shop || '', qty: e.quantity
        })),
        bagged: !isSelf,      // 买给自己的，送达后才放进「我的物品」
        hidden: false
    };
    bag.orders.unshift(order);
    if (bag.orders.length > 300) bag.orders.length = 300;
    return order;
}

function shopOrderStage(o, now) {
    const el = (now || Date.now()) - o.createdAt;
    if (el >= o.eta) return (o.confirmedAt || o.legacy) ? 'done' : 'arrived';
    return el >= o.eta * (o.deliveryType === 'pickup' ? 0.6 : o.deliveryType === 'standard' ? 0.08 : 0.3) ? 'shipping' : 'pending';
}
function shopStageGroup(stg) { return stg === 'arrived' ? 'shipping' : stg; }
function shopOrderPaid(o) { return parseFloat(o.paid != null ? o.paid : o.total) || 0; }
function shopStageLabel(o, stage) {
    if (stage === 'arrived') return '待收货';
    if (o.deliveryType === 'pickup') return { pending: '待发货', shipping: '待自提', done: '已自提' }[stage];
    return { pending: '待发货', shipping: '待收货', done: '已完成' }[stage];
}
function shopOrderPct(o, now) {
    return Math.max(6, Math.min(100, Math.round(((now || Date.now()) - o.createdAt) / o.eta * 100)));
}

function shopOrderTimeline(o, now) {
    now = now || Date.now();
    const E = o.eta, t0 = o.createdAt, at = f => t0 + Math.round(E * f);
    const accept = t0 + Math.min(45000, Math.round(E * 0.1));
    const confirmTip = o.legacy ? '' : '，请确认收货';
    const ev = [{ t: t0, text: '订单提交成功，已付款', sub: o.payCard ? `支付方式：${o.payCard}` : '' }];
    if (o.deliveryType === 'pickup') {
        ev.push({ t: accept, text: '商家已接单，正在备货' });
        ev.push({ t: at(0.6), text: `商品已备好，等待自提${o.pickupCode ? `（口令：${o.pickupCode}）` : ''}` });
        ev.push({ t: t0 + E, text: o.legacy ? '已自提，订单完成' : '商品已自提，请确认收货' });
    } else if (o.deliveryType === 'standard') {
        ev.push({ t: accept, text: '商家已接单，正在备货' });
        ev.push({ t: at(0.08), text: '商品已出库，快递员已揽收' });
        ev.push({ t: at(0.32), text: '快件已到达转运中心，正在分拣' });
        ev.push({ t: at(0.62), text: '快件已发往目的地城市' });
        ev.push({ t: at(0.88), text: '快件已到达派送站，快递员正在派送，请保持手机畅通' });
        const who = o.recipientId === 'self' ? '' : `${o.recipientName || 'Ta'}手中`;
        ev.push({ t: t0 + E, text: o.legacy ? (o.recipientId === 'self' ? '已送达，物品已放进「我的物品」' : `已送达${who}`) : `已送达${who}${confirmTip}` });
    } else {
        ev.push({ t: accept, text: '商家已接单，正在备货' });
        ev.push({ t: at(0.3), text: '商品已出库，配送员已揽收' });
        ev.push({ t: at(0.65), text: '配送员正在派送，请保持手机畅通' });
        const who = o.recipientId === 'self' ? '' : `${o.recipientName || 'Ta'}手中`;
        ev.push({ t: t0 + E, text: o.legacy ? (o.recipientId === 'self' ? '已送达，物品已放进「我的物品」' : `已送达${who}`) : `已送达${who}${confirmTip}` });
    }
    const out = ev.map(e => Object.assign(e, { done: now >= e.t }));
    if (!o.legacy) {
        if (o.confirmedAt) out.push({ t: o.confirmedAt, text: o.recipientId === 'self' ? '已确认收货，物品已放进「我的物品」' : '已确认收货，订单完成', done: true });
        else if (now >= t0 + E) out.push({ t: null, text: '等待你确认收货', done: false });
    }
    return out;
}

function shopVisibleOrders() { return getShopBag().orders.filter(o => !o.hidden); }
function shopOrderCounts() {
    const c = { all: 0, pending: 0, shipping: 0, done: 0 };
    shopVisibleOrders().forEach(o => { c.all++; c[shopStageGroup(shopOrderStage(o))]++; });
    return c;
}

// 买给自己的订单送达 → 物品进「我的物品」
// 确认收货：买给自己的，这时物品才放进「我的物品」
function shopConfirmOrder(o, manual) {
    if (o.confirmedAt) return null;
    o.confirmedAt = Date.now();
    if (o.recipientId === 'self' && !o.bagged) {
        addToBag(o.items.map(i => ({ item: i, quantity: i.qty })));
        o.bagged = true;
    }
    return manual ? shopRollConfirmDrop(o) : null;     // 只有自己点的确认收货才可能掉红包，自动确认不掉
}
function shopSettleOrders() {
    const bag = getShopBag();
    const now = Date.now();
    let moved = 0;
    bag.orders.forEach(o => {
        if (o.legacy) {            // 旧版本的订单：送达就直接入库，不需要确认
            if (o.recipientId === 'self' && !o.bagged && now >= o.createdAt + o.eta) {
                addToBag(o.items.map(i => ({ item: i, quantity: i.qty })));
                o.bagged = true;
                moved++;
            }
            return;
        }
        if (!o.confirmedAt && now >= o.createdAt + o.eta + SHOP_AUTO_CONFIRM) { shopConfirmOrder(o); moved++; }
    });
    if (moved) { try { saveData(); } catch (e) { } }
    return moved;
}

// ---------- 消费统计 ----------
function shopOrderStats() {
    const orders = getShopBag().orders;
    const now = new Date();
    const ym = d => d.getFullYear() * 12 + d.getMonth();
    const cur = ym(now);
    let total = 0, month = 0, last = 0;
    const months = {}, recips = {};
    orders.forEach(o => {
        const a = shopOrderPaid(o);
        const k = ym(new Date(o.createdAt));
        total += a;
        if (k === cur) month += a;
        if (k === cur - 1) last += a;
        months[k] = (months[k] || 0) + a;
        const ch = o.recipientId === 'self' ? null : shopChars().find(c => c.id === o.recipientId);
        const name = o.recipientId === 'self' ? '自己' : (ch ? shopCharName(ch) : (o.recipientName || 'Ta'));
        recips[o.recipientId] = recips[o.recipientId] || { name: name, amt: 0 };
        recips[o.recipientId].amt += a;
    });
    const bars = [];
    for (let i = 5; i >= 0; i--) {
        const k = cur - i;
        bars.push({ label: `${(k % 12) + 1}月`, amt: months[k] || 0, cur: k === cur });
    }
    const split = Object.values(recips).sort((a, b) => b.amt - a.amt).slice(0, 4);
    return { total: total, month: month, last: last, count: orders.length, bars: bars, split: split };
}
function shopShortAmt(a) {
    if (!a) return '';
    return a >= 1000 ? (a / 1000).toFixed(1) + 'k' : String(Math.round(a));
}

// ---------- 数据：我的物品 ----------
function updateBagBadge() {
    const badge = document.getElementById('shop-me-badge');
    if (!badge) return;
    const n = (db.shopBag && Array.isArray(db.shopBag.orders)) ? db.shopBag.orders.filter(o => !o.hidden && shopOrderStage(o) !== 'done').length : 0;
    if (n > 0) {
        badge.textContent = n > 99 ? '99+' : n;
        badge.classList.remove('is-dot');
        badge.style.display = 'flex';
    } else if (!shopSigninState().signedToday) {      // 今天还没签到：亮一个小红点提醒
        badge.textContent = '';
        badge.classList.add('is-dot');
        badge.style.display = 'block';
    } else {
        badge.style.display = 'none';
    }
}

// ---------- 「我的」页面 ----------
let shopMe = null;

function openShopMe(view, params) {
    closeShopMe();
    const screen = document.getElementById('shop-screen');
    if (!screen) return;
    const el = document.createElement('div');
    el.id = 'shop-me-page';
    el.className = 'sm-page';
    screen.appendChild(el);
    shopMe = { view: (typeof view === 'string' ? view : 'home'), tab: (params && params.tab) || 'all', cpTab: 'usable', bagOpen: false, orderId: null, stack: [], el: el };
    el.addEventListener('click', onShopMeClick);
    shopSettleOrders();
    updateBagBadge();
    renderShopMe();
}
function closeShopMe() {
    const el = document.getElementById('shop-me-page');
    if (el) el.remove();
    shopMe = null;
}
function shopMeGo(view, params) {
    shopMe.stack.push({ view: shopMe.view, tab: shopMe.tab, orderId: shopMe.orderId });
    shopMe.view = view;
    if (params && params.tab) shopMe.tab = params.tab;
    if (params && params.orderId) shopMe.orderId = params.orderId;
    renderShopMe(true);
}
function shopMeBack() {
    if (!shopMe) return;
    const prev = shopMe.stack.pop();
    if (prev) { shopMe.view = prev.view; shopMe.tab = prev.tab; shopMe.orderId = prev.orderId; renderShopMe(true); }
    else if (shopMe.view !== 'home') { shopMe.view = 'home'; renderShopMe(true); }
    else closeShopMe();
}

function renderShopMe(resetScroll) {
    const st = shopMe;
    if (!st) return;
    const old = st.el.querySelector('.sm-scroll');
    const top = old && !resetScroll ? old.scrollTop : 0;
    let title, body;
    if (st.view === 'orders') { title = '全部订单'; body = shopMeOrdersHtml(st.tab); }
    else if (st.view === 'detail') { title = '订单详情'; body = shopMeDetailHtml(st.orderId); }
    else if (st.view === 'coupons') { title = '我的优惠券'; body = shopMeCouponsHtml(st.cpTab); }
    else { title = '我的'; body = shopMeHomeHtml(); }
    st.el.innerHTML = `
        <div class="sd-top">
            <button class="sd-back" data-act="back">‹</button>
            <span class="sd-top-title">${title}</span>
            <span style="width: 40px;"></span>
        </div>
        <div class="sm-scroll">${body}</div>`;
    const sc = st.el.querySelector('.sm-scroll');
    if (sc) sc.scrollTop = top;
}

function shopOrderSummary(o) {
    const n = o.items.reduce((s, i) => s + i.qty, 0);
    return o.items[0].name + (o.items.length > 1 || o.items[0].qty > 1 ? ` 等 ${n} 件` : '');
}
function shopOrderEtaText(o, stage, now) {
    if (stage === 'arrived') return o.deliveryType === 'pickup' ? '已自提，请确认收货' : '已送达，请确认收货';
    if (stage === 'done') return `${shopClock(o.createdAt + o.eta)} 已送达`;
    return `预计 ${shopClock(o.createdAt + o.eta)} ${o.deliveryType === 'pickup' ? '可取' : '送达'}`;
}

// 优惠券页最上面的签到卡：七个小圆点 + 签到按钮
function shopSignCardHtml() {
    const st = shopSigninState();
    const dots = [1, 2, 3, 4, 5, 6, 7].map(d => {
        const cls = d <= st.doneCount ? 'done' : (!st.signedToday && d === st.doneCount + 1 ? 'next' : '');
        return `<div class="sm-dot ${cls}">${d}</div>`;
    }).join('');
    const streak = st.signedToday ? getShopBag().signin.streak : st.effStreak;
    const signBtn = st.signedToday
        ? '<button class="sm-hero-sign done" disabled>今日已签到</button>'
        : '<button class="sm-hero-sign" data-act="signin">签到领券</button>';
    return `
        <div class="sm-sign">
            <div class="sm-sign-head">
                <div><div class="sm-sign-title">每日签到</div><div class="sm-sign-sub2">已连续签到 ${streak} 天 · 第 7 天有大奖</div></div>
                ${signBtn}
            </div>
            <div class="sm-dots">${dots}</div>
        </div>`;
}
// 大卡片右上角的「优惠券」按钮（今天还没签到，按钮角上亮一个小点）
function shopHeroCouponBtnHtml() {
    const usable = shopUsableCoupons().length;
    return `<button class="sm-hero-coupon" data-act="coupons">优惠券${usable ? ` · ${usable}` : ''}${shopSigninState().signedToday ? '' : '<i></i>'}</button>`;
}

function shopMeHomeHtml() {
    const chat = shopChars().find(c => c.id === currentChatId);
    const name = chat ? (chat.myName || '我') : '我';
    const avatar = chat && chat.myAvatar ? `<img src="${shopEsc(chat.myAvatar)}" alt="">` : `<span>${shopEsc(Array.from(name)[0] || '我')}</span>`;
    const stats = shopOrderStats();
    const counts = shopOrderCounts();
    const now = Date.now();

    const diff = stats.last > 0 ? Math.round((stats.month - stats.last) / stats.last * 100) : null;
    const hero = `
        <div class="sm-hero">
            <div class="sm-user">
                <div class="sm-avatar">${avatar}</div>
                <div class="sm-user-text"><div class="sm-uname">${shopEsc(name)}</div><div class="sm-usub">已下单 ${stats.count} 笔${diff !== null ? ` · 本月较上月 ${diff >= 0 ? '+' : ''}${diff}%` : ''}</div></div>
                ${shopHeroCouponBtnHtml()}
            </div>
            <div class="sm-total-label">累计消费</div>
            <div class="sm-total"><small>¥</small>${shopMoney(stats.total)}</div>
            <div class="sm-sub-row">
                <div><span>本月消费</span><b>¥${shopMoney(stats.month)}</b></div>
                <div><span>上月消费</span><b>¥${shopMoney(stats.last)}</b></div>
                <div><span>订单数</span><b>${stats.count}</b></div>
            </div>
        </div>`;

    const entry = (tab, label, n) => `<div class="sm-entry" data-act="orders" data-tab="${tab}"><b>${n}</b><span>${label}</span></div>`;
    const orderCard = `
        <div class="sm-card">
            <div class="sm-card-head"><span>我的订单</span><span class="sm-link" data-act="orders" data-tab="all">全部订单 ›</span></div>
            <div class="sm-entries">${entry('pending', '待发货', counts.pending)}${entry('shipping', '待收货', counts.shipping)}${entry('done', '已完成', counts.done)}${entry('all', '全部', counts.all)}</div>
        </div>`;

    const live = shopVisibleOrders().filter(o => shopOrderStage(o, now) !== 'done').slice(0, 3);
    const liveCard = live.length ? `
        <div class="sm-card">
            <div class="sm-card-head"><span>进行中的订单</span></div>
            ${live.map(o => {
                const stg = shopOrderStage(o, now);
                const last = shopOrderTimeline(o, now).filter(e => e.done).pop();
                return `<div class="sm-live" data-act="detail" data-id="${shopEsc(o.id)}">
                    <div class="sm-live-top"><span class="sm-live-name">${shopEsc(shopOrderSummary(o))}</span><span class="sm-live-st">${stg === 'arrived' ? '已送达' : shopStageLabel(o, stg)}</span></div>
                    <div class="sm-bar"><i style="width: ${shopOrderPct(o, now)}%;"></i></div>
                    <div class="sm-live-sub">${shopEsc(last ? last.text : '')}${stg === 'arrived' ? '' : ' · ' + shopOrderEtaText(o, stg, now)}</div>
                    ${stg === 'arrived' ? `<div class="sm-live-act"><button class="sm-btn" data-act="confirm" data-id="${shopEsc(o.id)}">确认收货</button></div>` : ''}
                </div>`;
            }).join('')}
        </div>` : '';

    // 我的物品：默认折叠
    const items = getShopBag().items;
    const open = !!(shopMe && shopMe.bagOpen);
    const qty = items.reduce((s, i) => s + i.qty, 0);
    const preview = items.slice(0, 3).map(i => i.name).join('、') + (items.length > 3 ? ' …' : '');
    const bagBody = !items.length
        ? '<div class="sm-empty">还没有物品<br>买给自己的订单确认收货后，会放在这里</div>'
        : (open ? items.map(it => `
                <div class="sb-row">
                    <div class="sb-ic"><span class="sb-mono">${shopEsc(Array.from(String(it.name || ''))[0] || '·')}</span></div>
                    <div class="sb-info">
                        <div class="sb-name">${shopEsc(it.name)}</div>
                        ${it.desc ? `<div class="sb-desc">${shopEsc(it.desc)}</div>` : ''}
                        <div class="sb-meta">¥${shopEsc(it.price)}</div>
                    </div>
                    <div class="sb-side">
                        <div class="sb-qty">×${it.qty}</div>
                        <div class="sb-acts">
                            <button class="sb-mini" data-act="gift" data-id="${shopEsc(it.id)}">送给 Ta</button>
                            <button class="sb-mini ghost" data-act="use" data-id="${shopEsc(it.id)}">用掉</button>
                        </div>
                    </div>
                </div>`).join('')
            : `<div class="sm-fold-preview" data-act="bagtoggle">${shopEsc(preview)}</div>`);
    const bagCard = `
        <div class="sm-card">
            <div class="sm-card-head sm-fold" data-act="bagtoggle"><span>我的物品${qty ? ` · ${qty} 件` : ''}</span><span class="sm-chev ${open ? 'open' : ''}">${items.length ? (open ? '收起' : '展开') : ''} ›</span></div>
            ${bagBody}
        </div>`;

    const max = Math.max.apply(null, stats.bars.map(b => b.amt).concat([1]));
    const splitMax = Math.max.apply(null, stats.split.map(s => s.amt).concat([1]));
    const statCard = `
        <div class="sm-card">
            <div class="sm-card-head"><span>消费统计</span><span class="sm-dim">近 6 个月</span></div>
            ${stats.count ? `
            <div class="sm-chart">${stats.bars.map(b => `
                <div class="sm-col">
                    <div class="sm-amt">${shopShortAmt(b.amt)}</div>
                    <div class="sm-barwrap"><i class="${b.cur ? 'cur' : ''}" style="height: ${b.amt ? Math.max(4, Math.round(b.amt / max * 100)) : 0}%;"></i></div>
                    <div class="sm-mlabel ${b.cur ? 'cur' : ''}">${b.label}</div>
                </div>`).join('')}</div>
            <div class="sm-split-title">花销去向</div>
            ${stats.split.map(s => `
                <div class="sm-split">
                    <span class="sm-split-name">${shopEsc(s.name)}</span>
                    <div class="sm-split-bar"><i style="width: ${Math.max(3, Math.round(s.amt / splitMax * 100))}%;"></i></div>
                    <span class="sm-split-amt">¥${shopMoney(s.amt)}</span>
                </div>`).join('')}`
            : `<div class="sm-empty">还没有订单<br>下单之后，这里会显示你的消费</div>`}
        </div>`;

    return hero + orderCard + liveCard + bagCard + statCard + '<div style="height: 24px;"></div>';
}

function shopOrderCardHtml(o, now) {
    const stg = shopOrderStage(o, now);
    const n = o.items.reduce((s, i) => s + i.qty, 0);
    const id = shopEsc(o.id);
    return `
        <div class="sm-order" data-act="detail" data-id="${id}">
            <div class="sm-o-head">
                <span class="sm-o-who">${o.recipientId === 'self' ? '自己的订单' : '送给 ' + shopEsc(o.recipientName)}</span>
                <span class="sm-o-st ${stg}">${shopStageLabel(o, stg)}</span>
            </div>
            ${o.items.map(i => `
                <div class="sm-o-item">
                    <div class="sm-o-mono">${shopEsc(Array.from(String(i.name || ''))[0] || '·')}</div>
                    <div class="sm-o-info"><div class="sm-o-name">${shopEsc(i.name)}</div>${i.desc ? `<div class="sm-o-desc">${shopEsc(i.desc)}</div>` : ''}</div>
                    <div class="sm-o-pq"><div>¥${shopEsc(i.price)}</div><div>×${i.qty}</div></div>
                </div>`).join('')}
            <div class="sm-o-sum">共 ${n} 件　${parseFloat(o.discount) > 0 ? `券后 ` : ''}合计 <b>¥${shopMoney(shopOrderPaid(o))}</b></div>
            ${stg !== 'done' ? `<div class="sm-bar"><i style="width: ${shopOrderPct(o, now)}%;"></i></div><div class="sm-o-eta">${shopOrderEtaText(o, stg, now)}</div>` : ''}
            <div class="sm-o-acts">
                ${stg === 'done' ? `<button class="sm-btn ghost" data-act="del" data-id="${id}">删除订单</button><button class="sm-btn ghost" data-act="rebuy" data-id="${id}">再次购买</button><button class="sm-btn" data-act="detail" data-id="${id}">订单详情</button>` : ''}
                ${stg === 'arrived' ? `<button class="sm-btn ghost" data-act="detail" data-id="${id}">查看物流</button><button class="sm-btn" data-act="confirm" data-id="${id}">确认收货</button>` : ''}
                ${stg === 'pending' || stg === 'shipping' ? `<button class="sm-btn" data-act="detail" data-id="${id}">查看物流</button>` : ''}
            </div>
        </div>`;
}

function shopMeOrdersHtml(tab) {
    const now = Date.now();
    const counts = shopOrderCounts();
    const list = shopVisibleOrders().filter(o => tab === 'all' || shopStageGroup(shopOrderStage(o, now)) === tab);
    return `
        <div class="sm-tabs">${SHOP_STAGE_TABS.map(t => `<span class="sm-tab ${t[0] === tab ? 'active' : ''}" data-act="tab" data-tab="${t[0]}">${t[1]}${counts[t[0]] ? ` ${counts[t[0]]}` : ''}</span>`).join('')}</div>
        <div class="sm-orders">${list.length ? list.map(o => shopOrderCardHtml(o, now)).join('') : '<div class="sm-empty" style="padding: 60px 0;">这里还没有订单</div>'}</div>`;
}

function shopMeDetailHtml(id) {
    const o = getShopBag().orders.find(x => x.id === id);
    if (!o) return '<div class="sm-empty" style="padding: 60px 0;">订单不存在</div>';
    const now = Date.now();
    const stg = shopOrderStage(o, now);
    const tl = shopOrderTimeline(o, now);
    const done = tl.filter(e => e.done).reverse();
    const next = tl.find(e => !e.done);
    const n = o.items.reduce((s, i) => s + i.qty, 0);
    const disc = parseFloat(o.discount) || 0;
    const row = (k, v) => `<div class="sm-info-row"><span>${k}</span><b>${v}</b></div>`;
    const label = stg === 'arrived' ? '已送达，待确认收货' : shopStageLabel(o, stg);
    return `
        <div class="sm-status">
            <div class="sm-status-label">${label}</div>
            <div class="sm-status-sub">${shopOrderEtaText(o, stg, now)}</div>
            ${stg !== 'done' ? `<div class="sm-bar light"><i style="width: ${shopOrderPct(o, now)}%;"></i></div>` : ''}
        </div>
        <div class="sm-card">
            <div class="sm-card-head"><span>物流进度</span></div>
            <div class="sm-tl">
                ${next ? `<div class="sm-tl-item next"><i></i><div><div class="sm-tl-text">${shopEsc(next.text)}</div>${next.t ? `<div class="sm-tl-time">预计 ${shopClock(next.t)}</div>` : ''}</div></div>` : ''}
                ${done.map((e, i) => `<div class="sm-tl-item ${i === 0 ? 'now' : ''}"><i></i><div><div class="sm-tl-text">${shopEsc(e.text)}</div>${e.sub ? `<div class="sm-tl-sub">${shopEsc(e.sub)}</div>` : ''}<div class="sm-tl-time">${shopDT(e.t)}</div></div></div>`).join('')}
            </div>
        </div>
        <div class="sm-card">
            <div class="sm-card-head"><span>商品信息</span></div>
            ${o.items.map(i => `
                <div class="sm-o-item">
                    <div class="sm-o-mono">${shopEsc(Array.from(String(i.name || ''))[0] || '·')}</div>
                    <div class="sm-o-info"><div class="sm-o-name">${shopEsc(i.name)}</div>${i.desc ? `<div class="sm-o-desc">${shopEsc(i.desc)}</div>` : ''}</div>
                    <div class="sm-o-pq"><div>¥${shopEsc(i.price)}</div><div>×${i.qty}</div></div>
                </div>`).join('')}
            <div class="sm-o-sum">共 ${n} 件　实付款 <b>¥${shopMoney(shopOrderPaid(o))}</b></div>
        </div>
        <div class="sm-card">
            <div class="sm-card-head"><span>订单信息</span></div>
            ${row('订单编号', shopEsc(o.no))}
            ${row('下单时间', shopDT(o.createdAt))}
            ${o.payCard ? row('支付方式', shopEsc(o.payCard)) : ''}
            ${row('收货人', o.recipientId === 'self' ? '自己' : shopEsc(o.recipientName))}
            ${row('配送方式', SHOP_DELIVERY_NAME[o.deliveryType] || '定时送达')}
            ${o.pickupCode ? row('自提口令', shopEsc(o.pickupCode)) : ''}
            ${disc > 0 ? row('商品总价', '¥' + shopMoney(o.total)) + row('优惠券', `${shopEsc(o.couponName)}　-¥${shopMoney(disc)}`) : ''}
            ${row('实付款', '¥' + shopMoney(shopOrderPaid(o)))}
        </div>
        <div class="sm-detail-acts">
            ${stg === 'arrived' ? `<button class="sm-btn" data-act="confirm" data-id="${shopEsc(o.id)}">确认收货</button>` : ''}
            ${stg === 'done' ? `<button class="sm-btn ghost" data-act="del" data-id="${shopEsc(o.id)}">删除订单</button><button class="sm-btn" data-act="rebuy" data-id="${shopEsc(o.id)}">再次购买</button>` : ''}
        </div>
        <div style="height: 24px;"></div>`;
}

async function shopBagAct(act, id) {
    const it = getShopBag().items.find(x => x.id === id);
    if (!it) return;
    if (act === 'use') {
        const name = it.name;
        takeOneFromBag(it);
        await saveData();
        renderShopMe();
        showToast(`用掉了 ${name}`);
        return;
    }
    const cid = await shopPickChar(`把「${it.name}」送给谁`);
    if (!cid) return;
    const target = shopChars().find(c => c.id === cid);
    if (!target) return;
    const price = parseFloat(it.price) || 0;
    const desc = price > 0 ? `${it.name}（约¥${price}）` : it.name;
    shopPushUserMsg(target, `[${target.myName}送来的礼物：${desc}]`, { giftStatus: 'sent' });
    const wanted = shopTakeFromCharCart(target, [{ item: it, quantity: 1 }]);
    if (wanted.length) shopNoteWanted(target, wanted, `${target.myName}把你购物车里想要的东西送给了你`);
    const name = it.name;
    takeOneFromBag(it);
    await saveData();
    shopRefreshChatList();
    renderShopMe();
    showToast(`「${name}」已送给 ${shopCharName(target)}`);
}

async function onShopMeClick(e) {
    const b = e.target.closest('[data-act]');
    if (!b || !shopMe) return;
    const act = b.dataset.act;
    if (act === 'back') return shopMeBack();
    if (act === 'orders') return shopMeGo('orders', { tab: b.dataset.tab });
    if (act === 'tab') { shopMe.tab = b.dataset.tab; return renderShopMe(true); }
    if (act === 'detail') return shopMeGo('detail', { orderId: b.dataset.id });
    if (act === 'coupons') return shopMeGo('coupons');
    if (act === 'cptab') { shopMe.cpTab = b.dataset.tab; return renderShopMe(true); }
    if (act === 'bagtoggle') { shopMe.bagOpen = !shopMe.bagOpen; return renderShopMe(); }
    if (act === 'signin') return shopDoSignin();
    if (act === 'gift' || act === 'use') return shopBagAct(act, b.dataset.id);

    const o = getShopBag().orders.find(x => x.id === b.dataset.id);
    if (!o) return;
    if (act === 'confirm') {
        const drop = shopConfirmOrder(o, true);
        await saveData();
        updateBagBadge();
        let msg = o.recipientId === 'self' ? '已确认收货，物品已放进「我的物品」' : '已确认收货';
        if (drop && !drop.lucky) msg += `，收到 ¥${drop.coupon.amt} 红包`;
        showToast(msg);
        if (drop && drop.lucky) shopShowReward(0, [drop.coupon], { title: '欧气爆棚', sub: '确认收货，抽中了超大红包' });
        return renderShopMe();
    }
    if (act === 'rebuy') {
        o.items.forEach(i => { for (let k = 0; k < i.qty; k++) addToCart({ name: i.name, desc: i.desc, price: i.price, type: i.type, shop: i.shop }); });
        closeShopMe();
        showToast('已加入购物车');
        return;
    }
    if (act === 'del') {
        if (!confirm('确定删除这个订单吗？（已记入的消费统计不会变）')) return;
        o.hidden = true;     // 只是不显示，消费统计里仍然算
        await saveData();
        updateBagBadge();
        if (shopMe && shopMe.view === 'detail') shopMeBack(); else renderShopMe();
    }
}

// 每 15 秒：到了送达时间的订单落地；「我的」页开着就顺便刷新进度
let shopTick = null;
let shopArrivedSeen = null;
function startShopTick() {
    if (shopTick) return;
    shopTick = setInterval(() => {
        try {
            const moved = shopSettleOrders();
            updateBagBadge();
            const open = !!document.getElementById('shop-me-page');
            const sc = document.getElementById('shop-screen');
            const inShop = open || !!(sc && sc.classList.contains('active'));
            // 有新送达、等你确认收货的订单：在商城里就提醒一下
            const arrived = shopVisibleOrders().filter(o => shopOrderStage(o) === 'arrived').map(o => o.id);
            if (shopArrivedSeen === null) shopArrivedSeen = new Set(arrived);
            const fresh = arrived.filter(id => !shopArrivedSeen.has(id));
            fresh.forEach(id => shopArrivedSeen.add(id));
            if (fresh.length && inShop) showToast('有订单已送达，记得确认收货');
            else if (moved && open) showToast('有订单已自动确认收货');
            if (open) renderShopMe();
        } catch (err) { }
    }, 15000);
}

// ===================== 签到 / 优惠券 =====================
const SHOP_COUPON_LIFE = 7 * 24 * 3600 * 1000;      // 券的有效期：领到后 7 天
const SHOP_SIGN_REWARDS = [                           // 连续签到的第 1~7 天，每天随机抽一种
    [{ kind: 'cut', min: 20, amt: 3 }, { kind: 'cut', min: 0, amt: 2 }],
    [{ kind: 'cut', min: 30, amt: 5 }],
    [{ kind: 'cut', min: 50, amt: 8 }, { kind: 'off', min: 30, rate: 0.95, cap: 10 }],
    [{ kind: 'cut', min: 40, amt: 6 }],
    [{ kind: 'cut', min: 80, amt: 12 }, { kind: 'off', min: 50, rate: 0.9, cap: 15 }],
    [{ kind: 'cut', min: 60, amt: 10 }],
    [{ kind: 'cut', min: 100, amt: 20 }, { kind: 'off', min: 60, rate: 0.88, cap: 30 }]   // 第 7 天大奖（另送一张 5 元无门槛）
];

function shopYMD(d) {
    d = d || new Date();
    return `${d.getFullYear()}-${shopPad(d.getMonth() + 1)}-${shopPad(d.getDate())}`;
}
function shopYesterdayYMD() {
    const d = new Date();
    d.setDate(d.getDate() - 1);
    return shopYMD(d);
}

// 签到状态：今天签没签、连续了几天、这一轮（7 天）已经签了几格
function shopSigninState() {
    const s = getShopBag().signin;
    const today = shopYMD(), yest = shopYesterdayYMD();
    const signedToday = s.last === today;
    const effStreak = (s.last === today || s.last === yest) ? (s.streak || 0) : 0;   // 断签就从头来
    const doneCount = signedToday ? ((s.streak - 1) % 7) + 1 : (effStreak % 7);
    return { signedToday: signedToday, effStreak: effStreak, doneCount: doneCount };
}

function shopMakeCoupon(def) {
    const now = Date.now();
    return {
        id: 'cp_' + now.toString(36) + Math.random().toString(36).slice(2, 6),
        kind: def.kind, min: def.min || 0, amt: def.amt || 0, rate: def.rate || 0, cap: def.cap || 0,
        createdAt: now, expireAt: now + SHOP_COUPON_LIFE, usedAt: null, usedOrder: ''
    };
}
function shopCouponTitle(c) {
    if (c.kind === 'off') return `${Math.round(c.rate * 100) / 10}折券`;
    return c.min > 0 ? `满${c.min}减${c.amt}` : '无门槛红包';
}
function shopCouponStatus(c, now) {
    if (c.usedAt) return 'used';
    return (now || Date.now()) >= c.expireAt ? 'expired' : 'usable';
}
function shopFindCoupon(id) { return getShopBag().coupons.find(c => c.id === id) || null; }
function shopUsableCoupons() {
    const now = Date.now();
    return getShopBag().coupons.filter(c => shopCouponStatus(c, now) === 'usable');
}
// 这张券在这个金额下能省多少（不够门槛 = 0；最少留 ¥0.01，不会变成 0 元）
function shopCouponDiscount(c, total) {
    if (!c || total < c.min) return 0;
    let d = c.kind === 'off' ? Math.min(total * (1 - c.rate), c.cap || Infinity) : c.amt;
    d = Math.min(d, Math.max(0, total - 0.01));
    return Math.round(d * 100) / 100;
}
// 自动选最划算的；一样划算就选先过期的
function shopBestCoupon(total) {
    let best = null, bestD = 0;
    shopUsableCoupons().forEach(c => {
        const d = shopCouponDiscount(c, total);
        if (d > bestD || (d === bestD && d > 0 && best && c.expireAt < best.expireAt)) { best = c; bestD = d; }
    });
    return best;
}
function shopCouponExpireText(c, now) {
    const ms = c.expireAt - now;
    const days = Math.floor(ms / 86400000);
    const left = days >= 1 ? `${days}天后过期` : `${Math.max(1, Math.ceil(ms / 3600000))}小时后过期`;
    return `${left} · ${shopYMD(new Date(c.expireAt))} 到期`;
}

// 一张券（黑白灰票面）
function shopCouponTicketHtml(c, now, o) {
    o = o || {};
    const st = shopCouponStatus(c, now);
    const big = c.kind === 'off' ? `${Math.round(c.rate * 100) / 10}<small>折</small>` : `<small>¥</small>${c.amt}`;
    const cond = c.kind === 'off'
        ? `${c.min > 0 ? '满' + c.min + '可用' : '无门槛'} · 最高减¥${c.cap}`
        : (c.min > 0 ? `满${c.min}可用` : '无门槛');
    const sub = st === 'used' ? '已使用' : st === 'expired' ? '已过期' : shopCouponExpireText(c, now);
    return `
        <div class="sm-coupon ${st !== 'usable' || o.disabled ? 'off' : ''} ${o.selected ? 'sel' : ''}" ${o.attrs || ''}>
            <div class="sm-cp-left"><div class="sm-cp-amt">${big}</div><div class="sm-cp-cond">${shopEsc(cond)}</div></div>
            <div class="sm-cp-right">
                <div class="sm-cp-name">${shopEsc(shopCouponTitle(c))}</div>
                <div class="sm-cp-exp">${o.disabled ? shopEsc(o.disabled) : shopEsc(sub)}</div>
            </div>
            ${o.selected ? '<div class="sm-cp-check">已选</div>' : ''}
        </div>`;
}

function shopMeCouponsHtml(tab) {
    const now = Date.now();
    const g = { usable: [], used: [], expired: [] };
    getShopBag().coupons.slice().sort((a, b) => a.expireAt - b.expireAt).forEach(c => g[shopCouponStatus(c, now)].push(c));
    g.used.sort((a, b) => b.usedAt - a.usedAt);
    const tabs = [['usable', '可用'], ['used', '已使用'], ['expired', '已过期']];
    return `
        ${shopSignCardHtml()}
        <div class="sm-tabs" style="margin-top: 10px;">${tabs.map(t => `<span class="sm-tab ${t[0] === tab ? 'active' : ''}" data-act="cptab" data-tab="${t[0]}">${t[1]}${g[t[0]].length ? ` ${g[t[0]].length}` : ''}</span>`).join('')}</div>
        <div class="sm-coupons">${g[tab].length
            ? g[tab].map(c => shopCouponTicketHtml(c, now)).join('')
            : `<div class="sm-empty" style="padding: 60px 0;">${tab === 'usable' ? '还没有可用的券<br>每天签到就能领' : '这里还没有券'}</div>`}</div>
        <div style="height: 24px;"></div>`;
}

// ---------- 签到 ----------
function shopDoSignin() {
    const bag = getShopBag();
    const st = shopSigninState();
    if (st.signedToday) return showToast('今天已经签到过啦');
    const day = (st.effStreak % 7) + 1;
    const pool = SHOP_SIGN_REWARDS[day - 1];
    const coupons = [shopMakeCoupon(pool[Math.floor(Math.random() * pool.length)])];
    if (day === 7) coupons.push(shopMakeCoupon({ kind: 'cut', min: 0, amt: 5 }));

    const now = Date.now(), KEEP = 30 * 86400000;      // 清掉很久以前用掉 / 过期的券
    bag.coupons = bag.coupons.filter(c => !((c.usedAt && now - c.usedAt > KEEP) || (!c.usedAt && now - c.expireAt > KEEP)));
    coupons.forEach(c => bag.coupons.push(c));
    bag.signin.streak = st.effStreak + 1;
    bag.signin.last = shopYMD();
    bag.signin.total = (bag.signin.total || 0) + 1;

    try { saveData(); } catch (e) { }
    updateBagBadge();
    renderShopMe();
    shopShowReward(day, coupons);
}

function shopShowReward(day, coupons, opts) {
    opts = opts || {};
    const now = Date.now();
    const ov = document.createElement('div');
    ov.className = 'sb-overlay sb-top';
    ov.innerHTML = `
        <div class="sb-sheet">
            <div class="sm-reward-title">${shopEsc(opts.title || '签到成功')}</div>
            <div class="sm-reward-sub">${shopEsc(opts.sub || `连续第 ${day} 天${day === 7 ? '，大奖来啦' : ''}　获得 ${coupons.length} 张券`)}</div>
            <div class="sm-coupons">${coupons.map(c => shopCouponTicketHtml(c, now)).join('')}</div>
            <button class="sb-btn" data-x style="margin-top: 14px;">收下</button>
        </div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', e => { if (e.target === ov || e.target.closest('[data-x]')) ov.remove(); });
}

// ---------- 结算时用券 ----------
function shopCheckoutTotal() {
    return shopR2(checkoutEntries().reduce((s, e) => s + (parseFloat(e.item.price) || 0) * e.quantity, 0));
}
function shopCheckoutIsPayForMe() {
    const active = document.querySelector('.delivery-option-card.active');
    return shopState.recipient !== 'self' && !!active && active.dataset.type === 'pay-for-me';
}
// 现在选中的、而且确实能用的券
function shopCheckoutCoupon(total) {
    if (shopCheckoutIsPayForMe()) return null;
    const c = shopState.couponId ? shopFindCoupon(shopState.couponId) : null;
    if (!c || shopCouponStatus(c) !== 'usable' || total < c.min) return null;
    return c;
}
function shopInitCheckoutCoupon() {
    const best = shopBestCoupon(shopCheckoutTotal());
    shopState.couponId = best ? best.id : null;
    shopState.couponTouched = false;
    const row = document.getElementById('shop-coupon-row');
    if (row) row.onclick = openShopCouponPicker;
}
function shopRefreshCheckoutPrice() {
    const row = document.getElementById('shop-coupon-row');
    const text = document.getElementById('shop-coupon-text');
    const sum = document.getElementById('shop-pay-summary');
    if (!row || !sum) return;
    const total = shopCheckoutTotal();
    const c = shopCheckoutCoupon(total);
    const discount = c ? shopCouponDiscount(c, total) : 0;
    const usable = shopUsableCoupons().filter(x => total >= x.min).length;
    row.style.display = shopCheckoutIsPayForMe() ? 'none' : 'flex';
    if (text) {
        text.textContent = c ? `${shopCouponTitle(c)}　-¥${shopMoney(discount)}` : (usable ? `${usable} 张可用` : '暂无可用');
        text.classList.toggle('has', !!c);
    }
    sum.innerHTML = discount > 0
        ? `<div><span>商品合计</span><span>¥${shopMoney(total)}</span></div><div><span>优惠券</span><span>-¥${shopMoney(discount)}</span></div><div class="pay"><span>应付</span><span>¥${shopMoney(shopR2(total - discount))}</span></div>`
        : `<div class="pay"><span>应付</span><span>¥${shopMoney(total)}</span></div>`;
}

function openShopCouponPicker() {
    const total = shopCheckoutTotal();
    const now = Date.now();
    const list = shopUsableCoupons().sort((a, b) => (total >= b.min ? shopCouponDiscount(b, total) : -1) - (total >= a.min ? shopCouponDiscount(a, total) : -1));
    const rows = list.map(c => {
        const ok = total >= c.min;
        return shopCouponTicketHtml(c, now, {
            disabled: ok ? '' : `还差 ¥${shopMoney(c.min - total)} 可用`,
            selected: ok && shopState.couponId === c.id,
            attrs: ok ? `data-cp="${shopEsc(c.id)}"` : ''
        });
    }).join('');
    const ov = document.createElement('div');
    ov.className = 'sb-overlay sb-top';
    ov.innerHTML = `
        <div class="sb-sheet sb-tall">
            <div class="sb-head"><div class="sb-title" style="margin: 0;">选择优惠券</div><div class="sb-close" data-x>✕</div></div>
            <div class="sm-coupons">${rows || '<div class="sm-empty">暂无可用的券<br>去「我的」签到就能领</div>'}</div>
            <button class="sb-btn ghost" data-none style="margin-top: 12px;">不使用优惠券</button>
        </div>`;
    document.body.appendChild(ov);
    ov.addEventListener('click', e => {
        if (e.target === ov || e.target.closest('[data-x]')) return ov.remove();
        if (e.target.closest('[data-none]')) {
            shopState.couponId = null; shopState.couponTouched = true;
            ov.remove();
            return shopRefreshCheckoutPrice();
        }
        const t = e.target.closest('[data-cp]');
        if (t) {
            shopState.couponId = t.dataset.cp; shopState.couponTouched = true;
            ov.remove();
            shopRefreshCheckoutPrice();
        }
    });
}

// ---------- 确认收货的小惊喜 ----------
// 实付不到 ¥5 的订单不掉（免得拿小订单刷）。概率：45% 没有 / 35% ¥1 / 15% ¥2 / 4% ¥3 / 1% ¥8
function shopRollConfirmDrop(o) {
    if (shopOrderPaid(o) < 5) return null;
    const r = Math.random();
    let amt;
    if (r < 0.45) return null;
    else if (r < 0.80) amt = 1;
    else if (r < 0.95) amt = 2;
    else if (r < 0.99) amt = 3;
    else amt = 8;
    const coupon = shopMakeCoupon({ kind: 'cut', min: 0, amt: amt });
    getShopBag().coupons.push(coupon);
    return { coupon: coupon, lucky: amt === 8 };
}

window.openShopBag = openShopMe;   // 兼容旧名字
window.openShopMe = openShopMe;

// 导出供 main.js 使用
window.setupShopSystem = function() {
    initShopSystem();
    const meBtn = document.getElementById('shop-me-btn');
    if (meBtn) meBtn.onclick = () => openShopMe();
    shopSettleOrders();
    updateBagBadge();
    startShopTick();
    // 绑定返回按钮
    const backBtn = document.querySelector('#shop-screen .back-btn');
    if (backBtn) {
        backBtn.onclick = () => {
            switchScreen('chat-room-screen');
        };
    }
    
    // 绑定弹窗关闭
    document.getElementById('shop-delivery-cancel').onclick = () => {
        shopState.directBuy = null;
        document.getElementById('shop-delivery-modal').classList.remove('visible');
    };
};
