<h1 align="center">
  <img width="96" src="../public/logo.svg" alt="" /><br />
  Android ROM Compat
</h1>
<p align="center">
<i>Which Android ROMs run on your phone, what works on them, and whether the bootloader unlocks</i>
<br />
<b>🌐 <a href="https://android-rom-compat.peng.ly/">android-rom-compat.peng.ly</a></b><br />
</p>

<p align="center">
  <a href="https://android-rom-compat.peng.ly/">
  <img width="800" alt="image" src="https://github.com/user-attachments/assets/4c869f7d-423d-4dfe-9041-bc3913cc7f60" />
  </a>
</p>

## About

Covers GrapheneOS, LineageOS, CalyxOS, /e/OS, crDroid, iodéOS, Evolution X, PixelOS, AxionOS, Infinity X, AlphaDroid, DerpFest, RisingOS Revived, Lunaris AOSP, VoltageOS, Mist OS, PixelBuilds, Clover Project and Halcyon, official builds only. Every bit of data lives as YAML in [`data/`](../data), so fixing a mistake just means editing a file - no coding needed.

It'd rather leave a gap than guess, so anything nobody has checked is left out, and shows as unknown in the table view. A report goes stale once the ROM moves to a newer Android than it was checked on, or when it's over a year old.

---

## Contributing

Know a feature works (or doesn't) on your phone? Spotted something out of date? The [contributing guide](CONTRIBUTING.md) walks through it, and you can do the whole thing in GitHub's web editor. Or just fill in an [issue form](https://github.com/NotAFlightRisk/android-rom-compat/issues/new/choose) and we'll add it for you.

---

## API

The whole dataset is published as static JSON, rebuilt every time the data changes. No key and no rate limit.

- [`/api/devices.json`](https://android-rom-compat.peng.ly/api/devices.json) - every device, with codenames, model numbers, bootloader, what unlocking costs and stock support
- [`/api/roms.json`](https://android-rom-compat.peng.ly/api/roms.json) - the ROMs, how they compare, and what they say works on every device
- [`/api/support.json`](https://android-rom-compat.peng.ly/api/support.json) - which ROM supports which device, its latest build, and what works
- [`/api/features.json`](https://android-rom-compat.peng.ly/api/features.json) - the features we track

Device and ROM entries carry a `url` you can stick on the end of the site address to get the page.

Get the data as CSVs from [Hugging Face](https://huggingface.co/datasets/NotAFlightRisk/android-rom-compat) too.

---

## Running it

It's a static [Astro](https://astro.build) site, so the build in `dist/` runs on any static host. You'll need Node.js 22.23.4 or newer.

```bash
git clone git@github.com:NotAFlightRisk/android-rom-compat.git
cd android-rom-compat
npm i
npm run dev        # dev server on localhost:4321
npm run validate   # check the data
npm run build      # build into dist/
```

Or run the pre-built image from [DockerHub](https://hub.docker.com/r/notaflightrisk/android-rom-compat) (also on [GHCR](https://github.com/NotAFlightRisk/android-rom-compat/pkgs/container/android-rom-compat)):

```bash
docker run -p 8080:8080 notaflightrisk/android-rom-compat
```

Or skip the build: every [release](https://github.com/NotAFlightRisk/android-rom-compat/releases/latest) has the finished site as `site.zip`, so just unzip it onto any static host.

---

## Licence

The code is [MIT](../LICENSE). The data in `data/` is [CC BY-SA 4.0](../data/LICENSE), so reuse it however you like, just credit this project and share alike. ROM names and logos belong to their own projects.

##### Contributors

[![contributors badge](https://readme-contribs.as93.net/contributors/NotAFlightRisk/android-rom-compat?shape=squircle)](https://github.com/NotAFlightRisk/android-rom-compat/graphs/contributors)

---

<p  align="center">
  <a href="https://github.com/NotAFlightRisk"><img width="64" src="https://pixelflare.cc/iain/gif/penguin-dance.gif" /></a><br>
  <sup>
    <i>© <a href="https://github.com/NotAFlightRisk">NotAFlightRisk</a> 2026</i>
  </sup>
</p>
