const GATEWAY_URL = 'https://war-era-bot-qwbh.onrender.com'; // استبدله برابط خادم البوابة
const AUTH_FUNCTION_NAME = 'auth_manager';
const SESSION_USER_KEY = 'platform_session_user_v1';
const REQUEST_TIMEOUT_MS = 12000;

function saveSessionUser(user) {
    try {
        if (user) {
            sessionStorage.setItem(SESSION_USER_KEY, JSON.stringify(user));
        } else {
            sessionStorage.removeItem(SESSION_USER_KEY);
        }
    } catch (e) {}
}

function getSessionUser() {
    try {
        const raw = sessionStorage.getItem(SESSION_USER_KEY);
        return raw ? JSON.parse(raw) : null;
    } catch (e) {
        return null;
    }
}

function enterGuestSession() {
    const guestUser = {
        id: null,
        username: 'زائر',
        role: 'guest',
        is_guest: true
    };
    saveSessionUser(guestUser);
    return guestUser;
}

async function callGatewayFunction(fnName, bodyPayload = {}) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
        const res = await fetch(`${GATEWAY_URL}/run/${encodeURIComponent(fnName)}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(bodyPayload),
            signal: controller.signal
        });

        const data = await res.json();
        if (!res.ok || data?.ok === false) {
            return {
                ok: false,
                message: data?.error || data?.result?.message || 'تعذر تنفيذ الطلب على الخادم.'
            };
        }

        return data?.result || { ok: false, message: 'استجابة غير متوقعة من الخادم.' };
    } catch (err) {
        return {
            ok: false,
            message: err?.name === 'AbortError'
                ? 'انتهت مهلة الاتصال بالخادم، حاول مرة أخرى.'
                : `خطأ في الاتصال بالخادم: ${err.message}`
        };
    } finally {
        clearTimeout(timer);
    }
}

async function verifyLoginCredentials(username, password) {
    const cleanUsername = String(username || '').trim();
    const cleanPassword = String(password || '');

    if (!cleanUsername || !cleanPassword) {
        return { ok: false, message: 'يرجى إدخال اسم المستخدم وكلمة المرور.' };
    }

    const res = await callGatewayFunction(AUTH_FUNCTION_NAME, {
        action: 'login',
        username: cleanUsername,
        password: cleanPassword
    });

    if (res?.ok && res?.user) {
        saveSessionUser({ ...res.user, is_guest: false });
    }

    return res;
}

async function registerNewAccount(username, password) {
    const cleanUsername = String(username || '').trim();
    const cleanPassword = String(password || '');

    if (!cleanUsername || !cleanPassword) {
        return { ok: false, message: 'يرجى إدخال اسم المستخدم وكلمة المرور.' };
    }

    const res = await callGatewayFunction(AUTH_FUNCTION_NAME, {
        action: 'register',
        username: cleanUsername,
        password: cleanPassword
    });

    if (res?.ok && res?.user) {
        saveSessionUser({ ...res.user, is_guest: false });
    }

    return res;
}

function logoutSession() {
    saveSessionUser(null);
}
