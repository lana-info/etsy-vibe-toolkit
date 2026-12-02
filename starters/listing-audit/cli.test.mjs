import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv, auditRows, formatReport } from './cli.mjs';

test('CSV с кавычками и запятыми внутри поля', () => {
  const csv = 'title,description,tags,price\n"Invite, editable","Text, with comma","a|b",5\n';
  const rows = parseCsv(csv);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].title, 'Invite, editable');
  assert.equal(rows[0].description, 'Text, with comma');
  assert.equal(rows[0].price, '5');
});

test('CSV с экранированными кавычками', () => {
  const csv = 'title,description\n"Say ""hi""","ok"\n';
  const [row] = parseCsv(csv);
  assert.equal(row.title, 'Say "hi"');
});

test('без тегов листинг всё равно проверяется', () => {
  const rows = parseCsv('title,description,tags,price\nName,"Long enough description with format PDF and what you get inside",,9\n');
  const [audit] = auditRows(rows);
  assert.ok(audit.result.findings.some((f) => f.id === 'tags_empty'));
});

test('отчёт содержит средний балл и таблицу', () => {
  const rows = parseCsv('title,description,tags,price\nA,short,,9\n');
  const report = formatReport(auditRows(rows));
  assert.match(report, /Средняя оценка/);
  assert.match(report, /\| # \| Листинг \|/);
});

test('вертикальная черта в названии не ломает таблицу отчёта', () => {
  const rows = parseCsv('title,description,tags,price\n"A | B | C",short,,5\n');
  const report = formatReport(auditRows(rows));
  const tableRow = report.split('\n').find((l) => l.startsWith('| 1 |'));
  assert.ok(tableRow, 'строка с листингом есть в отчёте');
  const columns = tableRow.split(/(?<!\\)\|/).filter((c) => c.trim() !== '');
  assert.equal(columns.length, 5, `колонок: ${columns.length} в строке ${tableRow}`);
});

test('отчёт не падает на пустом наборе', () => {
  const report = formatReport([]);
  assert.match(report, /Листингов: 0/);
});
