// Экономика листинга Etsy: сколько остаётся после комиссий, рекламы и себестоимости.
// Ставки по умолчанию — примерные для магазина в США. Это учебный шаблон:
// проверьте свои ставки в Etsy Seller Handbook и в кабинете платежей.
// Файл без модулей: работает и по двойному клику в браузере, и в Node.

(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else root.EtsyMargin = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

const DEFAULT_RATES = {
  transaction: 0.065,     // комиссия за транзакцию
  payment: 0.03,          // обработка платежа, %
  paymentFixed: 0.25,     // обработка платежа, фикс за заказ
  listing: 0.20,          // плата за листинг
  offsiteAds: 0,          // 0.12 / 0.15 — если подключена внешняя реклама
};

const round2 = (n) => Math.round(n * 100) / 100;

/**
 * @param {{price:number, shippingCharged?:number, shippingCost?:number,
 *          productCost?:number, rates?:Partial<typeof DEFAULT_RATES>}} input
 */
function calculateNet(input) {
  const rates = { ...DEFAULT_RATES, ...(input.rates || {}) };
  const price = Number(input.price) || 0;
  const shippingCharged = Number(input.shippingCharged) || 0;
  const shippingCost = Number(input.shippingCost) || 0;
  const productCost = Number(input.productCost) || 0;

  const gross = price + shippingCharged;
  const transactionFee = gross * rates.transaction;
  const paymentFee = gross * rates.payment + rates.paymentFixed;
  const offsiteFee = gross * rates.offsiteAds;
  const listingFee = rates.listing;

  const fees = {
    transaction: round2(transactionFee),
    payment: round2(paymentFee),
    offsite: round2(offsiteFee),
    listing: round2(listingFee),
    total: round2(transactionFee + paymentFee + offsiteFee + listingFee),
  };

  const costs = round2(productCost + shippingCost);
  const net = round2(gross - fees.total - costs);
  const marginPct = gross > 0 ? round2((net / gross) * 100) : 0;

  return {
    gross: round2(gross),
    fees,
    costs,
    net,
    marginPct,
    perOrder: { productCost: round2(productCost), shippingCost: round2(shippingCost) },
  };
}

// Цена, при которой прибыль равна нулю. Решается в лоб: перебором с шагом 1 цент.
function breakEvenPrice(input) {
  const target = { ...input, price: 0 };
  let lo = 0;
  let hi = 1000;
  for (let i = 0; i < 40; i += 1) {
    const mid = (lo + hi) / 2;
    const net = calculateNet({ ...target, price: mid }).net;
    if (net >= 0) hi = mid;
    else lo = mid;
  }
  return round2(hi);
}

// Цена, при которой чистая маржа достигает желаемой доли от оборота (0..1).
function priceForMargin(input, marginShare) {
  const share = Math.min(Math.max(marginShare, 0), 0.9);
  const target = { ...input, price: 0 };
  let lo = 0;
  let hi = 5000;
  for (let i = 0; i < 60; i += 1) {
    const mid = (lo + hi) / 2;
    const r = calculateNet({ ...target, price: mid });
    if (r.gross > 0 && r.net - share * r.gross >= 0) hi = mid;
    else lo = mid;
  }
  return round2(hi);
}

// Сколько заказов нужно, чтобы отбить фиксированные вложения (реклама, шаблоны, время).
function ordersToCover(fixedCosts, input) {
  const net = calculateNet(input).net;
  if (net <= 0) return Infinity;
  return Math.ceil(fixedCosts / net);
}

return { calculateNet, breakEvenPrice, priceForMargin, ordersToCover, DEFAULT_RATES };
});
