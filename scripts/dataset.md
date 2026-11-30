---
license: cc-by-sa-4.0
pretty_name: Android ROM Compat
language:
  - en
tags:
  - android
  - custom-rom
  - bootloader
  - lineageos
  - grapheneos
  - open-data
size_categories:
  - 10K<n<100K
configs:
  - config_name: support
    data_files: support.csv
    default: true
  - config_name: features
    data_files: features.csv
  - config_name: devices
    data_files: devices.csv
  - config_name: roms
    data_files: roms.csv
  - config_name: brands
    data_files: brands.csv
---

# Android ROM Compat

Which custom Android ROMs officially support which phones, their latest builds, whether the bootloader unlocks, and what works on each. It's the data behind [android-rom-compat.peng.ly](https://android-rom-compat.peng.ly), and the source lives at [NotAFlightRisk/android-rom-compat](https://github.com/NotAFlightRisk/android-rom-compat).

DOI: [10.5281/zenodo.24696053](https://doi.org/10.5281/zenodo.24696053)

## Files

| File | One row is | Columns |
| --- | --- | --- |
| `support.csv` | a ROM on a device | `brand`, `device`, `rom`, `status` (active, stalled or ended), `android`, `latest_version`, `latest_date`, `security_patch`, `maintainer`, `source` |
| `features.csv` | a feature of a ROM on a device | `brand`, `device`, `rom`, `feature`, `status`, `inferred` (worked out rather than stated outright), `checked`, `note`, `source` |
| `devices.csv` | a phone or tablet | `brand`, `device`, `name`, `codenames`, `models`, `released`, `soc`, `type`, `bootloader_unlock`, `bootloader_notes`, `url` |
| `roms.csv` | a ROM | `rom`, `name`, `description`, `status`, `base`, `focus`, `google`, `relockable_bootloader`, `verified_boot`, `security_patches`, `website`, `url` |
| `brands.csv` | a phone maker | `brand`, `name`, `bootloader_unlock`, `bootloader_notes`, `bootloader_source`, `url` |

`brand`, `device` and `rom` are the keys that join the files up. A support row goes stalled once the ROM still lists the device but hasn't built for it in a year. A feature with no answer yet (unknown on the site) is left out of `features.csv` rather than guessed at, and lists inside a cell are split by commas.

## Updates

Hugging Face gets a fresh copy with every release of the site, and Zenodo once a month when something's changed. The site and its [JSON API](https://android-rom-compat.peng.ly/about/#api) are always the newest.

## Licence

[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). Credit Android ROM Compat with a link to [android-rom-compat.peng.ly](https://android-rom-compat.peng.ly), and share what you make from it under the same licence. ROM and brand names belong to their owners.

Device lists were seeded from each ROM's own published lists, and every support row links to its source. The LineageOS wiki is CC BY-SA 3.0, which allows adaptations under later versions of the same licence.

## Citing

Cite it by its DOI, [10.5281/zenodo.24696053](https://doi.org/10.5281/zenodo.24696053), which always points at the latest version.
