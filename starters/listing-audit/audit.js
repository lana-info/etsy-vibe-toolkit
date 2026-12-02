// Аудит листинга Etsy по правилам кампании.
// Работает без интернета и без API-ключей: достаточно открыть index.html
// двойным кликом или запустить тесты в Node.
//
// Лимиты Etsy (название до 140 символов, до 13 тегов, тег до 20 символов)
// взяты из Seller Handbook. Ставки и правила площадки меняются — сверяйте
// официальные страницы перед публикацией.
//
// Файл специально написан без модулей: так он работает и в браузере по двойному
// клику (file://), и в Node для тестов.

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EtsyAudit = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

const LIMITS = {
  titleMax: 140,
  titleMinUseful: 40,
  tagsMax: 13,
  tagMaxLen: 20,
  descriptionMinUseful: 300,
};

const SEVERITY_WEIGHT = { blocker: 12, warning: 6, hint: 2 };

const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;

const INCLUDED_WORDS = [
  'входит', 'вход', 'вы получите', 'что вы получите', 'состав', 'комплект',
  'includes', 'what you get', 'what you will get', 'you will receive',
  'package includes', 'included',
];

const FORMAT_WORDS = [
  'pdf', 'jpg', 'jpeg', 'png', 'svg', 'zip', 'dxf', 'eps', 'psd', 'mp4',
  'px', 'dpi', 'размер', 'формат', 'разрешение', 'size', 'format',
  'resolution', 'dimensions', 'inch', 'см',
];

function normalizeTitle(title) {
  return (title || '').trim();
}

function words(text) {
  return (text || '')
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length > 1);
}

function countBy(list) {
  const map = new Map();
  for (const item of list) map.set(item, (map.get(item) || 0) + 1);
  return map;
}

// Экранирование для вставки текста в HTML: название листинга — это пользовательский
// ввод, и тег вида <img onerror=...> не должен исполняться в интерфейсе.
function escapeHtml(value) {
  return String(value == null ? '' : value).replace(/[&<>"']/g, (ch) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
  }[ch]));
}

function isUpperWord(word) {
  return word.length > 2 && word === word.toUpperCase() && /\p{L}/u.test(word);
}

/**
 * @param {{title?: string, description?: string, tags?: string[], price?: number|string}} listing
 * @returns {{score: number, grade: string, findings: Array<object>, stats: object}}
 */
function auditListing(listing = {}) {
  const title = normalizeTitle(listing.title);
  const description = (listing.description || '').trim();
  const tags = (listing.tags || []).map((t) => (t || '').trim()).filter(Boolean);
  const price = Number(listing.price);

  const findings = [];
  const add = (id, severity, area, message, fix) =>
    findings.push({ id, severity, area, message, fix });

  // --- Название ---------------------------------------------------------
  if (!title) {
    add('title_empty', 'blocker', 'title', 'Названия нет.', 'Напишите, что это за товар и для кого, главный запрос — в начале.');
  } else {
    if (title.length > LIMITS.titleMax) {
      add('title_too_long', 'blocker', 'title',
        `Название длиннее ${LIMITS.titleMax} символов (${title.length}) — Etsy обрежет хвост.`,
        'Уберите повторы и общие слова, оставьте то, что покупатель ищет.');
    }
    if (title.length < LIMITS.titleMinUseful) {
      add('title_short', 'hint', 'title',
        `Название короче ${LIMITS.titleMinUseful} символов (${title.length}).`,
        'Добавьте 2–3 конкретных запроса: тип товара, повод, для кого.');
    }
    const capsWords = title.split(/\s+/).filter(isUpperWord);
    if (capsWords.length >= 2) {
      add('title_caps', 'warning', 'title',
        `Слова капсом: ${capsWords.slice(0, 3).join(', ')}.`,
        'Капс не помогает в поиске и мешает читать. Оставьте обычный регистр.');
    }
    const repeated = [...countBy(words(title)).entries()].filter(([, n]) => n >= 3);
    if (repeated.length) {
      add('title_repeats', 'warning', 'title',
        `Слова повторяются 3+ раз: ${repeated.map(([w, n]) => `${w}×${n}`).join(', ')}.`,
        'Повтор одного слова не расширяет охват. Замените повторы другими запросами.');
    }
    if ((title.match(/\|/g) || []).length > 3) {
      add('title_pipes', 'hint', 'title', 'Слишком много разделителей «|».',
        '2–3 разделителя максимум, иначе название превращается в список.');
    }
    if (EMOJI.test(title)) {
      add('title_emoji', 'warning', 'title', 'В названии есть эмодзи.',
        'Эмодзи съедают символы и мешают читать в выдаче. Уберите.');
    }
  }

  // --- Теги -------------------------------------------------------------
  if (tags.length === 0) {
    add('tags_empty', 'blocker', 'tags', 'Тегов нет.', 'Заполните все 13 тегов — это бесплатные входы в поиск.');
  } else {
    if (tags.length < LIMITS.tagsMax) {
      add('tags_few', 'warning', 'tags',
        `Заполнено ${tags.length} из ${LIMITS.tagsMax} тегов.`,
        'Пустой слот — потерянная возможность. Добавьте тег под другой запрос.');
    }
    if (tags.length > LIMITS.tagsMax) {
      add('tags_over', 'warning', 'tags',
        `Тегов ${tags.length}, а Etsy принимает максимум ${LIMITS.tagsMax}.`,
        'Лишние теги не сохранятся. Уберите самые слабые.');
    }
    const longTags = tags.filter((t) => t.length > LIMITS.tagMaxLen);
    if (longTags.length) {
      add('tags_too_long', 'blocker', 'tags',
        `Теги длиннее ${LIMITS.tagMaxLen} символов: ${longTags.join(', ')}.`,
        'Etsy не сохранит такой тег. Сократите до 1–2 слов.');
    }
    const dupTags = [...countBy(tags.map((t) => t.toLowerCase())).entries()].filter(([, n]) => n > 1);
    if (dupTags.length) {
      add('tags_duplicate', 'warning', 'tags',
        `Повторяющиеся теги: ${dupTags.map(([t]) => t).join(', ')}.`,
        'Дубликат тега не усиливает запрос. Поставьте другой.');
    }
    const tagWordCount = countBy(tags.flatMap((t) => words(t)));
    const overloaded = [...tagWordCount.entries()].filter(([, n]) => n >= 6);
    if (overloaded.length) {
      add('tags_word_stuffing', 'warning', 'tags',
        `Одно и то же слово в 6+ тегах: ${overloaded.map(([w, n]) => `${w}×${n}`).join(', ')}.`,
        'Повторяющееся слово открывает ту же дверь. Замените 2–3 тега другими запросами.');
    }
    const cyrillicTags = tags.filter((t) => /[а-яё]/i.test(t));
    if (cyrillicTags.length) {
      add('tags_cyrillic', 'hint', 'tags',
        'В тегах есть кириллица — это не сработает для англоязычного покупателя.',
        'Пишите теги на языке рынка, где продаёте.');
    }
    const spacedTags = tags.filter((t) => t !== t.replace(/\s+/g, ' '));
    if (spacedTags.length) {
      add('tags_whitespace', 'hint', 'tags', 'В тегах лишние пробелы.', 'Уберите двойные пробелы — символы тратятся впустую.');
    }
  }

  // --- Описание ---------------------------------------------------------
  const lowerDescription = description.toLowerCase();
  if (!description) {
    add('description_empty', 'blocker', 'description', 'Описания нет.',
      'Первые 2–3 предложения: что это, для кого, что получит покупатель.');
  } else {
    if (description.length < LIMITS.descriptionMinUseful) {
      add('description_short', 'warning', 'description',
        `Описание короткое (${description.length} символов).`,
        'Добавьте: что входит, размеры/формат, как использовать, чего ждать.');
    }
    if (!INCLUDED_WORDS.some((w) => lowerDescription.includes(w))) {
      add('description_no_included', 'hint', 'description',
        'Не видно блока «что входит в набор».',
        'Добавьте список: сколько файлов, какого формата, что внутри.');
    }
    if (!FORMAT_WORDS.some((w) => lowerDescription.includes(w))) {
      add('description_no_format', 'hint', 'description',
        'Не указан формат или размер файлов.',
        'Напишите формат и разрешение — это снимает половину вопросов до покупки.');
    }
    if (/\b(бесплатн\w* доставк\w*|free shipping)\b/i.test(description) && price > 0) {
      add('description_shipping_claim', 'warning', 'description',
        'В тексте обещана бесплатная доставка.',
        'Условия доставки задаются в настройках листинга, а не в тексте. Уберите обещание, если его нет.');
    }
  }

  // --- Цена -------------------------------------------------------------
  if (!Number.isFinite(price) || price <= 0) {
    add('price_invalid', 'blocker', 'price', 'Цена не указана или равна нулю.',
      'Поставьте цену в валюте магазина — без неё листинг не опубликовать.');
  }

  // --- Итог -------------------------------------------------------------
  const penalty = findings.reduce((sum, f) => sum + SEVERITY_WEIGHT[f.severity], 0);
  const score = Math.max(0, Math.min(100, 100 - penalty));
  const grade = score >= 90 ? 'готово' : score >= 70 ? 'почти готово' : 'нужно переделать';

  const order = { blocker: 0, warning: 1, hint: 2 };
  findings.sort((a, b) => order[a.severity] - order[b.severity]);

  return {
    score,
    grade,
    findings,
    stats: {
      titleLength: title.length,
      tagsCount: tags.length,
      descriptionLength: description.length,
      blockers: findings.filter((f) => f.severity === 'blocker').length,
      warnings: findings.filter((f) => f.severity === 'warning').length,
      hints: findings.filter((f) => f.severity === 'hint').length,
    },
  };
}

return { auditListing, LIMITS, escapeHtml };
});
