/**
 * The charger 0x0200 layout is shared by at least two devices whose port slots
 * do not line up: the A2345 (250W, six connectors) reports C1 on 0xA4, while the
 * A2687 (160W, three connectors) reports C1 on 0xA5.
 *
 * Both mappings come from flip-dots/SolixBLE, which reverse-engineered each
 * model separately (`prime_charger_250w.py`, `prime_charger_160w.py`). Applying
 * one model's map to another silently shifts every label by a slot, which is
 * what happened on real hardware: a three-connector unit showed C2/C3/C4 with
 * the load on the port labelled C2, when the same tag is C1 on the model whose
 * connector count matches what the device reported.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { AnkerSession } from "../src/session.js";

/** One port block: data type 4, state, 20.06 V, 2.84 A, 57.0 W little-endian. */
const portBlock = (state = 1) =>
  Uint8Array.of(4, state, 0x5c, 0x4e, 0x18, 0x0b, 0x44, 0x16);

/** Reply carrying the given [tag, bytes] entries plus the reply status byte. */
const reply = (entries) => {
  const out = [0];
  for (const [tag, value] of entries) out.push(tag, value.length, ...value);
  return Uint8Array.from(out);
};

/** A three-connector charger: C1..C3 on A5..A7, nothing on A4. */
const threePortReply = () =>
  reply([
    [0xa4, Uint8Array.of(1, 0)], // header-ish 2-byte field, not a port block
    [0xa5, portBlock()],
    [0xa6, portBlock(0)],
    [0xa7, portBlock(0)],
  ]);

test("an unknown model numbers the connectors it reported, one slot per port", () => {
  const session = new AnkerSession({ family: { name: "alt-8c85" } });
  const status = session.parseChargerStatus(threePortReply(), null);

  assert.deepEqual(Object.keys(status.ports).sort(), ["C1", "C2", "C3"]);
  assert.equal(status.ports.C1.voltage, 20.06);
  assert.equal(status.ports.C1.current, 2.84);
  assert.equal(status.ports.C1.modeName, "output");
  assert.equal(status.ports.C2.modeName, "off");
});

test("an unknown model still numbers a six-slot reply in the order received", () => {
  const session = new AnkerSession({ family: { name: "alt-8c85" } });
  const six = reply([0xa4, 0xa5, 0xa6, 0xa7].map((tag) => [tag, portBlock(tag === 0xa6 ? 1 : 0)]));
  const status = session.parseChargerStatus(six, null);

  assert.deepEqual(Object.keys(status.ports), ["C1", "C2", "C3", "C4"]);
  assert.equal(status.ports.C3.modeName, "output");
});

test("the A2345 keeps its confirmed six-slot map", () => {
  const session = new AnkerSession({ family: { name: "alt-8c85" } });
  const a2345 = { sku: "A2345", name: "250W Prime Charger" };
  const status = session.parseChargerStatus(threePortReply(), a2345);

  // Slot A4 is C1 and it is not a port block here, so only A5..A7 become ports -
  // named from the A2345 table, not from their position.
  assert.deepEqual(Object.keys(status.ports).sort(), ["C2", "C3", "C4"]);
  assert.equal(status.ports.C2.voltage, 20.06);
});

test("a model with its own tag map wins over both defaults", () => {
  const session = new AnkerSession({ family: { name: "alt-8c85" } });
  const model = { sku: "A9999", name: "Test", chargerPortTags: { 0xa5: "A1", 0xa6: "C1", 0xa7: "C2" } };
  const status = session.parseChargerStatus(threePortReply(), model);

  assert.deepEqual(Object.keys(status.ports).sort(), ["A1", "C1", "C2"]);
  assert.equal(status.ports.A1.voltage, 20.06);
});

test("the session uses the model it was given once identification happens", () => {
  const session = new AnkerSession({ family: { name: "alt-8c85" } });
  assert.deepEqual(Object.keys(session.parseChargerStatus(threePortReply())).sort(),
    Object.keys(session.parseChargerStatus(threePortReply(), null)).sort());

  session.model = { sku: "A2345" };
  assert.ok(session.parseChargerStatus(threePortReply()).ports.C2);
});
