/**
 * ბიბლია განმარტებებით — ფენა bible.js-ის თავზე (bible.html, 2026-12-01).
 * წყარო: ეკლესიის „ბიბლია კომენტარებით“ (NSFLB-ის ქართული, „პარადიგმა“, 2015) —
 * გამოქვეყნების ნებართვით; © საქართველოს სახარების რწმენის ეკლესია. მონაცემები საჯარო
 * რეპოში არ არის — დახურული ვორკერიდან (efck-commentary, API ქვემოთ) მოდის ნაწილ-ნაწილ;
 * წყარო და აწყობა დახურულ რეპოშია. წიგნის ნომრები holybible-ისაა, ნუმერაცია — ბეჭდური.
 * მხოლოდ 2015-ის თარგმანში: 2013/2001-ში მკითხველი განმარტებების გარეშეა (body.bc-off).
 *
 * მუხლზე დაჭერა განმარტების ბოქსს ხსნის: კომპიუტერზე ტექსტის მარჯვნივ, ტელეფონზე
 * ქვემოდან. ბოქსში ორი ჩანართია: „განმარტება“ (განმარტებები, სამეფოს პრინციპი,
 * ჭეშმარიტება მოქმედებაში, რუკა/ცხრილი, სქოლიო) და „სიტყვის კონა“.
 * სამი ღილაკი (კომპიუტერზე ზედა ზოლში, ტელეფონზე ⋮ მენიუში) იმავე ბოქსში ხსნის
 * „წიგნის შესავალს“ (შესავალი · გეგმა · ჭეშმარიტება მოქმედებაში), „რუკებსა და
 * მასალებს“ (რუკები/ცხრილები · ჰარმონია) და „სიმფონიას“.
 * ხანგრძლივი დაჭერა / მარჯვენა ღილაკი ისევ კოპირების მენიუა (bible.js).
 */
(function () {
  'use strict';
  const B = window.efckBible;
  const root = document.getElementById('bibleReader');
  if (!B || !root) return;

  // განმარტებები საჯარო რეპოში აღარ არის (საავტორო უფლება, თომა 2026-12-01): დახურული
  // ვორკერი (efck-commentary) მხოლოდ efckutaisi.ge-ს აძლევს და მხოლოდ ნაწილ-ნაწილ —
  // ერთ თავს, ერთი წიგნის შესავალს, სიმფონიაში ძიების შედეგს
  const API = 'https://efck-commentary.txelidze-toma.workers.dev/v1/';
  const IMG = API; // ფიგურის file = „img/<id>.webp“
  const WIDE = window.matchMedia('(min-width: 1000px)');
  const $ = id => document.getElementById(id);
  const els = {
    body: root.querySelector('.bible-body'), text: $('bibleText'), panel: $('bcPanel'), title: $('bcPanelTitle'),
    prev: $('bcPrev'), next: $('bcNext'), close: $('bcClose'), quote: $('bcQuote'), tabs: $('bcTabs'), pbody: $('bcBody'),
    scrim: $('bcScrim'), lightbox: $('bcLightbox'), lbImg: $('bcLightboxImg'), lbCap: $('bcLightboxCap'), copySheet: $('bibleSheet'),
    resize: $('bcResize'), kicker: $('bcKicker'), tools: Array.from(document.querySelectorAll('.bc-tool'))
  };
  // როგორ ჩანს განმარტებიანი მუხლი: კომპიუტერზე წერტილით, ტელეფონზე — ოქროსფერი ნომრით
  // (ტელეფონზე წერტილი არ არის, თომა 2026-12-01; bible-commentary.css)
  const markHint = () => (WIDE.matches ? 'ნომრის წინ ოქროსფერი წერტილითაა აღნიშნული' : 'ოქროსფერი ნომრითაა აღნიშნული');
  const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  /* ===== მონაცემები ===== */
  const books = new Map();
  const shared = {};
  const fetchJSON = path => fetch(API + path).then(r => { if (!r.ok) throw new Error(path); return r.json(); });
  // ერთხელ ჩამოსატვირთი: 'figures', 'harmony', 'abbr', 'sym' (სიმფონიის სიტყვების რაოდენობა)
  const getJSON = name => {
    if (!shared[name]) {
      shared[name] = fetchJSON(name);
      shared[name].catch(() => { delete shared[name]; });
    }
    return shared[name];
  };
  // „…წიგნის ბოლოს იხ. „ჭეშმარიტება მოქმედებაში“, N ნაწილი.“ — ბეჭდურ წიგნში ბოლო გვერდებზე
  // აგზავნიდა; აქ „ჭეშმარიტება მოქმედებაში“ ისედაც შესაბამის მუხლზე ჩანს, ამიტომ მითითება
  // იმალება (თომა, 2026-11-30). 1060 შემთხვევიდან 1049 მხოლოდ მითითებაა — განმარტება მთლიანად
  // ქრება; 11-ში ნამდვილ ტექსტთანაა გადაბმული — მხოლოდ მითითება ამოდის. ყველა შემოწმდა.
  const TIA_PTR = /(?:[^.!?]|(?:ფს|მეფ)\.)*?იხ(?:ილეთ|\.)\s*[„"]?ჭეშმარიტება\s+მოქმედებაში[“”"]?\s*,?\s*[^.!?]{0,30}?ნაწ(?:ილ(?:ი|ები))?(?:\s*(?:\d+|[IVX]+))?\.?(?:[^.!?]{0,40}?ბოლოს\.)?/g;
  function dropTiaPointers(d) {
    if (!d.notes) return d;
    d.notes = d.notes.map(n => {
      if (!/ჭეშმარიტება\s+მოქმედებაში/.test(n.html)) return n;
      const html = n.html.replace(TIA_PTR, m => (/ჭეშმარიტება\s+მოქმედებაში/.test(m) ? ' ' : m)).replace(/\s{2,}/g, ' ').trim();
      return html.replace(/<[^>]+>/g, '').replace(/[\s.,;:\][]/g, '') ? Object.assign({}, n, { html }) : null;
    }).filter(Boolean);
    return d;
  }
  // key — 'b/<წიგნი>' (შესავალი, გეგმა, „ჭეშმარიტება მოქმედებაში“) ან 'c/<წიგნი>/<თავი>' (ერთი თავის მასალა)
  const cached = key => {
    if (!books.has(key)) {
      const p = fetchJSON(key).then(dropTiaPointers);
      books.set(key, p);
      p.catch(() => books.delete(key));
    }
    return books.get(key);
  };
  const getBook = b => cached('b/' + b);
  const getChapter = (b, c) => cached('c/' + b + '/' + c);
  let ABBR = new Map();
  const ABBR_SHORT = {};
  const abbrReady = getJSON('abbr').then(a => {
    ABBR = new Map(Object.entries(a.variants || {}));
    a.books.forEach(x => { ABBR.set(x.abbr.replace(/[\s.]/g, ''), x.book); ABBR_SHORT[x.book] = x.abbr; });
  }).catch(() => {});

  const pos = (c, v) => c * 1000 + (v || 0);
  function span(e) {
    const s = pos(e.c, e.v || 1);
    const end = e.ce ? pos(e.ce, e.ve || 999) : pos(e.c, e.ve || e.v || 1);
    return [s, Math.max(s, end)];
  }
  // თავის მასალა ერთად; მუხლის მასალა მერე აქედან იფილტრება
  function buildChapter(data, figures, c) {
    const lo = pos(c, 1), hi = pos(c, 999);
    const inCh = e => { const [s, t] = span(e); return s <= hi && t >= lo; };
    const ch = {
      book: data.book, chapter: c, data,
      notes: data.notes.filter(inCh), ww: data.wordWealth.filter(inCh), kd: data.kingdom.filter(inCh),
      tia: [], figs: figures.filter(f => f.book === data.book && f.c === c), fn: {}, starts: new Set()
    };
    (data.tia || []).forEach(t => t.truths.forEach(tr => tr.actions.forEach(a => { if (a.c === c) ch.tia.push({ c: a.c, v: a.v || 1, truth: tr, action: a }); })));
    Object.keys(data.footnotes).forEach(k => { const [cc, vv] = k.split(':').map(Number); if (cc === c) ch.fn[vv || 1] = data.footnotes[k]; });
    [ch.notes, ch.ww, ch.kd, ch.tia].forEach(list => list.forEach(e => { if (e.c === c) ch.starts.add(e.v || 1); }));
    ch.figs.forEach(f => ch.starts.add(f.v || 1));
    ch.order = Array.from(ch.starts).sort((a, b) => a - b);
    return ch;
  }
  // მუხლის მასალა: მასზე დაწყებული და მისი მომცველი (მაგ. 11:1–3 განმარტება 11:2-საც ეკუთვნის)
  // გაერთიანებული მუხლი („26–27“, bible.js — data-ve) ორივე მუხლის მასალას აჩვენებს
  function itemsFor(v) {
    const ch = cur.ch;
    if (!ch) return null;
    const el = els.text.querySelector('#v' + v);
    const ve = el && el.dataset.ve ? +el.dataset.ve : v;
    const p = pos(ch.chapter, v), pe = pos(ch.chapter, ve);
    const hit = e => { const [s, t] = span(e); return s <= pe && p <= t; };
    let fn = [];
    for (let k = v; k <= ve; k++) fn = fn.concat(ch.fn[k] || []);
    return {
      notes: ch.notes.filter(hit), ww: ch.ww.filter(hit), kd: ch.kd.filter(hit), tia: ch.tia.filter(hit),
      figs: ch.figs.filter(f => (f.v || 1) >= v && (f.v || 1) <= ve), fn
    };
  }
  // მუხლის ელემენტი; გაერთიანებულის მეორე ნომერი („27“ „26–27“-ში) — იმავე ელემენტზე
  function verseEl(v) {
    return els.text.querySelector('#v' + v)
      || Array.from(els.text.querySelectorAll('.bible-verse[data-ve]')).find(e => +e.id.slice(1) < v && v <= +e.dataset.ve) || null;
  }
  const mainCount = s => s.notes.length + s.kd.length + s.tia.length + s.figs.length + (s.fn.length ? 1 : 0);
  const hasAny = v => { const s = itemsFor(v); return !!s && (mainCount(s) + s.ww.length) > 0; };

  // სამეფოს პრინციპის ჯაჭვი: „იოან. 3:1“ / „3:5“ (იმავე წიგნში)
  function parseRef(str, b) {
    let s = String(str).trim().replace(/[–—]/g, '-');
    const m = /^((?:[1-3]\s?)?[ა-ჰ]+\.?(?:\s?[ა-ჰ]\.)?)\s*(?=\d)/.exec(s);
    if (m) {
      const k = m[1].replace(/[\s.]/g, '');
      if (!ABBR.has(k)) return null;
      b = ABBR.get(k);
      s = s.slice(m[0].length);
    }
    const r = /^(\d{1,3})(?::(\d{1,3}))?/.exec(s);
    if (!r) return null;
    return r[2] ? { b, c: +r[1], v: +r[2] } : ([31, 49, 50, 51, 64].includes(b) ? { b, c: 1, v: +r[1] } : { b, c: +r[1], v: 0 });
  }

  /* ===== მდგომარეობა ===== */
  const cur = { book: 0, chapter: 0, ch: null };
  let open = false, verse = null, tab = 'notes';
  // ბოქსის რეჟიმი: 'verse' — მუხლის განმარტება; 'book' — წიგნის შესავალი; 'library' — რუკები და მასალები
  let mode = 'verse';
  const mtab = { book: 'intro', library: 'maps', symphony: 'symphony' };
  let renderTok = 0;
  let pending = null; // ბოქსიდან ბმულით სხვა თავზე გადასვლისას — მუხლი, რომლის განმარტებაც იქ გაიხსნება

  /* ===== ტექსტის მორთვა: სათაურები და წერტილები ===== */
  function decorate() {
    els.text.querySelectorAll('.bc-heading').forEach(h => h.remove());
    els.text.querySelectorAll('.bc-has').forEach(p => p.classList.remove('bc-has'));
    const ch = cur.ch;
    if (!ch) return;
    const hd = ch.data.headings || {};
    Object.keys(hd).forEach(k => {
      const [c, v] = k.split(':').map(Number);
      if (c !== ch.chapter) return;
      const p = verseEl(v);
      if (!p) return;
      hd[k].split(' / ').forEach(t => {
        const h = document.createElement('h3');
        h.className = 'bc-heading';
        h.textContent = t;
        p.parentNode.insertBefore(h, p);
      });
    });
    ch.order.forEach(v => { const p = verseEl(v); if (p) p.classList.add('bc-has'); });
    // კლავიატურა: განმარტებიან მუხლზე Tab-ით მიდიხარ, Enter / Space ხსნის (იხ. keydown ქვემოთ)
    els.text.querySelectorAll('.bible-verse').forEach(p => {
      if (p.classList.contains('bc-has')) { p.tabIndex = 0; p.setAttribute('aria-description', 'განმარტების სანახავად დააჭირე Enter-ს'); }
      else { p.removeAttribute('tabindex'); p.removeAttribute('aria-description'); }
    });
    markSel();
  }
  function markSel() {
    els.text.querySelectorAll('.bc-sel').forEach(p => p.classList.remove('bc-sel'));
    if (open && mode === 'verse' && verse != null) { const p = els.text.querySelector('#v' + verse); if (p) p.classList.add('bc-sel'); }
  }

  /* ===== ბარათები ===== */
  const SRC = '<p class="bc-src">წყარო: „ბიბლია კომენტარებით“ (NSFLB-ის ქართული გამოცემა, „პარადიგმა“, 2015).</p>';
  function rangeLabel(e) {
    const c = e.c, v = e.v || 1;
    if (e.ce && e.ce !== c) return c + ':' + v + '–' + e.ce + ':' + (e.ve || '');
    if (e.ve && e.ve !== v) return c + ':' + v + '–' + e.ve;
    return c + ':' + v;
  }
  function card(type, ico, e, inner, cls) {
    return '<article class="bc-card' + (cls ? ' ' + cls : '') + '"><header class="bc-card__head"><span class="bc-card__type"><i class="fa-solid ' + ico + '" aria-hidden="true"></i>' + esc(type) + '</span>'
      + (e ? '<span class="bc-range">' + rangeLabel(e) + '</span>' : '') + '</header>' + inner + '</article>';
  }
  /* ===== მითითებები ტექსტში — დაჭერადი („(10:32-34)“, „ეზეკ. 48:35“, „მმ. 16-17“) =====
     დაჭერისას პატარა ფანჯარა ამოდის მუხლის ტექსტით და „გადასვლით“ (თომა, 2026-12-01).
     წიგნის შემოკლება abbreviations.json-იდანაა; შემოკლების გარეშე — წინა მითითების წიგნი
     („(რომ. 4:3; 5:1)“), ფრჩხილის დახურვის შემდეგ ისევ მიმდინარე წიგნი. „მმ. 5“ — იმავე თავის მუხლი.
     „იხ.“ შემოკლება არ არის, ტექსტად რჩება.
     მძიმით ჩამოთვლილი მუხლები („1:1,2“, „11:16,35,40“, „მმ. 22,23“) — თითოეული ცალკე ბმულია იმავე
     თავში; მძიმის შემდეგ ციფრი, რომელსაც წიგნის შემოკლება მოსდევს („3:16, 2 კორ. 5:17“), მუხლი არ არის. */
  const TAIL = '((?:\\s?,\\s?\\d{1,3}(?:\\s?[-–]\\s?\\d{1,3})?(?![\\d:]|\\s?[ა-ჰ]{1,9}\\.))*)';
  const REF_RE = new RegExp('(?:(?<![ა-ჰ0-9])((?:[1-3]\\s?)?(?:[ა-ჰ]\\.\\s?)?[ა-ჰ]{1,9}\\.)\\s?)?(\\d{1,3}):(\\d{1,3})(?:\\s?[-–]\\s?(\\d{1,3})(?::(\\d{1,3}))?)?' + TAIL
    + '|(?<=^|[\\s(])(მმ?\\.\\s?)(\\d{1,3})(?:\\s?[-–]\\s?(\\d{1,3}))?' + TAIL + '|(\\))', 'g');
  const TAIL_ITEM = /(\s?,\s?)(\d{1,3})(?:\s?[-–]\s?(\d{1,3}))?/g;
  function linkRefs(html, book, chap) {
    const btn = (b, c, v, ce, ve, text) => '<button type="button" class="bc-ref" data-ref="' + [b, c, v, ce, ve].join('.') + '">' + text + '</button>';
    // „,2“ / „, 35-37“ → თითო ბმული იმავე წიგნსა და თავში
    const tailLinks = (tail, b, c) => (tail || '').replace(TAIL_ITEM, (t, sep, n, m) => sep + btn(b, c, +n, c, m ? +m : +n, t.slice(sep.length)));
    return String(html).split(/(<[^>]+>)/).map(part => {
      if (part.charAt(0) === '<') return part;
      let last = book;
      return part.replace(REF_RE, (all, bk, c, v, x, y, tail, mm, mv, mve, mtail, close) => {
        if (close) { last = book; return all; }
        if (mm) {
          if (!chap) return all;
          const core = all.slice(mm.length, all.length - (mtail || '').length);
          return mm + btn(book, chap, +mv, chap, mve ? +mve : +mv, core) + tailLinks(mtail, book, chap);
        }
        const core = all.slice(0, all.length - (tail || '').length);
        let pre = '', b = last;
        if (bk) {
          const k = bk.replace(/[\s.]/g, '');
          // წიგნი არ არის („იხ.“, „გამოდგება.“) — ტექსტად რჩება, ჰარი ისე, როგორც დედანშია
          if (ABBR.has(k)) b = ABBR.get(k); else pre = core.slice(0, bk.length) + core.slice(bk.length).match(/^\s?/)[0];
        }
        last = b;
        const ce = y ? +x : +c, ve = y ? +y : x ? +x : +v;
        // სხვა თავში გადასული დიაპაზონი („1:4-2:18“) — ორი ცალკე ბმული: დასაწყისი და დასასრული (თომა)
        const cross = y && /^(.*?\d{1,3}:\d{1,3})(\s?[-–]\s?)(\d{1,3}:\d{1,3})$/.exec(core.slice(pre.length));
        if (cross) return pre + btn(b, +c, +v, +c, +v, cross[1]) + cross[2] + btn(b, ce, ve, ce, ve, cross[3]) + tailLinks(tail, b, ce);
        return pre + btn(b, +c, +v, ce, ve, core.slice(pre.length)) + tailLinks(tail, b, ce);
      });
    }).join('');
  }
  function body(html, chap) {
    html = linkRefs(html, B.state.book, chap || 0);
    const long = html.replace(/<[^>]+>/g, '').length > 1100;
    return '<div class="bc-card__body' + (long ? ' bc-clamp' : '') + '">' + html + '</div>'
      + (long ? '<button type="button" class="bc-more" data-more>სრულად წაკითხვა <i class="fa-solid fa-chevron-down" aria-hidden="true"></i></button>' : '');
  }
  function notesHtml(s) {
    let h = '';
    s.notes.forEach(n => {
      const html = n.lemma ? n.html.replace(/^\s*:\s*/, '') : n.html;
      h += card('განმარტება', 'fa-book-open', n, body('<p>' + (n.lemma ? '<span class="bc-lemma">' + esc(n.lemma.replace(/^[:\s]+/, '')) + '</span>' : '') + html + '</p>', n.c));
    });
    s.kd.forEach(k => {
      const chn = k.chain || {};
      const chip = (str, label) => { const r = parseRef(String(str).split(';')[0], cur.book); return '<button type="button" class="bc-chip"' + (r ? ' data-go="' + r.b + '.' + r.c + '.' + r.v + '"' : ' disabled') + ' title="' + esc(str) + '">' + esc(label) + '</button>'; };
      h += card('სამეფოს პრინციპი', 'fa-dove', k, '<p class="bc-card__title">' + esc(k.title) + '</p>' + (k.theme ? '<p class="bc-card__meta">' + esc(k.theme) + '</p>' : '')
        + body('<p>' + k.html + '</p>', k.c)
        + (chn.prev || chn.next ? '<div class="bc-chips">' + (chn.prev ? chip(chn.prev, '← წინა პრინციპი') : '') + (chn.next ? chip(chn.next, 'შემდეგი პრინციპი →') : '') + '</div>' : ''), 'bc-card--kd');
    });
    s.tia.forEach(t => {
      h += card('ჭეშმარიტება მოქმედებაში', 'fa-hand-holding-heart', t, (t.truth.title ? '<p class="bc-card__title">' + esc(t.truth.title) + '</p>' : '') + body('<p>' + t.action.html + '</p>', t.c), 'bc-card--tia');
    });
    s.figs.forEach(f => {
      h += '<figure class="bc-fig"><button type="button" data-fig="' + esc(f.id) + '"><img loading="lazy" src="' + IMG + f.file + '" alt="' + esc(f.title || 'რუკა / ცხრილი') + '"></button>'
        + '<figcaption>' + esc(f.title || (f.kind === 'chart' ? 'ცხრილი' : 'რუკა')) + '</figcaption>' + figText(f) + '</figure>';
    });
    if (s.fn.length) h += card('სქოლიო', 'fa-circle-info', null, '<div class="bc-card__body">' + s.fn.map(f => '<p>' + esc(f.t) + '</p>').join('') + '</div>');
    return h;
  }
  function wwHtml(w) {
    return card('სიტყვის კონა', 'fa-quote-left', w, '<p class="bc-card__title">' + esc(w.word) + '</p>'
      + '<p class="bc-card__meta">' + [w.translit ? '<i>' + esc(w.translit) + '</i>' : '', w.strong ? 'სტრონგი #' + w.strong + (w.strong2 ? ', #' + w.strong2 : '') : ''].filter(Boolean).join(' · ') + '</p>'
      + body('<p>' + w.html + '</p>', w.c), 'bc-card--ww');
  }

  /* ===== ბოქსის დახატვა ===== */
  function chapterName() {
    const s = B.state;
    return s.book === 19 ? 'ფსალმუნი ' + s.chapter : (s.books[s.book - 1] || '') + ', თავი ' + s.chapter;
  }
  let failed = false; // ამ თავის განმარტებები ვერ ჩაიტვირთა
  const FAIL = '<p class="bc-empty">განმარტებები ვერ ჩაიტვირთა. შეამოწმე ინტერნეტი და სცადე თავიდან.</p>'
    + '<button type="button" class="bc-more" data-retry>სცადე თავიდან</button>';
  function render(resetScroll) {
    if (mode !== 'verse') { renderMaterials(resetScroll); return; }
    renderTok++;
    els.kicker.textContent = 'შესწავლა';
    els.prev.hidden = els.next.hidden = false;
    const v = verse;
    // სხვა თავზე გადასვლის შემდეგ ბოქსი ღიაა, მაგრამ ცარიელი — ახალ მუხლს ელოდება
    const empty = v == null;
    els.quote.hidden = empty;
    els.tabs.hidden = empty;
    if (empty) {
      const ch = cur.ch;
      const n = ch ? ch.order.length : null;
      els.title.textContent = chapterName();
      els.prev.disabled = true;
      els.next.disabled = !n;
      els.pbody.innerHTML = failed ? FAIL : '<div class="bc-pick"><i class="fa-solid fa-book-open" aria-hidden="true"></i><p class="bc-pick__t">აირჩიე მუხლი</p>'
        + '<p class="bc-empty">დააჭირე მუხლს — აქ მისი განმარტება გამოჩნდება.'
        + (n == null ? '' : n ? ' ამ თავში ' + n + ' მუხლს აქვს განმარტება — ისინი ' + markHint() + '.' : ' ამ თავს ცალკე განმარტება არ აქვს.') + '</p></div>';
      if (resetScroll) els.pbody.scrollTop = 0;
      return;
    }
    els.title.textContent = B.verseRef(v);
    els.quote.textContent = B.verseText(v);
    const ch = cur.ch;
    const order = ch ? ch.order : [];
    els.prev.disabled = !order.some(x => x < v);
    els.next.disabled = !order.some(x => x > v);
    if (!ch) {
      els.tabs.innerHTML = '';
      els.pbody.innerHTML = failed ? FAIL : '<p class="bc-empty">განმარტებები იტვირთება…</p>';
      return;
    }
    const s = itemsFor(v);
    const n = mainCount(s), w = s.ww.length;
    els.tabs.innerHTML = [['notes', 'განმარტება', n], ['words', 'სიტყვის კონა', w]].map(([id, label, k]) =>
      '<button type="button" class="bc-tab" role="tab" data-tab="' + id + '" aria-selected="' + (id === tab) + '">' + label + (k ? '<span class="bc-tab__n">' + k + '</span>' : '') + '</button>').join('');
    let h;
    if (tab === 'notes') {
      h = n ? notesHtml(s) + SRC : '<p class="bc-empty">ამ მუხლს ცალკე განმარტება არ აქვს.' + (w ? '' : ' განმარტებიანი მუხლები ' + markHint() + '.') + '</p>'
        + (w ? '<button type="button" class="bc-more" data-tabgo="words">სიტყვის კონა (' + w + ') →</button>' : '');
    } else {
      h = w ? s.ww.map(wwHtml).join('') + SRC
        : '<p class="bc-empty">ამ მუხლს „სიტყვის კონა“ არ აქვს. „სიტყვის კონა“ ბიბლიის მნიშვნელოვანი სიტყვის ებრაულ ან ბერძნულ ფუძეს და მის მნიშვნელობას ხსნის.</p>'
          // სიტყვა ზემოთ, ქვემოთ — სად არის (წიგნი, თავი, მუხლი); „სიტყვა · 1:5“ მუხლის ციტატასავით იკითხებოდა
          + (ch.ww.length ? '<h4>ამ თავის სიტყვის კონა</h4><div class="bc-chips">' + ch.ww.map(x => '<button type="button" class="bc-chip bc-chip--word" data-sel="' + (x.v || 1) + '">'
            + '<b>' + esc(x.word) + '</b><span>' + esc(bookName(B.state.book)) + ' ' + x.c + ':' + (x.v || 1) + '</span></button>').join('') + '</div>' : '');
    }
    els.pbody.innerHTML = h;
    if (resetScroll) els.pbody.scrollTop = 0;
  }

  // ბოქსის ჩვენება (კომპიუტერზე მარჯვნივ, ტელეფონზე ქვემოდან); აბრუნებს, ღია იყო თუ არა
  function showPanel() {
    const was = open;
    open = true;
    els.panel.hidden = false;
    if (WIDE.matches) {
      els.body.classList.add('bc-open');
      document.body.classList.add('bc-has-panel');
      applySavedWidth();
      fitPanel();
    } else if (!was) {
      els.scrim.hidden = false;
      document.documentElement.classList.add('bc-lock');
      void els.panel.offsetWidth;
      els.panel.classList.add('is-open');
      els.scrim.classList.add('is-open');
    }
    return was;
  }
  function syncTools() {
    els.tools.forEach(b => {
      const on = open && mode === b.dataset.mode;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }
  function openPanel(v, keepTab) {
    hideIntro(); // განმარტება იპოვა — მისასალმებელი ბარათი აღარ სჭირდება
    mode = 'verse';
    verse = v;
    if (!keepTab) {
      // სიტყვის კონის ჩანართი რჩება, თუ ახალ მუხლსაც აქვს; სხვა შემთხვევაში — განმარტება
      const s = itemsFor(v);
      if (tab === 'words' && !(s && s.ww.length)) tab = 'notes';
      if (tab === 'notes' && s && !mainCount(s) && s.ww.length) tab = 'words';
    }
    const was = showPanel();
    render(true);
    markSel();
    syncTools();
    if (WIDE.matches) {
      const p = els.text.querySelector('#v' + v);
      if (p) requestAnimationFrame(() => p.scrollIntoView({ block: 'nearest', behavior: was ? 'smooth' : 'instant' }));
    }
  }
  // წიგნის შესავალი / რუკები და მასალები — იმავე ბოქსში
  function openMode(m, t) {
    hideIntro();
    mode = m;
    if (t) mtab[m] = t;
    showPanel();
    render(true);
    markSel();
    syncTools();
  }
  function closePanel() {
    if (!open) return;
    open = false;
    markSel();
    syncTools();
    els.body.classList.remove('bc-open');
    document.body.classList.remove('bc-has-panel');
    els.panel.style.removeProperty('height');
    if (WIDE.matches) { els.panel.hidden = true; return; }
    els.panel.classList.remove('is-open');
    els.scrim.classList.remove('is-open');
    document.documentElement.classList.remove('bc-lock');
    setTimeout(() => { if (!open) { els.panel.hidden = true; els.scrim.hidden = true; } }, 300);
  }

  /* ===== წიგნის შესავალი და მასალები =====
     ზედა ზოლის ორი ღილაკი ბოქსს ამ რეჟიმებში ხსნის. მუხლზე დაჭერა ბოქსს ისევ მუხლის
     განმარტებაზე გადაიყვანს. მასალებიდან ბმულით გადასვლისას ბოქსი ადგილზე რჩება. */
  const MODES = {
    book: { kicker: 'წიგნის შესავალი', tabs: [['intro', 'შესავალი'], ['outline', 'წიგნის გეგმა'], ['tia', 'ჭეშმარიტება მოქმედებაში']] },
    library: { kicker: 'მასალები', tabs: [['maps', 'რუკები და ცხრილები'], ['harmony', 'სახარებათა ჰარმონია']] },
    // სიმფონია ცალკე ღილაკითაა (თომა, 2026-11-30) — ჩანართები არ აქვს, პირდაპირ ძიება
    symphony: { kicker: 'სიმფონია', tabs: [] }
  };
  const SINGLE = new Set([31, 49, 50, 51, 64]);
  const bookName = b => B.state.books[b - 1] || '';
  const chipGo = (r, label, title) => '<button type="button" class="bc-chip"' + (r ? ' data-go="' + r.b + '.' + r.c + '.' + (r.v || 0) + '"' : ' disabled')
    + (title ? ' title="' + esc(title) + '"' : '') + '>' + esc(label) + '</button>';

  function renderMaterials(resetScroll) {
    const M = MODES[mode], t = mtab[mode], tok = ++renderTok, m = mode;
    els.kicker.textContent = M.kicker;
    els.prev.hidden = els.next.hidden = true;
    els.quote.hidden = true;
    els.tabs.hidden = !M.tabs.length;
    els.tabs.innerHTML = M.tabs.map(([id, label]) => '<button type="button" class="bc-tab" role="tab" data-tab="' + id + '" aria-selected="' + (id === t) + '">' + label + '</button>').join('');
    if (m === 'book') els.title.textContent = bookName(B.state.book);
    else if (m === 'symphony') els.title.innerHTML = 'სიტყვებისა და სახელების საძიებელი<small>„ბიბლია კომენტარებით“, 2015</small>';
    else els.title.innerHTML = 'რუკები და მასალები<small>„ბიბლია კომენტარებით“, 2015</small>';
    els.pbody.innerHTML = '<p class="bc-empty">იტვირთება…</p>';
    if (resetScroll) els.pbody.scrollTop = 0;
    (m === 'book' ? bookTab(t) : libraryTab(t)).then(h => {
      if (tok !== renderTok) return;
      els.pbody.innerHTML = h;
      if (resetScroll) els.pbody.scrollTop = 0;
      if (m === 'book' && t === 'outline') {
        const here = Array.from(els.pbody.querySelectorAll('.is-here')).pop();
        if (here) els.pbody.scrollTop = Math.max(0, here.offsetTop - 90);
      }
      if (t === 'symphony') bindSymphony();
    }, () => { if (tok === renderTok) els.pbody.innerHTML = '<p class="bc-empty">მასალა ვერ ჩაიტვირთა. სცადე თავიდან.</p>'; });
  }

  // წიგნის გეგმა: რომელ პუნქტებში ვართ ახლა (მაგ. „III. … › ა. … › 2. …“)
  function spanOf(ref, b) {
    const m = /^(\d{1,3})(?::(\d{1,3}))?(?:\s*[-–]\s*(\d{1,3})(?::(\d{1,3}))?)?/.exec(String(ref || '').trim());
    if (!m) return null;
    const a = +m[1], v = m[2] ? +m[2] : 0, c = m[3] ? +m[3] : 0, d = m[4] ? +m[4] : 0;
    if (SINGLE.has(b) && !m[2]) return [pos(1, a), pos(1, c || a)];
    let e;
    if (d) e = pos(c, d); else if (c) e = v ? pos(a, c) : pos(c, 999); else e = v ? pos(a, v) : pos(a, 999);
    return [pos(a, v || 1), e];
  }
  function outlinePath(data, c, v) {
    const p = pos(c, v);
    const stack = [];
    (data.outline || []).forEach(o => {
      if (!o.c || pos(o.c, o.v || 1) > p) return;
      const sp = spanOf(o.ref, data.book);
      if (sp && sp[1] < p) { stack.length = Math.min(stack.length, o.level); return; }
      stack.length = o.level;
      stack[o.level] = o;
    });
    return stack.filter(Boolean);
  }

  async function bookTab(t) {
    const d = await getBook(B.state.book);
    if (mode === 'book' && d.intro && d.intro.subtitle) els.title.innerHTML = esc(bookName(B.state.book)) + '<small>' + esc(d.intro.subtitle) + '</small>';
    if (t === 'intro') {
      const intro = d.intro || {};
      let h = '';
      if (intro.info && intro.info.length) h += '<dl class="bc-info">' + intro.info.map(i => '<dt>' + esc(i.label) + '</dt><dd>' + esc(i.value) + '</dd>').join('') + '</dl>';
      // მთავარი თემები („ავტორი“, „ფონი და მიზანი“ …) — გამოკვეთილი სათაურით (თომა, 2026-12-01)
      (intro.sections || []).forEach(s => { h += '<section class="bc-sec">' + (s.label ? '<h4 class="bc-sec__title">' + esc(s.label) + '</h4>' : '') + s.html.map(p => '<p>' + linkRefs(p, B.state.book, 0) + '</p>').join('') + '</section>'; });
      return (h || '<p class="bc-empty">შესავალი არ არის.</p>') + SRC;
    }
    if (t === 'outline') {
      if (!d.outline.length) return '<p class="bc-empty">გეგმა არ არის.</p>';
      const here = new Set(outlinePath(d, B.state.chapter, B.state.verse || 1));
      return '<p class="bc-empty">პუნქტზე დაჭერით შესაბამის ადგილზე გადახვალ. ოქროსფრად — სადაც ახლა კითხულობ.</p><ul class="bc-outline">'
        // მთავარი ნაწილი: „I.“, „II.“ … ან დონე 0 („პროლოგი“, „ეპილოგი“); ფრჩხილებში — შენიშვნა („(პირველი გაფრთხილება…)“)
        + d.outline.map(o => '<li class="lv' + o.level + (o.level <= 1 ? (/^\s*\(/.test(o.label) ? ' is-note' : ' is-part') : '') + (here.has(o) ? ' is-here' : '') + '"><button type="button"' + (o.c ? ' data-go="' + d.book + '.' + o.c + '.' + (o.v > 1 ? o.v : 0) + '"' : ' disabled') + '>'
          + '<span>' + esc(o.label) + '</span>' + (o.ref ? '<span class="ref">' + esc(o.ref) + '</span>' : '') + '</button></li>').join('') + '</ul>';
    }
    // ჭეშმარიტება მოქმედებაში
    let src = d, note = '';
    if (!d.tia.length && d.tiaSee) { src = await getBook(d.tiaSee); note = '<p class="bc-empty">' + esc(d.name) + 'ს ცალკე ცხრილი არ აქვს — ქვემოთ სინოპტიკური სახარებების (მათე, მარკოზი, ლუკა) საერთო ცხრილია.</p>'; }
    if (!src.tia.length) return '<p class="bc-empty">ამ წიგნს ეს ცხრილი არ აქვს.</p>';
    return note + src.tia.map(tb => (tb.title ? '<h4>' + esc(tb.title) + '</h4>' : '') + (tb.note ? '<p class="bc-lead">' + tb.note + '</p>' : '')
      + tb.truths.map(tr => '<div class="bc-truth"><h5>' + esc(tr.title || '') + '</h5><p>' + tr.html + '</p>'
        + tr.actions.map(a => '<div class="bc-action"><div>' + (a.ref ? chipGo(parseRef(a.ref, src.book), a.ref) : '') + '</div><div>' + a.html + '</div></div>').join('')
        + '</div>').join('')).join('') + SRC;
  }

  async function libraryTab(t) {
    if (t === 'maps') {
      const figs = (await getJSON('figures')).figures;
      const tile = f => '<button type="button" class="bc-tile" data-fig="' + esc(f.id) + '"><img loading="lazy" src="' + IMG + f.file + '" alt=""><span>'
        + esc(f.title || (f.kind === 'chart' ? 'ცხრილი' : 'რუკა')) + (f.book ? '<small>' + esc(bookName(f.book)) + (f.c ? ' ' + f.c + ':' + f.v : '') + '</small>' : '') + '</span></button>';
      const here = figs.filter(f => f.book === B.state.book && f.kind !== 'map');
      return (here.length ? '<h4>ამ წიგნში · ' + esc(bookName(B.state.book)) + '</h4><div class="bc-grid">' + here.map(tile).join('') + '</div>' : '')
        + '<h4>ფერადი რუკები</h4><div class="bc-grid">' + figs.filter(f => f.kind === 'map').map(tile).join('') + '</div>'
        + '<h4>ყველა რუკა და ცხრილი</h4><div class="bc-grid">' + figs.filter(f => f.kind !== 'map' && f.book !== B.state.book).map(tile).join('') + '</div>' + SRC;
    }
    if (t === 'harmony') {
      const hm = await getJSON('harmony');
      const G = { mt: [40, 'მათ.'], mk: [41, 'მარკ.'], lk: [42, 'ლუკ.'], jn: [43, 'იოან.'] };
      return '<p class="bc-lead">იესოს ცხოვრების მოვლენები ქრონოლოგიურად — ოთხივე სახარების შესაბამისი ადგილებით. მითითებაზე დაჭერით ტექსტზე გადახვალ.</p><div class="bc-harm">'
        + hm.sections.map((s, i) => '<details' + (i === 0 ? ' open' : '') + '><summary>' + esc(s.title || '') + (s.date ? '<small>' + esc(s.date) + '</small>' : '') + '</summary>'
          + s.events.map(e => '<div class="bc-ev"><span class="bc-ev__n">' + (e.n || '') + '</span><span class="bc-ev__t">' + e.html + '</span>'
            + ((e.date || e.place) ? '<span class="bc-ev__meta">' + esc([e.date, e.place].filter(Boolean).join(' · ')) + '</span>' : '')
            + '<div class="bc-chips">' + Object.keys(G).filter(k => e.refs[k]).map(k => chipGo(parseRef(e.refs[k].replace(/[{}]/g, '').split(/[;,]/)[0], G[k][0]), G[k][1] + ' ' + e.refs[k])).join('') + '</div></div>').join('')
          + '</details>').join('') + '</div>';
    }
    const sym = await getJSON('sym');
    return '<div class="bc-search"><label><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><span class="visually-hidden">სიმფონიაში ძიება</span>'
      + '<input id="bcSymInput" type="search" placeholder="მოძებნე სიტყვა ან სახელი" autocomplete="off"></label>'
      + '<p class="bc-search__hint">მაგ.: <button type="button" data-sym="სიყვარული">სიყვარული</button>, <button type="button" data-sym="რწმენა">რწმენა</button>, <button type="button" data-sym="დავითი">დავითი</button> · ' + sym.count + ' სიტყვა</p></div>'
      + '<div id="bcSymOut"></div>';
  }
  // სიმფონიაში ძიება ვორკერზე ხდება — პასუხად მხოლოდ ≤25 შესაბამისი სიტყვა მოდის
  let symQuery = '';
  const symCache = new Map();
  const symSearch = q => {
    if (!symCache.has(q)) {
      const p = fetchJSON('sym?q=' + encodeURIComponent(q));
      symCache.set(q, p);
      p.catch(() => symCache.delete(q));
    }
    return symCache.get(q);
  };
  function bindSymphony() {
    const inp = $('bcSymInput');
    if (!inp) return;
    inp.value = symQuery;
    let timer = 0;
    const show = async () => {
      const q = symQuery;
      const out = $('bcSymOut');
      if (!out) return;
      if (!q) { out.innerHTML = symResults({ entries: [] }, ''); return; }
      try {
        const res = await symSearch(q);
        if (q === symQuery) out.innerHTML = symResults(res, q);
      } catch (e) {
        if (q === symQuery) out.innerHTML = '<p class="bc-empty">ძიება ვერ მოხერხდა — სცადე ცოტა ხანში.</p>';
      }
    };
    // აკრეფისას ყოველ ასოზე არა — პაუზის შემდეგ
    const run = now => { symQuery = inp.value.trim(); clearTimeout(timer); timer = setTimeout(show, now ? 0 : 250); };
    inp.addEventListener('input', () => run(false));
    els.pbody.querySelectorAll('[data-sym]').forEach(b => b.addEventListener('click', () => { inp.value = b.dataset.sym; run(true); }));
    run(true);
    // კომპიუტერზე ძიების ველი მაშინვე მზადაა საწერად (ტელეფონზე კლავიატურა თავისით არ ამოხტეს)
    if (WIDE.matches) inp.focus({ preventScroll: true });
  }
  function symResults(sym, q) {
    if (!q) return '<p class="bc-empty">სიმფონია ბიბლიის სახელებისა და მნიშვნელოვანი სიტყვების საძიებელია: ყოველ სიტყვას მოკლე ახსნა და მუხლების ჩამონათვალი აქვს.</p>';
    const ql = q.toLowerCase();
    const hits = sym.entries.filter(e => e.word.toLowerCase().includes(ql))
      .sort((a, b) => (a.word.toLowerCase().indexOf(ql) - b.word.toLowerCase().indexOf(ql)) || a.word.length - b.word.length).slice(0, 25);
    if (!hits.length) return '<p class="bc-empty">ვერაფერი მოიძებნა.</p>';
    const sc = r => '<button type="button" class="bc-chip"' + (r.invalid ? ' disabled title="ბეჭდური შეცდომა — ასეთი მუხლი არ არის"' : ' data-go="' + r.b + '.' + r.c + '.' + (r.v || 0) + '"') + '>'
      + esc((ABBR_SHORT[r.b] || '') + ' ' + r.c + (r.v !== undefined ? ':' + r.v : '')) + '</button>';
    return hits.map(e => '<div class="bc-sym"><h5>' + esc(e.word) + '</h5>' + e.senses.map((s, si) => {
      const rows = [];
      s.items.slice(0, 40).forEach(it => {
        const chips = (it.parsed || []).slice(0, 6).map(sc).join('');
        if (it.text || !rows.length || rows[rows.length - 1].text) rows.push({ text: it.text, chips }); else rows[rows.length - 1].chips += chips;
      });
      return (si && s.other ? '<p class="bc-sym__other">— სხვა ' + esc(e.word) + '</p>' : '')
        + rows.map(r => '<div class="bc-sym__item">' + (r.text ? '<span>' + esc(r.text) + '</span>' : '') + r.chips + '</div>').join('')
        + (s.items.length > 40 ? '<p class="bc-sym__other">+ კიდევ ' + (s.items.length - 40) + '</p>' : '');
    }).join('') + '</div>').join('');
  }

  /* ===== პირველად შემოსულისთვის: „ბიბლია განმარტებებით“ ბარათი =====
     ტექსტის თავში ჩანს, სანამ „გასაგებიას“ არ დააჭერს ან თავად არ გახსნის განმარტებას /
     მასალებს — შემდეგ ბრაუზერი იმახსოვრებს და აღარ ჩანს. „მაჩვენე“ თავის პირველ
     განმარტებიან მუხლს ხსნის. */
  const INTRO_KEY = 'efck-bible-intro-seen';
  const intro = $('bcIntro');
  function hideIntro() {
    try { localStorage.setItem(INTRO_KEY, '1'); } catch (e) { /* პირადი რეჟიმი */ }
    if (!intro || intro.hidden) return;
    intro.hidden = true;
    fitPanel();
  }
  function syncIntro() {
    // „მაჩვენე“ მხოლოდ მაშინ, როცა ამ თავს განმარტებიანი მუხლი აქვს
    if (intro) intro.querySelector('[data-intro="show"]').hidden = !!(cur.ch && !cur.ch.order.length);
  }
  if (intro) {
    let seen = false;
    try { seen = localStorage.getItem(INTRO_KEY) === '1'; } catch (e) { /* ignore */ }
    intro.hidden = seen;
    intro.addEventListener('click', e => {
      const t = e.target.closest('[data-intro]');
      if (!t) return;
      const v = t.dataset.intro === 'show' && cur.ch && cur.ch.order[0];
      hideIntro();
      if (v) openPanel(v);
    });
  }

  /* ===== ბოქსის სიგანე (კომპიუტერი) =====
     მარცხენა კიდის სახელურის გადათრევით ბოქსი ფართოვდება ან ვიწროვდება, ბიბლია კი —
     პირიქით. ისრები ← → სახელურზე იგივეს აკეთებს, ორჯერ დაჭერა საწყის ზომას აბრუნებს.
     ზომა ბრაუზერში ინახება; პატარა ეკრანზე ზღვრებში ექცევა, შენახული კი არ იცვლება. */
  const W_KEY = 'efck-bible-bc-w';
  const MIN_W = 320;      // ბოქსი ამაზე ვიწრო არ ხდება
  const MIN_TEXT = 560;   // ბიბლიას ამდენი სიგანე ყოველთვის რჩება
  const KEY_STEP = 32;
  function savedWidth() { try { return Number(localStorage.getItem(W_KEY)) || null; } catch (e) { return null; } }
  function limits() {
    const bw = els.body.getBoundingClientRect().width;
    return { min: MIN_W, max: Math.max(MIN_W, Math.min(bw - MIN_TEXT, Math.round(bw * 0.66))) };
  }
  function panelWidth() { return Math.round(els.panel.getBoundingClientRect().width); }
  function setWidth(w, save) {
    if (w == null) {
      els.body.style.removeProperty('--bc-w');
      if (save) { try { localStorage.removeItem(W_KEY); } catch (e) { /* ignore */ } }
    } else {
      const L = limits();
      w = Math.round(Math.min(Math.max(w, L.min), L.max));
      els.body.style.setProperty('--bc-w', w + 'px');
      if (save) { try { localStorage.setItem(W_KEY, String(w)); } catch (e) { /* ignore */ } }
    }
    syncAria();
  }
  function syncAria() {
    const L = limits();
    els.resize.setAttribute('aria-valuemin', L.min);
    els.resize.setAttribute('aria-valuemax', L.max);
    els.resize.setAttribute('aria-valuenow', panelWidth());
  }
  function applySavedWidth() {
    const w = savedWidth();
    if (w) setWidth(w, false); else syncAria();
  }
  els.resize.addEventListener('pointerdown', e => {
    if (e.button !== 0 || !WIDE.matches) return;
    e.preventDefault();
    const right = els.body.getBoundingClientRect().right;
    let x = e.clientX, raf = 0;
    els.resize.setPointerCapture(e.pointerId);
    els.resize.classList.add('is-drag');
    document.body.classList.add('bc-resizing');
    const move = ev => {
      x = ev.clientX;
      if (!raf) raf = requestAnimationFrame(() => { raf = 0; setWidth(right - x, false); });
    };
    const up = () => {
      cancelAnimationFrame(raf);
      setWidth(right - x, true);
      els.resize.classList.remove('is-drag');
      document.body.classList.remove('bc-resizing');
      els.resize.removeEventListener('pointermove', move);
      els.resize.removeEventListener('pointerup', up);
      els.resize.removeEventListener('pointercancel', up);
    };
    els.resize.addEventListener('pointermove', move);
    els.resize.addEventListener('pointerup', up);
    els.resize.addEventListener('pointercancel', up);
  });
  els.resize.addEventListener('dblclick', () => setWidth(null, true));
  els.resize.addEventListener('keydown', e => {
    // ისრები აქ სიგანეს ცვლის — თავს არ ფურცლავს (bible.js-ის ← → document-ზეა)
    const d = { ArrowLeft: KEY_STEP, ArrowRight: -KEY_STEP }[e.key];
    if (d) { e.preventDefault(); e.stopPropagation(); setWidth(panelWidth() + d, true); }
    else if (e.key === 'Home' || e.key === 'End') { e.preventDefault(); e.stopPropagation(); const L = limits(); setWidth(e.key === 'Home' ? L.max : L.min, true); }
    else if (e.key === 'Enter') { e.preventDefault(); setWidth(null, true); }
  });
  // ფანჯრის ზომის ცვლილებისას შენახული სიგანე ახალ ზღვრებში ექცევა
  let resizeT = 0;
  window.addEventListener('resize', () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => { if (open && WIDE.matches) applySavedWidth(); }, 120);
    fitPanel();
  });

  /* ===== ბოქსის სიმაღლე (კომპიუტერი) =====
     ბოქსი ჰედერის ქვეშ მიეკვრება (sticky), მაგრამ სანამ გვერდს ჩამოსქროლავ, ის ბანერისა და
     ზედა ზოლის ქვემოთ იწყება — ეკრანის სიმაღლის ბოქსის ბოლო მაშინ ეკრანს გარეთ რჩებოდა და
     ბოლო ბარათები არ ჩანდა. ახლა სიმაღლე ყოველთვის ხილულ ნაწილს ერგება: ზედა კიდიდან
     ეკრანის ბოლომდე. */
  let fitRaf = 0;
  function fitPanel() {
    if (fitRaf) return;
    fitRaf = requestAnimationFrame(() => {
      fitRaf = 0;
      if (!open || !WIDE.matches) { els.panel.style.removeProperty('height'); return; }
      const stick = parseFloat(getComputedStyle(els.panel).top) || 0;   // 86px — ჰედერის ქვეშ
      const top = Math.max(els.panel.getBoundingClientRect().top, stick);
      els.panel.style.height = Math.max(280, Math.round(window.innerHeight - top)) + 'px';
    });
  }
  window.addEventListener('scroll', fitPanel, { passive: true });

  /* ===== მხოლოდ 2015-ის თარგმანი =====
     განმარტებები ეკლესიის ბეჭდურ ბიბლიას (2015) მისდევს. 2013/2001-ში holybible-ზე ნუმერაცია
     სხვაა (ფსალმუნებში სათაური 1-ლი მუხლია) — იქ განმარტებები, სათაურები, ზედა ზოლის ღილაკები
     და მისასალმებელი ბარათი არ ჩანს, მკითხველი ცოცხალი საიტისას ემსგავსება (თომა, 2026-12-01). */
  const enabled = () => !!(B.state.version && B.state.version.id === '2015');
  const syncEnabled = () => document.body.classList.toggle('bc-off', !enabled());
  syncEnabled();

  /* ===== თავის ჩატვირთვა ===== */
  // განმარტებები ვერ ჩაიტვირთა — ღილაკით, მუხლზე დაჭერით ან ინტერნეტის დაბრუნებისას თავიდან ვცდით
  function retryChapter() {
    if (!failed || !enabled()) return;
    if (verse != null) pending = null; // მას შემდეგ მუხლი უკვე აირჩიეს
    onChapter({ book: cur.book, chapter: cur.chapter });
    if (open && mode === 'verse') render(false);
  }
  window.addEventListener('online', retryChapter);
  async function onChapter(d) {
    syncEnabled();
    if (!enabled()) {
      cur.book = d.book; cur.chapter = d.chapter; cur.ch = null; verse = null; pending = null;
      if (open) closePanel();
      decorate(); // ძველი სათაურები და წერტილები ქრება
      return;
    }
    const same = d.book === cur.book && d.chapter === cur.chapter;
    cur.book = d.book; cur.chapter = d.chapter;
    failed = false;
    if (!same) {
      // ბოქსი ღია რჩება: ძველი თავის განმარტება ქრება, ბოქსი ახალ მუხლზე დაჭერას ელოდება.
      // წიგნის შესავალი ახალ წიგნს/თავს აჩვენებს; რუკები და მასალები ადგილზე რჩება.
      cur.ch = null;
      verse = null;
      if (open && mode === 'verse') { markSel(); render(true); }
      if (open && mode === 'book') render(true);
    }
    try {
      const [data, figs] = await Promise.all([getChapter(d.book, d.chapter), getJSON('figures').catch(() => ({ figures: [] })), abbrReady]);
      if (d.book !== cur.book || d.chapter !== cur.chapter) return;
      cur.ch = buildChapter(data, figs.figures, d.chapter);
    } catch (e) {
      if (d.book !== cur.book || d.chapter !== cur.chapter || cur.ch) return;
      failed = true;
      if (open && mode === 'verse') render(false);
      return;
    }
    decorate();
    syncIntro();
    if (!open) return;
    const want = pending;
    pending = null;
    if (mode !== 'verse') return;
    const wantEl = want && verseEl(want);
    if (wantEl) openPanel(+wantEl.id.slice(1));
    else render(false); // თარგმანი შეიცვალა — ბოქსი ახალ ტექსტს აჩვენებს; ახალ თავზე — მუხლების რაოდენობას
  }

  // bible.js თავს მანამ არ ხატავს, სანამ ეს არ მზადდება (≤1.5 წმ) — სათაურები ტექსტთან ერთად
  // ჩნდება და ტექსტი აღარ ხტება. მზა მონაცემით onChapter-ის await-ები იმავე კადრში სრულდება.
  const chapterReady = (v, b, c) => Promise.all([getChapter(b, c), getJSON('figures'), abbrReady]);
  B.prepare = (v, b, c) => (v && v.id === '2015' ? chapterReady(v, b, c) : null);
  // შემდეგი თავის მასალა წინასწარ (bible.js, ტექსტის ჩატვირთვიდან ცოტა ხანში)
  B.prefetch = (v, b, c) => { if (v && v.id === '2015') chapterReady(v, b, c).catch(() => {}); };
  // გვერდის პირველ ჩატვირთვაზე bible.js თავის ტექსტს ამ ფაილამდე ითხოვს — მისი მასალაც ახლავე
  // დავიწყოთ, ტექსტის პარალელურად (bible.js-ის load() მერე იმავე მოთხოვნას ელოდება)
  B.prefetch(B.state.version, B.state.book, B.state.chapter);

  /* ===== მოვლენები ===== */
  root.addEventListener('bible:rendered', e => { onChapter(e.detail); fitPanel(); });
  els.text.addEventListener('click', e => {
    if (!enabled()) return;                                 // 2013/2001 — განმარტებები არ არის
    if (els.copySheet && !els.copySheet.hidden) return;   // კოპირების მენიუ ღიაა
    const s = window.getSelection && window.getSelection();
    if (s && !s.isCollapsed && els.text.contains(s.anchorNode)) return; // ტექსტს ნიშნავს
    const p = e.target.closest('.bible-verse');
    if (!p) return;
    const v = Number(p.id.slice(1));
    if (open && mode === 'verse' && v === verse) { closePanel(); return; }
    // დახურული ბოქსი მხოლოდ იმ მუხლზე იხსნება, რომელსაც განმარტება აქვს
    if (!open && !hasAny(v)) { retryChapter(); return; }
    openPanel(v);
    retryChapter();
  });
  els.text.addEventListener('keydown', e => {
    if (e.key !== 'Enter' && e.key !== ' ') return;
    const p = e.target.closest('.bible-verse');
    if (!p || p !== e.target || !enabled()) return;
    e.preventDefault();
    const v = Number(p.id.slice(1));
    if (open && mode === 'verse' && v === verse) closePanel(); else if (open || hasAny(v)) openPanel(v);
  });
  els.close.addEventListener('click', closePanel);
  els.scrim.addEventListener('click', closePanel);
  els.prev.addEventListener('click', () => { const v = cur.ch.order.filter(x => x < verse).pop(); if (v) openPanel(v); });
  els.next.addEventListener('click', () => { const v = cur.ch.order.find(x => x > verse); if (v) openPanel(v); });
  els.tabs.addEventListener('click', e => {
    const t = e.target.closest('[data-tab]');
    if (!t) return;
    if (mode === 'verse') tab = t.dataset.tab; else mtab[mode] = t.dataset.tab;
    render(true);
  });
  // ზედა ზოლის ღილაკები: იმავე ღილაკზე მეორედ დაჭერა ბოქსს ხურავს
  els.tools.forEach(b => b.addEventListener('click', () => {
    if (open && mode === b.dataset.mode) closePanel(); else openMode(b.dataset.mode);
  }));
  /* ===== მითითების ფანჯარა: მუხლის ტექსტი + „გადასვლა“ ===== */
  let pop = null, popFor = null;
  function closePop() {
    if (pop) pop.remove();
    if (popFor) { popFor.setAttribute('aria-expanded', 'false'); }
    pop = null; popFor = null;
  }
  async function openPop(link) {
    if (popFor === link) { closePop(); return; }
    closePop();
    const [b, c, v, ce, ve] = link.dataset.ref.split('.').map(Number);
    const last = ce === c ? ve : 999;
    const ref = bookName(b) + ' ' + c + ':' + v + (ce !== c ? '–' + ce + ':' + ve : ve !== v ? '–' + ve : '');
    pop = document.createElement('div');
    pop.className = 'bc-pop';
    pop.setAttribute('role', 'dialog');
    pop.setAttribute('aria-label', ref);
    pop.innerHTML = '<div class="bc-pop__head"><strong>' + esc(ref) + '</strong>'
      + '<button type="button" class="bc-iconbtn bc-pop__close" data-popclose aria-label="დახურვა"><i class="fa-solid fa-xmark" aria-hidden="true"></i></button></div>'
      + '<div class="bc-pop__text"><p class="bc-empty">იტვირთება…</p></div>'
      + '<button type="button" class="bc-pop__go" data-go="' + b + '.' + c + '.' + v + '">გადასვლა <i class="fa-solid fa-arrow-right" aria-hidden="true"></i></button>';
    // ფანჯარა მითითების ქვემოთ, ბოქსის შიგთავსში (ერთად იფურცლება)
    let y = 0;
    for (let el = link; el && el !== els.pbody; el = el.offsetParent) y += el.offsetTop;
    pop.style.top = (y + link.offsetHeight + 6) + 'px';
    els.pbody.appendChild(pop);
    popFor = link;
    link.setAttribute('aria-expanded', 'true');
    const mine = pop;
    let html;
    try {
      const d = await B.fetchChapter(B.state.version, b, c);
      const vs = d.verses.filter(x => x.text && x.n >= v && x.n <= last);
      const MAX = 8;
      html = vs.length
        ? vs.slice(0, MAX).map(x => '<p><span class="bc-pop__n">' + x.n + '</span>' + esc(x.text) + '</p>').join('') + (vs.length > MAX ? '<p class="bc-empty">…</p>' : '')
        : '<p class="bc-empty">ეს მუხლი ვერ ვიპოვე.</p>';
    } catch (err) { html = '<p class="bc-empty">ტექსტი ვერ ჩაიტვირთა — „გადასვლით“ ნახავ.</p>'; }
    if (pop !== mine) return;
    pop.querySelector('.bc-pop__text').innerHTML = html;
    // ბოქსის ქვედა კიდეს არ გასცდეს: საჭიროებისას ჩამოვფურცლავთ — მაგრამ მხოლოდ იქამდე, სანამ
    // ფანჯრის სათაური ზედა კიდესთან მივა. დიდ შრიფტზე ფანჯარა ბოქსზე მაღალია და უამისოდ
    // პირდაპირ ბოლო მუხლზე ხტებოდა (თომა, 2026-12-22).
    const pr = pop.getBoundingClientRect(), br = els.pbody.getBoundingClientRect();
    const by = Math.min(pr.bottom - br.bottom + 12, pr.top - br.top - 8);
    // „A+“ ბოქსს zoom-ით ადიდებს: rect ეკრანის პიქსელებშია, scrollTop — ბოქსისაში
    const zoom = br.height / els.pbody.offsetHeight || 1;
    if (pr.bottom > br.bottom && by > 0) els.pbody.scrollTop += by / zoom;
  }
  document.addEventListener('click', e => { if (pop && !e.target.closest('.bc-pop, .bc-ref')) closePop(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && pop) { e.stopImmediatePropagation(); const f = popFor; closePop(); if (f) f.focus(); } }, true);

  els.pbody.addEventListener('click', e => {
    const r = e.target.closest('[data-ref]');
    if (r) { openPop(r); return; }
    if (e.target.closest('[data-retry]')) { retryChapter(); return; }
    if (e.target.closest('[data-popclose]')) { const f = popFor; closePop(); if (f) f.focus(); return; }
    const t = e.target.closest('[data-go],[data-sel],[data-fig],[data-more],[data-tabgo]');
    if (!t) return;
    if (pop && t.closest('.bc-pop')) closePop();
    if (t.dataset.go) {
      const [b, c, v] = t.dataset.go.split('.').map(Number);
      // კომპიუტერზე ბოქსი ღია რჩება: მუხლის რეჟიმში იქ მისული მუხლის განმარტებას აჩვენებს,
      // მასალებში (გეგმა, ჰარმონია, სიმფონია…) ადგილზე რჩება. ტელეფონზე იხურება, რომ ტექსტი გამოჩნდეს.
      if (!WIDE.matches) closePanel(); else if (mode === 'verse') pending = v || null;
      location.hash = 'v=' + (B.state.version ? B.state.version.id : '2015') + '&p=' + b + '.' + c + (v ? '.' + v : '');
    } else if (t.dataset.sel) { tab = 'words'; openPanel(Number(t.dataset.sel), true); }
    else if (t.dataset.fig) openFig(t.dataset.fig);
    else if (t.hasAttribute('data-more')) { const b = t.previousElementSibling; if (b) b.classList.remove('bc-clamp'); t.remove(); }
    else if (t.dataset.tabgo) { tab = t.dataset.tabgo; render(true); }
  });
  async function openFig(id) {
    const f = (await getJSON('figures')).figures.find(x => x.id === id);
    if (!f) return;
    els.lbImg.src = IMG + f.file;
    els.lbCap.innerHTML = '<span>' + esc((f.title || (f.kind === 'chart' ? 'ცხრილი' : 'რუკა')) + (f.book ? ' — ' + bookName(f.book) + (f.c ? ' ' + f.c + ':' + f.v : '') : '')) + '</span>' + figText(f);
    els.lightbox.classList.toggle('has-text', !!(f.caption && f.caption.length));
    els.lightbox.hidden = false;
    els.lightbox.scrollTop = 0;
  }
  // ფიგურის ბეჭდური წარწერა (ახსნა სათაურის ქვეშ) — html აბზაცები figures.json-იდან
  function figText(f) {
    return f.caption && f.caption.length ? '<div class="bc-fig__text">' + f.caption.map(p => '<p>' + p + '</p>').join('') + '</div>' : '';
  }
  function closeFig() { els.lightbox.hidden = true; els.lbImg.removeAttribute('src'); }
  els.lightbox.addEventListener('click', e => { if (e.target === els.lightbox || e.target.closest('[data-close]')) closeFig(); });
  document.addEventListener('keydown', e => {
    if (e.key !== 'Escape' || e.defaultPrevented) return; // ამრჩევი ან მენიუ უკვე დაიხურა (bible.js)
    if (!els.lightbox.hidden) closeFig();
    else if (els.copySheet && !els.copySheet.hidden) return;
    else closePanel();
  });
  // კომპიუტერიდან ტელეფონის ზომაზე (ან პირიქით) გადასვლისას ბოქსი იხურება — თავისით არ ამოხტეს
  const onWide = () => {
    if (!open) return;
    open = true; // closePanel ახალ ზომაზე სწორად რომ მოიქცეს
    els.body.classList.remove('bc-open');
    document.body.classList.remove('bc-has-panel');
    els.panel.classList.remove('is-open'); els.scrim.classList.remove('is-open');
    els.panel.hidden = true; els.scrim.hidden = true;
    document.documentElement.classList.remove('bc-lock');
    open = false;
    markSel();
    syncTools();
  };
  if (WIDE.addEventListener) WIDE.addEventListener('change', onWide); else if (WIDE.addListener) WIDE.addListener(onWide);

  getJSON('figures').catch(() => {});
})();
