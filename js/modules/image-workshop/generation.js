// --- 生图核心逻辑 ---
let currentGeneratedImage = null;
let currentGeneratedPayload = null;

function initWorkshopGeneration() {
    const generateBtn = document.getElementById('workshop-generate-btn');
    const saveCacheBtn = document.getElementById('workshop-save-cache-btn');
    const downloadBtn = document.getElementById('workshop-download-btn');
    const previewActions = document.getElementById('workshop-preview-actions');

    if (!generateBtn) return;
    
    // 保存到缓存按钮
    if (saveCacheBtn) {
        saveCacheBtn.addEventListener('click', async () => {
            if (!currentGeneratedImage || !currentGeneratedPayload) {
                showToast('没有可保存的图片');
                return;
            }
            await saveToHistory(currentGeneratedImage, currentGeneratedPayload);
            showToast('已保存到缓存');
            // 保存后隐藏保存按钮，避免重复保存
            saveCacheBtn.style.display = 'none';
        });
    }

    // 下载按钮
    if (downloadBtn) {
        downloadBtn.addEventListener('click', () => {
            if (!currentGeneratedImage) {
                showToast('没有可下载的图片');
                return;
            }
            const a = document.createElement('a');
            // 判断是 URL 还是 Base64
            if (currentGeneratedImage.startsWith('http')) {
                a.href = currentGeneratedImage;
                a.target = '_blank'; // URL 可能跨域，最好在新窗口打开
            } else {
                a.href = `data:image/png;base64,${currentGeneratedImage}`;
                a.download = `workshop_${Date.now()}.png`;
            }
            document.body.appendChild(a);
            a.click();
            document.body.removeChild(a);
        });
    }
    
    generateBtn.addEventListener('click', async () => {
        if (isGenerating) {
            showToast('正在生成中，请稍候...');
            return;
        }
        
        const settings = db.workshopSettings;
        const provider = settings.provider || 'novelai';
        
        // 从当前激活的预设中获取 URL 和 Key
        let apiUrl = '';
        let apiKey = '';
        if (settings.apiPresets && settings.apiPresets[provider] && settings.activeApiPresetId && settings.activeApiPresetId[provider]) {
            const activePreset = settings.apiPresets[provider].find(p => p.id === settings.activeApiPresetId[provider]);
            if (activePreset) {
                apiUrl = activePreset.url;
                apiKey = activePreset.key;
            }
        }
        
        // 兼容旧数据
        if (!apiUrl) apiUrl = settings[provider + 'ApiUrl'];
        if (!apiKey) apiKey = settings[provider + 'ApiKey'];
        
        const model = settings[provider + 'Model'];
        
        if (!apiUrl || !apiKey) {
            showToast('请先配置 API 地址和密钥');
            return;
        }
        
        if (!model) {
            showToast('请先选择模型');
            return;
        }
        
        // 强制从输入框获取最新值
        if (provider === 'novelai') {
            const positiveInput = document.getElementById('workshop-positive-prompt');
            const characterInput = document.getElementById('workshop-character-prompt');
            const negativeInput = document.getElementById('workshop-negative-prompt');
            const ratioRadios = document.querySelectorAll('input[name="workshop-aspect-ratio"]');
            let selectedRatio = '3:4';
            ratioRadios.forEach(r => { if (r.checked) selectedRatio = r.value; });
            
            if (positiveInput) settings.positivePrompt = positiveInput.value;
            if (characterInput) settings.characterPrompt = characterInput.value;
            if (negativeInput) settings.negativePrompt = negativeInput.value;
            settings.aspectRatio = selectedRatio;
            
            if (!settings.positivePrompt) {
                showToast('请输入正面提示词');
                return;
            }
        } else if (provider === 'gpt') {
            const testPromptInput = document.getElementById('workshop-gpt-test-prompt');
            if (testPromptInput) settings.gptTestPrompt = testPromptInput.value;
            
            if (!settings.gptTestPrompt) {
                showToast('请输入测试画面描述');
                return;
            }
            
            const ratioRadios = document.querySelectorAll('input[name="workshop-gpt-aspect-ratio"]');
            let selectedRatio = '1024x1024';
            ratioRadios.forEach(r => { if (r.checked) selectedRatio = r.value; });
            settings.gptAspectRatio = selectedRatio;
            
            const qualitySelect = document.getElementById('workshop-gpt-quality');
            if (qualitySelect) settings.gptQuality = qualitySelect.value;
            
            const styleSelect = document.getElementById('workshop-gpt-style');
            if (styleSelect) settings.gptStyle = styleSelect.value;
        }
        
        await saveData();
        
        isGenerating = true;
        const originalText = generateBtn.innerHTML;
        generateBtn.innerHTML = '⏳ 生成中...';
        generateBtn.disabled = true;
        
        try {
            const { imageData, payload } = await window.executeImageGeneration(settings);
            
            // 暂存数据并渲染图片
            currentGeneratedImage = imageData;
            currentGeneratedPayload = payload;
            renderPreviewImage(imageData);
            
            // 显示操作按钮
            if (previewActions) {
                previewActions.style.display = 'flex';
                if (saveCacheBtn) saveCacheBtn.style.display = 'block'; // 恢复保存按钮显示
            }
            
            showToast('生成成功！请选择是否保存。');
            
        } catch (error) {
            console.error('Generation error:', error);
            showToast('生成失败: ' + error.message);
        } finally {
            isGenerating = false;
            generateBtn.innerHTML = originalText;
            generateBtn.disabled = false;
        }
    });
}

// --- 统一生图调用函数 ---
window.executeImageGeneration = async function(settings, customPrompt = null) {
    const provider = settings.provider || 'novelai';
    
    // 从当前激活的预设中获取 URL 和 Key
    let apiUrl = '';
    let apiKey = '';
    let activePreset = null;
    if (settings.apiPresets && settings.apiPresets[provider] && settings.activeApiPresetId && settings.activeApiPresetId[provider]) {
        activePreset = settings.apiPresets[provider].find(p => p.id === settings.activeApiPresetId[provider]);
        if (activePreset) {
            apiUrl = activePreset.url;
            apiKey = activePreset.key;
        }
    }
    
    // 兼容旧数据
    if (!apiUrl) apiUrl = settings[provider + 'ApiUrl'];
    if (!apiKey) apiKey = settings[provider + 'ApiKey'];
    
    const model = settings[provider + 'Model'];

    if (!apiUrl || !apiKey || !model) {
        throw new Error(`未配置 ${provider.toUpperCase()} API，请先在工坊中完成设置`);
    }

    let payload;
    let response;
    let finalApiUrl = apiUrl;
    let responseFormat = activePreset?.responseFormat || 'auto';
    let nonStreamRetryUrl = null;

    if (provider === 'gpt') {
        if (finalApiUrl.endsWith('/')) {
            finalApiUrl = finalApiUrl.slice(0, -1);
        }
        if (!finalApiUrl.endsWith('/v1/images/generations')) {
            if (!finalApiUrl.endsWith('/v1')) {
                finalApiUrl += '/v1/images/generations';
            } else {
                finalApiUrl += '/images/generations';
            }
        }
        
        // --- 参考图锁脸：有角色参考图 + gpt-image 系列模型 + 已开启时，走 images/edits；任何失败都退回文字模式 ---
        const rawGptPrompt = customPrompt || settings.gptTestPrompt;
        const composed = composeGPTPrompt(settings, rawGptPrompt);
        if (settings.gptFaceLock && composed.refs.length && isGptImageModel(model) && !window.__umuGptEditsBroken) {
            try {
                const editsRes = await requestGPTEdits(settings, composed, apiUrl, apiKey, model);
                if (editsRes.ok) {
                    const editImage = await window.parseImageResponse(editsRes, responseFormat);
                    return { imageData: editImage, payload: { model, prompt: composed.editsPrompt, size: mapGPTEditSize(settings.gptAspectRatio), references: composed.refs.map(r => r.name), via: 'images/edits' } };
                }
                const errText = await editsRes.text().catch(() => '');
                console.warn('【生图】参考图模式失败，已退回文字模式:', editsRes.status, errText);
                if ([404, 405, 501].includes(editsRes.status)) window.__umuGptEditsBroken = true;   // 中转没有这个接口，本次使用期间不再尝试
                if (typeof showToast === 'function') showToast(`参考图模式不可用（${editsRes.status}），已改用文字设定卡生成`);
            } catch (e) {
                console.warn('【生图】参考图模式出错，已退回文字模式:', e);
                if (typeof showToast === 'function') showToast('参考图模式出错，已改用文字设定卡生成');
            }
        }

        payload = await buildGPTPayload(settings, rawGptPrompt);
        console.log('【统一生图】发送给 GPT 的完整 Payload:', JSON.stringify(payload, null, 2));
        
        response = await fetch(finalApiUrl, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'Authorization': `Bearer ${apiKey}`
            },
            body: JSON.stringify(payload)
        });
    } else if (provider === 'novelai') {
        const protocol = activePreset?.protocol || 'novelai';
        const novelaiPayload = await buildNovelAIPayload(settings, customPrompt);
        payload = protocol === 'openai'
            ? buildNovelAIOpenAICompatiblePayload(novelaiPayload)
            : novelaiPayload;
        console.log('【统一生图】发送给 NovelAI 的最终提示词:', novelaiPayload.input);
        console.log(`【统一生图】接口协议: ${protocol}，完整 Payload:`, JSON.stringify(payload, null, 2));

        let nativeJsonUrl = null;   // 命中时走「NovelAI Native JSON」中转接口（如 /v1/nai/generate-image）
        let canFallbackToNative = false;
        if (protocol === 'novelai') {
            nativeJsonUrl = resolveNovelAINativeJsonUrl(apiUrl);
            if (nativeJsonUrl) {
                // 用户填的就是中转站的原生 JSON 端点：原样使用，不再拼 /ai/generate-image-stream
                finalApiUrl = nativeJsonUrl;
                responseFormat = 'json';
            } else {
                const baseUrl = apiUrl.replace(/\/ai\/generate-image-stream$/, '').replace(/\/ai\/generate-image$/, '').replace(/\/$/, '');
                const useNonStream = responseFormat === 'binary'
                    || (responseFormat === 'auto' && /\/ai\/generate-image\/?$/.test(apiUrl));
                if (useNonStream) {
                    finalApiUrl = `${baseUrl}/ai/generate-image`;
                    responseFormat = 'binary';
                } else {
                    finalApiUrl = `${baseUrl}/ai/generate-image-stream`;
                    responseFormat = 'sse';
                }
                // 非官方站、且用户没有手动指定传输模式时：官方路径不存在（404/405）就改试原生 JSON 端点
                if (responseFormat === 'sse' && (activePreset?.responseFormat || 'auto') === 'auto') {
                    nonStreamRetryUrl = `${baseUrl}/ai/generate-image`;   // 流式回空内容时改试非流式
                }
                canFallbackToNative = (activePreset?.responseFormat || 'auto') === 'auto'
                    && !/(^|\.)novelai\.net(\/|$)/i.test(baseUrl.replace(/^https?:\/\//i, ''));
            }
        } else if (protocol === 'openai') {
            finalApiUrl = normalizeOpenAIImageUrl(apiUrl);
            responseFormat = 'json';
        } else {
            // 自定义直连：完整 URL 原样使用。
            finalApiUrl = apiUrl;
        }

        const buildHeaders = (format) => {
            const h = {
                'Authorization': `Bearer ${apiKey}`,
                'Content-Type': 'application/json'
            };
            if (format === 'sse') {
                h['Accept'] = 'text/event-stream';
            } else if (format === 'binary') {
                h['Accept'] = 'application/x-zip-compressed';
            } else if (format === 'json') {
                h['Accept'] = 'application/json';
            }
            return h;
        };

        response = await fetch(finalApiUrl, {
            method: 'POST',
            headers: buildHeaders(responseFormat),
            body: JSON.stringify(payload)
        });

        if (canFallbackToNative && (response.status === 404 || response.status === 405)) {
            const fallbackUrl = buildNativeJsonFallbackUrl(apiUrl);
            console.warn(`【统一生图】${finalApiUrl} 返回 ${response.status}，改试 NovelAI Native JSON 接口: ${fallbackUrl}`);
            finalApiUrl = fallbackUrl;
            responseFormat = 'json';
            response = await fetch(finalApiUrl, {
                method: 'POST',
                headers: buildHeaders(responseFormat),
                body: JSON.stringify(payload)
            });
        }
    }

    if (!response.ok) {
        const errorText = await response.text().catch(() => '');
        throw new Error(`生图 API 请求失败 (${response.status}): ${summarizeImageApiError(errorText) || response.statusText || '服务商未返回错误内容'}`);
    }

    let imageData = '';
    if (typeof window.parseImageResponse === 'function') {
        try {
            imageData = await window.parseImageResponse(response, responseFormat);
        } catch (e) {
            if (!(e && e.isEmptyBody && nonStreamRetryUrl)) throw e;
            // 串流端点 200 却没有任何内容：很多中转站只有非流式端点真正出图，自动改试一次
            console.warn(`【统一生图】流式端点返回空内容，改试非流式端点: ${nonStreamRetryUrl}`);
            const retryRes = await fetch(nonStreamRetryUrl, {
                method: 'POST',
                headers: { 'Authorization': `Bearer ${apiKey}`, 'Content-Type': 'application/json', 'Accept': 'application/x-zip-compressed' },
                body: JSON.stringify(payload)
            });
            if (!retryRes.ok) {
                const retryText = await retryRes.text().catch(() => '');
                throw new Error(`生图 API 请求失败 (${retryRes.status}): ${summarizeImageApiError(retryText) || retryRes.statusText || '服务商未返回错误内容'}`);
            }
            imageData = await window.parseImageResponse(retryRes, 'binary');
        }
    } else {
        throw new Error("未找到图片解析函数");
    }

    return { imageData, payload };
};

// --- 全局图片响应解析函数 ---
window.parseImageResponse = async function(response, expectedFormat = 'auto') {
    const contentType = response.headers.get('content-type') || '';
    console.log('Response Content-Type:', contentType);
    let imageData = '';
    
    // 处理 Server-Sent Events (SSE) 流式响应
    // 服务商明明回了 JSON / ZIP / 图片（Content-Type 不是 event-stream）时，不能硬当 SSE 读，交给下面的嗅探分支。
    const isEventStream = contentType.includes('text/event-stream');
    const looksLikeNonSse = !isEventStream && /application\/(json|zip|x-zip-compressed|octet-stream)|^image\//i.test(contentType);
    if (isEventStream || (expectedFormat === 'sse' && !looksLikeNonSse)) {
        const reader = response.body.getReader();
        const decoder = new TextDecoder('utf-8');
        let buffer = '';
        let fullText = '';
        let finished = false;

        // 处理一行 SSE；拿到图片返回 true
        const handleSseLine = (rawLine) => {
            const line = rawLine.replace(/\r$/, '');
            if (!line.startsWith('data:')) return false;
            const dataStr = line.substring(5).trim();
            if (!dataStr || dataStr === '[DONE]') return false;
            let dataObj;
            try {
                dataObj = JSON.parse(dataStr);
            } catch (e) {
                return false; // 不完整或非 JSON 的行：忽略
            }
            // 如果返回了错误信息
            if (dataObj && (dataObj.event_type === 'error' || dataObj.code || dataObj.error)) {
                const msg = (dataObj.error && (dataObj.error.message || dataObj.error)) || dataObj.message || JSON.stringify(dataObj);
                throw new Error(`NovelAI 错误: ${typeof msg === 'string' ? msg : JSON.stringify(msg)}`);
            }
            // 忽略中间过程图
            if (dataObj && dataObj.event_type === 'intermediate') return false;
            const found = extractImageFromApiObject(dataObj);
            if (found) {
                imageData = found;
                return true;
            }
            return false;
        };

        while (!finished) {
            const { value, done: readerDone } = await reader.read();
            if (value) {
                const chunk = decoder.decode(value, { stream: !readerDone });
                fullText += chunk;
                buffer += chunk;
                const lines = buffer.split('\n');
                buffer = lines.pop(); // 保留最后一行可能不完整的
                for (const line of lines) {
                    if (handleSseLine(line)) { finished = true; break; }
                }
            }
            if (readerDone) {
                // 流结束：最后一段数据可能没有换行结尾，必须再处理一次
                const tail = decoder.decode();
                if (tail) { fullText += tail; buffer += tail; }
                if (!imageData && buffer) {
                    for (const line of buffer.split('\n')) {
                        if (handleSseLine(line)) break;
                    }
                }
                break;
            }
        }
        if (finished) { try { reader.cancel(); } catch (e) {} }

        // 兜底：整段内容其实是一个普通 JSON（服务商没按 SSE 回）
        if (!imageData && fullText.trim()) {
            try {
                const whole = JSON.parse(fullText.trim());
                const apiErr = getApiErrorMessage(whole);
                if (apiErr) throw new Error(`API 错误: ${apiErr}`);
                imageData = extractImageFromApiObject(whole) || '';
            } catch (e) {
                if (e.message.startsWith('API 错误')) throw e;
                // 不是 JSON，继续往下走
            }
            if (!imageData) {
                throw new Error('未在流式响应中找到图片数据，服务商返回: ' + summarizeImageApiError(fullText));
            }
        }
    } else {
        // 非流式响应：读取为 ArrayBuffer 进行智能嗅探
        const arrayBuffer = await response.arrayBuffer();
        const bytes = new Uint8Array(arrayBuffer);
        
        if (bytes.length === 0) {
            throw new Error('API 返回了空数据');
        }
        
        // 嗅探魔数 (Magic Numbers)
        const isZip = bytes[0] === 0x50 && bytes[1] === 0x4B && bytes[2] === 0x03 && bytes[3] === 0x04;
        const isPng = bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4E && bytes[3] === 0x47;
        const isJpg = bytes[0] === 0xFF && bytes[1] === 0xD8 && bytes[2] === 0xFF;
        const isWebp = bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46;
        const isJson = bytes[0] === 0x7B || bytes[0] === 0x5B; // '{' or '['
        
        if (isZip) {
            console.log('Detected ZIP file, attempting standard parsing...');
            try {
                const view = new DataView(arrayBuffer);
                let eocdOffset = -1;
                
                // 从末尾向前搜索 EOCD (0x06054b50)
                for (let i = bytes.length - 22; i >= 0; i--) {
                    if (view.getUint32(i, true) === 0x06054b50) {
                        eocdOffset = i;
                        break;
                    }
                }
                
                if (eocdOffset === -1) throw new Error("未找到 ZIP EOCD 标记");
                
                // 读取 Central Directory 信息
                const entryCount = view.getUint16(eocdOffset + 10, true);
                const cdOffset = view.getUint32(eocdOffset + 16, true);
                const unzipEntry = async (compressedData, compMethod) => {
                    if (compMethod === 0) return compressedData;
                    if (compMethod !== 8) return null;

                    const ds = new DecompressionStream('deflate-raw');
                    const stream = new Blob([compressedData]).stream().pipeThrough(ds);
                    return new Uint8Array(await new Response(stream).arrayBuffer());
                };
                const detectImageMime = (data) => {
                    if (data[0] === 0x89 && data[1] === 0x50 && data[2] === 0x4E && data[3] === 0x47) return 'image/png';
                    if (data[0] === 0xFF && data[1] === 0xD8 && data[2] === 0xFF) return 'image/jpeg';
                    if (data[0] === 0x52 && data[1] === 0x49 && data[2] === 0x46 && data[3] === 0x46
                        && data[8] === 0x57 && data[9] === 0x45 && data[10] === 0x42 && data[11] === 0x50) return 'image/webp';
                    return null;
                };

                let cursor = cdOffset;
                let imageBytes = null;
                let mimeType = null;
                for (let entryIndex = 0; entryIndex < entryCount; entryIndex++) {
                    if (cursor + 46 > bytes.length || view.getUint32(cursor, true) !== 0x02014b50) {
                        throw new Error(`无效的 Central Directory 条目: ${entryIndex}`);
                    }

                    const compMethod = view.getUint16(cursor + 10, true);
                    const compSize = view.getUint32(cursor + 20, true);
                    const nameLen = view.getUint16(cursor + 28, true);
                    const extraLen = view.getUint16(cursor + 30, true);
                    const commentLen = view.getUint16(cursor + 32, true);
                    const lfhOffset = view.getUint32(cursor + 42, true);
                    const fileName = new TextDecoder('utf-8').decode(bytes.slice(cursor + 46, cursor + 46 + nameLen));
                    cursor += 46 + nameLen + extraLen + commentLen;

                    if (fileName.endsWith('/')) continue;
                    if (lfhOffset + 30 > bytes.length || view.getUint32(lfhOffset, true) !== 0x04034b50) continue;

                    const localNameLen = view.getUint16(lfhOffset + 26, true);
                    const localExtraLen = view.getUint16(lfhOffset + 28, true);
                    const dataOffset = lfhOffset + 30 + localNameLen + localExtraLen;
                    if (dataOffset + compSize > bytes.length) continue;

                    const candidate = await unzipEntry(bytes.slice(dataOffset, dataOffset + compSize), compMethod);
                    const candidateMime = candidate && detectImageMime(candidate);
                    if (candidateMime) {
                        imageBytes = candidate;
                        mimeType = candidateMime;
                        break;
                    }
                }

                if (!imageBytes || !mimeType) throw new Error('ZIP 中未找到 PNG、JPEG 或 WebP 图片');
                const blob = new Blob([imageBytes], { type: mimeType });
                imageData = await new Promise((resolve, reject) => {
                    const reader = new FileReader();
                    reader.onloadend = () => resolve(reader.result.split(',')[1]);
                    reader.onerror = reject;
                    reader.readAsDataURL(blob);
                });
            } catch (e) {
                console.error('ZIP parsing failed:', e);
                throw new Error('从 ZIP 提取图片失败: ' + e.message);
            }
        } else if (isPng || isJpg || isWebp) {
            console.log('Detected raw image stream');
            let mimeType = isPng ? 'image/png' : (isJpg ? 'image/jpeg' : 'image/webp');
            const blob = new Blob([bytes], { type: mimeType });
            imageData = await new Promise((resolve, reject) => {
                const reader = new FileReader();
                reader.onloadend = () => resolve(reader.result.split(',')[1]);
                reader.onerror = reject;
                reader.readAsDataURL(blob);
            });
        } else if (isJson || contentType.includes('application/json')) {
            console.log('Detected JSON response');
            const text = new TextDecoder('utf-8').decode(bytes);
            const data = JSON.parse(text);
            
            // 先看服务商是不是用 200 + JSON 回了错误
            const apiErr = getApiErrorMessage(data);
            const preferred = extractImageFromApiObject(data);
            if (!preferred && apiErr) {
                throw new Error(`API 错误: ${apiErr}`);
            }

            // 递归查找图片（hinted：当前字段名属于常见图片字段，长 Base64 字符串直接接受）
            const findImageInJson = (obj, hinted = false) => {
                if (typeof obj === 'string') {
                    if (/^data:image\/(png|jpeg|jpg|webp);base64,/i.test(obj)) return obj.slice(obj.indexOf(',') + 1);
                    if (obj.startsWith('iVBORw0KGgo') || obj.startsWith('/9j/') || obj.startsWith('UklGR')) return obj;
                    if (obj.startsWith('http://') || obj.startsWith('https://')) return obj;
                    if (hinted && obj.length > 200 && /^[A-Za-z0-9+/=\s_-]+$/.test(obj)) return obj.replace(/\s+/g, '');
                }
                if (Array.isArray(obj)) {
                    for (const item of obj) {
                        const res = findImageInJson(item, hinted);
                        if (res) return res;
                    }
                } else if (typeof obj === 'object' && obj !== null) {
                    // 优先匹配常见字段名
                    const keys = ['b64_json', 'image', 'url', 'image_url', 'b64', 'base64', 'images', 'data'];
                    for (const k of keys) {
                        if (obj[k]) {
                            const res = findImageInJson(obj[k], k !== 'data');
                            if (res) return res;
                        }
                    }
                    // 兜底遍历所有字段
                    for (const key in obj) {
                        const res = findImageInJson(obj[key]);
                        if (res) return res;
                    }
                }
                return null;
            };
            
            imageData = preferred || findImageInJson(data);
            if (!imageData) {
                throw new Error('未在 JSON 响应中找到图片数据，服务商返回: ' + summarizeImageApiError(text));
            }
        } else {
            // 兜底：尝试作为文本读取，看是否是错误信息
            const text = new TextDecoder('utf-8').decode(bytes);
            if (text.length < 1000) {
                throw new Error('未知的响应格式: ' + text);
            } else {
                throw new Error('未知的响应格式，且无法解析为图片');
            }
        }
    }
    
    if (!imageData) {
        const emptyErr = new Error(`获取图片数据失败：服务商返回了空内容 (HTTP ${response.status}, Content-Type: ${contentType || '无'}, 地址: ${response.url || '未知'})。请确认 API 地址、密钥与模型名称是否正确`);
        emptyErr.isEmptyBody = true;
        throw emptyErr;
    }
    
    return imageData;
};

// --- 生图 API 兼容层辅助函数 ---

// 用户填的就是「NovelAI Native JSON」中转端点（如 https://nai.rinko.ai/v1/nai/generate-image）时返回完整 URL，否则返回 null。
// 只接受明确带 /nai 路径的地址，不会改动官方 NovelAI 或其他中转站的 Base URL。
function resolveNovelAINativeJsonUrl(apiUrl) {
    const clean = String(apiUrl || '').trim().replace(/[?#].*$/, '').replace(/\/+$/, '');
    if (/\/nai\/generate-image$/i.test(clean)) return clean;
    if (/\/v1\/nai$/i.test(clean)) return `${clean}/generate-image`;
    return null;
}

// 官方路径 404/405 时的备用地址：Base + /v1/nai/generate-image（Base 已以 /v1 结尾则不重复）
function buildNativeJsonFallbackUrl(apiUrl) {
    let base = String(apiUrl || '').trim().replace(/[?#].*$/, '')
        .replace(/\/ai\/generate-image-stream\/?$/, '').replace(/\/ai\/generate-image\/?$/, '')
        .replace(/\/+$/, '');
    if (/\/v1$/i.test(base)) base = base.slice(0, -3);
    return `${base}/v1/nai/generate-image`;
}

// 从各种服务商 JSON 对象中取出第一张图片（Base64 / data URL / 图片 URL）。
// 支持：b64、image、images[]（字符串或对象）、data[].b64_json / url / b64 / image。
function extractImageFromApiObject(obj) {
    if (!obj) return '';
    const normalize = (v) => {
        if (typeof v !== 'string' || !v) return '';
        if (/^data:image\/[a-z+]+;base64,/i.test(v)) return v.slice(v.indexOf(',') + 1);
        if (/^https?:\/\//i.test(v)) return v;
        const t = v.replace(/\s+/g, '');
        return t.length >= 16 && /^[A-Za-z0-9+/=_-]+$/.test(t) ? t : '';
    };
    const fromItem = (item) => {
        if (typeof item === 'string') return normalize(item);
        if (item && typeof item === 'object') {
            for (const k of ['b64_json', 'b64', 'base64', 'image', 'url', 'image_url']) {
                const r = normalize(item[k]);
                if (r) return r;
            }
        }
        return '';
    };
    if (typeof obj === 'string') return normalize(obj);
    if (Array.isArray(obj)) {
        for (const it of obj) { const r = fromItem(it); if (r) return r; }
        return '';
    }
    for (const k of ['b64_json', 'b64', 'base64', 'image', 'image_url']) {
        const r = normalize(obj[k]);
        if (r) return r;
    }
    for (const k of ['images', 'data', 'output', 'results']) {
        if (Array.isArray(obj[k])) {
            for (const it of obj[k]) { const r = fromItem(it); if (r) return r; }
        } else if (obj[k] && typeof obj[k] === 'object') {
            const r = extractImageFromApiObject(obj[k]);
            if (r) return r;
        }
    }
    return '';
}

// 取出服务商回传的错误信息（{error:{message}} / {error:"..."} / {message,code} / {detail}）
function getApiErrorMessage(obj) {
    if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return '';
    if (obj.error) {
        if (typeof obj.error === 'string') return obj.error;
        if (obj.error.message) return String(obj.error.message);
        return JSON.stringify(obj.error);
    }
    if (obj.success === false || obj.status === 'error' || obj.code) {
        return String(obj.message || obj.msg || obj.detail || JSON.stringify(obj));
    }
    if (obj.detail && !obj.images && !obj.data) {
        return typeof obj.detail === 'string' ? obj.detail : JSON.stringify(obj.detail);
    }
    return '';
}

// 把服务商回传的错误内容整理成可读文字：优先取 JSON 里的 message，过长则截断。
function summarizeImageApiError(text) {
    let t = String(text || '').trim();
    if (!t) return '';
    try {
        const msg = getApiErrorMessage(JSON.parse(t));
        if (msg) t = msg;
    } catch (e) { /* 不是 JSON，用原文 */ }
    return t.length > 500 ? t.slice(0, 500) + '…' : t;
}

function normalizeOpenAIImageUrl(apiUrl) {
    let url = apiUrl.replace(/\/$/, '');
    if (url.endsWith('/v1/images/generations')) return url;
    if (url.endsWith('/images/generations')) return url;
    if (url.endsWith('/v1')) return `${url}/images/generations`;
    return `${url}/v1/images/generations`;
}

function buildNovelAIOpenAICompatiblePayload(novelaiPayload) {
    const width = novelaiPayload.parameters?.width || 1024;
    const height = novelaiPayload.parameters?.height || 1024;
    return {
        model: novelaiPayload.model,
        prompt: novelaiPayload.input,
        n: 1,
        size: `${width}x${height}`,
        response_format: 'b64_json'
    };
}

// --- GPT 角色锁脸：设定卡 + 参考图 ---
function isGptImageModel(model) {
    return /gpt-image|chatgpt-image/i.test(String(model || ''));
}
function escapeRegExpGpt(str) {
    return String(str).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

// 标签替换 + 角色变量替换，同时收集「设定卡」和「参考图」。
// 只处理提示词里真的出现了 {{角色名}} 的角色：没出场的角色不会带进画面。
function composeGPTPrompt(settings, rawPrompt) {
    let finalPrompt = rawPrompt || '';
    const stylePrompts = [];

    if (settings.gptTags && settings.gptTags.length > 0) {
        settings.gptTags.forEach(tag => {
            if (tag.enabled !== false && tag.name && tag.prompt && finalPrompt.includes(tag.name)) {
                finalPrompt = finalPrompt.replace(new RegExp(escapeRegExpGpt(tag.name), 'g'), '');
                stylePrompts.push(tag.prompt);
            }
        });
    }

    const sheet = [];   // 文字设定卡
    const refs = [];    // 参考图 [{ name, dataUrl }]
    (settings.boundCharacters || []).forEach(boundChar => {
        const char = db.characters.find(c => c.id === boundChar.charId);
        if (!char || !char.realName) return;
        const token = `{{${char.realName}}}`;
        if (!finalPrompt.includes(token)) return;
        const re = new RegExp(escapeRegExpGpt(token), 'g');
        const card = (boundChar.gptCard || '').trim();
        const legacy = (boundChar.prompt || '').trim();
        if (card) {
            finalPrompt = finalPrompt.replace(re, char.realName);
            sheet.push(`- ${char.realName}: ${card}`);
        } else if (legacy) {
            finalPrompt = finalPrompt.replace(re, legacy);       // 沿用旧行为：直接替换成跑图词
        } else {
            finalPrompt = finalPrompt.replace(re, char.realName);
        }
        if (boundChar.refImage) refs.push({ name: char.realName, dataUrl: boundChar.refImage });
    });

    finalPrompt = finalPrompt.replace(/,\s*,/g, ',').trim();
    if (finalPrompt.startsWith(',')) finalPrompt = finalPrompt.substring(1).trim();
    if (stylePrompts.length > 0) finalPrompt = `${stylePrompts.join(', ')}, ${finalPrompt}`;

    const sheetText = sheet.length
        ? `Character design sheet (every character must keep exactly the same face, hairstyle, hair color, eye color, build and distinguishing marks in every image):\n${sheet.join('\n')}\n\n`
        : '';
    const textPrompt = sheet.length ? `${sheetText}Scene: ${finalPrompt}` : finalPrompt;   // 没写设定卡时与旧版完全一致

    const editsPrompt = refs.length
        ? `Reference images: ${refs.map((r, i) => `image ${i + 1} = ${r.name}`).join('; ')}.\n`
          + `Draw a NEW illustration. Keep each referenced character's face, facial structure, eye shape and color, hairstyle and hair color identical to their reference image. `
          + `Do not copy the reference's pose, expression, clothing or background unless the scene describes them.\n\n${sheetText}Scene: ${finalPrompt}`
        : textPrompt;

    return { scene: finalPrompt, textPrompt, editsPrompt, refs };
}

// --- images/edits（参考图）---
function normalizeOpenAIEditsUrl(apiUrl) {
    let url = String(apiUrl || '').replace(/\/$/, '');
    if (url.endsWith('/images/edits')) return url;
    if (url.endsWith('/images/generations')) return url.replace(/\/images\/generations$/, '/images/edits');
    if (url.endsWith('/v1')) return `${url}/images/edits`;
    return `${url}/v1/images/edits`;
}
function mapGPTEditSize(sizeStr) {
    const m = /^(\d+)x(\d+)$/.exec(String(sizeStr || ''));
    if (!m) return '1024x1024';
    const w = +m[1], h = +m[2];
    if (w > h) return '1536x1024';
    if (w < h) return '1024x1536';
    return '1024x1024';
}
function mapGPTEditQuality(q) {
    if (q === 'hd') return 'high';
    if (q === 'standard') return 'medium';
    return ['low', 'medium', 'high', 'auto'].includes(q) ? q : '';
}
function dataUrlToBlobGpt(dataUrl) {
    const m = /^data:([^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl || '');
    if (!m) throw new Error('参考图格式不正确');
    const mime = m[1] || 'image/jpeg';
    const bin = m[2] ? atob(m[3]) : decodeURIComponent(m[3]);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new Blob([bytes], { type: mime });
}
async function requestGPTEdits(settings, composed, apiUrl, apiKey, model) {
    const url = normalizeOpenAIEditsUrl(apiUrl);
    const build = (withFidelity) => {
        const fd = new FormData();
        fd.append('model', model);
        fd.append('prompt', composed.editsPrompt);
        fd.append('n', '1');
        fd.append('size', mapGPTEditSize(settings.gptAspectRatio));
        const q = mapGPTEditQuality(settings.gptQuality);
        if (q) fd.append('quality', q);
        if (withFidelity) fd.append('input_fidelity', 'high');   // 尽量保留参考图里的脸部细节
        const field = composed.refs.length > 1 ? 'image[]' : 'image';
        composed.refs.forEach((r, i) => {
            const blob = dataUrlToBlobGpt(r.dataUrl);
            const ext = (blob.type.split('/')[1] || 'jpg').replace('jpeg', 'jpg');
            fd.append(field, blob, `ref${i + 1}.${ext}`);
        });
        return fd;
    };
    const send = (fd) => fetch(url, { method: 'POST', headers: { 'Authorization': `Bearer ${apiKey}` }, body: fd });   // 不手动设 Content-Type，让浏览器带 boundary
    const tryFidelity = !/mini/i.test(model);
    let resp = await send(build(tryFidelity));
    if (tryFidelity && resp.status === 400) {                                   // 有些模型/中转不认 input_fidelity，去掉再试一次
        const t = await resp.clone().text().catch(() => '');
        if (/fidelity|unknown|unsupported|unrecognized|invalid/i.test(t)) resp = await send(build(false));
    }
    return resp;
}

// --- GPT Payload 构建与标签替换 ---
async function buildGPTPayload(settings, rawPrompt) {
    const composed = composeGPTPrompt(settings, rawPrompt);
    const payload = {
        model: settings.gptModel || "dall-e-3",
        prompt: composed.textPrompt,
        n: 1,
        size: settings.gptAspectRatio || "1024x1024",
        response_format: "b64_json" // 强制要求返回 base64
    };

    // DALL-E 3 专属参数
    if (payload.model === "dall-e-3") {
        if (settings.gptQuality) payload.quality = settings.gptQuality;
        if (settings.gptStyle) payload.style = settings.gptStyle;
    }

    return payload;
}

// 注意：函数前面加上了 async 关键字
async function buildNovelAIPayload(settings, customCharacterPrompt = null) {
    const builtinParams = {
        steps: 28,
        scale: 5.0, 
        sampler: "k_euler",
        seed: Math.floor(Math.random() * 4294967296) 
    };
    
    const qualityTags = "best quality, very aesthetic, absurdres";
    const negativeQualityTags = "lowres, (bad), text, error, missing, extra, fewer, cropped, jpeg artifacts, worst quality, bad quality, watermark, displeasing, unfinished, chromatic aberration, scan, scan artifacts";
    
    let finalPositive = '';
    if (settings.positivePrompt) finalPositive += `${settings.positivePrompt}, `;
    
    const charPrompt = customCharacterPrompt !== null ? customCharacterPrompt : settings.characterPrompt;
    if (charPrompt) finalPositive += `${charPrompt}, `;
    
    finalPositive += qualityTags;

    const finalNegative = `${settings.negativePrompt ? settings.negativePrompt + ', ' : ''}${negativeQualityTags}`;

    let width = 832;
    let height = 1216;
    if (settings.aspectRatio === '1:1') {
        width = 1024;
        height = 1024;
    } else if (settings.aspectRatio === '4:3') {
        // 横图：与 3:4（832×1216）对应的 NovelAI 标准横向尺寸
        width = 1216;
        height = 832;
    }

    const payload = {
        input: finalPositive, 
        model: settings.novelaiModel,
        action: "generate",
        parameters: {
            width: width,
            height: height,
            negative_prompt: finalNegative, 
            ...builtinParams
        }
    };

    // --- 变量替换逻辑 ---
    if (settings.boundCharacters && settings.boundCharacters.length > 0) {
        settings.boundCharacters.forEach(boundChar => {
            const char = db.characters.find(c => c.id === boundChar.charId);
            if (char && boundChar.prompt) {
                // 匹配 {{角色真名}}
                const regex = new RegExp(`\\{\\{${char.realName}\\}\\}`, 'g');
                finalPositive = finalPositive.replace(regex, boundChar.prompt);
            }
        });
    }

    // V4 / V4.5 / V5 都要用 v4_prompt 结构（缺了会直接报 500）
    const isNaiV5 = /nai-diffusion-5/.test(settings.novelaiModel || '');
    if (settings.novelaiModel && (settings.novelaiModel.includes('diffusion-4') || isNaiV5)) {
        payload.parameters.params_version = isNaiV5 ? 4 : 3;
        payload.parameters.v4_prompt = {
            caption: {
                base_caption: finalPositive,
                char_captions: []
            },
            use_coords: false,
            use_order: true
        };
        payload.parameters.v4_negative_prompt = {
            caption: {
                base_caption: finalNegative,
                char_captions: []
            }
        };
    }
    
    // --- 核心修复：处理 Vibe 数据 (多图支持) ---
    // V5 目前不支持 Vibe Transfer，带上会被拒绝，所以直接跳过
    if (isNaiV5 && settings.vibe && settings.vibe.enabled) {
        console.warn('【生图】NovelAI V5 不支持 Vibe，已忽略氛围图');
    } else if (settings.vibe && settings.vibe.enabled && settings.vibe.activeImageId) {
        const activeLibItem = (settings.vibeLibrary || []).find(l => l.id === settings.vibe.activeImageId);
        if (activeLibItem) {
            const refImages = [];
            const refInfoExtracted = [];
            const refStrength = [];

            if (activeLibItem.type === 'group' && activeLibItem.images && activeLibItem.images.length > 0) {
                // 处理预设组
                for (const img of activeLibItem.images) {
                    if (img.encoding) {
                        refImages.push(img.encoding);
                        refInfoExtracted.push(img.infoExtracted !== undefined ? img.infoExtracted : 1.0);
                        refStrength.push(img.refStrength !== undefined ? img.refStrength : 0.6);
                    }
                }
            } else {
                // 处理单图
                if (activeLibItem.encoding) {
                    refImages.push(activeLibItem.encoding);
                    refInfoExtracted.push(settings.vibe.infoExtracted !== undefined ? settings.vibe.infoExtracted : 1.0);
                    refStrength.push(settings.vibe.refStrength !== undefined ? settings.vibe.refStrength : 0.6);
                } else if (activeLibItem.base64) {
                    let b64 = activeLibItem.base64;
                    if (b64.includes(',')) {
                        b64 = b64.split(',')[1];
                    }
                    
                    if (b64.startsWith('/9j/')) {
                        b64 = await new Promise((resolve) => {
                            const img = new Image();
                            img.onload = () => {
                                const canvas = document.createElement('canvas');
                                canvas.width = img.width;
                                canvas.height = img.height;
                                const ctx = canvas.getContext('2d');
                                ctx.drawImage(img, 0, 0);
                                resolve(canvas.toDataURL('image/png').split(',')[1]);
                            };
                            img.src = 'data:image/jpeg;base64,' + b64;
                        });
                    }
                    
                    b64 = b64.replace(/\r?\n|\r|\s/g, '');
                    
                    refImages.push(b64);
                    refInfoExtracted.push(settings.vibe.infoExtracted !== undefined ? settings.vibe.infoExtracted : 1.0);
                    refStrength.push(settings.vibe.refStrength !== undefined ? settings.vibe.refStrength : 0.6);
                }
            }

            if (refImages.length > 0) {
                payload.parameters.reference_image_multiple = refImages;
                payload.parameters.reference_information_extracted_multiple = refInfoExtracted;
                payload.parameters.reference_strength_multiple = refStrength;
            }
        }
    }
    
    return payload;
}

// 将二进制转为 base64 的辅助函数
function arrayBufferToB64(buffer) {
    let binary = '';
    const bytes = new Uint8Array(buffer);
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
}

function renderPreviewImage(imageData) {
    const previewArea = document.getElementById('workshop-preview-area');
    if (!previewArea) return;
    
    let src = '';
    if (imageData.startsWith('http') || imageData.startsWith('data:')) {
        src = imageData;
    } else {
        src = `data:image/png;base64,${imageData}`;
    }
    
    previewArea.innerHTML = `<img src="${src}" style="max-width: 100%; max-height: 100%; object-fit: contain; border-radius: 8px;">`;
}
