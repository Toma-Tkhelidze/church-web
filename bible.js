/**
 * ბიბლიის მკითხველი — სამივე თარგმანი (2015, 2013, 2001; © საქართველოს სახარების
 * რწმენის ეკლესია) საიტზევეა შენახული (data/bible/<თარგმანი>, fetchLocal) და ჩვენს
 * გვერდზე, ჩვენი დიზაინით იკითხება. ტექსტი თავდაპირველად holybible.ge-დან ჩამოიწერა
 * (2026-12-01); holybible.ge ახლა მხოლოდ სათადარიგოა (fetchRemote).
 *
 * service.php-ის ენა: w = წიგნის ნომერი + 3 (სიის პირველი სამი ელემენტი
 * სათაურებია: „ბიბლია", „ძველი აღთქმა", „ახალი აღთქმა"), t = თავი,
 * mv = თარგმანის სახელი ისე, როგორც მათ საიტზე წერია. პასუხში
 * bibleData — მუხლები, tavi[0].cc — ამ წიგნის თავების რაოდენობა.
 *
 * ერთი მოთხოვნა თავზე; წამოღებული თავი მეორედ აღარ იტვირთება.
 */
(function () {
  'use strict';

  const API = 'https://holybible.ge/service.php';
  const POS_KEY = 'efck-bible-pos';
  const FONT_KEY = 'efck-bible-font';
  // ტელეფონსა და პლანშეტზე ასოები დიდია (ნაგულისხმევად 22px) — ზომა ცალკე ინახება,
  // რომ კომპიუტერზე არჩეული ზომა ტელეფონზე არ გადმოვიდეს და პირიქით.
  const FONT_KEY_M = 'efck-bible-font-m';
  const THEME_KEY = 'efck-bible-theme';
  // 1000px-დან — კომპიუტერის სახე (ზედა ზოლი, განმარტების ბოქსი მარჯვნივ);
  // ნაკლებზე — ტელეფონისა და პლანშეტის მუქი ზოლი, ამრჩევი და გასმა.
  const WIDE_MQ = window.matchMedia('(min-width: 1000px)');
  const REDUCED_MOTION = window.matchMedia('(prefers-reduced-motion: reduce)');
  const BOOK_OFFSET = 3;
  const FETCH_TIMEOUT = 10000;
  const SITE = 'https://holybible.ge';
  const NT_START = 40;

  // სახელები ზუსტად ისეა, როგორც holybible.ge-ს ბაზაშია — ტირეებიც კი.
  // მხოლოდ სამი თარგმანი: 2015, 2013, 2001 (თომა, 2026-11-27). საპატრიარქო,
  // მცხეთური, 1985-ის ახალი აღთქმა და ადიშის ოთხთავი მოხსნილია; ძველ
  // ბმულში (#v=patr …) ან შენახულ არჩევანში ისინი 2015-ზე გადადის.
  // „ახალი ქვეყნიერების თარგმანი" (იეჰოვას მოწმეების გამოცემა) განზრახ არ არის.
  // code — მოკლე წარწერა ტელეფონის ზედა ზოლში
  const VERSIONS = [
    { id: '2015', code: '2015', name: 'ახალი გადამუშავებული გამოცემა 2015', short: 'გადამუშავებული 2015', credit: 'ახალი გადამუშავებული გამოცემა 2015' },
    { id: 'sbs2013', code: '2013', name: 'სბს–2013', short: 'ბიბლიური საზოგადოება 2013', credit: 'ბიბლიური საზოგადოება 2013' },
    { id: 'sbs2001', code: '2001', name: 'სბს–სტოკჰოლმი 2001', short: 'სტოკჰოლმი 2001', credit: 'სტოკჰოლმი 2001' }
  ];

  const root = document.getElementById('bibleReader');
  if (!root) return;

  const els = {
    version: root.querySelector('#bibleVersion'),
    book: root.querySelector('#bibleBook'),
    chapter: root.querySelector('#bibleChapter'),
    verse: root.querySelector('#bibleVerse'),
    prev: root.querySelector('#biblePrev'),
    next: root.querySelector('#bibleNext'),
    prevBottom: root.querySelector('#biblePrevBottom'),
    nextBottom: root.querySelector('#bibleNextBottom'),
    title: root.querySelector('#bibleTitle'),
    source: root.querySelector('#bibleSource'),
    text: root.querySelector('#bibleText'),
    status: root.querySelector('#bibleStatus'),
    fontDown: root.querySelector('#bibleFontDown'),
    fontUp: root.querySelector('#bibleFontUp'),
    bookView: root.querySelector('#bibleBookView'),
    section: document.getElementById('bibleSection'),
    themes: Array.prototype.slice.call(root.querySelectorAll('.bible-theme')),
    fontSteps: Array.prototype.slice.call(root.querySelectorAll('[data-font-step]')),
    fontSize: root.querySelector('#bibleFontSize'),
    // ტელეფონის ზედა ზოლი და ამრჩევი
    mbar: root.querySelector('#bibleMbar'),
    mVersion: root.querySelector('#bibleMVersion'),
    mRef: root.querySelector('#bibleMRef'),
    mBook: root.querySelector('#bibleMBook'),
    mCv: root.querySelector('#bibleMCv'),
    mMore: root.querySelector('#bibleMMore'),
    versionPop: root.querySelector('#bibleVersionPop'),
    settingsPop: root.querySelector('#bibleSettingsPop'),
    picker: document.getElementById('biblePicker'),
    pickerBody: document.getElementById('biblePickerBody'),
    pickerBack: document.getElementById('biblePickerBack'),
    pickerGo: document.getElementById('biblePickerGo'),
    pickerColon: document.getElementById('biblePickerColon'),
    pickerCrumbs: Array.prototype.slice.call(document.querySelectorAll('#biblePicker .bible-picker__crumb')),
    pickerDots: Array.prototype.slice.call(document.querySelectorAll('#biblePicker .bible-picker__dot'))
  };

  const memo = new Map();
  const state = { version: VERSIONS[0], books: [], book: 1, chapter: 1, chapters: 1, verse: null };
  let loadSeq = 0;

  // ფსალმუნები: holybible.ge სამივე თარგმანში ბერძნულ (სეპტუაგინტის) ნუმერაციას
  // იყენებს — „უფალი ჩემი მწყემსია“ იქ 22-ე ფსალმუნია. ეკლესიის ბეჭდური ბიბლია და
  // ქადაგებების მითითებები ებრაულ/ინგლისურ ნუმერაციას მისდევს (ფს. 23). საიტი
  // ყველგან ბეჭდურ ნომერს აჩვენებს, holybible-იდან კი შესაბამის ბერძნულ თავ(ებ)ს
  // ვიღებთ. ნაწილი: [ბერძნული თავი, პირველი მუხლი, ბოლო მუხლი, ნომრის წანაცვლება].
  // ცხრილი 2015, 2013 და 2001 თარგმანებზე შემოწმდა ტექსტით (2026-11-29). 143-ე
  // ფსალმუნის პირველი მუხლი holybible-ზე წინა ფსალმუნის (ბერძნ. 141) მე-8 მუხლია.
  const PSALMS = 19;
  function psalmParts(h) {
    const END = 999;
    if (h <= 8 || h >= 148) return [[h, 1, END, 0]];
    if (h === 9) return [[9, 1, 20, 0]];
    if (h === 10) return [[9, 21, END, -20]];
    if (h <= 113) return [[h - 1, 1, END, 0]];
    if (h === 114) return [[113, 1, 8, 0]];
    if (h === 115) return [[113, 9, END, -8]];
    if (h === 116) return [[114, 1, END, 0], [115, 1, END, 9]];
    if (h <= 141) return [[h - 1, 1, END, 0]];
    if (h === 142) return [[141, 1, 7, 0]];
    if (h === 143) return [[141, 8, 8, -7], [142, 1, END, 1]];
    if (h <= 146) return [[h - 1, 1, END, 0]];
    return [[146, 1, END, 0], [147, 1, END, 11]]; // 147
  }

  // ბეჭდური ნუმერაცია სხვა წიგნებშიც: holybible ზოგან თავებს ებრაული წესით ჰყოფს
  // (რიცხვნი 12–13, 1 ნეშტთა 5–6, ქებათა ქება 6–7, 1–2 სამუელი 21–31 და 1) და გამოსვლა
  // 40:38 ლევიანების „40-ე თავში“ უდევს (ამიტომ ითვლიდა ლევიანებს 40 თავს). ეკლესიის
  // ბეჭდური ბიბლია, განმარტებები და ქადაგებების მითითებები ჩვეულებრივ დაყოფას მისდევს.
  // NUMBERING[თარგმანი].remap: „წიგნი.თავი“ → ნაწილები [holybible-ის წიგნი, თავი,
  // პირველი მუხლი, ბოლო მუხლი, ნომრის წანაცვლება]. აეწყო 2026-11-30-ს სამივე თარგმანის
  // ყველა თავის ჩამოტვირთვით და განმარტებებთან შედარებით (holybible-ის ყოველი მუხლი
  // ზუსტად ერთხელ ჩანს). ხელსაწყოები: scratch/bible-mockup-3/tools (gen-map.js).
  const NUMBERING = {"2015":{"remap":{"4.12":[[4,12,1,15,0],[4,13,1,1,15]],"4.13":[[4,13,2,34,-1]],"13.5":[[13,5,1,26,0]],"13.6":[[13,5,27,41,-26],[13,6,1,66,15]],"22.6":[[22,6,1,12,0],[22,7,1,1,12]],"22.7":[[22,7,2,14,-1]],"9.21":[[9,21,1,15,0]],"9.22":[[9,21,16,16,-15],[9,22,1,22,1]],"9.23":[[9,22,23,23,-22],[9,23,1,28,1]],"9.24":[[9,24,1,22,0]],"9.25":[[9,24,23,23,-22],[9,25,1,43,1]],"9.26":[[9,25,44,44,-43],[9,26,1,24,1]],"9.27":[[9,26,25,25,-24],[9,27,1,11,1]],"9.28":[[9,27,12,12,-11],[9,28,1,24,1]],"9.29":[[9,28,25,25,-24],[9,29,1,10,1]],"9.30":[[9,29,11,11,-10],[9,30,1,30,1]],"9.31":[[9,30,31,31,-30],[9,31,1,12,1]],"10.1":[[9,31,13,13,-12],[10,1,1,26,1]],"2.40":[[2,40,1,37,0],[3,40,38,38,0]]},"chapters":{"3":27}},"sbs2013":{"remap":{"4.12":[[4,12,1,15,0],[4,13,1,1,15]],"4.13":[[4,13,2,34,-1]],"13.5":[[13,5,1,26,0]],"13.6":[[13,5,27,41,-26],[13,6,1,66,15]],"22.6":[[22,6,1,12,0],[22,7,1,1,12]],"22.7":[[22,7,2,14,-1]],"9.21":[[9,21,1,15,0]],"9.22":[[9,21,16,16,-15],[9,22,1,22,1]],"9.23":[[9,22,23,23,-22],[9,23,1,28,1]],"9.24":[[9,24,1,22,0]],"9.25":[[9,24,23,23,-22],[9,25,1,43,1]],"9.26":[[9,25,44,44,-43],[9,26,1,24,1]],"9.27":[[9,26,25,25,-24],[9,27,1,11,1]],"9.28":[[9,27,12,12,-11],[9,28,1,24,1]],"9.29":[[9,28,25,25,-24],[9,29,1,10,1]],"9.30":[[9,29,11,11,-10],[9,30,1,30,1]],"9.31":[[9,30,31,31,-30],[9,31,1,12,1]],"10.1":[[9,31,13,13,-12],[10,1,1,26,1]],"2.40":[[2,40,1,37,0],[3,40,38,38,0]]},"chapters":{"3":27}},"sbs2001":{"remap":{"4.12":[[4,12,1,15,0],[4,13,1,1,15]],"4.13":[[4,13,2,34,-1]],"13.5":[[13,5,1,26,0]],"13.6":[[13,5,27,41,-26],[13,6,1,66,15]],"22.6":[[22,6,1,12,0],[22,7,1,1,12]],"22.7":[[22,7,2,14,-1]],"9.21":[[9,21,1,15,0]],"9.22":[[9,21,16,16,-15],[9,22,1,22,1]],"9.23":[[9,22,23,23,-22],[9,23,1,28,1]],"9.24":[[9,24,1,22,0]],"9.25":[[9,24,23,23,-22],[9,25,1,43,1]],"9.26":[[9,25,44,44,-43],[9,26,1,24,1]],"9.27":[[9,26,25,25,-24],[9,27,1,11,1]],"9.28":[[9,27,12,12,-11],[9,28,1,24,1]],"9.29":[[9,28,25,25,-24],[9,29,1,10,1]],"9.30":[[9,29,11,11,-10],[9,30,1,30,1]],"9.31":[[9,30,31,31,-30],[9,31,1,12,1]],"10.1":[[9,31,13,13,-12],[10,1,1,26,1]],"2.40":[[2,40,1,37,0],[3,40,38,38,0]]},"chapters":{"3":27}}};
  // თავების რაოდენობა ბეჭდური ბიბლიით (holybible ლევიანებს 40-ს ამბობს — 27-ია)
  const PRINTED_CHAPTERS = [50, 40, 27, 36, 34, 24, 21, 4, 31, 24, 22, 25, 29, 36, 10, 13, 10, 42, 150, 31, 12, 8, 66, 52, 5, 48, 12, 14, 3, 9, 1, 4, 7, 3, 3, 3, 2, 14, 4, 28, 16, 24, 21, 28, 5, 5, 3, 5, 1, 1, 1, 16, 16, 13, 6, 6, 4, 4, 5, 3, 6, 4, 3, 1, 13, 22];

  // მუხლების რაოდენობა თითო თავში, წიგნების რიგით (data/bible-დან დათვლილი, 2026-12-09).
  // ამრჩევი მუხლების ციფრებს თავის ჩამოტვირთვას აღარ ელოდება. სამივე თარგმანში
  // ერთნაირია, გარდა ეზეკიელის 24-ისა (სბს–2013-ში 26 მუხლი). ტექსტი შეიცვლება — თავიდან დათვალე.
  const VERSE_COUNTS = [
    '31,25,24,26,32,22,24,22,29,32,32,20,18,24,21,16,27,33,38,18,34,24,20,67,34,35,46,22,35,43,55,32,20,31,29,43,36,30,23,23,57,38,34,34,28,34,31,22,33,26',
    '22,25,22,31,23,30,25,32,35,29,10,51,22,31,27,36,16,27,25,26,36,31,33,18,40,37,21,43,46,38,18,35,23,35,35,38,29,31,43,38',
    '17,16,17,35,19,30,38,36,24,20,47,8,59,57,33,34,16,30,37,27,24,33,44,23,55,46,34',
    '54,34,51,49,31,27,89,26,23,36,35,16,33,45,41,50,13,32,22,29,35,41,30,25,18,65,23,31,40,16,54,42,56,29,34,13',
    '46,37,29,49,33,25,26,20,29,22,32,32,18,29,23,22,20,22,21,20,23,30,25,22,19,19,26,68,29,20,30,52,29,12',
    '18,24,17,24,15,27,26,35,27,43,23,24,33,15,63,10,18,28,51,9,45,34,16,33',
    '36,23,31,24,31,40,25,35,57,18,40,15,25,20,20,31,13,31,30,48,25',
    '22,23,18,22',
    '28,36,21,22,12,21,17,22,27,27,15,25,23,52,35,23,58,30,24,42,15,23,29,22,44,25,12,25,11,31,13',
    '27,32,39,12,25,23,29,18,13,19,27,31,39,33,37,23,29,33,43,26,22,51,39,25',
    '53,46,28,34,18,38,51,66,28,29,43,33,34,31,34,34,24,46,21,43,29,53',
    '18,25,27,44,27,33,20,29,37,36,21,21,25,29,38,20,41,37,37,21,26,20,37,20,30',
    '54,55,24,43,26,81,40,40,44,14,47,40,14,17,29,43,27,17,19,8,30,19,32,31,31,32,34,21,30',
    '17,18,17,22,14,42,22,18,31,19,23,16,22,15,19,14,19,34,11,37,20,12,21,27,28,23,9,27,36,27,21,33,25,33,27,23',
    '11,70,13,24,17,22,28,36,15,44',
    '11,20,32,23,19,19,73,18,38,39,36,47,31',
    '22,23,15,17,14,14,10,17,32,3',
    '22,13,26,21,27,30,21,22,35,22,20,25,28,22,35,22,16,21,29,29,34,30,17,25,6,14,23,28,25,31,40,22,33,37,16,33,24,41,30,24,34,17',
    '6,12,8,8,12,10,17,9,20,18,7,8,6,7,5,11,15,50,14,9,13,31,6,10,22,12,14,9,11,12,24,11,22,22,28,12,40,22,13,17,13,11,5,26,17,11,9,14,20,23,19,9,6,7,23,13,11,11,17,12,8,12,11,10,13,20,7,35,36,5,24,20,28,23,10,12,20,72,13,19,16,8,18,12,13,17,7,18,52,17,16,15,5,23,11,13,12,9,9,5,8,28,22,35,45,48,43,13,31,7,10,10,9,8,18,19,2,29,176,7,8,9,4,8,5,6,5,6,8,8,3,18,3,3,21,26,9,8,24,13,10,7,12,15,21,10,20,14,9,6',
    '33,22,35,27,23,35,27,36,18,32,31,28,25,35,33,33,28,24,29,30,31,29,35,34,28,28,27,28,27,33,31',
    '18,26,22,16,20,12,29,17,18,20,10,14',
    '17,17,11,16,16,13,13,14',
    '31,22,26,6,30,13,25,22,21,34,16,6,22,32,9,14,14,7,25,6,17,25,18,23,12,21,13,29,24,33,9,20,24,17,10,22,38,22,8,31,29,25,28,28,25,13,15,22,26,11,23,15,12,17,13,12,21,14,21,22,11,12,19,12,25,24',
    '19,37,25,31,31,30,34,22,26,25,23,17,27,22,21,21,27,23,15,18,14,30,40,10,38,24,22,17,32,24,40,44,26,22,19,32,21,28,18,16,18,22,13,30,5,28,7,47,39,46,64,34',
    '22,22,66,22,22',
    '28,10,27,17,17,14,27,18,11,22,25,28,23,23,8,63,24,32,14,49,32,31,49,27,17,21,36,26,21,26,18,32,33,31,15,38,28,23,29,49,26,20,27,31,25,24,23,35',
    '21,49,30,37,31,28,28,27,27,21,45,13',
    '11,23,5,19,15,11,16,14,17,15,12,14,16,9',
    '20,32,21',
    '15,16,15,13,27,14,17,14,15',
    '21',
    '17,10,10,11',
    '16,13,12,13,15,16,20',
    '15,13,19',
    '17,20,19',
    '18,15,20',
    '15,23',
    '21,13,10,14,11,15,14,23,17,12,17,14,9,21',
    '14,17,18,6',
    '25,23,17,25,48,34,29,34,38,42,30,50,58,36,39,28,27,35,30,34,46,46,39,51,46,75,66,20',
    '45,28,35,41,43,56,37,38,50,52,33,44,37,72,47,20',
    '80,52,38,44,39,49,50,56,62,42,54,59,35,35,32,31,37,43,48,47,38,71,56,53',
    '51,25,36,54,47,71,53,59,41,42,57,50,38,31,27,33,26,40,42,31,25',
    '26,47,26,37,42,15,60,40,43,48,30,25,52,28,41,40,34,28,41,38,40,30,35,27,27,32,44,31',
    '27,26,18,17,20',
    '25,25,22,19,14',
    '21,22,18',
    '10,29,24,21,21',
    '13',
    '14',
    '25',
    '32,29,31,25,21,23,25,39,33,21,36,21,14,23,33,27',
    '31,16,23,21,13,20,40,13,27,33,34,31,13,40,58,24',
    '24,17,18,18,21,18,16,24,15,18,33,21,14',
    '24,21,29,31,26,18',
    '23,22,21,32,33,24',
    '30,30,21,23',
    '29,23,25,18',
    '10,20,13,18,28',
    '12,17,18',
    '20,15,16,16,25,21',
    '18,26,17,22',
    '16,15,15',
    '25',
    '14,18,19,16,14,20,28,13,28,39,40,29,25',
    '20,29,22,11,14,17,17,13,21,11,19,17,18,20,8,21,18,24,21,15,27,21'
  ];
  // გაერთიანებული მუხლები: თარგმანმა ორი მუხლი ერთად თარგმნა, მეორე ცარიელია
  // (სბს–2013, ეზეკ. 24:26 ორივეს ტექსტს შეიცავს). ყველგან „26–27“ იწერება (თომა, 2026-12-09).
  const MERGED_VERSES = { 'sbs2013/26.24': [26, 27] };
  function mergedIn(version, book, chapter) {
    return MERGED_VERSES[version.id + '/' + book + '.' + chapter] || null;
  }
  function verseCount(version, book, chapter) {
    const row = VERSE_COUNTS[book - 1];
    const n = row ? Number(row.split(',')[chapter - 1]) || 0 : 0;
    const m = mergedIn(version, book, chapter);
    return n && m ? n - (m[1] - m[0]) : n;
  }

  // მუხლების ნომრები წარწერებით: ცარიელი მუხლი წინასთან ერთიანდება („26–27“), როგორც renderVerses-ში
  function verseItems(verses) {
    const items = [];
    verses.forEach(function (v) {
      const last = items[items.length - 1];
      if (v.text) items.push({ n: v.n, end: v.n });
      else if (last && last.end === v.n - 1) last.end = v.n;
    });
    return items.map(function (it) {
      return { n: it.n, label: it.end > it.n ? it.n + '–' + it.end : String(it.n) };
    });
  }

  function chapterParts(version, book, chapter) {
    const n = NUMBERING[version.id];
    const m = n && n.remap[book + '.' + chapter];
    if (m) return m;
    if (book === PSALMS) return psalmParts(chapter).map(function (p) { return [PSALMS].concat(p); });
    return [[book, chapter, 1, 999, 0]];
  }

  // სამივე თარგმანი ჩვენთანაა შენახული (data/bible/<თარგმანი>/<წიგნი>/<თავი>.json, ბეჭდური
  // ნუმერაციით; თომა, 2026-12-01: holybible.ge-ზე დამოკიდებული აღარ ვართ). holybible.ge მხოლოდ
  // სათადარიგოა — თუ ჩვენი ფაილი რატომღაც ვერ ჩაიტვირთა.
  const LOCAL_DATA = new URL('data/bible/', (document.currentScript && document.currentScript.src) || location.href).href;
  // წიგნების სახელები (holybible-ის სია, ბეჭდური 1–2 სამუელი / 1–2 მეფეთა) — ადგილობრივი თარგმანისთვის
  const BOOK_NAMES = ['დაბადება', 'გამოსვლა', 'ლევიანნი', 'რიცხვნი', 'მეორე რჯული', 'იესო ნავეს ძე', 'მსაჯული', 'რუთი',
    '1 სამუელი', '2 სამუელი', '1 მეფეთა', '2 მეფეთა', '1 ნეშტთა', '2 ნეშტთა', 'ეზრა', 'ნეემია', 'ესთერი', 'იობი',
    'ფსალმუნები', 'იგავნი სოლომონისა', 'ეკლესიასტე', 'ქებათა-ქება სოლომონისა', 'ესაია', 'იერემია', 'გოდება იერემიასი',
    'ეზეკიელი', 'დანიელი', 'ოსია', 'იოველი', 'ამოსი', 'აბდია', 'იონა', 'მიქა', 'ნაუმი', 'აბაკუმი', 'სოფონია', 'ანგია',
    'ზაქარია', 'მალაქია', 'მათეს სახარება', 'მარკოზის სახარება', 'ლუკას სახარება', 'იოანეს სახარება', 'მოციქულთა საქმეები',
    'იაკობის წერილი', '1 პეტრეს წერილი', '2 პეტრეს წერილი', '1 იოანე', '2 იოანე', '3 იოანე', 'იუდა', 'რომაელთა მიმართ',
    '1 კორინთელთა მიმართ', '2 კორინთელთა მიმართ', 'გალატელთა მიმართ', 'ეფესელთა მიმართ', 'ფილიპელთა მიმართ',
    'კოლასელთა მიმართ', '1 თესალონიკელთა მიმართ', '2 თესალონიკელთა მიმართ', '1 ტიმოთეს მიმართ', '2 ტიმოთეს მიმართ',
    'ტიტეს მიმართ', 'ფილიმონის მიმართ', 'ებრაელთა მიმართ', 'გამოცხადება'];

  async function fetchLocal(version, book, chapter) {
    const key = 'local:' + version.id + '/' + book + '/' + chapter; // holybible-ის ნედლი თავისგან ცალკე
    if (!memo.has(key)) {
      const p = (async function () {
        const url = LOCAL_DATA + version.id + '/' + book + '/' + chapter + '.json';
        const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
        const timer = ctrl && setTimeout(function () { ctrl.abort(); }, FETCH_TIMEOUT);
        const get = async function () {
          const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
          if (!res.ok) throw new Error('bible ' + res.status);
          return res.json();
        };
        // pages/bible.html ამ თავს გვერდის თავშივე ითხოვს (efckBibleEarly) — თუ ის ჩავარდა, ჩვეულებრივად ვცდით
        const early = window.efckBibleEarly;
        if (early) window.efckBibleEarly = null;
        try {
          const data = early && early.url === url
            ? await early.res.then(function (res) {
              if (!res.ok) throw new Error('bible ' + res.status);
              return res.json();
            }).catch(function (err) {
              // 404 და მსგავსი — სერვერმა უკვე უპასუხა, იგივეს თავიდან აღარ ვითხოვთ
              if (/^bible \d/.test(err && err.message)) throw err;
              return get();
            })
            : await get();
          return {
            books: BOOK_NAMES,
            chapters: PRINTED_CHAPTERS[book - 1],
            verses: (data.v || []).map(function (v) { return { n: v[0], text: v[1] }; })
          };
        } finally {
          if (timer) clearTimeout(timer);
        }
      })();
      memo.set(key, p);
      p.catch(function () { memo.delete(key); });
    }
    return memo.get(key);
  }

  async function fetchChapter(version, book, chapter) {
    try {
      return await fetchLocal(version, book, chapter);
    } catch (err) {
      // ინტერნეტი საერთოდ არ არის — holybible-ის ცდას აზრი არ აქვს
      if (navigator.onLine === false) throw err;
      return fetchRemote(version, book, chapter);
    }
  }

  // სათადარიგო: holybible.ge (ძველი გზა), იგივე ბეჭდური ნუმერაციით
  async function fetchRemote(version, book, chapter) {
    const parts = chapterParts(version, book, chapter);
    const raws = await Promise.all(parts.map(function (p) { return fetchRaw(version, p[0], p[1]); }));
    const verses = [];
    parts.forEach(function (p, i) {
      raws[i].verses.forEach(function (v) {
        if (v.n >= p[2] && v.n <= p[3]) verses.push({ n: v.n + p[4], text: v.text });
      });
    });
    return { books: raws[0].books, chapters: PRINTED_CHAPTERS[book - 1] || raws[0].chapters, verses: verses };
  }

  // წიგნების სახელები ბეჭდური ბიბლიით (თომა, 2026-12-01): holybible სამივე თარგმანში
  // „1–4 მეფეთა“-ს წერს, ბეჭდური ბიბლია და განმარტებები — „1–2 სამუელი, 1–2 მეფეთა“
  // („1 მეფ.“ = holybible-ის „3 მეფეთა“). სხვა სახელები მხოლოდ სტილით განსხვავდება.
  const PRINTED_NAMES = { 9: '1 სამუელი', 10: '2 სამუელი', 11: '1 მეფეთა', 12: '2 მეფეთა' };

  async function fetchRaw(version, book, chapter) {
    const key = version.id + '/' + book + '/' + chapter;
    if (memo.has(key)) return memo.get(key);
    const url = API + '?w=' + (book + BOOK_OFFSET) + '&t=' + chapter
      + '&m=0&s=&v1=&v2=&v3=&l1=&l2=&l3=&mv=' + encodeURIComponent(version.name)
      + '&language=geo&page=1';
    const ctrl = typeof AbortController === 'function' ? new AbortController() : null;
    const timer = ctrl && setTimeout(function () { ctrl.abort(); }, FETCH_TIMEOUT);
    let data;
    try {
      const res = await fetch(url, ctrl ? { signal: ctrl.signal } : undefined);
      if (!res.ok) throw new Error('holybible.ge ' + res.status);
      data = await res.json();
      if (!data || !Array.isArray(data.bibleData)) throw new Error('holybible.ge: unexpected response');
    } finally {
      if (timer) clearTimeout(timer);
    }
    const result = {
      books: (data.bibleNames || []).slice(BOOK_OFFSET).map(function (n, i) { return PRINTED_NAMES[i + 1] || n; }),
      chapters: Number(data.tavi && data.tavi[0] && data.tavi[0].cc) || 1,
      verses: (data.bibleData || []).map(function (v) {
        return { n: Number(v.muxli), text: String(v.bv || '').trim() };
      })
    };
    memo.set(key, result);
    return result;
  }

  function setStatus(msg, isError, actions) {
    els.status.textContent = msg || '';
    els.status.hidden = !msg;
    els.status.classList.toggle('is-error', !!isError);
    if (!actions || !actions.length) return;
    const row = document.createElement('span');
    row.className = 'bible-status__actions';
    actions.forEach(function (a) {
      const el = document.createElement(a.href ? 'a' : 'button');
      el.className = 'bible-status__btn' + (a.primary ? ' is-primary' : '');
      el.textContent = a.label;
      if (a.href) {
        el.href = a.href;
        el.target = '_blank';
        el.rel = 'noopener noreferrer';
      } else {
        el.type = 'button';
        el.addEventListener('click', a.onClick);
      }
      row.appendChild(el);
    });
    els.status.appendChild(row);
  }

  // იგივე თავი holybible.ge-ს საკუთარ გვერდზე — თუ ჩვენთან ვერ ჩაიტვირთა.
  function siteUrl() {
    return SITE + '/geo/bible/' + encodeURIComponent(state.version.name.replace(/ /g, '-'))
      + '/' + (chapterParts(state.version, state.book, state.chapter)[0][0] + BOOK_OFFSET) + '/'
      + chapterParts(state.version, state.book, state.chapter)[0][1] + '/0/0/1';
  }

  function fill(select, items, value) {
    select.innerHTML = '';
    items.forEach(function (item) {
      const opt = document.createElement('option');
      opt.value = item.value;
      opt.textContent = item.label;
      select.appendChild(opt);
    });
    select.value = value;
    select.disabled = false;
  }

  function fillBooks(books) {
    els.book.innerHTML = '';
    const groups = [
      { label: 'ძველი აღთქმა', from: 1, to: NT_START - 1 },
      { label: 'ახალი აღთქმა', from: NT_START, to: 66 }
    ];
    groups.forEach(function (g, i) {
      if (i > 0) {
        // ხაზი ორ აღთქმას შორის — ბრაუზერის სიაშიც კარგად ჩანს
        const sep = document.createElement('option');
        sep.disabled = true;
        sep.className = 'bible-book-sep';
        sep.textContent = '────────────────';
        els.book.appendChild(sep);
      }
      const group = document.createElement('optgroup');
      group.label = '— ' + g.label.toUpperCase() + ' —';
      for (let n = g.from; n <= g.to && n <= books.length; n++) {
        const opt = document.createElement('option');
        opt.value = String(n);
        opt.textContent = books[n - 1];
        group.appendChild(opt);
      }
      els.book.appendChild(group);
    });
    els.book.disabled = false;
  }

  function readHash() {
    const params = new URLSearchParams(location.hash.replace(/^#/, ''));
    const p = (params.get('p') || '').split('.');
    // მხოლოდ დადებითი მთელი რიცხვი: „1e-2“, „-5“ და მსგავსი ბმული მკითხველს
    // „იტვირთება“-ში ჭედავდა.
    const num = function (s) { return /^\d{1,3}$/.test(s || '') && Number(s) > 0 ? Number(s) : null; };
    return {
      version: params.get('v') || null,
      book: num(p[0]),
      chapter: num(p[1]),
      verse: num(p[2])
    };
  }

  function readSaved() {
    try { return JSON.parse(localStorage.getItem(POS_KEY)) || {}; } catch (e) { return {}; }
  }

  function savePosition() {
    const hash = '#v=' + state.version.id + '&p=' + state.book + '.' + state.chapter
      + (state.verse ? '.' + state.verse : '');
    if (location.hash !== hash) history.replaceState(null, '', hash);
    try {
      localStorage.setItem(POS_KEY, JSON.stringify({
        version: state.version.id, book: state.book, chapter: state.chapter
      }));
    } catch (e) { /* private mode */ }
  }

  function renderVerses(verses) {
    els.text.innerHTML = '';
    verses.forEach(function (v) {
      // holybible-ზე ცარიელი მუხლი = წინასთან გაერთიანებული (2013: ეზეკ. 24:26 ორივე მუხლის
      // ტექსტს შეიცავს, 27 ცარიელია) — წინა მუხლის ნომერი „26–27“ ხდება, data-ve ბოლოს ინახავს
      if (!v.text) {
        const prev = els.text.lastElementChild;
        if (prev && prev.classList.contains('bible-verse') && Number(prev.dataset.ve || prev.id.slice(1)) === v.n - 1) {
          prev.dataset.ve = v.n;
          prev.querySelector('.bible-verse__num').textContent = prev.id.slice(1) + '–' + v.n;
        }
        return;
      }
      const p = document.createElement('p');
      p.className = 'bible-verse';
      p.id = 'v' + v.n;
      const num = document.createElement('span');
      num.className = 'bible-verse__num';
      num.textContent = v.n;
      p.appendChild(num);
      const t = document.createElement('span');
      t.className = 'bible-verse__text';
      t.textContent = v.text;
      p.appendChild(t);
      els.text.appendChild(p);
    });
    // ახალი თავი დაიხატა — განმარტებების ფენას (bible-commentary.js) ვატყობინებთ
    root.dispatchEvent(new CustomEvent('bible:rendered', { detail: { book: state.book, chapter: state.chapter } }));
  }

  function fillVerses(verses) {
    const items = [{ value: '', label: 'მუხლი' }];
    verseItems(verses).forEach(function (v) {
      items.push({ value: String(v.n), label: v.label });
    });
    fill(els.verse, items, state.verse ? String(state.verse) : '');
    els.verse.disabled = items.length < 2;
  }

  // არჩეული მუხლი ოქროსფრად გამოიყოფა და ეკრანი მასზე მიდის.
  // გამოყოფა რამდენიმე წამში ჩუმდება: რჩება მხოლოდ ოქროსფერი ნიშანი
  // ნომერთან, რომ კითხვისას თვალი აღარ ეჭიდებოდეს.
  const HIGHLIGHT_MS = 5000;
  let fadeTimer = 0;

  // გაერთიანებული მუხლის (data-ve) ელემენტი, რომლის შუაშიც n მოდის: 27 → „26–27“
  function mergedVerseEl(n) {
    return Array.prototype.find.call(els.text.querySelectorAll('.bible-verse[data-ve]'), function (p) {
      return Number(p.id.slice(1)) < n && n <= Number(p.dataset.ve);
    }) || null;
  }

  // fresh — თავი ახლახან დაიხატა და სათაურები შეიძლება ჯერ ჩაემატოს (იხ. jumpTo)
  function highlightVerse(n, scroll, fresh) {
    clearTimeout(fadeTimer);
    Array.prototype.forEach.call(els.text.querySelectorAll('.is-highlight, .is-marked'), function (el) {
      el.classList.remove('is-highlight');
      el.classList.remove('is-marked');
    });
    // გაერთიანებული მუხლის მეორე ნომერი (2013: ეზეკ. 24:27) — „26–27“ გამოიყოფა
    const own = n && mergedVerseEl(n);
    if (own) n = Number(own.id.slice(1));
    state.verse = n || null;
    els.verse.value = state.verse ? String(state.verse) : '';
    if (!state.verse) return;
    const el = els.text.querySelector('#v' + state.verse);
    if (!el) return;
    el.classList.add('is-highlight');
    fadeTimer = setTimeout(function () {
      el.classList.remove('is-highlight');
      el.classList.add('is-marked');
    }, HIGHLIGHT_MS);
    if (!scroll) return;
    if (isWide()) {
      if (!fresh) {
        cancelJump();
        el.scrollIntoView({ block: 'center', behavior: 'smooth' });
        return;
      }
      // იგივე ადგილი, რაც scrollIntoView-ს center-ზე: შუა, ჰედერის scroll-padding-ის გათვალისწინებით
      jumpTo(function () {
        const r = el.getBoundingClientRect();
        const pad = parseFloat(getComputedStyle(document.documentElement).scrollPaddingTop) || 0;
        const max = document.documentElement.scrollHeight - window.innerHeight;
        const top = r.top + window.scrollY + r.height / 2 - (window.innerHeight + pad) / 2;
        return Math.max(0, Math.min(max, top));
      });
      return;
    }
    // ტელეფონზე მუხლი ზედა ზოლის ქვეშ დგება — ზოლშიც ზუსტად ის ჩანს.
    // პლანშეტზე ზემოთ ასვლისას საიტის ჰედერიც ბრუნდება და ადგილს იკავებს.
    let guess = null;
    jumpTo(function (moved) {
      const top = el.getBoundingClientRect().top + window.scrollY
        - (els.mbar ? els.mbar.offsetHeight : 0) - 12;
      if (guess === null) guess = top < window.scrollY;
      let header = false;
      if (window.innerWidth >= 768) {
        // გადასვლამდე მიმართულებით ვხვდებით, მერე ჰედერი უკვე თავის ადგილზეა
        const h = document.querySelector('.main-header');
        header = moved ? !!h && !h.classList.contains('header-hidden') : guess;
      }
      return Math.max(0, top - (header ? TABLET_HEADER : 0));
    });
  }

  // ტელეფონზე ზედა ზოლი ეკრანის თავშია (საიტის ჰედერი იქ არ ჩანს),
  // პლანშეტზე — ჰედერის ქვეშ, რომელიც ზემოთ ასვლისას ბრუნდება.
  function readerOffset() {
    if (isWide()) return 90;
    return window.innerWidth >= 768 ? TABLET_HEADER : 0;
  }

  function readerTop() {
    return Math.max(0, root.getBoundingClientRect().top + window.scrollY - readerOffset());
  }

  // ტელეფონზე „შემდეგი თავი" ახალი თავის თავში, პირველ მუხლზე უნდა გადაგიყვანოს (თომა,
  // 2026-12-01). ნელ (smooth) სქროლს ტელეფონის ბრაუზერი წყვეტდა — ახალი თავის ტექსტი და
  // განმარტებების სათაურები სწორედ მაშინ ჩნდება და გვერდის სიმაღლე იცვლება. ამიტომ
  // ტელეფონზე მყისიერად ხტება და ცოტა ხანში კიდევ ერთხელ ამოწმებს, თუ მკითხველს თავად არ დაუსქროლავს.
  // არჩეულ მუხლზე გადასვლაც ასეა (2026-12-10): მისი ადგილი განმარტებების სათაურების ჩასმამდე
  // ითვლებოდა და ეკრანი ადრე ჩერდებოდა (ფს. 119:100 — 627px-ით). ამიტომ სანამ მკითხველი ეკრანს
  // არ შეეხება, ტექსტის სიმაღლის ყოველ ცვლილებაზე (სათაურები, შრიფტი) ადგილს თავიდან ვითვლით.
  const JUMP_WATCH = 4000;
  let jumpTimers = [];
  let jumpWatch = [];
  function cancelJump() {
    jumpTimers.forEach(clearTimeout);
    jumpTimers = [];
    jumpWatch.forEach(function (w) { w.disconnect(); });
    jumpWatch = [];
  }

  // getTop(moved) — სად უნდა დადგეს ეკრანი; ყოველ შემოწმებაზე თავიდან ითვლება.
  // moved — ეკრანი უკვე გადავიდა და საიტის ჰედერმაც (script.js) ეს გაიგო
  function jumpTo(getTop) {
    cancelJump();
    let moved = false;
    const fix = function () {
      const top = getTop(moved);
      if (Math.abs(window.scrollY - top) > 2) window.scrollTo({ top: top, behavior: 'instant' });
    };
    fix();
    [120, 450].forEach(function (ms) { jumpTimers.push(setTimeout(fix, ms)); });
    if (window.ResizeObserver) {
      const size = new ResizeObserver(fix);
      size.observe(root);
      jumpWatch.push(size);
    }
    // პლანშეტზე საიტის ჰედერი გადასვლის შემდეგ ჩნდება ან იმალება — ზოლი მასთან ერთად იწევს
    const header = document.querySelector('.main-header');
    if (header && window.innerWidth >= 768) {
      const bar = new MutationObserver(function () {
        fix();
        jumpTimers.push(setTimeout(scheduleTrack, 350)); // ზოლის მოძრაობის (0.3 წმ) შემდეგ
      });
      bar.observe(header, { attributes: true, attributeFilter: ['class'] });
      jumpWatch.push(bar);
      const onMove = function () {
        jumpTimers.push(setTimeout(function () { moved = true; fix(); }, 0));
      };
      window.addEventListener('scroll', onMove, { passive: true, once: true });
      jumpWatch.push({ disconnect: function () { window.removeEventListener('scroll', onMove); } });
    }
    jumpTimers.push(setTimeout(cancelJump, JUMP_WATCH));
  }

  function scrollToReader() {
    const top = readerTop();
    if (window.scrollY <= top) return;
    if (isWide()) {
      window.scrollTo({ top: top, behavior: 'smooth' });
      return;
    }
    jumpTo(readerTop);
  }
  ['touchstart', 'wheel', 'pointerdown', 'keydown'].forEach(function (t) { window.addEventListener(t, cancelJump, { passive: true }); });

  /* ბიბლია ყველა ეკრანზე ერთ სვეტადაა (2026-12-01-მდე კომპიუტერზე ორგვერდიანი
     „გაშლილი წიგნი“ იყო ფურცვლით — განმარტების ბოქსისთვის ერთი სვეტი აირჩია თომამ). */
  // საიტის ჰედერი ჩამოსქროლვისას (768–999px); ბიბლიის აპლიკაციაში ჰედერი არ არის
  const TABLET_HEADER = document.documentElement.classList.contains('bible-app') ? 0 : 86;

  function isWide() {
    return WIDE_MQ.matches;
  }

  function updateNav() {
    const firstChapter = state.book === 1 && state.chapter === 1;
    const lastChapter = state.book === 66 && state.chapter === state.chapters;
    els.prev.disabled = firstChapter;
    els.next.disabled = lastChapter;
    els.prevBottom.disabled = firstChapter;
    els.nextBottom.disabled = lastChapter;
    // კომპიუტერზე ღილაკები მხოლოდ ისრებია — წარწერა tooltip-ად და
    // ეკრანის წამკითხველისთვის რჩება.
    [els.prevBottom, els.nextBottom].forEach(function (b) {
      const label = b.querySelector('span').textContent;
      b.title = label;
      b.setAttribute('aria-label', label);
    });
  }

  const PREPARE_WAIT = 1500;
  // promise, რომელიც არასოდეს ვარდება და ms-ზე მეტს არ ელოდება
  function withTimeout(promise, ms) {
    if (!promise || typeof promise.then !== 'function') return null;
    return new Promise(function (resolve) {
      const t = setTimeout(resolve, ms);
      promise.then(function () { clearTimeout(t); resolve(); }, function () { clearTimeout(t); resolve(); });
    });
  }

  // შემდეგი თავი წინასწარ — გადასვლისას ტექსტი მაშინვე ჩანს (ფაილი პატარაა, საიტიდან მოდის)
  function prefetchNext() {
    const v = state.version;
    let b = state.book;
    let c = state.chapter + 1;
    if (c > (PRINTED_CHAPTERS[b - 1] || state.chapters)) { b++; c = 1; }
    if (b > 66) return;
    setTimeout(function () {
      fetchChapter(v, b, c).catch(function () { /* გადასვლისას თავიდან ვცდით */ });
      if (window.efckBible && window.efckBible.prefetch) window.efckBible.prefetch(v, b, c);
    }, 1200);
  }

  async function load(opts) {
    opts = opts || {};
    const seq = ++loadSeq;
    cancelJump(); // ძველი თავის მუხლს აღარ მივყვებით
    root.classList.add('is-loading');
    els.version.value = state.version.id;

    // განმარტებების ფენა (bible-commentary.js) თავის სათაურებს ცალკე, ვორკერიდან იღებს. თუ ტექსტი
    // მათზე ადრე დაიხატება, სათაურები („დავრდომილის განკურნება…“) მერე ჩნდება და ტექსტი ქვემოთ
    // ხტება (თომა, 2026-12-01). ამიტომ ორივეს ერთად ველოდებით — მაგრამ არაუმეტეს PREPARE_WAIT-ისა,
    // რომ ნელმა ვორკერმა ბიბლიის ტექსტი არ დააყოვნოს.
    // (გვერდის პირველ ჩატვირთვაზე ფენა ჯერ არ არის — მაშინ ტექსტის მოსვლის შემდეგ ვკითხულობთ)
    const makePrep = function () {
      return window.efckBible && window.efckBible.prepare
        ? withTimeout(window.efckBible.prepare(state.version, state.book, state.chapter), PREPARE_WAIT)
        : null;
    };
    let prep = makePrep();

    let data;
    try {
      data = await fetchChapter(state.version, state.book, state.chapter);
      if (!prep) prep = makePrep();
      if (prep) await prep;
    } catch (err) {
      if (seq !== loadSeq) return;
      // წამიერი შეფერხება ხშირია — ერთხელ ჩუმად ვცდით თავიდან.
      if (!opts.retried && navigator.onLine !== false) {
        setTimeout(function () {
          if (seq === loadSeq) load(Object.assign({}, opts, { retried: true }));
        }, 1500);
        return;
      }
      root.classList.remove('is-loading');
      els.text.innerHTML = '';
      syncDropdowns();
      syncBar();
      setStatus(navigator.onLine === false
        ? 'ინტერნეტი არ არის — ამ თავის წაკითხვა ვერ მოხერხდა.'
        : 'ტექსტი ამჟამად ვერ ჩაიტვირთა. სცადე თავიდან ან წაიკითხე ეს თავი holybible.ge-ზე.', true, [
        { label: 'სცადე თავიდან', onClick: function () { load(opts); } },
        { label: 'გახსენი holybible.ge-ზე', href: siteUrl(), primary: true }
      ]);
      return;
    }
    if (seq !== loadSeq) return;

    if (data.books.length && data.books.length !== state.books.length) {
      state.books = data.books;
      fillBooks(state.books);
    }
    state.chapters = data.chapters;
    // ბოლო თავიდან უკან რომ მოდიხარ, „9999" აქ ნამდვილ ბოლო თავად იქცევა.
    if (state.chapter > state.chapters) {
      state.chapter = state.chapters;
      root.classList.remove('is-loading');
      return load(opts);
    }

    els.book.value = String(state.book);
    fill(els.chapter, Array.from({ length: state.chapters }, function (_, i) {
      return { value: String(i + 1), label: String(i + 1) };
    }), String(state.chapter));

    els.title.textContent = chapterTitle();
    if (els.source) els.source.textContent = 'ტექსტი: ' + (state.version.credit || state.version.short);
    setStatus('');
    const hasText = data.verses.some(function (v) { return v.text; });
    renderVerses(data.verses);
    if (!hasText) {
      setStatus('ამ თარგმანში ეს წიგნი არ არის — აირჩიე სხვა თარგმანი.', false);
    }
    updateNav();
    fillVerses(data.verses);
    if (state.verse) highlightVerse(state.verse, true, true);
    savePosition();
    syncDropdowns();
    barVerse = state.verse || null;
    syncBar();
    root.classList.remove('is-loading');
    if (opts.scroll) scrollToReader();
    // გასმით გადასვლისას ახალი თავი იმ მხრიდან შემოდის, საითაც თითი წავიდა
    if (opts.slide && els.text.animate && !REDUCED_MOTION.matches) {
      els.text.animate([
        { opacity: 0, transform: 'translateX(' + (opts.slide * 28) + 'px)' },
        { opacity: 1, transform: 'none' }
      ], { duration: 240, easing: 'cubic-bezier(0.16, 1, 0.3, 1)' });
    }
    scheduleTrack();
    prefetchNext();
  }

  function stepChapter(delta, opts) {
    state.verse = null;
    const next = state.chapter + delta;
    // state.chapters ჩატვირთვამდე წინა წიგნისაა — სწრაფად ორჯერ დაჭერისას წიგნს ახტებოდა.
    const count = PRINTED_CHAPTERS[state.book - 1] || state.chapters;
    if (next >= 1 && next <= count) {
      state.chapter = next;
    } else {
      const book = state.book + delta;
      if (book < 1 || book > 66) return;
      state.book = book;
      // უკან — წინა წიგნის ბოლო თავზე. თავების რაოდენობა ცნობილია, ამიტომ
      // „9999"-ით აღარ ვითხოვთ (ეს 3 ზედმეტ მოთხოვნას აგზავნიდა და ოფლაინში ვარდებოდა).
      state.chapter = delta > 0 ? 1 : (PRINTED_CHAPTERS[book - 1] || 1);
    }
    load(opts);
  }

  function defaultFont() {
    return isWide() ? 19 : 22;
  }

  function savedFont() {
    let n = 0;
    try { n = Number(localStorage.getItem(isWide() ? FONT_KEY : FONT_KEY_M)); } catch (e) { /* ignore */ }
    return n || defaultFont();
  }

  function applyFont(size) {
    const min = isWide() ? 15 : 16;
    const max = isWide() ? 26 : 30;
    size = Math.min(Math.max(size, min), max);
    els.text.style.fontSize = size + 'px';
    // „A+ / A−“ განმარტების ბოქსსაც ადიდებს (bible-commentary.css: zoom = --bible-fs / 19).
    // ფარდობითია: ტელეფონის საწყისი 22px და კომპიუტერის 19px ბოქსში ერთნაირად 19-ია.
    document.documentElement.style.setProperty('--bible-fs', String(Math.round(size * 1900 / defaultFont()) / 100));
    if (els.fontSize) els.fontSize.textContent = String(size);
    try { localStorage.setItem(isWide() ? FONT_KEY : FONT_KEY_M, String(size)); } catch (e) { /* ignore */ }
    return size;
  }

  function applyTheme(name) {
    if (['sepia', 'dark', 'light'].indexOf(name) === -1) name = 'sepia';
    els.section.setAttribute('data-theme', name);
    els.themes.forEach(function (b) {
      const on = b.getAttribute('data-theme') === name;
      b.classList.toggle('is-active', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
    try { localStorage.setItem(THEME_KEY, name); } catch (e) { /* ignore */ }
  }

  /* ===== საკუთარი ჩამოსაშლელი (დესკტოპი) =====
     ბრაუზერის სია იქ იხსნება, სადაც თვითონ უნდა — ხშირად ზემოთ — და
     სტილს არ ემორჩილება. ფართო ეკრანზე ველის ქვეშ ჩვენი პანელი იხსნება;
     ტელეფონზე ისევ სისტემური ამრჩევია, ის იქ საუკეთესოა.
     <select> ადგილზე რჩება და მდგომარეობას ინახავს — პანელი მის სარკეა. */
  const dropdowns = [];
  let openDropdown = null;

  function makeDropdown(select, opts) {
    opts = opts || {};
    const wrap = document.createElement('div');
    wrap.className = 'bible-dd bible-dd--' + opts.name;
    select.parentNode.insertBefore(wrap, select);
    wrap.appendChild(select);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'bible-dd__btn';
    btn.setAttribute('aria-haspopup', 'listbox');
    btn.setAttribute('aria-expanded', 'false');
    btn.setAttribute('aria-label', opts.label);
    const btnText = document.createElement('span');
    btn.appendChild(btnText);
    wrap.appendChild(btn);

    const panel = document.createElement('div');
    panel.className = 'bible-dd__panel' + (opts.grid ? ' bible-dd__panel--grid' : '');
    panel.setAttribute('role', 'listbox');
    panel.setAttribute('aria-label', opts.label);
    panel.hidden = true;
    wrap.appendChild(panel);

    const dd = { select: select, wrap: wrap, btn: btn, panel: panel, opts: opts };

    function options() {
      return Array.prototype.slice.call(panel.querySelectorAll('.bible-dd__opt'));
    }

    function sync() {
      const current = select.options[select.selectedIndex];
      btnText.textContent = current ? current.textContent : '';
      btn.disabled = select.disabled;
      panel.innerHTML = '';
      Array.prototype.forEach.call(select.children, function (node) {
        if (node.tagName === 'OPTGROUP') {
          const head = document.createElement('div');
          head.className = 'bible-dd__group';
          head.textContent = node.label.replace(/^—\s*|\s*—$/g, '');
          panel.appendChild(head);
          Array.prototype.forEach.call(node.children, addOption);
        } else if (!node.disabled && node.value !== '') {
          addOption(node);
        }
      });
    }

    function addOption(o) {
      const el = document.createElement('button');
      el.type = 'button';
      el.className = 'bible-dd__opt' + (o.selected ? ' is-selected' : '');
      el.setAttribute('role', 'option');
      el.setAttribute('aria-selected', o.selected ? 'true' : 'false');
      el.dataset.value = o.value;
      el.textContent = o.textContent;
      el.addEventListener('click', function () {
        close();
        if (select.value !== o.value || opts.reselect) {
          select.value = o.value;
          select.dispatchEvent(new Event('change'));
        }
        sync();
      });
      panel.appendChild(el);
    }

    function open() {
      if (openDropdown && openDropdown !== dd) openDropdown.close();
      sync();
      panel.hidden = false;
      btn.setAttribute('aria-expanded', 'true');
      openDropdown = dd;
      const sel = panel.querySelector('.is-selected');
      if (sel) {
        // არჩეული პანელის შუაში — გვერდი კი ადგილზე რჩება
        panel.scrollTop = Math.max(0, sel.offsetTop - panel.clientHeight / 2 + sel.offsetHeight / 2);
        sel.focus({ preventScroll: true });
      }
    }

    function close(refocus) {
      if (panel.hidden) return;
      panel.hidden = true;
      btn.setAttribute('aria-expanded', 'false');
      if (openDropdown === dd) openDropdown = null;
      if (refocus) btn.focus({ preventScroll: true });
    }

    // წიგნი კომპიუტერზეც ტელეფონის ამრჩევს ხსნის (თომა, 2026-12-01) — სრული სახელებით
    function openOwn() {
      if (opts.picker && isWide() && els.picker) {
        if (openDropdown) openDropdown.close();
        openPicker(btn);
        return true;
      }
      return false;
    }

    btn.addEventListener('click', function () {
      if (openOwn()) return;
      if (panel.hidden) open(); else close();
    });
    btn.addEventListener('keydown', function (e) {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); if (!openOwn()) open(); }
    });
    panel.addEventListener('keydown', function (e) {
      const list = options();
      const i = list.indexOf(document.activeElement);
      if (e.key === 'Escape') { e.preventDefault(); close(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); (list[i + 1] || list[0]).focus({ preventScroll: true }); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); (list[i - 1] || list[list.length - 1]).focus({ preventScroll: true }); }
      else if (e.key === 'Tab') { close(); }
    });

    dd.sync = sync;
    dd.close = close;
    dropdowns.push(dd);
    sync();
    return dd;
  }

  function syncDropdowns() {
    dropdowns.forEach(function (d) { d.sync(); });
  }

  document.addEventListener('mousedown', function (e) {
    if (openDropdown && !openDropdown.wrap.contains(e.target)) openDropdown.close();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && openDropdown) openDropdown.close(true);
  });

  /* ===== მუხლის მენიუ: კოპირება და გაზიარება =====
     ტელეფონზე მუხლზე ხანგრძლივი დაჭერა (500 მწ, თითი ადგილზე), დესკტოპზე
     მარჯვენა ღილაკი. ქვედა კიდიდან პატარა ფურცელი ამოდის. */
  const LONG_PRESS = 500;
  const MOVE_TOLERANCE = 10;
  const sheet = {
    root: document.getElementById('bibleSheet'),
    ref: document.getElementById('bibleSheetRef'),
    text: document.getElementById('bibleSheetText'),
    copy: document.getElementById('bibleSheetCopy'),
    share: document.getElementById('bibleSheetShare'),
    cancel: document.getElementById('bibleSheetCancel'),
    backdrop: document.getElementById('bibleSheetBackdrop'),
    toast: document.getElementById('bibleToast')
  };
  let sheetVerse = null;
  let toastTimer = 0;

  // „მათეს სახარება თავი 2" — უბრალო „მათეს სახარება 2" ისე იკითხება,
  // თითქოს მეორე მათეს სახარებაა. ფსალმუნები თავებად არ იყოფა.
  function titleFor(book, chapter) {
    if (book === PSALMS) return 'ფსალმუნი ' + chapter;
    return (state.books[book - 1] || '') + ' თავი ' + chapter;
  }

  function chapterTitle() {
    return titleFor(state.book, state.chapter);
  }

  function verseRef(n) {
    const merged = els.text.querySelector('#v' + n);
    return (state.books[state.book - 1] || '') + ' ' + state.chapter + ':' + n + (merged && merged.dataset.ve ? '–' + merged.dataset.ve : '');
  }

  function verseText(n) {
    const el = els.text.querySelector('#v' + n);
    if (!el) return '';
    const num = el.querySelector('.bible-verse__num');
    return (el.textContent.slice(num ? num.textContent.length : 0) || '').trim();
  }

  function verseLink(n) {
    return location.origin + location.pathname + '#v=' + state.version.id
      + '&p=' + state.book + '.' + state.chapter + '.' + n;
  }

  function verseClip(n) {
    return '„' + verseText(n) + '" — ' + verseRef(n);
  }

  function openSheet(n) {
    if (!sheet.root || !verseText(n)) return;
    if (sheet.root.classList.contains('is-open')) return;
    // დახურვის ანიმაცია ჯერ არ დასრულებულა — მისი ტაიმერი ახლა გახსნილ
    // ფანჯარას დამალავდა და ის სამუდამოდ ჩაიკეტებოდა.
    clearTimeout(sheetTimer);
    sheetVerse = n;
    highlightVerse(n, false);
    savePosition();
    syncDropdowns();
    sheet.ref.textContent = verseRef(n);
    sheet.text.textContent = verseText(n);
    sheet.share.hidden = !navigator.share;
    sheet.root.hidden = false;
    // ერთი კადრი — რომ ამოსვლის ანიმაცია იმუშაოს
    requestAnimationFrame(function () { sheet.root.classList.add('is-open'); });
    sheet.copy.focus({ preventScroll: true });
  }

  let sheetTimer = 0;

  function closeSheet() {
    if (!sheet.root || sheet.root.hidden) return;
    sheet.root.classList.remove('is-open');
    clearTimeout(sheetTimer);
    sheetTimer = setTimeout(function () {
      if (!sheet.root.classList.contains('is-open')) sheet.root.hidden = true;
    }, 220);
  }

  function toast(msg) {
    if (!sheet.toast) return;
    sheet.toast.textContent = msg;
    sheet.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { sheet.toast.hidden = true; }, 1800);
  }

  function copyText(text) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      return navigator.clipboard.writeText(text);
    }
    // ძველი ბრაუზერები: უხილავი ველი + execCommand
    return new Promise(function (resolve, reject) {
      const ta = document.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.cssText = 'position:fixed;top:0;left:0;opacity:0;';
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand && document.execCommand('copy');
      document.body.removeChild(ta);
      ok ? resolve() : reject(new Error('copy failed'));
    });
  }

  function bindSheet() {
    if (!sheet.root) return;

    sheet.copy.addEventListener('click', function () {
      const n = sheetVerse;
      copyText(verseClip(n)).then(function () {
        closeSheet();
        toast('დაკოპირდა ✓');
      }, function () {
        toast('ვერ დაკოპირდა — მონიშნე ტექსტი ხელით.');
      });
    });
    sheet.share.addEventListener('click', function () {
      const n = sheetVerse;
      navigator.share({ title: verseRef(n), text: verseClip(n), url: verseLink(n) })
        .then(closeSheet, function () { /* გაუქმება ჩვეულებრივია */ });
    });
    sheet.cancel.addEventListener('click', closeSheet);
    sheet.backdrop.addEventListener('click', closeSheet);
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeSheet();
    });

    // ხანგრძლივი დაჭერა — pointer-ივენთებით, რომ თითსაც და მაუსსაც ერთნაირად მოერგოს
    let pressTimer = 0;
    let startX = 0;
    let startY = 0;
    let pressVerse = null;

    function cancelPress() {
      clearTimeout(pressTimer);
      pressTimer = 0;
      pressVerse = null;
    }

    els.text.addEventListener('pointerdown', function (e) {
      if (e.pointerType === 'mouse') return; // მაუსს მარჯვენა ღილაკი აქვს
      const verse = e.target.closest('.bible-verse');
      if (!verse) return;
      startX = e.clientX;
      startY = e.clientY;
      pressVerse = Number(verse.id.slice(1));
      clearTimeout(pressTimer);
      pressTimer = setTimeout(function () {
        const n = pressVerse;
        cancelPress();
        if (navigator.vibrate) navigator.vibrate(15);
        openSheet(n);
      }, LONG_PRESS);
    });
    els.text.addEventListener('pointermove', function (e) {
      if (!pressTimer) return;
      if (Math.abs(e.clientX - startX) > MOVE_TOLERANCE || Math.abs(e.clientY - startY) > MOVE_TOLERANCE) cancelPress();
    });
    ['pointerup', 'pointercancel', 'pointerleave'].forEach(function (ev) {
      els.text.addEventListener(ev, cancelPress);
    });
    // ტელეფონის საკუთარი მენიუ მუხლებზე არ გვინდა
    els.text.addEventListener('contextmenu', function (e) {
      const verse = e.target.closest('.bible-verse');
      if (!verse) return;
      // ტექსტი მონიშნულია (დესკტოპზე მაუსით) — ბრაუზერის „Copy“ მენიუ დავტოვოთ
      const sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed && els.text.contains(sel.anchorNode)) return;
      e.preventDefault();
      openSheet(Number(verse.id.slice(1)));
    });
  }

  /* ===== ტელეფონი და პლანშეტი (999px-მდე) =====
     ერთი მუქი ზოლი ზემოთ: თარგმანი · „წიგნი თავი:მუხლი" · პარამეტრები.
     სქროლისას ზოლში მუხლის ნომერი იცვლება — ყოველთვის ჩანს, სად კითხულობ.
     „წიგნი თავი:მუხლი"-ზე დაჭერა მთელი ეკრანის ამრჩევს ხსნის. */
  let barVerse = null;
  let trackRaf = 0;
  let openPop = null;

  // ზოლი ვიწროა — გრძელი სახელები მოკლდება, როგორც ბიბლიის აპებში
  // („მათე 5:3", „1 კორინთელთა 13:4"). სრული სახელი სათაურსა და ამრჩევში რჩება.
  const BAR_NAMES = {
    19: 'ფსალმუნი', 20: 'იგავნი', 22: 'ქებათა-ქება', 25: 'გოდება',
    40: 'მათე', 41: 'მარკოზი', 42: 'ლუკა', 43: 'იოანე', 44: 'საქმეები',
    45: 'იაკობი', 46: '1 პეტრე', 47: '2 პეტრე'
  };

  function barName(book) {
    return BAR_NAMES[book] || (state.books[book - 1] || '').replace(/\s+მიმართ$/, '');
  }

  function syncBar() {
    if (!els.mbar) return;
    els.mVersion.textContent = state.version.code;
    els.mVersion.setAttribute('aria-label', 'თარგმანი: ' + state.version.short);
    els.mBook.textContent = state.books.length ? barName(state.book) : 'ბიბლია';
    const barEl = barVerse && els.text.querySelector('#v' + barVerse);
    const barLabel = barEl && barEl.dataset.ve ? barVerse + '–' + barEl.dataset.ve : barVerse;
    els.mCv.textContent = state.books.length ? state.chapter + (barVerse ? ':' + barLabel : '') : '';
    els.mRef.setAttribute('aria-label', 'წიგნის, თავისა და მუხლის არჩევა. ახლა: '
      + (state.books[state.book - 1] || '') + ' ' + els.mCv.textContent);
    Array.prototype.forEach.call(els.versionPop.children, function (b) {
      const on = b.dataset.value === state.version.id;
      b.classList.toggle('is-selected', on);
      b.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  }

  function scheduleTrack() {
    if (trackRaf || isWide()) return;
    trackRaf = requestAnimationFrame(function () {
      trackRaf = 0;
      trackVerse();
    });
  }

  // პირველი მუხლი, რომლის ბოლოც ზოლის ქვემოთაა. მუხლები თანმიმდევრობითაა,
  // ამიტომ ორობითი ძებნა — სქროლის ყოველ კადრზე რამდენიმე გაზომვა სულ.
  function trackVerse() {
    if (isWide() || !els.mbar) return;
    // offsetTop-ს transform არ ცვლის — დამალული ზოლიც თავის ადგილას ითვლება
    const line = els.mbar.offsetTop + els.mbar.offsetHeight + 8;
    // ფუტერზე ზოლი აღარ გვჭირდება — მკითხველის ბოლოს ზემოთ გადის
    els.mbar.classList.toggle('is-away', els.section.getBoundingClientRect().bottom < line + 40);
    // მხოლოდ მუხლები — განმარტებების სათაურები (h3.bc-heading) იმავე სვეტშია
    const list = els.text.querySelectorAll('.bible-verse');
    if (!list.length) return;
    let lo = 0;
    let hi = list.length - 1;
    let found = list.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (list[mid].getBoundingClientRect().bottom > line) { found = mid; hi = mid - 1; } else { lo = mid + 1; }
    }
    const n = Number(list[found].id.slice(1)) || null;
    if (n !== barVerse) {
      barVerse = n;
      syncBar();
    }
  }

  function togglePop(pop, btn) {
    const wasOpen = openPop && openPop.pop === pop;
    closePops();
    if (wasOpen) return;
    pop.hidden = false;
    btn.setAttribute('aria-expanded', 'true');
    openPop = { pop: pop, btn: btn };
    const first = pop.querySelector('.is-selected') || pop.querySelector('button');
    if (first) first.focus({ preventScroll: true });
  }

  function closePops(refocus) {
    if (!openPop) return;
    openPop.pop.hidden = true;
    openPop.btn.setAttribute('aria-expanded', 'false');
    if (refocus) openPop.btn.focus({ preventScroll: true });
    openPop = null;
  }

  /* ----- ამრჩევი: წიგნი → თავი → მუხლი -----
     მთელ ეკრანზე, მუქ ფონზე, კიდიდან კიდემდე კვადრატული უჯრებით (თომას ნიმუში,
     2026-12-01): წიგნები შემოკლებით 6 სვეტად, თავები 5-ად, მუხლები 4-ად. ზემოთ —
     ‹ (წინა ნაბიჯი) · „იგ 19 : 14“ (მიმდინარე ნაბიჯი მსხვილად) + სამი წერტილი ·
     „გადასვლა ›“ (არჩეულ ადგილზე მაშინვე). ნაბიჯებს შორის გასმითაც გადადიხარ. */
  const STEPS = ['book', 'chapter', 'verse'];
  // ბეჭდური ბიბლიის შემოკლებები („ბიბლია კომენტარებით“), ბოლო წერტილის გარეშე
  const BOOK_ABBR = ['დაბ', 'გამ', 'ლევ', 'რიცხ', 'რჯლ', 'ი.ნ.', 'მსაჯ', 'რუთ', '1 სამ', '2 სამ',
    '1 მეფ', '2 მეფ', '1 ნეშ', '2 ნეშ', 'ეზრ', 'ნეემ', 'ესთ', 'იობ', 'ფს', 'იგ', 'ეკლ', 'ქებ',
    'ეს', 'იერ', 'გოდ', 'ეზეკ', 'დან', 'ოს', 'იოელ', 'ამოს', 'აბდ', 'იონ', 'მიქ', 'ნაუმ', 'აბაკ',
    'სოფ', 'ანგ', 'ზაქ', 'მალ', 'მათ', 'მარკ', 'ლუკ', 'იოან', 'საქ', 'იაკ', '1 პეტ', '2 პეტ',
    '1 იოან', '2 იოან', '3 იოან', 'იუდ', 'რომ', '1 კორ', '2 კორ', 'გალ', 'ეფ', 'ფლპ', 'კოლ',
    '1 თეს', '2 თეს', '1 ტიმ', '2 ტიმ', 'ტიტ', 'ფილიმ', 'ებრ', 'გამოც'];
  const pick = { step: 'book', book: 1, chapter: null, verse: null, seq: 0, pushed: false, after: null, opener: null, bookOnly: false };

  // კომპიუტერზე ადგილი საკმარისია — წიგნის სრული სახელი („1 კორინთელთა მიმართ")
  function bookLabel(n) {
    // „1 თესალონიკელთა" — ციფრი სახელს არ უნდა მოსწყდეს ცალკე სტრიქონზე
    const full = isWide() && state.books[n - 1];
    return (full && full.replace(/^(\d)\s+/, '$1 ')) || BOOK_ABBR[n - 1] || '';
  }

  function pickerOpen() {
    return !!els.picker && !els.picker.hidden;
  }

  // ამრჩევი history.back()-ით იხურება და ბრაუზერი ამ დროს ეკრანს თავისით აბრუნებდა იქ, სადაც
  // გახსნამდე იყავი — უკვე არჩეულ მუხლზე გადასვლის შემდეგ (2026-12-10). ამრჩევის დროს ეს
  // გამორთულია; მერე ისევ ირთვება, რომ სხვა გვერდიდან დაბრუნებისას კითხვის ადგილი არ დაიკარგოს.
  const RESTORE_DELAY = 1000;
  let restoreTimer = 0;
  function browserRestore(on) {
    clearTimeout(restoreTimer);
    if (!('scrollRestoration' in history)) return;
    if (on) restoreTimer = setTimeout(function () { history.scrollRestoration = 'auto'; }, RESTORE_DELAY);
    else history.scrollRestoration = 'manual';
  }

  // opener — ღილაკი, რომელმაც გახსნა (ტელეფონზე ზოლის „წიგნი თავი:მუხლი",
  // კომპიუტერზე წიგნის ველი); დახურვისას ფოკუსი მას უბრუნდება
  function openPicker(opener) {
    if (!els.picker || pickerOpen()) return;
    closePops();
    pick.opener = opener && opener.nodeType === 1 ? opener : els.mRef;
    pick.book = state.book;
    pick.chapter = state.chapter;
    pick.verse = barVerse || state.verse || null;
    els.picker.hidden = false;
    pick.bookOnly = isWide();
    els.picker.classList.toggle('is-wide', pick.bookOnly);
    pick.opener.setAttribute('aria-expanded', 'true');
    // ტელეფონის „უკან" ამრჩევს ხურავს და არა ბიბლიის გვერდს
    browserRestore(false); // pushState-მდე: პარამეტრი იმ ჩანაწერს ეკუთვნის, რომელსაც ვუბრუნდებით
    try {
      history.pushState({ biblePicker: true }, '', location.href);
      pick.pushed = true;
    } catch (e) {
      pick.pushed = false;
    }
    showStep('book');
    els.pickerBack.focus({ preventScroll: true });
  }

  // then — რაც დახურვის შემდეგ ხდება (მაგ. ახალი თავის ჩატვირთვა). history.back()
  // ასინქრონულია: თუ ჩატვირთვა მანამდე შეცვლიდა მისამართს, უკან დაბრუნება
  // ძველ მისამართს აღადგენდა. ამიტომ popstate-ს ველოდებით.
  function closePicker(then) {
    if (!pickerOpen()) return;
    if (pick.pushed) {
      pick.after = then || null;
      history.back();
    } else {
      finishClose(then);
    }
  }

  function finishClose(then) {
    pick.pushed = false;
    pick.after = null;
    pick.seq++;
    els.picker.hidden = true;
    browserRestore(true);
    const opener = pick.opener || els.mRef;
    opener.setAttribute('aria-expanded', 'false');
    if (then) then();
    else opener.focus({ preventScroll: true });
  }

  function pickerMsg(body, text) {
    const p = document.createElement('p');
    p.className = 'bible-picker__msg';
    p.textContent = text;
    body.appendChild(p);
    return p;
  }

  function pickerFetch(seq, body, book, chapter, render) {
    const msg = pickerMsg(body, 'იტვირთება…');
    fetchChapter(state.version, book, chapter).then(function (data) {
      if (seq !== pick.seq) return;
      msg.remove();
      render(data);
    }, function () {
      if (seq !== pick.seq) return;
      msg.textContent = 'ვერ ჩაიტვირთა. ';
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'bible-status__btn';
      retry.textContent = 'სცადე თავიდან';
      retry.addEventListener('click', function () { showStep(pick.step); });
      msg.appendChild(retry);
    });
  }

  // არჩეული ელემენტი სიის შუაში
  function centerIn(body, el) {
    if (el) body.scrollTop = Math.max(0, el.offsetTop - body.clientHeight / 2 + el.offsetHeight / 2);
  }

  // წიგნების ჯგუფები ამრჩევში — თითო ჯგუფი თავისი ფერით (თომა, 2026-12-09;
  // ფერები pages/bible.html-ში, .bible-picker__cell[data-g]). ნომრები საიტის რიგითაა:
  // საქმეების (44) შემდეგ იაკობი–იუდა (45–51), მერე რომაელები–ებრაელები (52–65).
  const BOOK_GROUPS = [
    [5, 'law'], [17, 'history'], [22, 'wisdom'], [27, 'prophets'], [39, 'minor'],
    [43, 'gospels'], [44, 'acts'], [51, 'general'], [65, 'paul'], [66, 'rev']
  ];
  function bookGroup(n, cell) {
    for (let i = 0; i < BOOK_GROUPS.length; i++) {
      if (n <= BOOK_GROUPS[i][0]) { cell.setAttribute('data-g', BOOK_GROUPS[i][1]); break; }
    }
    return cell;
  }

  // ერთი უჯრა ბადეში; არჩეული (სადაც ახლა ხარ ან რაც აირჩიე) — ოქროსფერი
  function pickerCell(label, current, onPick, title) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'bible-picker__cell' + (current ? ' is-current' : '');
    if (current) b.setAttribute('aria-current', 'true');
    if (title) b.setAttribute('aria-label', title);
    b.textContent = label;
    b.addEventListener('click', onPick);
    return b;
  }

  function renderBooks(body) {
    if (!state.books.length) {
      pickerMsg(body, 'იტვირთება…');
      return;
    }
    [
      { label: 'ძველი აღთქმა', from: 1, to: NT_START - 1 },
      { label: 'ახალი აღთქმა', from: NT_START, to: 66 }
    ].forEach(function (g) {
      const head = document.createElement('p');
      head.className = 'bible-picker__head';
      head.textContent = g.label;
      body.appendChild(head);
      const grid = document.createElement('div');
      grid.className = 'bible-picker__grid bible-picker__grid--books';
      for (let n = g.from; n <= g.to && n <= state.books.length; n++) {
        grid.appendChild(bookGroup(n, pickerCell(bookLabel(n), n === pick.book, function () {
          // კომპიუტერზე მხოლოდ წიგნი ირჩევა (თომა) — 1-ლ თავზე გადადის, თავს/მუხლს
          // ზედა ზოლის ველები ირჩევს; იგივე წიგნი — უბრალოდ იხურება
          if (pick.bookOnly) {
            if (n === state.book) closePicker();
            else choose(n, 1, null);
            return;
          }
          pick.book = n;
          pick.chapter = null;
          pick.verse = null;
          // ერთთავიანი წიგნი (აბდია, ფილიმონი, 2–3 იოანე, იუდა) — პირდაპირ მუხლებზე
          if (PRINTED_CHAPTERS[n - 1] === 1) {
            pick.chapter = 1;
            showStep('verse');
          } else {
            showStep('chapter');
          }
        }, state.books[n - 1])));
      }
      body.appendChild(grid);
    });
    centerIn(body, body.querySelector('.is-current'));
  }

  function renderNums(body, nums, current, onPick, kind) {
    const grid = document.createElement('div');
    grid.className = 'bible-picker__grid bible-picker__grid--' + kind;
    // nums — რიცხვები ან { n, label } („26–27“ გაერთიანებული მუხლისთვის)
    nums.forEach(function (x) {
      const n = typeof x === 'number' ? x : x.n;
      grid.appendChild(pickerCell(typeof x === 'number' ? String(x) : x.label, n === current, function () { onPick(n); }));
    });
    body.appendChild(grid);
    centerIn(body, grid.querySelector('.is-current'));
  }

  // ზედა ზოლი: „იგ 19 : 14“ — მიმდინარე ნაბიჯი მსხვილად. ჯერ აურჩეველი არ ჩანს,
  // მიმდინარე ნაბიჯზე კი მის ადგილას სიტყვა დგას („მათ თავი“, „მათ 5 : მუხლი“).
  function syncPickerBar() {
    const vals = {
      book: bookLabel(pick.book),
      chapter: pick.chapter ? String(pick.chapter) : (pick.step === 'chapter' ? 'თავი' : ''),
      verse: pick.verse ? String(pick.verse) : (pick.step === 'verse' ? 'მუხლი' : '')
    };
    // კომპიუტერზე ზოლში მხოლოდ წიგნია („რომაელთა მიმართ")
    if (pick.bookOnly) vals.chapter = vals.verse = '';
    els.pickerCrumbs.forEach(function (c) {
      const s = c.getAttribute('data-step');
      const on = s === pick.step;
      c.textContent = vals[s];
      c.hidden = !vals[s];
      c.classList.toggle('is-active', on);
      c.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    els.pickerColon.hidden = !vals.verse;
    els.pickerDots.forEach(function (d) {
      d.classList.toggle('is-active', d.getAttribute('data-step') === pick.step);
    });
    els.pickerBack.setAttribute('aria-label', pick.step === 'book' ? 'დახურვა' : 'უკან');
    els.pickerGo.setAttribute('aria-label', 'გადასვლა: ' + titleFor(pick.book, pick.chapter || 1)
      + (pick.verse ? ':' + pick.verse : ''));
  }

  function showStep(step) {
    if (step === 'verse' && !pick.chapter) step = 'chapter';
    pick.step = step;
    const seq = ++pick.seq;
    syncPickerBar();
    const body = els.pickerBody;
    body.innerHTML = '';
    body.scrollTop = 0;
    if (step === 'book') {
      renderBooks(body);
      return;
    }

    if (step === 'chapter') {
      const count = PRINTED_CHAPTERS[pick.book - 1] || (pick.book === state.book ? state.chapters : 0);
      const done = function (n) {
        renderNums(body, Array.from({ length: n }, function (_, i) { return i + 1; }), pick.chapter, function (c) {
          pick.chapter = c;
          pick.verse = null;
          showStep('verse');
        }, 'chapters');
      };
      if (count) done(count);
      else pickerFetch(seq, body, pick.book, 1, function (data) { done(data.chapters); });
      return;
    }

    const pickVerse = function (n) {
      pick.verse = n;
      choose(pick.book, pick.chapter, n);
    };
    // მუხლების ციფრები მაშინვე, ცხრილიდან; თავი კი ფონზე იტვირთება, რომ მუხლის არჩევისას მზად იყოს
    const known = verseCount(state.version, pick.book, pick.chapter);
    if (known) {
      const m = mergedIn(state.version, pick.book, pick.chapter);
      renderNums(body, Array.from({ length: known }, function (_, i) {
        return m && i + 1 === m[0] ? { n: m[0], label: m[0] + '–' + m[1] } : i + 1;
      }), pick.verse, pickVerse, 'verses');
      fetchChapter(state.version, pick.book, pick.chapter).catch(function () {});
      return;
    }
    pickerFetch(seq, body, pick.book, pick.chapter, function (data) {
      const nums = verseItems(data.verses);
      if (!nums.length) {
        pickerMsg(body, 'ამ თარგმანში ეს თავი არ არის — აირჩიე სხვა თარგმანი.');
        return;
      }
      renderNums(body, nums, pick.verse, pickVerse, 'verses');
    });
  }

  // ‹ — წინა ნაბიჯი; წიგნების ნაბიჯზე ამრჩევი იხურება
  function pickerBack() {
    const i = STEPS.indexOf(pick.step);
    if (i > 0) showStep(STEPS[i - 1]);
    else closePicker();
  }

  // გასმით შემდეგ ნაბიჯზე: თავებზე ყოველთვის, მუხლებზე — თუ თავი უკვე არჩეულია
  function pickerForward() {
    if (pick.step === 'book') showStep('chapter');
    else if (pick.step === 'chapter' && pick.chapter) showStep('verse');
  }

  // „გადასვლა ›“ — რაც აქამდე აირჩიე: წიგნი (1-ლი თავი), თავი (თავიდან) ან მუხლი.
  // არაფერი შეგიცვლია — უბრალოდ იხურება, იქვე რჩები.
  function pickerGo() {
    const chapter = pick.chapter || 1;
    if (pick.book === state.book && chapter === state.chapter && (pick.verse || null) === (barVerse || null)) {
      closePicker();
      return;
    }
    choose(pick.book, chapter, pick.verse);
  }

  function choose(book, chapter, verse) {
    closePicker(function () { goTo(book, chapter, verse); });
  }

  // ამრჩევიდან და საძიებოდან (bible-search.js)
  function goTo(book, chapter, verse) {
    const same = book === state.book && chapter === state.chapter && els.text.children.length;
    if (same) {
      if (verse) {
        highlightVerse(verse, true);
      } else {
        state.verse = null;
        scrollToReader();
      }
      savePosition();
      syncDropdowns();
      return;
    }
    state.book = book;
    state.chapter = chapter;
    state.verse = verse || null;
    load({ scroll: !verse });
  }

  // გასმა მარცხნივ — შემდეგი თავი, მარჯვნივ — წინა. მხოლოდ მკაფიო
  // ჰორიზონტალური მოძრაობა ითვლება, რომ ჩვეულებრივ სქროლს არ შეეშალოს.
  function bindSwipe() {
    let sx = 0;
    let sy = 0;
    let st = 0;
    let on = false;
    els.bookView.addEventListener('touchstart', function (e) {
      on = false;
      if (isWide() || e.touches.length !== 1) return;
      const t = e.touches[0];
      // ეკრანის კიდიდან დაწყებული გასმა ბრაუზერის „უკან"-ია — მას არ ვეხებით
      if (t.clientX < 24 || t.clientX > window.innerWidth - 24) return;
      sx = t.clientX;
      sy = t.clientY;
      st = Date.now();
      on = true;
    }, { passive: true });
    els.bookView.addEventListener('touchend', function (e) {
      if (!on) return;
      on = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - sx;
      const dy = t.clientY - sy;
      if (Date.now() - st > 800 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
      if (sheet.root && !sheet.root.hidden) return;
      const sel = window.getSelection && window.getSelection();
      if (sel && !sel.isCollapsed) return;
      stepChapter(dx < 0 ? 1 : -1, { scroll: true, slide: dx < 0 ? 1 : -1 });
    }, { passive: true });
    els.bookView.addEventListener('touchcancel', function () { on = false; }, { passive: true });
  }

  function bindMobile() {
    if (!els.mbar || !els.picker) return;

    VERSIONS.forEach(function (v) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'bible-pop__opt';
      b.setAttribute('role', 'menuitemradio');
      b.dataset.value = v.id;
      const code = document.createElement('span');
      code.className = 'bible-pop__code';
      code.textContent = v.code;
      const name = document.createElement('span');
      name.className = 'bible-pop__name';
      name.textContent = v.short;
      b.appendChild(code);
      b.appendChild(name);
      b.addEventListener('click', function () {
        closePops(true);
        if (els.version.value === v.id) return;
        els.version.value = v.id;
        els.version.dispatchEvent(new Event('change'));
      });
      els.versionPop.appendChild(b);
    });

    // ⋮ მენიუს მასალებს (შესავალი, რუკები, სიმფონია) bible-commentary.js ხსნის — მენიუ კი იხურება
    Array.prototype.forEach.call(els.settingsPop.querySelectorAll('.bc-tool'), function (b) {
      b.addEventListener('click', function () { closePops(); });
    });
    els.mVersion.addEventListener('click', function () { togglePop(els.versionPop, els.mVersion); });
    els.mMore.addEventListener('click', function () { togglePop(els.settingsPop, els.mMore); });
    els.mRef.addEventListener('click', openPicker);
    document.addEventListener('pointerdown', function (e) {
      if (openPop && !openPop.pop.contains(e.target) && !openPop.btn.contains(e.target)) closePops();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') return;
      // preventDefault — ნიშანი bible-commentary.js-ს: ეს Escape უკვე გამოყენებულია
      if (pickerOpen()) { e.preventDefault(); closePicker(); }
      else if (openPop) { e.preventDefault(); closePops(true); }
    });

    els.pickerBack.addEventListener('click', pickerBack);
    els.pickerGo.addEventListener('click', pickerGo);
    // კომპიუტერზე (.is-wide) სიის გარეთ, ცარიელ ადგილზე დაჭერა სიას ხურავს (თომა, 2026-12-09):
    // გვერდითა და ქვედა ცარიელი არე (თავად body) და ბადის ცარიელი უჯრები (თავად grid)
    els.pickerBody.addEventListener('click', function (e) {
      if (!els.picker.classList.contains('is-wide')) return;
      const t = e.target;
      if (t === els.pickerBody || (t.classList && t.classList.contains('bible-picker__grid'))) closePicker();
    });
    // „იგ 19 : 14“-ის ნაწილზე დაჭერა იმ ნაბიჯზე გადაგიყვანს
    els.pickerCrumbs.forEach(function (c) {
      c.addEventListener('click', function () { showStep(c.getAttribute('data-step')); });
    });
    // ნაბიჯებს შორის გასმა: მარცხნივ — შემდეგი, მარჯვნივ — წინა (როგორც სამი წერტილი გვიჩვენებს)
    let px = 0;
    let py = 0;
    let pt = 0;
    els.pickerBody.addEventListener('touchstart', function (e) {
      const t = e.touches[0];
      px = t.clientX;
      py = t.clientY;
      pt = e.touches.length === 1 && t.clientX > 24 && t.clientX < window.innerWidth - 24 ? Date.now() : 0;
    }, { passive: true });
    els.pickerBody.addEventListener('touchend', function (e) {
      if (!pt) return;
      const t = e.changedTouches[0];
      const dx = t.clientX - px;
      const dy = t.clientY - py;
      if (Date.now() - pt > 800 || Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
      if (dx < 0) pickerForward();
      else if (pick.step !== 'book') pickerBack(); // წიგნებზე გასმა ამრჩევს არ ხურავს
    }, { passive: true });
    window.addEventListener('popstate', function () {
      if (pickerOpen() && pick.pushed) finishClose(pick.after);
    });

    window.addEventListener('scroll', scheduleTrack, { passive: true });
    window.addEventListener('resize', scheduleTrack);
    bindSwipe();
    syncBar();
  }

  function bind() {
    els.version.addEventListener('change', function () {
      state.version = VERSIONS.find(function (v) { return v.id === els.version.value; }) || VERSIONS[0];
      if (state.version.ntOnly && state.book < NT_START) {
        state.book = NT_START;
        state.chapter = 1;
        state.verse = null;
      }
      load();
    });
    els.book.addEventListener('change', function () {
      state.book = Number(els.book.value) || 1;
      state.chapter = 1;
      state.verse = null;
      load();
    });
    els.chapter.addEventListener('change', function () {
      state.chapter = Number(els.chapter.value) || 1;
      state.verse = null;
      load();
    });
    els.verse.addEventListener('change', function () {
      highlightVerse(Number(els.verse.value) || null, true);
      savePosition();
    });
    els.prev.addEventListener('click', function () { stepChapter(-1); });
    els.next.addEventListener('click', function () { stepChapter(1); });
    els.prevBottom.addEventListener('click', function () { stepChapter(-1, { scroll: true }); });
    els.nextBottom.addEventListener('click', function () { stepChapter(1, { scroll: true }); });

    els.themes.forEach(function (b) {
      b.addEventListener('click', function () { applyTheme(b.getAttribute('data-theme')); });
    });

    let font = applyFont(savedFont());
    els.fontDown.addEventListener('click', function () { font = applyFont(font - 1); });
    els.fontUp.addEventListener('click', function () { font = applyFont(font + 1); });
    els.fontSteps.forEach(function (b) {
      b.addEventListener('click', function () { font = applyFont(font + Number(b.getAttribute('data-font-step'))); });
    });

    document.addEventListener('keydown', function (e) {
      if (e.target.matches('input, select, textarea') || e.altKey || e.ctrlKey || e.metaKey) return;
      // გახსნილი სიის ან გაზიარების ფურცლის ქვეშ გვერდი არ უნდა გადაიფურცლოს.
      if (openDropdown || (sheet.root && !sheet.root.hidden) || pickerOpen()) return;
      if (e.key === 'ArrowLeft') stepChapter(-1, { scroll: true });
      if (e.key === 'ArrowRight') stepChapter(1, { scroll: true });
    });

    // ტელეფონსა და კომპიუტერს შორის გადასვლისას (მაგ. ეკრანის მობრუნება)
    // ასოების ზომაც თავისი რეჟიმისა ბრუნდება.
    function onModeChange() {
      closePops();
      if (pickerOpen()) closePicker();
      font = applyFont(savedFont());
      syncBar();
    }
    if (WIDE_MQ.addEventListener) WIDE_MQ.addEventListener('change', onModeChange);
    else if (WIDE_MQ.addListener) WIDE_MQ.addListener(onModeChange);

    window.addEventListener('hashchange', function () {
      const h = readHash();
      if (!h.book) return;
      state.version = VERSIONS.find(function (v) { return v.id === h.version; }) || state.version;
      state.book = Math.min(Math.max(h.book, 1), 66);
      state.chapter = h.chapter || 1;
      state.verse = h.verse || null;
      load();
    });
  }

  function init() {
    fill(els.version, VERSIONS.map(function (v) {
      return { value: v.id, label: v.short };
    }), VERSIONS[0].id);
    applyTheme((function () { try { return localStorage.getItem(THEME_KEY); } catch (e) { return null; } })());
    makeDropdown(els.version, { name: 'version', label: 'თარგმანი' });
    makeDropdown(els.book, { name: 'book', label: 'წიგნი', picker: true });
    makeDropdown(els.chapter, { name: 'chapter', label: 'თავი', grid: true });
    makeDropdown(els.verse, { name: 'verse', label: 'მუხლი', grid: true, reselect: true });
    bind();
    bindSheet();
    bindMobile();

    const h = readHash();
    const saved = readSaved();
    state.version = VERSIONS.find(function (v) { return v.id === (h.version || saved.version); }) || VERSIONS[0];
    // პირველად მოსულს იოანეს სახარება ხვდება.
    state.book = Math.min(Math.max(h.book || saved.book || 43, 1), 66);
    state.chapter = h.chapter || (h.book ? 1 : saved.chapter) || 1;
    state.verse = h.verse || null;
    setStatus('იტვირთება…');
    load();
  }

  // განმარტებების ფენისთვის (bible-commentary.js)
  window.efckBible = { state: state, verseText: verseText, verseRef: verseRef, fetchChapter: fetchChapter };
  // საძიებოსთვის (bible-search.js)
  window.efckBible.search = {
    dataUrl: LOCAL_DATA, names: BOOK_NAMES, abbr: BOOK_ABBR, chapters: PRINTED_CHAPTERS,
    verseCount: function (book, chapter) {
      const m = mergedIn(state.version, book, chapter);
      return verseCount(state.version, book, chapter) + (m ? m[1] - m[0] : 0);
    },
    shortName: function (book) { return BAR_NAMES[book] || BOOK_NAMES[book - 1].replace(/\s+მიმართ$/, ''); },
    bookGroup: bookGroup, goTo: goTo, browserRestore: browserRestore, closePops: closePops, copyText: copyText, toast: toast
  };
  // პირველ ჩატვირთვაზე განმარტებების ფენა (bible-commentary.js) ჯერ არ არის — ის თავისი ჩატვირთვისთანავე
  // იწყებს ამ თავის მასალას (B.prefetch), ტექსტის პარალელურად; load() კი ტექსტის მოსვლის შემდეგ იმავე
  // მოთხოვნას ელოდება. (DOMContentLoaded-ზე გადატანა script.js-ის დიდ დამმუშავებელს აცდევინებდა.)
  init();
})();
