/**
 * One lookup surface over two model sources.
 *
 * `models.js` is generated from the app binary: authoritative, including port
 * layouts, artwork ids and per-model command support. `community-models.js` is
 * pulled from public Anker product data by `scripts/pull_models.py`: names and
 * SKUs for models that appeared after the APK that generated the registry was
 * built, with no claimed layout.
 *
 * The generated registry always wins, so a community entry can never replace a
 * hardware description that came from the binary. Everything else in the app
 * looks models up through this module, which means a device that reports a
 * newer SKU is now recognised instead of falling through to "unknown model".
 */

import {
  MODELS as APK_MODELS,
  modelBySku as apkModelBySku,
  modelFromName as apkModelFromName,
  isKnownSku as apkIsKnownSku,
  modelLabel,
} from "./models.js";
import { COMMUNITY_MODELS, COMMUNITY_GENERATED } from "./community-models.js";

/**
 * Community entries are only trusted as *names*: a SKU needs a name to be
 * useful, and one the binary registry already describes is dropped so the
 * generated hardware description is never shadowed by a pulled label.
 */
const APK_SKUS = new Set(APK_MODELS.map((model) => model.sku.toUpperCase()));
const COMMUNITY = COMMUNITY_MODELS.filter(
  (model) => model && model.sku && model.name && !APK_SKUS.has(model.sku.toUpperCase()),
);

/** Registry entries first, community labels after: the binary has priority. */
export const MODELS = [...APK_MODELS, ...COMMUNITY];

export { COMMUNITY_MODELS, COMMUNITY_GENERATED, modelLabel };

/** Look up a model by SKU, case-insensitively, across both sources. */
export function modelBySku(sku) {
  return apkModelBySku(sku) ?? communityModelBySku(sku);
}

function communityModelBySku(sku) {
  if (!sku) return null;
  const needle = String(sku).trim().toUpperCase();
  return COMMUNITY.find((model) => model.sku.toUpperCase() === needle) ?? null;
}

/**
 * Match a model from a device name, e.g. "Anker A1340".
 *
 * Same strictness as the generated registry: the BLE name is writable over the
 * air, so a SKU only counts when it appears as its own token.
 */
export function modelFromName(name) {
  const builtin = apkModelFromName(name);
  if (builtin) return builtin;
  if (!name) return null;
  const upper = String(name).toUpperCase();
  const candidates = [...COMMUNITY].sort((a, b) => b.sku.length - a.sku.length);
  for (const model of candidates) {
    const sku = model.sku.toUpperCase();
    const at = upper.indexOf(sku);
    if (at === -1) continue;
    const before = at === 0 ? "" : upper[at - 1];
    const after = upper[at + sku.length] ?? "";
    const boundary = (c) => c === "" || !/[A-Z0-9]/.test(c);
    if (boundary(before) && boundary(after)) return model;
  }
  return null;
}

/** True when a string is a SKU known to either source. */
export function isKnownSku(value) {
  return apkIsKnownSku(value) || communityModelBySku(value) !== null;
}

/**
 * Identify a model from the serial number prefix, e.g. `ASHDJVV1...`.
 *
 * Some firmware reports no SKU at all, so the only handle left is a prefix
 * somebody documented by observing that hardware. That is an inference, not a
 * reading from the device, so the caller gets what matched and where the
 * mapping came from -- and the UI says so instead of implying the device
 * introduced itself.
 */
export function modelBySerialPrefix(serial) {
  const value = String(serial ?? "").trim().toUpperCase();
  if (value.length < 6) return null;
  let best = null;
  for (const model of COMMUNITY) {
    for (const raw of model.serialPrefixes ?? []) {
      const prefix = String(raw).toUpperCase();
      // A prefix has to be a *prefix*: the serial must carry something after
      // it, otherwise any short string would identify a model.
      if (!prefix || value.length <= prefix.length || !value.startsWith(prefix)) continue;
      if (!best || prefix.length > best.prefix.length) {
        best = {
          model,
          prefix,
          confidence: model.hintConfidence ?? null,
          source: model.hintSource ?? null,
        };
      }
    }
  }
  return best;
}

/**
 * Community models whose marketing name states a given connector count.
 *
 * Used to offer a short "is it one of these?" list when a device reports
 * connectors but no SKU: a suggestion from public product data, never an
 * identification on its own.
 */
export function communityModelsWithPortCount(count) {
  const wanted = Number(count);
  if (!Number.isFinite(wanted) || wanted <= 0) return [];
  return COMMUNITY.filter((model) => model.portCount === wanted);
}
