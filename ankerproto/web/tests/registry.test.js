import assert from "node:assert/strict";
import test from "node:test";

import { MODELS as APK_MODELS } from "../src/models.js";
import {
  COMMUNITY_GENERATED,
  COMMUNITY_MODELS,
  MODELS,
  communityModelsWithPortCount,
  isKnownSku,
  modelBySku,
  modelBySerialPrefix,
  modelFromName,
} from "../src/registry.js";

// Anker SKUs are five or six characters and almost all numeric: A2345, A17A0, A91B2.
const SKU = /^A[A-Z0-9]{4,5}$/;
const apkSkus = new Set(APK_MODELS.map((model) => model.sku));

test("community data is generated, not hand-written", () => {
  assert.match(COMMUNITY_GENERATED, /^\d{4}-\d{2}-\d{2}$/);
});

test("every community entry is a usable label", () => {
  for (const model of COMMUNITY_MODELS) {
    if (!model.name) continue; // sitemap-only SKUs carry no name
    assert.match(model.sku, SKU, `bad sku ${model.sku}`);
    assert.ok(model.name.length > 2, `short name for ${model.sku}`);
    assert.ok(Array.isArray(model.sources) && model.sources.length > 0, `no source for ${model.sku}`);
  }
});

test("community entries never claim a connector layout", () => {
  for (const model of COMMUNITY_MODELS) {
    assert.equal(model.ports, undefined, `${model.sku} must not invent ports`);
    assert.equal(model.uuids, undefined, `${model.sku} must not invent UUIDs`);
  }
});

test("the binary registry keeps priority over the pulled one", () => {
  for (const sku of apkSkus) {
    const model = modelBySku(sku);
    assert.ok(model, `${sku} not resolved`);
    assert.deepEqual(model, APK_MODELS.find((entry) => entry.sku === sku));
  }
});

test("a community SKU resolves by SKU and by device name", () => {
  const community = COMMUNITY_MODELS.find(
    (model) => model.name && !apkSkus.has(model.sku),
  );
  assert.ok(community, "the pull produced no new model to test with");

  const bySku = modelBySku(community.sku.toLowerCase());
  assert.equal(bySku?.sku, community.sku);
  assert.equal(bySku?.name, community.name);

  const byName = modelFromName(`Anker ${community.sku}`);
  assert.equal(byName?.sku, community.sku);

  // A SKU has to stand on its own: no partial matches.
  assert.equal(modelFromName(`Anker ${community.sku}X`), null);
});

test("isKnownSku covers both sources and rejects junk", () => {
  const community = COMMUNITY_MODELS.find((model) => model.name && !apkSkus.has(model.sku));
  assert.equal(isKnownSku(community.sku), true);
  assert.equal(isKnownSku(community.sku.toLowerCase()), true);
  assert.equal(isKnownSku("A0000"), false);
  assert.equal(isKnownSku(""), false);
  assert.equal(isKnownSku(null), false);
});

test("the merged registry has no duplicate SKUs", () => {
  const seen = new Set();
  for (const model of MODELS) {
    const key = model.sku.toUpperCase();
    assert.equal(seen.has(key), false, `duplicate ${model.sku}`);
    seen.add(key);
  }
});

test("a documented serial prefix identifies a model, with its provenance", () => {
  const hit = modelBySerialPrefix("ASHDJVV1G03702289");
  assert.equal(hit?.model.sku, "A2687", "the ASHDJVV1 prefix belongs to A2687");
  assert.equal(hit.prefix, "ASHDJVV1");
  assert.match(hit.source, /^https:\/\//, "a hint must cite a source");
  assert.equal(hit.confidence, "community-verified");

  // Case-insensitive, but never a substring match on a short or absent serial.
  assert.equal(modelBySerialPrefix("ashdjvv1g03702289")?.model.sku, "A2687");
  assert.equal(modelBySerialPrefix("ASHDJVV2G03702289"), null);
  assert.equal(modelBySerialPrefix("ASHDJVV1"), null, "a prefix alone is not a serial");
  assert.equal(modelBySerialPrefix(""), null);
  assert.equal(modelBySerialPrefix(null), null);
});

test("serial hints always cite where they came from", () => {
  for (const model of COMMUNITY_MODELS) {
    if (!model.serialPrefixes?.length) continue;
    assert.ok(model.name, `${model.sku} has a hint but no name`);
    assert.match(model.hintSource ?? "", /^https:\/\//, `${model.sku} hint has no source URL`);
    for (const prefix of model.serialPrefixes) {
      assert.ok(prefix.length >= 6, `${model.sku} prefix ${prefix} is too short to be safe`);
    }
  }
});

test("port-count suggestions come from stated counts only", () => {
  const three = communityModelsWithPortCount(3);
  assert.ok(three.length > 0, "expected three-port models in the pulled data");
  for (const model of three) {
    assert.equal(model.portCount, 3);
    assert.ok(model.name);
  }
  assert.deepEqual(communityModelsWithPortCount(0), []);
  assert.deepEqual(communityModelsWithPortCount("nope"), []);
});
