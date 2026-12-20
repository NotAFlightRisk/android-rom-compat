import { test } from 'node:test';
import assert from 'node:assert/strict';
import { deviceFilters, filterData } from '../src/lib/filters.js';
import { deviceTextFilter } from '../src/scripts/filter.js';

const acme = { key: 'acme', name: 'Acme' };
const tidyos = { key: 'tidyos', name: 'TidyOS' };
const device = (key, extra) => ({
  key,
  title: `Acme ${key}`,
  codenames: [key],
  brand: acme,
  bootloader: { unlock: 'yes' },
  support: [{ rom: tidyos, active: true }],
  ...extra,
});

test('the device filter accepts word prefixes in any order across names and aliases', () => {
  const text = filterData(device('dm1q', {
    title: 'Samsung Galaxy S23',
    aliases: ['SM-S911B'],
  }))['data-search'];
  for (const query of ['samsung s23', ' S23  sam ', 'dm1 galaxy', 'sm-s91 sam', 's911b', '']) {
    assert.ok(deviceTextFilter(query)(text), query);
  }
  for (const query of ['samsung s24', 'amsung s23', 'galaxy 23']) {
    assert.equal(deviceTextFilter(query)(text), false, query);
  }
});

test('devices carry what the dropdowns and the sort match on', () => {
  const data = filterData(device('rocket', { hardware: ['5g', 'nfc'], released: 2024 }));
  assert.equal(data['data-rom'], 'tidyos');
  assert.equal(data['data-type'], 'phone');
  assert.equal(data['data-hardware'], '5g nfc');
  assert.equal(data['data-released'], 2024);
  assert.equal(data['data-ended'], undefined);
});

test('dropdowns only offer choices that narrow the list down', () => {
  const devices = [
    device('rocket', { hardware: ['esim', 'nfc'] }),
    device('comet', { hardware: ['nfc'], type: 'tablet' }),
  ];
  assert.deepEqual(
    deviceFilters(devices, [tidyos]).map(({ name, options }) => [name, options]),
    [
      [
        'type',
        [
          ['phone', 'Phones'],
          ['tablet', 'Tablets'],
        ],
      ],
      ['hardware', [['esim', 'With eSIM']]],
    ],
  );
});
