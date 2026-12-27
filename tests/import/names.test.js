import assert from 'node:assert/strict';
import { test } from 'node:test';
import { namesOf, vendorOf } from '../../scripts/import/names.js';

test('names split into aliases, minus bare suffixes and bracketed lists', () => {
  assert.deepEqual(namesOf('Moto G10 & G10 Power / Lenovo K13 Note', 'Motorola'), {
    name: 'Moto G10',
    aliases: ['G10 Power', 'Lenovo K13 Note'],
  });
  assert.deepEqual(namesOf('realme 6/6i(Indian)/6s/Narzo', 'Realme'), { name: '6', aliases: [] });
  assert.deepEqual(namesOf('POCO M2 Pro / Redmi Note (9S / 9 Pro)', 'Xiaomi'), {
    name: 'POCO M2 Pro',
    aliases: [],
  });
});

test('makers come from the model, with Pixel, Redmi, POCO and Mi filled in', () => {
  assert.equal(vendorOf('Pixel 9 Pro'), 'Google');
  assert.equal(vendorOf('Poco X6 5G'), 'Xiaomi');
  assert.equal(vendorOf('Samsung Galaxy A25 5G'), 'Samsung');
});
