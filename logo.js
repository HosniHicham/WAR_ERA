// ضع هنا إما رابط صورة مباشر (https://...) أو كود Base64 (data:image/png;base64,... أو data:image/jpeg;base64,...)
const LOGO_SOURCE = '1000159612.jpg';

(function applyBrandLogo() {
    const src = String(LOGO_SOURCE || '').trim();
    if (!src) return;

    // 1) تعيين أيقونة الموقع (Favicon)
    let iconLink = document.querySelector('link[rel="icon"]');
    if (!iconLink) {
        iconLink = document.createElement('link');
        iconLink.rel = 'icon';
        document.head.appendChild(iconLink);
    }
    iconLink.href = src;

    // 2) تطبيق اللوقو على العناصر المخصصة للشعار في الصفحة
    function updateLogoElements() {
        document.querySelectorAll('[data-brand-logo]').forEach((img) => {
            img.src = src;
        });
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', updateLogoElements);
    } else {
        updateLogoElements();
    }
})();
