const API_BASE = 'https://war-era-bot-qwbh.onrender.com';
const AUTH_FN_NAME = 'auth_check';
const TEMPLATE_FN_NAME = 'template_manager';
const ADMIN_CODE_SESSION_KEY = 'nova_admin_code_v1';

function hideSplashSafely() {
    const splash = document.getElementById('splashScreen');
    if (splash) {
        splash.classList.add('hidden');
        splash.style.display = 'none';
    }
}

function getSessionAdminCode() {
    try {
        return sessionStorage.getItem(ADMIN_CODE_SESSION_KEY) || '';
    } catch (e) {
        return '';
    }
}

function setSessionAdminCode(code) {
    try {
        if (code) sessionStorage.setItem(ADMIN_CODE_SESSION_KEY, code);
        else sessionStorage.removeItem(ADMIN_CODE_SESSION_KEY);
    } catch (e) {}
}

function isAdminAuthenticated() {
    return Boolean(getSessionAdminCode());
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
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);

        const res = await fetch(`${API_BASE}/run/${encodeURIComponent(AUTH_FN_NAME)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: enteredCode }),
            signal: controller.signal
        });
        clearTimeout(timer);

        const data = await res.json();
        const ok = Boolean(res.ok && data?.ok !== false && data?.result?.authorized);

        if (ok) {
            setSessionAdminCode(enteredCode);
            if (input) input.value = '';
        } else {
            setSessionAdminCode('');
        }

        if (typeof applyAccessPolicyUI === 'function') applyAccessPolicyUI();
        if (status) {
            status.innerText = ok
                ? 'تم تسجيل الدخول كمشرف بنجاح.'
                : (data?.result?.message || 'رمز الإدارة غير صحيح.');
        }
    } catch (err) {
        setSessionAdminCode('');
        if (typeof applyAccessPolicyUI === 'function') applyAccessPolicyUI();
        if (status) {
            status.innerText = err.name === 'AbortError'
                ? 'انتهت مهلة الاتصال بالسيرفر، حاول مرة أخرى.'
                : `تعذر الاتصال للتحقق: ${err.message}`;
        }
    }
}

function logoutAdmin() {
    setSessionAdminCode('');
    if (typeof applyAccessPolicyUI === 'function') applyAccessPolicyUI();
    const status = document.getElementById('statusText');
    if (status) status.innerText = 'تم تسجيل الخروج من وضع الإدارة.';
}

async function fetchTemplateFromManager() {
    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 12000);

        const res = await fetch(`${API_BASE}/run/${encodeURIComponent(TEMPLATE_FN_NAME)}?mode=get`, {
            signal: controller.signal
        });
        clearTimeout(timer);

        const data = await res.json();
        const tpl = data?.result?.template;

        if (res.ok && data?.ok !== false && tpl && Array.isArray(tpl.items)) {
            if (typeof trackedItems !== 'undefined') {
                trackedItems = tpl.items;
            }
            if (tpl.calib_image && typeof saveCalibImagePref === 'function') {
                saveCalibImagePref(tpl.calib_image);
            }
            if (typeof STORAGE_KEY !== 'undefined') {
                try { localStorage.setItem(STORAGE_KEY, JSON.stringify(tpl.items)); } catch (e) {}
            }
            if (typeof syncFilterUI === 'function') syncFilterUI();
            if (typeof renderItemsBar === 'function') renderItemsBar();
        }
    } catch (e) {
        // تجاهل الخطأ بهدوء حتى لا يعلّق دخول الموقع
    } finally {
        hideSplashSafely();
    }
}

async function pushSingleItemToTemplate(itemObj, showStatus = true) {
    const code = getSessionAdminCode();
    const status = document.getElementById('statusText');
    if (!code) {
        if (showStatus && status) status.innerText = 'يجب تسجيل الدخول كمشرف أولاً.';
        return;
    }

    try {
        const res = await fetch(`${API_BASE}/run/${encodeURIComponent(TEMPLATE_FN_NAME)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                code,
                mode: 'upsert_item',
                item: itemObj,
                calib_image: (typeof sharedCalibBase64 !== 'undefined' ? sharedCalibBase64 : null)
            })
        });
        const data = await res.json();
        if (showStatus && status) {
            status.innerText = data?.result?.ok
                ? `تم حفظ وتأمين العنصر "${itemObj.name}" في القالب.`
                : (data?.result?.message || 'تعذر حفظ العنصر في القالب.');
        }
    } catch (err) {
        if (showStatus && status) status.innerText = `خطأ أثناء تحديث القالب: ${err.message}`;
    }
}

async function removeSingleItemFromTemplate(itemId) {
    const code = getSessionAdminCode();
    if (!code) return;

    try {
        await fetch(`${API_BASE}/run/${encodeURIComponent(TEMPLATE_FN_NAME)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                code,
                mode: 'remove_item',
                id: itemId
            })
        });
    } catch (e) {}
}

setTimeout(hideSplashSafely, 2000);
