(() => {
  const CONSENT_KEY = 'kl_cookie_consent_v1';
  if (!window.location.protocol.startsWith('http')) return;

  let triggerEl = null;

  function readConsent() {
    try {
      const raw = localStorage.getItem(CONSENT_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function hideHeroNotice() {
    const heroNotice = document.getElementById('kl-hero-cookie');
    if (heroNotice) heroNotice.hidden = true;
  }

  function removeBanner() {
    const existing = document.getElementById('kl-cookie-banner');
    if (existing) existing.remove();
    if (triggerEl && typeof triggerEl.focus === 'function') {
      triggerEl.focus();
      triggerEl = null;
    }
  }

  function writeConsent(preferences) {
    const payload = {
      essential: true,
      preferences: Boolean(preferences),
      updated_at: new Date().toISOString(),
    };
    try {
      localStorage.setItem(CONSENT_KEY, JSON.stringify(payload));
    } catch {}
    document.cookie = `kl_cookie_consent=${preferences ? 'all' : 'essential'}; Path=/; Max-Age=15552000; SameSite=Lax`;
    if (!preferences) {
      try {
        localStorage.removeItem('kl_theme');
      } catch {}
    }
    hideHeroNotice();
    removeBanner();
  }

  function renderBanner(forceFocus = false) {
    if (document.getElementById('kl-cookie-banner')) return;

    const bar = document.createElement('div');
    bar.id = 'kl-cookie-banner';
    bar.className = 'kl-cookie-banner';
    bar.setAttribute('role', 'region');
    bar.setAttribute('aria-label', 'Cookie and storage preferences');

    const inner = document.createElement('div');
    inner.className = 'wrap kl-wrap kl-cookie-banner__inner';

    const text = document.createElement('p');
    text.className = 'kl-cookie-banner__text';
    const lead = document.createElement('strong');
    lead.textContent = 'Cookies & local storage: ';
    text.append(
      lead,
      document.createTextNode(
        'Davalath Printers uses strictly necessary cookies for sign-in and private order access, with zero third-party ad or analytics trackers. '
      )
    );
    const policyLink = document.createElement('a');
    policyLink.href = '/cookies.html';
    policyLink.textContent = 'Cookie Policy';
    text.append(policyLink, document.createTextNode(' · '));
    const privLink = document.createElement('a');
    privLink.href = '/privacy.html';
    privLink.textContent = 'Privacy Policy';
    text.append(privLink);

    const actions = document.createElement('div');
    actions.className = 'kl-cookie-banner__actions';

    const btnEssential = document.createElement('button');
    btnEssential.type = 'button';
    btnEssential.className = 'btn btn--secondary kl-btn kl-btn-secondary';
    btnEssential.textContent = 'Keep essential cookies';
    btnEssential.addEventListener('click', () => writeConsent(false));

    const btnAccept = document.createElement('button');
    btnAccept.type = 'button';
    btnAccept.className = 'btn btn--primary kl-btn kl-btn-primary';
    btnAccept.textContent = 'Accept all cookies';
    btnAccept.addEventListener('click', () => writeConsent(true));

    actions.append(btnEssential, btnAccept);
    inner.append(text, actions);
    bar.append(inner);

    bar.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') {
        writeConsent(false);
      }
    });

    document.body.append(bar);
    if (forceFocus) {
      btnEssential.focus();
    }
  }

  document.addEventListener('click', (e) => {
    const openTrigger = e.target instanceof Element ? e.target.closest('[data-kl-cookie-open]') : null;
    if (openTrigger) {
      e.preventDefault();
      triggerEl = openTrigger;
      renderBanner(true);
      return;
    }
    const essentialTrigger = e.target instanceof Element ? e.target.closest('[data-kl-cookie-essential]') : null;
    if (essentialTrigger) {
      e.preventDefault();
      writeConsent(false);
    }
  });

  const existingConsent = readConsent();
  const isLandingHome = window.location.pathname === '/' || window.location.pathname.endsWith('/index.html');
  if (existingConsent) {
    hideHeroNotice();
  } else if (!isLandingHome) {
    renderBanner(false);
  }
})();
