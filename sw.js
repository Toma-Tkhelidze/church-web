/**
 * Service worker — ოფლაინ წვდომა და მთავარ ეკრანზე დაინსტალირება.
 *
 * მთავარი საფრთხე აქ ერთია: ქეშმა ძველი ფაილი შემოინახოს და ხალხს
 * განახლებული საიტი აღარ დაუბრუნდეს — შენ კი ვერ მიხვდე, რატომ.
 * ამიტომ HTML, CSS, JS და JSON ყოველთვის ჯერ ქსელიდან მოდის და
 * ქეში მხოლოდ მაშინ ერთვება, როცა ინტერნეტი არ არის ან ქსელი
 * NETWORK_WAIT-ზე მეტხანს დუმს (სუსტი სიგნალი — ნანახი ასლი სჯობს
 * ლოდინს; ქსელის პასუხი მაინც ინახება შემდეგი შემოსვლისთვის).
 * ქეშიდან პირდაპირ მხოლოდ სურათები, შრიფტები და ბიბლიის ტექსტი
 * (data/bible) იკითხება — ისინი იშვიათად იცვლება და მათი სისწრაფე
 * უფრო ღირს. ფონურად მაინც ახლდება, შესწორება შემდეგ ჯერზე ჩანს.
 *
 * გარე მისამართებს (Sanity, YouTube, Google Fonts, Brevo) საერთოდ არ
 * ვეხებით: მათ საკუთარი კეშირება აქვთ და ჩარევა მხოლოდ დააზიანებდა.
 */

// Push შეტყობინებები (OneSignal): ეს სკრიპტი ვორკერს push-ისა და
// შეტყობინებაზე დაჭერის დამუშავებას ამატებს. ქეშირებას ხელს არ უშლის —
// ქვემოთ fetch-ის ლოგიკა სხვა დომენებს ისედაც არ ეხება.
// try/catch: რეკლამის ბლოკერი ამ მისამართს ხშირად კეტავს — მაშინ push არ
// იმუშავებს, მაგრამ ვორკერი მაინც დაყენდება და ოფლაინ ქეში დარჩება.
try {
  importScripts('https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js');
} catch (e) { /* push-ის გარეშე ვაგრძელებთ */ }

const VERSION = 'v16';
const SHELL_CACHE = 'efck-shell-' + VERSION;
const RUNTIME_CACHE = 'efck-runtime-' + VERSION;

// საიტი GitHub Pages-ის ქვესაქაღალდეშია და მოგვიანებით დომენის ძირში
// იქნება — ბაზას თავად ამ ფაილის მისამართიდან ვიღებთ.
const BASE = new URL('./', self.location).href;

// ქსელს ამდენ ხანს ველოდებით, მერე ქეშის ასლს ვაძლევთ (თუ არის).
// ბიბლიის გვერდი სუსტ სიგნალზე ყოველ ფაილს ქსელს უცდიდა (2026-12-07).
const NETWORK_WAIT = 3000;

const SHELL_FILES = [
  'index.html',
  'offline.html',
  'style.css',
  'analytics.js',
  'script.js',
  'sanity-fetch.js',
  'registration-modal.js',
  'bible.js',
  'bible-commentary.js',
  'bible-commentary.css',
  'bible-search.js',
  'bible-search.css',
  'pages/bible.html',
  'icons/icon-192.png',
  'pages/images/logo.svg'
].map(file => new URL(file, BASE).href);

self.addEventListener('install', event => {
  event.waitUntil(
    caches.open(SHELL_CACHE)
      // ერთი ფაილის ჩავარდნა მთელ ინსტალაციას არ უნდა შეაფერხოს.
      .then(cache => Promise.allSettled(SHELL_FILES.map(url => cache.add(url))))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', event => {
  event.waitUntil(
    caches.keys()
      .then(names => Promise.all(
        names
          .filter(name => name.startsWith('efck-') && name !== SHELL_CACHE && name !== RUNTIME_CACHE)
          .map(name => caches.delete(name))
      ))
      .then(() => self.clients.claim())
  );
});

// ჯერ ქსელი, ჩავარდნისას ქეში. წარმატებულ პასუხს ვინახავთ, რომ
// ოფლაინში იგივე გვერდი გაიხსნას. key — ქეშის სახელი, თუ მისამართში
// ცვალებადი გასაღებია (?v=…) და ყოველ ვერსიაზე ცალკე ასლი არ გვინდა.
// ქეშში ჩაწერა ფონურად. waitUntil — რომ ბრაუზერმა ვორკერი ჩაწერის
// დასრულებამდე არ გააჩეროს. მხოლოდ სრული (200) პასუხი: ნაწილობრივს (206)
// cache.put უარყოფს. ჩავარდნა უვნებელია — შემდეგ ჯერზე ისევ ვცდით.
function store(event, key, response) {
  if (!response || response.status !== 200 || response.type !== 'basic') return;
  const copy = response.clone();
  event.waitUntil(caches.open(RUNTIME_CACHE).then(cache => cache.put(key, copy)).catch(() => {}));
}

function networkFirst(event, fallbackUrl, key) {
  const request = event.request;
  key = key || request;
  const network = fetch(request).then(response => {
    store(event, key, response);
    return response;
  });
  // ქეშის ასლი თუ ადრე გაიცა, ქსელის პასუხი მაინც ბოლომდე მივიდეს და შეინახოს.
  event.waitUntil(network.catch(() => {}));
  const offline = () => lookup(key).then(cached => {
    if (cached) return cached;
    // offline.html ინსტალაციისას თუ ვერ შეინახა — undefined-ს ვერ დავაბრუნებთ.
    if (fallbackUrl) return lookup(fallbackUrl).then(hit => hit || Response.error());
    return Response.error();
  });
  return new Promise(resolve => {
    let done = false;
    const give = r => { if (!done) { done = true; resolve(r); } };
    network.then(give, () => give(offline()));
    // ქსელი დუმს — ქეშის ასლი (თუ არის); თუ არ არის, ქსელს ბოლომდე ველოდებით.
    setTimeout(() => {
      if (!done) lookup(key).then(cached => { if (cached) give(cached); });
    }, NETWORK_WAIT);
  });
}

// ქეშში ძებნა: ჯერ ბოლოს ნანახი ასლი (RUNTIME), მერე ინსტალაციის დროინდელი
// (SHELL). caches.match ქეშებს შექმნის რიგით ათვალიერებს და SHELL-ს პირველს
// პოულობდა — ოფლაინში ინსტალაციის დღის index.html/style.css/script.js
// იხსნებოდა, ლოგო და ხატულა კი VERSION-ის შეცვლამდე საერთოდ არ ახლდებოდა.
function lookup(key) {
  return caches.open(RUNTIME_CACHE)
    .then(cache => cache.match(key))
    .then(hit => hit || caches.match(key));
}

// ჯერ ქეში, პარალელურად ფონურად ვანახლებთ — შემდეგი შემოსვლისთვის.
function cacheFirst(event, key) {
  const request = event.request;
  key = key || request;
  return lookup(key).then(cached => {
    const network = fetch(request)
      .then(response => {
        store(event, key, response);
        return response;
      })
      .catch(() => cached || Response.error());
    // ქეშიდან ვპასუხობთ, მაგრამ ფონური განახლება ბოლომდე უნდა მივიდეს.
    if (cached) event.waitUntil(network.catch(() => {}));
    return cached || network;
  });
}

self.addEventListener('fetch', event => {
  const request = event.request;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  // სხვა დომენი — ხელს არ ვახლებთ.
  if (url.origin !== self.location.origin) return;

  // გვერდიდან გვერდზე გადასვლა.
  if (request.mode === 'navigate') {
    // „/“ და „/index.html“ ერთი გვერდია — ერთ გასაღებზე ვინახავთ, რომ
    // ოფლაინში ორივე ბმულმა ბოლოს ნანახი ასლი გახსნას.
    // ბიბლიის აპლიკაცია ?app=bible-ით იხსნება — გვერდი იგივეა, ასლიც საერთოა.
    const navKey = url.pathname.endsWith('/') ? url.origin + url.pathname + 'index.html'
      : url.search === '?app=bible' ? url.origin + url.pathname : request;
    event.respondWith(networkFirst(event, new URL('offline.html', BASE).href, navKey));
    return;
  }

  // ბიბლიის ტექსტი (data/bible/<თარგმანი>/<წიგნი>/<თავი>.json) — ნანახი თავი
  // ქეშიდან მყისიერად, ფონურად კი ახლდება.
  if (url.pathname.indexOf('/data/bible/') !== -1) {
    event.respondWith(cacheFirst(event, url.origin + url.pathname));
    return;
  }

  // კოდი და მონაცემები — ჯერ ქსელიდან (ნელ ქსელზე — NETWORK_WAIT-ის შემდეგ ქეშიდან).
  if (/\.(css|js|json)$/i.test(url.pathname)) {
    // მონაცემთა ფაილი ერთ სახელით ინახება, გასაღების მიუხედავად.
    const key = url.pathname.indexOf('/data/') !== -1 ? url.origin + url.pathname : request;
    event.respondWith(networkFirst(event, null, key));
    return;
  }

  // სურათები, შრიფტები და დანარჩენი.
  event.respondWith(cacheFirst(event));
});
