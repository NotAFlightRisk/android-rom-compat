const collator = new Intl.Collator('en', { numeric: true, sensitivity: 'base' });

const compare = (a, b) => {
  const [x, y] = [Number(a), Number(b)];
  return a && b && !Number.isNaN(x) && !Number.isNaN(y) ? x - y : collator.compare(a, b);
};

const toneRank = { working: 0, partial: 1, ended: 2, broken: 3, unknown: 4, 'n/a': 5 };
const sortValue = (cell) =>
  cell.querySelector('time')?.dateTime ??
  String(toneRank[cell.dataset.tone] ?? (cell.querySelector('a') ?? cell).textContent.trim());

/** Fades the right edge while there's more table to scroll to */
function showScrollCue(scroller) {
  const update = () =>
    scroller.toggleAttribute(
      'data-more',
      scroller.scrollLeft + scroller.clientWidth < scroller.scrollWidth - 1,
    );
  scroller.addEventListener('scroll', update, { passive: true });
  new ResizeObserver(update).observe(scroller);
}

/** Shuts the column picker on Escape, back onto its button, or on a click anywhere else */
function makeDismissible(picker) {
  const summary = picker.querySelector('summary');
  picker.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || !picker.open) return;
    picker.open = false;
    summary.focus();
  });
  document.addEventListener('click', (event) => {
    if (!picker.contains(event.target)) picker.open = false;
  });
}

/** Adds sorting and column toggles to a matrix, mirrored into the URL when asked */
export function enhanceMatrix(root) {
  showScrollCue(root.querySelector('.scroller'));
  const picker = root.querySelector('.picker');
  if (!picker) return;
  makeDismissible(picker);

  const table = root.querySelector('table');
  const body = table.tBodies[0];
  const headers = [...table.tHead.rows[0].cells];
  const keys = headers.map((header) => header.dataset.col);
  const toggles = [...picker.querySelectorAll('[name="col"]')];
  const useUrl = root.hasAttribute('data-url-state');
  const params = new URLSearchParams(useUrl ? location.search : '');
  let hiddenColumns;

  let sort = keys.includes((params.get('sort') ?? '').replace(/^-/, '')) ? params.get('sort') : '';
  if (params.has('cols')) {
    const shown = params.get('cols').split(',');
    toggles.forEach((toggle) => (toggle.checked = shown.includes(toggle.value)));
  }

  function showColumns() {
    const selectors = toggles
      .filter((toggle) => !toggle.checked)
      .map(
        (toggle) => `#${CSS.escape(table.id)} tr > :nth-child(${keys.indexOf(toggle.value) + 1})`,
      );
    hiddenColumns ??= root.appendChild(document.createElement('style'));
    hiddenColumns.textContent = selectors.length ? `${selectors.join(',')} { display: none }` : '';
  }

  function sortRows() {
    const index = keys.indexOf(sort.replace(/^-/, ''));
    const direction = sort.startsWith('-') ? -1 : 1;
    headers.forEach((header, i) => {
      if (i === index) header.setAttribute('aria-sort', direction > 0 ? 'ascending' : 'descending');
      else header.removeAttribute('aria-sort');
    });
    if (index < 0) return;
    body.append(
      ...[...body.rows].toSorted(
        (a, b) => direction * compare(sortValue(a.cells[index]), sortValue(b.cells[index])),
      ),
    );
  }

  function saveToUrl() {
    if (!useUrl) return;
    const url = new URL(location.href);
    const custom = toggles.some((toggle) => toggle.checked !== toggle.defaultChecked);
    const state = {
      sort,
      cols: custom
        ? toggles
            .filter((toggle) => toggle.checked)
            .map((toggle) => toggle.value)
            .join(',')
        : '',
    };
    for (const [name, value] of Object.entries(state)) {
      if (value) url.searchParams.set(name, value);
      else url.searchParams.delete(name);
    }
    history.replaceState(history.state, '', url);
  }

  for (const header of headers) {
    const button = Object.assign(document.createElement('button'), { type: 'button' });
    button.append(...header.childNodes);
    button.addEventListener('click', () => {
      sort = sort === header.dataset.col ? `-${header.dataset.col}` : header.dataset.col;
      sortRows();
      saveToUrl();
    });
    header.append(button);
  }

  for (const toggle of toggles) {
    toggle.addEventListener('change', () => {
      showColumns();
      saveToUrl();
    });
  }

  if (toggles.some((toggle) => !toggle.checked || !toggle.defaultChecked)) {
    showColumns();
    table.querySelectorAll('th[hidden], td[hidden]').forEach((cell) => (cell.hidden = false));
  }
  if (sort) sortRows();
}
