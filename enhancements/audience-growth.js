(() => {
  function currentCocom() {
    const select = document.querySelector('#tm-k-command');
    if (select?.value) return select.value === 'INDOPACOM' ? 'PACOM' : select.value;
    const active = [...document.querySelectorAll('[aria-selected="true"],.active,.selected,.cocom-active,.tab-active')]
      .map(el => String(el.textContent || el.getAttribute('data-cocom') || '').toUpperCase())
      .join(' ');
    if (active.includes('INDOPACOM') || /\bPACOM\b/.test(active)) return 'PACOM';
    return ['EUCOM','CENTCOM','AFRICOM','SOUTHCOM','NORTHCOM'].find(id => active.includes(id)) || '';
  }

  function trackedHref(source, cocom='') {
    const qs = new URLSearchParams({ source });
    if (cocom) qs.set('cocom', cocom);
    return `/.netlify/functions/subscribe-redirect?${qs.toString()}`;
  }

  function controlText(el) {
    return String(el?.textContent || '').replace(/\s+/g, ' ').trim().toUpperCase();
  }

  function findControl(label) {
    const target = String(label || '').toUpperCase();
    return [...document.querySelectorAll('a,button,[role="button"]')]
      .filter(el => {
        const rect = el.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0 && rect.top < 90;
      })
      .find(el => controlText(el).includes(target)) || null;
  }

  function findTopShell() {
    const candidates = [...document.querySelectorAll('header,nav,[role="navigation"]')]
      .map(el => ({ el, rect:el.getBoundingClientRect() }))
      .filter(({ rect }) => rect.width >= 320 && rect.height >= 28 && rect.height <= 180 && rect.top < 160 && rect.bottom > 0)
      .sort((a,b) => a.rect.top - b.rect.top || b.rect.width - a.rect.width);
    return candidates[0]?.el || null;
  }

  function placeGlobalCta(link) {
    const wtf = findControl('WTF IS THIS');
    if (wtf?.parentElement) {
      link.classList.remove('tm-in-header','tm-global-fixed');
      link.classList.add('tm-topbar-native');
      if (link.nextElementSibling !== wtf || link.parentElement !== wtf.parentElement) {
        wtf.insertAdjacentElement('beforebegin', link);
      }
      return true;
    }

    const topShell = findTopShell();
    if (topShell) {
      if (getComputedStyle(topShell).position === 'static') topShell.style.position = 'relative';
      link.classList.remove('tm-topbar-native','tm-global-fixed');
      link.classList.add('tm-in-header');
      if (link.parentElement !== topShell) topShell.appendChild(link);
      return true;
    }

    link.classList.remove('tm-topbar-native','tm-in-header');
    link.classList.add('tm-global-fixed');
    if (link.parentElement !== document.body) document.body.appendChild(link);
    return false;
  }

  function showSubscribeHub(trigger) {
    let dialog = document.getElementById('tm-subscribe-hub');
    if (!dialog) {
      dialog = document.createElement('dialog');
      dialog.id = 'tm-subscribe-hub';
      dialog.setAttribute('aria-labelledby', 'tm-subscribe-title');
      dialog.innerHTML = `
        <div class="tm-subscribe-heading">
          <h2 id="tm-subscribe-title">FOLLOW / SUBSCRIBE</h2>
          <button type="button" class="tm-subscribe-close" aria-label="Close subscribe menu">×</button>
        </div>
        <p>Choose how you want to follow TOC Monkey and Double Wide News.</p>
        <a class="tm-subscribe-option tm-subscribe-substack" target="_blank" rel="noopener noreferrer"><strong>SUBSTACK <span>↗</span></strong><small>TOC Monkey newsletter &amp; monthly SITREP</small></a>
        <a class="tm-subscribe-option" href="https://www.youtube.com/@DoubleWideNews" target="_blank" rel="noopener noreferrer"><strong>YOUTUBE <span>↗</span></strong><small>Double Wide News videos</small></a>
        <a class="tm-subscribe-option" href="https://open.spotify.com/show/1SlTLaf0XPROm3YoGbF0Qo" target="_blank" rel="noopener noreferrer"><strong>SPOTIFY <span>↗</span></strong><small>Listen to Double Wide News</small></a>
        <a class="tm-subscribe-option" href="https://www.facebook.com/profile.php?id=61580710388537" target="_blank" rel="noopener noreferrer"><strong>FACEBOOK <span>↗</span></strong><small>TOCMonkey page and Double Wide News reels</small></a>
        <a class="tm-subscribe-option" href="https://www.instagram.com/doublewidenews/" target="_blank" rel="noopener noreferrer"><strong>INSTAGRAM <span>↗</span></strong><small>Double Wide News clips and highlights</small></a>
        <p class="tm-subscribe-note">Each link opens the platform directly. We do not collect your email in this menu.</p>`;
      dialog.querySelector('.tm-subscribe-close').addEventListener('click', () => dialog.close());
      dialog.addEventListener('click', event => {
        if (event.target === dialog) {
          const r = dialog.getBoundingClientRect();
          if (event.clientX < r.left || event.clientX > r.right || event.clientY < r.top || event.clientY > r.bottom) dialog.close();
        }
      });
      dialog.addEventListener('close', () => {
        trigger.setAttribute('aria-expanded', 'false');
        trigger.focus();
      });
      document.body.appendChild(dialog);
    }
    dialog.querySelector('.tm-subscribe-substack').href = trackedHref('global-follow', currentCocom());
    trigger.setAttribute('aria-expanded', 'true');
    if (!dialog.open) dialog.showModal();
  }

  function mountGlobalCta() {
    let link = document.getElementById('tm-audience-global-follow');
    if (!link) {
      link = document.createElement('button');
      link.type = 'button';
      link.id = 'tm-audience-global-follow';
      link.setAttribute('aria-label', 'Follow or subscribe');
      link.setAttribute('aria-haspopup', 'dialog');
      link.setAttribute('aria-expanded', 'false');
      link.title = 'Follow on Substack, YouTube, Spotify, Facebook or Instagram';
      link.innerHTML = '<span>FOLLOW</span><b>/ SUBSCRIBE</b><i>▾</i>';
      link.addEventListener('click', () => showSubscribeHub(link));
    }

    placeGlobalCta(link);
    return true;
  }

  function removeLegacySecondaryCtas() {
    document.getElementById('tm-audience-map-cta')?.remove();
    document.getElementById('tm-audience-drawer-cta')?.remove();
    document.getElementById('tm-audience-fallback')?.remove();
  }

  function boot() {
    removeLegacySecondaryCtas();
    let attempts = 0;
    const timer = setInterval(() => {
      attempts++;
      mountGlobalCta();
      removeLegacySecondaryCtas();
      if (document.getElementById('tm-audience-global-follow') || attempts >= 80) clearInterval(timer);
    }, 125);

    const observer = new MutationObserver(() => {
      mountGlobalCta();
      removeLegacySecondaryCtas();
    });
    observer.observe(document.body, { childList:true, subtree:true });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once:true });
  else boot();
})();
