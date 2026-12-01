/**
 * Deterministic, dependency-free device artwork.
 *
 * Draws a device from data the client already has — the registry entry and the
 * ports the hardware reported — for models whose vendor app ships no product
 * photo. Returns SVG markup as a string, so it can be tested in Node without a
 * browser.
 */

const WIDTH = 260;
const HEIGHT = 168;

const ENTITIES = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Escape text before it is interpolated into markup, attribute or content. */
function esc(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => ENTITIES[ch]);
}

/** Round coordinates so equal inputs always yield equal output. */
function num(value) {
  return String(Math.round(value * 100) / 100);
}

/**
 * Body geometry in the 260x168 design space.
 *
 * Four connectors or fewer fit a wide brick; beyond that the unit is taller,
 * which keeps the slots and labels from crowding each other.
 */
function bodyBox(tall) {
  return tall
    ? { x: 58, y: 20, w: 144, h: 100, rx: 12 }
    : { x: 34, y: 44, w: 192, h: 68, rx: 12 };
}

/**
 * The screen strip, only for a model whose name says it has a display.
 *
 * Drawing a screen on every device would invent hardware we have no evidence
 * for, so absence of "Display" in the name means absence of a screen.
 */
function displayStrip(model, box, scale) {
  if (!/display/i.test(model?.name ?? "")) return "";
  const x = (box.x + 14) * scale;
  const y = (box.y + 10) * scale;
  return `<rect class="art-display" x="${num(x)}" y="${num(y)}" width="${num((box.w - 28) * scale)}" height="${num(14 * scale)}" rx="${num(2 * scale)}" fill="none" stroke="currentColor" stroke-opacity="0.45" stroke-width="1.5"/>`;
}

/** One slot and label per reported port, evenly spread across the body. */
function portSlots(ports, box, scale) {
  if (!ports.length) return [];
  const step = box.w / (ports.length + 1);
  // Both sizes shrink together when many ports compete for width. USB-A stays
  // wider than USB-C throughout: that is a real physical size difference.
  const fit = Math.min(1, (step * 0.82) / 26);
  return ports.flatMap((port, index) => {
    const usbA = String(port.id).startsWith("A");
    const w = (usbA ? 26 : 18) * fit;
    const h = (usbA ? 10 : 8) * fit;
    const cx = box.x + step * (index + 1);
    const y = box.y + box.h - 24;
    const live = port.modeName === "input" || port.modeName === "output";
    const cls = live ? "art-port is-live" : "art-port";
    return [
      `<rect class="${cls}" x="${num((cx - w / 2) * scale)}" y="${num(y * scale)}" width="${num(w * scale)}" height="${num(h * scale)}" rx="${num((usbA ? 2 : 4) * scale)}"/>`,
      `<text class="art-label" x="${num(cx * scale)}" y="${num((box.y + box.h + 16) * scale)}" text-anchor="middle">${esc(port.id)}</text>`,
    ];
  });
}

/** The caption states which data the drawing is based on. */
function captionText(model) {
  return model?.sku ? `${model.sku} · drawn to reported ports` : "drawn · ports as reported";
}

/** Accessible name: what the drawing represents and how much was reported. */
function ariaLabel(model, count) {
  const plural = count === 1 ? "connector" : "connectors";
  const who = model?.sku ? [model.sku, model.name].filter(Boolean).join(" ") : "Unidentified device";
  return `${who}, ${count} reported ${plural}`;
}

/**
 * Render a device as SVG markup.
 *
 * @param {object} [options]
 * @param {object|null} [options.model] registry entry (sku, name, portCount)
 * @param {Array<{id: string, modeName: string|null}>} [options.ports] reported ports, in order
 * @param {number} [options.width] rendered width; the drawing scales with it
 * @returns {string} SVG markup
 */
export function renderDeviceArt({ model = null, ports = [], width = WIDTH } = {}) {
  const list = Array.isArray(ports) ? ports : [];
  const portCount = Number(model?.portCount);
  const count = Number.isFinite(portCount) ? portCount : list.length;
  const scale = width / WIDTH;
  const box = bodyBox(count > 4);
  const parts = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${num(width)} ${num(HEIGHT * scale)}" class="panel-art" role="img" aria-label="${esc(ariaLabel(model, list.length))}">`,
    `<rect class="art-body" x="${num(box.x * scale)}" y="${num(box.y * scale)}" width="${num(box.w * scale)}" height="${num(box.h * scale)}" rx="${num(box.rx * scale)}"/>`,
    displayStrip(model, box, scale),
    ...portSlots(list, box, scale),
    `<text class="art-caption" x="${num((WIDTH / 2) * scale)}" y="${num(150 * scale)}" text-anchor="middle">${esc(captionText(model))}</text>`,
    "</svg>",
  ];
  return parts.filter(Boolean).join("\n");
}
