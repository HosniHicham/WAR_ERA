const AUTH_FN_NAME = 'auth_check';
const AUTH_SESSION_KEY = 'nova_admin_verified_v1';

const STORAGE_KEY = 'market_xy_plus_items_v1';
const CALIB_IMG_KEY = 'market_calib_image_v1';

const API_BASE = 'https://war-era-bot-qwbh.onrender.com';
const FN_NAME = 'func';

let image1 = null;
let image2 = null;
let calibImg = null;
let sharedCalibBase64 = loadCalibImagePref();
let drawMode = 'icon';
let isDragging = false;
let startPt = null;
let tempIconRect = null;
let tempNumRect = null;
let tempIconBase64 = null;
let editingIndex = null;

let trackedItems = loadTrackedItems();
let selectedFilterIds = new Set();
let scannedDraftItems = [];
let allMarketRows = [];

/* ---------------- 1) الشاشة الافتتاحية ---------------- */
function dismissSplash() {
    const splash = document.getElementById('splashScreen');
    if (splash) splash.classList.add('hidden');
}

function initSplashScreen() {
    setTimeout(() => {
        dismissSplash();
    }, 1500);
}

/* ---------------- 2) سياسة الدخول عبر auth_check ---------------- */
function isAdminAuthenticated() {
    try {
        return sessionStorage.getItem(AUTH_SESSION_KEY) === '1';
    } catch (e) {
        return false;
    }
}

function setAdminAuthenticated(flag) {
    try {
        if (flag) sessionStorage.setItem(AUTH_SESSION_KEY, '1');
        else sessionStorage.removeItem(AUTH_SESSION_KEY);
    } catch (e) {}
}

function applyAccessPolicyUI() {
    const admin = isAdminAuthenticated();
    document.body.classList.toggle('is-admin', admin);

    const badge = document.getElementById('roleBadge');
    const loginForm = document.getElementById('viewerLoginForm');

    if (badge) {
        badge.className = `access-badge ${admin ? 'role-admin' : 'role-viewer'}`;
        badge.innerText = admin ? 'وضع الإدارة (تعديل وإرسال مفعل)' : 'وضع الزائر (مشاهدة السوق فقط)';
    }
    if (loginForm) {
        loginForm.style.display = admin ? 'none' : 'flex';
    }
    if (!admin) {
        cancelCalibrator();
        renderConfirmPanel([]);
    }
}

async function loginAsAdmin() {
    const input = document.getElementById('adminPassInput');
    const status = document.getElementById('statusText');
    const enteredCode = String(input?.value || '').trim();

    if (!enteredCode) {
        if (status) status.innerText = 'يرجى إدخال رمز الإدارة.';
        return;
    }

    if (status) status.innerText = 'جاري التحقق من الرمز...';

    try {
        const res = await fetch(`${API_BASE}/run/${encodeURIComponent(AUTH_FN_NAME)}`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json'
            },
            body: JSON.stringify({ code: enteredCode })
        });

        const data = await res.json();
        const isAuthorized = Boolean(res.ok && data?.ok !== false && data?.result?.authorized);

        setAdminAuthenticated(isAuthorized);
        if (isAuthorized && input) input.value = '';
        applyAccessPolicyUI();

        if (status) {
            status.innerText = isAuthorized
                ? 'تم تسجيل الدخول كمشرف بنجاح.'
                : (data?.result?.message || 'رمز الإدارة غير صحيح.');
        }
    } catch (err) {
        setAdminAuthenticated(false);
        applyAccessPolicyUI();
        if (status) status.innerText = `تعذر الاتصال للتحقق: ${err.message}`;
    }
}

function logoutAdmin() {
    setAdminAuthenticated(false);
    applyAccessPolicyUI();
    const status = document.getElementById('statusText');
    if (status) status.innerText = 'تم تسجيل الخروج والعودة إلى وضع الزائر.';
}

/* ---------------- 3) التخزين والقالب المشترك ---------------- */
function loadCalibImagePref() {
    try {
        return localStorage.getItem(CALIB_IMG_KEY) || null;
    } catch (e) {
        return null;
    }
}

function saveCalibImagePref(b64) {
    sharedCalibBase64 = b64 || null;
    try {
        if (sharedCalibBase64) localStorage.setItem(CALIB_IMG_KEY, sharedCalibBase64);
        else localStorage.removeItem(CALIB_IMG_KEY);
    } catch (e) {}
}

function loadTrackedItems() {
    try {
        const saved = localStorage.getItem(STORAGE_KEY);
        if (saved) {
            const parsed = JSON.parse(saved);
            if (Array.isArray(parsed)) return parsed;
        }
    } catch (e) {}
    return [];
}

function saveTrackedItems(shouldSyncCloud = true) {
    try {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(trackedItems));
    } catch (e) {}
    syncFilterUI();
    renderItemsBar();
    if (shouldSyncCloud) syncTemplateToCloud(false);
}

async function loadSharedTemplateOnBoot() {
    try {
        const res = await fetch(`${API_BASE}/run/${encodeURIComponent(FN_NAME)}?action=get_template`);
        const data = await res.json();
        const tpl = data?.result?.template;

        if (res.ok && data.ok !== false && tpl) {
            if (Array.isArray(tpl.items) && tpl.items.length > 0) {
                trackedItems = tpl.items;
                try { localStorage.setItem(STORAGE_KEY, JSON.stringify(trackedItems)); } catch (e) {}
                syncFilterUI();
                renderItemsBar();
            }
            if (tpl.calib_image) {
                saveCalibImagePref(tpl.calib_image);
            }
        }
    } catch (e) {}
}

async function syncTemplateToCloud(showMessage = true) {
    if (!isAdminAuthenticated()) return;
    const status = document.getElementById('statusText');
    try {
        const payload = {
            action: 'save_template',
            items: trackedItems
        };
        if (sharedCalibBase64) payload.calib_image = sharedCalibBase64;

        const res = await fetch(`${API_BASE}/run/${encodeURIComponent(FN_NAME)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (showMessage && status) {
            status.innerText = res.ok && data.ok !== false
                ? `تمت مزامنة (${trackedItems.length}) عنصر للجميع.`
                : `تعذر مزامنة القالب: ${data.error || 'خطأ'}`;
        }
    } catch (e) {
        if (showMessage && status) status.innerText = `خطأ في المزامنة: ${e.message}`;
    }
}

async function resetSavedItems() {
    if (!isAdminAuthenticated()) return;
    localStorage.removeItem(STORAGE_KEY);
    saveCalibImagePref(null);
    trackedItems = [];
    selectedFilterIds.clear();
    editingIndex = null;
    syncFilterUI();
    renderItemsBar();
    await syncTemplateToCloud(false);
    document.getElementById('statusText').innerText = 'تم مسح القالب.';
}

/* ---------------- 4) الفلترة وعرض السوق الحالية (بدون كمية) ---------------- */
function getActiveItemsForSearch() {
    if (!selectedFilterIds || selectedFilterIds.size === 0) return trackedItems;
    return trackedItems.filter((item) => selectedFilterIds.has(item.id));
}

function syncFilterUI() {
    const track = document.getElementById('elasticFilterChips');
    const badge = document.getElementById('filterCounterBadge');
    if (!track) return;
    track.innerHTML = '';

    const validIds = new Set(trackedItems.map((i) => i.id));
    selectedFilterIds.forEach((id) => {
        if (!validIds.has(id)) selectedFilterIds.delete(id);
    });

    const isAll = selectedFilterIds.size === 0;

    const allPill = document.createElement('button');
    allPill.type = 'button';
    allPill.className = `elastic-pill${isAll ? ' active' : ''}`;
    allPill.innerHTML = `<span>الكل (${trackedItems.length})</span>`;
    allPill.onclick = () => clearFilterSelection();
    track.appendChild(allPill);

    trackedItems.forEach((item) => {
        const active = selectedFilterIds.has(item.id);
        const pill = document.createElement('button');
        pill.type = 'button';
        pill.className = `elastic-pill${active ? ' active' : ''}`;
        pill.innerHTML = `
            ${item.iconBase64 ? `<img src="${item.iconBase64}" alt="">` : ''}
            <span>${item.name}</span>
        `;
        pill.onclick = () => toggleFilterItem(item.id);
        track.appendChild(pill);
    });

    if (badge) badge.innerText = isAll ? 'الكل' : `مفلتر (${selectedFilterIds.size})`;
    renderMarketTable(allMarketRows);
}

function toggleFilterItem(id) {
    if (selectedFilterIds.has(id)) selectedFilterIds.delete(id);
    else selectedFilterIds.add(id);
    syncFilterUI();
    renderItemsBar();
}

function selectAllFilter() {
    selectedFilterIds = new Set(trackedItems.map((i) => i.id));
    syncFilterUI();
    renderItemsBar();
}

function clearFilterSelection() {
    selectedFilterIds.clear();
    syncFilterUI();
    renderItemsBar();
}

function renderMarketTable(rows) {
    const tbody = document.getElementById('marketTableBody');
    const countPill = document.getElementById('marketCountPill');
    if (!tbody) return;

    const activeItems = getActiveItemsForSearch();
    const activeNames = new Set(activeItems.map((i) => String(i.name || '').trim()));

    const filteredRows = (selectedFilterIds.size > 0 && Array.isArray(rows))
        ? rows.filter((r) => activeNames.has(String(r.name || '').trim()))
        : (Array.isArray(rows) ? rows : []);

    if (countPill) countPill.innerText = `${filteredRows.length} مادة`;

    tbody.innerHTML = '';
    if (filteredRows.length === 0) {
        tbody.innerHTML = `<tr><td colspan="3" style="text-align:center; color:#94a3b8;">لا توجد أسعار معروضة حالياً.</td></tr>`;
        return;
    }

    filteredRows.forEach((r) => {
        const tr = document.createElement('tr');
        tr.innerHTML = `
            <td><strong>${r.name}</strong></td>
            <td><span class="price-pill">${r.price ?? '—'}</span></td>
            <td style="color:#94a3b8; font-size:12px;">${r.updated_at ? new Date(r.updated_at).toLocaleString('ar-DZ') : '—'}</td>
        `;
        tbody.appendChild(tr);
    });
}

async function fetchSavedMarketItems() {
    const status = document.getElementById('statusText');
    try {
        const res = await fetch(`${API_BASE}/run/${encodeURIComponent(FN_NAME)}?action=list`);
        const data = await res.json();
        const rows = Array.isArray(data?.result?.rows) ? data.result.rows : [];

        if (!res.ok || data.ok === false) {
            if (status) status.innerText = `تعذر جلب السوق: ${data.error || 'خطأ'}`;
            return;
        }

        allMarketRows = rows;
        renderMarketTable(allMarketRows);
        if (status) status.innerText = `تم تحديث قائمة السوق (${rows.length} مادة).`;
    } catch (err) {
        if (status) status.innerText = `خطأ أثناء جلب السوق: ${err.message}`;
    }
}

/* ---------------- 5) أدوات المشرف: المعايرة والقراءة والإرسال ---------------- */
function renderItemsBar() {
    const bar = document.getElementById('configuredItemsBar');
    if (!bar) return;
    bar.innerHTML = '';

    trackedItems.forEach((item, idx) => {
        const chip = document.createElement('div');
        chip.className = 'item-chip';
        chip.innerHTML = `
            ${item.iconBase64 ? `<img src="${item.iconBase64}" alt="">` : ''}
            <span><strong>${item.name}</strong></span>
            <button type="button" class="btn-edit" onclick="editItem(${idx})">تعديل</button>
            <button type="button" class="btn-danger" onclick="deleteItem(${idx})">حذف</button>
        `;
        bar.appendChild(chip);
    });
}

function deleteItem(idx) {
    if (!isAdminAuthenticated()) return;
    const removed = trackedItems[idx];
    if (removed) selectedFilterIds.delete(removed.id);
    trackedItems.splice(idx, 1);
    saveTrackedItems(true);
}

function base64ToImage(b64) {
    return new Promise((resolve) => {
        if (!b64) return resolve(null);
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => resolve(null);
        img.src = b64;
    });
}

function imageToCompressedBase64(img, maxDim = 900, quality = 0.72) {
    const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
    const w = Math.max(1, Math.round(img.width * scale));
    const h = Math.max(1, Math.round(img.height * scale));
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/jpeg', quality);
}

async function resolveCalibSourceImage() {
    if (image2) return image2;
    if (image1) return image1;
    if (sharedCalibBase64) return await base64ToImage(sharedCalibBase64);
    return null;
}

async function openNewCalibrator() {
    if (!isAdminAuthenticated()) return;
    editingIndex = null;
    tempIconRect = null;
    tempNumRect = null;
    tempIconBase64 = null;
    document.getElementById('newItemName').value = '';
    document.getElementById('searchRadius').value = 220;
    document.getElementById('calibTitle').innerText = 'تحديد الأيقونة ومستطيل السعر';
    document.getElementById('saveCalibBtn').innerText = 'حفظ العنصر';
    document.getElementById('calibPanel').classList.add('active');

    const src = await resolveCalibSourceImage();
    if (src) loadCalibImageFromImg(src);
}

async function editItem(idx) {
    if (!isAdminAuthenticated()) return;
    const item = trackedItems[idx];
    if (!item) return;

    editingIndex = idx;
    document.getElementById('newItemName').value = item.name || '';
    document.getElementById('searchRadius').value = item.searchRadiusPx || 220;
    document.getElementById('calibTitle').innerText = `تعديل العنصر: ${item.name}`;
    document.getElementById('saveCalibBtn').innerText = 'حفظ التعديل';

    tempIconRect = item.iconRect ? { ...item.iconRect } : null;
    tempIconBase64 = item.iconBase64 || null;
    const base = tempIconRect || { x: 0, y: 0, w: 0, h: 0 };
    tempNumRect = item.priceOffset ? {
        x: base.x + item.priceOffset.dx,
        y: base.y + item.priceOffset.dy,
        w: item.priceOffset.w,
        h: item.priceOffset.h
    } : null;

    document.getElementById('calibPanel').classList.add('active');
    const src = await resolveCalibSourceImage();
    if (src) loadCalibImageFromImg(src);
    else redrawCalibCanvas();
}

function cancelCalibrator() {
    editingIndex = null;
    tempIconRect = null;
    tempNumRect = null;
    tempIconBase64 = null;
    const panel = document.getElementById('calibPanel');
    if (panel) panel.classList.remove('active');
}

function setDrawMode(mode) {
    drawMode = mode;
    const badge = document.getElementById('drawModeBadge');
    if (badge) {
        badge.innerText = mode === 'icon' ? 'الوضع: أيقونة العنصر' : 'الوضع: مستطيل السعر';
    }
}

function loadCalibImageFromImg(img) {
    calibImg = img;
    const canvas = document.getElementById('calibCanvas');
    const maxW = Math.min(860, window.innerWidth - 80);
    const scale = Math.min(1, maxW / img.width);
    canvas.width = Math.round(img.width * scale);
    canvas.height = Math.round(img.height * scale);
    redrawCalibCanvas();
}

function drawRectOnCanvas(ctx, rect, color, label, active) {
    if (!rect) return;
    const x = rect.x * ctx.canvas.width;
    const y = rect.y * ctx.canvas.height;
    const w = rect.w * ctx.canvas.width;
    const h = rect.h * ctx.canvas.height;
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = active ? 3 : 1.5;
    if (!active) ctx.setLineDash([4, 3]);
    ctx.strokeRect(x, y, w, h);
    if (label) {
        ctx.fillStyle = color;
        ctx.font = 'bold 11px Cairo, sans-serif';
        ctx.fillText(label, x + 2, Math.max(12, y - 3));
    }
    ctx.restore();
}

function redrawCalibCanvas() {
    const canvas = document.getElementById('calibCanvas');
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!calibImg) return;
    ctx.drawImage(calibImg, 0, 0, canvas.width, canvas.height);
    drawRectOnCanvas(ctx, tempIconRect, '#38bdf8', 'أيقونة', drawMode === 'icon');
    drawRectOnCanvas(ctx, tempNumRect, '#f59e0b', 'سعر', drawMode === 'num');
}

function getCanvasRelativePos(e) {
    const canvas = document.getElementById('calibCanvas');
    const rect = canvas.getBoundingClientRect();
    const cx = e.touches ? e.touches[0].clientX : e.clientX;
    const cy = e.touches ? e.touches[0].clientY : e.clientY;
    return {
        x: Math.max(0, Math.min(1, (cx - rect.left) / rect.width)),
        y: Math.max(0, Math.min(1, (cy - rect.top) / rect.height))
    };
}

function initCalibEvents() {
    const canvas = document.getElementById('calibCanvas');
    if (!canvas) return;

    canvas.addEventListener('pointerdown', (e) => {
        if (!calibImg || !isAdminAuthenticated()) return;
        isDragging = true;
        startPt = getCanvasRelativePos(e);
    });

    canvas.addEventListener('pointermove', (e) => {
        if (!isDragging || !startPt) return;
        const cur = getCanvasRelativePos(e);
        const r = {
            x: Math.min(startPt.x, cur.x),
            y: Math.min(startPt.y, cur.y),
            w: Math.abs(cur.x - startPt.x),
            h: Math.abs(cur.y - startPt.y)
        };
        if (drawMode === 'icon') tempIconRect = r;
        else tempNumRect = r;
        redrawCalibCanvas();
    });

    window.addEventListener('pointerup', () => {
        if (!isDragging) return;
        isDragging = false;
        if (drawMode === 'icon' && tempIconRect && tempIconRect.w > 0.008 && tempIconRect.h > 0.008 && calibImg) {
            const sx = Math.round(tempIconRect.x * calibImg.width);
            const sy = Math.round(tempIconRect.y * calibImg.height);
            const sw = Math.max(1, Math.round(tempIconRect.w * calibImg.width));
            const sh = Math.max(1, Math.round(tempIconRect.h * calibImg.height));
            const ic = document.createElement('canvas');
            ic.width = sw;
            ic.height = sh;
            ic.getContext('2d').drawImage(calibImg, sx, sy, sw, sh, 0, 0, sw, sh);
            tempIconBase64 = ic.toDataURL('image/png');
        }
    });
}

function saveCalibratedItem() {
    if (!isAdminAuthenticated()) return;
    const name = document.getElementById('newItemName').value.trim() || `عنصر #${trackedItems.length + 1}`;
    const radius = parseInt(document.getElementById('searchRadius').value, 10) || 220;

    const iconRect = (tempIconRect && tempIconRect.w > 0.004 && tempIconRect.h > 0.004) ? { ...tempIconRect } : null;
    const numRect = (tempNumRect && tempNumRect.w > 0.004 && tempNumRect.h > 0.004) ? { ...tempNumRect } : null;

    if (!numRect) {
        alert('يرجى سحب مستطيل السعر أولاً.');
        return;
    }

    const base = iconRect || { x: 0, y: 0, w: 0, h: 0 };
    const priceOffset = {
        dx: numRect.x - base.x,
        dy: numRect.y - base.y,
        w: numRect.w,
        h: numRect.h
    };
    const iconRelPrice = (iconRect && iconRect.w > 0 && iconRect.h > 0) ? {
        rx: (numRect.x - iconRect.x) / iconRect.w,
        ry: (numRect.y - iconRect.y) / iconRect.h,
        rw: numRect.w / iconRect.w,
        rh: numRect.h / iconRect.h
    } : null;

    const existingId = (editingIndex !== null && trackedItems[editingIndex]) ? trackedItems[editingIndex].id : 'item_' + Date.now();

    const itemObj = {
        id: existingId,
        name,
        iconBase64: tempIconBase64 || null,
        iconRect,
        priceOffset,
        qtyOffset: null,
        iconRelPrice,
        iconRelQty: null,
        searchRadiusPx: radius
    };

    if (calibImg) saveCalibImagePref(imageToCompressedBase64(calibImg));

    if (editingIndex !== null && trackedItems[editingIndex]) trackedItems[editingIndex] = itemObj;
    else trackedItems.push(itemObj);

    saveTrackedItems(true);
    cancelCalibrator();
}

function scanRegionForTemplate(gData, imgW, imgH, tData, tw, th, minX, maxX, minY, maxY, stepY, stepX, targetX, targetY, penaltyWeight) {
    let bestX = targetX;
    let bestY = targetY;
    let bestScore = Infinity;
    const sampleStep = Math.max(1, Math.floor(Math.min(tw, th) / 8));

    for (let y = minY; y <= maxY; y += stepY) {
        for (let x = minX; x <= maxX; x += stepX) {
            let diff = 0;
            let samples = 0;
            for (let py = 0; py < th; py += sampleStep) {
                for (let px = 0; px < tw; px += sampleStep) {
                    const ti = (py * tw + px) * 4;
                    const gi = ((y + py) * imgW + (x + px)) * 4;
                    diff += Math.abs(tData[ti] - gData[gi]) +
                            Math.abs(tData[ti + 1] - gData[gi + 1]) +
                            Math.abs(tData[ti + 2] - gData[gi + 2]);
                    samples++;
                }
            }
            const distPenalty = (Math.abs(x - targetX) + Math.abs(y - targetY)) * penaltyWeight;
            const score = (diff / (samples * 3)) + distPenalty;
            if (score < bestScore) {
                bestScore = score;
                bestX = x;
                bestY = y;
            }
        }
    }
    return { x: bestX, y: bestY, score: bestScore };
}

function buildTemplateData(templateImg, tw, th) {
    const tCanvas = document.createElement('canvas');
    tCanvas.width = tw;
    tCanvas.height = th;
    const tCtx = tCanvas.getContext('2d');
    tCtx.drawImage(templateImg, 0, 0, tw, th);
    return tCtx.getImageData(0, 0, tw, th).data;
}

function findIconByXYAndSize(img, item, templateImg) {
    if (!item.iconRect) return { x: 0, y: 0, w: 0, h: 0, found: false };
    const targetX = Math.round(item.iconRect.x * img.width);
    const targetY = Math.round(item.iconRect.y * img.height);
    const baseW = Math.max(8, Math.round(item.iconRect.w * img.width));
    const iconAspect = templateImg && templateImg.width > 0
        ? (templateImg.height / templateImg.width)
        : ((item.iconRect.h * img.height) / Math.max(1, baseW));
    const baseH = Math.max(8, Math.round(baseW * iconAspect));

    if (!templateImg) return { x: targetX, y: targetY, w: baseW, h: baseH, found: false };

    const gCanvas = document.createElement('canvas');
    gCanvas.width = img.width;
    gCanvas.height = img.height;
    const gCtx = gCanvas.getContext('2d');
    gCtx.drawImage(img, 0, 0, img.width, img.height);
    const gData = gCtx.getImageData(0, 0, img.width, img.height).data;

    const radX = Math.min(180, item.searchRadiusPx || 220);
    const radY = item.searchRadiusPx || 220;
    const tData0 = buildTemplateData(templateImg, baseW, baseH);

    let best = {
        ...scanRegionForTemplate(
            gData, img.width, img.height, tData0, baseW, baseH,
            Math.max(0, targetX - radX), Math.min(img.width - baseW, targetX + radX),
            Math.max(0, targetY - radY), Math.min(img.height - baseH, targetY + radY),
            2, 2, targetX, targetY, 0.02
        ),
        w: baseW,
        h: baseH
    };

    for (const sc of [0.8, 1.0, 1.2]) {
        const tw = Math.max(10, Math.round(baseW * sc));
        const th = Math.max(10, Math.round(tw * iconAspect));
        if (tw >= img.width || th >= img.height) continue;
        const tData = buildTemplateData(templateImg, tw, th);
        const scan = scanRegionForTemplate(
            gData, img.width, img.height, tData, tw, th,
            0, Math.max(0, img.width - tw), 0, Math.max(0, img.height - th),
            3, 3, targetX, targetY, 0.001
        );
        if (scan.score < best.score) best = { x: scan.x, y: scan.y, score: scan.score, w: tw, h: th };
    }

    return { x: best.x, y: best.y, w: best.w, h: best.h, found: best.score < 58 };
}

function cropPriceCanvas(img, foundPos, item) {
    const rel = item.iconRelPrice;
    const offset = item.priceOffset;
    let rx, ry, rw, rh;

    if (rel) {
        rx = rel.rx; ry = rel.ry; rw = rel.rw; rh = rel.rh;
    } else if (item.iconRect && item.iconRect.w > 0 && item.iconRect.h > 0) {
        rx = offset.dx / item.iconRect.w;
        ry = offset.dy / item.iconRect.h;
        rw = offset.w / item.iconRect.w;
        rh = offset.h / item.iconRect.h;
    } else {
        const x = Math.max(0, Math.round(foundPos.x + offset.dx * img.width));
        const y = Math.max(0, Math.round(foundPos.y + offset.dy * img.height));
        const w = Math.max(8, Math.min(img.width - x, Math.round(offset.w * img.width)));
        const h = Math.max(8, Math.min(img.height - y, Math.round(offset.h * img.height)));
        const c = document.createElement('canvas');
        c.width = w; c.height = h;
        c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
        return c;
    }

    const x = Math.max(0, Math.round(foundPos.x + rx * foundPos.w));
    const y = Math.max(0, Math.round(foundPos.y + ry * foundPos.h));
    const w = Math.max(8, Math.min(img.width - x, Math.round(rw * foundPos.w)));
    const h = Math.max(8, Math.min(img.height - y, Math.round(rh * foundPos.h)));
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, x, y, w, h, 0, 0, w, h);
    return c;
}

function parsePureNumber(rawText) {
    if (!rawText) return null;
    const cleaned = rawText.replace(/,/g, '.').trim();
    const match = cleaned.match(/(\d+(?:\.\d+)?)\s*([kK])?/);
    if (!match) return null;
    const baseVal = parseFloat(match[1]);
    if (!Number.isFinite(baseVal)) return null;
    return baseVal * (match[2] ? 1000 : 1);
}

function prepareForOCR(sourceCanvas, scale = 5, borderPx = 24) {
    const innerW = Math.max(1, sourceCanvas.width * scale);
    const innerH = Math.max(1, sourceCanvas.height * scale);
    const outCanvas = document.createElement('canvas');
    outCanvas.width = innerW + borderPx * 2;
    outCanvas.height = innerH + borderPx * 2;
    const oCtx = outCanvas.getContext('2d');
    oCtx.fillStyle = '#ffffff';
    oCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);

    const tempCanvas = document.createElement('canvas');
    tempCanvas.width = innerW;
    tempCanvas.height = innerH;
    const tCtx = tempCanvas.getContext('2d');
    tCtx.imageSmoothingEnabled = true;
    tCtx.imageSmoothingQuality = 'high';
    tCtx.drawImage(sourceCanvas, 0, 0, innerW, innerH);

    const imgData = tCtx.getImageData(0, 0, innerW, innerH);
    const d = imgData.data;
    for (let i = 0; i < d.length; i += 4) {
        const maxCh = Math.max(d[i], d[i + 1], d[i + 2]);
        const inv = 255 - maxCh;
        const val = Math.min(255, Math.max(0, (inv - 95) * 2.3 + 128));
        d[i] = d[i + 1] = d[i + 2] = val;
    }
    tCtx.putImageData(imgData, 0, 0);
    oCtx.drawImage(tempCanvas, borderPx, borderPx);
    return outCanvas.toDataURL('image/png');
}

function renderConfirmPanel(draftItems) {
    scannedDraftItems = draftItems;
    const panel = document.getElementById('confirmPanel');
    const list = document.getElementById('confirmItemsList');
    const logBox = document.getElementById('sendLogBox');
    if (!panel || !list) return;

    if (!draftItems || draftItems.length === 0 || !isAdminAuthenticated()) {
        panel.classList.remove('active');
        list.innerHTML = '';
        return;
    }

    panel.classList.add('active');
    if (logBox) { logBox.style.display = 'none'; logBox.textContent = ''; }
    list.innerHTML = '';

    draftItems.forEach((d, idx) => {
        const hasValidPrice = d.price !== null && d.price !== undefined && Number.isFinite(Number(d.price));
        const box = document.createElement('div');
        box.className = 'confirm-item-box';
        box.innerHTML = `
            <div class="confirm-item-top">
                <span>${d.name} ${!hasValidPrice ? '<small style="color:#f87171;">(غير مقروء)</small>' : ''}</span>
                <label style="font-size:11px; color:#cbd5e1; cursor:pointer; display:flex; align-items:center; gap:4px; margin:0;">
                    <input type="checkbox" class="confirm-check" data-idx="${idx}" ${hasValidPrice ? 'checked' : ''} />
                    إرسال
                </label>
            </div>
            <label style="font-size:11px; color:#94a3b8; display:flex; align-items:center; gap:6px; direction:ltr;">
                السعر:
                <input type="number" step="any" class="confirm-price" data-idx="${idx}" value="${d.price ?? ''}" style="flex:1;" />
            </label>
        `;
        list.appendChild(box);
    });
}

async function confirmAndSendToTable() {
    if (!isAdminAuthenticated()) return;
    const sendBtn = document.getElementById('btnConfirmSend');
    const logBox = document.getElementById('sendLogBox');
    const status = document.getElementById('statusText');

    const itemsToSend = [];
    document.querySelectorAll('.confirm-check').forEach((chk) => {
        if (!chk.checked) return;
        const idx = Number(chk.dataset.idx);
        const base = scannedDraftItems[idx];
        if (!base) return;

        const priceEl = document.querySelector(`.confirm-price[data-idx="${idx}"]`);
        const priceVal = priceEl && priceEl.value.trim() !== '' ? Number(priceEl.value.trim()) : null;
        if (priceVal === null || !Number.isFinite(priceVal)) return;

        itemsToSend.push({
            name: String(base.name || '').trim(),
            price: priceVal
        });
    });

    if (itemsToSend.length === 0) {
        status.innerText = 'لا توجد عناصر محددة (✓) بسعر صالح للإرسال.';
        return;
    }

    if (sendBtn) sendBtn.disabled = true;
    status.innerText = `جاري تحديث (${itemsToSend.length}) عنصر في جدول السوق...`;

    try {
        const res = await fetch(`${API_BASE}/run/${encodeURIComponent(FN_NAME)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ action: 'upsert', items: itemsToSend })
        });
        const data = await res.json();
        if (logBox) {
            logBox.style.display = 'block';
            logBox.textContent = JSON.stringify(data, null, 2);
        }
        if (res.ok && data.ok !== false) {
            status.innerText = `تم تحديث جدول السوق (${itemsToSend.length}) عنصر بنجاح.`;
            await fetchSavedMarketItems();
        } else {
            status.innerText = `تعذر تحديث الجدول: ${data.error || 'خطأ'}`;
        }
    } catch (err) {
        status.innerText = `خطأ في الاتصال: ${err.message}`;
    } finally {
        if (sendBtn) sendBtn.disabled = false;
    }
}

async function readDirectNumbers(onlyChanged = false) {
    if (!isAdminAuthenticated()) return;
    const status = document.getElementById('statusText');
    renderConfirmPanel([]);

    if (!image2) {
        status.innerText = 'يرجى اختيار صورة السوق الحالية أولاً.';
        return;
    }
    if (onlyChanged && !image1) {
        status.innerText = 'اختر صورة السوق السابقة للمقارنة.';
        return;
    }

    const targets = getActiveItemsForSearch();
    if (targets.length === 0) {
        status.innerText = 'لا توجد عناصر محددة.';
        return;
    }

    status.innerText = `جاري مسح (${targets.length}) عنصر...`;
    const worker = await Tesseract.createWorker('eng');
    await worker.setParameters({
        tessedit_char_whitelist: '0123456789.kK',
        tessedit_pageseg_mode: Tesseract.PSM.SINGLE_LINE
    });

    const drafts = [];
    for (const item of targets) {
        const tplImg = await base64ToImage(item.iconBase64);
        const found2 = findIconByXYAndSize(image2, item, tplImg);
        const crop2 = cropPriceCanvas(image2, found2, item);
        const res2 = await worker.recognize(prepareForOCR(crop2));
        const newPrice = parsePureNumber(res2.data.text.trim());

        let oldPrice = null;
        if (image1) {
            const found1 = findIconByXYAndSize(image1, item, tplImg);
            const crop1 = cropPriceCanvas(image1, found1, item);
            const res1 = await worker.recognize(prepareForOCR(crop1));
            oldPrice = parsePureNumber(res1.data.text.trim());
        }

        const changed = image1
            ? ((oldPrice !== null && newPrice !== null) ? Math.abs(newPrice - oldPrice) > 1e-9 : (newPrice !== null || oldPrice !== null))
            : true;

        if (onlyChanged && image1 && !changed) continue;
        drafts.push({ name: item.name, price: newPrice });
    }

    await worker.terminate();
    renderConfirmPanel(drafts);
    status.innerText = drafts.length > 0
        ? `تمت قراءة (${drafts.length}) عنصر. راجعها وأكد الإرسال.`
        : 'لا توجد تغيرات رقمية بين الصورتين.';
}

/* ---------------- التهيئة عند فتح الصفحة ---------------- */
document.getElementById('imgInput1')?.addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = (ev) => { const im = new Image(); im.onload = () => image1 = im; im.src = ev.target.result; };
    r.readAsDataURL(f);
});

document.getElementById('imgInput2')?.addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = (ev) => {
        const im = new Image();
        im.onload = () => {
            image2 = im;
            if (!sharedCalibBase64) saveCalibImagePref(imageToCompressedBase64(im));
            if (document.getElementById('calibPanel')?.classList.contains('active')) loadCalibImageFromImg(im);
        };
        im.src = ev.target.result;
    };
    r.readAsDataURL(f);
});

document.getElementById('calibImgInput')?.addEventListener('change', (e) => {
    const f = e.target.files[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = (ev) => {
        const im = new Image();
        im.onload = () => {
            saveCalibImagePref(imageToCompressedBase64(im));
            loadCalibImageFromImg(im);
        };
        im.src = ev.target.result;
    };
    r.readAsDataURL(f);
});

document.getElementById('adminPassInput')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') loginAsAdmin();
});

initSplashScreen();
applyAccessPolicyUI();
initCalibEvents();
syncFilterUI();
renderItemsBar();
loadSharedTemplateOnBoot();
fetchSavedMarketItems();
