// Schematic tracing of the three supplied paper-plan photographs.
// Geometry is approximate, not a survey. Null numbers require owner confirmation.
const cells = [];
function strip(id, row, start, end, numbers, width = 52) {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const length = Math.hypot(dx, dy);
  const nx = ((-dy / length) * width) / 2;
  const ny = ((dx / length) * width) / 2;
  numbers.forEach((number, i) => {
    const a = i / numbers.length;
    const b = (i + 1) / numbers.length;
    const x = start[0] + dx * a;
    const y = start[1] + dy * a;
    const xx = start[0] + dx * b;
    const yy = start[1] + dy * b;
    cells.push({
      id: `${id}-${String(i + 1).padStart(3, "0")}`,
      row: String(row),
      strip: id,
      number: number === null ? null : String(number),
      points: [
        [x + nx, y + ny],
        [xx + nx, yy + ny],
        [xx - nx, yy - ny],
        [x - nx, y - ny],
      ],
      x: (x + xx) / 2,
      y: (y + yy) / 2,
    });
  });
}
const sequence = (first, last) =>
  Array.from({ length: Math.abs(last - first) + 1 }, (_, i) => first + Math.sign(last - first) * i);
const unknown = (count) => Array(count).fill(null);
// One horizontal coordinate system, matching the user's entrance-side reference.
// Historical slot IDs and uncertain numbering stay unchanged while geometry is corrected.
strip("west", 1, [140, 1070], [1340, 1070], sequence(47, 1), 40);
strip("north", 10, [67, 992], [341, 58], sequence(1, 40), 40);
strip(
  "east",
  9,
  [369, 58],
  [2073, 694],
  sequence(0, 69).map((n) => (n >= 32 && n <= 35 ? null : n)),
  40,
);
strip("south", 9, [2110, 710], [2110, 1037], [null, 71, 72, 73], 64);
strip("entry-east", 9, [2136, 1070], [1655, 1070], [null, ...sequence(75, 87)], 40);
strip("r8", 8, [381, 280], [663, 280], sequence(1, 7), 40);
strip("r7-left", 7, [375, 426], [907, 426], sequence(31, 16), 40);
strip("r7-right", 7, [375, 386], [907, 386], [...sequence(1, 15), "16А"], 40);
strip("r6-left", 6, [330, 554], [1175, 554], unknown(29), 40);
strip("r6-right", 6, [330, 514], [1175, 514], [...unknown(26), 60, 61, 62], 40);
strip("r5-left", 5, [297, 686], [1400, 686], unknown(40), 40);
strip("r5-right", 5, [297, 646], [1400, 646], unknown(40), 40);
strip("r3-left", 3, [260, 833], [1630, 833], unknown(48), 40);
strip("r3-right", 3, [260, 793], [1460, 793], unknown(44), 40);
strip("r2-left", 2, [219, 984], [1940, 984], [...unknown(52), 110, 108, 106, 104, 102, 100], 40);
strip("r2-right", 2, [219, 944], [1940, 944], [...unknown(52), 111, 109, 107, 105, 103, 101], 40);
export const planCells = cells;
export const landmarks = [
  { id: "gate", name: "КПП", x: 1587, y: 1095, w: 70, h: 56 },
  { id: "office", name: "Правління", x: 1545, y: 790, w: 155, h: 38 },
  ...[0, 1, 2, 3].map((i) => ({
    id: `pit-${i + 1}`,
    name: "Яма",
    x: 1370 + i * 49,
    y: 1070,
    w: 42,
    h: 40,
  })),
];
export const rowLabels = [
  { name: "Ряд 1", x: 570, y: 1127 },
  { name: "Ряд 2", x: 277, y: 908 },
  { name: "Ряд 3", x: 318, y: 756 },
  { name: "Ряд 5", x: 355, y: 609 },
  { name: "Ряд 6", x: 388, y: 477 },
  { name: "Ряд 7", x: 433, y: 348 },
  { name: "Ряд 8", x: 439, y: 240 },
  { name: "Ряд 9", x: 1275, y: 347 },
  { name: "Ряд 10", x: 101, y: 647 },
];
export const entrance = { x: 1587, y: 1160 };
// Bounds include label space, not just polygons; fitting uses the actual screen aspect ratio.
export const planFrame = { x: 20, y: 20, width: 2160, height: 1180 };
export function planLabel(cell) {
  return cell.number === null ? `? · ${cell.id}` : `${cell.row}-${cell.number}`;
}
export function findRegistryGarage(data, cell) {
  if (cell.number === null) return null;
  const normalizeNumber = (n) => String(n).replace(/^0+(?=\d)/, "");
  const matches = data.garages.filter(
    (g) => g.row === cell.row && normalizeNumber(g.number) === normalizeNumber(cell.number),
  );
  return matches.length === 1 ? matches[0] : null;
}

export function rowParts(row) {
  const cells = planCells.filter((cell) => cell.row === row);
  if (row === "1") cells.reverse();
  const strips = [...new Set(cells.map((cell) => cell.strip))];
  const doubleSided = strips.some((strip) => strip.endsWith("-right"));
  const groups = doubleSided
    ? [[strips.find((s) => s.endsWith("-right")), strips.find((s) => s.endsWith("-left"))]]
    : strips.map((strip) => [strip]);
  const pages = [];
  for (const group of groups) {
    const lanes = group.map((strip) => cells.filter((cell) => cell.strip === strip));
    const count = doubleSided ? 3 : 6;
    for (let i = 0; i < Math.max(...lanes.map((lane) => lane.length)); i += count) {
      pages.push(lanes.map((lane) => lane.slice(i, i + count)));
    }
  }
  return pages;
}

export function withPlanGarages(source) {
  // Reuse every existing ID, including ambiguous records and leading-zero numbers.
  const key = (row, number) => JSON.stringify([row, String(number).replace(/^0+(?=\d)/, "")]);
  const existing = new Set(source.garages.map((g) => key(g.source.row, g.source.number)));
  const emptyGarages = planCells
    .filter((c) => c.number !== null && !existing.has(key(c.row, c.number)))
    .map((c) => ({
      id: "plan-" + c.id,
      source: { row: c.row, number: c.number },
      ownerId: null,
      type: "garage",
    }));
  return { ...source, garages: [...source.garages, ...emptyGarages] };
}
