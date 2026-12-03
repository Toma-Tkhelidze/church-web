#!/usr/bin/env node
/**
 * რეგისტრაციის გახსნის შეტყობინება: push (OneSignal) და ელფოსტა (Brevo).
 *
 * Sanity-ში ღონისძიების სტატუსი „ღიაა“ რომ გახდება, Cloudflare-ის ვორკერი
 * ამას ამჩნევს და GitHub-ის სამუშაოს „რეგისტრაციის შეტყობინება“ უშვებს.
 * სამუშაო ამ სკრიპტს ორჯერ იძახებს:
 *
 *   --claim       Sanity-ს ადარებს data/registration-notified.json-ს,
 *                 ფაილს ანახლებს და ბეჭდავს იმ ღონისძიებებს, რომლებზეც
 *                 შეტყობინება უნდა გავიდეს. სამუშაო ფაილს ჯერ ფუშავს —
 *                 ასე ორი პარალელური გაშვება ერთსა და იმავეს ვერ გააგზავნის.
 *   --send ID…    ამ ღონისძიებებზე აგზავნის push-ს და წერილს.
 *   --dry-run     (--send-თან ერთად) ბეჭდავს, არ გზავნის.
 *
 * „დასრულდა“-ზე დაბრუნებისას ღონისძიება ფაილიდან იშლება, რომ შემდეგ
 * გახსნაზე (მაგ. მომავალ წელს) შეტყობინება ისევ წავიდეს.
 */

const fs = require('fs');
const path = require('path');
const { SITE_BASE, pushBody, sendPush } = require('./onesignal');
const { escapeHtml, fillTemplate, sendCampaign } = require('./brevo');

const FILE = path.join(__dirname, '..', 'data', 'registration-notified.json');
const TEMPLATE = path.join(__dirname, 'registration-email.html');
// api და არა apicdn: CDN-ის ქეში ახლახან გამოქვეყნებულ ცვლილებას დამალავდა.
const SANITY = 'https://f9j6xr69.api.sanity.io/v2021-10-21/data/query/production?query=';
const QUERY = '*[_type == "registrationEvent" && !(_id in path("drafts.**")) && defined(eventId)]' +
  '{eventId, title, status, dateText, detailsText, description, "imageUrl": imageUrl.asset->url}';

async function events() {
  const res = await fetch(SANITY + encodeURIComponent(QUERY));
  if (!res.ok) throw new Error('Sanity: HTTP ' + res.status);
  return (await res.json()).result || [];
}

// ფაილი არ არსებობს — ცარიელი ჩანაწერი. დაზიანებულია — ვჩერდებით: ცარიელად
// რომ ჩაგვეთვალა, ყველა ღია ღონისძიებაზე შეტყობინება ხელახლა წავიდოდა.
function readNotified() {
  let text;
  try { text = fs.readFileSync(FILE, 'utf8'); } catch (e) {
    if (e.code === 'ENOENT') return {};
    throw e;
  }
  return JSON.parse(text);
}

function link(evt) {
  return SITE_BASE + 'pages/registration.html#' + encodeURIComponent(evt.eventId);
}

function image(evt, width) {
  return evt.imageUrl ? evt.imageUrl + '?w=' + width + '&fm=jpg&q=80' : '';
}

// ერთ eventId-ს რამდენიმე დოკუმენტი შეიძლება ჰქონდეს (Sanity-ში „Duplicate“
// eventId-საც აკოპირებს). თითო ID-ზე ერთი ჩანაწერი: ღიაა, თუ ერთი მაინც ღიაა.
// სხვაგვარად ღია და დახურული ასლი ერთმანეთს აუქმებდა — ფაილი არ იცვლებოდა,
// შეტყობინება კი ყოველ 5 წუთში თავიდან იგზავნებოდა.
function byEventId(list) {
  const map = new Map();
  for (const evt of list) {
    const prev = map.get(evt.eventId);
    if (!prev || (evt.status === 'active' && prev.status !== 'active')) map.set(evt.eventId, evt);
  }
  return [...map.values()];
}

async function claim() {
  const notified = readNotified();
  const opened = [];
  for (const evt of byEventId(await events())) {
    if (evt.status === 'active' && !notified[evt.eventId]) {
      notified[evt.eventId] = { title: evt.title, at: new Date().toISOString() };
      opened.push(evt.eventId);
    } else if (evt.status !== 'active' && notified[evt.eventId]) {
      delete notified[evt.eventId];
      console.error('დაიხურა: ' + evt.eventId + ' — შემდეგ გახსნაზე ისევ გაიგზავნება.');
    }
  }
  fs.writeFileSync(FILE, JSON.stringify(notified, null, 2) + '\n');
  if (opened.length) console.error('გაიხსნა: ' + opened.join(', '));
  process.stdout.write(opened.join(' '));
}

function buildPush(evt) {
  const facts = [evt.dateText, evt.detailsText].filter(Boolean).join(' · ');
  return pushBody({
    heading: 'რეგისტრაცია გაიხსნა: ' + evt.title,
    text: (facts ? facts + '. ' : '') + 'დარეგისტრირდი!',
    url: link(evt),
    topic: 'registration-' + evt.eventId,
    image: image(evt, 1024)
  });
}

function buildMail(evt) {
  const img = image(evt, 1120);
  const values = {
    TITLE: escapeHtml(evt.title),
    DATE: escapeHtml(evt.dateText),
    DETAILS: escapeHtml(evt.detailsText),
    DESCRIPTION: escapeHtml(evt.description).replace(/\n/g, '<br>'),
    LINK: link(evt),
    IMAGE_ROW: img
      ? '<tr><td align="center" style="padding:0;"><a href="' + link(evt) + '" style="display:block;text-decoration:none;">' +
        '<img src="' + img + '" alt="" width="560" style="display:block;width:100%;max-width:560px;height:auto;border:0;"></a></td></tr>'
      : '',
    YEAR: String(new Date().getFullYear())
  };
  return {
    name: 'რეგისტრაცია — ' + evt.title,
    subject: 'რეგისტრაცია გაიხსნა: ' + evt.title,
    html: fillTemplate(fs.readFileSync(TEMPLATE, 'utf8'), values)
  };
}

// ღონისძიება გაგზავნამდე ინიშნება (--claim), ამიტომ ჩავარდნილ გაგზავნას
// შემდეგი გაშვება აღარ გაიმეორებს. წამიერი ხარვეზი (ქსელი, 5xx) რომ
// შეტყობინებას არ კარგავდეს, აქვე ვცდით კიდევ ორჯერ.
// გასაღების ან მონაცემის შეცდომას (4xx) გამეორება ვერ უშველის.
const RETRY_WAITS = [5000, 20000];

async function retry(label, fn) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fn();
    } catch (err) {
      // სტატუსი შეტყობინებაში ასე წერია: „OneSignal 400: …“, „POST /… → 400 …“.
      const status = (/(?:OneSignal |→ )(\d{3})\b/.exec(err.message) || [])[1];
      const permanent = /^4/.test(status || '') && status !== '408' && status !== '429';
      if (permanent || attempt >= RETRY_WAITS.length) throw err;
      console.error('  ' + label + ': ' + err.message + ' — ვცდი თავიდან ' + RETRY_WAITS[attempt] / 1000 + ' წამში');
      await new Promise(r => setTimeout(r, RETRY_WAITS[attempt]));
    }
  }
}

async function send(ids, dryRun) {
  const all = byEventId(await events());
  for (const id of ids) {
    const evt = all.find(e => e.eventId === id);
    if (!evt || evt.status !== 'active') {
      console.log(id + ': აღარ არის ღია — გამოტოვებულია.');
      continue;
    }
    const push = buildPush(evt);
    const mail = buildMail(evt);
    console.log('\n' + id);
    console.log('  push:    ' + push.headings.en + ' — ' + push.contents.en);
    console.log('  ბმული:   ' + push.url);
    console.log('  სურათი:  ' + (push.chrome_web_image || '—'));
    console.log('  წერილი:  ' + mail.subject + ' (' + mail.html.length + ' სიმბოლო)');
    if (dryRun) {
      console.log('  სატესტო რეჟიმი — არაფერი გაგზავნილა.');
      continue;
    }
    // ერთი არხის ჩავარდნამ მეორე არ უნდა შეაჩეროს.
    try {
      console.log('  push გაიგზავნა: ' + (await retry('push', () => sendPush(push))).id);
    } catch (err) {
      console.error('  push ვერ გაიგზავნა: ' + err.message);
      process.exitCode = 1;
    }
    try {
      console.log('  წერილი გაიგზავნა, კამპანია ' + await sendCampaign(mail, fn => retry('წერილი', fn)));
    } catch (err) {
      console.error('  წერილი ვერ გაიგზავნა: ' + err.message);
      process.exitCode = 1;
    }
  }
}

(async function main() {
  const args = process.argv.slice(2);
  try {
    if (args.includes('--claim')) return await claim();
    const i = args.indexOf('--send');
    if (i !== -1) {
      const ids = args.slice(i + 1).filter(a => !a.startsWith('--'));
      return await send(ids, args.includes('--dry-run'));
    }
    console.error('გამოყენება: --claim | --send ID… [--dry-run]');
    process.exitCode = 1;
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  }
})();
