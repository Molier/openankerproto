/**
 * A device can complete the handshake and answer every command while still
 * returning something no decoder understands. Observed on an alt-8c85 device
 * (fw v0.0.5.1): `0x0500` replies with a lone `A1 = 0x31` tag, so the power-bank
 * layout yields nothing. The client must try the family's other layout, and when
 * every layout fails it must report the evidence instead of retrying forever.
 */

import { test } from "node:test";
import assert from "node:assert/strict";

import { AnkerSession, statusHasMeasurements } from "../src/session.js";
import { Tlv, encodeTlv } from "../src/tlv.js";

/** Status reply shaped like the real one: status byte, then only A1=0x31. */
const emptyStatusReply = () => Uint8Array.of(0x00, ...encodeTlv([new Tlv(0xa1, Uint8Array.of(0x31))]));

/** Charger layout reply: one C1 port block (type 04, state 1, 20 V, 2 A). */
const chargerStatusReply = () =>
  Uint8Array.of(0, 0xa4, 8, 4, 1, 0x20, 0x4e, 0xd0, 7, 0xa0, 0x0f);

/** Session whose exchanges are answered from a table, like the real transport. */
function scriptedSession(replies) {
  const calls = [];
  const session = new AnkerSession({ family: { name: "alt-8c85" } });
  session._exchange = async (command, tags, opts = {}) => {
    calls.push({ command, group: opts.group, tags });
    return { payload: replies[command] ?? emptyStatusReply() };
  };
  return { session, calls };
}

test("statusHasMeasurements separates decoded data from an understood-but-empty reply", () => {
  const session = new AnkerSession({});
  assert.equal(statusHasMeasurements(session.parseStatus(emptyStatusReply(), { live: false })), false);
  assert.equal(statusHasMeasurements(session.parseChargerStatus(chargerStatusReply())), true);
});

test("resilient status falls back to the family's charger layout when 0x0500 is empty", async () => {
  const { session, calls } = scriptedSession({ 0x0200: chargerStatusReply() });

  const status = await session.readStatusResilient();

  assert.equal(status.ports.C1.voltage, 20);
  assert.deepEqual(calls.map((c) => c.command), [0x0500, 0x0200], "0x0500 first, charger layout second");
  assert.deepEqual(calls.map((c) => c.group), [0x11, 0x0f], "each command on its own function group");
});

test("resilient status stops at the first layout that decodes", async () => {
  const { session, calls } = scriptedSession({ 0x0500: Uint8Array.of(0x00, ...encodeTlv([
    // A4 = C1: 2-byte header, mode 2 (output), 20.0 V, 2.5 A, then padding.
    new Tlv(0xa4, Uint8Array.of(0x02, 0x00, 2, 0xc8, 0x00, 0x19, 0x00, 0, 0, 0, 0, 0)),
  ])) });

  const status = await session.readStatusResilient();

  assert.equal(status.ports.C1.mode, 2);
  assert.equal(status.ports.C1.voltage, 20);
  assert.equal(status.ports.C1.current, 2.5);
  assert.deepEqual(calls.map((c) => c.command), [0x0500], "no fallback traffic after a good reply");
});

test("resilient status reports every attempt when no layout decodes", async () => {
  const { session, calls } = scriptedSession({});

  await assert.rejects(session.readStatusResilient(), (error) => {
    assert.equal(error.code, "NO_MEASUREMENTS");
    assert.match(error.message, /0x0500 status → tags 0xA1/);
    assert.match(error.message, /0x0200 charger all-info → tags 0xA1/);
    assert.match(error.message, /0x050E live power/);
    assert.equal(error.attempts.length, 3);
    return true;
  });
  assert.deepEqual(calls.map((c) => c.command), [0x0500, 0x0200, 0x050E]);
});

test("the winning layout is polled first on the next read", async () => {
  const { session, calls } = scriptedSession({ 0x0200: chargerStatusReply() });

  await session.readStatusResilient();
  calls.length = 0;
  await session.readStatusResilient();

  assert.deepEqual(calls.map((c) => c.command), [0x0200], "0x0500 is not re-sent once the charger layout answers");
});

test("a registered A2345 still reads only its own charger command", async () => {
  const { session, calls } = scriptedSession({ 0x0200: chargerStatusReply() });
  session.info.sku = "A2345";

  const status = await session.readStatusResilient();

  assert.equal(status.ports.C1.power, 40);
  assert.deepEqual(calls.map((c) => c.command), [0x0200], "no probing traffic for a known model");
});
