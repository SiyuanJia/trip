const featureButtons = Array.from(document.querySelectorAll('.feature-button'));
const panelBackdrop = document.getElementById('home-panel-backdrop');
const panel = document.getElementById('home-panel');
const panelTitle = document.getElementById('home-panel-title');
const panelBody = document.getElementById('home-panel-body');
const panelCloseButton = document.getElementById('home-panel-close');
const userFeedRoot = document.getElementById('user-feed-root');
const appScreen = document.querySelector('.app-screen');
const feedLightbox = document.getElementById('feed-lightbox');
const feedLightboxImage = document.getElementById('feed-lightbox-image');
const feedLightboxClose = document.getElementById('feed-lightbox-close');
const CHECKIN_COST = 50;
const CHECKIN_API_URL = 'https://trip-pic-ezdbnnqshe.cn-hongkong.fcapp.run/checkin-image';
const CHECKIN_GENERATION_NOTICE = '图片生成预计2-3分钟，等待期间可以继续浏览其他页面，图片生成后会存入图册，避免刷新或关闭网页，可能造成任务中断。';
let appState = loadAppState();
let activePanelName = '';
let toastTimer = 0;

function syncActiveButton(panelName) {
    featureButtons.forEach((button) => button.classList.toggle('active', button.dataset.panel === panelName));
}

function openPanel(panelName) {
    activePanelName = panelName;
    panel.classList.add('is-open');
    panelBackdrop.classList.add('is-open');
    panel.setAttribute('aria-hidden', 'false');
    syncActiveButton(panelName);
    renderPanel(panelName);
}

function closePanel() {
    activePanelName = '';
    panel.classList.remove('is-open');
    panelBackdrop.classList.remove('is-open');
    panel.setAttribute('aria-hidden', 'true');
    featureButtons.forEach((button) => button.classList.remove('active'));
}

function renderPanel(panelName) {
    if (panelName === 'checkin') renderCheckinPanel();
    if (panelName === 'gallery') renderGalleryPanel();
    if (panelName === 'upload') renderUploadPanel();
    if (panelName === 'coins') renderCoinsPanel();
}

function refreshPanel(panelName) {
    appState = loadAppState();
    if (activePanelName === panelName) {
        renderPanel(panelName);
    }
}

function showToast(message) {
    let toast = document.getElementById('app-toast');
    if (!toast) {
        toast = document.createElement('div');
        toast.id = 'app-toast';
        toast.className = 'app-toast';
        toast.setAttribute('role', 'status');
        document.body.appendChild(toast);
    }
    toast.textContent = message;
    toast.classList.add('is-visible');
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
        toast.classList.remove('is-visible');
    }, 3600);
}

function findCheckinGroup(groupId) {
    return appState.checkinGroups.find((item) => item.id === groupId) || CHECKIN_GROUPS.find((item) => item.id === groupId) || null;
}

function getCheckinDisplayTitle(group) {
    return group.coordinate || group.title;
}

function getInitialCheckinStatus(message = '') {
    if (!message || message.startsWith('已进入')) {
        return CHECKIN_GENERATION_NOTICE;
    }
    return message;
}

async function imageToDataUrl(src) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        image.onload = () => {
            try {
                const maxDimension = 1400;
                const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
                const width = Math.max(1, Math.round((image.naturalWidth || image.width) * scale));
                const height = Math.max(1, Math.round((image.naturalHeight || image.height) * scale));
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const context = canvas.getContext('2d');
                if (!context) {
                    throw new Error('Canvas unavailable');
                }
                context.fillStyle = '#ffffff';
                context.fillRect(0, 0, width, height);
                context.drawImage(image, 0, 0, width, height);
                resolve(canvas.toDataURL('image/jpeg', 0.82));
            } catch (error) {
                reject(error);
            }
        };
        image.onerror = () => reject(new Error('Scene image load failed'));
        image.src = src;
    });
}

async function getSceneImageDataUrl(image) {
    if (!image) {
        throw new Error('Scene image missing');
    }
    if (image.startsWith('data:')) {
        return image;
    }
    return imageToDataUrl(image);
}

async function getSceneImagePayload(group) {
    return {
        sceneImageDataUrl: await getSceneImageDataUrl(group.image)
    };
}

function flushUiFrame() {
    return new Promise((resolve) => {
        window.requestAnimationFrame(() => {
            window.setTimeout(resolve, 0);
        });
    });
}

async function generateCheckinImage({ group, selfieDataUrl, remark }) {
    const scenePayload = await getSceneImagePayload(group);
    let response = null;
    try {
        response = await fetch(CHECKIN_API_URL, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                ...scenePayload,
                selfieDataUrl,
                groupId: group.id,
                groupTitle: group.title,
                remark
            })
        });
    } catch {
        throw new Error('生成请求连接失败，请稍后重试。');
    }
    let payload = null;
    try {
        payload = await response.json();
    } catch {
        throw new Error('Invalid API response');
    }
    if (!response.ok) {
        throw new Error(payload && payload.error && payload.error.message ? payload.error.message : 'Generation request failed');
    }
    if (!payload || !payload.image) {
        throw new Error('Generated image missing');
    }
    return {
        image: payload.image,
        downloadName: payload.downloadName || `${group.title}-打卡同款.jpg`
    };
}

function triggerImageDownload(src, filename) {
    const link = document.createElement('a');
    link.href = src;
    link.download = filename || 'checkin-result.jpg';
    document.body.appendChild(link);
    link.click();
    link.remove();
}

function requestCheckIn(group) {
    if (!hasEnoughCoins(appState, CHECKIN_COST)) {
        openPanel('coins');
        return;
    }
    openPanel('checkin');
    renderCheckinFlow(group);
}

function startCheckinFlow(groupId, statusMessage = '') {
    const group = findCheckinGroup(groupId);
    if (!group) return;
    openPanel('checkin');
    renderCheckinFlow(group, { statusMessage });
}

function renderCheckinPanel(statusMessage = '') {
    panelTitle.textContent = '打卡';
    panelBody.innerHTML = `
        <p class="panel-caption">选择一个目的地，上传正面整洁自拍照，即可生成同款打卡照片。备注可填写具体要求，也可以留空。</p>
        ${statusMessage ? `<p class="status-message">${escapeHtml(statusMessage)}</p>` : ''}
        <div class="checkin-list">
            ${appState.checkinGroups.map((group) => `
                <article class="checkin-card">
                    <div class="checkin-card-media">
                        <img src="${escapeHtml(group.image)}" alt="${escapeHtml(group.title)}">
                    </div>
                    <div>
                        <div class="checkin-card-title">${escapeHtml(getCheckinDisplayTitle(group))}</div>
                        <p class="checkin-card-desc">${escapeHtml(group.description)}</p>
                        <button class="panel-inline-action" type="button" data-checkin-id="${escapeHtml(group.id)}">打卡同款</button>
                    </div>
                </article>
            `).join('')}
        </div>
    `;
    panelBody.querySelectorAll('[data-checkin-id]').forEach((button) => {
        button.addEventListener('click', () => {
            const group = findCheckinGroup(button.dataset.checkinId);
            if (group) requestCheckIn(group);
        });
    });
}

function renderGeneratedResult(result, group, remark = '') {
    return `
        <div class="checkin-result">
            <div class="checkin-result-frame">
                <img src="${escapeHtml(result.image)}" alt="${escapeHtml(group.title)} 打卡同款结果">
            </div>
            <div class="checkin-result-meta">
                <div class="checkin-card-title">${escapeHtml(group.title)}</div>
                <p class="gallery-item-desc">${escapeHtml(remark || '已生成同款打卡照，可下载保存，并在图册中查看。')}</p>
            </div>
            <div class="checkin-result-actions">
                <button class="panel-inline-action" type="button" data-download-checkin="${escapeHtml(result.image)}" data-download-name="${escapeHtml(result.downloadName || `${group.title}-打卡同款.jpg`)}">下载图片</button>
                <button class="panel-inline-action" type="button" data-open-gallery="true">查看图册</button>
            </div>
            <p class="status-message">可在图册中查看。</p>
        </div>
    `;
}

function renderCheckinFlow(group, uiState = {}) {
    const statusMessage = getInitialCheckinStatus(uiState.statusMessage || '');
    const resultMarkup = uiState.result ? renderGeneratedResult(uiState.result, group, uiState.remark || '') : '';
    panelTitle.textContent = '打卡';
    panelBody.innerHTML = `
        <div class="checkin-flow-head">
            <div class="checkin-card-media checkin-card-media--hero">
                <img src="${escapeHtml(group.image)}" alt="${escapeHtml(group.title)}">
            </div>
            <div class="checkin-flow-copy">
                <div class="checkin-card-title">${escapeHtml(getCheckinDisplayTitle(group))}</div>
                <p class="checkin-card-desc">${escapeHtml(group.description)}</p>
            </div>
        </div>
        <form id="checkin-flow-form" class="upload-form checkin-flow-form">
            <p class="upload-hint">请上传正面整洁自拍照。提交后会在图册创建生成中记录，并占用 50 枚飞行币；如生成失败会自动退回。</p>
            <p id="checkin-flow-status" class="status-message" ${statusMessage ? '' : 'hidden'}>${escapeHtml(statusMessage)}</p>
            <div>
                <label class="upload-field-label" for="checkin-selfie">自拍照片</label>
                <input id="checkin-selfie" class="upload-file" type="file" accept="image/*">
            </div>
            <div>
                <label class="upload-field-label" for="checkin-remark">备注栏（可选）</label>
                <textarea id="checkin-remark" class="upload-textarea" placeholder="例如：希望光线更柔和、构图更靠近海边、服饰颜色更简洁。">${escapeHtml(uiState.remark || '')}</textarea>
            </div>
            <div id="checkin-selfie-preview">${uiState.previewMarkup || ''}</div>
            <div class="checkin-flow-actions">
                <p class="coin-rule">确认后可离开此页继续浏览，结果会自动更新到图册。</p>
                <button id="checkin-submit" class="upload-submit" type="submit">确认生成</button>
            </div>
        </form>
        ${resultMarkup}
    `;

    const form = document.getElementById('checkin-flow-form');
    const input = document.getElementById('checkin-selfie');
    const remarkInput = document.getElementById('checkin-remark');
    const preview = document.getElementById('checkin-selfie-preview');
    const status = document.getElementById('checkin-flow-status');
    const submitButton = document.getElementById('checkin-submit');
    let previewFile = uiState.previewFile || null;
    let isSubmitting = false;

    function setCheckinStatus(message = '') {
        status.textContent = message;
        status.hidden = !message;
    }

    function setSubmitting(nextValue) {
        isSubmitting = nextValue;
        if (submitButton) {
            submitButton.disabled = nextValue;
            submitButton.textContent = nextValue ? '正在生成…' : '确认生成';
        }
        if (input) input.disabled = nextValue;
        if (remarkInput) remarkInput.disabled = nextValue;
    }

    input.addEventListener('change', () => {
        if (previewFile) {
            URL.revokeObjectURL(previewFile.url);
        }
        const file = (input.files || [])[0];
        if (!file) {
            previewFile = null;
            preview.innerHTML = '';
            setCheckinStatus(CHECKIN_GENERATION_NOTICE);
            return;
        }
        previewFile = { file, url: URL.createObjectURL(file) };
        preview.innerHTML = renderUploadPreview([previewFile]);
        setCheckinStatus(CHECKIN_GENERATION_NOTICE);
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (isSubmitting) {
            return;
        }
        if (!previewFile) {
            setCheckinStatus('请先上传正面整洁自拍照。');
            return;
        }
        const latestState = loadAppState();
        appState = latestState;
        if (!hasEnoughCoins(appState, CHECKIN_COST)) {
            openPanel('coins');
            return;
        }
        let pendingItemId = '';
        let didReserveCoins = false;
        try {
            setSubmitting(true);
            setCheckinStatus('正在准备景点图与自拍图，请稍候…');
            await flushUiFrame();
            const selfieDataUrl = await prepareImageForStorage(previewFile.file);
            const remark = remarkInput.value.trim();
            const sourceType = group.id.startsWith('upload-') ? 'feed-upload' : 'checkin-flow';
            const nextState = clone(appState);
            const pendingItem = createPendingGalleryItem({ group, remark, sourceType });
            pendingItemId = pendingItem.id;
            nextState.gallery.unshift(pendingItem);
            addLedgerEntry(nextState, {
                kind: 'reserve-checkin',
                amount: -CHECKIN_COST,
                label: '打卡同款生成中',
                meta: { groupId: group.id, groupTitle: group.title, galleryItemId: pendingItemId, remark }
            });
            saveAppState(nextState);
            appState = nextState;
            didReserveCoins = true;
            openPanel('gallery');
            showToast('已加入图册生成队列，您可以继续浏览。');
            await flushUiFrame();
            const result = await generateCheckinImage({ group, selfieDataUrl, remark });
            const completedState = loadAppState();
            updateGalleryItem(completedState, pendingItemId, {
                caption: remark || `在「${group.title}」生成的打卡同款`,
                images: [result.image],
                status: 'done',
                completedAt: Date.now(),
                downloadName: result.downloadName || `${group.title}-打卡同款.jpg`
            });
            const ledgerEntry = completedState.ledger.find((entry) => entry.meta && entry.meta.galleryItemId === pendingItemId);
            if (ledgerEntry) {
                ledgerEntry.kind = 'consume-checkin';
                ledgerEntry.label = '打卡同款生成';
            }
            saveAppState(completedState);
            appState = completedState;
            refreshPanel('gallery');
            showToast('同款照片已生成，可在图册查看。');
        } catch (error) {
            if (isQuotaExceededError(error)) {
                setCheckinStatus('图片过大或本地存储空间不足，请换小一点的图片后重试。');
                return;
            }
            if (error && error.message === 'Image load failed') {
                setCheckinStatus('图片处理失败，请重新上传。');
                return;
            }
            if (error && error.message === 'Canvas unavailable') {
                setCheckinStatus('当前环境暂不支持图片转换，请换一个浏览器重试。');
                return;
            }
            if (error && error.message === 'Scene image load failed') {
                setCheckinStatus('景点图片加载失败，请稍后重试。');
                return;
            }
            if (pendingItemId) {
                const failedState = loadAppState();
                updateGalleryItem(failedState, pendingItemId, {
                    caption: error && error.message ? error.message : '生成失败，请稍后重试。',
                    status: 'failed',
                    failedAt: Date.now()
                });
                if (didReserveCoins) {
                    addLedgerEntry(failedState, {
                        kind: 'refund-checkin',
                        amount: CHECKIN_COST,
                        label: '打卡失败退回',
                        meta: { groupId: group.id, groupTitle: group.title, galleryItemId: pendingItemId }
                    });
                }
                saveAppState(failedState);
                appState = failedState;
                refreshPanel('gallery');
                showToast('生成失败，飞行币已退回。');
                return;
            }
            setCheckinStatus(error && error.message ? error.message : '生成失败，请稍后重试。');
        } finally {
            setSubmitting(false);
        }
    });

    panelBody.querySelectorAll('[data-download-checkin]').forEach((button) => {
        button.addEventListener('click', () => triggerImageDownload(button.dataset.downloadCheckin, button.dataset.downloadName));
    });
    panelBody.querySelectorAll('[data-open-gallery]').forEach((button) => {
        button.addEventListener('click', () => openPanel('gallery'));
    });
}

function renderGalleryPanel() {
    panelTitle.textContent = '图册';
    if (!appState.gallery.length) {
        panelBody.innerHTML = '<p class="empty-panel-copy">您打卡同款的记录存放在这里</p>';
        return;
    }
    panelBody.innerHTML = `
        <div class="gallery-list">
            ${appState.gallery.map((item) => {
                const status = item.status || 'done';
                const statusLabel = status === 'pending' ? '生成中' : status === 'failed' ? '生成失败' : '';
                return `
                <article class="gallery-item gallery-item--${escapeHtml(status)}">
                    <img src="${escapeHtml(item.images[0])}" alt="${escapeHtml(item.title)}">
                    ${statusLabel ? `<div class="gallery-item-status">${escapeHtml(statusLabel)}</div>` : ''}
                    <div class="gallery-item-title">${escapeHtml(item.title)}</div>
                    <p class="gallery-item-desc">${escapeHtml(item.caption)}</p>
                </article>
                `;
            }).join('')}
        </div>
    `;
}

function renderUploadPreview(files) {
    if (!files.length) return '';
    return `
        <div class="upload-preview-list">
            ${files.map((file) => `
                <div class="upload-preview-item">
                    <img src="${escapeHtml(file.url)}" alt="上传预览">
                </div>
            `).join('')}
        </div>
    `;
}

function renderUploadPanel(statusMessage = '') {
    panelTitle.textContent = '上传';
    panelBody.innerHTML = `
        <form id="upload-form" class="upload-form">
            <p class="upload-hint">上传美图可获得 10 个飞行币。支持 1–2 张风景图，上传成功后会追加到首页 feed 最下方。</p>
            <p id="upload-status" class="status-message" ${statusMessage ? '' : 'hidden'}>${escapeHtml(statusMessage)}</p>
            <div>
                <label class="upload-field-label" for="upload-title">景点名称</label>
                <input id="upload-title" class="upload-input" type="text" placeholder="给这组风景起一个名字">
            </div>
            <div>
                <label class="upload-field-label" for="upload-images">风景图片</label>
                <input id="upload-images" class="upload-file" type="file" accept="image/*" multiple>
            </div>
            <div>
                <label class="upload-field-label" for="upload-description">图片描述</label>
                <textarea id="upload-description" class="upload-textarea" placeholder="写下这组风景的描述，后续会展示在首页 feed 与打卡频道。"></textarea>
            </div>
            <div id="upload-preview"></div>
            <button class="upload-submit" type="submit">上传并领取飞行币</button>
        </form>
    `;

    const form = document.getElementById('upload-form');
    const input = document.getElementById('upload-images');
    const titleInput = document.getElementById('upload-title');
    const description = document.getElementById('upload-description');
    const preview = document.getElementById('upload-preview');
    const status = document.getElementById('upload-status');
    let previewFiles = [];

    function setUploadStatus(message = '') {
        status.textContent = message;
        status.hidden = !message;
    }

    input.addEventListener('change', () => {
        previewFiles.forEach((file) => URL.revokeObjectURL(file.url));
        const selected = Array.from(input.files || []);
        if (selected.length > 2) {
            previewFiles = [];
            input.value = '';
            preview.innerHTML = '';
            setUploadStatus('最多上传 2 张图片，请重新选择。');
            return;
        }
        previewFiles = selected.map((file) => ({ file, url: URL.createObjectURL(file) }));
        preview.innerHTML = renderUploadPreview(previewFiles);
        setUploadStatus('');
    });

    form.addEventListener('submit', async (event) => {
        event.preventDefault();
        const files = previewFiles.slice(0, 2);
        const title = titleInput.value.trim();
        const text = description.value.trim();
        if (!title) {
            setUploadStatus('请先填写景点名称。');
            return;
        }
        if (!files.length) {
            setUploadStatus('请先上传 1–2 张风景图。');
            return;
        }
        if (!text) {
            setUploadStatus('请补充一段描述文案。');
            return;
        }
        try {
            setUploadStatus('正在上传，请稍候…');
            const images = await Promise.all(files.map(({ file }) => prepareImageForStorage(file)));
            const nextState = clone(appState);
            const item = {
                id: createId('upload'),
                title,
                description: text,
                images,
                createdAt: Date.now()
            };
            nextState.feedUploads.unshift(item);
            nextState.checkinGroups.push({
                id: item.id,
                title: item.title,
                subtitle: 'User Upload',
                image: item.images[0],
                description: text
            });
            addLedgerEntry(nextState, {
                kind: 'earn-upload',
                amount: 10,
                label: '上传美图奖励',
                meta: { uploadId: item.id }
            });
            saveAppState(nextState);
            appState = nextState;
            setUploadStatus('感谢您的贡献，已上传成功。');
            renderUserFeed('感谢您的贡献，已上传成功。');
            setTimeout(() => {
                closePanel();
                requestAnimationFrame(scrollToUserFeed);
            }, 450);
        } catch (error) {
            if (isQuotaExceededError(error)) {
                setUploadStatus('图片过大或本地存储空间不足，请换小一点的图片后重试。');
                return;
            }
            if (error && error.message === 'Image load failed') {
                setUploadStatus('图片处理失败，请重新上传。');
                return;
            }
            setUploadStatus('上传失败，请重试。');
        }
    });
}

function renderCoinsPanel() {
    panelTitle.textContent = '飞行币';
    const balance = computeBalance(appState);
    panelBody.innerHTML = `
        <div class="coin-balance">
            <span class="coin-balance-label">当前余额</span>
            <div class="coin-balance-value">${balance} 枚飞行币</div>
            <p class="coin-rule">打卡同款每次消耗 50 枚，上传美图每次获得 10 枚。</p>
        </div>
        <div class="coin-ledger">
            ${appState.ledger.map((entry) => {
                const amount = entry.amount || 0;
                const amountText = amount > 0 ? `+${amount}` : amount < 0 ? `${amount}` : '100';
                const amountClass = amount > 0 ? 'is-positive' : amount < 0 ? 'is-negative' : '';
                return `
                    <article class="coin-entry">
                        <div>
                            <div class="gallery-item-title">${escapeHtml(entry.label)}</div>
                            <p class="gallery-item-desc">${new Date(entry.createdAt).toLocaleString('zh-CN', { hour12: false })}</p>
                        </div>
                        <div class="coin-entry-amount ${amountClass}">${amountText}</div>
                    </article>
                `;
            }).join('')}
        </div>
    `;
}

function createFeedGallery(images, idBase) {
    const galleryId = `${idBase}-track`;
    const hasMultiple = images.length > 1;
    return `
        <div class="story-gallery" aria-label="用户上传照片组">
            ${hasMultiple ? `<button class="story-gallery-nav story-gallery-nav--prev" type="button" data-scroll-target="${galleryId}" data-direction="prev">‹</button>` : ''}
            <div class="story-gallery-viewport">
                <div id="${galleryId}" class="story-gallery-track">
                    ${images.map((image, index) => `
                        <button class="story-gallery-card" type="button" aria-label="上传图片 ${index + 1}" data-expandable="true" data-feed-expand-src="${escapeHtml(image)}" data-feed-expand-alt="上传风景图 ${index + 1}">
                            <span class="story-image-frame">
                                <img src="${escapeHtml(image)}" alt="上传风景图 ${index + 1}">
                            </span>
                        </button>
                    `).join('')}
                </div>
            </div>
            ${hasMultiple ? `<button class="story-gallery-nav story-gallery-nav--next" type="button" data-scroll-target="${galleryId}" data-direction="next">›</button>` : ''}
            <span class="story-avatar" aria-hidden="true"></span>
        </div>
    `;
}

function bindScrollButtons(root = document) {
    root.querySelectorAll('[data-scroll-target]').forEach((button) => {
        button.addEventListener('click', () => {
            const track = document.getElementById(button.dataset.scrollTarget);
            if (!track) return;
            const direction = button.dataset.direction === 'prev' ? -1 : 1;
            track.scrollBy({ left: track.clientWidth * direction, behavior: 'smooth' });
        });
    });
}

function openFeedLightbox(src, alt) {
    if (!feedLightbox || !feedLightboxImage || !src) return;
    feedLightboxImage.src = src;
    feedLightboxImage.alt = alt || '放大预览';
    feedLightbox.hidden = false;
    document.body.style.overflow = 'hidden';
}

function closeFeedLightbox() {
    if (!feedLightbox || !feedLightboxImage) return;
    feedLightbox.hidden = true;
    feedLightboxImage.src = '';
    feedLightboxImage.alt = '放大预览';
    document.body.style.overflow = '';
}

function bindExpandableFeedImages(root = document) {
    root.querySelectorAll('[data-feed-expand-src]').forEach((card) => {
        card.addEventListener('click', () => openFeedLightbox(card.dataset.feedExpandSrc, card.dataset.feedExpandAlt || '放大预览'));
    });
}

function scrollToUserFeed() {
    if (!appScreen) return;
    appScreen.scrollTo({ top: Math.max(userFeedRoot.offsetTop - 18, 0), behavior: 'smooth' });
}

function renderUserFeed(notice = '') {
    if (!appState.feedUploads.length) {
        userFeedRoot.innerHTML = '<p class="user-feed-empty">上传你的风景图后，新内容会继续流入首页的底部 feed。</p>';
        return;
    }
    userFeedRoot.innerHTML = `${notice ? `<p class="user-feed-notice">${escapeHtml(notice)}</p>` : ''}` + appState.feedUploads.map((item, index) => `
        <div>
            <div class="story-divider"></div>
            <section class="story-preview story-preview--third">
                <div class="story-visual">
                    ${createFeedGallery(item.images, `upload-${index}`)}
                </div>
                <div class="story-location">${escapeHtml(item.title)}</div>
                <div class="story-meta">
                    <div class="story-copy">
                        <p>${escapeHtml(item.description)}</p>
                    </div>
                    <button class="story-cta" type="button" data-checkin-upload-id="${escapeHtml(item.id)}">打卡同款</button>
                </div>
            </section>
        </div>
    `).join('');
    bindScrollButtons(userFeedRoot);
    bindExpandableFeedImages(userFeedRoot);
    userFeedRoot.querySelectorAll('[data-checkin-upload-id]').forEach((button) => {
        button.addEventListener('click', () => {
            const target = appState.checkinGroups.find((group) => group.id === button.dataset.checkinUploadId);
            if (target) requestCheckIn(target);
        });
    });
    if (notice) {
        window.clearTimeout(renderUserFeed.noticeTimer);
        renderUserFeed.noticeTimer = window.setTimeout(() => renderUserFeed(''), 2200);
    }
}

featureButtons.forEach((button) => {
    button.addEventListener('click', () => openPanel(button.dataset.panel));
});
panelBackdrop.addEventListener('click', closePanel);
panelCloseButton.addEventListener('click', closePanel);
if (feedLightbox && feedLightboxClose) {
    feedLightboxClose.addEventListener('click', closeFeedLightbox);
    feedLightbox.addEventListener('click', (event) => {
        if (event.target === feedLightbox || event.target === feedLightboxImage) {
            closeFeedLightbox();
        }
    });
}
document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
        closePanel();
        closeFeedLightbox();
    }
});

renderUserFeed();
bindScrollButtons();
const pendingPanel = consumePendingPanelRedirect();
const pendingCheckinIntent = consumePendingCheckinIntent();
const pendingCheckinMessage = consumePendingCheckinMessage();
if (pendingPanel === 'checkin' && pendingCheckinIntent && pendingCheckinIntent.groupId) {
    startCheckinFlow(pendingCheckinIntent.groupId, pendingCheckinMessage || '');
} else if (pendingPanel) {
    openPanel(pendingPanel);
    if (pendingPanel === 'checkin' && pendingCheckinMessage) {
        renderCheckinPanel(pendingCheckinMessage);
    }
}
