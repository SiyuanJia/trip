const STORAGE_KEY = 'trip-home-state-v1';
const CHECKIN_REDIRECT_KEY = 'trip-home-open-panel';
const CHECKIN_MESSAGE_KEY = 'trip-home-checkin-message';
const CHECKIN_INTENT_KEY = 'trip-home-checkin-intent';
const FEED_DESCRIPTIONS = [
    '从凌晨连轴转的写字楼逃逸，任爱琴海的风吹拂裙摆。在平行的数字时空，允许自己，彻底停下.',
    '速食时代，一切轻易。挽手仰望，百年石室的阴影下，我们确认了一种久违的笃定。',
    '课本里的历史太薄。当我接住这片初雪，指尖触到了六百年前真实的微凉。'
];
const CHECKIN_GROUPS = [
    { id: 'group-1', title: '蓝顶教堂', coordinate: '希腊 圣托里尼', subtitle: 'Santorini / Greece', image: './img/1.jpg', description: FEED_DESCRIPTIONS[0] },
    { id: 'group-2', title: '圣心教堂', coordinate: '广州 圣心教堂', subtitle: 'Cathedral / Wedding Travel', image: './img/2.jpg', description: FEED_DESCRIPTIONS[1] },
    { id: 'group-3', title: '红墙庭院', coordinate: '北京 故宫', subtitle: 'Courtyard / Hanfu Portrait', image: './img/3.1.jpg', description: FEED_DESCRIPTIONS[2] }
];

function createId(prefix) {
    return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function clone(value) {
    return JSON.parse(JSON.stringify(value));
}

function createDefaultState() {
    return {
        coin: { initialBalance: 100 },
        ledger: [{ id: 'initial-balance', kind: 'initial', amount: 0, label: '初始飞行币', createdAt: Date.now(), meta: { balance: 100 } }],
        checkinGroups: clone(CHECKIN_GROUPS),
        gallery: [],
        feedUploads: []
    };
}

const DEFAULT_STATE = createDefaultState();

function normalizeCheckinGroups(groups) {
    const defaultIds = new Set(CHECKIN_GROUPS.map((group) => group.id));
    const customGroups = Array.isArray(groups) ? groups.filter((group) => group && !defaultIds.has(group.id)) : [];
    return [...clone(CHECKIN_GROUPS), ...customGroups];
}

function loadAppState() {
    const defaultState = createDefaultState();
    try {
        const raw = localStorage.getItem(STORAGE_KEY);
        if (!raw) return defaultState;
        const parsed = JSON.parse(raw);
        return {
            coin: parsed.coin || defaultState.coin,
            ledger: Array.isArray(parsed.ledger) && parsed.ledger.length ? parsed.ledger : defaultState.ledger,
            checkinGroups: normalizeCheckinGroups(parsed.checkinGroups),
            gallery: Array.isArray(parsed.gallery) ? parsed.gallery : [],
            feedUploads: Array.isArray(parsed.feedUploads) ? parsed.feedUploads : []
        };
    } catch {
        return defaultState;
    }
}

function saveAppState(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function computeBalance(state) {
    return state.coin.initialBalance + state.ledger.reduce((sum, entry) => sum + (entry.amount || 0), 0);
}

function addLedgerEntry(state, entry) {
    state.ledger.unshift({ id: createId('ledger'), createdAt: Date.now(), ...entry });
    return state;
}

function hasEnoughCoins(state, cost = 50) {
    return computeBalance(state) >= cost;
}

function createGalleryItemFromCheckin({ group, image, remark = '', sourceType = 'checkin-flow', status = 'done' }) {
    return {
        id: createId('gallery'),
        title: group.title,
        caption: remark || `在「${group.title}」生成的打卡同款`,
        images: [image],
        createdAt: Date.now(),
        sourceGroupId: group.id,
        remark,
        sourceType,
        status
    };
}

function createPendingGalleryItem({ group, remark = '', sourceType = 'checkin-flow' }) {
    return {
        id: createId('gallery'),
        title: group.title,
        caption: remark || `正在为「${group.title}」生成同款打卡照`,
        images: [group.image],
        createdAt: Date.now(),
        sourceGroupId: group.id,
        remark,
        sourceType,
        status: 'pending'
    };
}

function updateGalleryItem(state, itemId, patch) {
    const target = state.gallery.find((item) => item.id === itemId);
    if (!target) return null;
    Object.assign(target, patch);
    return target;
}

function setPendingCheckinIntent(intent) {
    localStorage.setItem(CHECKIN_INTENT_KEY, JSON.stringify(intent));
}

function consumePendingPanelRedirect() {
    try {
        const panelName = localStorage.getItem(CHECKIN_REDIRECT_KEY);
        if (!panelName) return '';
        localStorage.removeItem(CHECKIN_REDIRECT_KEY);
        return panelName;
    } catch {
        return '';
    }
}

function consumePendingCheckinIntent() {
    try {
        const raw = localStorage.getItem(CHECKIN_INTENT_KEY);
        if (!raw) return null;
        localStorage.removeItem(CHECKIN_INTENT_KEY);
        return JSON.parse(raw);
    } catch {
        return null;
    }
}

function consumePendingCheckinMessage() {
    try {
        const message = localStorage.getItem(CHECKIN_MESSAGE_KEY);
        if (!message) return '';
        localStorage.removeItem(CHECKIN_MESSAGE_KEY);
        return message;
    } catch {
        return '';
    }
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function prepareImageForStorage(file) {
    return new Promise((resolve, reject) => {
        const image = new Image();
        const objectUrl = URL.createObjectURL(file);
        image.onload = () => {
            try {
                const maxDimension = 1400;
                const scale = Math.min(1, maxDimension / Math.max(image.naturalWidth, image.naturalHeight));
                const width = Math.max(1, Math.round(image.naturalWidth * scale));
                const height = Math.max(1, Math.round(image.naturalHeight * scale));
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
                const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
                URL.revokeObjectURL(objectUrl);
                resolve(dataUrl);
            } catch (error) {
                URL.revokeObjectURL(objectUrl);
                reject(error);
            }
        };
        image.onerror = () => {
            URL.revokeObjectURL(objectUrl);
            reject(new Error('Image load failed'));
        };
        image.src = objectUrl;
    });
}

function isQuotaExceededError(error) {
    return error && (
        error.name === 'QuotaExceededError' ||
        error.name === 'NS_ERROR_DOM_QUOTA_REACHED' ||
        error.code === 22 ||
        error.code === 1014
    );
}
