/**
 * ბიბლიის საძიებო — მთელ ეკრანზე, თომას ნიმუშით (2027-01-01).
 *
 * ლუპა (ტელეფონის ზოლში ან კომპიუტერის ზედა ზოლში) → ველი, „სად ვეძებო“,
 * ნაპოვნი მუხლები წიგნებად. დაჭერა მუხლს ხსნის ან აკოპირებს.
 * ეძებს იმ თარგმანში, რომელიც მკითხველშია არჩეული. ტექსტი — data/bible/<თარგმანი>.json
 * (≈1.5 მბ, scripts/build-bible-search.js); მხოლოდ საძიებოს პირველ გახსნაზე იტვირთება.
 *
 * ეს „სიმფონია“ არ არის: ის ნაბეჭდი წიგნის სიტყვების საძიებელია (bible-commentary.js).
 */
(function () {
  'use strict';

  const B = window.efckBible;
  const box = document.getElementById('bibleSearch');
  if (!B || !B.search || !box) return;
  const S = B.search; // bible.js-ის დამხმარეები

  const OPTS_KEY = 'efck-bible-search';
  const RECENT_KEY = 'efck-bible-search-recent';
  const RECENT_MAX = 8;
  const MIN_CHARS = 2;
  const CHUNK = 40;          // ერთ ჯერზე დახატული მუხლები
  const JUMP_LIMIT = 1500;   // წიგნზე გადასვლისას ამაზე მეტს ზემოთ არ ვხატავთ
  const NT = 40;

  const $ = function (id) { return document.getElementById(id); };
  const els = {
    back: $('bsBack'), form: $('bsForm'), input: $('bsInput'), clear: $('bsClear'),
    settings: $('bsSettings'), scope: $('bsScope'), count: $('bsCount'), mode: $('bsMode'),
    scopeMenu: $('bsScopeMenu'), countMenu: $('bsCountMenu'), list: $('bsList'),
    sub: $('bsSub'), subBack: $('bsSubBack'), subTitle: $('bsSubTitle'), subOk: $('bsSubOk'), subBody: $('bsSubBody'),
    live: $('bsLive')
  };
  const openers = Array.prototype.slice.call(document.querySelectorAll('[data-bible-search]'));

  // წიგნების ნომრები საიტის რიგითაა: საქმეები 44, იაკობი–იუდა 45–51, პავლე 52–65
  const SCOPES = [
    { id: 'custom', label: 'ჩემი არჩეული წიგნები' },
    { id: 'book', label: 'ეს წიგნი' },
    { id: 'all', label: 'მთელი ბიბლია', from: 1, to: 66 },
    { id: 'ot', label: 'ძველი აღთქმა', from: 1, to: 39 },
    { id: 'law', label: 'რჯული', from: 1, to: 5, g: 'law' },
    { id: 'history', label: 'ისტორიული წიგნები', from: 6, to: 17, g: 'history' },
    { id: 'wisdom', label: 'პოეტური წიგნები', from: 18, to: 22, g: 'wisdom' },
    { id: 'allprophets', label: 'წინასწარმეტყველები', from: 23, to: 39 },
    { id: 'prophets', label: 'დიდი წინასწარმეტყველები', from: 23, to: 27, g: 'prophets' },
    { id: 'minor', label: 'მცირე წინასწარმეტყველები', from: 28, to: 39, g: 'minor' },
    { id: 'nt', label: 'ახალი აღთქმა', from: 40, to: 66 },
    { id: 'gospels', label: 'სახარებები', from: 40, to: 43, g: 'gospels' },
    { id: 'acts', label: 'საქმეები', from: 44, to: 44, g: 'acts' },
    { id: 'epistles', label: 'წერილები', from: 45, to: 65 },
    { id: 'paul', label: 'პავლეს წერილები', from: 52, to: 65, g: 'paul' },
    { id: 'general', label: 'საერთო წერილები', from: 45, to: 51, g: 'general' },
    { id: 'rev', label: 'გამოცხადება', from: 66, to: 66, g: 'rev' }
  ];

  const read = function (key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; } catch (e) { return fallback; }
  };
  const write = function (key, value) {
    try { localStorage.setItem(key, JSON.stringify(value)); } catch (e) { /* private mode */ }
  };
  const saved = read(OPTS_KEY, {});
  const opts = {
    scope: SCOPES.some(function (s) { return s.id === saved.scope; }) ? saved.scope : 'all',
    books: Array.isArray(saved.books) ? saved.books.filter(function (n) { return n >= 1 && n <= 66; }) : [],
    mode: saved.mode === 'copy' ? 'copy' : 'go',
    whole: !!saved.whole,
    phrase: !!saved.phrase
  };
  if (opts.scope === 'custom' && !opts.books.length) opts.scope = 'all';
  const saveOpts = function () { write(OPTS_KEY, opts); };

  let pushed = false;
  let after = null;
  let opener = null;
  let menu = null;         // გახსნილი ჩამოსაშლელი { pop, btn }
  let subDone = null;      // რას აკეთებს ქვე-ეკრანის დახურვა
  let scrollPos = 0;
  let timer = 0;
  let runSeq = 0;
  let lastKey = '';
  let hits = [];           // [წიგნი, თავი, მუხლი, ტექსტი]
  let groups = [];         // [{ book, start, count }]
  let terms = [];
  let from = 0;            // პირველი დახატული შედეგი
  let shown = 0;           // ბოლო დახატულის შემდეგი

  const isOpen = function () { return !box.hidden; };
  const node = function (tag, cls, text) {
    const e = document.createElement(tag);
    if (cls) e.className = cls;
    if (tag === 'button') e.type = 'button';
    if (text !== undefined) e.textContent = text;
    return e;
  };

  /* ----- ტექსტი ----- */
  const texts = new Map();
  function loadText(id) {
    if (!texts.has(id)) {
      const p = fetch(S.dataUrl + id + '.json').then(function (res) {
        if (!res.ok) throw new Error('bible search ' + res.status);
        return res.json();
      });
      texts.set(id, p);
      p.catch(function () { texts.delete(id); });
    }
    return texts.get(id);
  }

  /* ----- ძებნა ----- */
  // მთავრული ასოები → მხედრული; რბილი დეფისი და ზედმეტი ჰარი ქრება
  function clean(s) {
    return String(s || '').toLowerCase().replace(/\u00AD/g, '').replace(/\s+/g, ' ').trim();
  }

  // ბრჭყალებში ჩაწერილი ან პარამეტრით ჩართული — ზუსტი ფრაზა; სხვა დროს ყველა სიტყვა, ნებისმიერი რიგით
  function parseTerms(q) {
    const quoted = /^["„“”](.+)["„“”]$/.exec(q);
    if (quoted) return [quoted[1].trim()];
    if (opts.phrase) return [q];
    return q.split(' ').map(function (w) { return w.replace(/^[.,;:!?"„“”()]+|[.,;:!?"„“”()]+$/g, ''); })
      .filter(function (w, i, all) { return w && all.indexOf(w) === i; });
  }

  const LETTER = /[ა-ჿ\d]/;
  function find(text, term, start) {
    let i = text.indexOf(term, start);
    while (opts.whole && i !== -1
      && ((i > 0 && LETTER.test(text[i - 1])) || LETTER.test(text[i + term.length] || ''))) {
      i = text.indexOf(term, i + 1);
    }
    return i;
  }

  function scopeBooks() {
    if (opts.scope === 'custom') return opts.books.slice().sort(function (a, b) { return a - b; });
    if (opts.scope === 'book') return [B.state.book];
    const s = SCOPES.find(function (x) { return x.id === opts.scope; });
    const list = [];
    for (let n = s.from; n <= s.to; n++) list.push(n);
    return list;
  }

  function scopeLabel() {
    if (opts.scope === 'book') return S.shortName(B.state.book);
    if (opts.scope === 'custom') {
      return opts.books.length === 1 ? S.shortName(opts.books[0]) : 'არჩეული წიგნები (' + opts.books.length + ')';
    }
    return SCOPES.find(function (x) { return x.id === opts.scope; }).label;
  }

  // „იოანე 3:16“, „1 კორ 13“, „ფს 23:1“ → მისამართი (ან null)
  const ALIASES = { 6: ['ისუ ნავე', 'იესო ნავე', 'ნავ'], 19: ['ფსალმ'], 20: ['იგავები'], 40: ['მთ'], 41: ['მკ'], 42: ['ლკ'], 43: ['ინ'],
    49: ['1 ინ'], 50: ['2 ინ'], 51: ['3 ინ'] };
  const flat = function (s) { return s.replace(/[\s.\-–]/g, ''); };
  function parseRef(q) {
    const m = /^(\d?\s*[ა-ჰ][ა-ჰ.\s-]*?)\s*(\d{1,3})(?:\s*[:.,]\s*(\d{1,3}))?(?:\s*[-–]\s*\d+)?$/.exec(q);
    if (!m) return null;
    const name = flat(m[1]);
    let book = 0;
    let best = 0;
    for (let n = 1; n <= 66; n++) {
      [S.abbr[n - 1], S.names[n - 1], S.shortName(n)].concat(ALIASES[n] || []).forEach(function (x) {
        const f = flat(x);
        // ზუსტი შემოკლება სჯობს სახელის დასაწყისს („ეს“ — ესაია და არა ესთერი)
        const score = f === name ? 2 : (name.length >= 2 && f.indexOf(name) === 0 ? 1 : 0);
        if (score > best) { best = score; book = n; }
      });
    }
    if (!book) return null;
    const chapter = Number(m[2]);
    const verse = m[3] ? Number(m[3]) : null;
    if (chapter < 1 || chapter > S.chapters[book - 1]) return null;
    if (verse !== null && (verse < 1 || verse > S.verseCount(book, chapter))) return null;
    return { book: book, chapter: chapter, verse: verse };
  }

  function message(text, action) {
    els.list.textContent = '';
    const p = node('p', 'bs-msg', text);
    els.list.appendChild(p);
    if (action) {
      const b = node('button', 'bs-chip', action.label);
      b.addEventListener('click', action.run);
      const wrap = node('p', 'bs-msg');
      wrap.appendChild(b);
      els.list.appendChild(wrap);
    }
  }

  function clearResults() {
    hits = [];
    groups = [];
    from = shown = 0;
    syncCount(null);
  }

  function syncCount(n) {
    els.count.hidden = n === null;
    if (n === null) return;
    els.count.firstElementChild.textContent = String(n);
    els.count.disabled = !n;
    els.count.setAttribute('aria-label', 'ნაპოვნია ' + n + ' მუხლი. წიგნების სია');
    els.live.textContent = 'ნაპოვნია ' + n + ' მუხლი';
  }

  function refCard(ref) {
    const b = node('button', 'bs-ref');
    const place = S.shortName(ref.book) + ' ' + ref.chapter + (ref.verse ? ':' + ref.verse : '');
    b.appendChild(node('span', '', 'გადასვლა: ' + place));
    const i = node('i', 'fa-solid fa-chevron-right');
    i.setAttribute('aria-hidden', 'true');
    b.appendChild(i);
    b.addEventListener('click', function () { remember(); goTo(ref.book, ref.chapter, ref.verse); });
    return b;
  }

  function showRecent() {
    clearResults();
    els.list.textContent = '';
    const recent = read(RECENT_KEY, []);
    if (!Array.isArray(recent) || !recent.length) {
      message('ჩაწერე სიტყვა ან მუხლის მისამართი, მაგალითად: „სიყვარული“ ან „იოანე 3:16“.');
      return;
    }
    const head = node('div', 'bs-recent__head');
    head.appendChild(node('span', '', 'ბოლო ძებნები'));
    const wipe = node('button', 'bs-recent__wipe', 'გასუფთავება');
    wipe.addEventListener('click', function () { write(RECENT_KEY, []); showRecent(); els.input.focus(); });
    head.appendChild(wipe);
    els.list.appendChild(head);
    const row = node('div', 'bs-recent');
    recent.forEach(function (q) {
      const b = node('button', 'bs-chip', q);
      b.addEventListener('click', function () { els.input.value = q; run(true); });
      row.appendChild(b);
    });
    els.list.appendChild(row);
  }

  function remember() {
    const q = els.input.value.replace(/\s+/g, ' ').trim();
    if (q.length < MIN_CHARS) return;
    const recent = read(RECENT_KEY, []);
    write(RECENT_KEY, [q].concat((Array.isArray(recent) ? recent : []).filter(function (x) { return x !== q; })).slice(0, RECENT_MAX));
  }

  async function run(force) {
    clearTimeout(timer);
    els.clear.hidden = !els.input.value;
    els.scope.firstElementChild.textContent = scopeLabel();
    const q = clean(els.input.value);
    const version = B.state.version.id;
    const key = [version, scopeBooks().join(','), opts.whole, opts.phrase, q].join('|');
    if (!force && key === lastKey) return;
    lastKey = key;
    const seq = ++runSeq;
    scrollPos = 0;
    if (!q) { showRecent(); return; }
    const ref = parseRef(q);
    if (q.length < MIN_CHARS) {
      clearResults();
      message('ჩაწერე მინიმუმ ორი ასო.');
      return;
    }

    let data;
    const slow = setTimeout(function () {
      if (seq === runSeq) { clearResults(); message('ტექსტი იტვირთება… (მხოლოდ პირველად)'); }
    }, 150);
    try {
      data = await loadText(version);
    } catch (err) {
      if (seq !== runSeq) return;
      lastKey = '';
      clearResults();
      message(navigator.onLine === false
        ? 'ინტერნეტი არ არის — ძებნის ტექსტი ვერ ჩაიტვირთა.'
        : 'ძებნის ტექსტი ვერ ჩაიტვირთა.', { label: 'სცადე თავიდან', run: function () { run(true); } });
      if (ref) els.list.insertBefore(refCard(ref), els.list.firstChild);
      return;
    } finally {
      clearTimeout(slow);
    }
    if (seq !== runSeq) return;

    terms = parseTerms(q);
    hits = [];
    groups = [];
    if (terms.length) {
      scopeBooks().forEach(function (b) {
        const start = hits.length;
        data[b - 1].forEach(function (verses, c) {
          verses.forEach(function (text, v) {
            for (let i = 0; i < terms.length; i++) if (find(text, terms[i], 0) === -1) return;
            // შემდეგი მუხლი ცარიელია — თარგმანმა ორი მუხლი გააერთიანა („26–27“)
            hits.push([b, c + 1, v + 1, text, verses[v + 1] === '' ? v + 2 : 0]);
          });
        });
        if (hits.length > start) groups.push({ book: b, start: start, count: hits.length - start });
      });
    }
    from = shown = 0;
    els.list.textContent = '';
    els.list.scrollTop = 0;
    if (ref) els.list.appendChild(refCard(ref));
    syncCount(ref && !hits.length ? null : hits.length);
    if (hits.length) {
      more();
    } else if (!ref) {
      const wide = opts.scope !== 'all';
      message('„' + els.input.value.trim() + '“ ვერ მოიძებნა' + (wide ? ' აქ: ' + scopeLabel() + '.' : '. სცადე სიტყვის ფუძე, დაბოლოების გარეშე.'),
        wide ? { label: 'მოძებნე მთელ ბიბლიაში', run: function () { opts.scope = 'all'; saveOpts(); run(); } } : null);
    }
  }

  /* ----- შედეგების სია: ნაწილ-ნაწილ, სქროლისას ----- */
  function marked(text) {
    const p = node('span', 'bs-hit__text');
    const spans = [];
    terms.forEach(function (t) {
      for (let i = find(text, t, 0); i !== -1; i = find(text, t, i + t.length)) spans.push([i, i + t.length]);
    });
    spans.sort(function (a, b) { return a[0] - b[0] || b[1] - a[1]; });
    let at = 0;
    spans.forEach(function (s) {
      if (s[1] <= at) return;
      const start = Math.max(s[0], at);
      p.appendChild(document.createTextNode(text.slice(at, start)));
      p.appendChild(node('mark', '', text.slice(start, s[1])));
      at = s[1];
    });
    p.appendChild(document.createTextNode(text.slice(at)));
    return p;
  }

  function more(until) {
    const end = Math.min(hits.length, Math.max(until || 0, shown + CHUNK));
    const frag = document.createDocumentFragment();
    let g = groups.findIndex(function (x) { return shown < x.start + x.count; });
    for (; shown < end; shown++) {
      const h = hits[shown];
      if (shown >= groups[g].start + groups[g].count) g++;
      if (shown === groups[g].start) {
        const head = node('h3', 'bs-book');
        head.dataset.book = String(h[0]);
        head.appendChild(node('span', '', S.names[h[0] - 1]));
        head.appendChild(node('span', 'bs-book__n', String(groups[g].count)));
        frag.appendChild(head);
      }
      const b = node('button', 'bs-hit');
      b.dataset.i = String(shown);
      b.appendChild(node('span', 'bs-hit__ref', S.abbr[h[0] - 1] + ' ' + place(h)));
      b.appendChild(marked(h[3]));
      frag.appendChild(b);
    }
    els.list.appendChild(frag);
  }

  function place(h) { return h[1] + ':' + h[2] + (h[4] ? '–' + h[4] : ''); }

  function fillView() {
    if (!isOpen() || !hits.length) return;
    while (shown < hits.length && els.list.scrollTop + els.list.clientHeight * 2 > els.list.scrollHeight) more();
  }

  function jumpToBook(g) {
    const far = g.start > JUMP_LIMIT;
    if (far || from > g.start) {
      els.list.textContent = '';
      from = shown = far ? g.start : 0;
      if (far) {
        const up = node('button', 'bs-ref', '↑ წინა წიგნების შედეგები (' + g.start + ')');
        up.addEventListener('click', function () {
          els.list.textContent = '';
          from = shown = 0;
          more();
          els.list.scrollTop = 0;
        });
        els.list.appendChild(up);
      }
    }
    if (shown < g.start + CHUNK) more(g.start + CHUNK);
    const head = els.list.querySelector('.bs-book[data-book="' + g.book + '"]');
    if (head) els.list.scrollTop += head.getBoundingClientRect().top - els.list.getBoundingClientRect().top;
    fillView();
  }

  els.list.addEventListener('scroll', fillView, { passive: true });
  els.list.addEventListener('click', function (e) {
    const b = e.target.closest('.bs-hit');
    if (!b) return;
    const h = hits[Number(b.dataset.i)];
    remember();
    if (opts.mode === 'copy') {
      S.copyText('„' + h[3] + '" — ' + S.names[h[0] - 1] + ' ' + place(h))
        .then(function () { S.toast('მუხლი დაკოპირდა'); }, function () { S.toast('კოპირება ვერ მოხერხდა'); });
      return;
    }
    goTo(h[0], h[1], h[2]);
  });

  function goTo(book, chapter, verse) {
    close(function () { S.goTo(book, chapter, verse); });
  }

  /* ----- ჩამოსაშლელები ----- */
  function closeMenu(refocus) {
    if (!menu) return;
    menu.pop.hidden = true;
    menu.btn.setAttribute('aria-expanded', 'false');
    if (refocus) menu.btn.focus({ preventScroll: true });
    menu = null;
  }
  function openMenu(pop, btn, build) {
    const same = menu && menu.pop === pop;
    closeMenu();
    if (same) return;
    pop.textContent = '';
    build(pop);
    pop.hidden = false;
    pop.scrollTop = 0;
    btn.setAttribute('aria-expanded', 'true');
    menu = { pop: pop, btn: btn };
    const cur = pop.querySelector('.is-selected') || pop.querySelector('button');
    if (cur) cur.focus();
  }
  function menuItem(pop, label, count, onPick) {
    const b = node('button', 'bs-menu__item');
    b.appendChild(node('span', '', label));
    if (count) b.appendChild(node('span', 'bs-menu__n', String(count)));
    b.addEventListener('click', function () { closeMenu(true); onPick(); });
    pop.appendChild(b);
    return b;
  }

  els.scope.addEventListener('click', function () {
    openMenu(els.scopeMenu, els.scope, function (pop) {
      SCOPES.forEach(function (s) {
        const label = s.id === 'book' ? s.label + ' (' + S.shortName(B.state.book) + ')' : s.label;
        const b = menuItem(pop, label, 0, function () {
          if (s.id === 'custom') { openBooks(); return; }
          opts.scope = s.id;
          saveOpts();
          run();
        });
        if (s.g) b.dataset.g = s.g;
        if (s.id === opts.scope) { b.classList.add('is-selected'); b.setAttribute('aria-current', 'true'); }
      });
    });
  });
  els.count.addEventListener('click', function () {
    openMenu(els.countMenu, els.count, function (pop) {
      groups.forEach(function (g) {
        menuItem(pop, S.names[g.book - 1], g.count, function () { jumpToBook(g); });
      });
    });
  });
  box.addEventListener('pointerdown', function (e) {
    if (menu && !menu.pop.contains(e.target) && !menu.btn.contains(e.target)) closeMenu();
  });

  function syncMode() {
    Array.prototype.forEach.call(els.mode.querySelectorAll('button'), function (b) {
      const on = b.dataset.mode === opts.mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }
  els.mode.addEventListener('click', function (e) {
    const b = e.target.closest('button');
    if (!b) return;
    opts.mode = b.dataset.mode;
    saveOpts();
    syncMode();
  });

  /* ----- ქვე-ეკრანი: პარამეტრები ან წიგნების არჩევა ----- */
  function openSub(title, okLabel, build, done) {
    closeMenu();
    els.subTitle.textContent = title;
    els.subOk.hidden = !okLabel;
    els.subBody.textContent = '';
    build(els.subBody);
    subDone = done;
    els.sub.hidden = false;
    els.subBody.scrollTop = 0;
    els.subBack.focus({ preventScroll: true });
  }
  function closeSub(ok) {
    if (els.sub.hidden) return;
    els.sub.hidden = true;
    const done = subDone;
    subDone = null;
    if (done) done(ok);
  }
  els.subBack.addEventListener('click', function () { closeSub(false); });
  els.subOk.addEventListener('click', function () { closeSub(true); });

  els.settings.addEventListener('click', function () {
    openSub('ძებნის პარამეტრები', '', function (body) {
      [
        ['whole', 'მხოლოდ მთლიანი სიტყვა', 'ზუსტად ისე, როგორც ჩაწერე: „კაცი“ აღარ იპოვის „კაციც“-ს'],
        ['phrase', 'ზუსტი ფრაზა', 'სიტყვები ერთად და იმავე რიგით; გამორთულზე — ყველა სიტყვა, სადაც არ უნდა იდგეს მუხლში']
      ].forEach(function (o) {
        const label = node('label', 'bs-check');
        const input = node('input');
        input.type = 'checkbox';
        input.checked = opts[o[0]];
        input.addEventListener('change', function () { opts[o[0]] = input.checked; saveOpts(); });
        const t = node('span', 'bs-check__text', o[1]);
        t.appendChild(node('small', '', o[2]));
        label.appendChild(input);
        label.appendChild(t);
        body.appendChild(label);
      });
    }, function () { run(); els.settings.focus({ preventScroll: true }); });
  });

  function openBooks() {
    const chosen = new Set(opts.books);
    const sync = function () { els.subOk.disabled = !chosen.size; };
    openSub('წიგნების არჩევა', 'ok', function (body) {
      [['ძველი აღთქმა', 1, NT - 1], ['ახალი აღთქმა', NT, 66]].forEach(function (g) {
        const cells = [];
        const paint = function () {
          cells.forEach(function (c, i) {
            const on = chosen.has(g[1] + i);
            c.classList.toggle('is-current', on);
            c.setAttribute('aria-pressed', on ? 'true' : 'false');
          });
          sync();
        };
        const head = node('div', 'bible-picker__head bs-books__head');
        head.appendChild(node('span', '', g[0]));
        const all = node('button', 'bs-books__all', 'ყველა / არცერთი');
        all.addEventListener('click', function () {
          const full = cells.every(function (c, i) { return chosen.has(g[1] + i); });
          cells.forEach(function (c, i) { if (full) chosen.delete(g[1] + i); else chosen.add(g[1] + i); });
          paint();
        });
        head.appendChild(all);
        body.appendChild(head);
        const grid = node('div', 'bible-picker__grid bible-picker__grid--books');
        for (let n = g[1]; n <= g[2]; n++) {
          const c = node('button', 'bible-picker__cell', S.abbr[n - 1]);
          c.setAttribute('aria-label', S.names[n - 1]);
          S.bookGroup(n, c);
          c.addEventListener('click', function () {
            if (chosen.has(n)) chosen.delete(n); else chosen.add(n);
            paint();
          });
          cells.push(c);
          grid.appendChild(c);
        }
        body.appendChild(grid);
        paint();
      });
    }, function (ok) {
      if (ok && chosen.size) {
        opts.books = Array.from(chosen);
        opts.scope = 'custom';
        saveOpts();
        run();
      }
      els.scope.focus({ preventScroll: true });
    });
  }

  /* ----- გახსნა და დახურვა ----- */
  function open(btn) {
    if (isOpen()) return;
    S.closePops();
    opener = btn;
    box.hidden = false;
    document.documentElement.classList.add('bs-lock');
    // შედეგების ასოები მკითხველის ზომისაა (A− / A+)
    els.list.style.setProperty('--bs-font', document.getElementById('bibleText').style.fontSize || '20px');
    // ტელეფონის „უკან“ საძიებოს ხურავს და არა ბიბლიის გვერდს (როგორც ამრჩევში, bible.js)
    S.browserRestore(false);
    try {
      history.pushState({ bibleSearch: true }, '', location.href);
      pushed = true;
    } catch (e) {
      pushed = false;
    }
    loadText(B.state.version.id).catch(function () { /* run() თავად იტყვის */ });
    const keep = scrollPos;
    const before = lastKey;
    run();
    // იგივე ძებნა — სია იქვე გრძელდება, სადაც გაჩერდი; კლავიატურა მაშინ არ ამოდის
    if (hits.length && before === lastKey) {
      els.list.scrollTop = keep;
      els.back.focus({ preventScroll: true });
    } else {
      els.input.focus();
      els.input.select();
    }
  }

  function close(then) {
    if (!isOpen()) return;
    closeMenu();
    scrollPos = els.list.scrollTop;
    if (pushed) {
      after = then || null;
      history.back();
    } else {
      finish(then);
    }
  }

  function finish(then) {
    pushed = false;
    after = null;
    els.sub.hidden = true;
    subDone = null;
    box.hidden = true;
    document.documentElement.classList.remove('bs-lock');
    S.browserRestore(true);
    if (then) then();
    else if (opener) opener.focus({ preventScroll: true });
  }

  window.addEventListener('popstate', function () {
    if (!isOpen() || !pushed) return;
    // ტელეფონის „უკან“ ქვე-ეკრანზე ან გახსნილ სიაზე — მხოლოდ ის იხურება
    if (!after && (menu || !els.sub.hidden)) {
      closeMenu();
      closeSub(false);
      try { history.pushState({ bibleSearch: true }, '', location.href); } catch (e) { pushed = false; }
      return;
    }
    scrollPos = els.list.scrollTop;
    finish(after);
  });

  openers.forEach(function (b) { b.addEventListener('click', function () { open(b); }); });
  els.back.addEventListener('click', function () { close(); });
  els.form.addEventListener('submit', function (e) {
    e.preventDefault();
    remember();
    const ref = parseRef(clean(els.input.value));
    if (ref) { goTo(ref.book, ref.chapter, ref.verse); return; }
    els.input.blur(); // კლავიატურა იკეცება, შედეგები ჩანს
    run();
  });
  els.input.addEventListener('input', function () {
    els.clear.hidden = !els.input.value;
    clearTimeout(timer);
    timer = setTimeout(run, 250);
  });
  els.clear.addEventListener('click', function () {
    els.input.value = '';
    run();
    els.input.focus();
  });

  // კლავიატურა: Escape ერთ ფენას ხურავს; ისრები/Escape მკითხველამდე აღარ მიდის; Tab ფანჯარაში რჩება
  document.addEventListener('keydown', function (e) {
    if (!isOpen()) return;
    e.stopPropagation();
    if (e.key === 'Escape') {
      e.preventDefault();
      if (menu) closeMenu(true);
      else if (!els.sub.hidden) closeSub(false);
      else close();
      return;
    }
    if (menu && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      const items = Array.prototype.slice.call(menu.pop.children);
      const i = items.indexOf(document.activeElement) + (e.key === 'ArrowDown' ? 1 : -1);
      if (items[i]) items[i].focus();
      return;
    }
    if (e.key !== 'Tab') return;
    const scope = els.sub.hidden ? box : els.sub;
    const f = Array.prototype.filter.call(scope.querySelectorAll('button, input'), function (x) { return !x.disabled && x.offsetParent; });
    if (!f.length) return;
    const first = f[0];
    const last = f[f.length - 1];
    if (!scope.contains(document.activeElement)) { e.preventDefault(); first.focus(); }
    else if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }, true);

  syncMode();
  els.scope.firstElementChild.textContent = scopeLabel();
})();
