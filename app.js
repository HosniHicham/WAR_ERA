const TEMPLATE_FN_NAME = 'template_manager';

function getSessionAdminCode() {
  try {
    return sessionStorage.getItem('nova_admin_code_v1') || '';
  } catch (e) {
    return '';
  }
}

async function fetchTemplateFromManager() {
  try {
    const res = await fetch(`${API_BASE}/run/${encodeURIComponent(TEMPLATE_FN_NAME)}?mode=get`);
    const data = await res.json();
    const tpl = data?.result?.template;
    if (res.ok && data?.ok !== false && tpl && Array.isArray(tpl.items)) {
      trackedItems = tpl.items;
      if (tpl.calib_image) saveCalibImagePref(tpl.calib_image);
      try { localStorage.setItem(STORAGE_KEY, JSON.stringify(trackedItems)); } catch (e) {}
      syncFilterUI();
      renderItemsBar();
    }
  } catch (e) {}
}

async function pushSingleItemToTemplate(itemObj, showStatus = true) {
  const code = getSessionAdminCode();
  const status = document.getElementById('statusText');
  if (!code) return;

  try {
    const res = await fetch(`${API_BASE}/run/${encodeURIComponent(TEMPLATE_FN_NAME)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code,
        mode: 'upsert_item',
        item: itemObj,
        calib_image: sharedCalibBase64 || null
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
  await fetch(`${API_BASE}/run/${encodeURIComponent(TEMPLATE_FN_NAME)}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      mode: 'remove_item',
      id: itemId
    })
  });
}
