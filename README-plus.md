# UmU 2.2.3 增强版（书影音 / 天气 / 阅读摘录 / 小剧场 / 交换日记）

本包是在 UmU 2.2.3（2026-11-29 版本）原文件上做的**增量改造**，没有改动原有功能的行为；新增功能都是旁挂的模块，关掉对应入口就等同于原版。

## 一、五个新功能

### 1. 书影音（+天气）—— 角色自己的豆瓣
- 入口：单聊页「偷看」动作单里的「书影音」；聊天里也能点开评价通知、分享卡。
- 角色可以记录自己看的电影、剧、书、番，写短评，给朋友推荐；评价会带着「体验时长」（11/30 - 12/3）出现在资料里。
- 第一次使用时页面是空的：跟角色聊一句「最近看了什么」就能看到它动起来。
- 可选：设置页可填一个自建封面后端地址（`/health`、`/search`、`/cover` 三个接口）；不填就用纯色封面，功能完全不受影响。
- 数据存在角色对象上：`character.uwuReviews`；封面开关存在 `db.uwuReviewCovers`。备份「角色设定」时会自动带上。

### 2. 天气与位置
- 入口：聊天设置 → 功能 → 「天气与位置」（齿轮里选城市/国家，支持中英文搜索）。
- 每个角色可以有自己的城市：选好后，角色提示词里会多一段 `<当地天气>`（当地时间、天气、体感、今日温度、降水、湿度、风），角色会按自己所在地的时间和天气说话。
- 用的是 Open-Meteo 免费接口，不需要密钥；每 3 小时刷新一次，没网时用上一次的缓存，不会报错打断聊天。

### 3. 阅读摘录
- 在阅读器里长按正文段落，菜单里多了「✎ 划线」和「❏ 摘录集」。
- 划线后会存下原文、书名、章节、段落锚点；可以写标注；在摘录集里搜索、定位回原文、转发给角色（可以选择带不带标注）。
- 书架页右上角新增「❏」按钮，随时打开摘录集。
- 数据存在书籍的 `highlights` 字段里，跟着原有的书一起存在 IndexedDB。

### 4. 小剧场
- 入口：聊天设置 → 功能 → 「小剧场」。
- 选世界书、填文风、选人称和字数，写一句创作指令，就能和角色一起写一篇独立短篇；支持续写、停止、草稿管理。
- 故事独立于主线聊天，不会污染聊天记录；草稿存在 `character.uwuShortStories`。
- 用的是你「设置 → API」里的接口（也可以在副 API 路由里给 `shortStories` 单独指定）。

### 5. 交换日记
- 入口：聊天设置 → 功能 → 「交换日记」。
- 你写一封信寄出去，角色会以自己的人设回一封；一来一往，像一本两个人轮流写的本子。
- 信件存在 `character.uwuExchangeDiary`。
- 这是轻量版：专注「互相写信」这件事，没有做原版那种「关注/批注/点赞」的社交外壳。

所有新页面都适配了 UmU 的夜间模式（`html[data-ui="dark"]`）。

## 二、部署

整包部署和原来一样：把本包内容放到静态托管（Cloudflare Pages / Vercel / Nginx 都行），必须通过 HTTP(S) 访问，`file://` 打不开（IndexedDB 与模块加载的限制）。

如果你已经部署过原版，只想覆盖增量文件：用 `umu-2.2.3-plus-patch.zip` 里的同名文件覆盖即可（18 个文件，见下）。

## 三、回滚

1. 覆盖式回滚：把原版 `index.html`、`js/modules/chat_ai.js`、`js/modules/chat_ai_prompt.js`、`js/modules/chat_render.js`、`js/modules/reader_view.js` 覆盖回来，再删掉新增的 12 个文件即可，原功能不受影响。
2. 数据是旁挂的：`uwuReviews`、`uwuWeather`、`uwuShortStories`、`uwuExchangeDiary`、`highlights` 都挂在角色/书籍对象上，原版代码不会读它们，也不会因此报错。
3. 覆盖前建议在「设置 → 备份」里导出一次数据。

## 四、改动文件清单（共 18 个）

新增 13 个：
- `css/modules/reviews.css`
- `css/modules/weather.css`
- `css/modules/reader_excerpts.css`
- `css/modules/stories.css`
- `css/modules/exchange_diary.css`
- `js/modules/review_timing.js`
- `js/modules/reviews.js`
- `js/modules/reviews_share.js`
- `js/modules/reviews_ui.js`
- `js/modules/weather.js`
- `js/modules/reader_excerpts.js`
- `js/modules/short_stories.js`
- `js/modules/exchange_diary.js`

修改 5 个：
- `index.html`（引入上面 13 个文件）
- `js/modules/chat_ai_prompt.js`（提示词里加入书影音与天气上下文）
- `js/modules/chat_ai.js`（AI 回复后解析书影音命令）
- `js/modules/chat_render.js`（渲染评价格式通知与分享卡）
- `js/modules/reader_view.js`（章节渲染后画摘录高亮，暴露少量接口）

## 五、已知边界

- 天气用的是 Open-Meteo 的公开接口，个别地区搜不到时可直接用「经纬度」写入（弹层里已支持按城市名模糊匹配，候选列表会列出省份和国家）。
- 书影音封面后端是可选的，没有后端时书本显示纯色封面，不影响记录与分享。
- 小剧场与交换日记的生成走你的 API 设置，消耗你自己的 token；没有配置 API 时点击会提示去设置。
- 群聊里不支持交换日记与小剧场（单人聊天专属）。
