const PROJECT_ID = 'f9j6xr69';
const DATASET = 'production';
const API_VERSION = 'v2021-10-21';

// YouTube-ის ID ზუსტად 11 სიმბოლოა: ასო, ციფრი, „_“ ან „-“. სხვა რამე
// (ბრჭყალი, „<“) iframe-ის მისამართიდან HTML-ში გადმოვიდოდა.
const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;

function getYouTubeId(url) {
  if (!url) return null;
  // live/ — პირდაპირი ეთერის ბმული, shorts/ — მოკლე ვიდეო.
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|live\/|shorts\/|watch\?v=|\&v=)([^#\&\?]*).*/;
  const match = url.match(regExp);
  return (match && YOUTUBE_ID.test(match[2])) ? match[2] : null;
}

function getVideoDetails(url) {
  if (!url) return null;
  // YouTube
  const ytId = getYouTubeId(url);
  if (ytId) return { platform: 'youtube', id: ytId };
  // Vimeo
  const vimeoRegExp = /vimeo\.com\/(?:channels\/(?:\w+\/)?|groups\/([^\/]*)\/videos\/|album\/(\d+)\/video\/|video\/|)(\d+)(?:$|\/|\?)/;
  const vimeoMatch = url.match(vimeoRegExp);
  if (vimeoMatch && vimeoMatch[3]) {
    return { platform: 'vimeo', id: vimeoMatch[3] };
  }
  return null;
}

// Cloudinary-ს ვიდეო: ბლოკი მაქს. 650px სიგანისაა, ამიტომ 1920px-იანი ორიგინალის
// ნაცვლად 960px-იანს ვითხოვთ (~7.8 MB → ~3.2 MB); პოსტერი ვიდეოს პირველი კადრია.
// index.html-ის სტატიკური <video> იგივე ბმულებს იყენებს — შეცვლისას ორივე გაასწორე.
const CLOUDINARY_VIDEO_TF = 'f_auto,q_auto,w_960,c_limit';
function cloudinaryVideoSources(url) {
  const src = url.replace(/\/video\/upload\/(?:[^\/]*[fq]_auto[^\/]*\/)?/, `/video/upload/${CLOUDINARY_VIDEO_TF}/`);
  const poster = src
    .replace(CLOUDINARY_VIDEO_TF, 'so_0,f_auto,q_auto,w_960')
    .replace(/\.[a-z0-9]+(\?.*)?$/i, '.jpg');
  return { src, poster };
}

// ── YouTube-ის დასაკრავი სიები ────────────────────────────────────────
// ქადაგებები არხზე ორნაირად ლაგდება: სახელიანი playlist = სერია
// (ის Sanity-ში შედის), წლიური playlist = ცალკეული ყოველკვირეული
// ქადაგებები. აქ მხოლოდ მეორეს ვკითხულობთ — პირველი რიგში მდგომი
// მიმდინარე წელია და ბოლო ქადაგებაც იქიდან მოდის.
// არქივის ფაილი საიტის ძირშია, გვერდები კი სხვადასხვა დონეზე დევს —
// მისამართს თავად ამ სკრიპტის მისამართიდან ვიღებთ.
const SCRIPT_SRC = (document.currentScript && document.currentScript.src) || '';
const ARCHIVE_URL = (SCRIPT_SRC ? SCRIPT_SRC.slice(0, SCRIPT_SRC.lastIndexOf('/') + 1) : '') + 'data/sermon-archive.json';

const SERMON_PLAYLISTS = [
  { year: '2026', id: 'PLC_n-dqgCYfWAb2CbwumDHPRApAkcP99A' },
  { year: '2024', id: 'PLC_n-dqgCYfVoTDhwa3nqvBb-VT6h6BBn' },
  { year: '2023', id: 'PLC_n-dqgCYfVuW9J_rlhSNAdCSj6Qci2-' },
  { year: '2022', id: 'PLC_n-dqgCYfWBOSLMaNQTs8u6eivVOnPz' }
];

// feed ბრაუზერში მოკლე დროით ინახება, რომ გვერდიდან გვერდზე გადასვლამ
// ერთი და იგივე მოთხოვნა არ გააგზავნოს. ვადა განზრახ მოკლეა: ახალი
// ქადაგება არაუმეტეს 15 წუთს დააგვიანებს.
const FEED_CACHE_PREFIX = 'efc:playlist:v1:';
const FEED_CACHE_TTL = 15 * 60 * 1000;
// ლოდინის ზღვარი: მის გარეშე დაკიდებული მოთხოვნა სამუდამოდ
// დაუსრულებელს ტოვებდა მასზე დამოკიდებულ ჯაჭვს.
const FEED_TIMEOUT = 5000;

// ერთსა და იმავე playlist-ზე პარალელური მოთხოვნები ერთდება — მიმდინარე
// წლის feed-ს ორი მომხმარებელი ჰყავს (ბოლო ქადაგება და კვირეული სია).
const feedInFlight = {};

// ორდონიანი კეში: fresh — პირდაპირ გამოსაყენებელი; stale — ძველი,
// მაგრამ შენახული, რომ feed-ის ჩავარდნისას ცარიელზე არ ჩამოვვარდეთ.
function readCachedFeed(playlistId) {
  try {
    const raw = JSON.parse(localStorage.getItem(FEED_CACHE_PREFIX + playlistId));
    if (raw && Array.isArray(raw.items) && raw.items.length) {
      return { items: raw.items, fresh: Date.now() - raw.at < FEED_CACHE_TTL };
    }
  } catch (e) { /* private mode ან დაზიანებული ჩანაწერი */ }
  return null;
}

function cacheFeed(playlistId, items) {
  if (!items || !items.length) return;
  try {
    localStorage.setItem(FEED_CACHE_PREFIX + playlistId, JSON.stringify({ items: items, at: Date.now() }));
  } catch (e) { /* კვოტა ან private mode */ }
}

// rss2json-ის პასუხს მხოლოდ იმ ველებამდე ვამცირებთ, რაც საიტს სჭირდება.
function normalizeFeedItems(rssData) {
  if (!rssData || !Array.isArray(rssData.items)) return [];
  return rssData.items.map(item => {
    let id = null;
    if (item.guid) {
      const parts = item.guid.split(':');
      // „yt:video:<ID>“ — ID-ს იგივე შემოწმება, რაც ბმულიდან ამოღებულს.
      if (parts.length >= 3 && YOUTUBE_ID.test(parts[2])) id = parts[2];
    }
    if (!id) id = getYouTubeId(item.link);
    if (!id) return null;
    return { id: id, title: item.title || '', pubDate: item.pubDate || '' };
  }).filter(Boolean);
}

function fetchPlaylistFeed(playlistId) {
  const cached = readCachedFeed(playlistId);
  if (cached && cached.fresh) return Promise.resolve(cached.items);
  if (feedInFlight[playlistId]) return feedInFlight[playlistId];

  // ჩავარდნისას ბოლო ნაცნობ სიას დავუბრუნდებით, და არა null-ს.
  const stale = cached ? cached.items : null;

  // მისამართში გამანახლებელი (&t=...) განზრახ არ არის. ის rss2json-ს
  // აიძულებდა feed-ის თავიდან დამუშავებას და იწვევდა 429-ს. მისი გარეშე
  // სერვისი საკუთარ კეშს იყენებს და ახალ ვიდეოს ბევრად უფრო ადრე ვიგებთ.
  const feedUrl = `https://api.rss2json.com/v1/api.json?rss_url=${encodeURIComponent('https://www.youtube.com/feeds/videos.xml?playlist_id=' + playlistId)}`;

  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), FEED_TIMEOUT) : null;

  const request = fetch(feedUrl, controller ? { signal: controller.signal } : undefined)
    .then(res => {
      if (!res.ok) {
        // ყველაზე ხშირი 429-ია (გადაჭარბებული ლიმიტი) — ვხედავთ დიაგნოსტიკისთვის.
        console.warn('YouTube playlist feed request failed with status', res.status, playlistId);
        return null;
      }
      return res.json();
    })
    .then(rssData => {
      const items = normalizeFeedItems(rssData);
      if (!items.length) return stale;
      cacheFeed(playlistId, items);
      return items;
    })
    .catch(rssError => {
      console.warn('Failed to fetch YouTube playlist', playlistId, '- falling back to cache:', rssError);
      return stale;
    })
    .finally(() => {
      if (timer) clearTimeout(timer);
      delete feedInFlight[playlistId];
    });

  feedInFlight[playlistId] = request;
  return request;
}

// ბოლო ქადაგება Sanity-სგან დამოუკიდებლად მოდის, რომ ნელმა ან
// მიუწვდომელმა Sanity-ის მოთხოვნამ გვერდზე ძველი ვიდეო არ დატოვოს.
// მიმდინარე წლის სია არქივიდან ვიცით — ახალი წლის დაწყებისას კოდის
// შეცვლა არ სჭირდება. არქივი იმავე დომენზეა და სწრაფად პასუხობს;
// თუ დაიგვიანა, ბოლო ქადაგებას არ ვაცდევინებთ და კოდში ჩაწერილს ვიყენებთ.
function currentSermonPlaylistId() {
  const fallback = SERMON_PLAYLISTS[0].id;
  const guard = new Promise(resolve => setTimeout(() => resolve(null), 2000));
  return Promise.race([fetchSermonArchive(), guard])
    .then(archive => (archive && archive.playlists && archive.playlists[0] && archive.playlists[0].id) || fallback)
    .catch(() => fallback);
}

// rss2json YouTube-ის ფიდს საათამდე ინახავს, არქივს კი GitHub-ის
// სამუშაო ყოველ 10 წუთში ავსებს. თუ არქივის უახლესი ქადაგება feed-ში
// ჯერ არ ჩანს, feed ჩამორჩება და არქივს ვენდობით. თარიღებს ვერ
// შევადარებთ: არქივში ქადაგების დღეა, feed-ში — ატვირთვისა.
function fetchLatestPlaylistVideoId() {
  return currentSermonPlaylistId().then(playlistId => Promise.all([
    fetchPlaylistFeed(playlistId),
    fetchSermonArchive()
  ])).then(([items, archive]) => {
    const year = archive && archive.playlists && archive.playlists[0] && archive.playlists[0].year;
    const stored = year && archive.years && archive.years[year];
    const archived = stored && stored.length ? stored[0].id : null;

    if (!items || !items.length) return archived;
    if (archived && !items.some(i => i.id === archived)) return archived;
    // rss2json თარიღს „2026-11-22 10:15:32“ ფორმით წერს (UTC). Safari ასეთ
    // ჩანაწერს ვერ კითხულობს (Invalid Date) და ყოველთვის პირველს ირჩევდა.
    const time = s => Date.parse(String(s || '').replace(' ', 'T') + (/[zZ]|[+-]\d\d:?\d\d$/.test(s || '') ? '' : 'Z')) || 0;
    const latest = items.reduce((a, b) => (time(b.pubDate) > time(a.pubDate) ? b : a), items[0]);
    return latest ? latest.id : archived;
  });
}

// ქადაგებების სია მხოლოდ Sanity-დან მოდის, ამიტომ მისი ჩავარდნისას
// გვერდი სრულიად ცარიელი რჩებოდა. ეს ფუნქცია ხსნის სათადარიგო
// შეტყობინებას — ის მხოლოდ sermons.html-ზე არსებობს.
function showSermonsFallback(reason) {
  const box = document.getElementById('seriesFallback');
  if (!box) return;
  const text = document.getElementById('seriesFallbackText');
  const btn = document.getElementById('seriesFallbackBtn');
  if (text) {
    text.textContent = reason === 'empty'
      ? 'ქადაგებები ჯერ არ არის დამატებული. მალე დაბრუნდით.'
      : 'ქადაგებების სია ვერ ჩაიტვირთა. შეამოწმეთ ინტერნეტთან კავშირი და სცადეთ თავიდან.';
  }
  // ცარიელი სიის შემთხვევაში განახლება ვერაფერს შეცვლის.
  if (btn) {
    btn.hidden = reason === 'empty';
    btn.onclick = () => location.reload();
  }
  box.hidden = false;
}

// ბოლო ქადაგების ID და კონსპექტი (weeklyVersePdf: url, ფაილის სახელი,
// ატვირთვის დრო). რომელ ქადაგებას ეკუთვნის, outlineMatches წყვეტს.
let latestSermonId = null;
let sermonOutline = null;

// Idempotent: safe to call from both the feed path and the Sanity path.
function applyLatestSermonId(sermonId) {
  if (!sermonId) return;
  latestSermonId = sermonId;

  document.querySelectorAll('#sanity-latest-sermon').forEach(el => {
    if (el.getAttribute('data-video-id') === sermonId) return;
    el.setAttribute('data-video-id', sermonId);
    if (typeof setYouTubeThumbnailBackground === 'function') {
      setYouTubeThumbnailBackground(el, sermonId, 'linear-gradient(rgba(0,0,0,0.1), rgba(0,0,0,0.2))');
    } else {
      el.style.backgroundImage = `linear-gradient(rgba(0,0,0,0.1), rgba(0,0,0,0.2)), url('https://img.youtube.com/vi/${sermonId}/hqdefault.jpg')`;
    }
  });

  // გაზიარებული ბმულით (?s=<ID>) მოსულს სწორედ ის ქადაგება უნდა დახვდეს
  // და არა ბოლო.
  setSermonFacade(SHARED_SERMON ? SHARED_SERMON.id : sermonId);
  applyLatestSermonLinks(sermonId);
}

// მთავარი გვერდი: „უყურე ბოლო ქადაგებას“ და ვიდეოს ქვეშ თარიღი.
// ?s=<ID> ქადაგებების გვერდს პირდაპირ პლეერზე ხსნის.
function applyLatestSermonLinks(sermonId) {
  const links = document.querySelectorAll('[data-latest-sermon-link]');
  if (!links.length) return;
  const href = links[0].getAttribute('href').split('?')[0] + '?s=' + encodeURIComponent(sermonId);
  links.forEach(a => { a.href = href; });

  const dateEl = document.getElementById('latestSermonDate');
  if (!dateEl) return;
  // თარიღი სათაურშია; სათაური არქივშია, ახლახან ატვირთული კი — მხოლოდ feed-ში.
  Promise.all([
    fetchSermonArchive(),
    currentSermonPlaylistId().then(fetchPlaylistFeed).catch(() => null)
  ]).then(([archive, feed]) => {
    const pool = [].concat(feed || [], ...Object.values((archive && archive.years) || {}));
    const hit = pool.find(item => item && item.id === sermonId);
    if (!hit || !hit.title) return;
    const parts = splitSermonTitle(hit.title, hit.pubDate || hit.date);
    if (parts.date) {
      dateEl.innerHTML = '<i class="fa-regular fa-calendar" aria-hidden="true"></i>' + escapeHtml(parts.date);
      dateEl.hidden = false;
    }
  });
}

// Sanity-ს CDN ორიგინალ ფაილს აბრუნებს — ატვირთული PNG რამდენიმე
// მეგაბაიტიც შეიძლება იყოს. პარამეტრებით ზომასა და webp-ს ვთხოვთ;
// სხვა დომენის მისამართს (მაგ. Unsplash) ხელს არ ვახლებთ.
function sanityImageUrl(url, width) {
  if (!url || url.indexOf('cdn.sanity.io/images/') === -1) return url;
  const sep = url.indexOf('?') === -1 ? '?' : '&';
  return url + sep + 'w=' + width + '&fm=webp&q=80';
}

// ცარიელი CMS ველი „undefined“-ად არ უნდა დაიბეჭდოს.
function textOr(value, fallback) {
  return (value == null || value === '') ? (fallback || '') : String(value);
}

// CMS ტექსტი HTML-ში ჩასმამდე უნდა გაიწმინდოს.
function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

// CMS-ის ბმული href-ში მხოლოდ http(s)-ით გავიდეს: escapeHtml
// „javascript:…“-ს ვერ აჩერებს, ის კი დაჭერისას კოდს გაუშვებდა.
function safeHref(url) {
  const value = String(url == null ? '' : url).trim();
  return /^https?:\/\//i.test(value) ? value : '#';
}

// რეგისტრაციის ბარათში ბანაკის აღწერა იხსენიებს თიზერს — ეს სიტყვები
// ბმულად ვაქციოთ, რომელიც ბანაკის გვერდზე ვიდეოსთან მიდის.
const CAMP_TEASER_PAGES = { 'youth-camp': 'youth.html#camp', 'kids-camp': 'kids.html#camp' };
function linkCampTeaser(el, eventId) {
  const href = CAMP_TEASER_PAGES[eventId];
  const phrase = 'უყურეთ წინა წლის თიზერს';
  const text = el.textContent;
  const i = text.indexOf(phrase);
  if (!href || i < 0) return;
  const a = document.createElement('a');
  a.href = href;
  a.className = 'event-teaser-link';
  a.innerHTML = '<i class="fa-solid fa-play" aria-hidden="true"></i>';
  a.append(phrase);
  el.textContent = text.slice(0, i);
  el.append(a, text.slice(i + phrase.length));
}

// საოჯახო ჯგუფების ბარათები. მარკაპი იმეორებს გვერდზე არსებულ სტატიკურ
// ბარათებს ერთ-ერთში, რომ იერი არ შეიცვალოს.
function renderFamilyGroups(groups) {
  const grid = document.querySelector('.groups-grid');
  if (!grid || !groups || groups.length === 0) return;

  const data = {};
  const cards = groups.map((group, index) => {
    const id = String(index + 1);
    data[id] = {
      title: group.title,
      leader: group.leader,
      formLeader: group.formLeader || group.leader,
      time: group.time,
      location: group.location,
      type: group.groupType,
      description: window.GROUP_DESCRIPTION || group.description,
      map: safeHref(group.mapUrl)
    };

    return `
                <div class="group-card scroll-reveal" data-group-id="${id}">
                    <div class="group-image-wrap">
                        <span class="group-badge">${escapeHtml(group.badge)}</span>
                    </div>
                    <div class="group-card-content">
                        <h3 class="group-leaders">${escapeHtml(group.title)}</h3>
                        <div class="group-meta-info">
                            <i class="fa-solid fa-user"></i> ${escapeHtml(group.leader)}
                        </div>
                        <div class="group-meta-info">
                            <i class="fa-regular fa-clock"></i> ${escapeHtml(group.cardTime)}
                        </div>
                        <div class="group-meta-info">
                            <a href="${escapeHtml(safeHref(group.mapUrl))}" target="_blank"
                                rel="noopener noreferrer">
                                <i class="fa-solid fa-location-dot"></i> მისამართი (ნახვა რუკაზე)
                            </a>
                        </div>
                        <p class="group-excerpt">${escapeHtml(window.GROUP_EXCERPT || group.excerpt)}</p>
                        <button type="button" class="group-action-btn">დეტალების ნახვა <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></button>
                    </div>
                </div>`;
  });

  window.groupsData = data;
  grid.innerHTML = cards.join('');
  // ფოტოს ნაცვლად უბნის რუკა (family-groups.html-ის familyGroupMap)
  if (typeof window.drawGroupMaps === 'function') window.drawGroupMaps();
  if (typeof window.setupScrollReveal === 'function') window.setupScrollReveal();
}

// მთავარ გვერდზე ღია რეგისტრაციების ზოლი. ვიზიტორმა შეიძლება ვერასოდეს
// მოახერხოს რეგისტრაციის გვერდზე, ამიტომ აქტიური ღონისძიება აქვეც ჩანს.
// თუ აქტიური არევია, ბლოკი დამალული რჩება — ცარიელი ადგილი არ რჩება.
function renderOpenEvents(events) {
  const mount = document.getElementById('openEvents');
  if (!mount) return;

  const open = (events || []).filter(evt => evt && evt.status === 'active' && evt.title);
  if (open.length === 0) {
    mount.hidden = true;
    return;
  }

  // სრული ბარათი: სურათი, სტატუსი, თარიღი, დეტალები და აღწერა —
  // იგივე, რაც რეგისტრაციის გვერდზეა, რომ ვიზიტორმა გადასვლამდე იცოდეს, რას ქანს.
  const cards = open.map(evt => {
    const metaIcon = evt.eventId === 'conference' ? 'fa-location-dot' : 'fa-users';
    // სურათის გარეშე ბარათი ერთსვეტიანი ხდება — თორემ ტექსტი ვიწრო სვეტში
    // იკუმშებოდა და გვერდით ცარიელი ადგილი რჩებოდა.
    const media = evt.imageUrl
      ? `<span class="event-promo-media"><img src="${escapeHtml(sanityImageUrl(evt.imageUrl, 800))}" alt="" loading="lazy"></span>`
      : '';
    const layoutClass = evt.imageUrl ? '' : ' is-textonly';
    const date = evt.dateText
      ? `<span><i class="fa-regular fa-calendar" aria-hidden="true"></i>${escapeHtml(evt.dateText)}</span>`
      : '';
    const details = evt.detailsText
      ? `<span><i class="fa-solid ${metaIcon}" aria-hidden="true"></i>${escapeHtml(evt.detailsText)}</span>`
      : '';
    const text = evt.description
      ? `<p class="event-promo-text">${escapeHtml(evt.description)}</p>`
      : '';
    // ბარათი განზრახ აღარ არის ბმული: გადასვლა მხოლოდ ღილაკით ხდება,
    // ისიც არა სხვა გვერდზე — ფორმა აქვე იხსნება.
    return `
      <div class="event-promo${layoutClass}">
        ${media}
        <span class="event-promo-body">
          <span class="event-promo-badge">
            <span class="event-promo-dot" aria-hidden="true"></span>რეგისტრაცია ღიაა
          </span>
          <span class="event-promo-title">${escapeHtml(evt.title)}</span>
          <span class="event-promo-meta">${date}${details}</span>
          ${text}
          <button type="button" class="event-promo-cta" data-event="${escapeHtml(evt.eventId || '')}" data-title="${escapeHtml(evt.title)}">
            რეგისტრაციის გავლა <i class="fa-solid fa-arrow-right-long" aria-hidden="true"></i>
          </button>
        </span>
      </div>`;
  }).join('');

  mount.innerHTML = `
    <div class="events-promo-inner">
      <div class="events-promo-head">
        <span class="grid-uppertitle">ღონისძიებები</span>
        <h2>დაიკავე შენი ადგილი</h2>
      </div>
      <div class="events-promo-list">${cards}</div>
    </div>`;

  // ფორმა აქვე იხსნება — ვიზიტორი მთავარ გვერდზე რჩება.
  mount.addEventListener('click', e => {
    const btn = e.target.closest('.event-promo-cta');
    if (!btn) return;
    const eventId = btn.getAttribute('data-event');
    if (typeof openRegistrationModal === 'function' && openRegistrationModal(eventId, btn.getAttribute('data-title'))) return;
    // ფორმა ამ ღონისძიებისთვის აღწერილი არ არის — რეგისტრაციის გვერდი სათადარიგოა.
    window.location.href = 'pages/registration.html' + (eventId ? '#' + encodeURIComponent(eventId) : '');
  });

  mount.hidden = false;
}

// მსახურთა გუნდი: უფროსი პასტორები + სულიერი საბჭო.
function renderTeam(members) {
  if (!members || members.length === 0) return;

  const pastor = members.find(m => m.memberRole === 'lead-pastor');
  if (pastor) {
    const setText = (id, value) => {
      const el = document.getElementById(id);
      if (el && value) el.textContent = value;
    };
    setText('sanity-pastor-name', pastor.name);
    setText('sanity-pastor-role', pastor.roleLabel);
    setText('sanity-pastor-tagline', pastor.tagline);
    setText('sanity-pastor-bio1', pastor.bio1);
    setText('sanity-pastor-bio2', pastor.bio2);

    const photo = document.getElementById('sanity-pastor-photo');
    const photoSrc = sanityImageUrl(pastor.photoAssetUrl, 800) || pastor.photoUrl;
    if (photo && photoSrc) {
      photo.src = photoSrc;
      if (pastor.name) photo.alt = pastor.name;
    }

    const email = document.getElementById('sanity-pastor-email');
    if (email && pastor.email) email.href = 'mailto:' + pastor.email;
  }

  // გარდაცვლილი მსახურები საბჭოს სიაში აღარ ჩანან — მათ team.html-ის
  // ხსოვნის ბლოკი იხსენიებს. Sanity-ში ჩანაწერი ჯერ ისევ არსებობს, ამიტომ
  // აქ ვფილტრავთ, სანამ Studio-ში არ გაუქმდება.
  const memorialized = ['F5YQWIMseZg5bENUqhXa3G'];
  const elders = members.filter(m => m.memberRole === 'elder' && !memorialized.includes(m._id));
  const eldersWrap = document.getElementById('sanity-elders-wrap');
  if (eldersWrap && elders.length > 0) {
    // ორ სვეტად, ისევე როგორც სტატიკურ ვერსიაში.
    const half = Math.ceil(elders.length / 2);
    const columns = [elders.slice(0, half), elders.slice(half)];
    eldersWrap.innerHTML = columns
      .filter(column => column.length > 0)
      .map(column => `
                        <div style="flex: 1; min-width: 140px;">
                            <ul style="list-style: none; padding: 0; margin: 0;">
${column.map(member => `                                <li style="padding: 10px 0; border-bottom: 1px solid #eee; color: #444;"><strong>${escapeHtml(member.name)}</strong> <div style="color: #888; font-size: 0.85rem; margin-top: 2px;">${escapeHtml(member.roleLabel || 'საბჭოს წევრი')}</div></li>`).join('\n')}
                            </ul>
                        </div>`)
      .join('');
  }
}

// ახალგაზრდულ და ბავშვთა გვერდებზე ბანაკის ღილაკი იმავე registrationEvent-ს
// ემორჩილება, რასაც რეგისტრაციის გვერდი — ერთხელ დახურავ, ყველგან იხურება.
function applyCampRegistrationStatus(events) {
  const button = document.getElementById('openCampModal');
  if (!button) return;

  const eventId = button.getAttribute('data-event');
  if (!eventId) return;

  const event = (events || []).find(e => e && e.eventId === eventId);
  // თუ ღონისძიება Sanity-ში არ არსებობს, ღილაკს ხელს არ ვახლებთ.
  if (!event) return;

  const note = document.getElementById('campRegClosedNote');
  const isActive = event.status === 'active';

  // პირველივე გაშვებაზე ვინახავთ თავდაპირველ წარწერას, რომ ხელახლა გახსნისას
  // ღილაკი უცვლელად დაბრუნდეს.
  if (button.dataset.openLabel === undefined) {
    button.dataset.openLabel = button.innerHTML;
  }

  if (isActive) {
    button.removeAttribute('disabled');
    button.removeAttribute('aria-disabled');
    button.innerHTML = button.dataset.openLabel;
    if (note) note.hidden = true;
    return;
  }

  button.setAttribute('disabled', 'true');
  button.setAttribute('aria-disabled', 'true');
  const icon = button.querySelector('i');
  button.textContent = ' რეგისტრაცია დასრულდა';
  if (icon) button.prepend(icon);
  if (note) note.hidden = false;
}

function updatePageContent() {
  // ეს ფაილი ყველა გვერდზეა ჩართული, მონაცემი კი ყველას არ სჭირდება.
  // ადრე ბიბლიის ან „გაეცი“ გვერდიც ყველა სერიას, გუნდსა და ჯგუფს
  // ითხოვდა. ახლა მხოლოდ იმას ვითხოვთ, რისი ადგილიც გვერდზე არსებობს.
  const has = selector => !!document.querySelector(selector);
  const need = {
    site: has('[id^="sanity-"]:not(#sanity-elders-wrap):not([id^="sanity-pastor"]), #building-video-container, .building-video-wrap, #sermonFacade, #outlineBtn'),
    events: has('#openEvents, .event-card[data-event], #openCampModal'),
    groups: has('.groups-grid'),
    team: has('[id^="sanity-pastor"], #sanity-elders-wrap'),
    sermons: has('.series-grid, #seriesFallback, #sermonFacade'),
    latest: has('#sanity-latest-sermon, #sermonFacade, [data-latest-sermon-link]')
  };

  const parts = [];
  if (need.site) parts.push(`
    "siteContent": *[_type == "siteContent"][0]{
      title,
      youtubeUrl,
      "imageUrl": imageUrl.asset->url,
      buildingSubtitle,
      buildingTitle,
      buildingText1,
      buildingText2,
      latestSermonUrl,
      youthCampVideoUrl,
      youthCampTitle,
      youthCampDesc1,
      youthCampDesc2,
      kidsCampVideoUrl,
      kidsCampTitle,
      kidsCampDesc1,
      kidsCampDesc2,
      weeklyVerses[]{text, ref},
      weeklyVerseText,
      weeklyVerseRef,
      "weeklyVersePdf": weeklyVersePdf.asset->{url, originalFilename, size, _createdAt}
    }`);
  if (need.events) parts.push(`
    "events": *[_type == "registrationEvent"] | order(_createdAt asc) {
      eventId,
      title,
      status,
      dateText,
      detailsText,
      description,
      "imageUrl": imageUrl.asset->url
    }`);
  if (need.groups) parts.push(`
    "familyGroups": *[_type == "familyGroup"] | order(order asc) {
      title,
      leader,
      formLeader,
      time,
      cardTime,
      badge,
      location,
      groupType,
      excerpt,
      description,
      mapUrl
    }`);
  if (need.team) parts.push(`
    "teamMembers": *[_type == "teamMember"] | order(order asc) {
      _id,
      name,
      memberRole,
      roleLabel,
      tagline,
      bio1,
      bio2,
      email,
      photoUrl,
      "photoAssetUrl": photo.asset->url
    }`);
  if (need.sermons) parts.push(`
    "sermons": *[_type == "sermonSeries"] | order(order asc, _createdAt desc) {
      title,
      subtitle,
      category,
      "thumbnailUrl": thumbnailUrl.asset->url,
      description,
      speaker,
      episodes[] {
        title,
        speaker,
        youtubeUrl,
        duration
      }
    }`);

  // Runs in parallel with the Sanity query; both paths update the page.
  // ბოლო ქადაგება მხოლოდ იმ გვერდებს სჭირდება, სადაც მისი ბლოკია.
  const latestVideoIdPromise = need.latest ? fetchLatestPlaylistVideoId() : Promise.resolve(null);
  latestVideoIdPromise.then(applyLatestSermonId);

  // ამ გვერდს Sanity-დან არაფერი სჭირდება — მოთხოვნას საერთოდ არ ვაგზავნით.
  if (!parts.length) {
    renderDailyVerse();
    return;
  }

  const groqQuery = '{' + parts.join(',') + '\n  }';
  const url =`https://${PROJECT_ID}.apicdn.sanity.io/${API_VERSION}/data/query/${DATASET}?query=${encodeURIComponent(groqQuery)}`;

  fetch(url)
    // შეცდომის პასუხიც (ლიმიტი, სერვერის ხარვეზი) JSON-ია — შეუმოწმებლად
    // გვერდი ცარიელი რჩებოდა, სათადარიგო შეტყობინების გარეშე.
    .then(response => {
      if (!response.ok) throw new Error('Sanity: HTTP ' + response.status);
      return response.json();
    })
    .then(async data => {
      if (!data || !data.result) throw new Error('Sanity: პასუხში შედეგი არ არის');
      if (data && data.result) {
        const { siteContent, events, sermons, familyGroups, teamMembers } = data.result;

        renderFamilyGroups(familyGroups);
        renderTeam(teamMembers);
        renderOpenEvents(events);

        // 1. UPDATE SITECONTENT PROPERTIES
        if (siteContent) {
          // Main Title
          if (siteContent.title) {
            const titleEl = document.getElementById('sanity-main-title');
            if (titleEl) titleEl.textContent = siteContent.title;
          }

          // Main Video
          if (siteContent.youtubeUrl) {
            const videoUrl = siteContent.youtubeUrl;
            const containerEl = document.getElementById('building-video-container') || document.querySelector('.building-video-wrap .video-container');
            if (containerEl) {
              if (videoUrl.includes('.mp4') || videoUrl.includes('cloudinary.com')) {
                const { src, poster } = videoUrl.includes('cloudinary.com')
                  ? cloudinaryVideoSources(videoUrl)
                  : { src: videoUrl, poster: '' };

                // src-ს აქ არ ვსვამთ: ვიდეოს script.js-ის დამკვირვებელი ტვირთავს
                // (data-src → src) და უშვებს, როცა ბლოკს ეკრანთან ჩამოსქროლავენ.
                // სტატიკური HTML-ის იგივე ვიდეოს თავიდან აღარ ვხატავთ.
                const currentVideo = containerEl.querySelector('video');
                if (!currentVideo || currentVideo.dataset.src !== src) {
                  containerEl.innerHTML = `
                    <video
                        id="sanity-video-element"
                        data-src="${escapeHtml(src)}"
                        ${poster ? `data-poster="${escapeHtml(poster)}"` : ''}
                        autoplay
                        loop
                        muted
                        playsinline
                        preload="none"
                        style="width: 100%; height: 100%; object-fit: cover; position: absolute; top: 0; left: 0; pointer-events: none;">
                    </video>
                  `;

                  // iOS Safari innerHTML-ით ჩასმულ ვიდეოზე muted ატრიბუტს ყოველთვის
                  // არ ითვალისწინებს, თავისით კი მხოლოდ უხმო ვიდეო ეშვება.
                  const injectedVideo = containerEl.querySelector('video');
                  if (injectedVideo) {
                    injectedVideo.muted = true;
                    injectedVideo.playsInline = true;
                  }
                }
              } else {
                const videoDetails = getVideoDetails(videoUrl);
                if (videoDetails) {
                  if (videoDetails.platform === 'vimeo') {
                    containerEl.innerHTML = `
                      <iframe 
                          id="sanity-video-iframe"
                          src="https://player.vimeo.com/video/${videoDetails.id}?autoplay=1&mute=1&loop=1&autopause=0&background=1" 
                          allow="autoplay; fullscreen; picture-in-picture" 
                          referrerpolicy="strict-origin-when-cross-origin"
                          allowfullscreen
                          style="width: 100%; height: 100%; position: absolute; top: 0; left: 0; pointer-events: none;"
                          frameborder="0">
                      </iframe>
                    `;
                  } else {
                    containerEl.innerHTML = `
                      <iframe 
                          id="sanity-video-iframe"
                          src="https://www.youtube-nocookie.com/embed/${videoDetails.id}?autoplay=1&mute=1&loop=1&playlist=${videoDetails.id}&controls=0&rel=0&modestbranding=1&disablekb=1&fs=0&iv_load_policy=3&showinfo=0&vq=hd1080" 
                          allow="autoplay; encrypted-media" 
                          referrerpolicy="strict-origin-when-cross-origin"
                          allowfullscreen
                          style="width: 100%; height: 100%; position: absolute; top: 0; left: 0; pointer-events: none;"
                          frameborder="0">
                      </iframe>
                    `;
                  }
                }
              }
            }
          }

          // Main Image (Background of Hero Section)
          if (siteContent.imageUrl) {
            const imgEl = document.getElementById('sanity-main-image');
            if (imgEl) imgEl.style.backgroundImage = `url('${sanityImageUrl(siteContent.imageUrl, 1920)}')`;
          }

          // Building Section Texts
          if (siteContent.buildingSubtitle) {
            const el = document.getElementById('sanity-building-subtitle');
            if (el) el.textContent = siteContent.buildingSubtitle;
          }
          if (siteContent.buildingTitle) {
            const el = document.getElementById('sanity-building-title');
            if (el) el.textContent = siteContent.buildingTitle;
          }
          if (siteContent.buildingText1) {
            const el = document.getElementById('sanity-building-text1');
            if (el) el.textContent = siteContent.buildingText1;
          }
          if (siteContent.buildingText2) {
            const el = document.getElementById('sanity-building-text2');
            if (el) el.textContent = siteContent.buildingText2;
          }

          // ბოლო ქადაგება: წყარო YouTube-ის feed-ია, Sanity მხოლოდ სარეზერვო.
          // განზრახ ცალკე ჯაჭვში — feed-ის ლოდინმა დანარჩენი კონტენტის
          // გამოჩენა არ უნდა დააყოვნოს.
          latestVideoIdPromise.then(feedId => {
            let sermonId = feedId;
            if (!sermonId && siteContent.latestSermonUrl) {
              sermonId = getYouTubeId(siteContent.latestSermonUrl);
            }
            applyLatestSermonId(sermonId);

            // Main Sermon Player falls back to the first Sanity episode only
            // when neither the playlist feed nor latestSermonUrl gave an id.
            if (!sermonId && sermons && sermons.length > 0) {
              const firstEpisode = sermons[0]?.episodes?.[0];
              const fallbackId = firstEpisode ? getYouTubeId(firstEpisode.youtubeUrl) : null;
              if (fallbackId) setSermonFacade(fallbackId);
            }
          });

          // Youth Camp (Youth Page)
          if (siteContent.youthCampVideoUrl) {
            const videoDetails = getVideoDetails(siteContent.youthCampVideoUrl);
            const campVideoEl = document.getElementById('sanity-youth-camp-video');
            if (videoDetails && campVideoEl) {
              const campVideoId = videoDetails.id;
              const platform = videoDetails.platform;
              campVideoEl.setAttribute('data-video-id', campVideoId);
              campVideoEl.setAttribute('data-video-platform', platform);
              if (platform === 'vimeo') {
                campVideoEl.style.backgroundSize = 'cover';
                campVideoEl.style.backgroundPosition = 'center';
                campVideoEl.style.position = 'relative';
                fetch(`https://vimeo.com/api/v2/video/${campVideoId}.json`)
                  .then(res => res.json())
                  .then(data => {
                    if (data && data[0] && data[0].thumbnail_large) {
                      campVideoEl.style.backgroundImage = `linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.4)), url('${data[0].thumbnail_large}')`;
                    }
                  })
                  .catch(err => {
                    console.error('Error fetching Vimeo thumbnail:', err);
                    campVideoEl.style.backgroundColor = '#1e1e1e';
                  });
              } else {
                if (typeof setYouTubeThumbnailBackground === 'function') {
                  setYouTubeThumbnailBackground(campVideoEl, campVideoId, 'linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.4))');
                } else {
                  campVideoEl.style.backgroundImage = `linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.4)), url('https://img.youtube.com/vi/${campVideoId}/hqdefault.jpg')`;
                }
              }
            }
          }
          if (siteContent.youthCampTitle) {
            const el = document.getElementById('sanity-youth-camp-title');
            if (el) el.textContent = siteContent.youthCampTitle;
          }
          if (siteContent.youthCampDesc1) {
            const el = document.getElementById('sanity-youth-camp-desc1');
            if (el) el.textContent = siteContent.youthCampDesc1;
          }
          if (siteContent.youthCampDesc2) {
            const el = document.getElementById('sanity-youth-camp-desc2');
            if (el) el.textContent = siteContent.youthCampDesc2;
          }

          // Kids Camp (Kids Page)
          if (siteContent.kidsCampVideoUrl) {
            const videoDetails = getVideoDetails(siteContent.kidsCampVideoUrl);
            const kidsVideoEl = document.getElementById('sanity-kids-camp-video');
            if (videoDetails && kidsVideoEl) {
              const kidsVideoId = videoDetails.id;
              const platform = videoDetails.platform;
              kidsVideoEl.setAttribute('data-video-id', kidsVideoId);
              kidsVideoEl.setAttribute('data-video-platform', platform);
              if (platform === 'vimeo') {
                kidsVideoEl.style.backgroundSize = 'cover';
                kidsVideoEl.style.backgroundPosition = 'center';
                kidsVideoEl.style.position = 'relative';
                fetch(`https://vimeo.com/api/v2/video/${kidsVideoId}.json`)
                  .then(res => res.json())
                  .then(data => {
                    if (data && data[0] && data[0].thumbnail_large) {
                      kidsVideoEl.style.backgroundImage = `linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.4)), url('${data[0].thumbnail_large}')`;
                    }
                  })
                  .catch(err => {
                    console.error('Error fetching Vimeo thumbnail:', err);
                    kidsVideoEl.style.backgroundColor = '#1e1e1e';
                  });
              } else {
                if (typeof setYouTubeThumbnailBackground === 'function') {
                  setYouTubeThumbnailBackground(kidsVideoEl, kidsVideoId, 'linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.4))');
                } else {
                  kidsVideoEl.style.backgroundImage = `linear-gradient(rgba(0,0,0,0.3), rgba(0,0,0,0.4)), url('https://img.youtube.com/vi/${kidsVideoId}/hqdefault.jpg')`;
                }
              }
            }
          }
          if (siteContent.kidsCampTitle) {
            const el = document.getElementById('sanity-kids-camp-title');
            if (el) el.textContent = siteContent.kidsCampTitle;
          }
          if (siteContent.kidsCampDesc1) {
            const el = document.getElementById('sanity-kids-camp-desc1');
            if (el) el.textContent = siteContent.kidsCampDesc1;
          }
          if (siteContent.kidsCampDesc2) {
            const el = document.getElementById('sanity-kids-camp-desc2');
            if (el) el.textContent = siteContent.kidsCampDesc2;
          }

          // დღის მუხლები (მთავარი გვერდი). თავად დახატვა ქვემოთ,
          // .finally()-ში ხდება — ისე ღილაკი მაშინაც მუშაობს, როცა
          // Sanity-სთან კავშირი ვერ დამყარდა.
          dailyVerseData = siteContent;
          // მუხლების PDF. ბმული მარკაპში დამალულია და მხოლოდ
          // აქ, ფაილის არსებობისას, იხსნება.
          const pdf = siteContent.weeklyVersePdf;
          if (pdf && pdf.url) {
            // ქადაგებების გვერდი: ღილაკი გაზიარების გვერდით.
            sermonOutline = pdf;
            renderPlayerActions();
            const el = document.getElementById('sanity-weekly-verse-pdf');
            if (el) {
              // Sanity-ს CDN სხვა დომენია, ამიტომ download ატრიბუტს
              // ბრაუზერი იგნორირებს — PDF ახალ ტაბში იხსნება.
              el.href = pdf.url;
              const meta = document.getElementById('sanity-weekly-verse-pdf-meta');
              if (meta && pdf.size) {
                const kb = pdf.size / 1024;
                meta.textContent = kb >= 1024
                  ? '· ' + (kb / 1024).toFixed(1) + ' MB'
                  : '· ' + Math.round(kb) + ' KB';
              }
              el.hidden = false;
            }
          }
        }

        // 2. UPDATE EVENTS (REGISTRATION PAGE + CAMP PAGES)
        applyCampRegistrationStatus(events);

        if (events && events.length > 0) {
          events.forEach(evt => {
            // eventId CMS-იდან მოდის: ბრჭყალიანი მნიშვნელობა სელექტორს ტეხდა,
            // შეცდომა კი ქვემოთ ქადაგებების სიის დახატვასაც აჩერებდა.
            const card = Array.prototype.find.call(
              document.querySelectorAll('.event-card[data-event]'),
              el => el.getAttribute('data-event') === evt.eventId
            );
            if (card) {
              const isActive = evt.status === 'active';
              const statusText = isActive ? 'ღიაა' : 'დასრულდა';
              const statusClassToRemove = isActive ? 'status-closed' : 'status-active';
              const statusClassToAdd = isActive ? 'status-active' : 'status-closed';
              const buttonText = isActive ? 'რეგისტრაციის გავლა' : 'რეგისტრაცია დასრულდა';
              const metaIconClass = evt.eventId === 'conference' ? 'fa-location-dot' : 'fa-users';

              // Update card classes
              card.classList.remove(statusClassToRemove);
              card.classList.add(statusClassToAdd);

              // Update status badge
              const badge = card.querySelector('.event-status-badge');
              if (badge) badge.textContent = statusText;

              // Update image
              const img = card.querySelector('.event-image-wrap img');
              if (img && evt.imageUrl) {
                img.src = sanityImageUrl(evt.imageUrl, 800);
              }

              // Update title
              const title = card.querySelector('.event-title');
              if (title && evt.title) title.textContent = evt.title;

              // Update metadata rows
              const metas = card.querySelectorAll('.event-meta');
              if (metas.length >= 2) {
                if (evt.dateText) {
                  metas[0].innerHTML = `<i class="fa-regular fa-calendar"></i> ${escapeHtml(evt.dateText)}`;
                }
                if (evt.detailsText) {
                  metas[1].innerHTML = `<i class="fa-solid ${metaIconClass}"></i> ${escapeHtml(evt.detailsText)}`;
                }
              }

              // Update description
              const desc = card.querySelector('.event-description');
              if (desc && evt.description) {
                desc.textContent = evt.description;
                linkCampTeaser(desc, evt.eventId);
              }

              // Update button
              const button = card.querySelector('.btn-register-cta');
              if (button) {
                button.textContent = buttonText;
                if (isActive) {
                  button.removeAttribute('disabled');
                } else {
                  button.setAttribute('disabled', 'true');
                }
              }
            }
          });
        }

        // 3. UPDATE SERMONS (SERMONS PAGE)
        if (!sermons || sermons.length === 0) {
          showSermonsFallback('empty');
        } else {
          const seriesGrid = document.querySelector('.series-grid');
          if (seriesGrid) {
            // Keep static cards that are NOT in Sanity (e.g. by title)
            const staticCards = Array.from(seriesGrid.querySelectorAll('.series-card'));
            const sanityTitles = new Set(sermons.map(s => textOr(s.title).trim().toLowerCase()));
            
            const uniqueStaticCards = staticCards.filter(card => {
              const titleEl = card.querySelector('.series-info h3');
              if (!titleEl) return false;
              const title = titleEl.textContent.trim().toLowerCase();
              return !sanityTitles.has(title);
            });

            let sermonsHtml = '';
            sermons.forEach(series => {
              let episodesHtml = '';
              const episodeCount = series.episodes ? series.episodes.length : 0;
              
              if (series.episodes) {
                series.episodes.forEach((ep, index) => {
                  const epVideoId = getYouTubeId(ep.youtubeUrl);
                  // მონიშნულია მხოლოდ ის ეპიზოდი, რომელიც მართლა პლეერშია.
                  const isPlayingClass = (epVideoId && epVideoId === markedSermonId) ? 'is-playing' : '';
                  // ეპიზოდის სპიკერი თუ არ წერია, სერიისას ვიყენებთ.
                  const epSpeaker = textOr(ep.speaker, textOr(series.speaker));
                  episodesHtml += `
                    <div class="episode-item ${isPlayingClass}" data-video-id="${escapeHtml(epVideoId || '')}">
                        <div class="episode-title-block">
                            <span class="episode-title"><i class="fa-solid fa-play"></i> ${escapeHtml(textOr(ep.title, 'ეპიზოდი ' + (index + 1)))}</span>
                            ${epSpeaker ? `<span class="episode-speaker">სპიკერი: ${escapeHtml(epSpeaker)}</span>` : ''}
                        </div>
                        ${ep.duration ? `<span class="episode-meta">${escapeHtml(ep.duration)}</span>` : ''}
                    </div>
                  `;
                });
              }

              // ყველა CMS ველი escape-ით: სათაურში „&“ ან „<“ მარკაპს არ უნდა შლიდეს.
              const seriesTitle = escapeHtml(textOr(series.title, 'უსათაურო სერია'));
              sermonsHtml += `
                <div class="series-card" data-category="${escapeHtml(textOr(series.category, 'biblical'))}">
                    <div class="series-thumbnail">
                        <div class="thumbnail-img-wrap">
                            <img src="${escapeHtml(sanityImageUrl(series.thumbnailUrl, 600) || 'https://picsum.photos/600/400')}" alt="${seriesTitle}" loading="lazy" onerror="this.onerror=null; this.src='https://picsum.photos/600/400';">
                        </div>
                        <div class="series-meta-details">
                            <div class="meta-description-section">
                                <span class="meta-label">სერიის შესახებ</span>
                                <p class="meta-description-text">${escapeHtml(textOr(series.description))}</p>
                            </div>
                            <div class="meta-tags-section">
                                <div class="meta-tag">
                                    <i class="fa-solid fa-folder"></i>
                                    <div>კატეგორია: ${
                                      series.category === 'spiritual' ? 'სულიერი ზრდა' :
                                      series.category === 'family' ? 'ოჯახი & ცხოვრება' : 'ბიბლიური სწავლებები'
                                    }</div>
                                </div>
                                <div class="meta-tag">
                                    <i class="fa-solid fa-user"></i>
                                    <div>სპიკერი: ${escapeHtml(textOr(series.speaker, '—'))}</div>
                                </div>
                            </div>
                        </div>
                    </div>
                    <div class="series-main">
                        <div class="series-header">
                            <div class="series-info">
                                <h3>${seriesTitle}</h3>
                                <p>${escapeHtml(textOr(series.subtitle))}</p>
                            </div>
                            <div style="display: flex; align-items: center;">
                                <span class="series-badge">${episodeCount} ეპიზოდი</span>
                                <i class="fa-solid fa-chevron-down series-icon"></i>
                            </div>
                        </div>
                        <div class="episodes-panel">
                            <div class="episodes-list">
                                ${episodesHtml}
                            </div>
                        </div>
                    </div>
                </div>
              `;
            });
            
            // Rebuild container and append cards
            const tempDiv = document.createElement('div');
            tempDiv.innerHTML = sermonsHtml;
            const sanityCards = Array.from(tempDiv.children);
            
            seriesGrid.innerHTML = '';
            sanityCards.forEach(card => seriesGrid.appendChild(card));
            uniqueStaticCards.forEach(card => seriesGrid.appendChild(card));

            // ეპიზოდები ახლა გაჩნდა DOM-ში — პროგრესის ზოლი და „ნანახია“
            // ნიშანი მათზეც უნდა დაიხატოს.
            refreshWatchUI();
          }
        }
      }
    })
    .catch(error => {
      console.error('Error fetching data from Sanity:', error);
      showSermonsFallback('error');
    })
    // წარმატებაზეც და შეცდომაზეც — ერთხელ. კავშირის გარეშე მუხლი
    // მარკაპში ჩაწერილი რჩება, სერიის მთვლელი კი მაინც მუშაობს.
    .finally(renderDailyVerse);
}

// ── ცალკეული ყოველკვირეული ქადაგებები (ქადაგებების გვერდი) ──────────
// წლიური playlist-ებიდან. სერიები Sanity-ში რჩება — აქ მხოლოდ ის
// ქადაგებებია, რომლებიც სერიაში არ ერთიანდება.

const KA_MONTHS = [
  'იანვარი', 'თებერვალი', 'მარტი', 'აპრილი', 'მაისი', 'ივნისი',
  'ივლისი', 'აგვისტო', 'სექტემბერი', 'ოქტომბერი', 'ნოემბერი', 'დეკემბერი'
];

// rss2json თარიღს "2026-08-31 18:17:04" სახით აბრუნებს — Date-ის
// კონსტრუქტორს ეს ფორმატი სტანდარტულად არ აქვს, ამიტომ ხელით ვშლით.
function formatFeedDate(pubDate) {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})/.exec(pubDate || '');
  if (!m) return '';
  return `${Number(m[3])} ${KA_MONTHS[Number(m[2]) - 1] || ''}, ${m[1]}`;
}

function feedDateValue(pubDate) {
  const m = /^([0-9]{4})-([0-9]{2})-([0-9]{2})/.exec(pubDate || '');
  return m ? Number(m[1] + m[2] + m[3]) : 0;
}

// YouTube-ზე სათაურები "ქადაგება | 30 აგვისტო, 2026" სახისაა.
// სადაც ასე არ არის, თარიღს feed-იდან ან არქივიდან ვიღებთ.
// „|“-ის შემდეგ ყოველთვის თარიღი არ წერია („რწმენის მიზანი | სპარტაკ
// ჭანკვეტაძე“) — ასეთი კუდი თარიღად აღარ ჩანს: მქადაგებელი ბარათზე
// ისედაც ცალკე წერია.
function splitSermonTitle(raw, pubDate) {
  const text = (raw || '').trim();
  const i = text.lastIndexOf('|');
  if (i > 0) {
    const title = text.slice(0, i).trim();
    const tail = text.slice(i + 1).trim();
    const isDate = /\d/.test(tail) && KA_MONTHS.some(m => tail.indexOf(m) !== -1);
    if (title && isDate) return { title: title, date: tail };
    if (title && tail) return { title: title, date: formatFeedDate(pubDate) };
  }
  return { title: text, date: formatFeedDate(pubDate) };
}

// laterIds — „შემდეგში საყურებლის“ ID-ები (Set). სიის დამხატავი ერთხელ
// კითხულობს და ყველა ბარათს გადასცემს: ადრე ყოველი ბარათი localStorage-ს
// თავიდან კითხულობდა — ძებნისას 77-ჯერ ყოველ აკრეფილ ასოზე.
function weeklySermonCard(item, showYear, laterIds) {
  // feed-ის ჩანაწერს pubDate აქვს, არქივისას — date.
  const parts = splitSermonTitle(item.title, item.pubDate || item.date);
  // ძებნისას წლები ერევა, ამიტომ თითოეულს წელს ვაწერთ.
  const badge = showYear && item.year
    ? `<span class="weekly-year-badge">${escapeHtml(item.year)}</span>`
    : '';
  // სანიშნე ბარათის გვერდითაა და არა შიგნით — ღილაკში ღილაკი არ შეიძლება.
  const saved = laterIds ? laterIds.has(item.id) : isLater(item.id);
  return `
    <div class="weekly-card">
    <button type="button" class="weekly-item" data-video-id="${escapeHtml(item.id)}">
      <span class="weekly-thumb">
        <img src="https://img.youtube.com/vi/${encodeURIComponent(item.id)}/hqdefault.jpg" alt="" loading="lazy">
        <span class="weekly-play" aria-hidden="true"><i class="fa-solid fa-play"></i></span>
      </span>
      <span class="weekly-body">
        <span class="weekly-title">${escapeHtml(parts.title)}</span>
        ${item.preacher ? `<span class="weekly-preacher"><i class="fa-regular fa-user" aria-hidden="true"></i>${escapeHtml(item.preacher)}</span>` : ''}
        ${parts.date ? `<span class="weekly-date"><i class="fa-regular fa-calendar" aria-hidden="true"></i>${escapeHtml(parts.date)}</span>` : ''}
        ${badge}
      </span>
    </button>
    ${laterToggleHtml(item.id, saved)}
    </div>`;
}

// ══ მუხლის მისამართი → ბიბლიის გვერდის ბმული ═══════════════════════
// „ფსალმუნი 22:1", „1 კორ. 13:4-7", „იოანე 3:16" → pages/bible.html#p=წიგნი.თავი.მუხლი
// სახელი ვერ ვიცანით — ბმული არ ჩნდება.
//
// წიგნის ნომერი holybible.ge-ს რიგია და არა პროტესტანტული: საქმეების
// შემდეგ ჯერ იაკობი, პეტრე, იოანე და იუდაა (45–51), რომაელები კი 52-ე.
// ადრე ნომრები ხელით ეწერა პროტესტანტული რიგით და „რომაელთა 5:8"
// იაკობის 5:8-ს ხსნიდა. ამიტომ ნომერი ხელით აღარსად იწერება: ის BIBLE_BOOKS-ში
// სახელის ადგილიდან გამოითვლება. BIBLE_BOOKS ზუსტად holybible.ge-ს
// bibleNames-ია (პირველი სამი სათაურის გარეშე) — მას ყოველდღიურად
// scripts/check-bible-books.js ადარებს და განსხვავებისას ვარდება.
const BIBLE_BOOKS = [
  'დაბადება', 'გამოსვლა', 'ლევიანნი', 'რიცხვნი', 'მეორე რჯული', 'იესო ნავეს ძე', 'მსაჯული', 'რუთი',
  '1 მეფეთა', '2 მეფეთა', '3 მეფეთა', '4 მეფეთა', '1 ნეშტთა', '2 ნეშტთა', 'ეზრა', 'ნეემია', 'ესთერი', 'იობი',
  'ფსალმუნები', 'იგავნი სოლომონისა', 'ეკლესიასტე', 'ქებათა-ქება სოლომონისა', 'ესაია', 'იერემია',
  'გოდება იერემიასი', 'ეზეკიელი', 'დანიელი', 'ოსია', 'იოველი', 'ამოსი', 'აბდია', 'იონა', 'მიქა', 'ნაუმი',
  'აბაკუმი', 'სოფონია', 'ანგია', 'ზაქარია', 'მალაქია',
  'მათეს სახარება', 'მარკოზის სახარება', 'ლუკას სახარება', 'იოანეს სახარება', 'მოციქულთა საქმეები',
  'იაკობის წერილი', '1 პეტრეს წერილი', '2 პეტრეს წერილი', '1 იოანე', '2 იოანე', '3 იოანე', 'იუდა',
  'რომაელთა მიმართ', '1 კორინთელთა მიმართ', '2 კორინთელთა მიმართ', 'გალატელთა მიმართ', 'ეფესელთა მიმართ',
  'ფილიპელთა მიმართ', 'კოლასელთა მიმართ', '1 თესალონიკელთა მიმართ', '2 თესალონიკელთა მიმართ',
  '1 ტიმოთეს მიმართ', '2 ტიმოთეს მიმართ', 'ტიტეს მიმართ', 'ფილიმონის მიმართ', 'ებრაელთა მიმართ', 'გამოცხადება'
];

// ყოველი სტრიქონი: BIBLE_BOOKS-ის ზუსტი სახელი → მისამართში შესაძლო ფორმები.
// ნომერს აქ არ ვწერთ — ის ზემოთა სიიდან იანგარიშება.
const BIBLE_BOOK_NAMES = [
  ['დაბადება', ['დაბადება', 'დაბ']], ['გამოსვლა', ['გამოსვლა', 'გამ']],
  ['ლევიანნი', ['ლევიანნი', 'ლევიანები', 'ლევ']], ['რიცხვნი', ['რიცხვნი', 'რიცხვთა', 'რიცხ']],
  ['მეორე რჯული', ['მეორე რჯული', 'მეორე რჯულ', '2 რჯული', '2 რჯულ', 'რჯული', 'რჯ', '2 სჯული', '2 სჯულ', 'სჯული']],
  ['იესო ნავეს ძე', ['იესო ნავეს ძე', 'იესო ნავე', 'ისუ ნავე', 'ისუ']],
  ['მსაჯული', ['მსაჯულთა', 'მსაჯულნი', 'მსაჯული', 'მსაჯ']], ['რუთი', ['რუთი', 'რუთ']],
  ['1 მეფეთა', ['1 სამუელი', '1 სამ', '1 მეფეთა', '1 მეფ']], ['2 მეფეთა', ['2 სამუელი', '2 სამ', '2 მეფეთა', '2 მეფ']],
  ['3 მეფეთა', ['3 მეფეთა', '3 მეფ']], ['4 მეფეთა', ['4 მეფეთა', '4 მეფ']],
  ['1 ნეშტთა', ['1 ნეშტთა', '1 ნეშტ', '1 მატიანე']], ['2 ნეშტთა', ['2 ნეშტთა', '2 ნეშტ', '2 მატიანე']],
  ['ეზრა', ['ეზრა']], ['ნეემია', ['ნეემია', 'ნეემ']], ['ესთერი', ['ესთერი', 'ესთ']], ['იობი', ['იობი', 'იობ']],
  ['ფსალმუნები', ['ფსალმუნები', 'ფსალმუნნი', 'ფსალმუნი', 'ფსალმ', 'ფს']],
  ['იგავნი სოლომონისა', ['იგავნი სოლომონისა', 'იგავნი', 'იგავები', 'იგავი', 'იგავ']],
  ['ეკლესიასტე', ['ეკლესიასტე', 'ეკლ']],
  ['ქებათა-ქება სოლომონისა', ['ქებათა-ქება', 'ქებათა ქება', 'ქებათა-ქებ', 'ქებათა ქებ', 'ქება']],
  ['ესაია', ['ესაია', 'ეს']], ['იერემია', ['იერემია', 'იერ']], ['გოდება იერემიასი', ['გოდება იერემიასი', 'გოდება', 'გოდ']],
  ['ეზეკიელი', ['ეზეკიელი', 'ეზეკ']], ['დანიელი', ['დანიელი', 'დან']], ['ოსია', ['ოსია', 'ოს']],
  ['იოველი', ['იოველი', 'იოვ']], ['ამოსი', ['ამოსი', 'ამ']], ['აბდია', ['აბდია', 'აბდ']], ['იონა', ['იონა', 'იონ']],
  ['მიქა', ['მიქა', 'მიქ']], ['ნაუმი', ['ნაუმი', 'ნაუმ']], ['აბაკუმი', ['აბაკუმი', 'აბაკ']],
  ['სოფონია', ['სოფონია', 'სოფ']], ['ანგია', ['ანგია', 'ანგ']], ['ზაქარია', ['ზაქარია', 'ზაქ']], ['მალაქია', ['მალაქია', 'მალ']],
  ['მათეს სახარება', ['მათეს სახარება', 'მათე', 'მათ']],
  ['მარკოზის სახარება', ['მარკოზის სახარება', 'მარკოზი', 'მარკოზ', 'მარკ']],
  ['ლუკას სახარება', ['ლუკას სახარება', 'ლუკა', 'ლუკ']],
  ['იოანეს სახარება', ['იოანეს სახარება', 'იოანე', 'იოან', 'ინ']],
  ['მოციქულთა საქმეები', ['მოციქულთა საქმეები', 'მოციქულთა საქმენი', 'საქმე მოციქულთა', 'საქმეები', 'საქმენი', 'საქმე', 'საქ']],
  ['იაკობის წერილი', ['იაკობის წერილი', 'იაკობი', 'იაკობ', 'იაკ']],
  ['1 პეტრეს წერილი', ['1 პეტრე', '1 პეტ']], ['2 პეტრეს წერილი', ['2 პეტრე', '2 პეტ']],
  ['1 იოანე', ['1 იოანე', '1 იოან', '1 ინ']], ['2 იოანე', ['2 იოანე', '2 იოან', '2 ინ']], ['3 იოანე', ['3 იოანე', '3 იოან', '3 ინ']],
  ['იუდა', ['იუდა', 'იუდ']],
  ['რომაელთა მიმართ', ['რომაელთა', 'რომაელებს', 'რომ']],
  ['1 კორინთელთა მიმართ', ['1 კორინთელთა', '1 კორინთელებს', '1 კორ']],
  ['2 კორინთელთა მიმართ', ['2 კორინთელთა', '2 კორინთელებს', '2 კორ']],
  ['გალატელთა მიმართ', ['გალატელთა', 'გალატელებს', 'გალ']],
  ['ეფესელთა მიმართ', ['ეფესელთა', 'ეფესელებს', 'ეფეს', 'ეფ']],
  ['ფილიპელთა მიმართ', ['ფილიპელთა', 'ფილიპელებს', 'ფილიპ', 'ფილ']],
  ['კოლასელთა მიმართ', ['კოლოსელთა', 'კოლასელთა', 'კოლოსელებს', 'კოლ']],
  ['1 თესალონიკელთა მიმართ', ['1 თესალონიკელთა', '1 თესალონიკელებს', '1 თეს']],
  ['2 თესალონიკელთა მიმართ', ['2 თესალონიკელთა', '2 თესალონიკელებს', '2 თეს']],
  ['1 ტიმოთეს მიმართ', ['1 ტიმოთე', '1 ტიმ']], ['2 ტიმოთეს მიმართ', ['2 ტიმოთე', '2 ტიმ']],
  ['ტიტეს მიმართ', ['ტიტე', 'ტიტ']], ['ფილიმონის მიმართ', ['ფილიმონი', 'ფილიმ', 'ფლმ']],
  ['ებრაელთა მიმართ', ['ებრაელთა', 'ებრაელებს', 'ებრ']],
  ['გამოცხადება', ['გამოცხადება', 'იოანეს გამოცხადება', 'გამოცხ', 'აპოკალიფსი']]
];

// [ნომერი, ფორმები] — ნომერი BIBLE_BOOKS-დან. სახელი სიაში თუ არ არის
// (შეცდომით აკრეფილი), ის წიგნი გამოტოვდება და კონსოლში გამოჩნდება —
// არასწორ თავზე გადაყვანას ბმულის არქონა სჯობს.
const BIBLE_BOOK_ALIASES = BIBLE_BOOK_NAMES.map(([name, aliases]) => {
  const n = BIBLE_BOOKS.indexOf(name) + 1;
  if (!n) console.error('ბიბლია: უცნობი წიგნი BIBLE_BOOK_NAMES-ში:', name);
  return [n, aliases];
}).filter(pair => pair[0]);

function parseBibleRef(ref) {
  if (!ref) return null;
  let s = String(ref).toLowerCase()
    .replace(/[„“”"()]/g, ' ')
    .replace(/\b(iii|III)\b|მესამე/g, '3 ')
    .replace(/\b(ii|II)\b|მეორე(?!\s+რჯ)/g, '2 ')
    .replace(/\b(i|I)\b|პირველი/g, '1 ')
    .replace(/[-–—]?\s*ის\s+/g, ' ')
    .replace(/\./g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  // წიგნი (შეიძლება ნომრით), მერე პირველივე თავი და მუხლი: „22:1", „3,16", „119".
  // რთულ მითითებაში („5:8, 12", „5:3-4, 8", „5:8-6:2") ბმული პირველ მუხლზე მიდის.
  const m = s.match(/^((?:[1-4]\s*)?[^\d]+?)\s*(\d+)(?:\s*[:,]\s*(\d+))?(.*)$/);
  if (!m) return null;
  const chapter = Number(m[2]);
  const verse = m[3] ? Number(m[3]) : null;
  const name = m[1].trim();
  if (!name || !chapter) return null;
  // „იოანეს 1 წერილი 3:16" — რიცხვი აქ წიგნისაა და არა თავის; ბმული არ გვინდა.
  if (!verse && /^\s*[ა-ჰ]/.test(m[4])) return null;

  let best = null;
  BIBLE_BOOK_ALIASES.forEach(pair => {
    pair[1].forEach(alias => {
      const a = alias.toLowerCase();
      if ((name === a || name.indexOf(a) === 0) && (!best || a.length > best.len)) {
        best = { book: pair[0], len: a.length };
      }
    });
  });
  if (!best) return null;
  return { book: best.book, chapter, verse };
}

function bibleLinkFor(ref) {
  const r = parseBibleRef(ref);
  if (!r) return '';
  const inPages = /\/pages\//.test(window.location.pathname);
  return (inPages ? '' : 'pages/') + 'bible.html#p=' + r.book + '.' + r.chapter + (r.verse ? '.' + r.verse : '');
}

// ══ დღის მუხლი ═════════════════════════════════════════════════════
// CMS-ში კვირაში ერთხელ იწერება შვიდი მუხლი — თითო დღეს თითო. საიტი
// დღევანდელს თავად ირჩევს, ამიტომ ყოველდღიური განახლება საჭირო არაა.
// წაკითხვის ნიშანი და ზედიზედ დღეების მთვლელი მხოლოდ ვიზიტორის
// ბრაუზერშია — არსად იგზავნება.

let dailyVerseData = null;

const VERSE_KEY = 'efc:verse:v1';
// კვირა ორშაბათიდან იწყება: კვირადღის ქადაგების მუხლები მომდევნო
// შვიდ დღეს მიჰყვება, თავად კვირადღე კი რიგის ბოლოშია.
const VERSE_LABELS = ['ორ', 'სა', 'ოთ', 'ხუ', 'პა', 'შა', 'კვ'];
const VERSE_DAY_NAMES = ['ორშაბათი', 'სამშაბათი', 'ოთხშაბათი', 'ხუთშაბათი', 'პარასკევი', 'შაბათი', 'კვირა'];
// სერიის დასათვლელად ორი თარიღიც კმარა, მაგრამ დღეების ზოლს მიმდინარე
// კვირის შვიდივე დღე სჭირდება. ორმოცდაათი ჩანაწერი ~1 KB-ია.
const VERSE_MAX_DAYS = 50;
// ამაზე გრძელი მუხლი უფრო პატარა შრიფტით იწერება. ზღვარი გაზომვით
// შეირჩა: 180 სიმბოლო მობილურზე დაახლოებით შვიდ სტრიქონს იკავებს.
const VERSE_LONG_CHARS = 180;

// თარიღი ადგილობრივი დროით, YYYY-MM-DD. UTC-ს ვერ გამოვიყენებთ:
// საღამოს გვიან წაკითხვა მეორე დღეს ჩაეთვლებოდა.
function verseDayKey(date) {
  const d = date || new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return d.getFullYear() + '-' + m + '-' + day;
}

function verseYesterdayKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return verseDayKey(d);
}

function readVerseState() {
  const empty = { last: '', streak: 0, days: {} };
  try {
    const raw = JSON.parse(localStorage.getItem(VERSE_KEY));
    if (!raw || typeof raw !== 'object') return empty;
    return {
      last: typeof raw.last === 'string' ? raw.last : '',
      streak: typeof raw.streak === 'number' ? raw.streak : 0,
      days: (raw.days && typeof raw.days === 'object') ? raw.days : {}
    };
  } catch (e) { return empty; }
}

function writeVerseState(state) {
  try {
    const keys = Object.keys(state.days);
    if (keys.length > VERSE_MAX_DAYS) {
      keys.sort().slice(0, keys.length - VERSE_MAX_DAYS)
        .forEach(k => { delete state.days[k]; });
    }
    localStorage.setItem(VERSE_KEY, JSON.stringify(state));
  } catch (e) { /* კვოტა ან private mode */ }
}

// გუშინდელზე ძველი ჩანაწერი სერიას წყვეტს — შენახული რიცხვი
// ავტომატურად აღარ ითვლება.
function verseStreakNow(state) {
  if (!state.last) return 0;
  return (state.last === verseDayKey() || state.last === verseYesterdayKey())
    ? state.streak
    : 0;
}

function markVerseRead() {
  const state = readVerseState();
  const today = verseDayKey();
  if (state.last === today) return state;
  state.streak = (state.last === verseYesterdayKey()) ? state.streak + 1 : 1;
  state.last = today;
  state.days[today] = 1;
  writeVerseState(state);
  return state;
}

function renderDailyVerse() {
  const textEl = document.getElementById('sanity-weekly-verse');
  if (!textEl) return;                       // ბარათი მხოლოდ მთავარ გვერდზეა
  const refEl = document.getElementById('sanity-weekly-verse-ref');

  // მუხლების სია. ახალი ველი პრიორიტეტულია; თუ ცარიელია, ძველ ერთ
  // მუხლს ვიყენებთ; თუ ისიც — მარკაპში ჩაწერილ სარეზერვოს.
  const cms = dailyVerseData || {};
  let verses = Array.isArray(cms.weeklyVerses)
    ? cms.weeklyVerses.filter(v => v && v.text)
    : [];
  if (!verses.length && cms.weeklyVerseText) {
    verses = [{ text: cms.weeklyVerseText, ref: cms.weeklyVerseRef || '' }];
  }
  if (!verses.length) {
    verses = [{
      text: textEl.textContent.trim(),
      ref: refEl ? refEl.textContent.trim() : ''
    }];
  }

  // getDay() კვირადღეს ნულს აბრუნებს — ერთი დღით ვძრავთ, რომ
  // ორშაბათი გახდეს ნული, კვირადღე კი ექვსი.
  const todayIdx = (new Date().getDay() + 6) % 7;
  let shownIdx = todayIdx;

  const daysBox = document.getElementById('verseDays');
  const progressBox = document.getElementById('verseProgress');
  const readBtn = document.getElementById('verseReadBtn');
  const streakEl = document.getElementById('verseStreak');

  // მიმდინარე კვირის კონკრეტული თარიღი — დღეების ზოლს სჭირდება,
  // რომ დაინახოს, რომელი დღე იყო წაკითხული. შუადღეს ვითვლით,
  // რომ ზაფხულის დროზე გადასვლამ დღე არ წაძრას.
  function dateOfWeekday(i) {
    const d = new Date();
    d.setHours(12, 0, 0, 0);
    d.setDate(d.getDate() - todayIdx + i);
    return d;
  }

  function paintVerse() {
    // შვიდზე ნაკლები მუხლიც მუშაობს — სია ციკლურად ტრიალდება.
    const v = verses[shownIdx % verses.length];
    textEl.textContent = v.text;
    // გრძელი მუხლი ბარათს ორჯერ მაღალს ხდის. შრიფტს ოდნავ ვაპატარავებთ,
    // რომ ტექსტი მთლიანად ჩანდეს — ჩამოჭრა წმინდა წერილს არ შეეფერება.
    textEl.classList.toggle('is-long', (v.text || '').length > VERSE_LONG_CHARS);
    if (refEl) refEl.textContent = v.ref || '';
    // „წაიკითხე მთელი თავი" — ბიბლიის გვერდზე, მუხლი გამოყოფილი. თუ მისამართი
    // ვერ გავარჩიეთ, ბმული უბრალოდ არ ჩანს.
    const openEl = document.getElementById('verseOpenBtn');
    if (openEl) {
      const href = bibleLinkFor(v.ref);
      openEl.hidden = !href;
      if (href) openEl.href = href;
    }
  }

  function paintDays() {
    if (!daysBox || daysBox.hidden) return;
    const state = readVerseState();
    Array.prototype.forEach.call(daysBox.children, (btn, i) => {
      const future = i > todayIdx;
      btn.classList.toggle('is-today', i === todayIdx);
      btn.classList.toggle('is-active', i === shownIdx);
      btn.classList.toggle('is-future', future);
      btn.classList.toggle('is-read', !!state.days[verseDayKey(dateOfWeekday(i))]);
      // მომავალი დღეები დაკეტილია: თუ შვიდივე ერთდროულად იკითხება,
      // ყოველდღიური დაბრუნების მიზეზი ქრება.
      btn.disabled = future;
      btn.setAttribute('aria-pressed', i === shownIdx ? 'true' : 'false');
    });
  }

  function paintProgress() {
    if (!progressBox || !readBtn) return;
    const state = readVerseState();
    const label = readBtn.querySelector('.verse-read-label');
    const icon = readBtn.querySelector('i');
    const doneToday = !!state.days[verseDayKey()];

    if (shownIdx !== todayIdx) {
      // სხვა დღეს ათვალიერებს — ღილაკი უკან აბრუნებს.
      readBtn.classList.remove('is-done');
      readBtn.disabled = false;
      readBtn.dataset.action = 'today';
      if (label) label.textContent = 'დღევანდელ მუხლზე დაბრუნება';
      if (icon) icon.className = 'fa-solid fa-arrow-rotate-left';
    } else if (doneToday) {
      readBtn.classList.add('is-done');
      readBtn.disabled = true;
      readBtn.dataset.action = '';
      if (label) label.textContent = 'დღეს წაკითხულია';
      if (icon) icon.className = 'fa-solid fa-circle-check';
    } else {
      readBtn.classList.remove('is-done');
      readBtn.disabled = false;
      readBtn.dataset.action = 'read';
      if (label) label.textContent = 'წავიკითხე';
      if (icon) icon.className = 'fa-regular fa-circle-check';
    }

    if (streakEl) {
      const n = verseStreakNow(state);
      // ერთი დღე ჯერ სერია არაა — მთვლელი მეორე დღიდან ჩნდება.
      if (n >= 2) {
        streakEl.innerHTML = '<span aria-hidden="true">🔥</span> <b>' + n + '</b> დღე ზედიზედ';
        streakEl.hidden = false;
      } else {
        streakEl.hidden = true;
      }
    }

    progressBox.hidden = false;
  }

  function repaint() {
    paintVerse();
    paintDays();
    paintProgress();
  }

  // დღეების ზოლი მხოლოდ მაშინ, როცა ასარჩევი ნამდვილად არის.
  if (daysBox && verses.length > 1) {
    daysBox.innerHTML = VERSE_LABELS.map((lbl, i) =>
      `<button type="button" class="verse-day" data-day="${i}" aria-pressed="false" aria-label="${escapeHtml(VERSE_DAY_NAMES[i])}">${escapeHtml(lbl)}</button>`
    ).join('');
    daysBox.hidden = false;
    daysBox.addEventListener('click', e => {
      const btn = e.target.closest('.verse-day');
      if (!btn || btn.disabled) return;
      shownIdx = Number(btn.getAttribute('data-day'));
      repaint();
    });
  }

  if (readBtn) {
    readBtn.addEventListener('click', () => {
      if (readBtn.dataset.action === 'today') {
        shownIdx = todayIdx;
        repaint();
        return;
      }
      markVerseRead();
      paintDays();
      paintProgress();
    });
  }

  repaint();
}

// ══ ყურების პროგრესი ═══════════════════════════════════════════════
// ვიზიტორი ხშირად ვერ ასწრებს ქადაგების ბოლომდე მოსმენას. აქ ვინახავთ,
// სად გაჩერდა, რომ დაბრუნებისას იქიდან გააგრძელოს. ყველაფერი მხოლოდ
// მის ბრაუზერშია — არსად იგზავნება.

const WATCH_KEY = 'efc:watch:v1';
const WATCH_MIN_SECONDS = 15;      // ამაზე ნაკლები დაწყებად არ ითვლება
const WATCH_DONE_RATIO = 0.92;     // ბოლო წუთებში ტიტრებია — ნანახად ჩავთვლით
// ერთი ჩანაწერი ~254 ბაიტია, ბრაუზერის ლიმიტი კი ~5 MB. 1000 ჩანაწერი
// დაახლოებით 0.24 MB-ია — ლიმიტის 5%-ზე ნაკლები. წელიწადში ~24 ქადაგებით
// ეს ზღვარი ათწლეულებში არ მიიღწევა; ის მხოლოდ იმისთვისაა, რომ
// დაზიანებულმა ჩანაწერმა მეხსიერება უსასრულოდ არ შეავსოს.
const WATCH_MAX_ENTRIES = 1000;

function readWatchMap() {
  try {
    const raw = JSON.parse(localStorage.getItem(WATCH_KEY));
    return (raw && typeof raw === 'object') ? raw : {};
  } catch (e) { return {}; }
}

function writeWatchMap(map) {
  try {
    const ids = Object.keys(map);
    if (ids.length > WATCH_MAX_ENTRIES) {
      ids.sort((a, b) => (map[b].at || 0) - (map[a].at || 0))
        .slice(WATCH_MAX_ENTRIES)
        .forEach(id => { delete map[id]; });
    }
    localStorage.setItem(WATCH_KEY, JSON.stringify(map));
  } catch (e) { /* კვოტა ან private mode */ }
}

function watchEntry(videoId) {
  return videoId ? (readWatchMap()[videoId] || null) : null;
}

function saveWatchProgress(videoId, seconds, duration, title) {
  if (!videoId || !duration || seconds < WATCH_MIN_SECONDS) return;
  const map = readWatchMap();
  const done = seconds >= duration * WATCH_DONE_RATIO;
  const prev = map[videoId] || {};
  map[videoId] = {
    // დასრულებულს ნულს ვუბრუნებთ, რომ ხელახლა დაწყებისას თავიდან წავიდეს.
    t: done ? 0 : Math.floor(seconds),
    d: Math.floor(duration),
    done: done,
    title: title || prev.title || '',
    at: Date.now()
  };
  writeWatchMap(map);
  // ბოლომდე ნანახი „შემდეგში საყურებლიდან“ თავისით ჩამოდის.
  if (done) removeLater(videoId);
}

// წამები საათის სახით: 3725 → „1:02:05“
function formatWatchTime(seconds) {
  const s = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = s % 60;
  const two = n => (n < 10 ? '0' : '') + n;
  return h ? h + ':' + two(m) + ':' + two(sec) : m + ':' + two(sec);
}

// ── პლეერი ─────────────────────────────────────────────────────────
// დროის წასაკითხად YouTube-ის IFrame API გვჭირდება. სანამ ის ჩაიტვირთება
// (ან თუ საერთოდ ვერ ჩაიტვირთა), ვიდეო ჩვეულებრივ, src-ით იხსნება —
// დაწყების წერტილს მაშინ URL-ის &start= გადასცემს.

let ytPlayer = null;
// true, როცა დაკვრა ვიზიტორის დაჭერით დაიწყო.
let ytWantsPlay = false;
let ytPollTimer = null;
let ytPendingTitle = '';

// აუდიო ჩაირთო, სანამ YouTube-ის პლეერი მზად იყო — მზადყოფნისას ვაჩერებთ.
let ytPauseWhenReady = false;
// ტელეფონზე ყდის უკან წინასწარ მომზადებული ვიდეო (იხ. primeSermonPlayer).
let ytPrimedId = null;
// მომზადება არ დასრულებულა და ვიზიტორმა უკვე დააჭირა — აქედან დაიწყება.
let ytStartAt = 0;

function sermonFrame() { return document.getElementById('mainSermonPlayer'); }

// ვიდეო და აუდიო ქადაგება ერთად არ უნდა უკრავდეს: ვინც ჩაირთვება, ამას
// აცხადებს და მეორე ჩერდება. podcast.js იმავე მოვლენას იყენებს.
function announceVideoPlay() {
  document.dispatchEvent(new CustomEvent('efc:media-play', { detail: { source: 'video' } }));
}

function pauseSermonVideo() {
  ytWantsPlay = false;
  if (ytPlayer && ytPlayer.pauseVideo) {
    try { ytPlayer.pauseVideo(); } catch (e) { /* პლეერი უკვე გაქრა */ }
    return;
  }
  const frame = sermonFrame();
  if (!frame || !frame.getAttribute('src')) return;
  ytPauseWhenReady = true;
  // API ჯერ არ მოსულა, ვიდეო კი შეიძლება უკვე უკრავს — ჩარჩოს პირდაპირ ვეუბნებით.
  try {
    frame.contentWindow.postMessage(JSON.stringify({ event: 'command', func: 'pauseVideo', args: [] }), '*');
  } catch (e) { /* ჩარჩო ჯერ არ ჩატვირთულა */ }
}

document.addEventListener('efc:media-play', event => {
  if (event.detail && event.detail.source !== 'video') pauseSermonVideo();
});

function playingVideoId() {
  if (ytPlayer && ytPlayer.getVideoData) {
    try { return (ytPlayer.getVideoData() || {}).video_id || null; } catch (e) { return null; }
  }
  return null;
}

function recordWatchNow() {
  // მომზადებული პლეერი 0 წამზე დგას — შენახულ ადგილს არ უნდა გადააწეროს.
  if (ytPrimedId) return;
  if (!ytPlayer || !ytPlayer.getCurrentTime || !ytPlayer.getDuration) return;
  let t, d;
  try { t = ytPlayer.getCurrentTime(); d = ytPlayer.getDuration(); } catch (e) { return; }
  const id = playingVideoId();
  if (!id || !d) return;
  saveWatchProgress(id, t, d, ytPendingTitle);
  refreshWatchUI();
  // ბლოკი მიმდინარე ქადაგებას უნდა მისდევდეს. სანამ ის მხოლოდ გვერდის
  // გახსნისას იხატებოდა, ეკრანზე შეიძლებოდა სულ სხვა ქადაგების დრო
  // ეწერა, ვიდრე პლეერში იკვრებოდა — ციფრები ერთმანეთს არ ემთხვეოდა.
  renderResumeBar();
}

function stopWatchPoll() {
  if (ytPollTimer) { clearInterval(ytPollTimer); ytPollTimer = null; }
}

function onSermonStateChange(event) {
  const YTS = window.YT && YT.PlayerState;
  if (!YTS) return;
  // ტელეფონზე დაჭერა ყდაში გაივლის და პირდაპირ პლეერს ხვდება (იხ.
  // primeSermonPlayer): ჩატვირთვისას ყდას ვხსნით, დაკვრისას კი playSermon()
  // აკეთებს დანარჩენს — შენახული ადგილი, სტატისტიკა, მონიშვნა.
  if (ytPrimedId && event.data === YTS.BUFFERING) revealSermonPlayer();
  if (event.data === YTS.PLAYING) {
    if (ytPrimedId) playSermon(ytPrimedId, '');
    // YouTube-ის საკუთარ ღილაკზე დაჭერაც აქ ჩანს.
    announceVideoPlay();
    stopWatchPoll();
    ytPollTimer = setInterval(recordWatchNow, 5000);
  } else {
    stopWatchPoll();
    if (event.data === YTS.PAUSED) recordWatchNow();
    if (event.data === YTS.ENDED) {
      const id = playingVideoId();
      let d = 0;
      try { d = ytPlayer.getDuration(); } catch (e) { /* ignore */ }
      if (id && d) saveWatchProgress(id, d, d, ytPendingTitle);
      if (id && window.efcTrack) efcTrack('sermon_complete', { video_id: id, sermon_title: ytPendingTitle });
      refreshWatchUI();
      renderResumeBar();
    }
  }
}

// გლობალური უნდა იყოს — YouTube-ის სკრიპტი სახელით ეძებს.
window.onYouTubeIframeAPIReady = function () {
  if (!sermonFrame() || !window.YT || !YT.Player) return;
  ytPlayer = new YT.Player('mainSermonPlayer', {
    events: {
      onReady: function (event) {
        refreshWatchUI();
        // ტელეფონზე პლეერი მზადაა — დაჭერა ამიერიდან ყდაში გაივლის.
        if (ytPrimedId) document.getElementById('sermonFacade').classList.add('is-see-through');
        if (ytPauseWhenReady) {
          ytPauseWhenReady = false;
          try { event.target.pauseVideo(); } catch (e) { /* ვიდეო არ უკრავს */ }
          return;
        }
        // ვიზიტორმა დაკვრა უკვე ითხოვა — თუ ბრაუზერმა ავტომატური
        // გაშვება არ დაუშვა, აქ ვასწორებთ.
        if (ytWantsPlay && event && event.target && event.target.playVideo) {
          try {
            if (ytStartAt) event.target.seekTo(ytStartAt, true);
            event.target.playVideo();
          } catch (e) { /* ბრაუზერმა უარი თქვა */ }
          ytStartAt = 0;
        }
      },
      onStateChange: onSermonStateChange,
      // შეცდომის შეტყობინებას ყდა არ უნდა ფარავდეს.
      onError: revealSermonPlayer
    }
  });
};

/** სურათი, რომელიც პლეერის ადგილას დგას დაკვრის დაწყებამდე. */
function setSermonFacade(videoId) {
  const facade = document.getElementById('sermonFacade');
  // დაკვრა თუ უკვე დაიწყო, სურათს აღარ ვცვლით — პლეერი უკან არ უნდა დაბრუნდეს.
  if (!facade || facade.hidden || !videoId) return;
  // იგივე ქადაგება HTML-ში უკვე დგას — სურათს თავიდან არ ვტვირთავთ.
  // თორემ hqdefault-ზე გადასული ყდა ისევ maxres-ზე დაბრუნდებოდა.
  const same = facade.dataset.videoId === videoId;
  facade.dataset.videoId = videoId;
  const img = facade.querySelector('.player-facade__thumb');
  if (img && !same) img.src = 'https://img.youtube.com/vi/' + encodeURIComponent(videoId) + '/maxresdefault.jpg';
  currentSermonId = videoId;
  renderPlayerActions();
  // ყდა შეიცვალა — ყდის უკან მომზადებული პლეერიც მას უნდა მიჰყვეს.
  if (ytPrimedId && ytPrimedId !== videoId && ytPlayer && ytPlayer.cueVideoById) {
    try { ytPlayer.cueVideoById(videoId); ytPrimedId = videoId; } catch (e) { /* playSermon ჩატვირთავს */ }
  }
}

/** სურათს პლეერით ვცვლით. */
function revealSermonPlayer() {
  const facade = document.getElementById('sermonFacade');
  const frame = sermonFrame();
  if (facade) {
    facade.hidden = true;
    facade.style.zIndex = '';                      // primeSermonPlayer-მა პლეერზე მაღლა დააყენა
  }
  if (frame) {
    frame.hidden = false;
    frame.removeAttribute('tabindex');
  }
}

/**
 * ტელეფონზე კოდიდან გაშვებულ ვიდეოს ბრაუზერი ხშირად ბლოკავს და YouTube-ის
 * ღილაკს აჩენს — ორჯერ დაჭერა უწევდათ. ერთი დაჭერისთვის ის პირდაპირ პლეერს
 * უნდა მოხვდეს, ამიტომ პლეერი ყდის უკან წინასწარ იტვირთება და მზადყოფნისას
 * ყდა დაჭერას ატარებს (.is-see-through, onReady). ყდა მაინც რჩება: YouTube-ის
 * ყდაზე ზოლებში ბმულებია და ვიზიტორს საიტიდან გაიყვანდა. `hidden` აქ არ
 * გამოდგება: დამალულ ჩარჩოს iPhone დაჭერის ნებართვას არ აძლევს.
 */
function primeSermonPlayer() {
  const frame = sermonFrame();
  const facade = document.getElementById('sermonFacade');
  if (!frame || !facade || facade.hidden || frame.getAttribute('src')) return;
  const videoId = facade.dataset.videoId;
  if (!videoId) return;
  ytPrimedId = videoId;
  facade.style.zIndex = '1';
  frame.tabIndex = -1;                             // ყდის უკან კლავიატურა არ უნდა მოხვდეს
  frame.hidden = false;
  // დაჭერა პლეერს მოხვდა, ვიდეო კი არ დაიწყო — ყდა მის ღილაკებს არ უნდა ფარავდეს.
  window.addEventListener('blur', () => {
    if (!ytPrimedId || document.activeElement !== frame) return;
    setTimeout(() => { if (ytPrimedId) revealSermonPlayer(); }, 2000);
  });
  frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(videoId) +
    '?rel=0&modestbranding=1&playsinline=1&enablejsapi=1&vq=hd1080';
  loadYouTubeApi();
}

/** კომპიუტერზე ერთი დაჭერა ისედაც საკმარისია — მეგაბაიტს იქ არ ვტვირთავთ. */
function primeSermonPlayerOnPhones() {
  if (!window.matchMedia || !matchMedia('(pointer: coarse)').matches) return;
  if (navigator.connection && navigator.connection.saveData) return;
  const later = () => {
    if (window.requestIdleCallback) requestIdleCallback(primeSermonPlayer, { timeout: 1500 });
    else setTimeout(primeSermonPlayer, 500);
  };
  if (document.readyState === 'complete') later();
  else window.addEventListener('load', later, { once: true });
}

/** YouTube-ის API მხოლოდ პირველი დაკვრისას გვჭირდება. */
let ytApiRequested = false;
function loadYouTubeApi() {
  if (ytApiRequested || (window.YT && window.YT.Player)) return;
  ytApiRequested = true;
  const tag = document.createElement('script');
  tag.src = 'https://www.youtube.com/iframe_api';
  document.head.appendChild(tag);
}

// ბოლოს ჩართული ქადაგება — სიის თავიდან დახატვისას მონიშვნა რომ არ დაიკარგოს.
let markedSermonId = null;

/**
 * პლეერთან ასვლა ისე, რომ ვიდეო მთლიანად ჩანდეს. style.css-ის 250px-იანი
 * scroll-padding აქ არ გამოდგება: გვერდულად დაჭერილ პლანშეტზე ეკრანი დაბალია
 * და ვიდეოს ქვედა ნაწილი ეკრანს სცდებოდა. ამიტომ ვიდეოს მენიუს ქვემოთ
 * დარჩენილი ადგილის შუაში ვაყენებთ, მაღალ ეკრანზე კი 330px-ზე დაბლა არ ვწევთ.
 */
function scrollToSermonPlayer(behavior) {
  const zone = document.getElementById('playerZone');
  if (!zone) return;
  const video = zone.querySelector('.video-container');
  // ტელეფონზე ზედა მენიუ არ დგას და ვიდეო ისედაც ეტევა.
  if (!video || window.innerWidth < 768) {
    zone.scrollIntoView({ behavior: behavior, block: 'start' });
    return;
  }
  const header = document.querySelector('.main-header');
  const headerHeight = header ? header.offsetHeight : 0;
  const rect = video.getBoundingClientRect();
  const free = window.innerHeight - headerHeight - rect.height;
  const offset = Math.min(headerHeight + Math.max(free / 2, 12), 330);
  window.scrollTo({ top: rect.top + window.scrollY - offset, behavior: behavior });
}

/** ქადაგების გახსნა მთავარ პლეერში, შენახული წუთიდან. */
function playSermon(videoId, title) {
  const frame = sermonFrame();
  if (!videoId || !frame) return;

  ytPauseWhenReady = false;
  announceVideoPlay();

  // წინა ვიდეოს პროგრესი გადართვამდე უნდა შევინახოთ.
  recordWatchNow();

  const entry = watchEntry(videoId);
  let start = (entry && !entry.done && entry.t > WATCH_MIN_SECONDS) ? entry.t : 0;
  // „ამ წუთიდან“ გაზიარებული ბმული — მხოლოდ პირველ დაკვრაზე.
  if (sharedStart && sharedStart.id === videoId) { start = sharedStart.t; sharedStart = null; }
  // სრული სათაური (თარიღიანი) სჯობს ბარათზე ნაჩვენებს — ზოლი მას თავად ჭრის.
  ytPendingTitle = (knownSermons[videoId] && knownSermons[videoId].title) || title || (entry && entry.title) || '';
  currentSermonId = videoId;
  renderPlayerActions();
  if (window.efcTrack) {
    efcTrack('sermon_play', {
      video_id: videoId,
      sermon_title: ytPendingTitle,
      resumed: start ? 'yes' : 'no'
    });
  }

  const primed = ytPrimedId;
  ytPrimedId = null;
  if (primed) revealSermonPlayer();

  if (primed === videoId && ytPlayer && ytPlayer.playVideo) {
    // ეს ვიდეო პლეერში უკვე დგას — იმავე დაჭერაში ვრთავთ.
    if (start) ytPlayer.seekTo(start, true);
    ytPlayer.playVideo();
  } else if (ytPlayer && ytPlayer.loadVideoById) {
    ytPlayer.loadVideoById({ videoId: videoId, startSeconds: start });
  } else if (primed === videoId) {
    // პლეერი ჯერ მზადდება — მზადყოფნისას onReady ჩართავს.
    ytWantsPlay = true;
    ytStartAt = start;
  } else {
    // playsinline=1 — ამის გარეშე iPhone ვიდეოს სრულ ეკრანზე ითხოვს და
    // ავტომატურ დაკვრას ბლოკავს: ხალხს YouTube-ის თავისი play-ღილაკის
    // დაჭერა უწევდა. ytWantsPlay კი მეორე დაზღვევაა — პლეერის მზადყოფნისას
    // დაკვრას თავად ვთხოვთ.
    // ჯერ ვაჩენთ, მერე ვტვირთავთ: დამალულ ჩარჩოში ჩატვირთული ვიდეო
    // iPhone-ს დაჭერის ნებართვად არ ჩაეთვლება.
    ytWantsPlay = true;
    revealSermonPlayer();
    frame.src = 'https://www.youtube-nocookie.com/embed/' + encodeURIComponent(videoId) +
      '?rel=0&modestbranding=1&autoplay=1&playsinline=1&enablejsapi=1&vq=hd1080' + (start ? '&start=' + start : '');
    loadYouTubeApi();
  }

  markedSermonId = videoId;
  document.querySelectorAll('.weekly-item, .episode-item').forEach(el => {
    el.classList.toggle('is-playing', el.getAttribute('data-video-id') === videoId);
  });
  refreshWatchUI();

  scrollToSermonPlayer('smooth');
}

/** ბარათებზე პროგრესის ზოლი და „ნანახია“ ნიშანი. */
function refreshWatchUI() {
  const map = readWatchMap();
  document.querySelectorAll('.weekly-item, .episode-item').forEach(el => {
    const entry = map[el.getAttribute('data-video-id')];
    const done = !!(entry && entry.done);
    const pct = (entry && !done && entry.d) ? Math.min(100, Math.round(entry.t / entry.d * 100)) : 0;

    el.classList.toggle('is-watched', done);

    let bar = el.querySelector('.watch-progress');
    if (pct > 0) {
      if (!bar) {
        bar = document.createElement('span');
        bar.className = 'watch-progress';
        bar.innerHTML = '<span class="watch-progress-fill"></span>';
        (el.querySelector('.weekly-thumb') || el).appendChild(bar);
      }
      bar.firstChild.style.width = pct + '%';
    } else if (bar) {
      bar.remove();
    }

    let mark = el.querySelector('.watch-done');
    if (done && !mark) {
      mark = document.createElement('span');
      mark.className = 'watch-done';
      mark.innerHTML = '<i class="fa-solid fa-check" aria-hidden="true"></i>ნანახია';
      (el.querySelector('.weekly-body') || el.querySelector('.episode-title-block') || el).appendChild(mark);
    } else if (!done && mark) {
      mark.remove();
    }
  });
  // ნანახი ქადაგება სიიდან შეიძლება ახლახან ჩამოვიდა.
  refreshLaterUI();
}

/** „განაგრძე ყურება“ — ბოლო დაუსრულებელი ქადაგება პლეერის ქვემოთ. */
let resumeSignature = '';
function renderResumeBar() {
  const box = document.getElementById('resumeBar');
  if (!box) return;
  const map = readWatchMap();
  const unfinished = Object.keys(map)
    .map(id => Object.assign({ id: id }, map[id]))
    .filter(e => !e.done && e.t > WATCH_MIN_SECONDS && e.d)
    .sort((a, b) => (b.at || 0) - (a.at || 0))[0];

  if (!unfinished) { box.hidden = true; resumeSignature = ''; return; }

  const pct = Math.min(100, Math.round(unfinished.t / unfinished.d * 100));
  const left = Math.max(0, unfinished.d - unfinished.t);
  const parts = splitSermonTitle(unfinished.title, '');

  // ყოველ 5 წამში innerHTML-ის თავიდან აგება ზედმეტია — მხოლოდ მაშინ
  // ვხატავთ, როცა რამე მართლა შეიცვალა.
  const signature = unfinished.id + '|' + Math.floor(unfinished.t) + '|' + unfinished.d;
  if (signature === resumeSignature && !box.hidden) return;
  resumeSignature = signature;

  box.hidden = false;
  box.innerHTML =
    '<span class="resume-thumb"><img src="https://img.youtube.com/vi/' + encodeURIComponent(unfinished.id) + '/mqdefault.jpg" alt="" loading="lazy"></span>' +
    '<span class="resume-body">' +
      '<span class="resume-label">განაგრძე ყურება</span>' +
      '<span class="resume-title">' + escapeHtml(parts.title || 'უახლესი ქადაგება') + '</span>' +
      '<span class="resume-track">' +
        '<span class="watch-progress"><span class="watch-progress-fill" style="width:' + pct + '%"></span></span>' +
        '<span class="resume-pct">' + pct + '%</span>' +
      '</span>' +
      // სრული ხანგრძლივობაც ჩანს, რომ ციფრები პლეერს გადაუმოწმდეს.
      '<span class="resume-meta">გაჩერდი <strong>' + formatWatchTime(unfinished.t) + '</strong>-ზე · დარჩა <strong>' + formatWatchTime(left) + '</strong> <span class="resume-total">(სულ ' + formatWatchTime(unfinished.d) + ')</span></span>' +
    '</span>' +
    '<button type="button" class="resume-btn" data-video-id="' + escapeHtml(unfinished.id) + '" aria-label="ყურების გაგრძელება">' +
      // ჩაშენებული SVG და არა Font Awesome: ტელეფონზე ღილაკი მხოლოდ
      // ხატულაა და თუ შრიფტი ვერ ჩაიტვირთა, ცარიელი წრე რჩებოდა.
      '<svg class="resume-btn-icon" viewBox="0 0 12 14" aria-hidden="true" focusable="false">' +
        '<path d="M11.2 6.15 1.8.28A1 1 0 0 0 .3 1.13v11.74a1 1 0 0 0 1.5.85l9.4-5.87a1 1 0 0 0 0-1.7Z"/>' +
      '</svg>' +
      '<span class="resume-btn-text">გაგრძელება</span>' +
    '</button>';
}

// ── ქადაგების ცნობარი ──────────────────────────────────────────────
// სათაური და თარიღი ID-ით: პლეერის ქვეშ ზოლსა და გაზიარებას სჭირდება.
// ივსება არქივიდან და ცოცხალი feed-იდან (renderWeeklySermons).
const knownSermons = {};
// არქივში მყოფ ქადაგებას s/<ID>.html გვერდი აქვს. feed-იდან ახლახან
// მოსულს — ჯერ არა, ამიტომ მისი ბმული პირდაპირ sermons.html-ზე მიდის.
const archivedIds = new Set();

function rememberSermons(items, fromArchive) {
  (items || []).forEach(item => {
    if (!item || !item.id) return;
    if (fromArchive) archivedIds.add(item.id);
    if (!knownSermons[item.id] || fromArchive) {
      knownSermons[item.id] = { title: item.title || '', pubDate: item.pubDate || item.date || '' };
    }
  });
  renderPlayerActions();
}

// გაზიარებული ბმულიდან მოსვლა: ?s=<ID> და სურვილისამებრ ?t=<წამი>.
const SHARED_SERMON = (function () {
  try {
    const q = new URLSearchParams(location.search);
    const id = q.get('s');
    if (!id || !/^[\w-]{11}$/.test(id)) return null;
    const t = parseInt(q.get('t'), 10);
    return { id: id, t: t > 0 ? t : 0 };
  } catch (e) { return null; }
})();
let sharedStart = SHARED_SERMON && SHARED_SERMON.t ? { id: SHARED_SERMON.id, t: SHARED_SERMON.t } : null;

// ქადაგება, რომელიც ახლა პლეერშია (ან მის ადგილას სურათად დგას).
let currentSermonId = null;

function sermonParts(id) {
  const known = knownSermons[id];
  const entry = watchEntry(id);
  const raw = (known && known.title) || (entry && entry.title) || '';
  return splitSermonTitle(raw, known ? known.pubDate : '');
}

// ── შემდეგში საყურებელი ───────────────────────────────────────────
// მხოლოდ ამ ბრაუზერში ინახება — ანგარიში საიტს არ აქვს.
const LATER_KEY = 'efc:later:v1';
const LATER_MAX = 200;

function readLater() {
  try {
    const raw = JSON.parse(localStorage.getItem(LATER_KEY));
    return Array.isArray(raw) ? raw.filter(e => e && e.id) : [];
  } catch (e) { return []; }
}

function writeLater(list) {
  try { localStorage.setItem(LATER_KEY, JSON.stringify(list.slice(0, LATER_MAX))); } catch (e) { /* private mode */ }
}

function isLater(id) {
  return !!id && readLater().some(e => e.id === id);
}

function removeLater(id) {
  const list = readLater();
  const next = list.filter(e => e.id !== id);
  if (next.length !== list.length) writeLater(next);
}

function toggleLater(id) {
  if (!id) return false;
  if (isLater(id)) { removeLater(id); refreshLaterUI(); return false; }
  const list = readLater();
  const known = knownSermons[id];
  list.unshift({ id: id, title: (known && known.title) || sermonParts(id).title || '', at: Date.now() });
  writeLater(list);
  if (window.efcTrack) efcTrack('sermon_later', { video_id: id, sermon_title: (known && known.title) || '' });
  refreshLaterUI();
  return true;
}

function laterToggleHtml(id, saved) {
  const label = saved ? 'შემდეგში საყურებლიდან ამოღება' : 'შემდეგში საყურებლად შენახვა';
  return `<button type="button" class="later-toggle${saved ? ' is-saved' : ''}" data-video-id="${escapeHtml(id)}"
      aria-pressed="${saved}" aria-label="${label}" title="${label}">
      <i class="${saved ? 'fa-solid' : 'fa-regular'} fa-bookmark" aria-hidden="true"></i>
    </button>`;
}

function paintLaterButton(btn, saved) {
  const label = saved ? 'შემდეგში საყურებლიდან ამოღება' : 'შემდეგში საყურებლად შენახვა';
  btn.classList.toggle('is-saved', saved);
  btn.setAttribute('aria-pressed', String(saved));
  btn.setAttribute('aria-label', label);
  btn.title = label;
  const icon = btn.querySelector('i');
  if (icon) icon.className = (saved ? 'fa-solid' : 'fa-regular') + ' fa-bookmark';
  const text = btn.querySelector('.pa-btn-text');
  if (text) text.textContent = saved ? 'შენახულია' : 'შემდეგში ვნახავ';
}

let laterSignature = null;
function refreshLaterUI() {
  const list = readLater();
  const ids = new Set(list.map(e => e.id));

  document.querySelectorAll('.later-toggle').forEach(btn => {
    paintLaterButton(btn, ids.has(btn.getAttribute('data-video-id')));
  });
  const main = document.getElementById('laterBtn');
  if (main) paintLaterButton(main, ids.has(currentSermonId));

  const box = document.getElementById('laterBar');
  if (!box) return;
  // ყოველ 5 წამში (პროგრესის ჩაწერისას) თავიდან აგება ზედმეტია.
  const signature = list.map(e => e.id).join(',') + '|' + currentSermonId;
  if (signature === laterSignature) return;
  laterSignature = signature;

  if (!list.length) { box.hidden = true; box.innerHTML = ''; return; }
  const map = readWatchMap();
  box.hidden = false;
  box.innerHTML =
    '<div class="later-head">' +
      '<span class="later-label"><i class="fa-solid fa-bookmark" aria-hidden="true"></i>შემდეგში საყურებელი</span>' +
      '<span class="later-count">' + list.length + '</span>' +
    '</div>' +
    '<div class="later-row">' +
      list.map(e => {
        const known = knownSermons[e.id];
        const parts = splitSermonTitle((known && known.title) || e.title, known ? known.pubDate : '');
        const w = map[e.id];
        const pct = (w && !w.done && w.d) ? Math.min(100, Math.round(w.t / w.d * 100)) : 0;
        return '<div class="later-item' + (e.id === currentSermonId ? ' is-playing' : '') + '">' +
          '<button type="button" class="later-open" data-video-id="' + escapeHtml(e.id) + '">' +
            '<span class="later-thumb"><img src="https://img.youtube.com/vi/' + encodeURIComponent(e.id) + '/mqdefault.jpg" alt="" loading="lazy">' +
              (pct ? '<span class="watch-progress"><span class="watch-progress-fill" style="width:' + pct + '%"></span></span>' : '') +
            '</span>' +
            '<span class="later-title">' + escapeHtml(parts.title || 'ქადაგება') + '</span>' +
            (parts.date ? '<span class="later-date">' + escapeHtml(parts.date) + '</span>' : '') +
          '</button>' +
          '<button type="button" class="later-remove" data-video-id="' + escapeHtml(e.id) + '" aria-label="სიიდან ამოღება" title="სიიდან ამოღება">' +
            '<i class="fa-solid fa-xmark" aria-hidden="true"></i>' +
          '</button>' +
        '</div>';
      }).join('') +
    '</div>';
}

// ── გაზიარება ─────────────────────────────────────────────────────
// ბმული ყოველთვის საიტის ნამდვილ მისამართზეა, ლოკალურ ასლზეც.
const SHARE_BASE = 'https://efckutaisi.ge/';

function shareUrl(id, seconds) {
  const t = seconds > 0 ? Math.floor(seconds) : 0;
  if (archivedIds.has(id)) {
    return SHARE_BASE + 's/' + encodeURIComponent(id) + '.html' + (t ? '?t=' + t : '');
  }
  return SHARE_BASE + 'pages/sermons.html?s=' + encodeURIComponent(id) + (t ? '&t=' + t : '');
}

// რამდენ წამზეა ახლა ეს ქადაგება — „ამ წუთიდან“ გაზიარებისთვის.
function currentSermonTime() {
  if (!ytPlayer || !ytPlayer.getCurrentTime || playingVideoId() !== currentSermonId) return 0;
  try { return ytPlayer.getCurrentTime() || 0; } catch (e) { return 0; }
}

const SHARE_NETWORKS = {
  facebook: url => 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(url),
  messenger: url => 'fb-messenger://share/?link=' + encodeURIComponent(url),
  viber: (url, title) => 'viber://forward?text=' + encodeURIComponent(title + '\n' + url),
  whatsapp: (url, title) => 'https://wa.me/?text=' + encodeURIComponent(title + '\n' + url),
  telegram: (url, title) => 'https://t.me/share/url?url=' + encodeURIComponent(url) + '&text=' + encodeURIComponent(title)
};

function trackShare(method) {
  if (window.efcTrack) efcTrack('share', { method: method, content_type: 'sermon', item_id: currentSermonId || '' });
}

function copyText(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  return new Promise((resolve, reject) => {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    try { document.execCommand('copy') ? resolve() : reject(); } catch (e) { reject(e); }
    area.remove();
  });
}

// სათაურისა და ფაილის სახელის შესადარებელი ფორმა:
// "გონიერი_თუ_უგუნური.pdf" და "გონიერი თუ უგუნური?" ერთნაირდება.
function outlineKey(text) {
  return (text || '')
    .replace(/\.pdf$/i, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}

// ქადაგების დღე (UTC ნახევარღამე, ms): სათაურიდან ("… | 25 ოქტომბერი, 2026"),
// თუ არა — YouTube-ზე ატვირთვის თარიღიდან.
function sermonDayMs(id) {
  const date = sermonParts(id).date || '';
  const m = /(\d{1,2})\s+(\S+?),?\s+(\d{4})/.exec(date);
  const month = m ? KA_MONTHS.indexOf(m[2]) : -1;
  if (month >= 0) return Date.UTC(Number(m[3]), month, Number(m[1]));
  const known = knownSermons[id];
  const f = /^(\d{4})-(\d{2})-(\d{2})/.exec((known && known.pubDate) || '');
  return f ? Date.UTC(Number(f[1]), Number(f[2]) - 1, Number(f[3])) : 0;
}

// Sanity-ში ატვირთული ყველა PDF. ჩანაცვლებული კონსპექტი საცავში რჩება,
// ამიტომ ძველ ქადაგებებსაც თავისი კონსპექტი უჩანს.
let outlineFiles = [];

function fetchOutlineFiles() {
  const q = '*[_type == "sanity.fileAsset" && extension == "pdf"] | order(_createdAt desc){url, originalFilename, _createdAt}';
  fetch(`https://${PROJECT_ID}.apicdn.sanity.io/${API_VERSION}/data/query/${DATASET}?query=${encodeURIComponent(q)}`)
    .then(res => (res.ok ? res.json() : null))
    .then(data => {
      if (!data || !Array.isArray(data.result)) return;
      outlineFiles = data.result.filter(f => f && f.url);
      renderPlayerActions();
    })
    .catch(() => { /* ძველი კონსპექტები არ გამოჩნდება — ახალი მაინც მუშაობს */ });
}

function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    }
    prev = cur;
  }
  return prev[b.length];
}

// 0 = ერთი და იგივე, 1 = სულ სხვა. ფაილის სახელში ერთი-ორი შეცდომა
// ("შრინარჩუნე" "შეინარჩუნე"-ს ნაცვლად) დამთხვევას არ აფუჭებს.
const OUTLINE_MAX_SCORE = 0.2;
function outlineScore(file, title) {
  if (!file || !title) return 1;
  if (file === title) return 0;
  const longer = Math.max(file.length, title.length);
  const gap = Math.abs(file.length - title.length) / longer;
  // ერთი მეორეში მთლიანად ზის: "გონიერი თუ უგუნური კონსპექტი" ან
  // "რისი კეთება გვმართებს ეკლესიაში | სპარტაკ ჭანკვეტაძის უკანასკნელი
  // ქადაგება". სიგრძით უფრო ახლოს მყოფი სათაური იმარჯვებს.
  if (file.length >= 6 && title.length >= 6 && (title.indexOf(file) !== -1 || file.indexOf(title) !== -1)) {
    return 0.1 + 0.09 * gap;
  }
  if (gap > 0.5) return 1;
  return editDistance(file, title) / longer;
}

// ქადაგების ID → კონსპექტის ბმული. თითო ფაილი ყველაზე მსგავს
// სათაურს ეკუთვნის — ასე „ნაწილი მე-2“ პირველ ნაწილზე არ გამოჩნდება.
// ითვლება მხოლოდ მაშინ, როცა ქადაგებების ან ფაილების რაოდენობა იცვლება.
let outlineMap = {};
let outlineMapSig = '';
function outlineByFile() {
  const files = outlineFiles.slice();
  if (sermonOutline && sermonOutline.url && !files.some(f => f.url === sermonOutline.url)) files.unshift(sermonOutline);
  const ids = Object.keys(knownSermons);
  const sig = ids.length + ':' + files.length + ':' + (sermonOutline ? sermonOutline.url : '');
  if (sig === outlineMapSig) return outlineMap;
  const titles = ids.map(id => outlineKey(sermonParts(id).title));
  const map = {};
  // უახლესი ფაილი პირველია — ერთი ქადაგების ორ ვერსიაში ახალი იმარჯვებს.
  files.forEach(f => {
    const key = outlineKey(f.originalFilename);
    if (key.length < 4) return;
    let best = -1, bestScore = OUTLINE_MAX_SCORE;
    titles.forEach((t, i) => {
      const s = outlineScore(key, t);
      if (s <= bestScore) { best = i; bestScore = s; }
    });
    if (best >= 0 && !map[ids[best]]) map[ids[best]] = f.url;
  });
  outlineMap = map;
  outlineMapSig = sig;
  return map;
}

// ამ ქადაგების კონსპექტის ბმული ან null.
// 1) ფაილის სახელი ქადაგების სათაურს ემთხვევა — ნებისმიერ ქადაგებაზე,
//    არქივიდან ჩართულზეც.
// 2) ახლანდელი კონსპექტის სახელი არცერთ სათაურს არ ჰგავს — მაშინ მხოლოდ
//    ბოლო ქადაგებაზე და მხოლოდ თუ ფაილი ქადაგებამდე 2 დღით ადრე ან შემდეგ
//    5 დღეში აიტვირთა. შაბათს ხვალინდელისთვის ატვირთული (წინა კვირიდან
//    6 დღე) ძველ ქადაგებაზე აღარ გამოჩნდება.
function outlineFor(id) {
  if (!id) return null;
  const map = outlineByFile();
  if (map[id]) return map[id];
  if (!sermonOutline || !sermonOutline.url || id !== latestSermonId) return null;
  if (Object.keys(map).some(k => map[k] === sermonOutline.url)) return null;
  const day = sermonDayMs(id);
  const uploaded = Date.parse(sermonOutline._createdAt || '');
  if (!day || !uploaded) return null;
  const DAY = 86400000;
  return uploaded >= day - 2 * DAY && uploaded < day + 6 * DAY ? sermonOutline.url : null;
}

function renderPlayerActions() {
  const bar = document.getElementById('playerActions');
  if (!bar || !currentSermonId) return;
  const parts = sermonParts(currentSermonId);
  const titleEl = document.getElementById('playerNowTitle');
  const dateEl = document.getElementById('playerNowDate');
  if (titleEl) titleEl.textContent = parts.title || 'ქადაგება';
  if (dateEl) { dateEl.textContent = parts.date || ''; dateEl.hidden = !parts.date; }
  const outlineBtn = document.getElementById('outlineBtn');
  if (outlineBtn) {
    const url = outlineFor(currentSermonId);
    if (url) outlineBtn.href = url;
    outlineBtn.hidden = !url;
  }
  bar.hidden = false;
  refreshLaterUI();
}

function initPlayerActions() {
  const shareBtn = document.getElementById('shareBtn');
  const menu = document.getElementById('shareMenu');
  const laterBtn = document.getElementById('laterBtn');
  if (!shareBtn || !menu) return;
  if (document.getElementById('outlineBtn')) fetchOutlineFiles();

  const fromHere = document.getElementById('shareFromHere');
  const fromHereBox = document.getElementById('shareFromHereBox');
  const fromHereTime = document.getElementById('shareFromHereTime');
  const copyBtn = document.getElementById('shareCopy');
  const nativeBtn = document.getElementById('shareNative');
  // Messenger-ის ბმული მხოლოდ ტელეფონზე, აპით იხსნება; კომპიუტერზე
  // Facebook-ის აპის რეგისტრაციას ითხოვს — იქ კოპირება ჯობია.
  const touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  menu.querySelectorAll('[data-mobile-only]').forEach(el => { el.hidden = !touch; });
  if (nativeBtn) nativeBtn.hidden = !navigator.share;

  function link() {
    const t = fromHere && fromHere.checked ? currentSermonTime() : 0;
    return shareUrl(currentSermonId, t);
  }

  function title() {
    return sermonParts(currentSermonId).title || 'ქადაგება';
  }

  function open() {
    const t = currentSermonTime();
    if (fromHereBox) {
      fromHereBox.hidden = t < WATCH_MIN_SECONDS;
      if (fromHere && fromHereBox.hidden) fromHere.checked = false;
      if (fromHereTime) fromHereTime.textContent = formatWatchTime(t);
    }
    if (copyBtn) copyBtn.querySelector('.share-opt-text').textContent = 'ბმულის კოპირება';
    menu.hidden = false;
    shareBtn.setAttribute('aria-expanded', 'true');
    const first = menu.querySelector('.share-opt:not([hidden])');
    if (first) first.focus({ preventScroll: true });
  }

  function close(focusBack) {
    if (menu.hidden) return;
    menu.hidden = true;
    shareBtn.setAttribute('aria-expanded', 'false');
    if (focusBack) shareBtn.focus({ preventScroll: true });
  }

  shareBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (menu.hidden) open(); else close(false);
  });

  menu.addEventListener('click', e => {
    e.stopPropagation();
    const opt = e.target.closest('.share-opt');
    if (!opt || !currentSermonId) return;
    const net = opt.getAttribute('data-net');

    if (net === 'copy') {
      copyText(link()).then(() => {
        opt.querySelector('.share-opt-text').textContent = 'დაკოპირდა ✓';
        trackShare('copy');
        setTimeout(() => close(false), 1200);
      }, () => {
        // ბრაუზერმა არ მოგვცა — ბმულს ვაჩვენებთ, ხელით დააკოპიროს.
        window.prompt('დააკოპირე ბმული:', link());
      });
      return;
    }

    if (net === 'native') {
      navigator.share({ title: title(), text: title(), url: link() })
        .then(() => trackShare('native'), () => { /* ფანჯარა დახურეს */ });
      close(false);
      return;
    }

    const build = SHARE_NETWORKS[net];
    if (!build) return;
    const url = build(link(), title());
    if (net === 'facebook') {
      // noopener-ით window.open ყოველთვის null-ს აბრუნებს — ამიტომ ხელით.
      const w = window.open(url, 'efc-share', 'width=620,height=560');
      if (w) w.opener = null; else location.href = url;
    } else if (/^https:/.test(url)) {
      window.open(url, '_blank', 'noopener');
    } else {
      // viber:// და fb-messenger:// — აპს ხსნის, ცარიელი ჩანართის გარეშე.
      location.href = url;
    }
    trackShare(net);
    close(false);
  });

  document.addEventListener('click', () => close(false));
  document.addEventListener('keydown', e => { if (e.key === 'Escape') close(true); });

  if (laterBtn) {
    laterBtn.addEventListener('click', () => { toggleLater(currentSermonId); });
  }

  const laterBar = document.getElementById('laterBar');
  if (laterBar) {
    laterBar.addEventListener('click', e => {
      const remove = e.target.closest('.later-remove');
      if (remove) { removeLater(remove.getAttribute('data-video-id')); refreshLaterUI(); return; }
      const openBtn = e.target.closest('.later-open');
      if (openBtn) playSermon(openBtn.getAttribute('data-video-id'));
    });
  }
}

function initSermonWatch() {
  if (!sermonFrame()) return;

  initPlayerActions();
  if (SHARED_SERMON) {
    setSermonFacade(SHARED_SERMON.id);
    // ბმულით მოსული პირდაპირ პლეერთან უნდა აღმოჩნდეს და არა სათაურთან.
    requestAnimationFrame(() => scrollToSermonPlayer('auto'));
  }

  // script.js დიდი პაუზის შემდეგ გვერდს თავიდან ტვირთავს — მიმდინარე
  // დაკვრა ამას არ უნდა შეეწიროს.
  (window.efcBusyChecks = window.efcBusyChecks || []).push(() => {
    try { return !!ytPlayer && ytPlayer.getPlayerState() === 1; } catch (e) { return false; }
  });

  // საიტიდან გასვლისას ბოლო წამები რომ არ დაიკარგოს.
  window.addEventListener('pagehide', recordWatchNow);
  document.addEventListener('visibilitychange', () => { if (document.hidden) recordWatchNow(); });

  const facade = document.getElementById('sermonFacade');
  if (facade) {
    facade.addEventListener('click', () => {
      const id = facade.dataset.videoId;
      if (id) playSermon(id, '');
    });
    primeSermonPlayerOnPhones();
  }

  const box = document.getElementById('resumeBar');
  if (box) {
    box.addEventListener('click', e => {
      const btn = e.target.closest('.resume-btn');
      if (btn) playSermon(btn.getAttribute('data-video-id'));
    });
  }

  renderResumeBar();
  refreshWatchUI();
}

// სრული სია რეპოზიტორიაშივე დევს: YouTube-ის feed მაქსიმუმ 10-15
// ჩანაწერს აბრუნებს, 2023 წელს კი 40 ქადაგებაა. ფაილს
// scripts/build-sermon-archive.js ადგენს.
let archivePromise = null;
function fetchSermonArchive() {
  if (archivePromise) return archivePromise;
  // GitHub Pages ფაილს 10 წუთით ინახავს; წუთიანი გასაღებით ახალ
  // ქადაგებას ამ ვადის ამოწურვამდე ვიღებთ, ხოლო ერთ წუთში კეში რჩება.
  // შეტყობინებიდან გახსნისას (?s=<ID>) გასაღები ქადაგების ID-ია — ეს
  // მისამართი ჯერ არავის უთხოვია და ძველი ასლი არსად დევს.
  const fromPush = new URLSearchParams(location.search).get('s');
  const key = fromPush ? encodeURIComponent(fromPush) : Math.floor(Date.now() / 60000);
  archivePromise = fetch(ARCHIVE_URL + '?v=' + key)
    .then(res => (res.ok ? res.json() : null))
    .catch(err => {
      console.warn('ქადაგებების არქივი ვერ ჩაიტვირთა, ვრჩებით feed-ზე:', err);
      return null;
    });
  return archivePromise;
}

function renderWeeklySermons() {
  const root = document.getElementById('weeklySermons');
  if (!root) return;
  const tabsBox = root.querySelector('.year-tabs');
  const list = root.querySelector('.weekly-list');
  if (!tabsBox || !list) return;

  // წლების ნუსხა არქივიდან მოდის, მას კი სკრიპტი თავად ადგენს არხზე
  // არსებული სიების მიხედვით — ახალი წლის ჩანართი კოდის შეხების
  // გარეშე ჩნდება. SERMON_PLAYLISTS მხოლოდ სათადარიგოა.
  let currentYear = SERMON_PLAYLISTS[0].year;

  const searchInput = document.getElementById('weeklySearch');
  const searchClear = document.getElementById('weeklySearchClear');
  const foundLine = document.getElementById('weeklyFound');

  // ძებნა ყველა წელს მოიცავს, ამიტომ ცალკე საერთო ნუსხას ვინახავთ.
  // ჩანართის სია და ძებნის შედეგი ერთმანეთს არ ცვლის — ტექსტის
  // წაშლისთანავე არჩეულ წელს ვუბრუნდებით.
  let allSermons = [];
  let yearItems = [];

  function query() {
    return searchInput ? searchInput.value.trim().toLowerCase() : '';
  }

  function paint() {
    const q = query();
    if (searchClear) searchClear.hidden = !q;
    const laterIds = new Set(readLater().map(e => e.id));

    if (!q) {
      if (foundLine) foundLine.hidden = true;
      list.innerHTML = yearItems.length
        ? yearItems.map(item => weeklySermonCard(item, false, laterIds)).join('')
        : '<p class="weekly-state">ამ წლის ქადაგებები ვერ ჩაიტვირთა. სცადეთ ცოტა ხანში.</p>';
      markRedrawnCards();
      return;
    }

    // მქადაგებელი სათაურში იშვიათად წერია — არქივი მას აღწერიდან იღებს.
    const hits = allSermons.filter(item =>
      ((item.title || '') + ' ' + (item.preacher || '')).toLowerCase().indexOf(q) !== -1);
    if (foundLine) {
      // შედეგის გარეშე ხაზი ცარიელ ადგილს იკავებდა — შეტყობინება ისედაც სიაშია.
      foundLine.hidden = !hits.length;
      foundLine.textContent = 'ნაპოვნია ' + hits.length + ' ქადაგება ყველა წელს შორის';
    }
    list.innerHTML = hits.length
      ? hits.map(item => weeklySermonCard(item, true, laterIds)).join('')
      : '<p class="weekly-state">„' + escapeHtml(searchInput.value.trim()) + '“ — ვერაფერი მოიძებნა. სცადე სხვა სიტყვა ან თარიღი.</p>';
    markRedrawnCards();
  }

  // ბარათები ახლად აიგო — პროგრესის ზოლი, „ნანახია“ და მიმდინარე
  // ქადაგების მონიშვნა თავიდან უნდა დაეხატოს. წლის სიაზეც, არა მხოლოდ
  // ძებნაზე: თორემ წლის შეცვლისას ნიშნები ქრებოდა.
  function markRedrawnCards() {
    if (markedSermonId) {
      list.querySelectorAll('.weekly-item').forEach(el => {
        el.classList.toggle('is-playing', el.getAttribute('data-video-id') === markedSermonId);
      });
    }
    refreshWatchUI();
  }

  function show(playlistId, year, button) {
    tabsBox.querySelectorAll('.year-tab').forEach(b => {
      const on = b === button;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-selected', String(on));
    });
    list.innerHTML = '<p class="weekly-state">იტვირთება…</p>';

    // მიმდინარე წელს feed-საც ვეკითხებით, რომ ახალი ქადაგება არქივის
    // თავიდან შედგენის გარეშე გამოჩნდეს. ძველი წლები აღარ იცვლება.
    const isCurrent = year === currentYear;
    const live = isCurrent ? fetchPlaylistFeed(playlistId) : Promise.resolve(null);

    Promise.all([fetchSermonArchive(), live]).then(([archive, feed]) => {
      // არქივი ქრონოლოგიურია — გვერდზე ახლიდან ძველისკენ ვაჩვენებთ.
      const stored = (archive && archive.years && archive.years[year]) || null;
      // თუ არქივი მიუწვდომელია, ძველ წელზეც feed-ს ვეკითხებით —
      // არასრული სია სჯობს ცარიელს.
      if (!stored && !feed) return fetchPlaylistFeed(playlistId).then(f => [null, f]);
      return [stored, feed];
    }).then(([stored, feed]) => {
      if (tabsBox.querySelector('.year-tab.is-active') !== button) return; // ვიზიტორმა სხვა წელი აირჩია

      // არქივი უკვე ახლიდან ძველისკენაა დალაგებული — სკრიპტი მას
      // თარიღით ალაგებს, რადგან დასაკრავი სიების რიგი ერთგვაროვანი არ არის.
      let items = stored ? stored.slice() : [];

      if (feed && feed.length) {
        const known = new Set(items.map(i => i.id));
        const fresh = feed.filter(i => !known.has(i.id))
          .sort((a, b) => feedDateValue(b.pubDate) - feedDateValue(a.pubDate));
        items = fresh.concat(items);
      }

      yearItems = items.map(item => Object.assign({ year: year }, item));
      if (stored) rememberSermons(stored, true);
      rememberSermons(yearItems, false);

      // ცოცხალმა feed-მა შეიძლება არქივში ჯერ არარსებული ქადაგება
      // მოიტანოს — საერთო ნუსხაშიც ვასწორებთ, რომ ძებნამ იპოვოს.
      const merged = allSermons.filter(s => s.year !== year);
      allSermons = yearItems.concat(merged)
        .sort((a, b) => Number(b.year) - Number(a.year));

      paint();
    });
  }

  tabsBox.addEventListener('click', e => {
    const btn = e.target.closest('.year-tab');
    if (!btn) return;
    // წლის არჩევა ძებნიდან გამოსვლას ნიშნავს, თორემ ჩანართი აქტიური
    // ჩანდა და სია სულ სხვას აჩვენებდა.
    if (searchInput && searchInput.value) searchInput.value = '';
    show(btn.getAttribute('data-playlist'), btn.getAttribute('data-year'), btn);
  });

  // ქადაგება ზემოთ, უკვე არსებულ პლეერში იხსნება — ვიზიტორი საიტზე რჩება.
  // playSermon თავად აგრძელებს იქიდან, სადაც წინა ჯერზე გაჩერდა.
  list.addEventListener('click', e => {
    const later = e.target.closest('.later-toggle');
    if (later) { toggleLater(later.getAttribute('data-video-id')); return; }
    const item = e.target.closest('.weekly-item');
    if (!item) return;
    const titleEl = item.querySelector('.weekly-title');
    playSermon(item.getAttribute('data-video-id'), titleEl ? titleEl.textContent : '');
  });

  if (searchInput) {
    searchInput.addEventListener('input', paint);
    // Escape-ით ძებნიდან გამოსვლა კლავიატურით მომუშავეს ეხმარება.
    searchInput.addEventListener('keydown', e => {
      if (e.key === 'Escape' && searchInput.value) { searchInput.value = ''; paint(); }
    });
  }
  if (searchClear) {
    searchClear.addEventListener('click', () => {
      searchInput.value = '';
      searchInput.focus();
      paint();
    });
  }

  list.innerHTML = '<p class="weekly-state">იტვირთება…</p>';
  fetchSermonArchive().then(archive => {
    const playlists = (archive && archive.playlists && archive.playlists.length)
      ? archive.playlists
      : SERMON_PLAYLISTS;
    currentYear = playlists[0].year;

    // ძებნას ყველა წელი მაშინვე სჭირდება — არქივი ისედაც ერთ ფაილშია,
    // ამიტომ დამატებითი მოთხოვნა არ ხდება.
    if (archive && archive.years) {
      allSermons = playlists.reduce((acc, pl) => {
        const stored = archive.years[pl.year];
        if (!stored) return acc;
        return acc.concat(stored.map(item => Object.assign({ year: pl.year }, item)));
      }, []);
      rememberSermons(allSermons, true);
    }

    tabsBox.innerHTML = playlists.map((pl, i) =>
      `<button type="button" class="year-tab${i === 0 ? ' is-active' : ''}" role="tab" aria-selected="${i === 0}" data-playlist="${pl.id}" data-year="${pl.year}">${pl.year}</button>`
    ).join('');

    const first = tabsBox.querySelector('.year-tab');
    if (first) show(first.getAttribute('data-playlist'), first.getAttribute('data-year'), first);
  });
}

document.addEventListener('DOMContentLoaded', updatePageContent);
document.addEventListener('DOMContentLoaded', renderWeeklySermons);
document.addEventListener('DOMContentLoaded', initSermonWatch);
