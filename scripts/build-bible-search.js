/**
 * ბიბლიის საძიებოს ფაილები: data/bible/<თარგმანი>.json — მთელი თარგმანი ერთად.
 *
 * გაშვება (data/bible/<თარგმანი>/-ში ტექსტის ყოველი შესწორების შემდეგ):
 *   node scripts/build-bible-search.js
 *   node scripts/build-bible-search.js --check   — მხოლოდ ამოწმებს, ძველია თუ არა
 *
 * ფორმატი: [წიგნი][თავი][მუხლი] = ტექსტი (ყველგან 0-დან, ბეჭდური ნუმერაციით);
 * ცარიელი ტექსტი = წინა მუხლთან გაერთიანებული. რბილი დეფისი (U+00AD) ამოღებულია —
 * უხილავია და სიტყვას შუაში ყოფდა, ძებნა მას ვერ იპოვიდა.
 */
const fs = require('fs');
const path = require('path');

const DIR = path.join(__dirname, '..', 'data', 'bible');
const check = process.argv.includes('--check');
let stale = 0;

for (const version of ['2015', 'sbs2013', 'sbs2001']) {
  const books = [];
  let count = 0;
  for (let b = 1; b <= 66; b++) {
    const dir = path.join(DIR, version, String(b));
    const total = fs.readdirSync(dir).filter(f => /^\d+\.json$/.test(f)).length;
    const chapters = [];
    for (let c = 1; c <= total; c++) {
      const { v } = JSON.parse(fs.readFileSync(path.join(dir, c + '.json'), 'utf8'));
      chapters.push(v.map(([n, text], i) => {
        if (n !== i + 1) throw new Error(`${version} ${b}:${c} — მუხლი ${n}, მოსალოდნელი იყო ${i + 1}`);
        count++;
        return text.replace(/\u00AD/g, '');
      }));
    }
    books.push(chapters);
  }
  const out = path.join(DIR, version + '.json');
  const json = JSON.stringify(books);
  if (check) {
    const ok = fs.existsSync(out) && fs.readFileSync(out, 'utf8') === json;
    if (!ok) stale++;
    console.log(version, ok ? 'განახლებულია' : 'ძველია — გაუშვი build-bible-search.js');
  } else {
    fs.writeFileSync(out, json);
    console.log(version, count, 'მუხლი', require('zlib').gzipSync(json).length, 'ბაიტი შეკუმშული');
  }
}
process.exit(stale ? 1 : 0);
