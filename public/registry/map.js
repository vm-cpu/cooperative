import {
  planCells,
  landmarks,
  planLabel,
  findRegistryGarage,
  rowLabels,
  entrance,
} from "./site-plan.js";
import { fitScale, planCenter, rotatePoint } from "./map-camera.js";
const SVG = "http://www.w3.org/2000/svg";
const DEFAULT_ANGLE = 0;
// Versioned preference: the old coordinate system used a different zero direction.
const ANGLE_KEY = "cooperative-map-angle-v2";
let disposeMap = () => {};
let camera;
let previousSearch;
let lastCell;
function node(name, attributes = {}, text) {
  const element = document.createElementNS(SVG, name);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  if (text !== undefined) element.textContent = text;
  return element;
}
export function renderMap(host, data, filters, matches, cellUrl, rowUrl, openGarage) {
  disposeMap();
  host.innerHTML = `<div class="map-controls" aria-label="Керування картою">
    <button type="button" data-map="in">Збільшити</button><button type="button" data-map="out">Зменшити</button>
    <button type="button" data-map="left">↶ Ліворуч</button><button type="button" data-map="right">Праворуч ↷</button>
    <button type="button" data-map="reset">Початковий вигляд</button>
    </div><p class="map-help">КПП — зі сторони в’їзду. Перетягніть карту або використайте стрілки. Масштаб змінюється колесом миші або двома пальцями. «?» — номер уточнюється.</p>
    <div class="map-layout"><div class="map-viewport" tabindex="0" role="region" aria-label="Карта кооперативу. Стрілки пересувають карту, плюс і мінус змінюють масштаб."></div>
    <div class="map-sidebar"><section class="map-selector"><h2>Обрати ряд</h2><div class="map-row-buttons">${[
      ...new Set(planCells.map((c) => c.row)),
    ]
      .sort((a, b) => a - b)
      .map(
        (row) =>
          `<a class="button quiet" href="${rowUrl(row).replaceAll("&", "&amp;")}">Ряд ${row}</a>`,
      )
      .join("")}</div><p>Ряд 4 умовний. Його номери й розташування орієнтовні.</p></section>
    <section class="map-garage-panel" aria-label="Картка гаража" tabindex="-1" hidden></section></div></div>
    <p class="map-disclaimer">Чернетка за фото паперового плану. Розміри приблизні. Номери зі знаком «?» та межі потребують звірки. Власники у картках вигадані.</p>`;
  const viewport = host.querySelector(".map-viewport");
  const svg = node("svg", {
    viewBox: "0 0 1000 600",
    role: "group",
    "aria-label": "Схема розташування гаражів",
  });
  const world = node("g");
  svg.append(world);
  viewport.append(svg);
  let angle = DEFAULT_ANGLE;
  let zoom = 1;
  let panX = 0;
  let panY = 0;
  const pointers = new Map();
  const selector = host.querySelector(".map-selector");
  const panel = host.querySelector(".map-garage-panel");
  let selection;
  let drag;
  const closeGarage = () => {
    panel.hidden = true;
    panel.replaceChildren();
    selector.hidden = false;
    selection?.focus({ preventScroll: true });
  };
  panel.addEventListener("keydown", (event) => {
    if (event.key === "Escape") closeGarage();
  });
  let dragged = false;
  let panFrame = null;
  try {
    angle = Number(localStorage.getItem(ANGLE_KEY) ?? DEFAULT_ANGLE);
  } catch {
    /* Storage can be disabled. */
  }
  if (!Number.isFinite(angle)) angle = DEFAULT_ANGLE;
  if (camera) ({ angle, zoom, panX, panY } = camera);
  const matchingIds = new Set(matches.map((g) => g.id));
  const query = (filters.q || "").trim().toLocaleLowerCase("uk");
  const hasFilter = Boolean(
    query || filters.row || filters.missing || filters.technical || filters.issue,
  );
  const labels = [];
  const garageNodes = [];
  function choose(cell, garage, group) {
    lastCell = cell.id;
    if (!garage) {
      location.hash = cellUrl(cell);
      return;
    }
    selection = group;
    viewport.querySelector(".map-cell.selected")?.classList.remove("selected");
    group.classList.add("selected");
    selector.hidden = true;
    panel.hidden = false;
    openGarage(garage, panel, closeGarage);
  }
  for (const cell of planCells) {
    const garage = findRegistryGarage(data, cell);
    const directMatch =
      cell.number !== null && planLabel(cell).toLocaleLowerCase("uk").includes(query);
    const rowMatch = !filters.row || cell.row === filters.row;
    const needsRegistry = filters.missing || filters.technical || filters.issue;
    const match =
      rowMatch && (garage ? matchingIds.has(garage.id) : !needsRegistry && (!query || directMatch));
    const group = node("g", {
      class: `map-cell${lastCell === cell.id ? " selected" : ""}${cell.row === "4" ? " provisional" : ""}${cell.number === null ? " uncertain" : ""}${hasFilter && match ? " match" : ""}${hasFilter && !match ? " dimmed" : ""}`,
      tabindex: garageNodes.length === 0 ? 0 : -1,
      role: "button",
      "aria-label":
        cell.number === null
          ? `Ряд ${cell.row}, номер уточнюється, місце ${cell.id}`
          : `Гараж ${planLabel(cell)}`,
      "data-cell": cell.id,
      "data-record": cell.id,
    });
    group.append(node("polygon", { points: cell.points.map((p) => p.join(",")).join(" ") }));
    const label = node(
      "text",
      {
        x: cell.x,
        y: cell.y,
        "text-anchor": "middle",
        "dominant-baseline": "central",
        "aria-hidden": "true",
      },
      cell.number ?? "?",
    );
    group.append(label);
    labels.push({ element: label, x: cell.x, y: cell.y });
    group.addEventListener("click", () => {
      if (!dragged) choose(cell, garage, group);
    });
    group.addEventListener("focus", () => {
      for (const item of garageNodes)
        item.element.setAttribute("tabindex", item.element === group ? "0" : "-1");
    });
    group.addEventListener("keydown", (event) => {
      const offset = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
      if (offset) {
        event.preventDefault();
        event.stopPropagation();
        const index = garageNodes.findIndex((item) => item.element === group);
        const next = garageNodes[(index + offset + garageNodes.length) % garageNodes.length];
        centerCell(next.cell);
        next.element.focus({ preventScroll: true });
      }
      if (event.key === "Enter" || event.key === " ") {
        event.preventDefault();
        choose(cell, garage, group);
      }
    });
    world.append(group);
    garageNodes.push({ cell, match, element: group });
  }
  for (const item of rowLabels) {
    const label = node(
      "text",
      {
        x: item.x,
        y: item.y,
        class: "map-row",
        "text-anchor": "middle",
        "dominant-baseline": "central",
      },
      item.name,
    );
    labels.push({ element: label, x: item.x, y: item.y });
    world.append(label);
  }
  for (const item of landmarks) {
    const group = node("g", { class: "map-landmark", "data-landmark": item.id });
    group.append(
      node("rect", {
        x: item.x - item.w / 2,
        y: item.y - item.h / 2,
        width: item.w,
        height: item.h,
        rx: 3,
      }),
    );
    const label = node(
      "text",
      { x: item.x, y: item.y, "text-anchor": "middle", "dominant-baseline": "central" },
      item.name,
    );
    labels.push({ element: label, x: item.x, y: item.y, landmark: item });
    group.append(label);
    world.append(group);
  }
  const entranceLabel = node(
    "text",
    { x: entrance.x, y: entrance.y, class: "map-entrance", "text-anchor": "middle" },
    "В’ЇЗД ↑",
  );
  labels.push({ element: entranceLabel, x: entrance.x, y: entrance.y });
  world.append(entranceLabel);
  let width = viewport.clientWidth,
    height = viewport.clientHeight;
  const scale = () => fitScale(width, height, angle) * zoom;
  function centerCell(cell) {
    const position = rotatePoint(cell.x - planCenter.x, cell.y - planCenter.y, angle);
    panX = -scale() * position.x;
    panY = -scale() * position.y;
    update();
  }
  function updatePosition() {
    camera = { angle, zoom, panX, panY };
    world.setAttribute(
      "transform",
      `translate(${width / 2 + panX} ${height / 2 + panY}) scale(${scale()}) rotate(${angle}) translate(${-planCenter.x} ${-planCenter.y})`,
    );
  }
  let labelAngle;
  function update() {
    svg.classList.toggle("map-overview", zoom < 4);
    svg.setAttribute("viewBox", `0 0 ${width} ${height}`);
    updatePosition();
    host.querySelector('[data-map="in"]').disabled = zoom >= 20;
    host.querySelector('[data-map="out"]').disabled = zoom <= 1;
    if (labelAngle === angle) return;
    labelAngle = angle;
    const radians = (angle * Math.PI) / 180;
    for (const label of labels) {
      label.element.setAttribute("transform", `rotate(${-angle} ${label.x} ${label.y})`);
      if (label.landmark) {
        const { w, h, name } = label.landmark;
        const available = Math.abs(w * Math.cos(radians)) + Math.abs(h * Math.sin(radians));
        label.element.style.fontSize = `${Math.min(17, (available - 6) / (name.length * 0.65))}px`;
      }
    }
  }
  function action(name) {
    const oldAngle = angle,
      oldScale = scale();
    if (name === "in") zoom = Math.min(20, zoom * 1.5);
    if (name === "out") zoom = Math.max(1, zoom / 1.5);
    if (name === "left") angle -= 90;
    if (name === "right") angle += 90;
    if (name === "reset") {
      angle = DEFAULT_ANGLE;
      zoom = 1;
      panX = 0;
      panY = 0;
    }
    angle = (angle + 360) % 360;
    if (name !== "reset") {
      const rotatedPan = rotatePoint(panX, panY, angle - oldAngle);
      panX = (rotatedPan.x * scale()) / oldScale;
      panY = (rotatedPan.y * scale()) / oldScale;
    }
    try {
      localStorage.setItem(ANGLE_KEY, String(angle));
    } catch {
      /* Optional preference. */
    }
    update();
  }
  host.querySelector(".map-controls").addEventListener("click", (e) => {
    if (e.target.dataset.map) action(e.target.dataset.map);
  });
  viewport.addEventListener("keydown", (event) => {
    const movement = {
      ArrowLeft: [100, 0],
      ArrowRight: [-100, 0],
      ArrowUp: [0, 100],
      ArrowDown: [0, -100],
    }[event.key];
    if (movement) {
      event.preventDefault();
      panX += movement[0];
      panY += movement[1];
      update();
    }
    if (event.key === "+" || event.key === "=") {
      event.preventDefault();
      action("in");
    }
    if (event.key === "-") {
      event.preventDefault();
      action("out");
    }
  });
  function gesture() {
    const [first, second] = pointers.values();
    if (!second) return { x: first.x, y: first.y, distance: 0 };
    return {
      x: (first.x + second.x) / 2,
      y: (first.y + second.y) / 2,
      distance: Math.hypot(first.x - second.x, first.y - second.y),
    };
  }
  function zoomAround(next, from, to = from) {
    const bounds = viewport.getBoundingClientRect();
    const centerX = bounds.left + viewport.clientLeft + width / 2;
    const centerY = bounds.top + viewport.clientTop + height / 2;
    const oldZoom = zoom;
    zoom = Math.min(20, Math.max(1, next));
    const ratio = zoom / oldZoom;
    panX = to.x - centerX - (from.x - centerX - panX) * ratio;
    panY = to.y - centerY - (from.y - centerY - panY) * ratio;
    update();
  }
  viewport.addEventListener(
    "wheel",
    (event) => {
      if (event.ctrlKey || event.deltaY === 0) return;
      event.preventDefault();
      const units = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? height : 1;
      const factor = Math.exp((-event.deltaY * units) / 450);
      zoomAround(zoom * factor, { x: event.clientX, y: event.clientY });
    },
    { passive: false },
  );
  viewport.addEventListener("pointerdown", (event) => {
    if (event.button !== 0 || pointers.size === 2) return;
    // Keep native focus from scrolling the zoomed SVG.
    event.preventDefault();
    viewport.focus({ preventScroll: true });
    if (!pointers.size) dragged = false;
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    drag = { ...gesture(), panX, panY };
    if (pointers.size === 2) {
      dragged = true;
      for (const id of pointers.keys()) viewport.setPointerCapture(id);
    }
  });
  viewport.addEventListener("pointermove", (event) => {
    if (!pointers.has(event.pointerId)) return;
    const previous = gesture();
    pointers.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const current = gesture();
    if (pointers.size === 2) {
      const ratio = previous.distance > 0 ? current.distance / previous.distance : 1;
      zoomAround(zoom * ratio, previous, current);
      return;
    }
    const dx = current.x - drag.x;
    const dy = current.y - drag.y;
    if (!dragged && Math.hypot(dx, dy) > 6) {
      dragged = true;
      viewport.setPointerCapture(event.pointerId);
    }
    if (dragged) {
      panX = drag.panX + dx;
      panY = drag.panY + dy;
      if (panFrame === null) {
        panFrame = requestAnimationFrame(() => {
          panFrame = null;
          updatePosition();
        });
      }
    }
  });
  function releasePointer(event) {
    if (!pointers.delete(event.pointerId)) return;
    drag = pointers.size ? { ...gesture(), panX, panY } : null;
    if (panFrame !== null) {
      cancelAnimationFrame(panFrame);
      panFrame = null;
      updatePosition();
    }
  }
  viewport.addEventListener("pointerup", releasePointer);
  viewport.addEventListener("pointercancel", releasePointer);
  viewport.addEventListener("lostpointercapture", (event) => {
    if (event.target === viewport) releasePointer(event);
  });
  const visibleMatches = garageNodes.filter((g) => g.match && g.cell.number !== null);
  const search = JSON.stringify([
    query,
    filters.row || "",
    Boolean(filters.missing),
    Boolean(filters.technical),
    filters.issue || "",
  ]);
  const searchChanged = search !== previousSearch;
  previousSearch = search;
  if (hasFilter && visibleMatches.length === 1) {
    if (searchChanged) {
      zoom = Math.min(20, Math.max(6, 2 / fitScale(width, height, angle)));
      centerCell(visibleMatches[0].cell);
    }
    visibleMatches[0].element.setAttribute("tabindex", "0");
    garageNodes[0].element.setAttribute(
      "tabindex",
      visibleMatches[0] === garageNodes[0] ? "0" : "-1",
    );
  }
  update();
  const observer = new ResizeObserver(() => {
    if (!viewport.isConnected) return;
    const oldScale = scale();
    width = viewport.clientWidth;
    height = viewport.clientHeight;
    panX *= scale() / oldScale;
    panY *= scale() / oldScale;
    update();
  });
  observer.observe(viewport);
  disposeMap = () => {
    observer.disconnect();
    if (panFrame !== null) cancelAnimationFrame(panFrame);
  };
  const count = garageNodes.filter((g) => g.match && g.cell.number !== null).length;
  const status = document.createElement("p");
  status.className = "map-count";
  status.textContent = hasFilter
    ? `На карті знайдено: ${count}. Непрочитані номери можуть бути відсутні серед результатів.`
    : "Натисніть на бокс, щоб відкрити його картку.";
  host.prepend(status);
}
