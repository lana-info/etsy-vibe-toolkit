import test from 'node:test';
import assert from 'node:assert/strict';
import auditModule from './audit.js';

const { auditListing, LIMITS, escapeHtml } = auditModule;

const goodListing = {
  title: 'Watercolor Baby Shower Invitation Template, Editable Printable, Instant Download',
  description:
    'Watercolor baby shower invitation you can edit in Canva and print at home. ' +
    'What you get: one PDF with an edit link, one JPG for mobile invites, ' +
    'one PDF with a print sheet. Size 5x7 inch, resolution 300 dpi, format A2 and US Letter. ' +
    'Edit the text, save and print. No printed item is shipped. ' +
    'If you need another size or wording, write to me before ordering and I will adjust the file.',
  tags: [
    'baby shower invite', 'watercolor invite', 'editable template', 'printable invite',
    'instant download', 'baby shower', 'girl baby shower', 'boy baby shower',
    'canva template', 'shower invitation', 'digital invite', 'baby party', '5x7 invite',
  ],
  price: 6,
};

test('хороший листинг проходит без блокеров', () => {
  const r = auditListing(goodListing);
  assert.equal(r.stats.blockers, 0, JSON.stringify(r.findings));
  assert.ok(r.score >= 90, `score=${r.score}, findings=${JSON.stringify(r.findings)}`);
  assert.equal(r.grade, 'готово');
});

test('длинное название — блокер', () => {
  const r = auditListing({ ...goodListing, title: 'a'.repeat(LIMITS.titleMax + 1) });
  assert.ok(r.findings.some((f) => f.id === 'title_too_long' && f.severity === 'blocker'));
});

test('14 тегов — предупреждение о лишнем теге', () => {
  const r = auditListing({ ...goodListing, tags: [...goodListing.tags, 'extra tag'] });
  assert.ok(r.findings.some((f) => f.id === 'tags_over'), JSON.stringify(r.findings.map((f) => f.id)));
});

test('12 тегов — предупреждение о неполном наборе', () => {
  const r = auditListing({ ...goodListing, tags: goodListing.tags.slice(0, 12) });
  assert.ok(r.findings.some((f) => f.id === 'tags_few'));
});

test('тег длиннее 20 символов — блокер', () => {
  const r = auditListing({ ...goodListing, tags: ['x'.repeat(21), ...goodListing.tags.slice(1)] });
  assert.ok(r.findings.some((f) => f.id === 'tags_too_long' && f.severity === 'blocker'));
});

test('пустые поля ловятся как блокеры', () => {
  const r = auditListing({ title: '', description: '', tags: [], price: 0 });
  const ids = r.findings.map((f) => f.id);
  assert.ok(ids.includes('title_empty'));
  assert.ok(ids.includes('tags_empty'));
  assert.ok(ids.includes('description_empty'));
  assert.ok(ids.includes('price_invalid'));
  assert.equal(r.stats.blockers, 4);
  assert.ok(r.score <= 60, `score=${r.score}`);
});

test('капс и повторы в названии — предупреждения', () => {
  const r = auditListing({
    ...goodListing,
    title: 'BABY SHOWER invite baby shower baby shower invitation printable',
  });
  const ids = r.findings.map((f) => f.id);
  assert.ok(ids.includes('title_caps'));
  assert.ok(ids.includes('title_repeats'));
});

test('дубли тегов ловятся', () => {
  const tags = [...goodListing.tags];
  tags[12] = tags[0];
  const r = auditListing({ ...goodListing, tags });
  assert.ok(r.findings.some((f) => f.id === 'tags_duplicate'));
});

test('насыщение одним словом в тегах ловится', () => {
  const tags = [
    'baby invite', 'baby template', 'baby print', 'baby party', 'baby card', 'baby set',
    'shower invite', 'watercolor invite', 'editable invite', 'printable invite',
    'instant download', 'digital file', 'canva template',
  ];
  const r = auditListing({ ...goodListing, tags });
  assert.ok(r.findings.some((f) => f.id === 'tags_word_stuffing'), JSON.stringify(r.findings.map((f) => f.id)));
});

test('короткое описание даёт предупреждение', () => {
  const r = auditListing({ ...goodListing, description: 'Pretty invitation for your baby shower party, made with love.' });
  assert.ok(r.findings.some((f) => f.id === 'description_short'));
});

test('описание без «что входит» и формата даёт подсказки', () => {
  const r = auditListing({
    ...goodListing,
    description: 'Beautiful invitation for your baby shower party, made with love and care for people who like soft colours and simple wording.',
  });
  const ids = r.findings.map((f) => f.id);
  assert.ok(ids.includes('description_no_included'), JSON.stringify(ids));
  assert.ok(ids.includes('description_no_format'), JSON.stringify(ids));
});

test('эмодзи в названии — предупреждение', () => {
  const r = auditListing({ ...goodListing, title: `${goodListing.title} 🎀` });
  assert.ok(r.findings.some((f) => f.id === 'title_emoji'));
});

test('находки отсортированы: сначала блокеры', () => {
  const r = auditListing({ ...goodListing, title: 'a'.repeat(200) });
  const firstBlocker = r.findings.findIndex((f) => f.severity === 'blocker');
  const lastHint = r.findings.map((f) => f.severity).lastIndexOf('hint');
  if (firstBlocker !== -1 && lastHint !== -1) assert.ok(firstBlocker < lastHint);
});

test('HTML из пользовательского текста экранируется', () => {
  assert.equal(
    escapeHtml('<img src=x onerror=alert(1)>'),
    '&lt;img src=x onerror=alert(1)&gt;',
  );
  assert.equal(escapeHtml('a & b "c" \'d\''), 'a &amp; b &quot;c&quot; &#39;d&#39;');
  assert.equal(escapeHtml(null), '');
});

test('оценка не выходит за 0..100', () => {
  const worst = auditListing({});
  assert.ok(worst.score >= 0);
  const best = auditListing(goodListing);
  assert.ok(best.score <= 100);
});
