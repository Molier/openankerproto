# Known device models

The registry the web client matches against, extracted from the Anker app
binary by `scripts/generate_models.py`. **Generated — do not edit by hand.**

```bash
python3 scripts/generate_models.py     # rewrites web/src/models.js
python3 scripts/extract_assets.py      # extracts the product imagery
```

## Provenance

| Data | Source | Confidence |
|---|---|---|
| SKU, name, service UUID | A device registry table in the app's Dart AOT object pool | **From the binary** |
| Port layout | The app's per-port indicator artwork, one image per connector (`a1340_c1_*.png`, `imgl_usb_A2345_black_normal_*.png`) | **Confirmed** where such artwork exists |
| Connector type | Inferred from the port token (C = USB-C, A = USB-A) | Inferred |
| Form factor | Largest product render's pixel dimensions | **Measured** |
| Demo layout | Confirmed layout where known, else synthesised from the form factor | Flagged in the UI |
| `A1790B` excluded | Parses as a SKU but is a debug string (`a1790CanUpdate------`) | Not a product |

Where a model has no per-port artwork the registry stays silent about its ports
and the UI follows what the device reports — an invented layout would draw
hardware that does not exist.

## Demo mode

`demoable` marks models that can be simulated; components (microinverters,
expansion modules, backup controller) are excluded as they are not devices you
would connect to from this client.

**7 models are demo-able:**

| SKU | Name | Ports | Layout | Form factor |
|---|---|---|---|---|
| `A1340` | Prime Power Bank | C1, C2, P, A | **confirmed** | 0.481 |
| `A1753` | SOLIX C800 | C1, C2, A, AC | synthesised | 1.0 |
| `A1763` | SOLIX C1000X Gen 2 | AC | **confirmed** | 1.429 |
| `A1782` | SOLIX F3000 | C1, C2, A, AC | synthesised | 1.0 |
| `A1790` | SOLIX F3800 | C1, C2, A | synthesised | 0.315 |
| `A2345` | 250W Prime Charger | C1, C2, C3, C4, A1, A2 | **confirmed** | 1.562 |
| `A5101` | Power Module | C1, C2, A, AC | synthesised | 0.893 |

### A note on the A2345

The A2345's layout was originally synthesised from its 1.56 aspect ratio as
`C1, C2, C3, A, AC`. The app's indicator artwork shows it is actually
`C1, C2, C3, C4, A1, A2` — six connectors, four USB-C and two USB-A. That is
exactly the kind of detail guessing gets wrong, and why confirmed artwork is
preferred wherever it exists.

Because the protocol exposes a fixed set of port slots, the two USB-A ports
share one slot and are disambiguated as `A` and `A2` at parse time.

## All models (32)

| SKU | Name | Confirmed ports | Demo-able | Aspect | Service UUID |
|---|---|---|---|---|---|
| `A1340` | Prime Power Bank | C1, C2, P, A | yes | 0.481 | `22150001-4002-81c5-b46e-cf057c562025` |
| `A1722` | SOLIX C300 | — | — | — | `—` |
| `A1723` | SOLIX C300X | — | — | — | `—` |
| `A1725` | SOLIX C200(X) | — | — | — | `—` |
| `A1726` | SOLIX C300 DC | — | — | — | `—` |
| `A1727` | SOLIX C200 DC | — | — | — | `—` |
| `A1728` | SOLIX C300X DC | — | — | — | `—` |
| `A1729` | SOLIX C200X DC | — | — | — | `—` |
| `A1753` | SOLIX C800 | — | yes | 1.0 | `—` |
| `A1754` | SOLIX C800 Plus | — | — | — | `—` |
| `A1755` | SOLIX C800X | — | — | — | `—` |
| `A1761` | SOLIX C1000(X) | — | — | — | `—` |
| `A1762` | Portable Power Station 1000 | — | — | — | `—` |
| `A1763` | SOLIX C1000X Gen 2 | AC | yes | 1.429 | `—` |
| `A1770` | F1200 (Bluetooth) | — | — | — | `00001770-0000-1000-8000-00805f9b34fb` |
| `A1771` | F1200 (Bluetooth and WLAN) | — | — | — | `00002540-0000-1000-8000-00805f9b34fb` |
| `A1772` | SOLIX F1500 | — | — | — | `—` |
| `A1780` | 767 PowerHouse (SOLIX F2000) | — | — | — | `00001780-0000-1000-8000-00805f9b34fb` |
| `A1780P` | 767 Power House (SOLIX F2000) with WLAN | — | — | — | `—` |
| `A1781` | SOLIX F2600 | — | — | — | `—` |
| `A1782` | SOLIX F3000 | — | yes | 1.0 | `—` |
| `A1790` | SOLIX F3800 | — | yes | 0.315 | `—` |
| `A1790P` | SOLIX F3800 Plus | — | — | — | `8c850001-0302-41c5-b46e-cf057c562025` |
| `A2345` | 250W Prime Charger | C1, C2, C3, C4, A1, A2 | yes | 1.562 | `—` |
| `A5101` | Power Module | — | yes | 0.893 | `41580001-4002-81c5-b46e-cf057c562025` |
| `A5140` | MI60 Microinverter | — | — | 0.781 | `—` |
| `A5141` | MI80 Microinverter | — | — | — | `—` |
| `A5143` | MI80 Microinverter(BLE) | — | — | — | `016df5da-0000-1000-8000-00805f9b34fb` |
| `A5150` | A5150 Module | — | — | 0.781 | `—` |
| `A5220` | Battery Module | — | — | — | `—` |
| `A5341` | Backup Controller | — | — | — | `—` |
| `A5450` | A5450 Module | — | — | — | `—` |

## Community model labels (pulled, not reverse-engineered)

The registry above only knows what existed when the APK that generated it was
built. Newer hardware therefore connected, worked, and showed *"Model not in the
registry yet"* — which is honest, but not useful. A second layer fixes the naming
without pretending to know the hardware:

```bash
python3 scripts/pull_models.py            # fetch, merge, rewrite data + module
python3 scripts/pull_models.py --offline  # rebuild from the committed data
python3 scripts/pull_models.py --check    # fail if the committed module is stale
```

| Source | What it gives | Notes |
|---|---|---|
| `anker.com` storefront nav payload | SKU + marketing name + product handle | One request; the whole catalogue is embedded in `__NEXT_DATA__` |
| `anker.com` product sitemap | The set of SKUs the site publishes | Names are not in the sitemap, so these entries stay unnamed |
| Anker mobile-cloud catalogue snapshot (`web/data/anker-cloud-products.json`) | SKU + name + category | Captured from the public example payloads in `thomluther/anker-solix-api`; works offline |

What a pulled entry contains — and does not:

- `sku`, `name`, `category`, `handles`, `sources` (provenance per entry).
- `portCount` **only** when the marketing name states it ("160W, 3 Ports"), and
  never expanded into `C1, C2, ...`: a layout pulled from a slug would draw
  hardware that does not exist, which is the one thing this project refuses to do.
- No UUIDs, no artwork ids, no `portLayoutConfirmed`.

`web/src/registry.js` merges both layers and is what the rest of the app imports.
The generated registry always wins, so a pulled label can never shadow a hardware
description that came from the binary.

### Identification hints

Some firmware reports no SKU at all — the device answers the handshake, streams
telemetry, and never says what it is. For those, `web/data/model-hints.json`
records serial-prefix mappings that somebody actually observed on hardware:

```json
{ "sku": "A2687", "serialPrefixes": ["ASHDJVV1"], "advertisedNames": ["Charging"],
  "source": "https://github.com/T-REX-XP/Anker-BLE/blob/main/docs/bluetooth-devices.md",
  "confidence": "community-verified" }
```

Every entry must cite a source URL: the file records what was observed on a
device, never a guess from a model name or a marketing page. The client consults
it last — after a SKU the device reported, and after the advertised name — and
only when the serial is longer than the prefix. The panel then says the model was
inferred *from* the prefix and that the label on the case is the confirmation,
because that is what it is.

When nothing identifies a device, the panel says so and lists the models whose
*stated* connector count matches what the device reported, so the label on the
unit is the only thing left to check. `--check` runs in `npm run test:all`: the
committed data and the generated module can never drift apart.

## Adding a model

Both files are generated. If you have a device that is not listed:

1. Connect with the web client and download the protocol log.
2. Open an issue with the log and the SKU printed on the device.

The log contains the device name, the SKU if the firmware reports one, and every
TLV the device sends — enough to add the registry entry and the port mapping.
