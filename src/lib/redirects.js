/**
 * /devices/<codename>/ shortcuts, by URL. A codename that more than one device has
 * gets no shortcut: it hits the 404 page, which suggests the closest phones instead.
 */
export function codenameRedirects(devices) {
  const owners = new Map();
  for (const device of devices) {
    for (const codename of device.codenames) {
      owners.set(codename, [...(owners.get(codename) ?? []), device.url]);
    }
  }
  return Object.fromEntries(
    [...owners]
      .filter(([, urls]) => urls.length === 1)
      .map(([codename, [url]]) => [`/devices/${codename}/`, url]),
  );
}
