import assert from "node:assert/strict";
import test from "node:test";

import { renderDeviceArt } from "../src/device-art.js";

const MODEL = { sku: "A2345", name: "Anker Prime Charger", portCount: 3 };
const PORTS = [
  { id: "C1", modeName: "output" },
  { id: "C2", modeName: "off" },
  { id: "A1", modeName: "input" },
];

const countOf = (markup, pattern) => (markup.match(pattern) ?? []).length;

test("renders a standalone svg at the declared viewBox", () => {
  const markup = renderDeviceArt({ model: MODEL, ports: PORTS });
  assert.equal(typeof markup, "string");
  assert.ok(markup.startsWith("<svg"));
  assert.ok(markup.endsWith("</svg>"));
  assert.ok(markup.includes('viewBox="0 0 260 168"'));
  assert.ok(markup.includes('class="panel-art"'));
  assert.ok(markup.includes('role="img"'));
  assert.ok(markup.includes('xmlns="http://www.w3.org/2000/svg"'));
  assert.match(markup, /aria-label="A2345 Anker Prime Charger, 3 reported connectors"/);
});

test("draws one slot per reported port, labelling them in order", () => {
  const markup = renderDeviceArt({ model: MODEL, ports: PORTS });
  assert.equal(countOf(markup, /class="art-port(?: is-live)?"/g), PORTS.length);
  const labels = [...markup.matchAll(/class="art-label"[^>]*>([^<]*)</g)].map((match) => match[1]);
  assert.deepEqual(labels, ["C1", "C2", "A1"]);
});

test("live connectors are marked, idle ones are not", () => {
  const markup = renderDeviceArt({ ports: PORTS });
  assert.equal(countOf(markup, /class="art-port is-live"/g), 2);
  assert.equal(countOf(markup, /class="art-port"/g), 1);
});

test("USB-A slots are drawn wider than USB-C slots", () => {
  const markup = renderDeviceArt({
    model: MODEL,
    ports: [{ id: "C1", modeName: "off" }, { id: "A1", modeName: "off" }],
  });
  const widths = [...markup.matchAll(/class="art-port" x="[^"]+" y="[^"]+" width="([^"]+)"/g)]
    .map((match) => Number(match[1]));
  assert.equal(widths.length, 2);
  assert.ok(widths[1] > widths[0], `USB-A ${widths[1]} should exceed USB-C ${widths[0]}`);
});

test("known and unknown models get different captions", () => {
  const known = renderDeviceArt({ model: MODEL, ports: PORTS });
  const unknown = renderDeviceArt({ ports: PORTS });
  assert.ok(known.includes("A2345 · drawn to reported ports"));
  assert.ok(unknown.includes("drawn · ports as reported"));
  assert.doesNotMatch(unknown, /A2345/);
});

test("identical arguments render byte-identical markup", () => {
  assert.equal(
    renderDeviceArt({ model: MODEL, ports: PORTS }),
    renderDeviceArt({ model: MODEL, ports: PORTS }),
  );
});

test("markup carries no images, links or external references", () => {
  const markup = renderDeviceArt({ model: MODEL, ports: PORTS });
  assert.doesNotMatch(markup, /<img/i);
  assert.doesNotMatch(markup, /href/i);
  // The SVG namespace is the one required URL; nothing else may be remote.
  const withoutNamespace = markup.replace('xmlns="http://www.w3.org/2000/svg"', "");
  assert.doesNotMatch(withoutNamespace, /http/i);
});

test("connector ids containing markup characters are escaped", () => {
  const markup = renderDeviceArt({ ports: [{ id: '<C1 & "x">', modeName: "off" }] });
  assert.ok(markup.includes("&lt;C1 &amp; &quot;x&quot;&gt;"));
  assert.doesNotMatch(markup, /<C1/);
});

test("an empty port list still draws the body and caption", () => {
  const markup = renderDeviceArt({ model: MODEL, ports: [] });
  assert.ok(markup.includes('class="art-body"'));
  assert.ok(markup.includes('class="art-caption"'));
  assert.equal(countOf(markup, /class="art-port(?: is-live)?"/g), 0);
  assert.match(markup, /0 reported connectors/);
});

test("the body is a wide brick up to four connectors and taller beyond", () => {
  const brick = renderDeviceArt({ model: { sku: "A1", name: "Anker Charger", portCount: 4 } });
  const tall = renderDeviceArt({ model: { sku: "A2", name: "Anker Charger", portCount: 6 } });
  assert.match(brick, /class="art-body"[^>]*height="68"/);
  assert.match(tall, /class="art-body"[^>]*height="100"/);
});

test("a screen strip appears only when the model name mentions Display", () => {
  const withScreen = renderDeviceArt({
    model: { sku: "A1", name: "Anker Charging Station (Display)", portCount: 4 },
  });
  const without = renderDeviceArt({ model: { sku: "A1", name: "Anker Charger", portCount: 4 } });
  assert.match(withScreen, /class="art-display"/);
  assert.doesNotMatch(without, /art-display/);
});

test("the drawing scales with the requested width", () => {
  const markup = renderDeviceArt({ model: MODEL, ports: PORTS, width: 130 });
  assert.ok(markup.includes('viewBox="0 0 130 84"'));
  const positions = [...markup.matchAll(/\b[xy]="([\d.]+)"/g)].map((match) => Number(match[1]));
  assert.ok(positions.every((value) => value >= 0 && value <= 130));
});
