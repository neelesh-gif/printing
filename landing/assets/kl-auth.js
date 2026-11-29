(() => {
  const links = [...document.querySelectorAll('.nav__links a.nav__link[href^="#"]')];
  const targets = links
    .map((a) => ({ a, el: document.querySelector(a.getAttribute('href')) }))
    .filter((x) => x.el);

  if (targets.length) {
    const sync = () => {
      const mid = window.scrollY + window.innerHeight * 0.35;
      let active = null;
      for (const item of targets) {
        const top = item.el.offsetTop;
        const bot = top + item.el.offsetHeight;
        if (mid >= top && mid < bot) active = item;
      }
      for (const item of targets) {
        if (item === active) item.a.setAttribute('aria-current', 'location');
        else item.a.removeAttribute('aria-current');
      }
    };
    window.addEventListener('scroll', sync, { passive: true });
    sync();
  }

  const SAFE_AVATAR_RE = /^\/?assets\/avatars\/avatar_[1-6]\.svg$/;
  const link = document.getElementById('kl-signin-link');
  if (!link || !window.location.protocol.startsWith('http')) return;

  fetch('/api/auth/me', { cache: 'no-store', credentials: 'same-origin' })
    .then((r) => (r.ok ? r.json() : null))
    .then((data) => {
      if (!data || !data.authenticated || !data.customer) return;
      const c = data.customer;
      const first = (c.name || 'Account').trim().split(/\s+/)[0];
      const rawAvatar = typeof c.avatar_url === 'string' ? c.avatar_url : '';
      const safeAvatar = SAFE_AVATAR_RE.test(rawAvatar)
        ? rawAvatar.replace(/^\//, '')
        : 'assets/avatars/avatar_1.svg';

      const wrap = document.createElement('div');
      wrap.className = 'kl-land-profile';

      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'kl-land-profile__btn';
      btn.setAttribute('aria-expanded', 'false');
      btn.setAttribute('aria-haspopup', 'menu');

      const img = document.createElement('img');
      img.src = safeAvatar;
      img.alt = '';

      const nameSpan = document.createElement('span');
      nameSpan.textContent = first;

      const svgNs = 'http://www.w3.org/2000/svg';
      const chev = document.createElementNS(svgNs, 'svg');
      chev.setAttribute('width', '12');
      chev.setAttribute('height', '12');
      chev.setAttribute('viewBox', '0 0 12 12');
      chev.setAttribute('aria-hidden', 'true');
      const path = document.createElementNS(svgNs, 'path');
      path.setAttribute('d', 'M3 4.5l3 3 3-3');
      path.setAttribute('fill', 'none');
      path.setAttribute('stroke', 'currentColor');
      path.setAttribute('stroke-width', '1.5');
      path.setAttribute('stroke-linecap', 'round');
      path.setAttribute('stroke-linejoin', 'round');
      chev.appendChild(path);

      btn.append(img, nameSpan, chev);

      const menu = document.createElement('div');
      menu.className = 'kl-land-profile__menu';
      menu.hidden = true;
      menu.setAttribute('role', 'menu');

      const meta = document.createElement('div');
      meta.className = 'kl-land-profile__meta';
      const strong = document.createElement('strong');
      strong.textContent = c.name || first;
      const small = document.createElement('span');
      small.textContent = c.email || '';
      meta.append(strong, small);

      const aHist = document.createElement('a');
      aHist.className = 'kl-land-profile__item';
      aHist.setAttribute('role', 'menuitem');
      aHist.href = '/account?tab=history';
      aHist.textContent = 'Order History & Previous Orders';

      const aProf = document.createElement('a');
      aProf.className = 'kl-land-profile__item';
      aProf.setAttribute('role', 'menuitem');
      aProf.href = '/account?tab=profile';
      aProf.textContent = 'My Profile & Privacy';

      const aOrder = document.createElement('a');
      aOrder.className = 'kl-land-profile__item';
      aOrder.setAttribute('role', 'menuitem');
      aOrder.href = '/order';
      aOrder.textContent = '+ New Print Order';

      const outBtn = document.createElement('button');
      outBtn.type = 'button';
      outBtn.setAttribute('role', 'menuitem');
      outBtn.className = 'kl-land-profile__item kl-land-profile__item--danger';
      outBtn.textContent = 'Sign Out';
      outBtn.addEventListener('click', () => {
        fetch('/api/auth/logout', { method: 'POST', credentials: 'same-origin' })
          .finally(() => {
            window.location.reload();
          });
      });

      const items = [aHist, aProf, aOrder, outBtn];
      menu.append(meta, ...items);

      function setMenu(open, focusIndex = -1) {
        menu.hidden = !open;
        btn.setAttribute('aria-expanded', String(open));
        if (open && focusIndex >= 0 && items[focusIndex]) {
          items[focusIndex].focus();
        }
      }

      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        setMenu(menu.hidden);
      });

      btn.addEventListener('keydown', (e) => {
        if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') {
          if (menu.hidden) {
            e.preventDefault();
            setMenu(true, 0);
          }
        }
      });

      menu.addEventListener('keydown', (e) => {
        const cur = items.indexOf(document.activeElement);
        if (e.key === 'Escape') {
          e.preventDefault();
          setMenu(false);
          btn.focus();
        } else if (e.key === 'ArrowDown') {
          e.preventDefault();
          items[(cur + 1) % items.length].focus();
        } else if (e.key === 'ArrowUp') {
          e.preventDefault();
          items[(cur - 1 + items.length) % items.length].focus();
        } else if (e.key === 'Home') {
          e.preventDefault();
          items[0].focus();
        } else if (e.key === 'End') {
          e.preventDefault();
          items[items.length - 1].focus();
        }
      });

      document.addEventListener('click', (e) => {
        if (!wrap.contains(e.target)) {
          setMenu(false);
        }
      });

      wrap.append(btn, menu);
      link.replaceWith(wrap);

      document.querySelectorAll('a[href="/account"]').forEach((el) => {
        if (!wrap.contains(el)) {
          el.textContent = `${first} · Order History`;
          el.setAttribute('href', '/account?tab=history');
        }
      });
    })
    .catch(() => {});
})();
