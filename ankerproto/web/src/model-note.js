/**
 * What the panel says about model confidence.
 *
 * The port list always comes from the device. *Which* model it is may come from
 * the binary registry, from public product data, or from nowhere at all — and
 * saying which of those applies is better than implying certainty. When nothing
 * identifies the device, the best available hint is the connector count the
 * device itself reported, matched against 3-port / 4-port / n-port models that
 * public product data says exist.
 */

import { communityModelsWithPortCount } from "./registry.js";

const NAME_LIMIT = 3;

/**
 * @param {object} input
 * @param {object|null} input.model      resolved model, if any
 * @param {number} input.portCount       connectors the device reported
 * @param {string|null} input.reportedSku SKU the device reported but we cannot place
 * @param {object|null} input.identification how the model was arrived at
 * @returns {string[]} one short sentence per line
 */
export function modelNoteLines({ model, portCount = 0, reportedSku = null, identification = null }) {
  const lines = [];
  if (model) {
    if (identification?.kind === "serial-prefix") {
      // An inference, and a testable one: say what it was based on.
      lines.push(
        `Identified as ${model.name} (${model.sku}) from the serial prefix ${identification.prefix}.`,
      );
      lines.push(
        "The device reports no model number itself; this mapping comes from another unit with the same prefix, so the label on the case is the confirmation.",
      );
    } else {
      lines.push(`Identified as ${model.name} (${model.sku}).`);
    }
    if (model.portLayoutConfirmed) {
      lines.push("Port layout confirmed against the app's per-model artwork.");
    } else if (!model.ports && identification?.kind !== "serial-prefix") {
      lines.push(
        "Name and SKU come from public product data; the layout below is still exactly what the device reports.",
      );
    }
    return lines;
  }

  lines.push("Model not identified yet. Ports shown are exactly what the device reported.");
  if (reportedSku) {
    lines.push(`The device reports the SKU ${reportedSku}, which is not in the registry.`);
  } else {
    lines.push("This unit does not report a model number over Bluetooth.");
  }

  const candidates = communityModelsWithPortCount(portCount);
  if (candidates.length) {
    const shown = candidates.slice(0, NAME_LIMIT).map((c) => `${c.name} (${c.sku})`);
    const more = candidates.length > shown.length ? ` and ${candidates.length - shown.length} more` : "";
    lines.push(
      `Public product data has ${candidates.length} ${portCount}-connector Anker charger${candidates.length === 1 ? "" : "s"}${more}: ${shown.join(", ")}. The SKU on the device label settles which one it is.`,
    );
  }
  return lines;
}
