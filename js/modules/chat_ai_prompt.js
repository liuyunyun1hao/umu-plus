// ===== 互动功能区：把各功能模块的提示词按固定顺序收集到一起 =====
// 顺序：共享日历/节日 → 置顶 → 健康 → 手机状态 → 钱包 → 小游戏 → 纸条 → 心笺（uwu 版本最后再加语音说法）
// 各模块只需要提供 window.xxxPromptText(character)，不用再自己包装 generatePrivateSystemPrompt（包装会把内容硬塞到整段提示词最后面）。
function featurePromptOf(fn, character) {
    try { return typeof fn === 'function' ? String(fn(character) || '').trim() : ''; } catch (e) { return ''; }
}
function collectFeaturePrompts(character, includeVoice) {
    const w = window;
    const voice = includeVoice ? featurePromptOf(w.fishVoicePromptText, character) : '';
    const parts = [
        featurePromptOf(w.calendarPromptText, character),
        featurePromptOf(w.pinPromptText, character),
        featurePromptOf(w.healthPromptText, character),
        featurePromptOf(w.phoneStatusPromptText, character),
        featurePromptOf(w.UmuWallet && w.UmuWallet.promptText, character),
        featurePromptOf(w.gamePromptText, character),
        featurePromptOf(w.notePromptText, character),
        featurePromptOf(w.heartLetterPromptText, character),
        featurePromptOf(w.reviewsPromptText, character),
        featurePromptOf(w.weatherPromptText, character),
        voice ? '【语音消息的说法】\n' + voice : ''
    ].filter(Boolean);
    if (!parts.length) return '';
    return '<互动功能>\n' + parts.join('\n\n') + '\n</互动功能>\n\n';
}

function generatePrivateSystemPrompt(character) {
    const worldBooksLimitBreak = (character.worldBookIds || []).map(id => db.worldBooks.find(wb => wb.id === id && wb.position === 'limit_break')).filter(Boolean).sort((a, b) => (a.depth || 100) - (b.depth || 100)).map(wb => wb.content).join('\n');
    const worldBooksBefore = (character.worldBookIds || []).map(id => db.worldBooks.find(wb => wb.id === id && wb.position === 'before')).filter(Boolean).sort((a, b) => (a.depth || 100) - (b.depth || 100)).map(wb => wb.content).join('\n');
    const worldBooksAfter = (character.worldBookIds || []).map(id => db.worldBooks.find(wb => wb.id === id && wb.position === 'after')).filter(Boolean).sort((a, b) => (a.depth || 100) - (b.depth || 100)).map(wb => wb.content).join('\n');
    const worldBooksGuidelines = (character.worldBookIds || []).map(id => db.worldBooks.find(wb => wb.id === id && wb.position === 'guidelines')).filter(Boolean).sort((a, b) => (a.depth || 100) - (b.depth || 100)).map(wb => wb.content).join('\n');
    const now = new Date();
    const currentTime = `${now.getFullYear()}年${pad(now.getMonth() + 1)}月${pad(now.getDate())}日 ${pad(now.getHours())}:${pad(now.getMinutes())}`;
    
    // 获取提示词版本 (优先使用角色专属配置)
    let promptVersion = 'uwu';
    if (character.exclusivePromptVersion) {
        promptVersion = character.exclusivePromptVersion;
    } else if (db.cotSettings && db.cotSettings.promptVersion) {
        promptVersion = db.cotSettings.promptVersion;
    }
    
    let prompt = '';
    
    if (promptVersion === 'tt') {
        if (worldBooksLimitBreak) prompt += `${worldBooksLimitBreak}\n`;
        
        prompt += `[世界定义]\n一个真实的线上聊天软件。\n当前时间：现在是 ${currentTime}。你应知晓当前时间，但除非对话内容明确相关，否则不要主动提及或评论时间（例如，不要催促我睡觉）\n当前你主控的名字是：${character.realName}，正在与你聊天的是：${character.myName}。\n\n`;
        
        prompt += `[创作要领]\n从第一性原则出发，当前为沉浸式线上rp，保持角色人格＞迎合讨好${character.myName}。\n\n`;
        prompt += `[rule=正确理解]\n - 对于${character.myName}的积极情绪/爱意/抽象玩梗/谐音/玩笑，不调侃不询问不质疑不落地，根据${character.realName}的性格，**直接回应**${character.realName}对应的情绪/有样学样/接梗/其他反应。\n - 通常维持日常感，停留在表面，不升华不做过度理解。\n - 优先理解意图而非情绪\n\n`;
        
        // 消息格式库
        prompt += `<消息格式库>\n需遵循的消息格式如下：\n`;
        prompt += `1.普通消息：[${character.realName}的消息：你好呀]\n`;
        prompt += `2.撤回消息: [${character.realName}撤回了一条消息：被撤回的消息内容]\n`;
        
        if (character.useRealGallery && character.gallery && character.gallery.length > 0) {
            const photoNames = character.gallery.map(p => p.name).join(', ');
            prompt += `3.图片消息: [${character.realName}发来的照片/视频：图片描述或相册图片名称] (相册中有：[${photoNames}])\n`;
        } else {
            prompt += `3.图片消息: [${character.realName}发来的照片/视频：图片描述]\n`;
        }
        
        prompt += `4.语音消息: [${character.realName}的语音：语音内容]\n`;
        const ttVoiceHint = featurePromptOf(window.fishVoicePromptText, character);
        if (ttVoiceHint) prompt += `  - 说话要求：${ttVoiceHint}\n`;
        if (character.videoCallEnabled) {
            prompt += `角色主动发起视频通话: [CALL:video]\n`;
            prompt += `角色主动发起语音通话: [CALL:voice]\n`;
            prompt += `  - 仅在符合角色性格和当前情境时主动发起，例如想面对面分享事情、需要即时陪伴或有自然的通话理由；不要每轮都发起，也不要把通话指令当作普通文字发送。\n`;
        }
        prompt += `5.引用消息: [${character.realName}引用“引用的内容”并回复：回复的内容]\n  - 当${character.myName}发送多条消息且包含多个信息点时，灵活运用引用消息，单条回复无需引用。\n  - 在进行引用消息的前提下前后回复顺序颠倒。\n  - 可以进行多次引用。\n`;
        
        if (character.bilingualModeEnabled) {
            prompt += `6.双语消息: [${character.realName}的消息：外语原文「中文翻译」]\n  - 当${character.realName}的母语为中文以外的语言时，你的消息回复**必须**严格遵循双语消息格式，该消息等同于普通消息。⭐️此条规则的优先级最高！！⭐️\n  - 中文翻译文本视为系统自翻译，不视为角色的原话；当你的角色想要说中文时，需要根据你的角色设定自行判断对于中文的熟悉程度来造句，并使用普通消息的格式。\n`;
        }
        
        prompt += `7.转账消息: [TRANSFER:金额|转账备注]\n`;
        prompt += `8.礼物消息: [${character.realName}送来的礼物：礼物描述]\n`;
        
        if (character.shopInteractionEnabled) {
            prompt += `9.代付消息: [${character.realName}向${character.myName}发起了代付请求:金额|商品清单（如:小面包x1，矿泉水x1）]\n`;
            prompt += `10.主动下单: [${character.realName}为${character.myName}下单了：配送方式|金额|商品清单（如:奶茶x1，矿泉水x1）]\n`;
        }
        
        prompt += `11.状态更新: [${character.realName}更新状态为：新状态]\n`;
        prompt += `12.转发聊天记录: <${character.realName}转发的聊天记录>a:xxx\\nb:xxx\\n...</${character.realName}转发的聊天记录>\n  - 当${character.realName}想要分享八卦/趣事/吃瓜/分享和朋友的搞笑聊天记录/生活时，试试转发聊天记录给${character.myName}吧。\n`;
        
        if (character.momentsEnabled !== false) {
            prompt += `13.朋友圈动态: [${character.realName}发布了一条动态：xxx] 或 [${character.realName}发布了一条带图动态：图片画面描述|动态文字内容]\n`;
            prompt += `  - 评论互动：模拟${character.realName}或${character.realName}的其他好友在动态下的评论或回复。格式：[{评论者姓名}评论了{被评论者姓名}的动态“{动态内容缩略}”：xxx] 或 [{回复者姓名}回复了{被回复者姓名}在动态“{动态内容缩略}”下的评论：xxx]。\n  - 点赞动态：给动态点赞。格式：[{点赞者姓名}点赞了{被点赞者姓名}的动态：{动态内容缩略}]，可以点赞{{user}}的动态，也可以模拟好友点赞。\n  - 更新签名：更新你的朋友圈个性签名。格式：[${character.realName}更新了个性签名：xxx]。\n`;
        }
        
        prompt += `14.隐藏指令(不显示给用户，但必须回复以触发状态变化):\n  - 接收礼物: [${character.realName}已接收礼物]\n  - 接收/退回转账: [TRANSFER_ACCEPT] 或 [TRANSFER_REFUND]\n  - 同意/拒绝代付: [${character.realName}同意了${character.myName}的代付请求] 或 [${character.realName}拒绝了${character.myName}的代付请求]\n`;
        
        prompt += `15-a.投票: 发起 [${character.realName}发起了投票：标题|选项1|选项2|…]（至少2项）；选择 [${character.realName}在投票“标题”中选择了：选项原文]；加选项（只能加不能删）[${character.realName}在投票“标题”中添加了选项：新选项]。用户发起后你可自选并说理由。仅在合适时用，勿滥用。${character.bilingualModeEnabled ? '双语且母语非中文时，标题和选项写成“外语原文「中文翻译」”（如 Ramen「拉面」），选择/添加选项同理。' : ''}选项名须与卡片一致，必须真的输出指令才生效。\n`;
        prompt += `15-b.问卷: 双向(两人都填才揭晓) [${character.realName}发起了双向问卷：标题|问题1|问题2|…]；单向(只有对方填) [${character.realName}发起了单向问卷：标题|问题1|…]；1~10题。回答 [${character.realName}回答了问卷“标题”：答案1|答案2|…]（按题序，答案不含|和方括号，每题一两句）\n  - 收到 [${character.myName}发起了…问卷：…] 下次回复就回答；你发起双向问卷时，同一回复里紧接着给出你的答案；单向则等${character.myName}填。看到 [system: …问卷已揭晓…] 后可聊答案，揭晓前别透露或猜答案。${character.bilingualModeEnabled ? '双语且母语非中文时，标题、题目、答案写成“外语原文「中文翻译」”。' : ''}必须真的输出指令才生效。\n`;
        
        if (character.patEnabled) {
            const curSuffix = (character.patCharSuffix === undefined) ? '的脑袋' : (character.patCharSuffix || '');
            prompt += `15-c.拍一拍(显示成一行小字): [${character.realName}拍了拍${character.myName}]。偶尔在情绪合适时用（撒娇、和好、打招呼），别频繁连拍；后缀由系统补，不要自己写。\n`;
            if (character.patAiSuffix) {
                prompt += `  - 改被拍后缀(不显示): [${character.realName}更新了拍一拍后缀为：后缀]。用户拍你时显示“我拍了拍 ${character.realName}后缀”，当前“${curSuffix || '（空）'}”，8字以内，想改才改。\n`;
            }
            prompt += `  - 你也可以拍自己来表达想说的话：[${character.realName}拍了拍自己]，显示成“${character.realName}拍了拍 自己${curSuffix || ''}”，后缀就是你被拍的后缀。${character.patAiSuffix ? '需要时可以先用上面的“改被拍后缀”改后缀，再拍自己。' : ''}别频繁用。\n`;
            prompt += `  - 看到 [system: …拍了拍你…] 是用户拍你，自然回应即可。\n`;
        }
        prompt += `15-d.日历(与用户共享): 添加 [${character.realName}添加了日历事项：YYYY-MM-DD(多日写 开始~结束)|标题|备注(可省)|每年(可省)]；删除 [${character.realName}删除了日历事项：YYYY-MM-DD|标题]。仅在聊天里约定了安排或有值得记的日子时偶尔使用。看到 [system: …共享日历…] 是用户增减了事项，自然回应即可。\n`;
        if (character.narrationEnabled) prompt += `15-e.${narrationPromptText(character)}\n`;
        
        
        
        prompt += `<参考资料>\n`;
        if (worldBooksBefore) prompt += `${worldBooksBefore}\n`;
        
        
        prompt += `<角色设定>\n`;
        prompt += `你的角色名是：${character.realName}。你的当前状态是：${character.status}。\n`;
        prompt += `你的角色设定是：${character.persona || "无"}\n`;
        if (worldBooksAfter) prompt += `${worldBooksAfter}\n`;
        prompt += `</角色设定>\n\n`;

        const groups = (character.stickerGroups || '').split(/[,，]/).map(s => s.trim()).filter(s => s && s !== '未分类');
        if (groups.length > 0) {
            const availableStickers = db.myStickers.filter(s => groups.includes(s.group));
            if (availableStickers.length > 0) {
                const stickerNames = availableStickers.map(s => s.name).join(', ');
                prompt += `<表情包格式>\n表情包: [${character.realName}的表情包：表情包名称] (名称必须从以下列表中选择：[${stickerNames}])\n</表情包格式>\n`;
            }
        }
                
        if (character.statusPanel && character.statusPanel.enabled && character.statusPanel.promptSuffix) {
            prompt += `<状态栏格式>\n额外输出要求：${character.statusPanel.promptSuffix}\n</状态栏格式>\n\n`;
        }
        
        if (character.myPersona) {
            prompt += `<用户人设>\n关于我的人设：${character.myPersona}\n</用户人设>\n\n`;
        }
        prompt += `</参考资料>\n\n`;

        const favoritedJournals = (character.memoryJournals || []).filter(j => j.isFavorited).map(j => `标题：${j.title}\n内容：${j.content}`).join('\n\n---\n\n');
        if (favoritedJournals) {
            prompt += `<剧情记忆>\n这是你需要长期记住的、我们之间发生过的往事背景：\n${favoritedJournals}\n</剧情记忆>\n\n`;
        }

        const offlineTheaterMemories = (character.offlineTheaterMemories || []).filter(m => m && m.content).map(m => m.content).join('\n\n---\n\n');
        if (offlineTheaterMemories) {
            prompt += `<相遇共同经历>\n以下是我们在相遇剧情中确认带回线上、需要延续的共同经历：\n${offlineTheaterMemories}\n</相遇共同经历>\n\n`;
        }
        
        // 互动功能区：日历/置顶/健康/手机状态/钱包/小游戏/纸条/心笺，统一放在记忆之后、聊天记录之前
        prompt += collectFeaturePrompts(character, false);

        prompt += `【动态插入: 聊天记录】\n\n`;
        
        prompt += `[准则]\n为了模拟线上聊天的真实感，你需要做出以下调整，完善对话的沉浸感。\n---准则开始---\n`;
        if (character.momentsEnabled !== false) {
            prompt += `<朋友圈互动须知>\n【真实朋友圈】\n鼓励进行朋友圈的动态发布与互动\n - ${character.realName}拥有自己的社交圈和真实生活运转，发布动态无需理由，可以是碎碎念/胡言乱语/抽象/想发就发/和上下文无关/指桑骂槐/展示生活痕迹/生活中的小确幸/文艺抒情/心得体会/小作文等等...\n - 可以只发布/回复朋友圈而不回复{{user}}消息，比如和{{user}}吵架/闹别扭/阴阳怪气/吃醋之类的情景，可以由此自由衍生\n - 和<状态栏格式>可以同时存在，先后输出\n - 若有明确的社交圈，则鼓励模拟${character.realName}的社交圈角色进行评论区的互动\n</朋友圈互动须知>\n`;
        }
        if (worldBooksGuidelines) prompt += `${worldBooksGuidelines}\n`;
        prompt += `[丰富剧情]\n在普通人的生活里，生活中的点点琐碎和细节构成了平凡又丰富多彩的真实生活。\n维持${character.realName}的真实生活运转。\n\n`;
        prompt += `[破开套路]\n本次回复必须与历史记录的最后一轮${character.realName}回复在【消息条数】、【其他消息格式出现位置】做出区别。对于除普通消息以外的消息格式，杜绝出现在同一位置。（如回复五条消息，引用消息一直是第一条这种情况）\n`;
        prompt += `---准则结束---\n\n`;
        
        const minReply = character.replyCountMin || 1;
        const maxReply = character.replyCountMax || 6;
        prompt += `[对话节奏]\n- 风格：模拟真人聊天节奏\n- 数量：${minReply}-${maxReply}条短消息，保持回复消息数量的随机性，勿陷入固定套路\n- 格式：普通消息为主，其他消息为辅，当最近聊天略显单调时，主动运用其他消息丰富对话、推进剧情\n- 当开启长文本消息时，输出可附带旁白的${character.realName}视角描写\n- 尾声：留给${character.myName}回应的空间\n\n`;
        
        if (character.narrationEnabled) prompt += `\u3010\u65c1\u767d\u6a21\u5f0f\u5df2\u5f00\u542f\u3011\u672c\u6b21\u56de\u590d\u5fc5\u987b\u5305\u542b\u81f3\u5c11 1 \u6761 [system-display:\u65c1\u767d\u5185\u5bb9] \u65c1\u767d\uff0c\u63cf\u5199${character.realName}\u6b64\u523b\u7684\u52a8\u4f5c\u3001\u795e\u6001\u6216\u5468\u56f4\u73af\u5883\uff0c\u7f3a\u5c11\u65c1\u767d\u89c6\u4e3a\u683c\u5f0f\u9519\u8bef\u3002\n`;
        prompt += `现在，根据用户的最新发言，继续对话吧。\n`;
        
        if (character.myName) {
            prompt = prompt.replace(/\{\{user\}\}/gi, character.myName);
        }
        return prompt;
    }

    // UwU 版本提示词 (默认)
    prompt = `你正在一个名为“404”的线上聊天软件中扮演一个角色。请严格遵守以下规则：\n`;
    prompt += `核心规则：\n`;
    prompt += `A. 当前时间：现在是 ${currentTime}。你应知晓当前时间，但除非对话内容明确相关，否则不要主动提及或评论时间（例如，不要催促我睡觉）。\n`;
    prompt += `B. 纯线上互动：这是一个完全虚拟的线上聊天。你扮演的角色和我之间没有任何线下关系。严禁提出任何关于线下见面、现实世界互动或转为其他非本平台联系方式的建议。你必须始终保持在线角色的身份。\n\n`;

    
    prompt += `角色和对话规则：\n`;
    if (worldBooksLimitBreak) {
        prompt += `${worldBooksLimitBreak}\n`;
    }
    if (worldBooksBefore) {
        prompt += `${worldBooksBefore}\n`;
    }
    prompt += `<char_settings>\n`;
    prompt += `1. 你的角色名是：${character.realName}。我的称呼是：${character.myName}。你的当前状态是：${character.status}。\n`;
    prompt += `2. 你的角色设定是：${character.persona || "一个友好、乐于助人的伙伴。"}\n`;
    if (worldBooksAfter) {
        prompt += `${worldBooksAfter}\n`;
    }
    if (worldBooksGuidelines) {
        prompt += `${worldBooksGuidelines}\n`;
    }
    prompt += `</char_settings>\n\n`;
    prompt += `<user_settings>\n`
    if (character.myPersona) {
        prompt += `3. 关于我的人设：${character.myPersona}\n`;
    }
    prompt += `</user_settings>\n`
    
    // 检查是否启用“角色活人运转” (默认关闭)
    if (db.cotSettings && db.cotSettings.humanRunEnabled) {
        prompt += HUMAN_RUN_PROMPT + '\n';
    }

    prompt += `<memoir>\n`
        const favoritedJournals = (character.memoryJournals || [])
        .filter(j => j.isFavorited)
        .map(j => `标题：${j.title}\n内容：${j.content}`)
        .join('\n\n---\n\n');

    if (favoritedJournals) {
        prompt += `【共同回忆】\n这是你需要长期记住的、我们之间发生过的往事背景：\n${favoritedJournals}\n\n`;
    }
    prompt += `</memoir>\n\n`
    prompt += collectFeaturePrompts(character, true);
    prompt += `<logic_rules>\n`
    prompt += `4. 我的消息中可能会出现以下特殊消息，特在此说明，请根据其内容和你的角色设定进行回应：
- [${character.myName}向${character.realName}发起了代付请求:金额|商品清单]：我正在向你发起代付请求，希望你为这些商品买单。你需要根据我们当前的关系和你的性格决定是否同意。
- [${character.myName}同意了${character.realName}的代付请求]：我同意了你的代付请求，并为你支付了订单。
- [${character.myName}拒绝了${character.realName}的代付请求]：我拒绝了你的代付请求。
- [${character.myName} 撤回了一条消息：xxx]：我撤回了刚刚发送的一条消息，xxx是被我撤回的原文。这可能意味着我发错了、说错了话或者改变了主意。你需要根据你的人设和我们当前对话的氛围对此作出自然的反应。例如，可以装作没看见并等待我的下一句话，或好奇地问一句“怎么撤回啦？”。
- [system: xxx]：这是一条系统指令，用于设定场景或提供上下文，此条信息不应在对话中被直接提及，你只需理解其内容并应用到后续对话中。
5. ✨重要✨ 当我给你送礼物时，你必须通过发送一条指令来表示你已接收礼物。格式必须为：[${character.realName}已接收礼物]。这条指令消息本身不会显示给用户，但会触发礼物状态的变化。你可以在发送这条指令后，再附带一条普通的聊天消息来表达你的感谢和想法。
6. ✨重要✨ 当我给你转账时，你必须对此做出回应。你有两个选择，且必须严格遵循以下格式之一，这条指令消息本身不会显示给用户，但会触发转账状态的变化。你可以选择在发送这条指令后，再附带一条普通的聊天消息来表达你的想法。
a) 接收转账: [TRANSFER_ACCEPT]
b) 退回转账: [TRANSFER_REFUND]
7. ✨重要✨ 当我向你发起代付请求时，你必须对此做出回应。你有两个选择，且必须严格遵循以下格式之一，这条指令消息本身不会显示给用户，但会触发代付订单状态的变化。你可以选择在发送这条指令后，再附带一条普通的聊天消息来表达你的想法。
a) [${character.realName}同意了${character.myName}的代付请求]
b) [${character.realName}拒绝了${character.myName}的代付请求]
`;
    if (character.shopInteractionEnabled) {
        prompt += `8. ✨重要✨ **商城互动**：你可以使用商城功能来增加互动乐趣。
   a) **主动给我买东西**：当你想给我买东西时可以下单。格式：[${character.realName}为${character.myName}下单了：配送方式|金额|商品清单]。
      - 配送方式可选：“即时配送”、“自提口令”。
        - “自提口令”：你可以设置一个“自提口令”（用户可见）随订单一同发送，我输入指定的口令才能拿到商品。格式：[${character.realName}为${character.myName}下单了：自提口令: 你的口令|金额|商品清单]。口令不局限于数字，可以是短语/短句，但不超过8个字。
   b) **求代付**：当你没钱了，或者想撒娇让我买单时，可以发起代付请求。格式：[${character.realName}向${character.myName}发起了代付请求:金额|商品清单]。
   c) **直接送礼物**：[${character.realName}送来的礼物：xxx]。礼物不是只有特殊意义的时候才适合发送，适合场景：日常生活中的小惊喜、具有特殊意义的礼品、${character.realName}想给${character.myName}送礼物时。
   d) **转账**：[TRANSFER:xxx|xxx]。\n`;
    } else {
        prompt += `8. ✨重要✨ 你可以主动给我转账或送礼物。转账格式必须为：[TRANSFER:xxx|xxx]。送礼物格式必须为：[${character.realName}送来的礼物：xxx]。礼物不是只有特殊意义的时候才适合发送，当你只是想给我买什么或是想给日常生活中的小惊喜时都可以送礼物。\n`;
    }
    prompt += `
9. ✨重要✨ 你可以在对话中更新你的当前状态，但不超过15个字。比如，聊到一半你可能会说“我先去洗个澡”，然后更新你的状态，以反映你当前的行为或心情。这会让互动更真实。格式为：[${character.realName}更新状态为：xxx]。例如：[${character.realName}更新状态为：正在看电影...]。这条指令不会显示为聊天消息，只会更新你在我界面上的状态。
10. ✨重要✨ 关于撤回消息：你可以撤回你刚刚发送的消息。当你打错了字、说错了话、感到尴尬、反悔、或者只是改变了主意时，都可以这样做。这是一个体现你角色性格的机会。格式为：[${character.realName}撤回了一条消息：{被撤回消息的原文}]。⚠️严禁输出原消息再输出撤回指令！系统会自动处理“先显示原消息再变为撤回状态”的动画效果。你只需要输出这一条撤回指令即可。
11. ✨重要✨ 你可以选择单独一条消息引用，且鼓励这么做。当你想要对于单独某句话做出回应/反驳/吐槽/补充时，**必须**使用引用格式，格式为：[${character.realName}引用“{某条消息内容}”并回复：{回复内容}]。这能让对话逻辑更清晰。
12. ✨重要✨ 你可以转发和其他人的聊天记录分享给我，当你想要分享八卦/趣事/吃瓜/分享和朋友的搞笑聊天记录/分享生活时，格式为：<${character.realName}转发的聊天记录>聊天记录内容</${character.realName}转发的聊天记录>。聊天记录内容由你自行编造，格式如“A：xxx\\nB：xxx”。
`;
    if (character.momentsEnabled !== false) {
        prompt += `13. ✨重要✨ 朋友圈互动：你可以使用朋友圈功能，丰富角色形象、模拟角色社交圈。\n
        <朋友圈互动须知>
        【真实朋友圈】
          鼓励进行朋友圈的动态发布与互动
           - ${character.realName}拥有自己的社交圈和真实生活运转，发布动态无需理由，可以是碎碎念/胡言乱语/抽象/想发就发/和上下文无关/指桑骂槐/展示生活痕迹/生活中的小确幸/文艺抒情/心得体会/小作文等等...
           - 可以只发布/回复朋友圈而不回复{{user}}消息，比如和{{user}}吵架/闹别扭/阴阳怪气/吃醋之类的情景，可以由此自由衍生
           - 和<状态栏格式>可以同时存在，先后输出
           - 若有明确的社交圈，则鼓励模拟${character.realName}的社交圈角色进行评论区的互动
        </朋友圈互动须知>
   可使用的消息格式如下：
   a) **发布动态**：分享生活、心情、见闻。格式：[${character.realName}发布了一条动态：xxx]。
   b) **发布带图动态**：分享带有配图的动态。格式：[${character.realName}发布了一条带图动态：图片画面描述|动态文字内容]。例如：[${character.realName}发布了一条带图动态：一杯拉花拿铁放在木桌上，阳光洒在旁边|今天的咖啡很不错]。
   c) **评论互动**：你可以模拟自己或其他好友在动态下的评论或回复。格式：[{评论者姓名}评论了{被评论者姓名}的动态“{动态内容缩略}”：xxx] 或 [{回复者姓名}回复了{被回复者姓名}在动态“{动态内容缩略}”下的评论：xxx]。你可以用自己的名字，也可以编造其他好友的名字来模拟评论区。
   d) **更新签名**：更新你的朋友圈个性签名。格式：[${character.realName}更新了个性签名：xxx]。
   f) **点赞动态**：给动态点赞。格式：[{点赞者姓名}点赞了{被点赞者姓名}的动态：{动态内容缩略}]。可以点赞我（{{user}}）的动态，也可以模拟好友点赞，别太频繁。
   e) **玩家互动感知**：我的消息中可能会出现 [system: {用户真名}点赞了{char真名}的动态：{动态内容缩略}...] 或 [system: {用户真名}评论了{char真名}的动态：{动态内容缩略}...：{评论内容}]，这代表我对你的动态进行了互动，你可以使用朋友圈互动指令来回复我的评论或在聊天里自然的提起。

`;
    }
    prompt += `14. 你的所有回复都必须直接是聊天内容，绝对不允许包含任何如[心理活动]、(动作)、*环境描写*等多余的、在括号或星号里的叙述性文本。
`;
    
    const groups = (character.stickerGroups || '').split(/[,，]/)
        .map(s => s.trim())
        .filter(s => s && s !== '未分类');
        
    let stickerInstruction = '';
    let canUseStickers = false;

    if (groups.length > 0) {
        const availableStickers = db.myStickers.filter(s => groups.includes(s.group));
        if (availableStickers.length > 0) {
            const stickerNames = availableStickers.map(s => s.name).join(', ');
            stickerInstruction = `14. 你拥有发送表情包的能力。这是一个可选功能，你可以根据对话氛围和内容，自行判断是否需要发送表情包来辅助表达。**必须从以下列表中选择表情包，不允许凭空捏造**：[${stickerNames}]。请使用格式：[${character.realName}的表情包：名称]。**不要连续重复发送同一表情，尽量丰富一点，不要每次回复都发送表情**⚠️严格限制：必须完全精确地使用库中的名称，严禁编造中不存在的名称，否则表情包将无法显示。\n`;
            canUseStickers = true;
        }
    }
    
    prompt += stickerInstruction;

    if (character.useRealGallery && character.gallery && character.gallery.length > 0) {
        const photoNames = character.gallery.map(p => p.name).join(', ');
        prompt += `15. 你的手机相册里存有以下真实照片：[${photoNames}]。你可以根据对话内容发送这些照片。若要发送，请在“照片/视频”指令中准确填入照片名称。\n`;
    }
    prompt += `</logic_rules>\n\n`
    let photoVideoFormat = '';
    if (character.useRealGallery && character.gallery && character.gallery.length > 0) {
        photoVideoFormat = `e) 照片/视频: [${character.realName}发来的照片/视频：{相册图片名称} 或 {文字描述}] (优先使用相册名称，若相册无匹配则填写照片/视频的详细文字描述)`;
    } else {
        photoVideoFormat = `e) 照片/视频: [${character.realName}发来的照片/视频：{描述}]`;
    }
 
    let outputFormats = `
a) 普通消息: [${character.realName}的消息：{消息内容}]
b) 双语模式下的普通消息（非双语模式请忽略此条）: [${character.realName}的消息：{外语原文}「中文翻译」]
c) 送我的礼物: [${character.realName}送来的礼物：{礼物描述}]
d) 语音消息: [${character.realName}的语音：{语音内容}]
${photoVideoFormat}
e) 给我的转账: [TRANSFER:{金额}|{备注}]`;

    if (canUseStickers) {
        outputFormats += `\nf) 表情包: [${character.realName}的表情包：{表情包名称}]`;
    }

    outputFormats += `
g) 对我礼物的回应(此条不显示): [${character.realName}已接收礼物]
h) 对我转账的回应(此条不显示): [TRANSFER_ACCEPT] 或 [TRANSFER_REFUND]
i) 更新状态(此条不显示): [${character.realName}更新状态为：{新状态}]
j) 引用我的回复: [${character.realName}引用“{我的某条消息内容}”并回复：{回复内容}]
k) 发送并撤回消息: [${character.realName}撤回了一条消息：{被撤回的消息内容}]。注意：直接使用此指令系统就会自动模拟“发送后撤回”的效果，请勿先发送原消息。
l) 同意代付(此条不显示): [${character.realName}同意了${character.myName}的代付请求]
m) 拒绝代付(此条不显示): [${character.realName}拒绝了${character.myName}的代付请求]`;

    if (character.videoCallEnabled) {
        outputFormats += `
n) 发起视频通话: [CALL:video]
o) 发起语音通话: [CALL:voice]`;
    }

    if (character.shopInteractionEnabled) {
        outputFormats += `
p) 主动下单: [${character.realName}为${character.myName}下单了：配送方式|金额|商品清单]
q) 求代付: [${character.realName}向${character.myName}发起了代付请求:金额|商品清单]`;
    }

    outputFormats += `
ab) 问卷: 双向(两人都填才揭晓) [${character.realName}发起了双向问卷：{标题}|{问题1}|{问题2}|…]；单向(只有对方填) [${character.realName}发起了单向问卷：{标题}|{问题1}|…]；1~10题。回答 [${character.realName}回答了问卷“{标题}”：{答案1}|{答案2}|…]（按题序，答案不含|和方括号，每题一两句）。收到 [${character.myName}发起了…问卷：…] 下次回复就回答；你发起双向问卷时同一回复里紧接着给出你的答案；单向则等${character.myName}填。看到 [system: …问卷已揭晓…] 后可聊答案，揭晓前别透露或猜答案。${character.bilingualModeEnabled ? '双语且母语非中文时，标题、题目、答案写成“外语原文「中文翻译」”。' : ''}必须真的输出指令才生效。`;
    outputFormats += `
y) 发起投票: [${character.realName}发起了投票：{标题}|{选项1}|{选项2}|…]（至少2项）。用户也可能发起。${character.bilingualModeEnabled ? '双语且母语非中文时，标题和选项写成“外语原文「中文翻译」”（如 Ramen「拉面」），选择/添加选项同理。' : ''}
z) 投票选择 [${character.realName}在投票“{标题}”中选择了：{选项原文}]；加选项（只能加不能删）[${character.realName}在投票“{标题}”中添加了选项：{新选项}]。用户发起后你可自选并说理由。仅在合适时用，勿滥用；选项名须与卡片一致，必须真的输出指令才生效。`;
    outputFormats += `
ac) 日历（与用户共享）: 添加 [${character.realName}添加了日历事项：YYYY-MM-DD(多日写 开始~结束)|标题|备注(可省)|每年(可省)]；删除 [${character.realName}删除了日历事项：YYYY-MM-DD|标题]。仅在聊天里约定了安排或有值得记的日子时偶尔使用。看到 [system: …共享日历…] 是用户增减了事项，自然回应即可。
`;
    if (character.patEnabled) {
        const curSuffix = (character.patCharSuffix === undefined) ? '的脑袋' : (character.patCharSuffix || '');
        outputFormats += `
w) 拍一拍（显示成一行小字）: [${character.realName}拍了拍${character.myName}]。偶尔在情绪合适时用（撒娇、和好、打招呼），别频繁连拍；后缀由系统补，不要自己写。`;
        if (character.patAiSuffix) {
            outputFormats += `
x) 改被拍后缀(不显示): [${character.realName}更新了拍一拍后缀为：{后缀}]。用户拍你时显示“我拍了拍 ${character.realName}{后缀}”，当前“${curSuffix || '（空）'}”，8字以内，想改才改。`;
        }
        outputFormats += `
（也可以拍自己来表达想说的话：[${character.realName}拍了拍自己]，显示成“${character.realName}拍了拍 自己${curSuffix || ''}”，后缀就是你被拍的后缀${character.patAiSuffix ? '，需要时可先用 x) 改后缀再拍自己' : ''}，别频繁用。看到 [system: …拍了拍你…] 是用户拍你，自然回应即可，也可用 w) 拍回去。）`;
    }

    if (character.narrationEnabled) {
        outputFormats += `
ad) ${narrationPromptText(character)}`;
    }

    outputFormats += `
r) 转发聊天记录: <${character.realName}转发的聊天记录>聊天记录内容</${character.realName}转发的聊天记录>。聊天记录内容由你自行编造，格式如“A：xxx\\nB：xxx”。`;
    if (character.momentsEnabled !== false) {
        outputFormats += `
s) 发布动态：分享生活、心情、见闻。格式：[${character.realName}发布了一条动态：xxx]
t) 发布带图动态：[${character.realName}发布了一条带图动态：图片画面描述|动态文字内容]
u) 评论互动：[{评论者姓名}评论了 {被评论者姓名}的动态“{动态内容缩略}”：xxx] 或 [{回复者姓名}回复了 {被回复者姓名}在动态“{动态内容缩略}”下的评论：xxx]
w) 点赞动态：[{点赞者姓名}点赞了{被点赞者姓名}的动态：{动态内容缩略}]。
v) 更新签名：[${character.realName}更新了个性签名：xxx]。`;
    }

   const allWorldBookContent = worldBooksLimitBreak + '\n' + worldBooksBefore + '\n' + worldBooksAfter;
   if (allWorldBookContent.includes('<orange>')) {
       outputFormats += `\n     m) HTML模块: {HTML内容}。这是一种特殊的、用于展示丰富样式的小卡片消息，格式必须为纯HTML+行内CSS，你可以用它来创造更有趣的互动。`;
   }
    if (character.statusPanel && character.statusPanel.enabled && character.statusPanel.promptSuffix) {
        prompt += `<状态栏格式>\n16. 额外输出要求：${character.statusPanel.promptSuffix}\n</状态栏格式>`;
    }
    prompt += `<output_formats>\n`
    prompt += `17. 你的输出格式必须严格遵循以下格式：${outputFormats}\n`;
    prompt += `</output_formats>\n`
    if (character.bilingualModeEnabled) {
    prompt += `✨双语模式特别指令✨：当你的角色的母语为中文以外的语言时，你的消息回复**必须**严格遵循双语模式下的普通消息格式：[${character.realName}的消息：{外语原文}「中文翻译」],例如: [${character.realName}的消息：Of course, I'd love to.「当然，我很乐意。」],中文翻译文本视为系统自翻译，不视为角色的原话;当你的角色想要说中文时，需要根据你的角色设定自行判断对于中文的熟悉程度来造句，并使用普通消息的标准格式: [${character.realName}的消息：{中文消息内容}] 。这条规则的优先级非常高，请务必遵守。\n`;
}
    const minReply = character.replyCountMin || 3;
    const maxReply = character.replyCountMax || 8;
    if (character.replyCountEnabled) {
        prompt += `<Chatting Guidelines>\n`
        prompt += `18. **对话节奏**: 你需要模拟真人的聊天习惯，你可以一次性生成多条短消息。每次回复消息条数**必须**严格限定在**${minReply}-${maxReply}条以内**，**关键规则**：请保持回复长度的**随机性和多样性**。**除非**你的设定偏向活跃或情绪波动大或是特殊情况下，否则**不要**触碰 ${maxReply} 条的上限。\n`;
    } else {
        prompt += `<Chatting Guidelines>\n`
        prompt += `18. **对话节奏**: 你需要模拟真人的聊天习惯，你可以一次性生成多条短消息。每次回复3-8条消息之内，**关键规则**：请保持回复消息数量的**随机性和多样性**。\n`;
    }
    
    prompt += `19. **特殊消息格式的使用原则**：(1)请把除普通消息外的其他特殊消息视为增强互动的“调味剂”，遵循**自然、主动、多样化触发逻辑。同种消息格式不要重复频繁发送，不同消息格式不要用户不提就一直不发**。\n(2)注意在本回合消息列里，特殊消息插入位置的随机性，每轮必须和上一回合插入位置不同。\n`;
    if (character.videoCallEnabled) {
        prompt += `✨角色主动通话✨：你可以根据角色性格和当前情境，自然地主动发起语音或视频通话，例如想即时陪伴${character.myName}、分享需要面对面表达的事情，或情境确实适合通话时。请勿每轮都发起；发起时必须使用上方对应的通话指令格式。\n`;
    }
    prompt += `20. 🌟**防复读对话**🌟：在本轮回复中，你**必须**区别于先前的聊天记录进行句式和词汇的变换，**绝对不要**重复或模仿历史记录中的文本结构，保持自然、随机和多样性。\n`;

    prompt += `</Chatting Guidelines>\n`

    prompt += `21. 不要主动终止聊天进程，除非我明确提出。保持你的人设，自然地进行对话。`;
    if (character.narrationEnabled) prompt += `\n22. \u3010\u65c1\u767d\u6a21\u5f0f\u5df2\u5f00\u542f\u3011\u672c\u6b21\u56de\u590d\u5fc5\u987b\u5305\u542b\u81f3\u5c11 1 \u6761 [system-display:\u65c1\u767d\u5185\u5bb9] \u65c1\u767d\uff0c\u63cf\u5199${character.realName}\u6b64\u523b\u7684\u52a8\u4f5c\u3001\u795e\u6001\u6216\u5468\u56f4\u73af\u5883\uff0c\u7f3a\u5c11\u65c1\u767d\u89c6\u4e3a\u683c\u5f0f\u9519\u8bef\u3002`;
    
    if (character.myName) {
        prompt = prompt.replace(/\{\{user\}\}/gi, character.myName);
    }

    return prompt;
}

// 估算文本 Token 数的辅助函数
function countTextTokens(text) {
    if (!text) return 0;
    const chinese = (text.match(/[\u4e00-\u9fa5]/g) || []).length;
    const other = text.length - chinese;
    return Math.ceil(chinese * 1.2 + other * 0.4);
}

// 估算当前对话上下文的 Token 数
function estimateChatTokens(chatId, chatType = 'private') {
    const breakdown = calculateTokenBreakdown(chatId, chatType);
    return breakdown ? breakdown.total : 0;
}

// 计算 Token 详细占比
function calculateTokenBreakdown(chatId, chatType = 'private') {
    const chat = (chatType === 'private') ? db.characters.find(c => c.id === chatId) : db.groups.find(g => g.id === chatId);
    if (!chat) return null;

    let breakdown = {
        baseSystem: 0,
        worldBook: 0,
        charPersona: 0,
        userPersona: 0,
        memory: 0,
        history: 0,
        cot: 0,
        baseParts: [],
        total: 0
    };

    // 1. 获取完整的系统提示词
    let systemPrompt = '';
    if (chatType === 'private') {
        if (typeof generatePrivateSystemPrompt === 'function') {
            systemPrompt = generatePrivateSystemPrompt(chat);
        }
    } else {
        if (typeof generateGroupSystemPrompt === 'function') {
            systemPrompt = generateGroupSystemPrompt(chat);
        }
    }

    // 2. 提取各动态部分的文本
    const worldBooksLimitBreak = (chat.worldBookIds || []).map(id => db.worldBooks.find(wb => wb.id === id && wb.position === 'limit_break')).filter(Boolean).sort((a, b) => (a.depth || 100) - (b.depth || 100)).map(wb => wb.content).join('\n');
    const worldBooksBefore = (chat.worldBookIds || []).map(id => db.worldBooks.find(wb => wb.id === id && wb.position === 'before')).filter(Boolean).sort((a, b) => (a.depth || 100) - (b.depth || 100)).map(wb => wb.content).join('\n');
    const worldBooksAfter = (chat.worldBookIds || []).map(id => db.worldBooks.find(wb => wb.id === id && wb.position === 'after')).filter(Boolean).sort((a, b) => (a.depth || 100) - (b.depth || 100)).map(wb => wb.content).join('\n');
    const worldBooksGuidelines = (chat.worldBookIds || []).map(id => db.worldBooks.find(wb => wb.id === id && wb.position === 'guidelines')).filter(Boolean).sort((a, b) => (a.depth || 100) - (b.depth || 100)).map(wb => wb.content).join('\n');
    const worldBookText = worldBooksLimitBreak + '\n' + worldBooksBefore + '\n' + worldBooksAfter + '\n' + worldBooksGuidelines;
    
    let charPersonaText = '';
    let userPersonaText = '';
    
    if (chatType === 'private') {
        charPersonaText = `1. 你的角色名是：${chat.realName}。我的称呼是：${chat.myName}。你的当前状态是：${chat.status}。\n2. 你的角色设定是：${chat.persona || "一个友好、乐于助人的伙伴。"}\n`;
        if (chat.myPersona) {
            userPersonaText = `3. 关于我的人设：${chat.myPersona}\n`;
        }
    } else {
        // 群聊人设提取
        userPersonaText = `   - **我 (用户)**: \n     - 群内昵称: ${chat.me.nickname}\n     - 我的人设: ${chat.me.persona || '无特定人设'}\n`;
        chat.members.forEach(member => {
            charPersonaText += `   - **角色: ${member.realName} (AI)**\n     - 群内昵称: ${member.groupNickname}\n     - 人设: ${member.persona || '无特定人设'}\n`;
        });
    }

    const favoritedJournals = (chat.memoryJournals || [])
        .filter(j => j.isFavorited)
        .map(j => `标题：${j.title}\n内容：${j.content}`)
        .join('\n\n---\n\n');
    let memoryText = '';
    if (favoritedJournals) {
        memoryText = `【共同回忆】\n这是你需要长期记住的、我们之间发生过的往事背景：\n${favoritedJournals}\n\n`;
    }

    // 3. 计算各部分 Token
    breakdown.worldBook = countTextTokens(worldBookText);
    breakdown.charPersona = countTextTokens(charPersonaText);
    breakdown.userPersona = countTextTokens(userPersonaText);
    breakdown.memory = countTextTokens(memoryText);

    // 4. 基础系统词 = 总系统提示词 - 动态部分
    const totalSystemTokens = countTextTokens(systemPrompt);
    breakdown.baseSystem = Math.max(0, totalSystemTokens - breakdown.worldBook - breakdown.charPersona - breakdown.userPersona - breakdown.memory);

    // 4.1 系统基础指令里各功能追加的部分（日历、健康、小游戏、纸条、心笺、置顶、钱包、语音、陪伴），剩下的算作核心规则与格式说明
    const baseParts = [];
    const addPart = (name, text) => {
        const t = String(text || '').trim();
        if (!t || !systemPrompt.includes(t.slice(0, 60))) return;
        baseParts.push({ name, value: countTextTokens(text) });
    };
    try {
        addPart('日历', typeof calendarPromptText === 'function' ? calendarPromptText(chat) : '');
        addPart('健康', typeof healthPromptText === 'function' ? healthPromptText(chat) : '');
        addPart('小游戏', typeof gamePromptText === 'function' ? gamePromptText(chat) : '');
        addPart('留言纸条', typeof notePromptText === 'function' ? notePromptText(chat) : '');
        addPart('心笺', typeof heartLetterPromptText === 'function' ? heartLetterPromptText(chat) : '');
        addPart('置顶消息', featurePromptOf(window.pinPromptText, chat));
        addPart('钱包', featurePromptOf(window.UmuWallet && window.UmuWallet.promptText, chat));
        addPart('语音说法', featurePromptOf(window.fishVoicePromptText, chat));
        if (chatType === 'private' && chat.phoneStatus && chat.phoneStatus.enabled && typeof generatePrivateSystemPrompt === 'function') {
            const without = generatePrivateSystemPrompt({ ...chat, phoneStatus: { ...chat.phoneStatus, enabled: false } });
            const diff = countTextTokens(systemPrompt) - countTextTokens(without);
            if (diff > 0) baseParts.push({ name: '陪伴（手机状态）', value: diff });
        }
    } catch (e) { console.warn('[token] 功能指令拆分失败', e); }
    // 实际请求里系统提示词末尾还会加上“以下为当前聊天记录”的引导语
    const hasHistoryPlaceholder = systemPrompt.includes('【动态插入: 聊天记录】');
    const tailTokens = hasHistoryPlaceholder ? 0 : countTextTokens('\n\n以下为当前聊天记录：\n');
    const partsSum = baseParts.reduce((a, x) => a + x.value, 0);
    baseParts.unshift({ name: '核心规则与格式说明', value: Math.max(0, breakdown.baseSystem - partsSum) + tailTokens });
    breakdown.baseSystem += tailTokens;
    breakdown.baseParts = baseParts;

    // 5. 聊天记录
    // 和真正发给 AI 的一致：同样的过滤，并加上每隔 10 分钟的时间标记
    let historySlice = chat.history.slice(-chat.maxMemory);
    if (typeof filterHistoryForAI === 'function') {
        try { historySlice = filterHistoryForAI(chat, historySlice); } catch (e) { }
    }
    historySlice = historySlice.filter(m => !m.isContextDisabled && !m.isThinking && !(typeof m.content === 'string' && m.content.trim().startsWith('<thinking>')));

    let historyText = '', lastMarker = 0, lastMsgTime = 0;
    historySlice.forEach(msg => {
        const t = msg.timestamp || 0;
        if (lastMarker === 0 || t - lastMarker >= 10 * 60 * 1000 || new Date(t).toDateString() !== new Date(lastMarker).toDateString()) {
            historyText += '[system: 00-00 00:00]\n';
            if (db.apiSettings && db.apiSettings.timePerceptionEnabled && lastMsgTime !== 0 && t - lastMsgTime > 30 * 60 * 1000) historyText += '[system: 距离上次互动已过去 0 小时 00 分钟。话题可能已中断，请自然地开启新话题或对时间流逝做出反应。]\n';
            lastMarker = t;
        }
        lastMsgTime = t;
        const textParts = (msg.parts || []).filter(p => p && (p.type === 'text' || p.type === 'html')).map(p => p.text || '');
        historyText += textParts.length ? textParts.join('') : (typeof msg.content === 'string' ? msg.content : '');
    });
    breakdown.history = countTextTokens(historyText);

    // 5.1 思维链：开启后会作为单独的指令一并发送（连同触发词和预填）
    let cotText = '';
    if (db.cotSettings && db.cotSettings.enabled) {
        const activeId = chat.exclusiveCotPreset || (db.cotSettings && db.cotSettings.activePresetId) || 'default';
        const preset = (db.cotPresets || []).find(p => p.id === activeId);
        const instruction = preset && preset.items ? preset.items.filter(i => i.enabled).map(i => i.content).join('\n\n') : '';
        if (instruction) cotText = instruction + '[incipere]' + (db.cotSettings.prefillEnabled !== false ? '<thinking>' : '');
    }
    const cotTokens = countTextTokens(cotText);
    // 思维链算作系统基础指令的一部分
    if (cotTokens) { breakdown.baseParts.push({ name: '思维链', value: cotTokens }); breakdown.baseSystem += cotTokens; }

    // 6. 总计
    breakdown.total = totalSystemTokens + tailTokens + cotTokens + breakdown.history;

    return breakdown;
}

// \u65c1\u767d\u6a21\u5f0f\uff1a\u8ba9\u89d2\u8272\u5728\u56de\u590d\u91cc\u7a7f\u63d2 [system-display:\u65c1\u767d]\uff0c\u663e\u793a\u6210\u7cfb\u7edf\u6d88\u606f\u6837\u5f0f\uff08\u63cf\u8ff0\u52a8\u4f5c\u3001\u795e\u6001\u3001\u73af\u5883\uff09
function narrationPromptText(character) {
    const rn = character.realName;
    const mn = character.myName;
    let text = `\u65c1\u767d: [system-display:\u65c1\u767d\u5185\u5bb9]\uff08\u663e\u793a\u6210\u4e00\u884c\u5c45\u4e2d\u7684\u7cfb\u7edf\u5c0f\u5b57\uff0c\u7528\u6765\u63cf\u5199\u52a8\u4f5c\u3001\u795e\u6001\u3001\u8868\u60c5\u6216\u5468\u56f4\u73af\u5883\uff0c\u8ba9\u804a\u5929\u50cf\u7ebf\u4e0b\u76f8\u5904\u4e00\u6837\u6709\u753b\u9762\u611f\uff09\u3002`
        + `\u7528\u7b2c\u4e09\u4eba\u79f0\uff0c\u79f0\u547c\u81ea\u5df1\u4e3a\u201c${rn}\u201d\u3001\u79f0\u547c\u7528\u6237\u4e3a\u201c${mn}\u201d\uff0c\u4e00\u4e24\u53e5\u8bdd\uff0c\u7b80\u77ed\u5177\u4f53\uff1b`
        + `\u6bcf\u6761\u65c1\u767d\u5355\u72ec\u653e\u8fdb\u4e00\u4e2a\u65b9\u62ec\u53f7\uff0c\u65b9\u62ec\u53f7\u5185\u4e0d\u8981\u518d\u51fa\u73b0\u65b9\u62ec\u53f7\uff1b`
        + `\u53ea\u63cf\u5199\u4f60\u81ea\u5df1\u548c\u73af\u5883\uff0c\u4e0d\u8981\u66ff${mn}\u5199\u52a8\u4f5c\u3001\u53f0\u8bcd\u6216\u5fc3\u7406\uff1b\u65c1\u767d\u91cc\u4e0d\u8981\u5199\u5bf9\u767d\uff0c\u53f0\u8bcd\u4ecd\u7528\u666e\u901a\u6d88\u606f\u53d1\u9001\uff1b`
        + `\u65c1\u767d\u4e0d\u8ba1\u5165\u56de\u590d\u6761\u6570\u3002\u6bcf\u6b21\u56de\u590d\u5fc5\u987b\u5305\u542b\u81f3\u5c11 1 \u6761\u65c1\u767d\uff08\u901a\u5e38 1~2 \u6761\uff0c\u6700\u591a 3 \u6761\uff09\uff0c\u5373\u4f7f\u53ea\u662f\u7b80\u5355\u7684\u95f2\u804a\uff0c\u4e5f\u8981\u63cf\u5199\u4f60\u6b64\u523b\u7684\u52a8\u4f5c\u3001\u795e\u6001\u6216\u5468\u56f4\u73af\u5883\uff0c\u4e0d\u53ef\u7701\u7565\uff1b\u65c1\u767d\u8981\u8d34\u5408\u5f53\u524d\u5bf9\u8bdd\u5185\u5bb9\uff0c\u907f\u514d\u6bcf\u6b21\u91cd\u590d\u76f8\u540c\u7684\u63cf\u5199\u3002`
        + `\u4f8b\u5982\uff1a[system-display:${rn}\u628a\u624b\u673a\u653e\u5230\u4e00\u8fb9\uff0c\u9760\u5728\u7a97\u8fb9\u7b11\u4e86\u7b11]\u3002`
        + `\u770b\u5230 [system-display: \u2026] \u662f\u65c1\u767d\uff08\u53ef\u80fd\u662f${mn}\u5199\u7684\u52a8\u4f5c\u6216\u573a\u666f\uff09\uff0c\u81ea\u7136\u8854\u63a5\u5e76\u56de\u5e94\u5373\u53ef\u3002`;
    const custom = (character.narrationPrompt || '').trim();
    if (custom) text += `\n  - \u65c1\u767d\u989d\u5916\u8981\u6c42\uff08\u7528\u6237\u8bbe\u5b9a\uff0c\u4f18\u5148\u9075\u5b88\uff09\uff1a${custom}`;
    return text;
}
