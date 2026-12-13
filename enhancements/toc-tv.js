(() => {
  const CONFIG_URL = '/enhancements/toc-tv.json';
  const ROTATION_MS = 15000;
  const isVideoId = id => typeof id === 'string' && /^[\w-]{11}$/.test(id);
  const showLabel = ep => ({
    'double-wide': 'DOUBLE WIDE NEWS',
    'can-we-talk': 'CAN WE TALK?'
  }[ep?.source] || 'VTT');
  const thumbnailUrl = id => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`;

  const esc = value => String(value ?? '').replace(/[&<>\"']/g, c => ({
    '&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'
  }[c]));

  function videoUrl(id) {
    return `https://www.youtube.com/watch?v=${encodeURIComponent(id)}`;
  }

  function embedUrl(id, play = false) {
    return `https://www.youtube.com/embed/${encodeURIComponent(id)}?rel=0&modestbranding=1${play ? '&autoplay=1' : ''}`;
  }

  function preserveLegacyTargets(panel) {
    let tabs=document.getElementById('orgtabs');
    let scroll=document.getElementById('orgscroll');
    if (!tabs) {
      tabs=document.createElement('div');
      tabs.id='orgtabs';
    }
    if (!scroll) {
      scroll=document.createElement('div');
      scroll.id='orgscroll';
    }
    tabs.hidden=true;
    scroll.hidden=true;
    tabs.classList.add('tm-tv-legacy-target');
    scroll.classList.add('tm-tv-legacy-target');
    panel.append(tabs,scroll);
  }

  function setMobileTabLabel() {
    const tabs=document.querySelectorAll('#mobiletabs .mtab');
    if (tabs[1]) tabs[1].textContent='TOC TV';
  }

  function renderFailure(panel, channelUrl) {
    panel.classList.add('tm-tv-panel');
    panel.innerHTML=`
      <div class="ph"><span class="pht">TOC TV</span><span class="phs">VIDEO FEED</span></div>
      <div class="tm-tv-error">
        <b>TOC TV feed unavailable.</b>
        <span>The rest of TOC Monkey is still live.</span>
        ${channelUrl ? `<a href="${esc(channelUrl)}" target="_blank" rel="noopener noreferrer">OPEN ON YOUTUBE ↗</a>` : ''}
      </div>`;
    preserveLegacyTargets(panel);
  }

  function mount(panel, config) {
    const seen = new Set();
    const episodes = (Array.isArray(config?.episodes) ? config.episodes : []).filter(ep => {
      if (!isVideoId(ep?.videoId) || seen.has(ep.videoId)) return false;
      seen.add(ep.videoId);
      return true;
    });
    const liveId = isVideoId(config?.live?.videoId) ? config.live.videoId : '';
    const liveTitle = String(config?.live?.title || 'TOC MONKEY LIVE');
    const archiveUrl = String(config?.channelSearchUrl || '').trim();
    let selectedId = liveId || (seen.has(config?.defaultVideoId) ? config.defaultVideoId : episodes[0]?.videoId);
    if (!selectedId) return renderFailure(panel, archiveUrl);

    const selected = episodes.find(ep => ep.videoId === selectedId);
    const selectedTitle = liveId ? liveTitle : (selected?.title || 'TOC MONKEY');
    const doubleWideUrl = String(config?.doubleWideChannelUrl || '').trim();
    const sourceLabel = ep => ep ? (showLabel(ep) === 'VTT' ? 'TOC MONKEY // VETERAN TRASH TALK' : showLabel(ep)) : 'TOC MONKEY';
    const canRotate = !liveId && episodes.length > 1;
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    let rotating = canRotate && !reducedMotion.matches;

    const episodeOrdinal = id => {
      const index=episodes.findIndex(ep => ep.videoId === id);
      return index >= 0 ? `${String(index + 1).padStart(2,'0')} / ${String(episodes.length).padStart(2,'0')}` : `LIVE / ${String(episodes.length).padStart(2,'0')}`;
    };

    panel.classList.add('tm-tv-panel');
    panel.innerHTML=`
      <div class="ph tm-tv-head">
        <span class="pht">TOC TV</span>
        <span class="phs tm-tv-status ${liveId ? 'is-live' : ''}">${liveId ? '● LIVE' : 'REPLAY'}</span>
      </div>
      <div class="tm-tv-shell">
        <div class="tm-tv-frame-wrap">

        </div>
        <div class="tm-tv-meta">
          <div class="tm-tv-meta-top">
            <span class="tm-tv-kicker">${esc(sourceLabel(selected))}</span>
            ${canRotate ? '<button type="button" class="tm-tv-rotation"></button>' : ''}
            <span class="tm-tv-count">${esc(episodeOrdinal(selectedId))}</span>
          </div>
          <div class="tm-tv-title">${esc(selectedTitle)}</div>
        </div>
        <div class="tm-tv-controls">
          <label class="tm-tv-picker">
            <span>EPISODE</span>
            <select class="tm-tv-select" aria-label="Select a TOC TV episode">
              ${liveId ? `<option value="${esc(liveId)}">● LIVE — ${esc(liveTitle)}</option>` : ''}
              ${episodes.filter(ep => ep.videoId !== liveId).map(ep => `<option value="${esc(ep.videoId)}"${ep.videoId===selectedId?' selected':''}>${esc(showLabel(ep) + ' — ' + ep.title)}</option>`).join('')}
            </select>
          </label>
          <div class="tm-tv-actions">
            <a class="tm-tv-watch" href="${esc(videoUrl(selectedId))}" target="_blank" rel="noopener noreferrer">OPEN ↗</a>
            ${archiveUrl ? `<a class="tm-tv-archive" href="${esc(archiveUrl)}" target="_blank" rel="noopener noreferrer">VTT ↗</a>` : ''}
            ${doubleWideUrl ? `<a class="tm-tv-archive" href="${esc(doubleWideUrl)}" target="_blank" rel="noopener noreferrer">DWN ↗</a>` : ''}
          </div>
        </div>
      </div>`;

    preserveLegacyTargets(panel);

    const wrap = panel.querySelector('.tm-tv-frame-wrap');
    const title = panel.querySelector('.tm-tv-title');
    const kicker = panel.querySelector('.tm-tv-kicker');
    const count = panel.querySelector('.tm-tv-count');
    const watch = panel.querySelector('.tm-tv-watch');
    const select = panel.querySelector('.tm-tv-select');
    const status = panel.querySelector('.tm-tv-status');
    const rotation = panel.querySelector('.tm-tv-rotation');

    function openPlayer(id, name, play) {
      setRotation(false);
      const frame = document.createElement('iframe');
      frame.className = 'tm-tv-frame';
      frame.title = name;
      frame.src = embedUrl(id, play);
      frame.loading = 'lazy';
      frame.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
      frame.referrerPolicy = 'strict-origin-when-cross-origin';
      frame.allowFullscreen = true;
      wrap.replaceChildren(frame);
      if (rotation) rotation.disabled = true;
      if (play) frame.focus();
    }

    function render(id) {
      selectedId = id;
      const episode = episodes.find(ep => ep.videoId === id);
      const isLive = Boolean(liveId && id === liveId);
      const name = isLive ? liveTitle : (episode?.title || 'TOC MONKEY');
      title.textContent = name;
      kicker.textContent = sourceLabel(episode);
      count.textContent = episodeOrdinal(id);
      watch.href = videoUrl(id);
      select.value = id;
      status.textContent = isLive ? '● LIVE' : 'REPLAY';
      status.classList.toggle('is-live', isLive);
      if (isLive) return openPlayer(id, name, false);

      // The idle carousel never loads a player. Once a visitor presses play,
      // rotation is disabled until they explicitly restart it.
      const button = document.createElement('button');
      const image = document.createElement('img');
      const icon = document.createElement('span');
      button.className = 'tm-tv-play';
      button.type = 'button';
      button.setAttribute('aria-label', 'Play ' + name);
      image.alt = '';
      image.src = thumbnailUrl(id);
      image.addEventListener('error', () => { image.hidden = true; }, {once:true});
      icon.textContent = '▶';
      icon.setAttribute('aria-hidden', 'true');
      button.append(image, icon);
      button.addEventListener('click', () => openPlayer(id, name, true));
      wrap.replaceChildren(button);
      if (rotation) rotation.disabled = false;
    }

    let timer;
    function schedule() {
      clearTimeout(timer);
      if (!rotating || document.hidden || !panel.getClientRects().length) return;
      timer = setTimeout(() => {
        if (!document.hidden && panel.getClientRects().length &&
            !wrap.matches(':hover') &&
            (!panel.contains(document.activeElement) || document.activeElement === rotation)) {
          const index = episodes.findIndex(ep => ep.videoId === selectedId);
          render(episodes[(index + 1) % episodes.length].videoId);
        }
        schedule();
      }, ROTATION_MS);
    }

    function setRotation(enabled) {
      rotating = canRotate && enabled;
      if (rotation) {
        rotation.textContent = rotating ? 'PAUSE' : 'ROTATE';
        rotation.setAttribute('aria-label', rotating ? 'Pause episode rotation' : 'Start episode rotation');
      }
      schedule();
    }

    select.addEventListener('change', () => {
      setRotation(false);
      render(select.value);
    });
    rotation?.addEventListener('click', () => setRotation(!rotating));
    document.addEventListener('visibilitychange', schedule);
    // Switching to TOC TV on mobile reveals the initially hidden panel.
    if ('ResizeObserver' in window) new ResizeObserver(schedule).observe(panel);
    reducedMotion.addEventListener?.('change', event => { if (event.matches) setRotation(false); });
    render(selectedId);
    setRotation(rotating);
  }

  async function boot() {
    const panel=document.getElementById('eqpnl');
    if (!panel || panel.dataset.tmTocTv === '1') return;
    panel.dataset.tmTocTv='1';
    setMobileTabLabel();

    try {
      const response=await fetch(CONFIG_URL, {cache:'no-store'});
      if (!response.ok) throw new Error(`TOC TV ${response.status}`);
      mount(panel, await response.json());
    } catch (_) {
      renderFailure(panel, 'https://www.youtube.com/@VeteranTrashTalk/search?query=tocmonkey');
    }
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, {once:true});
  else boot();
})();
