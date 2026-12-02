import test from 'node:test';
import assert from 'node:assert/strict';
import calcModule from './calc.js';

const { calculateNet, breakEvenPrice, priceForMargin, ordersToCover } = calcModule;

test('считает комиссии и чистую прибыль на простом примере', () => {
  const r = calculateNet({ price: 20, productCost: 5, shippingCost: 5, shippingCharged: 5 });
  assert.equal(r.gross, 25);
  // transaction 6.5% от 25 = 1.63, payment 3% от 25 + 0.25 = 1.00, listing 0.20
  assert.equal(r.fees.transaction, 1.63);
  assert.equal(r.fees.payment, 1);
  assert.equal(r.fees.total, 2.83);
  assert.equal(r.net.toFixed(2), (25 - 2.83 - 10).toFixed(2));
});

test('нулевая цена не ломает расчёт', () => {
  const r = calculateNet({ price: 0 });
  assert.equal(r.gross, 0);
  assert.equal(r.marginPct, 0);
  assert.ok(r.net < 0, 'при нулевой цене остаются фиксированные списания');
});

test('точка безубыточности даёт прибыль около нуля', () => {
  const base = { productCost: 4, shippingCost: 0, shippingCharged: 0 };
  const price = breakEvenPrice(base);
  const net = calculateNet({ ...base, price }).net;
  assert.ok(Math.abs(net) <= 0.01, `net=${net} at price=${price}`);
  assert.ok(net >= -0.01);
});

test('цена растёт вместе с себестоимостью', () => {
  const cheap = breakEvenPrice({ productCost: 1 });
  const pricey = breakEvenPrice({ productCost: 50 });
  assert.ok(pricey > cheap);
});

test('цена под целевую маржу действительно даёт эту маржу', () => {
  const base = { productCost: 5, shippingCost: 3, shippingCharged: 8 };
  const price = priceForMargin(base, 0.3);
  const r = calculateNet({ ...base, price });
  assert.ok(r.marginPct >= 29.5 && r.marginPct <= 30.5, `marginPct=${r.marginPct} at price=${price}`);
});

test('заказы для окупаемости считаются вверх', () => {
  const orders = ordersToCover(30, { price: 20, productCost: 2 });
  assert.ok(Number.isFinite(orders));
  assert.ok(orders >= 1);
});

test('убыточный товар не окупается никогда', () => {
  const orders = ordersToCover(30, { price: 1, productCost: 5 });
  assert.equal(orders, Infinity);
});

test('внешняя реклама уменьшает прибыль', () => {
  const without = calculateNet({ price: 30, rates: { offsiteAds: 0 } });
  const withAds = calculateNet({ price: 30, rates: { offsiteAds: 0.15 } });
  assert.ok(withAds.net < without.net);
});
