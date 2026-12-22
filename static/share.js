const token = window.SHARE_TOKEN || "";
const editable = window.SHARE_MODE === "edit";

const canvas = document.getElementById("share-canvas");
const canvasContent = document.getElementById("canvas-content");
const wires = document.getElementById("world-wires");
const zoomLevel = document.getElementById("canvas-zoom-level");
const saveState = document.getElementById("share-save-state");

const IMAGE_PATTERN = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|tiff?)$/i;
const MIN_CANVAS_ZOOM = 0.5;
const MAX_CANVAS_ZOOM = 2;
const CANVAS_ZOOM_STEP = 0.1;
const CANVAS_DOT_SIZE = 24;
const MIN_NODE_WIDTH = 120;
const MIN_NODE_HEIGHT = 80;
const MIN_FONT_SIZE = 8;
const MAX_FONT_SIZE = 48;
const DEFAULT_FONT_SIZE = 12;
const DEFAULT_NODE_COLOR = "#171d2a";
const VIEWPORT_KEY = `mundinhos.shareViewport.${token}`;

let nodes = [];
let links = [];
let selectedNodeId = null;
let zoom = 1;
let panX = 0;
let panY = 0;
let panState = null;
let panMoved = false;
let viewportTimer = null;
let saveTimer = null;
let saving = false;
let saveAgain = false;
let hideSaveTimer = null;

function clampZoom(value) {
  return Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, Math.round(value * 10) / 10));
}

function updateZoomUi() {
  zoomLevel.textContent = `${Math.round(zoom * 100)}%`;
  document.getElementById("btn-zoom-in").disabled = zoom >= MAX_CANVAS_ZOOM;
  document.getElementById("btn-zoom-out").disabled = zoom <= MIN_CANVAS_ZOOM;
}

function updateTransform() {
  canvasContent.style.transform = `translate(${panX}px, ${panY}px) scale(${zoom})`;
  canvas.style.backgroundPosition = `${panX}px ${panY}px`;
  canvas.style.backgroundSize = `${CANVAS_DOT_SIZE * zoom}px ${CANVAS_DOT_SIZE * zoom}px`;
  clearTimeout(viewportTimer);
  viewportTimer = setTimeout(() => {
    localStorage.setItem(VIEWPORT_KEY, JSON.stringify({ x: Math.round(panX), y: Math.round(panY), zoom }));
  }, 300);
}

function setZoom(value) {
  zoom = clampZoom(value);
  updateTransform();
  updateZoomUi();
}

function restoreViewport() {
  try {
    const saved = JSON.parse(localStorage.getItem(VIEWPORT_KEY) || "null");
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      panX = saved.x;
      panY = saved.y;
      if (Number.isFinite(saved.zoom)) zoom = clampZoom(saved.zoom);
    }
  } catch (error) {
    // posição salva inválida: volta ao início
  }
  updateTransform();
  updateZoomUi();
}

function zoomAt(clientX, clientY, delta) {
  const next = clampZoom(zoom + delta);
  if (next === zoom) return;
  const rect = canvas.getBoundingClientRect();
  const pointerX = clientX - rect.left;
  const pointerY = clientY - rect.top;
  const ratio = next / zoom;
  panX = pointerX - (pointerX - panX) * ratio;
  panY = pointerY - (pointerY - panY) * ratio;
  setZoom(next);
}

function startPan(event) {
  if (event.button !== 0 && event.button !== 1) return;
  if (event.target.closest(".world-node, .canvas-zoom-controls, .canvas-footer")) return;
  event.preventDefault();
  panMoved = false;
  panState = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    originX: panX,
    originY: panY,
  };
  canvas.setPointerCapture(event.pointerId);
  canvas.classList.add("is-panning");
}

function movePan(event) {
  if (!panState || event.pointerId !== panState.pointerId) return;
  const deltaX = event.clientX - panState.startX;
  const deltaY = event.clientY - panState.startY;
  if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) panMoved = true;
  panX = panState.originX + deltaX;
  panY = panState.originY + deltaY;
  updateTransform();
}

function endPan(event) {
  if (!panState || event.pointerId !== panState.pointerId) return;
  panState = null;
  canvas.classList.remove("is-panning");
}

function handleWheel(event) {
  if (event.target.closest(".canvas-zoom-controls, .canvas-footer")) return;
  event.preventDefault();
  if (event.ctrlKey) {
    zoomAt(event.clientX, event.clientY, event.deltaY < 0 ? CANVAS_ZOOM_STEP : -CANVAS_ZOOM_STEP);
    return;
  }
  const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? canvas.clientHeight : 1;
  const deltaX = event.deltaX * multiplier;
  const deltaY = event.deltaY * multiplier;
  if (event.shiftKey) {
    panX -= deltaX || deltaY;
  } else {
    panX -= deltaX;
    panY -= deltaY;
  }
  updateTransform();
}

function clampNodeWidth(value) {
  const width = Number(value) || 150;
  return Math.max(MIN_NODE_WIDTH, width);
}

function clampNodeHeight(value) {
  if (value === undefined || value === null || value === "") return null;
  const height = Number(value) || MIN_NODE_HEIGHT;
  return Math.max(MIN_NODE_HEIGHT, height);
}

function clampFontSize(value) {
  const size = Number(value) || DEFAULT_FONT_SIZE;
  return Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, Math.round(size)));
}

function fileUrl(node) {
  return `/s/${encodeURIComponent(token)}/files/${encodeURIComponent(node.libraryId)}/${encodeURI(node.name)}`;
}

function nodeImage(node) {
  if (node.type !== "file" || !node.libraryId || !IMAGE_PATTERN.test(node.name || "")) return null;
  return fileUrl(node);
}

function nodeWebUrl(node) {
  if (node.type !== "web") return null;
  const url = String(node.url || "");
  return /^https?:\/\//i.test(url) ? url : null;
}

function webHost(url) {
  try {
    return new URL(url).hostname || url;
  } catch (error) {
    return url;
  }
}

function listItemGroups(node) {
  const items = Array.isArray(node.items) ? node.items : [];
  const groups = [];
  const bySection = new Map();
  items.forEach((item, index) => {
    const section = String(item.section || "").trim();
    if (!bySection.has(section)) {
      const group = { section, entries: [] };
      bySection.set(section, group);
      groups.push(group);
    }
    bySection.get(section).entries.push({ item, index });
  });
  return groups;
}

function renderListItems(node) {
  const items = Array.isArray(node.items) ? node.items : [];
  if (!items.length) return '<div class="node-list-empty">Lista vazia</div>';
  const done = items.filter((item) => item.done).length;
  const percent = Math.round((done / items.length) * 100);
  return `<ul class="node-list">
    ${listItemGroups(node).map((group) => `
      ${group.section ? `<li class="node-list-section">${escapeHtml(group.section)}</li>` : ""}
      ${group.entries.map(({ item, index }) => `
        <li class="node-list-item${item.done ? " is-done" : ""}">
          <input type="checkbox" data-node-list-toggle="${index}" ${item.done ? "checked" : ""} ${editable ? "" : "disabled"}>
          <span>${inlineMarkdown(item.text)}</span>
        </li>`).join("")}
    `).join("")}
  </ul>
  <div class="node-list-progress" title="${done} de ${items.length} itens concluídos">
    <span class="node-list-progress-bar"><i style="width: ${percent}%"></i></span>
    <small class="world-node-progress">${done}/${items.length}</small>
  </div>`;
}

function render() {
  canvasContent.querySelectorAll(".world-node").forEach((el) => el.remove());
  for (const node of nodes) {
    const el = document.createElement("div");
    el.className = "world-node";
    el.dataset.id = node.id;
    el.style.left = `${Number(node.x) || 0}px`;
    el.style.top = `${Number(node.y) || 0}px`;
    const imageUrl = nodeImage(node);
    const webUrl = nodeWebUrl(node);
    el.style.width = `${clampNodeWidth(node.width || (imageUrl ? 320 : webUrl ? 360 : 150))}px`;
    const height = clampNodeHeight(node.height);
    if (height) {
      if (node.type === "list") el.style.minHeight = `${height}px`;
      else el.style.height = `${height}px`;
    }
    el.classList.toggle("selected", node.id === selectedNodeId);
    el.classList.toggle("has-image", Boolean(imageUrl));
    el.classList.toggle("has-media", Boolean(webUrl));
    el.classList.toggle("is-list", node.type === "list");
    if (imageUrl) {
      el.innerHTML = `<img class="world-node-image" src="${escapeAttribute(imageUrl)}" alt="${escapeAttribute(node.name)}" draggable="false">`;
      const image = el.querySelector("img");
      image.addEventListener("error", () => image.remove());
      if (height) image.style.height = "100%";
    } else if (webUrl) {
      el.innerHTML = `<span class="world-node-media-label">🌐 ${escapeHtml(webHost(webUrl))}`
        + `<a class="world-node-open-link" href="${escapeAttribute(webUrl)}" target="_blank" rel="noopener noreferrer">abrir ↗</a></span>`
        + `<iframe class="world-node-web" src="${escapeAttribute(webUrl)}" title="${escapeAttribute(node.name)}" loading="lazy" referrerpolicy="no-referrer"></iframe>`;
    } else {
      el.style.backgroundColor = /^#[0-9a-f]{6}$/i.test(node.color || "") ? node.color : DEFAULT_NODE_COLOR;
      el.style.setProperty("--node-font-size", `${clampFontSize(node.fontSize)}px`);
      if (node.fontFamily) el.style.setProperty("--node-font-family", node.fontFamily);
      if (/^#[0-9a-f]{6}$/i.test(node.fontColor || "")) el.style.setProperty("--node-text-color", node.fontColor);
      el.innerHTML = `
        <span class="world-node-name${node.type === "note" ? " editable" : ""}">${node.type === "note" ? renderMarkdown(node.name) : escapeHtml(node.name)}</span>
        ${node.type === "list" ? renderListItems(node) : ""}`;
    }
    el.querySelectorAll("a").forEach((anchor) => {
      anchor.addEventListener("pointerdown", (event) => event.stopPropagation());
      anchor.addEventListener("click", (event) => event.stopPropagation());
    });
    el.addEventListener("dblclick", () => handleDoubleClick(node, el));
    if (editable) {
      el.addEventListener("pointerdown", startDrag);
      el.querySelectorAll("[data-node-list-toggle]").forEach((checkbox) => {
        checkbox.addEventListener("pointerdown", (event) => event.stopPropagation());
        checkbox.addEventListener("change", () => {
          const item = node.items?.[Number(checkbox.dataset.nodeListToggle)];
          if (!item) return;
          item.done = checkbox.checked;
          render();
          drawWires();
          scheduleSave();
        });
      });
    }
    canvasContent.appendChild(el);
  }
  drawWires();
}

function drawWires() {
  wires.setAttribute("viewBox", `0 0 ${canvasContent.clientWidth} ${canvasContent.clientHeight}`);
  wires.innerHTML = "";
  for (const link of links) {
    const [aId, bId] = link;
    const a = canvasContent.querySelector(`[data-id="${CSS.escape(aId)}"]`);
    const b = canvasContent.querySelector(`[data-id="${CSS.escape(bId)}"]`);
    if (!a || !b) continue;
    const x1 = a.offsetLeft + a.offsetWidth / 2;
    const y1 = a.offsetTop + a.offsetHeight / 2;
    const x2 = b.offsetLeft + b.offsetWidth / 2;
    const y2 = b.offsetTop + b.offsetHeight / 2;
    const dx = Math.abs(x2 - x1) * 0.45;
    const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
    const width = Number(link[3]);
    const strokeWidth = Number.isFinite(width) ? Math.min(12, Math.max(1, Math.round(width))) : 2;
    const border = /^#[0-9a-f]{6}$/i.test(link[4] || "") ? link[4] : "";
    if (border) {
      const borderPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      borderPath.setAttribute("d", d);
      borderPath.style.stroke = border;
      borderPath.style.strokeWidth = `${strokeWidth + 4}px`;
      borderPath.style.pointerEvents = "none";
      wires.appendChild(borderPath);
    }
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.style.stroke = /^#[0-9a-f]{6}$/i.test(link[2] || "") ? link[2] : "#657087";
    path.style.strokeWidth = `${strokeWidth}px`;
    path.style.pointerEvents = "none";
    wires.appendChild(path);
  }
}

function selectNode(id) {
  selectedNodeId = id;
  canvasContent.querySelectorAll(".world-node").forEach((el) => {
    el.classList.toggle("selected", el.dataset.id === id);
  });
}

function startDrag(event) {
  if (!editable || event.button !== 0) return;
  if (event.target.closest("a")) return;
  const el = event.currentTarget;
  const node = nodes.find((item) => item.id === el.dataset.id);
  if (!node) return;
  selectNode(node.id);
  const startX = event.clientX;
  const startY = event.clientY;
  const originX = Number(node.x) || 0;
  const originY = Number(node.y) || 0;
  el.setPointerCapture(event.pointerId);
  let moved = false;
  const move = (moveEvent) => {
    moved = true;
    node.x = originX + (moveEvent.clientX - startX) / zoom;
    node.y = originY + (moveEvent.clientY - startY) / zoom;
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
    drawWires();
  };
  const up = () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    if (moved) scheduleSave();
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}

function handleDoubleClick(node, el) {
  if (node.type === "file") {
    window.open(fileUrl(node), "_blank", "noopener");
    return;
  }
  if (node.type === "web" && nodeWebUrl(node)) {
    window.open(node.url, "_blank", "noopener");
    return;
  }
  if (!editable) return;
  if (node.type === "list") {
    const text = window.prompt("Adicionar item à lista", "");
    if (text && text.trim()) {
      node.items = Array.isArray(node.items) ? node.items : [];
      node.items.push({ text: text.trim(), done: false });
      render();
      scheduleSave();
    }
    return;
  }
  const nameEl = el.querySelector(".world-node-name");
  if (nameEl) beginEditName(node, nameEl);
}

function beginEditName(node, element) {
  if (element.isContentEditable) return;
  element.innerHTML = "";
  element.textContent = node.name;
  element.contentEditable = "true";
  element.focus();
  const range = document.createRange();
  range.selectNodeContents(element);
  range.collapse(false);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
  let cancelled = false;
  const finish = () => {
    element.contentEditable = "false";
    if (cancelled) {
      render();
      return;
    }
    node.name = element.innerText.replace(/\n$/, "");
    render();
    scheduleSave();
  };
  element.addEventListener("blur", finish, { once: true });
  element.addEventListener("keydown", (event) => {
    if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      element.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelled = true;
      element.blur();
    } else {
      event.stopPropagation();
    }
  });
}

function nodePosition(count) {
  const centerX = (canvas.clientWidth / 2 - panX) / zoom;
  const centerY = (canvas.clientHeight / 2 - panY) / zoom;
  const offset = (count % 8) * 22;
  return { x: Math.round(centerX - 75 + offset), y: Math.round(centerY - 50 + offset) };
}

function addNote() {
  const position = nodePosition(nodes.length);
  const node = { id: crypto.randomUUID(), type: "note", name: "", x: position.x, y: position.y };
  nodes.push(node);
  selectedNodeId = node.id;
  render();
  scheduleSave();
  const nameEl = canvasContent.querySelector(`[data-id="${CSS.escape(node.id)}"] .world-node-name`);
  if (nameEl) beginEditName(node, nameEl);
}

function addList() {
  const name = window.prompt("Nome da lista", "Nova lista");
  if (!name || !name.trim()) return;
  const position = nodePosition(nodes.length);
  nodes.push({ id: crypto.randomUUID(), type: "list", name: name.trim(), x: position.x, y: position.y, items: [] });
  render();
  scheduleSave();
}

function setSaveState(text, state) {
  saveState.textContent = text;
  saveState.className = `share-save-state ${state || ""}`.trim();
  clearTimeout(hideSaveTimer);
  if (state === "saved") {
    hideSaveTimer = setTimeout(() => saveState.classList.add("hidden"), 2500);
  }
}

function scheduleSave() {
  if (!editable) return;
  setSaveState("Salvando…", "saving");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(saveNow, 500);
}

async function saveNow() {
  if (!editable) return;
  if (saving) {
    saveAgain = true;
    return;
  }
  saving = true;
  try {
    const response = await fetch(`/api/shared/${encodeURIComponent(token)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ nodes, links }),
    });
    if (!response.ok) {
      const result = await response.json().catch(() => ({}));
      setSaveState(result.error || "Não foi possível salvar", "error");
    } else {
      setSaveState("Salvo", "saved");
    }
  } catch (error) {
    setSaveState("Não foi possível salvar", "error");
  } finally {
    saving = false;
    if (saveAgain) {
      saveAgain = false;
      scheduleSave();
    }
  }
}

async function loadWorld() {
  try {
    const response = await fetch(`/api/shared/${encodeURIComponent(token)}`);
    if (!response.ok) {
      canvasContent.innerHTML = '<div class="inspector-empty" style="padding:24px">Não foi possível carregar este mundo.</div>';
      return;
    }
    const data = await response.json();
    nodes = Array.isArray(data.world?.nodes) ? data.world.nodes : [];
    links = Array.isArray(data.world?.links) ? data.world.links : [];
    render();
    restoreViewport();
  } catch (error) {
    canvasContent.innerHTML = '<div class="inspector-empty" style="padding:24px">Não foi possível carregar este mundo.</div>';
  }
}

document.getElementById("btn-zoom-in").addEventListener("click", () => setZoom(zoom + CANVAS_ZOOM_STEP));
document.getElementById("btn-zoom-out").addEventListener("click", () => setZoom(zoom - CANVAS_ZOOM_STEP));
document.getElementById("btn-add-note")?.addEventListener("click", addNote);
document.getElementById("btn-add-list")?.addEventListener("click", addList);
canvas.addEventListener("pointerdown", startPan);
canvas.addEventListener("pointermove", movePan);
canvas.addEventListener("pointerup", endPan);
canvas.addEventListener("pointercancel", endPan);
canvas.addEventListener("lostpointercapture", endPan);
canvas.addEventListener("wheel", handleWheel, { passive: false });
canvas.addEventListener("click", (event) => {
  if (panMoved) {
    panMoved = false;
    return;
  }
  if (event.target.closest(".world-node, .canvas-zoom-controls, .canvas-footer")) return;
  selectNode(null);
});
document.addEventListener("keydown", (event) => {
  if (!editable || !selectedNodeId) return;
  if (event.target.closest("input, textarea, [contenteditable]:not([contenteditable='false'])")) return;
  if (event.key === "Delete" || event.key === "Backspace") {
    event.preventDefault();
    nodes = nodes.filter((node) => node.id !== selectedNodeId);
    links = links.filter((link) => !link.includes(selectedNodeId));
    selectedNodeId = null;
    render();
    scheduleSave();
  } else if (event.key === "Escape") {
    selectNode(null);
  }
});
window.addEventListener("resize", () => drawWires());

loadWorld();
