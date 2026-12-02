#!/usr/bin/env node
// Пакетная проверка листингов из CSV.
// Запуск:  node cli.mjs listings.csv report.md
// CSV: первая строка — заголовки. Обязательные колонки: title, description, price.
// Колонка tags содержит теги через "|". Разделитель колонок — запятая, кавычки — как в обычном CSV.

import { readFileSync, writeFileSync } from 'node:fs';
import auditModule from './audit.js';

const { auditListing } = auditModule;

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i += 1; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (ch === '\r') { /* пропускаем */ }
    else cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }

  const [header, ...body] = rows.filter((r) => r.some((c) => c.trim() !== ''));
  if (!header) return [];
  const keys = header.map((h) => h.trim().toLowerCase());
  return body.map((values) => {
    const obj = {};
    keys.forEach((key, idx) => { obj[key] = (values[idx] ?? '').trim(); });
    return obj;
  });
}

export function auditRows(rows) {
  return rows.map((row, index) => {
    const tags = (row.tags || '').split('|').map((t) => t.trim()).filter(Boolean);
    const result = auditListing({
      title: row.title,
      description: row.description,
      tags,
      price: row.price,
    });
    return { index: index + 1, title: row.title || '(без названия)', result };
  });
}

export function formatReport(audits) {
  const lines = ['# Отчёт по листингам', ''];
  const avg = audits.length
    ? Math.round(audits.reduce((s, a) => s + a.result.score, 0) / audits.length)
    : 0;
  lines.push(`Листингов: ${audits.length}. Средняя оценка: ${avg}/100.`, '');

  const worst = [...audits].sort((a, b) => a.result.score - b.result.score);
  lines.push('| # | Листинг | Оценка | Ошибок | Важного |', '|---|---|---|---|---|');
  for (const a of worst) {
    // Вертикальная черта внутри названия ломает Markdown-таблицу — экранируем.
    const short = a.title.length > 60 ? `${a.title.slice(0, 59)}…` : a.title;
    const title = short.replace(/\|/g, '\\|');
    lines.push(`| ${a.index} | ${title} | ${a.result.score} | ${a.result.stats.blockers} | ${a.result.stats.warnings} |`);
  }

  lines.push('', '## Что чинить в первую очередь', '');
  for (const a of worst) {
    if (a.result.findings.length === 0) continue;
    lines.push(`### ${a.index}. ${a.title.slice(0, 70)} — ${a.result.score}/100`);
    for (const f of a.result.findings) lines.push(`- **${f.severity}**: ${f.message} → ${f.fix}`);
    lines.push('');
  }
  return lines.join('\n');
}

const isMain = process.argv[1] && process.argv[1].endsWith('cli.mjs');
if (isMain) {
  const [, , inputPath = 'listings-example.csv', outputPath = 'report.md'] = process.argv;
  let raw;
  try {
    raw = readFileSync(inputPath, 'utf8');
  } catch (error) {
    console.error(`Не удалось прочитать файл «${inputPath}».`);
    console.error('Проверьте путь и имя файла: запускать нужно из папки, где лежит CSV.');
    process.exit(1);
  }
  const rows = parseCsv(raw);
  const audits = auditRows(rows);
  const report = formatReport(audits);
  writeFileSync(outputPath, report, 'utf8');
  console.log(`Проверено листингов: ${audits.length}. Отчёт: ${outputPath}`);
  for (const a of audits) console.log(`  ${a.result.score}/100 — ${a.title.slice(0, 55)}`);
}
