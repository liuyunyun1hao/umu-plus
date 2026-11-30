const chatSettingsHtml = `
        <header class="app-header">
            <button class="back-btn" data-target="chat-room-screen">‹</button>
            <div class="title-container">
                <h1 class="title">聊天设置</h1>
            </div>
            <div class="placeholder"></div>
        </header>
        <main class="content">
            <div class="kkt-settings-container">
                <!-- 个人资料部分 -->
                <div class="kkt-profile-section">
                    <img src="" alt="Avatar" id="setting-char-avatar-preview" class="kkt-profile-avatar" onclick="document.getElementById('setting-char-avatar-upload').click()">
                    <div class="kkt-profile-name" id="setting-char-name-display"></div>
                    <!-- 隐藏的文件上传input -->
                    <input type="file" id="setting-char-avatar-upload" accept="image/*" style="display:none;">
                </div>

                <!-- Tab 导航栏 -->
                <div class="settings-tabs">
                    <div class="settings-tab-item active" data-tab="setting-tab-basic">设定</div>
                    <div class="settings-tab-item" data-tab="setting-tab-func">功能</div>
                    <div class="settings-tab-item" data-tab="setting-tab-style">美化</div>
                    <div class="settings-tab-item" data-tab="setting-tab-exclusive">专属</div>
                </div>

                <form id="chat-settings-form">
                    
                    <!-- 【设定】Tab 内容 -->
                    <div id="setting-tab-basic" class="settings-tab-content active">
                        <!-- 角色信息分组 -->
                        <div class="kkt-group">
                            <div class="kkt-item">
                                <div class="kkt-item-label">角色真名</div>
                                <div class="kkt-item-control">
                                    <input type="text" id="setting-char-realname" autocomplete="off" style="text-align:right; border:none; background:transparent;" placeholder="点击修改">
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">备注名</div>
                                <div class="kkt-item-control">
                                    <input type="text" id="setting-char-remark" autocomplete="off" style="text-align:right; border:none; background:transparent;" placeholder="点击修改">
                                </div>
                            </div>
                            <div class="kkt-item fold-item" data-fold style="flex-direction:column; align-items:stretch;">
                                <div class="fold-head" role="button" tabindex="0" aria-expanded="false">
                                    <div class="kkt-item-label">角色人设</div>
                                    <div class="fold-sum" data-src="#setting-char-persona" data-kind="text"></div>
                                    <span class="fold-chev">›</span>
                                </div>
                                <div class="fold-body">
                                    <textarea id="setting-char-persona" style="width:100%; border:1px solid #eee; border-radius:8px; padding:8px; min-height:80px;" placeholder="详细描述角色的性格..."></textarea>
                                </div>
                            </div>
                             <!-- 表情包分组 -->
                            <div class="kkt-item fold-item" data-fold style="flex-direction:column; align-items:stretch;">
                                <div class="fold-head" role="button" tabindex="0" aria-expanded="false">
                                    <div class="kkt-item-label">可用表情包分组</div>
                                    <div class="fold-sum" data-src="" data-kind="toggle"></div>
                                    <span class="fold-chev">›</span>
                                </div>
                                <div class="fold-body">
                                    <div id="setting-char-sticker-groups-container" style="width:100%; max-height: 120px; overflow-y: auto; border: 1px solid #eee; padding: 10px; border-radius: 8px;">
                                        <!-- JS populate -->
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- 关联世界书 (移到我的信息前) -->
                        <div class="kkt-group" style="margin-top:15px;">
                            <div class="kkt-item" style="flex-direction: column; align-items: stretch; padding-bottom: 0;">
                                <div style="display: flex; justify-content: space-between; align-items: center; padding-bottom: 15px;">
                                    <div class="kkt-item-label">关联世界书</div>
                                    <div class="kkt-item-control">
                                        <button type="button" id="link-world-book-btn" class="btn btn-small btn-secondary" style="margin: 0; padding: 4px 8px;">设置</button>
                                    </div>
                                </div>
                                <div id="private-bound-worldbooks-wrapper" style="display: none; padding-bottom: 10px;">
                                    <div id="private-bound-worldbooks-toggle" style="font-size: 12px; color: #999; cursor: pointer; display: flex; align-items: center; gap: 4px;">
                                        <span>已绑定世界书 (<span id="private-bound-count">0</span>)</span>
                                        <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" style="transition: transform 0.3s;"><polyline points="6 9 12 15 18 9"></polyline></svg>
                                    </div>
                                    <div id="private-bound-worldbooks-container" style="display: none; padding-top: 8px;">
                                        <div id="private-bound-worldbooks-list" style="display: flex; flex-direction: column; gap: 4px;"></div>
                                    </div>
                                </div>
                            </div>
                        </div>

                        <!-- 我的信息分组 -->
                        <div class="kkt-group" style="margin-top:15px;">
                            <div class="kkt-item">
                                <div class="kkt-item-label">我的头像</div>
                                <div class="kkt-item-control" onclick="document.getElementById('setting-my-avatar-upload').click()">
                                    <img src="" id="setting-my-avatar-preview" class="kkt-small-avatar">
                                    <span class="kkt-arrow">›</span>
                                </div>
                                <input type="file" id="setting-my-avatar-upload" accept="image/*" style="display:none;">
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">我的名字</div>
                                <div class="kkt-item-control">
                                    <input type="text" id="setting-my-name" autocomplete="off" style="text-align:right; border:none; background:transparent;" placeholder="点击修改">
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">我的昵称</div>
                                <div class="kkt-item-control">
                                    <input type="text" id="setting-my-remark-name" autocomplete="off" style="text-align:right; border:none; background:transparent;" placeholder="为空时显示我的名字">
                                </div>
                            </div>
                            <div class="kkt-item fold-item" data-fold style="flex-direction:column; align-items:stretch;">
                                <div class="fold-head" role="button" tabindex="0" aria-expanded="false">
                                    <div class="kkt-item-label">我的人设</div>
                                    <div class="fold-sum" data-src="#setting-my-persona" data-kind="text"></div>
                                    <span class="fold-chev">›</span>
                                </div>
                                <div class="fold-body">
                                    <textarea id="setting-my-persona" style="width:100%; border:1px solid #eee; border-radius:8px; padding:8px; min-height:60px;" placeholder="描述你的形象..."></textarea>
                                </div>
                            </div>
                            <!-- 人设预设 -->
                            <div class="kkt-item">
                                 <div class="kkt-item-label">人设预设</div>
                                 <div class="kkt-item-control">
                                     <select id="mypersona-preset-select" style="border:none; bg:transparent; width:100px;"><option value="">选择</option></select>
                                     <button type="button" id="mypersona-apply-btn" class="btn btn-small btn-primary" style="padding:4px 8px; margin-left:5px;">应用</button>
                                     <button type="button" id="mypersona-save-btn" class="btn btn-small" style="padding:4px 8px; margin-left:5px;">存</button>
                                     <button type="button" id="mypersona-manage-btn" class="btn btn-small" style="padding:4px 8px; margin-left:5px;">管</button>
                                 </div>
                            </div>
                        </div>

                        <!-- 头像库 -->
                        <div class="kkt-group">
                            <div class="kkt-item">
                                <div class="kkt-item-label">头像库</div>
                                <div class="kkt-item-control">
                                    <span class="avatar-lib-btn" style="cursor:pointer; color:var(--primary-color);">打开头像库</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- 【功能】Tab 内容 -->
                    <div id="setting-tab-func" class="settings-tab-content">
                        <!-- 聊天增强 -->
                        <div class="kkt-group kkt-cluster">
                            <div class="kkt-item">
                                <div class="kkt-item-label">最大记忆轮数</div>
                                <div class="kkt-item-control">
                                    <input type="number" id="setting-max-memory" value="100" min="1" style="width:50px; text-align:right; border:none;">
                                </div>
                            </div>
                        </div>
                        <div class="kkt-group kkt-cluster">
                            <div class="kkt-item">
                                <div class="kkt-item-label">双语聊天模式</div>
                                <div class="kkt-item-control">
                                    <label class="kkt-switch">
                                        <input type="checkbox" id="setting-bilingual-mode">
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div class="kkt-item kkt-subitem" id="setting-bilingual-style-container">
                                <div class="kkt-item-label">翻译显示样式</div>
                                <div class="kkt-item-control">
                                    <select id="setting-bilingual-style" style="border:none; background:transparent; text-align:right;">
                                        <option value="under">气泡外 (默认)</option>
                                        <option value="under-auto">气泡外 (自动显示)</option>
                                        <option value="inner">气泡内</option>
                                        <option value="inner-no-line">气泡内 (无分割线)</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                        </div>
                        <div class="kkt-group kkt-cluster">
                            <div class="kkt-item">
                                <div class="kkt-item-label">自定义回复条数</div>
                                <div class="kkt-item-control">
                                    <label class="kkt-switch">
                                        <input type="checkbox" id="setting-reply-count-enabled">
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                        
                            <div class="kkt-item kkt-subitem" id="setting-reply-count-container" style="display: none;">
                                <div class="kkt-item-label">回复条数范围</div>
                                <div class="kkt-item-control" style="gap: 5px;">
                                    <input type="number" id="setting-reply-count-min" value="3" min="1" style="width:30px; text-align:center; border:none; background: rgba(0,0,0,0.05); border-radius: 4px;">
                                    <span style="color:#999;">-</span>
                                    <input type="number" id="setting-reply-count-max" value="8" min="1" style="width:30px; text-align:center; border:none; background: rgba(0,0,0,0.05); border-radius: 4px;">
                                </div>
                            </div>
                        </div>
                        <div class="kkt-group kkt-cluster">
                            <div class="kkt-item">
                                <div class="kkt-item-label">表情包匹配</div>
                                <div class="kkt-item-control" style="gap:10px;">
                                    <label class="kkt-switch">
                                        <input type="checkbox" id="setting-sticker-match-enabled">
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div class="kkt-item kkt-subitem fold-item" id="sticker-preset-fold" data-fold style="flex-direction:column; align-items:stretch;">
                                <div class="fold-head" role="button" tabindex="0" aria-expanded="false">
                                    <div class="kkt-item-label">弹窗样式预设</div>
                                    <div class="pin-preset-name" id="sticker-preset-name">未使用</div>
                                    <span class="fold-chev">›</span>
                                </div>
                                <div class="fold-body">
                                    <div class="pin-fold-inner" style="padding:2px 0 4px; gap:12px;">
                                        <select id="setting-sticker-preset" class="pin-preset-select"><option value="">不使用预设（自定义）</option></select>
                                        <div class="pin-preset-actions">
                                            <button type="button" id="sticker-preset-new" class="btn">存为新预设</button>
                                            <button type="button" id="sticker-preset-save" class="btn" disabled>覆盖</button>
                                            <button type="button" id="sticker-preset-rename" class="btn" disabled>重命名</button>
                                            <button type="button" id="sticker-preset-del" class="btn" disabled>删除</button>
                                        </div>
                                        <div style="font-size:11px; color:#aaa;">预设会记住：日间/夜间、弹窗位置、自定义样式</div>
                                    </div>
                                </div>
                            </div>
                            <div class="kkt-item kkt-subitem" id="setting-sticker-match-position-container" style="display:none; flex-direction:column; align-items:stretch; gap:8px;">
                                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                                    <div class="kkt-item-label">匹配弹窗位置</div>
                                    <div style="display:flex; align-items:center; gap:6px; font-size:12px; color:#999;">
                                        <span><span id="setting-sticker-match-position-value">0</span>px</span>
                                        <button type="button" id="setting-sticker-match-position-reset" class="btn" style="padding:3px 8px; border-radius:7px; font-size:11px;">重置</button>
                                    </div>
                                </div>
                                <input type="range" id="setting-sticker-match-position" class="settings-range-slider" min="-100" max="220" step="4" value="0" style="width: 100%; accent-color: var(--primary-color);">
                                <div style="font-size:11px; color:#aaa; text-align:center; margin-top:-2px;">向上为正，向下为负</div>
                            </div>
                            <div class="kkt-item kkt-subitem" id="sticker-theme-row">
                                <div class="kkt-item-label">匹配弹窗配色</div>
                                <div class="kkt-item-control">
                                    <div class="pin-seg" id="sticker-theme-opts"><button type="button" class="sto active" data-mode="0">日间</button><button type="button" class="sto" data-mode="1">夜间</button></div>
                                </div>
                            </div>
                            <div class="kkt-item kkt-subitem fold-item" id="sticker-css-fold" data-fold style="flex-direction:column; align-items:stretch;">
                                <div class="fold-head" role="button" tabindex="0" aria-expanded="false">
                                    <div class="kkt-item-label">自定义弹窗样式 (CSS)</div>
                                    <div class="fold-sum" data-kind="toggle"></div>
                                    <span class="fold-chev">›</span>
                                </div>
                                <div class="fold-body">
                                    <div class="sc-box">
                                        <textarea id="setting-sticker-css" class="pin-css-textarea" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>
                                        <div class="sc-actions"><span>改完保存后生效</span><span style="display:flex; gap:6px; flex:none;"><button type="button" id="setting-sticker-css-reset" class="btn" style="padding:3px 10px; border-radius:7px; font-size:11px; white-space:nowrap;">恢复默认</button></span></div>
                                    </div>
                                </div>
                            </div>
                        </div>
                        <div class="kkt-group kkt-cluster">
                            <div class="kkt-item">
                                <div class="kkt-item-label">拍一拍</div>
                                <div class="kkt-item-control">
                                    <label class="kkt-switch">
                                        <input type="checkbox" id="setting-pat-enabled">
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div id="setting-pat-container" style="display:none; flex-direction:column; align-items:stretch;">
                                <div class="kkt-item kkt-subitem">
                                    <div class="kkt-item-label">我的后缀</div>
                                    <div class="kkt-item-control">
                                        <input type="text" id="setting-pat-my-suffix" maxlength="20" autocomplete="off" style="text-align:right; border:none; background:transparent;" placeholder="如：的脑袋（TA拍我时显示）">
                                    </div>
                                </div>
                                <div class="kkt-item kkt-subitem">
                                    <div class="kkt-item-label">TA的后缀</div>
                                    <div class="kkt-item-control">
                                        <input type="text" id="setting-pat-char-suffix" maxlength="20" autocomplete="off" style="text-align:right; border:none; background:transparent;" placeholder="如：的脑袋（我拍TA时显示）">
                                    </div>
                                </div>
                                <div class="kkt-item kkt-subitem">
                                    <div class="kkt-item-label">允许 TA 自己修改后缀</div>
                                    <div class="kkt-item-control">
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-pat-ai-suffix">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                </div>
                                <div class="kkt-subhint" style="font-size:11px; color:#aaa; line-height:1.5;">双击聊天里的头像即可拍一拍；没有头像的美化，可以长按气泡，在工具栏里点「拍一拍」（长按 TA 的气泡拍 TA，长按自己的气泡拍自己）。后缀留空则只显示“拍了拍”。</div>
                            </div>
                        </div>
                        <div class="kkt-group kkt-cluster">
                            <div class="kkt-item">
                                <div class="kkt-item-label">旁白模式</div>
                                <div class="kkt-item-control">
                                    <label class="kkt-switch">
                                        <input type="checkbox" id="setting-narration-enabled">
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div id="setting-narration-container" style="display:none; flex-direction:column; align-items:stretch;">
                                <div class="kkt-item kkt-subitem fold-item" data-fold style="flex-direction:column; align-items:stretch;">
                                    <div class="fold-head" role="button" tabindex="0" aria-expanded="false">
                                        <div class="kkt-item-label">旁白提示词</div>
                                        <div class="fold-sum" data-src="#setting-narration-prompt" data-kind="text" data-empty="默认"></div>
                                        <span class="fold-chev">›</span>
                                    </div>
                                    <div class="fold-body">
                                        <textarea id="setting-narration-prompt" rows="4" maxlength="1000" placeholder="留空则使用默认旁白规则。例如：旁白用小说式的细腻文风，多描写环境、光线和声音；每条旁白不超过两句话。" style="width:100%; box-sizing:border-box; border:1px solid rgba(128,128,128,0.25); border-radius:8px; padding:8px 10px; font-size:13px; line-height:1.5; background:transparent; color:inherit; resize:vertical; min-height:80px; font-family:inherit;"></textarea>
                                    </div>
                                </div>
                                <div class="kkt-subhint" style="font-size:11px; color:#aaa; line-height:1.5;">开启后，TA 每次回复都会带上旁白，描述动作、神态和环境，以系统消息的样式显示，例如：[system-display:TA 把手机放到一边，靠在窗边笑了笑]。你自己也可以直接发送这个格式的消息来写旁白。</div>
                            </div>
                        </div>

                        <!-- 互动功能控制中心 -->
                        <div class="feature-control-center fc-wrap" style="margin-top: 15px;">
                            <div class="feature-grid fc-tiles">
                                <!-- 真实相册 -->
                                <div class="feature-card" data-feature="gallery">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="18" height="18" rx="2" ry="2"></rect><circle cx="8.5" cy="8.5" r="1.5"></circle><polyline points="21 15 16 10 5 21"></polyline></svg>
                                        </div>
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-use-real-gallery">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">真实相册</div>
                                        <div class="feature-card-desc">匹配相册图片发送</div>
                                    </div>
                                </div>

                                <!-- 朋友圈互动 -->
                                <div class="feature-card" data-feature="moments">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"></circle><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20"></path><path d="M2 12h20"></path></svg>
                                        </div>
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-moments-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">朋友圈互动</div>
                                        <div class="feature-card-desc">允许角色发动态</div>
                                    </div>
                                </div>

                                <!-- 商城互动 -->
                                <div class="feature-card" data-feature="shop">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M6 2L3 6v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V6l-3-4z"></path><line x1="3" y1="6" x2="21" y2="6"></line><path d="M16 10a4 4 0 0 1-8 0"></path></svg>
                                        </div>
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-shop-interaction-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">商城互动</div>
                                        <div class="feature-card-desc">允许角色购买商品</div>
                                    </div>
                                </div>

                                <!-- 视频通话 -->
                                <div class="feature-card" data-feature="call">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"></path></svg>
                                        </div>
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-video-call-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">主动通话</div>
                                        <div class="feature-card-desc">允许角色发起通话</div>
                                    </div>
                                </div>

                                <!-- 角色状态栏 -->
                                <div class="feature-card" data-feature="status">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="4" width="20" height="16" rx="2"></rect><path d="M6 12h12M6 8h12M6 16h12"></path></svg>
                                        </div>
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-status-panel-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">角色状态栏</div>
                                        <div class="feature-card-desc">显示角色实时状态</div>
                                    </div>
                                    <button type="button" class="fc-more" data-target="status-panel-settings-container" aria-label="详细设置"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg></button>
                                </div>

                                <!-- 后台自动消息 -->
                                <div class="feature-card" data-feature="auto-reply">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path></svg>
                                        </div>
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-auto-reply-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">自动消息</div>
                                        <div class="feature-card-desc">后台主动发送消息</div>
                                    </div>
                                    <button type="button" class="fc-more" data-target="auto-reply-settings-container" aria-label="详细设置"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg></button>
                                </div>

                                <!-- 自动隔空投送 -->
                                <div class="feature-card" data-feature="auto-airdrop">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 16 16" fill="currentColor"><path d="M10 3a1 1 0 0 1 1 1v8a1 1 0 0 1-1 1H6a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h4zM6 2a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h4a2 2 0 0 0 2-2V4a2 2 0 0 0-2-2H6z"/><path d="M8 12a1 1 0 1 0 0-2 1 1 0 0 0 0 2zM1.599 4.058a.5.5 0 0 1 .208.676A6.967 6.967 0 0 0 1 8c0 1.18.292 2.292.807 3.266a.5.5 0 0 1-.884.468A7.968 7.968 0 0 1 0 8c0-1.347.334-2.619.923-3.734a.5.5 0 0 1 .676-.208zm12.802 0a.5.5 0 0 1 .676.208A7.967 7.967 0 0 1 16 8a7.967 7.967 0 0 1-.923 3.734.5.5 0 0 1-.884-.468A6.967 6.967 0 0 0 15 8c0-1.18-.292-2.292-.807-3.266a.5.5 0 0 1 .208-.676zM3.057 5.534a.5.5 0 0 1 .284.648A4.986 4.986 0 0 0 3 8c0 .642.12 1.255.34 1.818a.5.5 0 1 1-.93.364A5.986 5.986 0 0 1 2 8c0-.769.145-1.505.41-2.182a.5.5 0 0 1 .647-.284zm9.886 0a.5.5 0 0 1 .648.284C13.855 6.495 14 7.231 14 8c0 .769-.145 1.505-.41 2.182a.5.5 0 0 1-.93-.364C12.88 9.255 13 8.642 13 8c0-.642-.12-1.255-.34-1.818a.5.5 0 0 1 .283-.648z"/></svg>
                                        </div>
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-auto-airdrop-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">自动隔空投送</div>
                                        <div class="feature-card-desc">角色发图时自动接收</div>
                                    </div>
                                </div>

                                <!-- 置顶消息 -->
                                <div class="feature-card" data-feature="pin">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24"><path d="M0 0h24v24H0z" fill="none"/><g fill="none"><path fill="currentColor" d="M5.9 14.38c-2-2-3-3.01-2.76-4.09c.24-1.07 1.57-1.55 4.25-2.5l5.34-1.91l.22-.08a2 2 0 0 0 1.23-1.82q.03-.49.06-.62a2 2 0 0 1 3.22-1.2l.45.44l3.42 3.43c.33.33.5.5.6.62a2 2 0 0 1-1.04 3.1c-.15.04-.38.08-.85.14l-.3.05a2 2 0 0 0-1.5 1.37l-2.13 5.37c-1.01 2.56-1.52 3.84-2.58 4.05c-1.05.22-2.02-.75-3.97-2.7z" opacity=".2"/><path stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.5" d="M5.9 14.38c-2-2-3-3.01-2.76-4.09c.24-1.07 1.57-1.55 4.25-2.5l5.34-1.91l.22-.08a2 2 0 0 0 1.23-1.82q.03-.49.06-.62a2 2 0 0 1 3.22-1.2l.45.44l3.42 3.43c.33.33.5.5.6.62a2 2 0 0 1-1.04 3.1c-.15.04-.38.08-.85.14l-.3.05a2 2 0 0 0-1.5 1.37l-2.13 5.37c-1.01 2.56-1.52 3.84-2.58 4.05c-1.05.22-2.02-.75-3.97-2.7zM1.8 22.2l5.97-5.96"/></g></svg>
                                        </div>
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-pin-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">置顶消息</div>
                                        <div class="feature-card-desc">长按气泡置顶，角色也会知道</div>
                                    </div>
                                    <button type="button" class="fc-more" data-target="pin-settings-container" aria-label="详细设置"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg></button>
                                </div>
                                <!-- 陪伴 -->
                                <div class="feature-card" data-feature="phone">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20s-7-4.4-7-10a4 4 0 017-2.5A4 4 0 0119 10c0 5.6-7 10-7 10z"></path></svg>
                                        </div>
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-ps-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title">陪伴</div>
                                        <div class="feature-card-desc">TA 看得到你的手机状态</div>
                                    </div>
                                    <button type="button" class="fc-more" data-ps-open="1" aria-label="详细设置"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg></button>
                                </div>

                                <!-- Fish Audio 语音 -->
                                <div class="feature-card" data-feature="fish">
                                    <div class="feature-card-header">
                                        <div class="feature-card-icon">
                                            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2"></path></svg>
                                        </div>
                                        <label class="kkt-switch">
                                            <input type="checkbox" id="setting-fish-enabled">
                                            <span class="kkt-slider"></span>
                                        </label>
                                    </div>
                                    <div class="feature-card-body">
                                        <div class="feature-card-title" style="font-size:10px;line-height:15.6px;white-space:nowrap;">Fish Audio语音</div>
                                        <div class="feature-card-desc">点语音气泡朗读</div>
                                    </div>
                                    <button type="button" class="fc-more" data-target="tts-settings-host" aria-label="详细设置"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"></circle><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h0a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51h0a1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v0a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"></path></svg></button>
                                </div>
                            </div>
                            <!-- 状态栏详细设置 (折叠面板) -->
                            <div id="status-panel-settings-container" class="feature-details-panel">
                                <div class="kkt-group">
                                <div class="fold-item fold-panel" data-fold>
                                    <div class="fold-head kkt-item" role="button" tabindex="0" aria-expanded="false">
                                        <div class="kkt-item-label">状态栏详细设置</div>
                                        <div class="fold-sum" data-kind="toggle">展开</div>
                                        <span class="fold-chev">›</span>
                                    </div>
                                    <div class="fold-body">
                                            <div class="kkt-item" style="flex-direction:column; align-items:flex-start;">
                                                <div class="preset-select-container" style="width: 100%; margin-bottom: 10px;">
                                                    <label class="preset-select-label">快速填充预设</label>
                                                    <div style="display:flex; gap:5px; align-items:center;">
                                                        <select id="setting-status-preset-select" style="flex:1; border: 1px solid #eee; border-radius: 6px; padding: 6px;">
                                                            <option value="">-- 选择预设自动填充 --</option>
                                                        </select>
                                                        <button type="button" id="quick-save-status-preset-btn" class="btn btn-small" style="padding: 6px 12px; white-space: nowrap;">存</button>
                                                    </div>
                                                </div>
                                                <div class="kkt-item-label" style="margin-bottom:8px;">状态栏格式要求 (Prompt Suffix)</div>
                                                <textarea id="setting-status-prompt-suffix" style="width:100%; border:1px solid #eee; border-radius:8px; padding:8px; min-height:60px;" placeholder="例如：请在回复末尾输出状态码：[HP:xx]"></textarea>
                                            </div>
                                            <div class="kkt-item" style="flex-direction:column; align-items:flex-start;">
                                                <div class="kkt-item-label" style="margin-bottom:8px;">提取正则 (Regex Pattern)</div>
                                                <input type="text" id="setting-status-regex" style="width:100%; border:1px solid #eee; border-radius:8px; padding:8px;" placeholder="例如：\\[HP:(\\d+)\\]">
                                            </div>
                                            <div class="kkt-item" style="flex-direction:column; align-items:flex-start;">
                                                <div class="kkt-item-label" style="margin-bottom:8px;">正则替换式 (HTML Template)</div>
                                                <textarea id="setting-status-replace" style="width:100%; border:1px solid #eee; border-radius:8px; padding:8px; min-height:60px;" placeholder='例如：<div class="hp-bar" style="width:$1%"></div>'></textarea>
                                            </div>
                                            <div class="kkt-item">
                                                <div class="kkt-item-label">仅发送最近 x 个状态栏</div>
                                                <div class="kkt-item-control">
                                                    <input type="number" id="setting-status-history-limit" value="3" min="0" style="width:50px; text-align:right; border:none; background: #f5f5f5; border-radius: 4px; padding: 4px;">
                                                </div>
                                            </div>
                                    </div>
                                </div>                                </div>
                            </div>

                            <!-- 自动消息详细设置 (折叠面板) -->
                            <div id="auto-reply-settings-container" class="feature-details-panel">
                                <div class="kkt-group">
                                <div class="fold-item fold-panel" data-fold>
                                    <div class="fold-head kkt-item" role="button" tabindex="0" aria-expanded="false">
                                        <div class="kkt-item-label">自动消息详细设置</div>
                                        <div class="fold-sum" data-kind="toggle">展开</div>
                                        <span class="fold-chev">›</span>
                                    </div>
                                    <div class="fold-body">
                                            <div class="kkt-item">
                                                <div class="kkt-item-label">无操作检测时间 (分钟)</div>
                                                <div class="kkt-item-control">
                                                    <input type="number" id="setting-auto-reply-interval" value="60" min="1" style="width:50px; text-align:right; border:none; background: #f5f5f5; border-radius: 4px; padding: 4px;">
                                                </div>
                                            </div>
                                            <div class="kkt-item" style="border-bottom:none;">
                                                <div class="kkt-item-label">安静时段（不主动发消息）</div>
                                                <div class="kkt-item-control">
                                                    <label class="kkt-switch">
                                                        <input type="checkbox" id="setting-quiet-hours-enabled">
                                                        <span class="kkt-slider"></span>
                                                    </label>
                                                </div>
                                            </div>
                                            <div id="quiet-hours-detail" style="display:none;">
                                                <div class="kkt-item kkt-subitem kkt-indent">
                                                    <div class="kkt-item-label">开始时间</div>
                                                    <div class="kkt-item-control"><input type="time" id="setting-quiet-hours-start" value="00:00" style="border:none; background:#f5f5f5; border-radius:4px; padding:4px;"></div>
                                                </div>
                                                <div class="kkt-item kkt-subitem kkt-indent">
                                                    <div class="kkt-item-label">结束时间</div>
                                                    <div class="kkt-item-control"><input type="time" id="setting-quiet-hours-end" value="08:00" style="border:none; background:#f5f5f5; border-radius:4px; padding:4px;"></div>
                                                </div>
                                                <div class="kkt-item kkt-subitem kkt-indent">
                                                    <div class="kkt-item-label">时区</div>
                                                    <div class="kkt-item-control"><select id="setting-quiet-hours-tz" style="border:none; background:#f5f5f5; border-radius:4px; padding:4px; max-width:170px;"><option value="">跟随设备时区</option><option value="Asia/Shanghai">北京时间 (UTC+8)</option><option value="Asia/Hong_Kong">香港 (UTC+8)</option><option value="Asia/Taipei">台北 (UTC+8)</option><option value="Asia/Singapore">新加坡 (UTC+8)</option><option value="Asia/Tokyo">东京 (UTC+9)</option><option value="Asia/Seoul">首尔 (UTC+9)</option><option value="Australia/Sydney">悉尼</option><option value="Asia/Dubai">迪拜 (UTC+4)</option><option value="Asia/Kolkata">印度 (UTC+5:30)</option><option value="Europe/Moscow">莫斯科 (UTC+3)</option><option value="Europe/Paris">巴黎／柏林</option><option value="Europe/London">伦敦</option><option value="America/Sao_Paulo">圣保罗 (UTC-3)</option><option value="America/New_York">纽约 (美东)</option><option value="America/Chicago">芝加哥 (美中)</option><option value="America/Denver">丹佛 (美山地)</option><option value="America/Los_Angeles">洛杉矶 (美西)</option><option value="Pacific/Auckland">奥克兰</option><option value="UTC">UTC</option></select></div>
                                                </div>
                                                <div class="kkt-subhint kkt-indent" style="font-size:12px; color:#999;">此时段内不会主动发送消息（含云端后台）。开始晚于结束表示跨天，如 23:00–07:00。</div>
                                            </div>
                                    </div>
                                </div>                                </div>
                            </div>

                            <!-- 置顶消息详细设置 (折叠面板) -->
                            <div id="pin-settings-container" class="feature-details-panel">
                                <div class="kkt-group">
                                <div class="fold-item fold-panel" data-fold>
                                    <div class="fold-head kkt-item" role="button" tabindex="0" aria-expanded="false">
                                        <div class="kkt-item-label">置顶消息详细设置</div>
                                        <div class="fold-sum" data-kind="toggle">展开</div>
                                        <span class="fold-chev">›</span>
                                    </div>
                                    <div class="fold-body">
                                            <div class="kkt-item">
                                                <div class="kkt-item-label">显示置顶框</div>
                                                <div class="kkt-item-control">
                                                    <label class="kkt-switch"><input type="checkbox" id="setting-pin-visible" checked><span class="kkt-slider"></span></label>
                                                </div>
                                            </div>
                                            <div class="fold-item" data-fold>
                                                <div class="fold-head kkt-item" role="button" tabindex="0" aria-expanded="false">
                                                    <div class="kkt-item-label">置顶样式预设</div>
                                                    <div class="pin-preset-name" id="pin-preset-name">未使用</div>
                                                    <span class="fold-chev">›</span>
                                                </div>
                                                <div class="fold-body">
                                                    <div class="pin-fold-inner">
                                                        <select id="setting-pin-preset" class="pin-preset-select"><option value="">不使用预设（自定义）</option></select>
                                                        <div class="pin-preset-actions">
                                                            <button type="button" id="pin-preset-new" class="btn">存为新预设</button>
                                                            <button type="button" id="pin-preset-save" class="btn" disabled>覆盖</button>
                                                            <button type="button" id="pin-preset-rename" class="btn" disabled>重命名</button>
                                                            <button type="button" id="pin-preset-del" class="btn" disabled>删除</button>
                                                        </div>
                                                        <div style="font-size:11px; color:#aaa;">预设会记住：配色、高度、自定义样式</div>
                                                    </div>
                                                </div>
                                            </div>
                                            <div class="kkt-item" style="flex-direction:column; align-items:stretch; gap:8px;">
                                                <div style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
                                                    <div class="kkt-item-label">置顶框高度</div>
                                                    <div style="display:flex; align-items:center; gap:6px; font-size:12px; color:#999;">
                                                        <span><span id="setting-pin-offset-value">8</span>px</span>
                                                        <button type="button" id="setting-pin-offset-reset" class="btn" style="padding:3px 8px; border-radius:7px; font-size:11px;">重置</button>
                                                    </div>
                                                </div>
                                                <input type="range" id="setting-pin-offset" class="settings-range-slider" min="0" max="160" step="2" value="8" style="width: 100%; accent-color: var(--primary-color);">
                                                <div style="font-size:11px; color:#aaa; text-align:center; margin-top:-2px;">数值越大，置顶框离顶部越远</div>
                                            </div>
                                            <div class="kkt-item">
                                                <div class="kkt-item-label">置顶框配色</div>
                                                <div class="kkt-item-control">
                                                    <div class="pin-seg" id="setting-pin-theme"><button type="button" data-v="day" class="active">日间</button><button type="button" data-v="night">夜间</button></div>
                                                </div>
                                            </div>
                                            <div class="fold-item" data-fold>
                                                <div class="fold-head kkt-item" role="button" tabindex="0" aria-expanded="false">
                                                    <div class="kkt-item-label">自定义样式 (CSS)</div>
                                                    <div class="pin-preset-name"></div>
                                                    <span class="fold-chev">›</span>
                                                </div>
                                                <div class="fold-body">
                                                    <div class="pin-fold-inner">
                                                        <textarea id="setting-pin-css" class="pin-css-textarea" spellcheck="false" autocomplete="off" autocapitalize="off"></textarea>
                                                        <div class="pin-css-actions"><span>可按类名写自己的样式，保存后生效</span><span style="display:flex; gap:6px; flex:none;"><button type="button" id="setting-pin-css-reset" class="btn" style="padding:3px 10px; border-radius:7px; font-size:11px;">恢复默认</button></span></div>
                                                    </div>
                                                </div>
                                            </div>
                                    </div>
                                </div>                                </div>
                            </div>

                            <!-- Fish Audio 详细设置 -->
                            <div id="tts-settings-host" class="feature-details-panel"></div>
                        </div>

                        <button type="button" class="kkt-danger-btn" id="clear-chat-history-btn">清空聊天记录</button>
                    </div>

                    <!-- 【专属】Tab 内容 -->
                    <div id="setting-tab-exclusive" class="settings-tab-content">
                        <!-- 专属模型 -->
                        <div class="kkt-group">
                            <div class="kkt-item">
                                <div class="kkt-item-label">使用专属模型</div>
                                <div class="kkt-item-control">
                                    <label class="kkt-switch">
                                        <input type="checkbox" id="setting-exclusive-api-enabled">
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div class="kkt-item" id="setting-exclusive-api-container" style="display: none;">
                                <div class="kkt-item-label">选择 API 预设</div>
                                <div class="kkt-item-control">
                                    <select id="setting-exclusive-api-preset-select" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px;">
                                        <option value="">请选择预设</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                        </div>

                        <!-- 专属提示词与思维链 -->
                        <div class="kkt-group" style="margin-top: 15px;">
                            <div class="kkt-item">
                                <div class="kkt-item-label">专属提示词版本</div>
                                <div class="kkt-item-control">
                                    <select id="setting-exclusive-prompt-version" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px;">
                                        <option value="">跟随全局</option>
                                        <option value="uwu">UwU</option>
                                        <option value="tt">T.T</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">专属思维链预设</div>
                                <div class="kkt-item-control">
                                    <select id="setting-exclusive-cot-preset" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px; max-width: 150px;">
                                        <option value="">跟随全局</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                        </div>

                        <!-- 专属绘图工坊配置 -->
                        <div class="kkt-group" style="margin-top: 15px;">
                            <div class="kkt-item">
                                <div class="kkt-item-label">专属绘图提示词预设</div>
                                <div class="kkt-item-control">
                                    <select id="setting-exclusive-workshop-preset" style="border:none; background:transparent; text-align:right; direction: rtl; appearance: none; -webkit-appearance: none; padding-right: 15px; max-width: 150px;">
                                        <option value="">跟随全局</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                        </div>
                    </div>

                    <!-- 【美化】Tab 内容 -->
                    <div id="setting-tab-style" class="settings-tab-content">
                        <!-- 聊天环境分组 -->
                        <div class="kkt-group">
                            <div class="kkt-item">
                                <div class="kkt-item-label">聊天背景</div>
                                <div class="kkt-item-control">
                                    <span onclick="document.getElementById('setting-chat-bg-upload').click()" style="cursor:pointer; color:var(--primary-color);">点击更换</span>
                                    <span style="margin: 0 8px; color: #eee;">|</span>
                                    <span class="chat-bg-lib-btn" style="cursor:pointer; color:var(--primary-color);">背景库</span>
                                    <span style="margin: 0 8px; color: #eee;">|</span>
                                    <span id="reset-chat-bg-btn" style="cursor:pointer; color:#999;">恢复默认</span>
                                </div>
                                <input type="file" id="setting-chat-bg-upload" accept="image/*" style="display:none;">
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">主题颜色</div>
                                <div class="kkt-item-control">
                                    <select id="setting-theme-color" style="border:none; background:transparent; text-align:right;"></select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">头像显示模式</div>
                                <div class="kkt-item-control">
                                    <select id="setting-avatar-mode" style="border:none; background:transparent; text-align:right;">
                                        <option value="full">全部显示</option>
                                        <option value="merge">气泡合并</option>
                                        <option value="kkt">KKT模式</option>
                                        <option value="hidden">隐藏头像</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">顶部标题布局</div>
                                <div class="kkt-item-control">
                                    <select id="setting-title-layout" style="border:none; background:transparent; text-align:right;">
                                        <option value="left">居左 (默认)</option>
                                        <option value="center">居中</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">显示时间戳</div>
                                <div class="kkt-item-control">
                                    <label class="kkt-switch">
                                        <input type="checkbox" id="setting-show-timestamp">
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div class="kkt-item" id="setting-timestamp-style-container">
                                <div class="kkt-item-label">时间戳位置</div>
                                <div class="kkt-item-control">
                                    <select id="setting-timestamp-style" style="border:none; background:transparent; text-align:right;">
                                        <option value="bubble">跟随气泡</option>
                                        <option value="avatar">头像下方</option>
                                    </select>
                                    <span class="kkt-arrow">›</span>
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">顶部显示在线状态</div>
                                <div class="kkt-item-control">
                                    <label class="kkt-switch">
                                        <input type="checkbox" id="setting-show-status">
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">聊天内显示状态更新消息</div>
                                <div class="kkt-item-control">
                                    <label class="kkt-switch">
                                        <input type="checkbox" id="setting-show-status-update-msg">
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div class="kkt-item">
                                <div class="kkt-item-label">气泡磨砂效果</div>
                                <div class="kkt-item-control">
                                    <label class="kkt-switch">
                                        <input type="checkbox" id="setting-bubble-blur">
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div class="kkt-item" style="flex-direction: column; align-items: stretch; padding-bottom: 15px;">
                                <div style="display: flex; justify-content: space-between; margin-bottom: 10px;">
                                    <div class="kkt-item-label">头像圆角</div>
                                    <span id="setting-avatar-radius-value" style="color: var(--primary-color); font-weight: bold;">50%</span>
                                </div>
                                <input type="range" id="setting-avatar-radius" min="0" max="50" step="1" value="50" style="width: 100%; accent-color: var(--primary-color);">
                            </div>
                        </div>

                        <!-- 气泡样式分组 -->
                        <div class="kkt-group" style="margin-top:15px;">
                            <div class="kkt-item">
                                <div class="kkt-item-label">自定义气泡样式</div>
                                <div class="kkt-item-control">
                                    <label class="kkt-switch">
                                        <input type="checkbox" id="setting-use-custom-css">
                                        <span class="kkt-slider"></span>
                                    </label>
                                </div>
                            </div>
                            <div class="kkt-item" style="display:block;">
                                 <div id="private-bubble-css-preview" class="bubble-css-preview" style="margin-bottom:10px;"></div>
                                 <div id="private-bubble-author-note" style="font-size: 12px; color: #999; margin-bottom: 5px; display: none;"></div>
                                 
                                 <!-- 私聊 CSS 搜索替换工具栏 -->
                                 <div class="textarea-edit-toolbar" id="private-css-toolbar">
                                    <div style="display:flex;gap:8px;align-items:center;justify-content:space-between;width:100%;"><button type="button" class="toolbar-toggle-btn" title="搜索与替换">
                                        <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line></svg>
                                    </button><button type="button" class="toolbar-toggle-btn toolbar-zoom-btn" title="放大编辑" data-zoom-ta="setting-custom-bubble-css" data-zoom-toolbar="private-css-toolbar"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="11" cy="11" r="8"></circle><line x1="21" y1="21" x2="16.65" y2="16.65"></line><line x1="11" y1="8" x2="11" y2="14"></line><line x1="8" y1="11" x2="14" y2="11"></line></svg></button><button type="button" class="toolbar-toggle-btn toolbar-selector-btn" title="选择器列表" style="margin-left:auto;"><svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="8" y1="6" x2="21" y2="6"></line><line x1="8" y1="12" x2="21" y2="12"></line><line x1="8" y1="18" x2="21" y2="18"></line><line x1="3" y1="6" x2="3.01" y2="6"></line><line x1="3" y1="12" x2="3.01" y2="12"></line><line x1="3" y1="18" x2="3.01" y2="18"></line></svg></button><button type="button" id="reset-custom-bubble-css-btn" class="btn btn-small btn-neutral" style="width:auto;height:30px;padding:0 13px;border-radius:15px;font-size:12px;background:#f1f3f4;color:#666;">重置</button></div>
                                    <div class="toolbar-main-box" style="display: none;">
                                        <div class="toolbar-search-row">
                                            <input type="text" class="toolbar-search-input" placeholder="搜索...">
                                            <span class="toolbar-match-count">0/0</span>
                                            <button type="button" class="toolbar-prev-btn" title="上一个">
                                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="18 15 12 9 6 15"></polyline></svg>
                                            </button>
                                            <button type="button" class="toolbar-next-btn" title="下一个">
                                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="6 9 12 15 18 9"></polyline></svg>
                                            </button>
                                            <button type="button" class="toolbar-expand-replace-btn" title="展开替换">
                                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="7 13 12 18 17 13"></polyline><polyline points="7 6 12 11 17 6"></polyline></svg>
                                            </button>
                                        </div>
                                        <div class="toolbar-replace-row" style="display: none;">
                                            <input type="text" class="toolbar-replace-input" placeholder="替换为...">
                                            <button type="button" class="toolbar-replace-btn" title="替换当前">
                                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"></line><polyline points="12 5 19 12 12 19"></polyline></svg>
                                            </button>
                                            <button type="button" class="toolbar-replace-all-btn" title="全部替换">
                                                <svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"></polyline><polyline points="1 20 1 14 7 14"></polyline><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"></path></svg>
                                            </button>
                                        </div>
                                    </div>
                                 </div>

                                 <textarea id="setting-custom-bubble-css" rows="4" placeholder="CSS代码..." style="width:100%; border:1px solid #eee; border-radius:8px; padding:5px;" disabled></textarea>
                                 <div style="display:flex; justify-content:flex-end; gap:5px; margin-top:5px; flex-wrap: wrap;">
                                     <select id="bubble-preset-select" style="width:78px;min-width:0;"><option value="">预设</option></select>
                                     <button type="button" id="apply-preset-btn" class="btn btn-small btn-primary" style="padding:4px 6px;">应用</button>
                                     <button type="button" id="save-preset-btn" class="btn btn-small" style="padding:4px 6px;">存</button>
                                     <button type="button" id="manage-presets-btn" class="btn btn-small" style="padding:4px 6px;">管</button>
                                     <button type="button" id="overwrite-preset-btn" class="btn btn-small" style="padding:4px 6px;" title="用当前代码覆盖下拉框里选中的预设">覆盖</button>
                                     <button type="button" id="export-preset-btn" class="btn btn-small" style="padding:4px 6px;">导出</button>
                                     <button type="button" id="import-preset-btn" class="btn btn-small" style="padding:4px 6px;">导入</button>
                                 </div>
                                 <label style="display:flex; justify-content:flex-end; align-items:center; gap:6px; margin-top:6px; font-size:12px; color:#888; cursor:pointer;" title="开启后，导入美化成功时会直接应用到当前聊天，不用再到下拉框里选">
                                     <span>导入后自动应用</span>
                                     <span class="kkt-switch" style="transform:scale(0.8); transform-origin:right center;">
                                         <input type="checkbox" class="bubble-import-autoapply-switch">
                                         <span class="kkt-slider"></span>
                                     </span>
                                 </label>
                                 <div id="quick-font-host-private"></div>
                                 <div id="style-gallery-host-private"></div>
                                 <div id="bubble-rotation-host-private"></div>
                            </div>
                        </div>
                    </div>

                    <button type="submit" class="btn btn-primary" style="margin-top:20px;">保存所有更改</button>
                </form>
            </div>
        </main>
`;

function injectChatSettingsHtml() {
    const container = document.getElementById('chat-settings-screen');
    if (container) {
        container.innerHTML = chatSettingsHtml;
    }
}
