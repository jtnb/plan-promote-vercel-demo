(() => {
  const DEV_BYPASS_KEY = 'pp_dev_bypass';

  function isLocalRuntime() {
    return window.location.protocol === 'file:' ||
      ['', 'localhost', '127.0.0.1'].includes(window.location.hostname);
  }

  function enableDevBypass() {
    if (!isLocalRuntime()) {
      console.warn('Dev bypass ใช้ได้เฉพาะ file://, localhost หรือ 127.0.0.1');
      return false;
    }
    localStorage.setItem(DEV_BYPASS_KEY, '1');
    const params = new URLSearchParams(window.location.search);
    params.set('dev', '1');
    window.location.search = params.toString();
    return true;
  }

  function disableDevBypass() {
    localStorage.removeItem(DEV_BYPASS_KEY);
    const url = new URL(window.location.href);
    url.searchParams.delete('dev');
    url.hash = '';
    window.location.href = url.toString();
    return true;
  }

  function resolveDevBypass() {
    const params = new URLSearchParams(window.location.search);
    const requested = params.get('dev') === '1' || window.location.hash === '#dev';
    if (!isLocalRuntime()) {
      localStorage.removeItem(DEV_BYPASS_KEY);
      return false;
    }
    if (requested) localStorage.setItem(DEV_BYPASS_KEY, '1');
    return requested || localStorage.getItem(DEV_BYPASS_KEY) === '1';
  }

  function toggleTableNav(event) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    const menu = document.getElementById('tableNavMenu');
    const btn = document.getElementById('tableNavBtn');
    if (!menu || !btn) return;
    const shouldOpen = menu.hidden;
    menu.hidden = !shouldOpen;
    btn.setAttribute('aria-expanded', String(shouldOpen));
  }

  function selectTableMode(event, mode) {
    event?.preventDefault?.();
    event?.stopPropagation?.();
    const safeMode = mode === 'annual' ? 'annual' : 'promote';
    localStorage.setItem('pp_table_mode', safeMode);
    localStorage.setItem('pp_page', 'table');
    document.querySelectorAll('[data-table-mode]').forEach(btn => {
      const active = btn.dataset.tableMode === safeMode;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-checked', String(active));
    });
    document.getElementById('tableNavMenu')?.setAttribute('hidden', '');
    document.getElementById('tableNavBtn')?.setAttribute('aria-expanded', 'false');
    document.querySelectorAll('.page').forEach(page => page.classList.remove('active'));
    document.getElementById('page-table')?.classList.add('active');
    document.querySelectorAll('[data-page]').forEach(navBtn => navBtn.classList.remove('active'));
    document.getElementById('tableNavBtn')?.classList.add('active');
    const promoteView = document.getElementById('tablePromoteView');
    const annualView = document.getElementById('tableAnnualView');
    if (promoteView) promoteView.hidden = safeMode !== 'promote';
    if (annualView) annualView.hidden = safeMode !== 'annual';
  }

  function closeTableNavOnOutsideClick(event) {
    if (event.target.closest?.('#tableNavDropdown')) return;
    const menu = document.getElementById('tableNavMenu');
    const btn = document.getElementById('tableNavBtn');
    if (menu) menu.hidden = true;
    if (btn) btn.setAttribute('aria-expanded', 'false');
  }

  function renderStaticDateLabels() {
    const now = new Date();
    const year = now.getFullYear();
    const quarter = Math.floor(now.getMonth() / 3) + 1;
    const dateLabel = now.toLocaleDateString('th-TH', {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
      year: 'numeric',
    });
    const quarterEl = document.getElementById('loginQuarterLabel');
    const dateEl = document.getElementById('loginScheduleDate');
    const yearEl = document.getElementById('copyrightYear');
    if (quarterEl) quarterEl.textContent = `Promotion Schedule - Q${quarter}/${year}`;
    if (dateEl) dateEl.textContent = dateLabel;
    if (yearEl) yearEl.textContent = String(year);
  }

  window.__PP_DEV_BYPASS = resolveDevBypass();
  window.enablePlanPromoteDevBypass = enableDevBypass;
  window.disablePlanPromoteDevBypass = disableDevBypass;
  window.__ppToggleTableNav = window.__ppToggleTableNav || toggleTableNav;
  window.__ppSelectTableMode = window.__ppSelectTableMode || selectTableMode;

  document.addEventListener('DOMContentLoaded', () => {
    renderStaticDateLabels();
    document.getElementById('tableNavBtn')?.addEventListener('click', event => {
      event.stopImmediatePropagation();
      window.__ppToggleTableNav?.(event);
    });
    document.querySelectorAll('[data-table-mode]').forEach(btn => {
      btn.addEventListener('click', event => {
        event.stopImmediatePropagation();
        window.__ppSelectTableMode?.(event, btn.dataset.tableMode);
      });
    });
    document.addEventListener('click', closeTableNavOnOutsideClick);
  });
})();
