import assert from "node:assert/strict";
import test from "node:test";

import { modelNoteLines } from "../src/model-note.js";
import { COMMUNITY_MODELS, modelBySku } from "../src/registry.js";

const A2687 = modelBySku("A2687");

test("a registry model is stated plainly", () => {
  const lines = modelNoteLines({ model: modelBySku("A2345"), portCount: 6 });
  assert.match(lines[0], /Identified as .*A2345/);
  assert.match(lines.join(" "), /Port layout confirmed/);
});

test("a community model says where the name came from", () => {
  assert.ok(A2687, "A2687 should be in the pulled community data");
  const text = modelNoteLines({ model: A2687, portCount: 3 }).join(" ");
  assert.match(text, /Identified as .*A2687/);
  assert.match(text, /public product data/);
  assert.doesNotMatch(text, /Port layout confirmed/);
});

test("a model inferred from a serial prefix says so", () => {
  const model = modelBySku("A2687");
  const text = modelNoteLines({
    model,
    portCount: 3,
    identification: { kind: "serial-prefix", prefix: "ASHDJVV1", source: "https://example.test", confidence: "community-verified" },
  }).join(" ");
  assert.match(text, /Identified as .*A2687\) from the serial prefix ASHDJVV1/);
  assert.match(text, /reports no model number itself/);
  assert.doesNotMatch(text, /Port layout confirmed/);
});

test("an unidentified device offers connector-count candidates, not a verdict", () => {
  const text = modelNoteLines({ model: null, portCount: 3 }).join(" ");
  assert.match(text, /Model not identified yet/);
  assert.match(text, /does not report a model number/);
  assert.match(text, /3-connector Anker charger/);
  assert.match(text, /A2687/);
  // Never asserts what the device is.
  assert.doesNotMatch(text, /Identified as/);
});

test("a reported but unknown SKU is surfaced", () => {
  const text = modelNoteLines({ model: null, portCount: 2, reportedSku: "A9999" }).join(" ");
  assert.match(text, /reports the SKU A9999/);
  assert.doesNotMatch(text, /does not report a model number/);
});

test("no candidates and no SKU still yields a useful sentence", () => {
  const text = modelNoteLines({ model: null, portCount: 0 }).join(" ");
  assert.match(text, /does not report a model number/);
  assert.doesNotMatch(text, /Public product data/);
});

test("candidate lists stay short", () => {
  const text = modelNoteLines({ model: null, portCount: 3 }).join(" ");
  const listed = COMMUNITY_MODELS.filter((model) => model.name && text.includes(model.sku));
  assert.ok(listed.length <= 4, `lists ${listed.length} models`);
});
