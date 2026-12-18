import { test } from 'node:test';
import assert from 'node:assert/strict';

test('hiding the focused Show more button moves focus to the first new result', async (t) => {
  let document;
  class Element {
    #hidden = false;
    #listeners = new Map();
    children = [];
    dataset = {};
    set hidden(value) {
      this.#hidden = value;
      if (value && document.activeElement === this) document.body.focus();
    }
    get hidden() { return this.#hidden; }
    addEventListener(type, callback) { this.#listeners.set(type, callback); }
    click() { this.#listeners.get('click')?.(); }
    append(...nodes) { this.children.push(...nodes); }
    replaceChildren() { this.children = []; }
    querySelector(tag) { return this.children.find((child) => child.tag === tag); }
    setAttribute() {}
    focus() { document.activeElement = this; }
  }

  const list = Object.assign(new Element(), { tag: 'ul' });
  const results = new Element();
  results.append(list);
  const more = new Element();
  const elements = new Map([
    ['[data-count]', new Element()],
    ['[data-kind="devices"]', results],
    ['[data-more]', more],
    ['[data-empty]', new Element()],
  ]);
  document = {
    title: 'Search',
    body: new Element(),
    documentElement: { dataset: {} },
    querySelector: (selector) => elements.get(selector),
    querySelectorAll: () => [],
    createElement: (tag) => Object.assign(new Element(), { tag }),
  };
  document.body.focus();

  const catalogue = {
    roms: [{ key: 'testrom', name: 'Test ROM' }],
    brands: [{ key: 'acme', name: 'Acme' }],
    features: [{ key: 'volte', name: 'VoLTE' }],
    devices: Array.from({ length: 97 }, (_, i) => ({
      name: `Test Phone ${String(i + 1).padStart(2, '0')}`,
      url: `/devices/acme/phone-${i + 1}/`,
      brand: 'acme',
      codenames: [`phone${i + 1}`],
      type: 'phone',
      unlock: 'unknown',
      ended: false,
      roms: { testrom: ['volte'] },
    })),
  };
  const globals = {
    document,
    location: new URL('https://example.test/search/?works=volte'),
    history: { replaceState() {} },
    fetch: async () => ({ json: async () => catalogue }),
    addEventListener() {},
  };
  for (const [key, value] of Object.entries(globals)) {
    const original = Object.getOwnPropertyDescriptor(globalThis, key);
    Object.defineProperty(globalThis, key, { value, configurable: true });
    t.after(() => original ? Object.defineProperty(globalThis, key, original) : delete globalThis[key]);
  }

  const works = { name: 'works', type: 'select-one', selectedIndex: 0 };
  const form = Object.assign(new Element(), {
    elements: { q: new Element() },
    querySelectorAll: () => [works],
  });
  const { enhanceFinder } = await import('../src/scripts/finder.js');
  await enhanceFinder(form);
  assert.equal(list.children.length, 48);
  assert.equal(document.activeElement, document.body, 'initial render does not move focus');

  more.focus();
  more.click();
  assert.equal(list.children.length, 96);
  assert.equal(document.activeElement, more, 'focus remains on the still-visible button');
  assert.equal(more.hidden, false);

  more.click();
  assert.equal(list.children.length, 97);
  assert.equal(more.hidden, true);
  assert.equal(document.activeElement, list.children[96].querySelector('a'));
});
