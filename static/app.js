import {
  IMAGE_PATTERN,
  AUDIO_PATTERN,
  VIDEO_PATTERN,
  SHEET_PATTERN,
  PDF_PATTERN,
  FRAME_PATTERN,
  WEB_URL_PATTERN,
  CRAWL_NODE_WIDTH,
  CRAWL_NODE_HEIGHT,
  CRAWL_GAP_X,
  CRAWL_GAP_Y,
  CRAWL_COLUMNS,
  MIN_NODE_WIDTH,
  MIN_NODE_HEIGHT,
  NODE_WIDTH_STEP,
  NODE_WIDTH_WHEEL_STEP,
  CANVAS_DOT_SIZE,
  DEFAULT_LINK_COLOR,
  DEFAULT_NODE_COLOR,
  DEFAULT_FONT_COLOR,
  MIN_CANVAS_ZOOM,
  MAX_CANVAS_ZOOM,
  CANVAS_ZOOM_STEP,
  MIN_LINK_WIDTH,
  MAX_LINK_WIDTH,
  DEFAULT_LINK_WIDTH,
  LINK_BORDER_EXTRA,
  PALETTE_LIMIT,
  DEFAULT_INSPECTOR_WIDTH,
  MIN_INSPECTOR_WIDTH,
  MAX_INSPECTOR_WIDTH,
  INSPECTOR_WIDTH_STORAGE,
  VIEWPORT_STORAGE_PREFIX,
  DEFAULT_FONT_SIZE,
  MIN_FONT_SIZE,
  MAX_FONT_SIZE,
  FONT_FAMILIES,
  WORLD_REFRESH_MS,
} from "./configs.js";

const worldsView = document.getElementById("worlds-view");
const libraryView = document.getElementById("library-view");
const worldDetail = document.getElementById("world-detail");
const worldGrid = document.getElementById("world-grid");
const libraryGrid = document.getElementById("library-grid");
const worldCanvas = document.getElementById("world-canvas");
const canvasContent = document.getElementById("canvas-content");
const worldWires = document.getElementById("world-wires");
const canvasZoomLevel = document.getElementById("canvas-zoom-level");
const buttonZoomIn = document.getElementById("btn-zoom-in");
const buttonZoomOut = document.getElementById("btn-zoom-out");
const taskFilter = document.getElementById("task-filter");
const taskFilterSummary = document.getElementById("task-filter-summary");
const worldInspector = document.getElementById("world-inspector");
const detailLayout = document.querySelector(".detail-layout");
const inspectorResizer = document.getElementById("inspector-resizer");
const worldDialog = document.getElementById("world-dialog");
const worldImagePicker = document.getElementById("world-image-picker");
const authView = document.getElementById("auth-view");
const authForm = document.getElementById("auth-form");
const authStatus = document.getElementById("auth-status");
const authSubmit = document.getElementById("auth-submit");
const fileDialog = document.getElementById("file-dialog");
const shareDialog = document.getElementById("share-dialog");
const buttonDownloadFile = document.getElementById("btn-download-file");
const promptDialog = document.getElementById("prompt-dialog");
const promptForm = document.getElementById("prompt-form");
const promptInput = document.getElementById("prompt-input");
const buttonPromptCancel = document.getElementById("btn-prompt-cancel");
const buttonPromptConfirm = document.getElementById("btn-prompt-confirm");
const trashSection = document.getElementById("trash-section");
const trashGrid = document.getElementById("trash-grid");
const historyDialog = document.getElementById("history-dialog");
const historyList = document.getElementById("history-list");

let imageZoom = 1;

let authMode = "login";
let activeFile = null;
let worldIconImage = null;
let editingWorldId = null;

let worlds = [];
let savedSections = [];
let currentWorld = null;
let selectedNodeId = null;
let selectedNodeIds = new Set();
let nodeDragMoved = false;
let selectedLinkKey = null;
let linkingFrom = null;
let connectionMode = false;
let canvasZoom = 1;
let canvasPanX = 0;
let canvasPanY = 0;
let activeCanvasPan = null;
let canvasPanMoved = false;
let nodeResizeSaveTimer = null;
let nodeNudgeSaveTimer = null;
let cardInteractionActive = false;
let activeMarquee = null;
let marqueeMoved = false;
let spacePanHeld = false;
let viewportSaveTimer = null;
let nodeClipboard = [];
let copiedNodeText = "";
let shareInfo = null;
let listFilter = "all";

function linkKey(aId, bId) {
  return [aId, bId].sort().join("|");
}

function linkWidth(link) {
  const width = Number(link[3]);
  return Number.isFinite(width)
    ? Math.min(MAX_LINK_WIDTH, Math.max(MIN_LINK_WIDTH, Math.round(width)))
    : DEFAULT_LINK_WIDTH;
}

function linkBorder(link) {
  return /^#[0-9a-f]{6}$/i.test(link[4] || "") ? link[4] : "";
}

function worldPalette() {
  if (!currentWorld) return [];
  currentWorld.palette = Array.isArray(currentWorld.palette)
    ? currentWorld.palette.filter((color) => /^#[0-9a-f]{6}$/i.test(color || ""))
    : [];
  return currentWorld.palette;
}

function seedPaletteFromWorld() {
  if (!currentWorld) return;
  const palette = worldPalette();
  const used = [];
  for (const node of currentWorld.nodes || []) {
    used.push(node.color, node.fontColor);
  }
  for (const link of currentWorld.links || []) {
    used.push(link[2], link[4]);
  }
  for (const color of used) {
    if (!/^#[0-9a-f]{6}$/i.test(color || "")) continue;
    const normalized = color.toLowerCase();
    if (!palette.includes(normalized)) palette.push(normalized);
  }
  currentWorld.palette = palette.slice(-PALETTE_LIMIT);
}

function rememberColor(color) {
  if (!currentWorld || !/^#[0-9a-f]{6}$/i.test(color || "")) return;
  const normalized = color.toLowerCase();
  const palette = worldPalette().filter((item) => item.toLowerCase() !== normalized);
  currentWorld.palette = [normalized, ...palette].slice(0, PALETTE_LIMIT);
  refreshColorPalettes();
}

function colorPaletteMarkup(targetId) {
  const palette = worldPalette();
  if (!palette.length) return "";
  return `<div class="color-palette" data-palette-target="${escapeAttribute(targetId)}">
    ${palette.map((color) => `<button type="button" class="palette-swatch" style="--swatch:${escapeAttribute(color)}" data-color="${escapeAttribute(color)}" title="Usar ${escapeAttribute(color)}" aria-label="Usar cor ${escapeAttribute(color)}"></button>`).join("")}
  </div>`;
}

function refreshColorPalettes() {
  worldInspector.querySelectorAll(".color-palette").forEach((paletteEl) => {
    const markup = colorPaletteMarkup(paletteEl.dataset.paletteTarget);
    if (!markup) {
      paletteEl.remove();
      return;
    }
    const template = document.createElement("template");
    template.innerHTML = markup;
    paletteEl.innerHTML = template.content.firstElementChild.innerHTML;
  });
}

function setCanvasZoom(value) {
  canvasZoom = Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, Math.round(value * 10) / 10));
  updateCanvasTransform();
  canvasZoomLevel.textContent = `${Math.round(canvasZoom * 100)}%`;
  buttonZoomIn.disabled = canvasZoom >= MAX_CANVAS_ZOOM;
  buttonZoomOut.disabled = canvasZoom <= MIN_CANVAS_ZOOM;
}

function updateCanvasTransform() {
  canvasContent.style.transform = `translate(${canvasPanX}px, ${canvasPanY}px) scale(${canvasZoom})`;
  worldCanvas.style.backgroundPosition = `${canvasPanX}px ${canvasPanY}px`;
  worldCanvas.style.backgroundSize = `${CANVAS_DOT_SIZE * canvasZoom}px ${CANVAS_DOT_SIZE * canvasZoom}px`;
  scheduleViewportSave();
}

function viewportStorageKey() {
  return `${VIEWPORT_STORAGE_PREFIX}${currentWorld.id}`;
}

function saveViewportNow() {
  if (!currentWorld) return;
  localStorage.setItem(viewportStorageKey(), JSON.stringify({
    x: Math.round(canvasPanX),
    y: Math.round(canvasPanY),
    zoom: canvasZoom,
  }));
}

function scheduleViewportSave() {
  if (!currentWorld) return;
  clearTimeout(viewportSaveTimer);
  viewportSaveTimer = setTimeout(saveViewportNow, 300);
}

function restoreViewport() {
  canvasPanX = 0;
  canvasPanY = 0;
  let zoom = 1;
  try {
    const saved = JSON.parse(localStorage.getItem(viewportStorageKey()) || "null");
    if (saved && Number.isFinite(saved.x) && Number.isFinite(saved.y)) {
      canvasPanX = saved.x;
      canvasPanY = saved.y;
      if (Number.isFinite(saved.zoom)) zoom = saved.zoom;
    }
  } catch (error) {
    // posição salva inválida: volta ao início
  }
  setCanvasZoom(zoom);
  updateCanvasTransform();
}

function startCanvasPan(event) {
  if (event.target.closest(".canvas-zoom-controls, .canvas-footer")) return;
  const onNode = event.target.closest(".world-node");
  const onWire = event.target.closest(".world-wires path");
  const middleButton = event.button === 1;
  if (!middleButton && (event.button !== 0 || onNode || onWire)) return;
  event.preventDefault();
  if (!middleButton && !spacePanHeld) {
    startMarquee(event);
    return;
  }
  canvasPanMoved = false;
  activeCanvasPan = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    originX: canvasPanX,
    originY: canvasPanY,
  };
  worldCanvas.setPointerCapture(event.pointerId);
  worldCanvas.classList.add("is-panning");
}

function moveCanvasPan(event) {
  if (activeMarquee && event.pointerId === activeMarquee.pointerId) {
    updateMarquee(event);
    return;
  }
  if (!activeCanvasPan || event.pointerId !== activeCanvasPan.pointerId) return;
  const deltaX = event.clientX - activeCanvasPan.startX;
  const deltaY = event.clientY - activeCanvasPan.startY;
  if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) canvasPanMoved = true;
  canvasPanX = activeCanvasPan.originX + deltaX;
  canvasPanY = activeCanvasPan.originY + deltaY;
  updateCanvasTransform();
}

function endCanvasPan(event) {
  if (activeMarquee && event.pointerId === activeMarquee.pointerId) {
    endMarquee(event);
    return;
  }
  if (!activeCanvasPan || event.pointerId !== activeCanvasPan.pointerId) return;
  activeCanvasPan = null;
  worldCanvas.classList.remove("is-panning");
}

function startMarquee(event) {
  marqueeMoved = false;
  activeMarquee = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    bounds: worldCanvas.getBoundingClientRect(),
    baseSelection: event.shiftKey || event.ctrlKey || event.metaKey ? new Set(selectedNodeIds) : new Set(),
  };
  worldCanvas.setPointerCapture(event.pointerId);
  worldCanvas.classList.add("is-selecting");
}

function updateMarquee(event) {
  const marquee = activeMarquee;
  if (!marquee || event.pointerId !== marquee.pointerId) return;
  const left = Math.min(marquee.startX, event.clientX);
  const top = Math.min(marquee.startY, event.clientY);
  const width = Math.abs(event.clientX - marquee.startX);
  const height = Math.abs(event.clientY - marquee.startY);
  if (width > 3 || height > 3) marqueeMoved = true;
  let box = worldCanvas.querySelector(".selection-box");
  if (!box) {
    box = document.createElement("div");
    box.className = "selection-box";
    worldCanvas.appendChild(box);
  }
  box.style.left = `${left - marquee.bounds.left}px`;
  box.style.top = `${top - marquee.bounds.top}px`;
  box.style.width = `${width}px`;
  box.style.height = `${height}px`;
  if (!marqueeMoved || !currentWorld) return;
  const x1 = (left - marquee.bounds.left - canvasPanX) / canvasZoom;
  const y1 = (top - marquee.bounds.top - canvasPanY) / canvasZoom;
  const x2 = x1 + width / canvasZoom;
  const y2 = y1 + height / canvasZoom;
  const next = new Set(marquee.baseSelection);
  for (const node of currentWorld.nodes) {
    const el = canvasContent.querySelector(`[data-id="${CSS.escape(node.id)}"]`);
    if (!el) continue;
    const nodeX = Number(node.x) || 0;
    const nodeY = Number(node.y) || 0;
    if (x1 < nodeX + el.offsetWidth && x2 > nodeX && y1 < nodeY + el.offsetHeight && y2 > nodeY) {
      next.add(node.id);
    }
  }
  applyMarqueeSelection(next);
}

function applyMarqueeSelection(ids) {
  selectedNodeIds = ids;
  selectedNodeId = ids.values().next().value ?? null;
  selectedLinkKey = null;
  canvasContent.querySelectorAll(".world-node").forEach((card) => {
    card.classList.toggle("selected", ids.has(card.dataset.id));
  });
}

function endMarquee(event) {
  const marquee = activeMarquee;
  if (!marquee || event.pointerId !== marquee.pointerId) return;
  activeMarquee = null;
  worldCanvas.classList.remove("is-selecting");
  worldCanvas.querySelector(".selection-box")?.remove();
  if (marqueeMoved) {
    canvasPanMoved = true;
    updateSelectionUI();
  }
}

function zoomCanvasAt(clientX, clientY, delta) {
  const next = Math.min(MAX_CANVAS_ZOOM, Math.max(MIN_CANVAS_ZOOM, Math.round((canvasZoom + delta) * 10) / 10));
  if (next === canvasZoom) return;
  const rect = worldCanvas.getBoundingClientRect();
  const pointerX = clientX - rect.left;
  const pointerY = clientY - rect.top;
  const ratio = next / canvasZoom;
  canvasPanX = pointerX - (pointerX - canvasPanX) * ratio;
  canvasPanY = pointerY - (pointerY - canvasPanY) * ratio;
  setCanvasZoom(next);
}

function handleCanvasWheel(event) {
  if (event.target.closest(".canvas-zoom-controls, .canvas-footer")) return;
  event.preventDefault();

  if (event.ctrlKey) {
    zoomCanvasAt(event.clientX, event.clientY, event.deltaY < 0 ? CANVAS_ZOOM_STEP : -CANVAS_ZOOM_STEP);
    return;
  }

  const multiplier = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? worldCanvas.clientHeight : 1;
  const deltaX = event.deltaX * multiplier;
  const deltaY = event.deltaY * multiplier;
  if (event.shiftKey) {
    canvasPanX -= (deltaX || deltaY);
  } else {
    canvasPanX -= deltaX;
    canvasPanY -= deltaY;
  }
  updateCanvasTransform();
}

function handleCanvasClick(event) {
  if (canvasPanMoved) {
    canvasPanMoved = false;
    return;
  }
  if (event.target.closest(".world-node, .world-wires path, .canvas-zoom-controls, .canvas-footer")) return;
  if (!selectedNodeId && !selectedNodeIds.size && !selectedLinkKey && !connectionMode && !linkingFrom) return;
  selectedNodeId = null;
  selectedNodeIds = new Set();
  selectedLinkKey = null;
  linkingFrom = null;
  connectionMode = false;
  updateSelectionUI();
}

function isImageIcon(value) {
  return /^data:image\//i.test(value || "");
}

function worldIconInline(icon) {
  if (isImageIcon(icon)) return `<img class="inline-icon" src="${escapeAttribute(icon)}" alt="">`;
  return escapeHtml(icon || "🌍");
}

function iconFromImageFile(file, size = 128) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    const url = URL.createObjectURL(file);
    image.onload = () => {
      const canvas = document.createElement("canvas");
      canvas.width = size;
      canvas.height = size;
      const context = canvas.getContext("2d");
      const scale = Math.max(size / image.width, size / image.height);
      const width = image.width * scale;
      const height = image.height * scale;
      context.drawImage(image, (size - width) / 2, (size - height) / 2, width, height);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL("image/png"));
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error("imagem inválida"));
    };
    image.src = url;
  });
}

function insertTextAtCaret(text) {
  const selection = window.getSelection();
  if (!selection.rangeCount) return;
  const range = selection.getRangeAt(0);
  range.deleteContents();
  const textNode = document.createTextNode(text);
  range.insertNode(textNode);
  range.setStartAfter(textNode);
  range.collapse(true);
  selection.removeAllRanges();
  selection.addRange(range);
}

function askUser({ title, message = "", label = "Valor", value = "", withInput = true, confirmText = "Confirmar" }) {
  document.getElementById("prompt-title").textContent = title;
  document.getElementById("prompt-message").textContent = message;
  document.getElementById("prompt-message").classList.toggle("hidden", !message);
  document.getElementById("prompt-input-label").classList.toggle("hidden", !withInput);
  document.getElementById("prompt-input-text").textContent = label;
  promptInput.value = value;
  buttonPromptConfirm.textContent = confirmText;
  return new Promise((resolve) => {
    const finish = (result) => {
      promptForm.removeEventListener("submit", onSubmit);
      buttonPromptCancel.removeEventListener("click", onCancel);
      promptDialog.removeEventListener("close", onClose);
      if (promptDialog.open) promptDialog.close();
      resolve(result);
    };
    const onSubmit = (event) => {
      event.preventDefault();
      finish(withInput ? promptInput.value.trim() : true);
    };
    const onCancel = () => finish(null);
    const onClose = () => finish(null);
    promptForm.addEventListener("submit", onSubmit);
    buttonPromptCancel.addEventListener("click", onCancel);
    promptDialog.addEventListener("close", onClose);
    promptDialog.showModal();
    if (withInput) {
      promptInput.focus();
      promptInput.select();
    } else {
      buttonPromptConfirm.focus();
    }
  });
}

function setAuthStatus(message, isError = false) {
  authStatus.textContent = message;
  authStatus.classList.toggle("error", isError);
}

function setAuthMode(mode) {
  authMode = mode;
  document.getElementById("tab-login").classList.toggle("active", mode === "login");
  document.getElementById("tab-signup").classList.toggle("active", mode === "signup");
  authSubmit.textContent = mode === "login" ? "Entrar" : "Criar conta e entrar";
  setAuthStatus("");
}

async function submitAuth(event) {
  event.preventDefault();
  const email = document.getElementById("auth-email").value.trim();
  const password = document.getElementById("auth-password").value;
  const endpoint = authMode === "login" ? "/api/auth/login" : "/api/auth/signup";
  authSubmit.disabled = true;
  try {
    const response = await fetch(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    });
    const result = await response.json();
    if (!response.ok) {
      setAuthStatus(result.error || "Não foi possível continuar.", true);
      return;
    }
    if (authMode === "signup") {
      setAuthMode("login");
      setAuthStatus("Conta criada. Agora entre com seu e-mail e senha.");
      return;
    }
    window.location.reload();
  } catch (error) {
    setAuthStatus("Não foi possível conectar ao servidor.", true);
  } finally {
    authSubmit.disabled = false;
  }
}

async function logout() {
  await fetch("/api/auth/logout", { method: "POST" });
  window.location.reload();
}

function showView(view) {
  if (view !== "detail") saveViewportNow();
  worldsView.classList.toggle("hidden", view !== "worlds");
  libraryView.classList.toggle("hidden", view !== "library");
  worldDetail.classList.toggle("hidden", view !== "detail");
  document.getElementById("tab-worlds").classList.toggle("active", view === "worlds");
  document.getElementById("tab-library").classList.toggle("active", view === "library");
  if (view === "library") renderLibrary();
}

async function loadWorlds() {
  const response = await fetch("/api/worlds");
  if (response.status === 401) {
    window.location.reload();
    return;
  }
  worlds = await response.json();
  renderWorldCards();
  renderLibrary();
}

function renderWorldCards() {
  if (!worlds.length) {
    worldGrid.innerHTML = `
      <div class="empty-state">
        <div><strong>Nenhum mundo criado</strong><br><small>Use “Novo mundo” para começar.</small></div>
      </div>`;
    return;
  }

  worldGrid.innerHTML = worlds.map((world) => {
    const nodes = Array.isArray(world.nodes) ? world.nodes.length : 0;
    const links = Array.isArray(world.links) ? world.links.length : 0;
    return `
      <div class="world-card-wrap">
        <button class="world-card" type="button" data-world-id="${escapeHtml(world.id)}">
          <span class="world-icon">${isImageIcon(world.icon) ? `<img src="${escapeAttribute(world.icon)}" alt="">` : escapeHtml(world.icon || "🌍")}</span>
          <h3>${escapeHtml(world.name)}</h3>
          <p>${escapeHtml(world.description || "Sem descrição")}</p>
          <footer><span>${nodes} pontos</span><span>${links} conexões</span></footer>
        </button>
        <button class="world-card-delete" type="button" data-trash-world-id="${escapeHtml(world.id)}" title="Mover para a lixeira" aria-label="Excluir ${escapeAttribute(world.name)}">✕</button>
      </div>`;
  }).join("");

  worldGrid.querySelectorAll(".world-card").forEach((card) => {
    card.addEventListener("click", () => openWorld(card.dataset.worldId));
  });
  worldGrid.querySelectorAll("[data-trash-world-id]").forEach((button) => {
    button.addEventListener("click", () => trashWorld(button.dataset.trashWorldId));
  });
}

async function trashWorld(worldId) {
  const world = worlds.find((item) => item.id === worldId);
  if (!world) return;
  const confirmed = await askUser({
    title: "Mover para a lixeira",
    message: `Mover o mundo “${world.name}” para a lixeira? Você poderá restaurá-lo depois.`,
    withInput: false,
    confirmText: "Mover",
  });
  if (!confirmed) return;
  const response = await fetch(`/api/worlds/${worldId}`, { method: "DELETE" });
  if (!response.ok) return;
  worlds = worlds.filter((item) => item.id !== worldId);
  if (currentWorld && currentWorld.id === worldId) {
    currentWorld = null;
    showView("worlds");
  }
  renderWorldCards();
  renderLibrary();
  if (!trashSection.classList.contains("hidden")) loadTrash();
}

function toggleTrash() {
  const hidden = trashSection.classList.toggle("hidden");
  document.getElementById("btn-toggle-trash").classList.toggle("active", !hidden);
  if (!hidden) loadTrash();
}

async function loadTrash() {
  trashGrid.innerHTML = '<div class="inspector-empty">Carregando…</div>';
  const response = await fetch("/api/worlds/trash");
  if (!response.ok) {
    trashGrid.innerHTML = '<div class="inspector-empty">Não foi possível carregar a lixeira.</div>';
    return;
  }
  const trashed = await response.json();
  if (!trashed.length) {
    trashGrid.innerHTML = '<div class="inspector-empty">A lixeira está vazia.</div>';
    return;
  }
  trashGrid.innerHTML = trashed.map((world) => `
    <div class="trash-item">
      <span class="world-icon">${isImageIcon(world.icon) ? `<img src="${escapeAttribute(world.icon)}" alt="">` : escapeHtml(world.icon || "🌍")}</span>
      <div class="trash-info">
        <strong>${escapeHtml(world.name)}</strong>
        <small>${world.trashed_at ? `Excluído em ${escapeHtml(formatShareDate(world.trashed_at))}` : escapeHtml(world.description || "Sem descrição")}</small>
      </div>
      <div class="trash-actions">
        <button class="btn btn-small" type="button" data-restore-world-id="${escapeHtml(world.id)}">Restaurar</button>
        <button class="btn btn-danger btn-small" type="button" data-purge-world-id="${escapeHtml(world.id)}">Excluir de vez</button>
      </div>
    </div>`).join("");
  trashGrid.querySelectorAll("[data-restore-world-id]").forEach((button) => {
    button.addEventListener("click", () => restoreWorld(button.dataset.restoreWorldId));
  });
  trashGrid.querySelectorAll("[data-purge-world-id]").forEach((button) => {
    button.addEventListener("click", () => purgeWorld(button.dataset.purgeWorldId));
  });
}

async function restoreWorld(worldId) {
  const response = await fetch(`/api/worlds/${worldId}/restore`, { method: "POST" });
  if (!response.ok) return;
  await loadWorlds();
  loadTrash();
}

async function purgeWorld(worldId) {
  const confirmed = await askUser({
    title: "Excluir de vez",
    message: "Excluir este mundo permanentemente? Não será possível recuperar.",
    withInput: false,
    confirmText: "Excluir",
  });
  if (!confirmed) return;
  const response = await fetch(`/api/worlds/${worldId}/purge`, { method: "DELETE" });
  if (!response.ok) return;
  loadTrash();
}

function canRefreshWorldsInBackground() {
  if (document.hidden) return false;
  if (document.querySelector("dialog[open]")) return false;
  if (!worldDetail.classList.contains("hidden")) return false;
  return true;
}

async function refreshWorldsInBackground() {
  if (!canRefreshWorldsInBackground()) return;
  try {
    const response = await fetch("/api/worlds");
    if (!response.ok) return;
    const fresh = await response.json();
    if (JSON.stringify(fresh) === JSON.stringify(worlds)) return;
    worlds = fresh;
    renderWorldCards();
    renderLibrary();
    if (!trashSection.classList.contains("hidden")) loadTrash();
  } catch (error) {
    return;
  }
}

setInterval(refreshWorldsInBackground, WORLD_REFRESH_MS);
document.addEventListener("visibilitychange", () => {
  if (!document.hidden) refreshWorldsInBackground();
});

function libraryEntries() {
  return (window.LIBRARIES || []).flatMap((library) =>
    (library.files || []).map((item, index) => ({ library, file: item, index })),
  );
}

function worldsForFile(library, file) {
  const names = [file.relative, file.name, file.path].filter(Boolean);
  return worlds.filter((world) =>
    (world.nodes || []).some(
      (node) => node.type === "file" && node.libraryId === library.id && names.includes(node.name),
    ),
  );
}

function renderLibrary() {
  const entries = libraryEntries();
  if (!entries.length) {
    libraryGrid.innerHTML = '<div class="inspector-empty">Nenhum arquivo ainda. Cole uma imagem em um mundo para começar.</div>';
    return;
  }

  libraryGrid.innerHTML = `
    <div class="library-list">
      ${entries.map(({ library, file, index }) => {
        const relative = file.relative || file.name;
        const linkedWorlds = worldsForFile(library, file);
        const icon = IMAGE_PATTERN.test(file.name || relative)
          ? `<img class="library-thumb" src="${escapeHtml(fileUrl(library.id, file))}" alt="${escapeHtml(relative)}" loading="lazy">`
          : `<span class="library-kind-icon">${fileKindIcon(file)}</span>`;
        return `
        <div class="library-item-row">
          <button class="library-item" type="button" data-library-id="${escapeHtml(library.id)}" data-file-index="${index}">
            ${icon}<span>${escapeHtml(relative)}</span>
          </button>
          <div class="library-worlds">
            ${linkedWorlds.map((world) => `<span class="library-world-chip">${worldIconInline(world.icon)} ${escapeHtml(world.name)}</span>`).join("") || '<span class="library-world-empty">Sem mundo vinculado</span>'}
          </div>
          <button class="btn btn-ghost btn-small library-delete" type="button" data-delete-library-id="${escapeHtml(library.id)}" data-delete-file="${escapeAttribute(file.relative || file.path)}" aria-label="Apagar ${escapeAttribute(relative)}" title="Apagar arquivo">✕</button>
        </div>`;
      }).join("")}
    </div>`;

  libraryGrid.querySelectorAll("[data-file-index]").forEach((button) => {
    button.addEventListener("click", () => openLibraryFile(button.dataset.libraryId, Number(button.dataset.fileIndex)));
  });
  libraryGrid.querySelectorAll("[data-delete-library-id]").forEach((button) => {
    button.addEventListener("click", () => deleteLibraryFile(button.dataset.deleteLibraryId, button.dataset.deleteFile));
  });
}

async function deleteLibraryFile(libraryId, filePath) {
  const confirmed = await askUser({
    title: "Apagar arquivo",
    message: `Apagar “${filePath}”? Ele será removido da Biblioteca e dos mundos que o usam.`,
    withInput: false,
    confirmText: "Apagar",
  });
  if (!confirmed) return;
  const response = await fetch(`/api/libraries/${encodeURIComponent(libraryId)}/files/${encodeURI(filePath)}`, { method: "DELETE" });
  if (!response.ok) {
    const result = await response.json().catch(() => ({}));
    await askUser({ title: "Não foi possível apagar", message: result.error || "Tente novamente.", withInput: false, confirmText: "OK" });
    return;
  }
  window.LIBRARIES = (window.LIBRARIES || [])
    .map((library) => library.id !== libraryId ? library : { ...library, files: (library.files || []).filter((file) => (file.relative || file.path) !== filePath) })
    .filter((library) => (library.files || []).length);
  if (currentWorld) {
    const before = currentWorld.nodes.length;
    currentWorld.nodes = currentWorld.nodes.filter((node) => !(node.libraryId === libraryId && node.name === filePath));
    if (currentWorld.nodes.length !== before) {
      currentWorld.links = currentWorld.links.filter((link) => link.every((id) => currentWorld.nodes.some((node) => node.id === id)));
      saveCurrentWorld();
      renderWorldCanvas();
    }
  }
  renderLibrary();
}

async function loadLibraries() {
  const response = await fetch("/api/libraries");
  if (!response.ok) return;
  window.LIBRARIES = await response.json();
  renderLibrary();
}

async function loadSections() {
  try {
    const response = await fetch("/api/sections");
    if (!response.ok) return;
    const result = await response.json();
    savedSections = Array.isArray(result) ? result : [];
  } catch (error) {
    savedSections = [];
  }
}

function savedSectionNames() {
  return savedSections.map((section) => String(section.name || "").trim()).filter(Boolean);
}

function availableSectionNames(node) {
  return [...new Set([...listSectionNames(node), ...savedSectionNames()])];
}

async function createSavedSection(name) {
  const clean = String(name || "").trim();
  if (!clean) return null;
  const existing = savedSections.find((section) => section.name === clean);
  if (existing) return existing;
  try {
    const response = await fetch("/api/sections", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: clean }),
    });
    if (!response.ok) return null;
    const section = await response.json();
    savedSections.push(section);
    return section;
  } catch (error) {
    return null;
  }
}

async function renameSavedSection(previous, name) {
  const clean = String(name || "").trim();
  if (!clean) return;
  const section = savedSections.find((item) => item.name === previous);
  if (!section) {
    await createSavedSection(clean);
    return;
  }
  try {
    const response = await fetch(`/api/sections/${encodeURIComponent(section.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: clean }),
    });
    if (!response.ok) return;
    const updated = await response.json();
    savedSections = savedSections
      .filter((item) => item.id !== updated.id && item.name !== updated.name)
      .concat(updated);
  } catch (error) {
    // mantém o cache local como está
  }
}

async function removeSavedSection(name) {
  const section = savedSections.find((item) => item.name === name);
  if (!section) return;
  savedSections = savedSections.filter((item) => item.id !== section.id);
  try {
    await fetch(`/api/sections/${encodeURIComponent(section.id)}`, { method: "DELETE" });
  } catch (error) {
    savedSections.push(section);
  }
}

const MIME_EXTENSIONS = {
  "image/png": ".png",
  "image/jpeg": ".jpg",
  "image/gif": ".gif",
  "image/webp": ".webp",
  "image/svg+xml": ".svg",
  "image/bmp": ".bmp",
  "image/avif": ".avif",
  "application/pdf": ".pdf",
};

function uploadFileName(file) {
  const original = String(file.name || "");
  const dot = original.lastIndexOf(".");
  const extension = dot > 0 ? original.slice(dot) : (MIME_EXTENSIONS[file.type] || "");
  const base = (dot > 0 ? original.slice(0, dot) : original) || "arquivo";
  const stamp = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  return `${base}-${stamp}${extension}`;
}

function addFileNodesToWorld(library, storedFiles, origin = null) {
  storedFiles.forEach((stored, index) => {
    const position = origin
      ? { x: origin.x + index * 22, y: origin.y + index * 22 }
      : nodePosition(currentWorld.nodes.length);
    const isImage = IMAGE_PATTERN.test(stored.relative || stored.name || "");
    currentWorld.nodes.push({
      id: crypto.randomUUID(),
      type: "file",
      name: stored.relative,
      x: position.x,
      y: position.y,
      libraryId: library.id,
      ...(isImage ? { width: 320 } : {}),
    });
  });
  saveCurrentWorld();
  renderWorldCanvas();
  renderLibrary();
}

async function uploadFilesToWorld(files, origin = null) {
  if (!currentWorld || !files.length) return;
  const form = new FormData();
  for (const file of files) {
    const name = uploadFileName(file);
    form.append("files", file, name);
    form.append("relative_paths", name);
  }
  try {
    const response = await fetch("/api/libraries/upload", { method: "POST", body: form });
    const result = await response.json();
    if (!response.ok) {
      await askUser({ title: "Não foi possível salvar", message: result.error || "Tente novamente.", withInput: false, confirmText: "OK" });
      return;
    }
    window.LIBRARIES = window.LIBRARIES || [];
    window.LIBRARIES.push(result);
    addFileNodesToWorld(result, result.files || [], origin);
  } catch (error) {
    await askUser({ title: "Não foi possível salvar", message: "Não foi possível conectar ao servidor.", withInput: false, confirmText: "OK" });
  }
}

async function importImageFromUrl(url) {
  if (!currentWorld) return;
  try {
    const response = await fetch("/api/libraries/from-url", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ url }),
    });
    const result = await response.json();
    if (!response.ok) {
      await askUser({ title: "Não foi possível importar", message: result.error || "Tente novamente.", withInput: false, confirmText: "OK" });
      return;
    }
    window.LIBRARIES = window.LIBRARIES || [];
    window.LIBRARIES.push(result);
    addFileNodesToWorld(result, result.files || []);
  } catch (error) {
    await askUser({ title: "Não foi possível importar", message: "Não foi possível conectar ao servidor.", withInput: false, confirmText: "OK" });
  }
}

function clipboardImageFiles(event) {
  const transfer = event.clipboardData;
  if (!transfer) return [];
  const files = Array.from(transfer.files || []);
  if (files.length) return files.filter((file) => file.type.startsWith("image/"));
  return Array.from(transfer.items || [])
    .filter((item) => item.kind === "file" && item.type.startsWith("image/"))
    .map((item) => item.getAsFile())
    .filter(Boolean);
}

function handleCanvasPaste(event) {
  if (!currentWorld || worldDetail.classList.contains("hidden")) return;
  if (document.querySelector("dialog[open]")) return;
  if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
  const files = clipboardImageFiles(event);
  if (files.length) {
    event.preventDefault();
    uploadFilesToWorld(files);
    return;
  }
  const text = String(event.clipboardData?.getData("text/plain") || "").trim();
  const normalizedText = text.replace(/\r\n/g, "\n");
  const normalizedCopy = copiedNodeText.trim().replace(/\r\n/g, "\n");
  if (nodeClipboard.length && (!text || normalizedText === normalizedCopy)) {
    event.preventDefault();
    pasteNodes();
    return;
  }
  if (/^https?:\/\/\S+$/i.test(text)) {
    event.preventDefault();
    importImageFromUrl(text);
  }
}

function handleCanvasDragOver(event) {
  if (!currentWorld || worldDetail.classList.contains("hidden")) return;
  if (!Array.from(event.dataTransfer?.types || []).includes("Files")) return;
  event.preventDefault();
  event.dataTransfer.dropEffect = "copy";
  worldCanvas.classList.add("is-dragover");
}

function handleCanvasDragLeave(event) {
  if (event.relatedTarget && worldCanvas.contains(event.relatedTarget)) return;
  worldCanvas.classList.remove("is-dragover");
}

function handleCanvasDrop(event) {
  if (!currentWorld || worldDetail.classList.contains("hidden")) return;
  event.preventDefault();
  worldCanvas.classList.remove("is-dragover");
  const files = Array.from(event.dataTransfer?.files || []);
  if (!files.length) return;
  const rect = worldCanvas.getBoundingClientRect();
  const origin = {
    x: Math.round((event.clientX - rect.left - canvasPanX) / canvasZoom - 75),
    y: Math.round((event.clientY - rect.top - canvasPanY) / canvasZoom - 50),
  };
  uploadFilesToWorld(files, origin);
}

function fileUrl(libraryId, file) {
  return `/api/libraries/${encodeURIComponent(libraryId)}/files/${encodeURI(file.relative || file.path)}`;
}

function fileViewUrl(libraryId, file) {
  return `/api/libraries/${encodeURIComponent(libraryId)}/view/${encodeURI(file.relative || file.path)}`;
}

function fileKind(file) {
  const name = file.name || file.relative || "";
  if (IMAGE_PATTERN.test(name)) return "image";
  if (AUDIO_PATTERN.test(name)) return "audio";
  if (VIDEO_PATTERN.test(name)) return "video";
  if (SHEET_PATTERN.test(name)) return "sheet";
  if (PDF_PATTERN.test(name)) return "pdf";
  return "text";
}

function fileKindIcon(file) {
  const kind = fileKind(file);
  if (kind === "audio") return "🎵";
  if (kind === "video") return "🎬";
  if (kind === "sheet") return "📊";
  if (kind === "pdf") return "📕";
  return "📄";
}

function shortFileName(name) {
  return String(name || "").split("/").pop();
}

function webHost(url) {
  try {
    return new URL(url).hostname || url;
  } catch (error) {
    return url;
  }
}

async function openLibraryFile(libraryId, index) {
  const library = (window.LIBRARIES || []).find((item) => item.id === libraryId);
  const file = library?.files?.[index];
  if (!file) return;
  activeFile = { libraryId, file };
  buttonDownloadFile.disabled = false;
  const body = document.getElementById("file-dialog-body");
  document.getElementById("file-dialog-title").textContent = file.name;
  const url = fileUrl(libraryId, file);
  const zoomControls = document.getElementById("image-zoom-controls");
  const kind = fileKind(file);
  body.textContent = "";
  body.className = "";
  if (kind === "image") {
    const image = document.createElement("img");
    image.src = url;
    image.alt = file.name;
    image.className = "file-image-preview";
    image.addEventListener("load", () => setImageZoom(imageZoom));
    body.appendChild(image);
    zoomControls.classList.remove("hidden");
    setImageZoom(1);
    fileDialog.showModal();
    return;
  }
  zoomControls.classList.add("hidden");
  if (kind === "audio" || kind === "video") {
    body.classList.add("file-dialog-body");
    const media = document.createElement(kind);
    media.src = url;
    media.controls = true;
    media.preload = "metadata";
    media.className = kind === "audio" ? "file-audio-player" : "file-video-player";
    if (kind === "video") media.playsInline = true;
    body.appendChild(media);
    fileDialog.showModal();
    return;
  }
  if (kind === "pdf" || kind === "sheet" || (kind === "text" && FRAME_PATTERN.test(file.name || ""))) {
    body.classList.add("file-dialog-body");
    const frame = document.createElement("iframe");
    frame.src = kind === "pdf" ? url : fileViewUrl(libraryId, file);
    frame.title = file.name;
    frame.className = "file-pdf-frame";
    body.append(frame);
    fileDialog.showModal();
    return;
  }
  const response = await fetch(url);
  if (!response.ok) {
    body.textContent = "Não foi possível ler o arquivo.";
  } else {
    const content = await response.text();
    body.textContent = content.length > 100000 ? `${content.slice(0, 100000)}\n\n[arquivo truncado]` : content;
  }
  fileDialog.showModal();
}

function setImageZoom(value) {
  imageZoom = Math.min(3, Math.max(0.25, Math.round(value * 100) / 100));
  const image = document.querySelector(".file-image-preview");
  if (image?.naturalWidth) {
    image.style.width = `${Math.round(image.naturalWidth * imageZoom)}px`;
  }
  document.getElementById("image-zoom-level").textContent = `${Math.round(imageZoom * 100)}%`;
}

function downloadActiveFile() {
  if (!activeFile) return;
  const link = document.createElement("a");
  link.href = fileUrl(activeFile.libraryId, activeFile.file);
  link.download = activeFile.file.name || "arquivo";
  document.body.appendChild(link);
  link.click();
  link.remove();
}

function updateWorldIconPreview() {
  const preview = document.getElementById("world-icon-preview");
  const value = worldIconImage || document.getElementById("world-icon").value.trim() || "🌍";
  preview.innerHTML = isImageIcon(value)
    ? `<img src="${escapeAttribute(value)}" alt="">`
    : escapeHtml(value);
}

function resetWorldIcon() {
  worldIconImage = null;
  document.getElementById("world-icon").value = "🌍";
  document.getElementById("world-icon-file").value = "";
  updateWorldIconPreview();
}

function setCrawlerStatus(message, isError = false) {
  const status = document.getElementById("world-crawler-status");
  status.textContent = message || "";
  status.classList.toggle("hidden", !message);
  status.classList.toggle("error", Boolean(isError));
}

function openWorldDialog(world = null) {
  editingWorldId = world ? world.id : null;
  document.getElementById("world-form").reset();
  setCrawlerStatus("");
  worldIconImage = null;
  document.getElementById("world-dialog-title").textContent = world ? "Editar mundo" : "Criar novo mundo";
  document.getElementById("btn-submit-world").textContent = world ? "Salvar alterações" : "Criar mundo";
  if (world) {
    document.getElementById("world-name").value = world.name || "";
    document.getElementById("world-description").value = world.description || "";
    const icon = world.icon || "🌍";
    if (isImageIcon(icon)) {
      worldIconImage = icon;
      document.getElementById("world-icon").value = "🌍";
    } else {
      document.getElementById("world-icon").value = icon;
    }
  }
  updateWorldIconPreview();
  worldDialog.showModal();
}

async function submitWorld(event) {
  event.preventDefault();
  const name = document.getElementById("world-name").value.trim();
  if (!name) return;
  const icon = worldIconImage || document.getElementById("world-icon").value.trim() || "🌍";
  const description = document.getElementById("world-description").value.trim();
  const crawlerUrl = document.getElementById("world-crawler-url").value.trim();
  const crawlerDepth = Number(document.getElementById("world-crawler-depth").value) || 0;
  const submitButton = document.getElementById("btn-submit-world");
  submitButton.disabled = true;
  try {
    const payload = { name, icon, description };
    const response = editingWorldId
      ? await fetch(`/api/worlds/${editingWorldId}`, {
          method: "PUT",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload),
        })
      : await fetch("/api/worlds", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ...payload, nodes: [], links: [], notes: [], folders: [] }),
        });
    const world = await response.json().catch(() => ({}));
    if (!response.ok) {
      setCrawlerStatus(world.error || "Não foi possível salvar o mundo.", true);
      return;
    }
    if (editingWorldId) {
      worlds = worlds.map((item) => (item.id === world.id ? world : item));
      if (currentWorld && currentWorld.id === world.id) {
        currentWorld = world;
        document.getElementById("detail-title").textContent = world.name;
        renderWorldCanvas();
      }
      renderWorldCards();
      renderLibrary();
    } else {
      worlds.push(world);
      renderWorldCards();
      openWorld(world.id);
    }
    let crawlError = null;
    if (crawlerUrl) {
      try {
        await crawlIntoWorld(world, crawlerUrl, crawlerDepth);
      } catch (error) {
        crawlError = error.message || "Não foi possível mapear esse site.";
      }
    }
    worldDialog.close();
    document.getElementById("world-form").reset();
    resetWorldIcon();
    editingWorldId = null;
    if (crawlError) {
      await askUser({ title: "Web Crawler", message: crawlError, withInput: false, confirmText: "OK" });
    }
  } finally {
    submitButton.disabled = false;
  }
}

async function crawlIntoWorld(world, url, depth) {
  setCrawlerStatus("Mapeando páginas…");
  const response = await fetch("/api/crawl", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url, depth }),
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error || "Não foi possível mapear esse site.");
  const pages = Array.isArray(result.pages) ? result.pages : [];
  if (!pages.length) throw new Error("Nenhuma página encontrada.");
  addCrawledPages(world, pages);
  await fetch(`/api/worlds/${world.id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(world),
  });
  if (currentWorld && currentWorld.id === world.id) {
    renderWorldCanvas();
    renderWorldCards();
  }
  setCrawlerStatus(`${pages.length} página(s) mapeada(s).`);
}

function addCrawledPages(world, pages) {
  const nodes = Array.isArray(world.nodes) ? world.nodes : (world.nodes = []);
  const links = Array.isArray(world.links) ? world.links : (world.links = []);
  const ids = new Map();
  for (const page of pages) {
    const url = String(page.url || "");
    if (!WEB_URL_PATTERN.test(url)) continue;
    const existing = nodes.find((node) => node.type === "web" && node.url === url);
    if (existing) {
      ids.set(url, existing.id);
      continue;
    }
    const id = crypto.randomUUID();
    nodes.push({
      id,
      type: "web",
      name: String(page.title || url).slice(0, 120),
      url,
      x: 0,
      y: 0,
      width: CRAWL_NODE_WIDTH,
      height: CRAWL_NODE_HEIGHT,
    });
    ids.set(url, id);
  }

  const levels = new Map();
  for (const page of pages) {
    const id = ids.get(String(page.url || ""));
    if (!id) continue;
    const level = Math.max(0, Number(page.level) || 0);
    if (!levels.has(level)) levels.set(level, []);
    levels.get(level).push(id);
  }
  const base = nodePosition(nodes.length);
  const centerX = base.x + 75;
  const centerY = base.y + 50;
  const rows = [...levels.entries()].sort((a, b) => a[0] - b[0]);
  const visualRows = [];
  for (const [, rowIds] of rows) {
    for (let index = 0; index < rowIds.length; index += CRAWL_COLUMNS) {
      visualRows.push(rowIds.slice(index, index + CRAWL_COLUMNS));
    }
  }
  const totalHeight = visualRows.length * CRAWL_NODE_HEIGHT + Math.max(0, visualRows.length - 1) * CRAWL_GAP_Y;
  visualRows.forEach((rowIds, rowIndex) => {
    const rowWidth = rowIds.length * CRAWL_NODE_WIDTH + Math.max(0, rowIds.length - 1) * CRAWL_GAP_X;
    rowIds.forEach((id, index) => {
      const node = nodes.find((item) => item.id === id);
      if (!node) return;
      node.x = Math.round(centerX - rowWidth / 2 + index * (CRAWL_NODE_WIDTH + CRAWL_GAP_X));
      node.y = Math.round(centerY - totalHeight / 2 + rowIndex * (CRAWL_NODE_HEIGHT + CRAWL_GAP_Y));
    });
  });

  const existingKeys = new Set(links.map((link) => linkKey(link[0], link[1])));
  for (const page of pages) {
    const fromId = ids.get(String(page.url || ""));
    if (!fromId) continue;
    for (const target of page.links || []) {
      const toId = ids.get(String(target));
      if (!toId || toId === fromId) continue;
      const key = linkKey(fromId, toId);
      if (existingKeys.has(key)) continue;
      existingKeys.add(key);
      links.push([fromId, toId, "#6ea8fe"]);
    }
  }
}

function openWorld(id) {
  currentWorld = worlds.find((world) => world.id === id);
  if (!currentWorld) return;
  selectedNodeId = null;
  selectedNodeIds = new Set();
  selectedLinkKey = null;
  linkingFrom = null;
  connectionMode = false;
  document.getElementById("detail-title").textContent = currentWorld.name;
  showView("detail");
  restoreInspectorWidth();
  seedPaletteFromWorld();
  renderWorldCanvas();
  restoreViewport();
}

function beginEditNodeName(node, element) {
  if (element.isContentEditable) return;
  cardInteractionActive = true;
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
    cardInteractionActive = false;
    const text = element.innerText.replace(/\n$/, "");
    if (cancelled) {
      renderWorldCanvas();
      return;
    }
    node.name = text;
    element.innerHTML = renderMarkdown(node.name);
    saveCurrentWorld();
    drawWorldWires();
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
    }
  });
}

function nodePosition(nodesLength) {
  const centerX = (worldCanvas.clientWidth / 2 - canvasPanX) / canvasZoom;
  const centerY = (worldCanvas.clientHeight / 2 - canvasPanY) / canvasZoom;
  const offset = (nodesLength % 8) * 22;
  return {
    x: Math.round(centerX - 75 + offset),
    y: Math.round(centerY - 50 + offset),
  };
}

function addNode(type, name, extra = {}) {
  const position = nodePosition(currentWorld.nodes.length);
  currentWorld.nodes.push({
    id: crypto.randomUUID(),
    type,
    name,
    x: position.x,
    y: position.y,
    ...extra,
  });
  saveCurrentWorld();
  renderWorldCanvas();
}

async function saveCurrentWorld() {
  await fetch(`/api/worlds/${currentWorld.id}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(currentWorld),
  });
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

function nodeFontSize(node) {
  return clampFontSize(node.fontSize);
}

function nodeFontFamily(node) {
  return FONT_FAMILIES.some((family) => family.value === node.fontFamily) ? node.fontFamily : "";
}

function nodeFontColor(node) {
  return /^#[0-9a-f]{6}$/i.test(node.fontColor || "") ? node.fontColor : "";
}

function nodeFileEntry(node) {
  if (node.type !== "file" || !node.libraryId) return null;
  const library = (window.LIBRARIES || []).find((item) => item.id === node.libraryId);
  const file = (library?.files || []).find((item) => (item.relative || item.name) === node.name);
  return file ? { library, file } : null;
}

function nodeImage(node) {
  const entry = nodeFileEntry(node);
  if (!entry || !IMAGE_PATTERN.test(node.name || "")) return null;
  return fileUrl(entry.library.id, entry.file);
}

function nodeMedia(node) {
  const entry = nodeFileEntry(node);
  if (!entry) return null;
  const kind = fileKind(entry.file);
  if (kind !== "audio" && kind !== "video") return null;
  return { kind, url: fileUrl(entry.library.id, entry.file) };
}

function nodeTextSource(node) {
  const entry = nodeFileEntry(node);
  if (!entry) return null;
  const name = entry.file.name || entry.file.relative || "";
  return fileKind(entry.file) === "text" && FRAME_PATTERN.test(name)
    ? fileUrl(entry.library.id, entry.file)
    : null;
}

function nodeWebUrl(node) {
  if (node.type !== "web") return null;
  const url = String(node.url || "");
  return WEB_URL_PATTERN.test(url) ? url : null;
}

function defaultNodeWidth(node) {
  if (nodeImage(node)) return 320;
  if (nodeMedia(node)) return 260;
  if (nodeWebUrl(node)) return CRAWL_NODE_WIDTH;
  if (nodeTextSource(node)) return 240;
  return 150;
}

function nodeWidth(node) {
  return clampNodeWidth(node.width || defaultNodeWidth(node));
}

function renderWorldCanvas() {
  currentWorld.nodes = Array.isArray(currentWorld.nodes) ? currentWorld.nodes : [];
  currentWorld.links = Array.isArray(currentWorld.links) ? currentWorld.links : [];
  canvasContent.querySelectorAll(".world-node").forEach((node) => {
    if (node.isConnected) node.remove();
  });

  for (const node of currentWorld.nodes) {
    if (!listMatchesFilter(node)) continue;
    const el = document.createElement("div");
    el.className = "world-node";
    el.dataset.id = node.id;
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
    const imageUrl = nodeImage(node);
    const media = nodeMedia(node);
    const textSource = media ? null : nodeTextSource(node);
    const webUrl = media || textSource ? null : nodeWebUrl(node);
    const hasVisual = Boolean(imageUrl || media || textSource || webUrl);
    el.style.width = `${nodeWidth(node)}px`;
    const nodeHeight = clampNodeHeight(node.height);
    if (nodeHeight) {
      if (node.type === "list") el.style.minHeight = `${nodeHeight}px`;
      else el.style.height = `${nodeHeight}px`;
    }
    el.classList.toggle("selected", selectedNodeIds.has(node.id));
    el.classList.toggle("linking", node.id === linkingFrom);
    el.classList.toggle("connection-target", connectionMode && node.id !== linkingFrom);
    el.classList.toggle("is-connecting", connectionMode);
    el.classList.toggle("has-image", Boolean(imageUrl));
    el.classList.toggle("has-media", Boolean(media || textSource || webUrl));
    el.classList.toggle("is-list", node.type === "list");
    if (!hasVisual) {
      el.style.setProperty("--node-font-size", `${nodeFontSize(node)}px`);
      if (nodeFontFamily(node)) el.style.setProperty("--node-font-family", nodeFontFamily(node));
      if (nodeFontColor(node)) el.style.setProperty("--node-text-color", nodeFontColor(node));
    }
    if (!hasVisual) {
      el.style.backgroundColor = /^#[0-9a-f]{6}$/i.test(node.color || "") ? node.color : DEFAULT_NODE_COLOR;
    }
    const visual = imageUrl
      ? `<img class="world-node-image" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(node.name)}" draggable="false">`
      : "";
    let mediaMarkup = "";
    if (media) {
      const label = `<span class="world-node-media-label">${nodeIcon(node)} ${escapeHtml(shortFileName(node.name))}</span>`;
      mediaMarkup = media.kind === "audio"
        ? `${label}<audio class="world-node-audio" src="${escapeAttribute(media.url)}" controls preload="metadata"></audio>`
        : `${label}<video class="world-node-video" src="${escapeAttribute(media.url)}" controls preload="metadata" playsinline></video>`;
    } else if (textSource) {
      mediaMarkup = `<span class="world-node-media-label">${nodeIcon(node)} ${escapeHtml(shortFileName(node.name))}</span>`
        + `<iframe class="world-node-text" src="${escapeAttribute(textSource)}" title="${escapeAttribute(node.name)}" loading="lazy"></iframe>`;
    } else if (webUrl) {
      mediaMarkup = `<span class="world-node-media-label">${nodeIcon(node)} ${escapeHtml(webHost(webUrl))}`
        + `<a class="world-node-open-link" href="${escapeAttribute(webUrl)}" target="_blank" rel="noopener noreferrer" title="Abrir no navegador">abrir ↗</a></span>`
        + `<iframe class="world-node-web" src="${escapeAttribute(webUrl)}" title="${escapeAttribute(node.name)}" loading="lazy" referrerpolicy="no-referrer"></iframe>`;
    }
    el.innerHTML = imageUrl
      ? `${visual}<span class="node-resize" title="Arrastar para redimensionar" aria-hidden="true"></span>`
      : mediaMarkup
        ? `${mediaMarkup}<span class="node-resize" title="Arrastar para redimensionar" aria-hidden="true"></span>`
        : `
        <span class="world-node-name${node.type === "note" ? " editable" : ""}">${node.type === "note" ? renderMarkdown(node.name) : escapeHtml(node.name)}</span>
        ${node.type === "list" ? renderListItems(node) + listProgress(node) : ""}
        <span class="node-resize" title="Arrastar para redimensionar" aria-hidden="true"></span>`;
    if (imageUrl && nodeHeight) {
      el.querySelector(".world-node-image").style.height = "100%";
    }
    el.querySelectorAll("a").forEach((anchor) => {
      anchor.addEventListener("pointerdown", (event) => event.stopPropagation());
      anchor.addEventListener("click", (event) => event.stopPropagation());
    });
    el.addEventListener("pointerdown", startDrag);
    el.addEventListener("click", (event) => handleNodeClick(node.id, event));
    const nameEl = el.querySelector(".world-node-name");
    if (node.type === "note" && nameEl) {
      nameEl.addEventListener("pointerdown", (event) => {
        if (nameEl.isContentEditable) event.stopPropagation();
      });
      nameEl.addEventListener("keydown", (event) => {
        if (!nameEl.isContentEditable) return;
        if (event.key === "Enter") {
          event.stopPropagation();
          return;
        }
        if (event.key === "Tab") {
          event.preventDefault();
          insertTextAtCaret("  ");
          return;
        }
        event.stopPropagation();
      });
    }
    if (node.type === "list") {
      el.querySelectorAll("[data-node-list-toggle]").forEach((checkbox) => {
        checkbox.addEventListener("pointerdown", (event) => event.stopPropagation());
        checkbox.addEventListener("click", (event) => event.stopPropagation());
        checkbox.addEventListener("change", () => {
          const item = node.items[Number(checkbox.dataset.nodeListToggle)];
          if (!item) return;
          item.done = checkbox.checked;
          saveCurrentWorld();
          renderWorldCanvas();
        });
      });
    }
    const resizeHandle = el.querySelector(".node-resize");
    if (resizeHandle) {
      resizeHandle.addEventListener("pointerdown", (event) => startNodeResize(event, node, el));
    }
    el.addEventListener("wheel", (event) => {
      if (!event.ctrlKey) return;
      event.preventDefault();
      event.stopPropagation();
      resizeNode(node, event.deltaY < 0 ? NODE_WIDTH_WHEEL_STEP : -NODE_WIDTH_WHEEL_STEP);
    }, { passive: false });
    canvasContent.appendChild(el);
  }
  drawWorldWires();
  renderInspector();
  renderTaskFilterBar();
}

function updateSelectionUI() {
  canvasContent.querySelectorAll(".world-node").forEach((card) => {
    const id = card.dataset.id;
    card.classList.toggle("selected", selectedNodeIds.has(id));
    card.classList.toggle("linking", id === linkingFrom);
    card.classList.toggle("connection-target", connectionMode && id !== linkingFrom);
    card.classList.toggle("is-connecting", connectionMode);
  });
  drawWorldWires();
  renderInspector();
}

function nodeIcon(node) {
  if (node.type === "folder") return "📁";
  if (node.type === "file") return fileKindIcon(node);
  if (node.type === "list") return "☑️";
  if (node.type === "web") return "🌐";
  return "📝";
}

function nodeTypeLabel(node) {
  if (node.type === "folder") return "Pasta";
  if (node.type === "file") return "Arquivo";
  if (node.type === "list") return "Lista";
  if (node.type === "web") return "Página";
  return "Nota";
}

function listProgress(node) {
  const items = Array.isArray(node.items) ? node.items : [];
  if (!items.length) return "";
  const done = items.filter((item) => item.done).length;
  const percent = Math.round((done / items.length) * 100);
  return `<div class="node-list-progress" title="${done} de ${items.length} itens concluídos">
    <span class="node-list-progress-bar"><i style="width: ${percent}%"></i></span>
    <small class="world-node-progress">${done}/${items.length}</small>
  </div>`;
}

function listStats() {
  const lists = currentWorld.nodes.filter((node) => node.type === "list");
  let doneLists = 0;
  let pendingLists = 0;
  let doneItems = 0;
  let totalItems = 0;
  for (const node of lists) {
    const items = Array.isArray(node.items) ? node.items : [];
    const done = items.filter((item) => item.done).length;
    doneItems += done;
    totalItems += items.length;
    if (items.length && done === items.length) doneLists += 1;
    else pendingLists += 1;
  }
  return { lists: lists.length, doneLists, pendingLists, doneItems, totalItems };
}

function listMatchesFilter(node) {
  if (node.type !== "list" || listFilter === "all") return true;
  const items = Array.isArray(node.items) ? node.items : [];
  const done = items.filter((item) => item.done).length;
  const complete = items.length > 0 && done === items.length;
  return listFilter === "done" ? complete : !complete;
}

function renderTaskFilterBar() {
  if (!taskFilter || !currentWorld) return;
  const stats = listStats();
  taskFilter.classList.toggle("hidden", stats.lists === 0);
  if (taskFilterSummary) {
    taskFilterSummary.innerHTML = `☑️ ${stats.doneLists} concluída(s) · ${stats.pendingLists} pendente(s) · ${stats.doneItems}/${stats.totalItems} itens`;
  }
  taskFilter.querySelectorAll("[data-task-filter]").forEach((button) => {
    button.classList.toggle("active", button.dataset.taskFilter === listFilter);
  });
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

function listSectionNames(node) {
  return listItemGroups(node).map((group) => group.section).filter(Boolean);
}

function listItemsAsText(node) {
  return listItemGroups(node)
    .map((group) => [
      ...(group.section ? [group.section] : []),
      ...group.entries.map(({ item }) => `${item.done ? "[x]" : "[ ]"} ${item.text}`),
    ].join("\n"))
    .filter(Boolean)
    .join("\n");
}

function listContentAsText(node) {
  return [node.name, listItemsAsText(node)].filter(Boolean).join("\n");
}

function renderListItems(node) {
  const items = Array.isArray(node.items) ? node.items : [];
  if (!items.length) return '<div class="node-list-empty">Lista vazia</div>';
  return `<ul class="node-list">
    ${listItemGroups(node).map((group) => `
      ${group.section ? `<li class="node-list-section">${escapeHtml(group.section)}</li>` : ""}
      ${group.entries.map(({ item, index }) => `
        <li class="node-list-item${item.done ? " is-done" : ""}">
          <input type="checkbox" data-node-list-toggle="${index}" ${item.done ? "checked" : ""}>
          <span>${inlineMarkdown(item.text)}</span>
        </li>`).join("")}
    `).join("")}
  </ul>`;
}

function renderInspectorListItems(node) {
  const groups = listItemGroups(node);
  if (!groups.length) return '<div class="inspector-empty">Nenhum item</div>';
  const sectionNames = availableSectionNames(node);
  const hasSections = sectionNames.length > 0;
  return groups.map((group) => `
    <div class="list-section">
      ${(group.section || hasSections) ? `<div class="list-section-heading">
        <span class="list-section-name">${escapeHtml(group.section || "Sem seção")}</span>
        ${group.section ? `
          <button class="btn btn-ghost btn-small" type="button" data-list-section-rename="${escapeAttribute(group.section)}" aria-label="Renomear seção" title="Renomear seção">✎</button>
          <button class="btn btn-ghost btn-small" type="button" data-list-section-remove="${escapeAttribute(group.section)}" aria-label="Remover seção" title="Remover seção">✕</button>` : ""}
      </div>` : ""}
      ${group.entries.map(({ item, index }) => `
        <div class="list-item-row">
          <label class="list-item-check">
            <input type="checkbox" data-list-toggle="${index}" ${item.done ? "checked" : ""}>
            <span class="${item.done ? "is-done" : ""}">${escapeHtml(item.text)}</span>
          </label>
          <button class="btn btn-ghost btn-small" type="button" data-list-edit="${index}" aria-label="Editar item" title="Editar item">✎</button>
          <select class="list-item-section" data-list-section="${index}" aria-label="Mover item para uma seção" title="Mover para uma seção">
            <option value="">Sem seção</option>
            ${sectionNames.map((section) => `<option value="${escapeAttribute(section)}"${String(item.section || "").trim() === section ? " selected" : ""}>${escapeHtml(section)}</option>`).join("")}
            <option value="__new__">+ Nova seção…</option>
          </select>
          <button class="btn btn-ghost btn-small" type="button" data-list-remove="${index}" aria-label="Remover item">✕</button>
        </div>`).join("")}
    </div>`).join("");
}

function handleNodeClick(id, event = null) {
  if (nodeDragMoved) return;
  selectedLinkKey = null;
  if (!connectionMode) {
    linkingFrom = null;
    const additive = Boolean(event && (event.ctrlKey || event.metaKey || event.shiftKey));
    const toggle = Boolean(event && (event.ctrlKey || event.metaKey));
    if (additive) {
      if (toggle && selectedNodeIds.has(id)) {
        selectedNodeIds.delete(id);
        if (selectedNodeId === id) selectedNodeId = selectedNodeIds.values().next().value ?? null;
      } else {
        selectedNodeIds.add(id);
        selectedNodeId = id;
      }
    } else {
      selectedNodeIds = new Set([id]);
      selectedNodeId = id;
    }
  } else {
    selectedNodeId = id;
    selectedNodeIds = new Set([id]);
    if (!linkingFrom) {
      linkingFrom = id;
    } else if (linkingFrom !== id) {
      const key = linkKey(linkingFrom, id);
      const exists = currentWorld.links.some((link) => linkKey(link[0], link[1]) === key);
      if (!exists) currentWorld.links.push([linkingFrom, id, DEFAULT_LINK_COLOR]);
      selectedLinkKey = key;
      linkingFrom = null;
      connectionMode = false;
      saveCurrentWorld();
    } else {
      linkingFrom = null;
    }
  }
  updateSelectionUI();
}

function startConnectionAt(id) {
  if (connectionMode && linkingFrom && linkingFrom !== id) {
    handleNodeClick(id);
    return;
  }
  if (connectionMode && linkingFrom === id) {
    connectionMode = false;
    linkingFrom = null;
  } else {
    connectionMode = true;
    linkingFrom = id;
  }
  selectedNodeId = id;
  selectedNodeIds = new Set([id]);
  selectedLinkKey = null;
  updateSelectionUI();
}

function drawWorldWires() {
  worldWires.setAttribute("viewBox", `0 0 ${canvasContent.clientWidth} ${canvasContent.clientHeight}`);
  worldWires.innerHTML = "";
  for (const link of currentWorld.links) {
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
    const key = linkKey(aId, bId);
    const width = linkWidth(link);
    const border = linkBorder(link);
    const selected = key === selectedLinkKey;
    if (border) {
      const borderPath = document.createElementNS("http://www.w3.org/2000/svg", "path");
      borderPath.setAttribute("d", d);
      borderPath.style.stroke = border;
      borderPath.style.strokeWidth = `${width + LINK_BORDER_EXTRA}px`;
      borderPath.style.pointerEvents = "none";
      worldWires.appendChild(borderPath);
    }
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.style.stroke = /^#[0-9a-f]{6}$/i.test(link[2] || "") ? link[2] : DEFAULT_LINK_COLOR;
    path.style.strokeWidth = `${selected ? width + 2 : width}px`;
    if (selected) path.classList.add("wire-selected");
    path.addEventListener("click", (event) => {
      event.stopPropagation();
      selectedLinkKey = key;
      selectedNodeId = null;
      selectedNodeIds = new Set();
      linkingFrom = null;
      connectionMode = false;
      renderWorldCanvas();
    });
    worldWires.appendChild(path);
  }
}

function renderInspector() {
  if (selectedLinkKey) {
    const link = currentWorld.links.find((item) => linkKey(item[0], item[1]) === selectedLinkKey);
    if (link) {
      const a = currentWorld.nodes.find((item) => item.id === link[0]);
      const b = currentWorld.nodes.find((item) => item.id === link[1]);
      const width = linkWidth(link);
      const border = linkBorder(link);
      worldInspector.innerHTML = `
        <span class="world-node-type">Conexão</span>
        <h3>${escapeHtml(a?.name || "Ponto")} ↔ ${escapeHtml(b?.name || "Ponto")}</h3>
        <label class="color-control" for="link-color">Cor da linha
          <input id="link-color" type="color" value="${/^#[0-9a-f]{6}$/i.test(link[2] || "") ? link[2] : DEFAULT_LINK_COLOR}">
        </label>
        ${colorPaletteMarkup("link-color")}
        <h4>Estilo da linha</h4>
        <label class="range-control" for="link-width">Espessura
          <span class="range-row">
            <button class="btn btn-small" id="btn-link-width-smaller" type="button" aria-label="Diminuir espessura">−</button>
            <input id="link-width" type="range" min="${MIN_LINK_WIDTH}" max="${MAX_LINK_WIDTH}" step="1" value="${width}">
            <button class="btn btn-small" id="btn-link-width-bigger" type="button" aria-label="Aumentar espessura">+</button>
            <span id="link-width-level">${width}px</span>
          </span>
        </label>
        <label class="color-control" for="link-border">Borda da linha
          <input id="link-border" type="color" value="${border || "#0b0d12"}">
        </label>
        ${colorPaletteMarkup("link-border")}
        <button class="btn btn-small" id="btn-clear-link-border" type="button" ${border ? "" : "disabled"}>Remover borda</button>
        <p>Clique em outra linha para alterar o estilo dela.</p>
        <button class="btn btn-danger" id="btn-remove-link" type="button">Remover conexão</button>`;
      const linkColorInput = document.getElementById("link-color");
      linkColorInput.addEventListener("input", (event) => {
        link[2] = event.target.value;
        drawWorldWires();
      });
      linkColorInput.addEventListener("change", () => {
        rememberColor(link[2]);
        saveCurrentWorld();
      });
      const widthInput = document.getElementById("link-width");
      const widthLevel = document.getElementById("link-width-level");
      const setLinkWidth = (value) => {
        link[3] = Math.min(MAX_LINK_WIDTH, Math.max(MIN_LINK_WIDTH, Math.round(value)));
        widthInput.value = String(link[3]);
        widthLevel.textContent = `${link[3]}px`;
        drawWorldWires();
      };
      widthInput.addEventListener("input", () => setLinkWidth(Number(widthInput.value)));
      widthInput.addEventListener("change", saveCurrentWorld);
      document.getElementById("btn-link-width-smaller").addEventListener("click", () => {
        setLinkWidth(linkWidth(link) - 1);
        saveCurrentWorld();
      });
      document.getElementById("btn-link-width-bigger").addEventListener("click", () => {
        setLinkWidth(linkWidth(link) + 1);
        saveCurrentWorld();
      });
      const borderInput = document.getElementById("link-border");
      borderInput.addEventListener("input", (event) => {
        link[4] = event.target.value;
        document.getElementById("btn-clear-link-border").disabled = false;
        drawWorldWires();
      });
      borderInput.addEventListener("change", () => {
        rememberColor(link[4]);
        saveCurrentWorld();
      });
      document.getElementById("btn-clear-link-border").addEventListener("click", () => {
        link[4] = "";
        saveCurrentWorld();
        renderInspector();
      });
      document.getElementById("btn-remove-link").addEventListener("click", removeSelected);
      return;
    }
    selectedLinkKey = null;
  }

  if (connectionMode) {
    worldInspector.innerHTML = `<div class="inspector-empty">${linkingFrom ? "Ponto inicial selecionado. Clique em outro ponto para concluir a conexão." : "Clique em dois pontos para conectá-los."}</div>`;
    return;
  }

  const multiNodes = currentWorld.nodes.filter((item) => selectedNodeIds.has(item.id));
  if (multiNodes.length > 1) {
    renderMultiInspector(multiNodes);
    return;
  }

  const node = currentWorld.nodes.find((item) => item.id === selectedNodeId);
  if (!node) {
    worldInspector.innerHTML = '<div class="inspector-empty">Clique em um ponto para ver seus detalhes.<br><br>Selecione um ponto e use “Conectar” aqui na lateral.<br><br>Clique em uma linha para trocar sua cor.</div>';
    return;
  }
  const connections = currentWorld.links
    .filter((link) => link.includes(node.id))
    .map((link) => link.find((id) => id !== node.id))
    .map((id) => currentWorld.nodes.find((item) => item.id === id))
    .filter(Boolean);

  const listItems = Array.isArray(node.items) ? node.items : [];
  const isImage = Boolean(nodeImage(node));
  const webUrl = nodeWebUrl(node);
  worldInspector.innerHTML = `
    <h3 contenteditable="true" id="inspector-name">${escapeHtml(node.name)}</h3>
    ${isImage ? "" : `<label class="color-control" for="node-color">Fundo do card
      <input id="node-color" type="color" value="${/^#[0-9a-f]{6}$/i.test(node.color || "") ? node.color : DEFAULT_NODE_COLOR}">
    </label>
    ${colorPaletteMarkup("node-color")}
    <h4>Fonte</h4>
    <div class="font-controls">
      <select id="node-font-family" aria-label="Fonte do card">
        ${FONT_FAMILIES.map((family) => `<option value="${escapeAttribute(family.value)}"${nodeFontFamily(node) === family.value ? " selected" : ""}>${escapeHtml(family.label)}</option>`).join("")}
      </select>
      <div class="node-size-controls">
        <button class="btn btn-small" id="btn-font-smaller" type="button" aria-label="Diminuir fonte">−</button>
        <span id="font-size-level">${nodeFontSize(node)}px</span>
        <button class="btn btn-small" id="btn-font-bigger" type="button" aria-label="Aumentar fonte">+</button>
      </div>
      <label class="color-control" for="node-font-color">Cor da fonte
        <input id="node-font-color" type="color" value="${nodeFontColor(node) || DEFAULT_FONT_COLOR}">
      </label>
      ${colorPaletteMarkup("node-font-color")}
    </div>`}
    ${node.library ? `<p>Biblioteca: ${escapeHtml(node.library)}</p>` : ""}
    ${node.type === "file" ? `<button class="btn" id="btn-open-node-file" type="button">Abrir arquivo</button>` : ""}
    ${webUrl ? `<p class="world-node-url">${escapeHtml(webUrl)}</p><button class="btn" id="btn-open-node-web" type="button">Abrir página</button>` : ""}
    <h4>Tamanho</h4>
    <div class="node-size-controls">
      <button class="btn btn-small" id="btn-node-smaller" type="button" aria-label="Diminuir card">−</button>
      <span id="node-size-level">${nodeWidth(node)}px</span>
      <button class="btn btn-small" id="btn-node-bigger" type="button" aria-label="Aumentar card">+</button>
    </div>
    ${node.type === "list" ? `
      <div class="inspector-heading-row">
        <h4>Itens da lista</h4>
        <button class="btn btn-ghost btn-small" id="btn-copy-list-items" type="button" title="Copiar todos os itens da lista">Copiar tudo</button>
      </div>
      <div class="list-items">
        ${renderInspectorListItems(node)}
      </div>
      <form class="list-add-form" id="list-add-form">
        <input type="text" id="list-new-item" placeholder="Novo item" required>
        <select id="list-new-item-section" aria-label="Seção do novo item">
          <option value="">Sem seção</option>
          ${availableSectionNames(node).map((section) => `<option value="${escapeAttribute(section)}">${escapeHtml(section)}</option>`).join("")}
          <option value="__new__">+ Nova seção…</option>
        </select>
        <button class="btn btn-primary btn-small" type="submit">Adicionar</button>
      </form>` : ""}
    <h4>Conexões (${connections.length})</h4>
    ${connections.map((item) => `<div class="inspector-row">${nodeIcon(item)} ${escapeHtml(item.name)}</div>`).join("") || '<div class="inspector-empty">Sem conexões</div>'}
    <div class="inspector-actions">
      ${node.type === "list" ? '<button class="btn" id="btn-create-section" type="button">Criar seção</button>' : ""}
      <button class="btn" id="btn-connect-node" type="button">Conectar a outro ponto</button>
      <button class="btn btn-danger" id="btn-remove-node" type="button">Remover ponto</button>
    </div>`;

  const inspectorName = document.getElementById("inspector-name");
  if (inspectorName) {
    inspectorName.addEventListener("blur", (event) => {
      node.name = event.target.textContent.trim();
      saveCurrentWorld();
      renderWorldCanvas();
    });
  }
  const nodeColorInput = document.getElementById("node-color");
  if (nodeColorInput) {
    nodeColorInput.addEventListener("input", (event) => {
      node.color = event.target.value;
      const card = worldCanvas.querySelector(`[data-id="${CSS.escape(node.id)}"]`);
      if (card) card.style.backgroundColor = node.color;
    });
    nodeColorInput.addEventListener("change", () => {
      rememberColor(node.color);
      saveCurrentWorld();
    });
  }
  const fontFamilySelect = document.getElementById("node-font-family");
  if (fontFamilySelect) {
    fontFamilySelect.addEventListener("change", (event) => {
      node.fontFamily = event.target.value;
      applyNodeFont(node);
      saveCurrentWorld();
    });
  }
  document.getElementById("btn-font-smaller")?.addEventListener("click", () => changeNodeFontSize(node, -1));
  document.getElementById("btn-font-bigger")?.addEventListener("click", () => changeNodeFontSize(node, 1));
  const fontColorInput = document.getElementById("node-font-color");
  if (fontColorInput) {
    fontColorInput.addEventListener("input", (event) => {
      node.fontColor = event.target.value;
      applyNodeFont(node);
    });
    fontColorInput.addEventListener("change", () => {
      rememberColor(node.fontColor);
      saveCurrentWorld();
    });
  }
  if (node.type === "list") {
    node.items = listItems;
    worldInspector.querySelectorAll("[data-list-toggle]").forEach((checkbox) => {
      checkbox.addEventListener("change", () => {
        node.items[Number(checkbox.dataset.listToggle)].done = checkbox.checked;
        saveCurrentWorld();
        renderWorldCanvas();
      });
    });
    worldInspector.querySelectorAll("[data-list-edit]").forEach((button) => {
      button.addEventListener("click", () => startListEdit(node, Number(button.dataset.listEdit)));
    });
    worldInspector.querySelectorAll("[data-list-remove]").forEach((button) => {
      button.addEventListener("click", () => {
        node.items.splice(Number(button.dataset.listRemove), 1);
        saveCurrentWorld();
        renderWorldCanvas();
      });
    });
    worldInspector.querySelectorAll("[data-list-section]").forEach((select) => {
      select.addEventListener("change", async () => {
        const item = node.items[Number(select.dataset.listSection)];
        if (!item) return;
        let section = select.value;
        if (section === "__new__") {
          section = (await askUser({ title: "Nova seção", label: "Nome da seção", confirmText: "Criar seção" })) || "";
          if (!section) {
            renderInspector();
            return;
          }
          await createSavedSection(section);
        }
        if (section) item.section = section;
        else delete item.section;
        saveCurrentWorld();
        renderWorldCanvas();
      });
    });
    worldInspector.querySelectorAll("[data-list-section-rename]").forEach((button) => {
      button.addEventListener("click", async () => {
        const previous = button.dataset.listSectionRename;
        const name = await askUser({ title: "Renomear seção", label: "Nome da seção", value: previous, confirmText: "Renomear" });
        if (!name || name === previous) return;
        await renameSavedSection(previous, name);
        node.items.forEach((item) => {
          if (String(item.section || "").trim() === previous) item.section = name;
        });
        saveCurrentWorld();
        renderWorldCanvas();
      });
    });
    worldInspector.querySelectorAll("[data-list-section-remove]").forEach((button) => {
      button.addEventListener("click", async () => {
        const section = button.dataset.listSectionRemove;
        const confirmed = await askUser({
          title: "Remover seção",
          message: `Os itens de "${section}" voltam para "Sem seção".`,
          withInput: false,
          confirmText: "Remover",
        });
        if (!confirmed) return;
        await removeSavedSection(section);
        node.items.forEach((item) => {
          if (String(item.section || "").trim() === section) delete item.section;
        });
        saveCurrentWorld();
        renderWorldCanvas();
      });
    });
    document.getElementById("btn-copy-list-items")?.addEventListener("click", async (event) => {
      const button = event.currentTarget;
      if (!(await copyText(listContentAsText(node)))) return;
      button.textContent = "Copiado!";
      setTimeout(() => { button.textContent = "Copiar tudo"; }, 1500);
    });
    document.getElementById("list-add-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const input = document.getElementById("list-new-item");
      const text = input.value.trim();
      if (!text) return;
      let section = document.getElementById("list-new-item-section").value;
      if (section === "__new__") {
        section = (await askUser({ title: "Nova seção", label: "Nome da seção", confirmText: "Criar seção" })) || "";
        if (!section) return;
        await createSavedSection(section);
      }
      node.items.push(section ? { text, done: false, section } : { text, done: false });
      saveCurrentWorld();
      renderWorldCanvas();
    });
  }
  document.getElementById("btn-create-section")?.addEventListener("click", async () => {
    const name = await askUser({ title: "Nova seção", label: "Nome da seção", confirmText: "Criar seção" });
    if (!name) return;
    await createSavedSection(name);
    renderInspector();
  });
  const openNodeFileButton = document.getElementById("btn-open-node-file");
  if (openNodeFileButton) {
    openNodeFileButton.addEventListener("click", () => openNodeFile(node));
  }
  const openNodeWebButton = document.getElementById("btn-open-node-web");
  if (openNodeWebButton) {
    openNodeWebButton.addEventListener("click", () => window.open(webUrl, "_blank", "noopener"));
  }
  document.getElementById("btn-connect-node").addEventListener("click", () => startConnectionAt(node.id));
  document.getElementById("btn-copy-node")?.addEventListener("click", () => copySelectedNodes({ duplicate: true }));
  const smallerButton = document.getElementById("btn-node-smaller");
  if (smallerButton) smallerButton.addEventListener("click", () => resizeNode(node, -NODE_WIDTH_STEP));
  const biggerButton = document.getElementById("btn-node-bigger");
  if (biggerButton) biggerButton.addEventListener("click", () => resizeNode(node, NODE_WIDTH_STEP));
  document.getElementById("btn-remove-node").addEventListener("click", removeSelected);
}

function startListEdit(node, index) {
  const item = Array.isArray(node.items) ? node.items[index] : null;
  const row = worldInspector.querySelector(`[data-list-edit="${index}"]`)?.closest(".list-item-row");
  if (!item || !row) return;
  row.innerHTML = `
    <input class="list-item-edit-input" type="text" value="${escapeAttribute(item.text)}" aria-label="Editar item">
    <button class="btn btn-ghost btn-small" type="button" data-list-edit-save aria-label="Salvar item">✓</button>
    <button class="btn btn-ghost btn-small" type="button" data-list-edit-cancel aria-label="Cancelar edição">✕</button>`;
  const input = row.querySelector(".list-item-edit-input");
  input.focus();
  input.select();
  let cancelled = false;
  input.addEventListener("blur", () => {
    if (cancelled) {
      setTimeout(renderInspector, 0);
      return;
    }
    const text = input.value.trim();
    if (!text) {
      setTimeout(renderInspector, 0);
      return;
    }
    item.text = text;
    saveCurrentWorld();
    setTimeout(renderWorldCanvas, 0);
  });
  input.addEventListener("keydown", (event) => {
    if (event.key === "Enter") {
      event.preventDefault();
      input.blur();
    } else if (event.key === "Escape") {
      event.preventDefault();
      cancelled = true;
      input.blur();
    }
  });
  row.querySelector("[data-list-edit-save]").addEventListener("pointerdown", (event) => {
    event.preventDefault();
    input.blur();
  });
  row.querySelector("[data-list-edit-cancel]").addEventListener("pointerdown", (event) => {
    event.preventDefault();
    cancelled = true;
    input.blur();
  });
}

function renderMultiInspector(nodes) {
  const primary = nodes.find((item) => item.id === selectedNodeId) || nodes[0];
  const color = /^#[0-9a-f]{6}$/i.test(primary.color || "") ? primary.color : DEFAULT_NODE_COLOR;
  const fontColor = nodeFontColor(primary) || DEFAULT_FONT_COLOR;
  worldInspector.innerHTML = `
    <span class="world-node-type">Seleção múltipla</span>
    <h3>${nodes.length} pontos selecionados</h3>
    <label class="color-control" for="bulk-node-color">Fundo dos cards
      <input id="bulk-node-color" type="color" value="${color}">
    </label>
    ${colorPaletteMarkup("bulk-node-color")}
    <h4>Fonte</h4>
    <div class="font-controls">
      <select id="bulk-font-family" aria-label="Fonte dos cards">
        ${FONT_FAMILIES.map((family) => `<option value="${escapeAttribute(family.value)}"${nodeFontFamily(primary) === family.value ? " selected" : ""}>${escapeHtml(family.label)}</option>`).join("")}
      </select>
      <div class="node-size-controls">
        <button class="btn btn-small" id="btn-bulk-font-smaller" type="button" aria-label="Diminuir fonte">−</button>
        <span id="bulk-font-size-level">${nodeFontSize(primary)}px</span>
        <button class="btn btn-small" id="btn-bulk-font-bigger" type="button" aria-label="Aumentar fonte">+</button>
      </div>
      <label class="color-control" for="bulk-font-color">Cor da fonte
        <input id="bulk-font-color" type="color" value="${fontColor}">
      </label>
      ${colorPaletteMarkup("bulk-font-color")}
    </div>
    <h4>Tamanho</h4>
    <div class="node-size-controls">
      <button class="btn btn-small" id="btn-bulk-node-smaller" type="button" aria-label="Diminuir cards">−</button>
      <span id="bulk-node-size-level">${nodeWidth(primary)}px</span>
      <button class="btn btn-small" id="btn-bulk-node-bigger" type="button" aria-label="Aumentar cards">+</button>
    </div>
    <div class="inspector-actions">
      <button class="btn btn-danger" id="btn-remove-selected" type="button">Remover ${nodes.length} pontos</button>
    </div>`;

  const applyAll = (callback) => {
    for (const node of nodes) callback(node);
  };

  const colorInput = document.getElementById("bulk-node-color");
  colorInput.addEventListener("input", (event) => {
    applyAll((node) => {
      node.color = event.target.value;
      const card = canvasContent.querySelector(`[data-id="${CSS.escape(node.id)}"]`);
      if (card) card.style.backgroundColor = node.color;
    });
  });
  colorInput.addEventListener("change", () => {
    rememberColor(colorInput.value);
    saveCurrentWorld();
  });

  const fontFamilySelect = document.getElementById("bulk-font-family");
  fontFamilySelect.addEventListener("change", (event) => {
    applyAll((node) => {
      node.fontFamily = event.target.value;
      applyNodeFont(node);
    });
    saveCurrentWorld();
  });

  const changeFontSize = (delta) => {
    applyAll((node) => {
      node.fontSize = clampFontSize(nodeFontSize(node) + delta);
      applyNodeFont(node);
    });
    document.getElementById("bulk-font-size-level").textContent = `${nodeFontSize(primary)}px`;
    clearTimeout(nodeResizeSaveTimer);
    nodeResizeSaveTimer = setTimeout(saveCurrentWorld, 400);
  };
  document.getElementById("btn-bulk-font-smaller").addEventListener("click", () => changeFontSize(-1));
  document.getElementById("btn-bulk-font-bigger").addEventListener("click", () => changeFontSize(1));

  const fontColorInput = document.getElementById("bulk-font-color");
  fontColorInput.addEventListener("input", (event) => {
    applyAll((node) => {
      node.fontColor = event.target.value;
      applyNodeFont(node);
    });
  });
  fontColorInput.addEventListener("change", () => {
    rememberColor(fontColorInput.value);
    saveCurrentWorld();
  });

  const changeWidth = (delta) => {
    applyAll((node) => {
      node.width = clampNodeWidth((Number(node.width) || defaultNodeWidth(node)) + delta);
      const card = canvasContent.querySelector(`[data-id="${CSS.escape(node.id)}"]`);
      if (card) card.style.width = `${node.width}px`;
    });
    document.getElementById("bulk-node-size-level").textContent = `${nodeWidth(primary)}px`;
    drawWorldWires();
    clearTimeout(nodeResizeSaveTimer);
    nodeResizeSaveTimer = setTimeout(saveCurrentWorld, 400);
  };
  document.getElementById("btn-bulk-node-smaller").addEventListener("click", () => changeWidth(-NODE_WIDTH_STEP));
  document.getElementById("btn-bulk-node-bigger").addEventListener("click", () => changeWidth(NODE_WIDTH_STEP));

  document.getElementById("btn-remove-selected").addEventListener("click", removeSelected);
}

function startDrag(event) {
  if (event.button !== 0 || connectionMode) return;
  const el = event.currentTarget;
  const id = el.dataset.id;
  const node = currentWorld.nodes.find((item) => item.id === id);
  if (!node) return;
  cardInteractionActive = true;
  const additive = event.ctrlKey || event.metaKey || event.shiftKey;
  if (!selectedNodeIds.has(id) && !additive) {
    selectedNodeIds = new Set([id]);
    selectedNodeId = id;
    updateSelectionUI();
  }
  const movingIds = new Set(selectedNodeIds);
  movingIds.add(id);
  const moving = currentWorld.nodes
    .filter((item) => movingIds.has(item.id))
    .map((item) => ({ node: item, x: item.x, y: item.y }));
  const startX = event.clientX;
  const startY = event.clientY;
  el.setPointerCapture(event.pointerId);
  let moved = false;

  const move = (moveEvent) => {
    moved = true;
    const deltaX = (moveEvent.clientX - startX) / canvasZoom;
    const deltaY = (moveEvent.clientY - startY) / canvasZoom;
    for (const item of moving) {
      item.node.x = item.x + deltaX;
      item.node.y = item.y + deltaY;
      const card = canvasContent.querySelector(`[data-id="${CSS.escape(item.node.id)}"]`);
      if (card) {
        card.style.left = `${item.node.x}px`;
        card.style.top = `${item.node.y}px`;
      }
    }
    drawWorldWires();
  };
  const up = () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    cardInteractionActive = false;
    if (moved) {
      nodeDragMoved = true;
      setTimeout(() => { nodeDragMoved = false; }, 0);
      saveCurrentWorld();
    }
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}

function startNodeResize(event, node, el) {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  cardInteractionActive = true;
  const startX = event.clientX;
  const startY = event.clientY;
  const startWidth = nodeWidth(node);
  const startHeight = clampNodeHeight(node.height) || el.offsetHeight;
  el.setPointerCapture(event.pointerId);
  const move = (moveEvent) => {
    node.width = clampNodeWidth(startWidth + (moveEvent.clientX - startX) / canvasZoom);
    node.height = clampNodeHeight(startHeight + (moveEvent.clientY - startY) / canvasZoom);
    el.style.width = `${node.width}px`;
    if (node.type === "list") el.style.minHeight = `${node.height}px`;
    else el.style.height = `${node.height}px`;
    const image = el.querySelector(".world-node-image");
    if (image) image.style.height = "100%";
    drawWorldWires();
  };
  const up = () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    cardInteractionActive = false;
    saveCurrentWorld();
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
}

function resizeNode(node, delta) {
  node.width = clampNodeWidth((Number(node.width) || defaultNodeWidth(node)) + delta);
  const card = canvasContent.querySelector(`[data-id="${CSS.escape(node.id)}"]`);
  if (card) card.style.width = `${node.width}px`;
  const level = document.getElementById("node-size-level");
  if (level && selectedNodeId === node.id) level.textContent = `${node.width}px`;
  drawWorldWires();
  clearTimeout(nodeResizeSaveTimer);
  nodeResizeSaveTimer = setTimeout(saveCurrentWorld, 400);
}

function applyNodeFont(node) {
  const card = canvasContent.querySelector(`[data-id="${CSS.escape(node.id)}"]`);
  if (!card) return;
  card.style.setProperty("--node-font-size", `${nodeFontSize(node)}px`);
  card.style.setProperty("--node-font-family", nodeFontFamily(node) || "inherit");
  card.style.setProperty("--node-text-color", nodeFontColor(node) || "");
  const level = document.getElementById("font-size-level");
  if (level && selectedNodeId === node.id) level.textContent = `${nodeFontSize(node)}px`;
}

function changeNodeFontSize(node, delta) {
  node.fontSize = clampFontSize(nodeFontSize(node) + delta);
  applyNodeFont(node);
  clearTimeout(nodeResizeSaveTimer);
  nodeResizeSaveTimer = setTimeout(saveCurrentWorld, 400);
}

function selectedNodes() {
  const ids = selectedNodeIds.size ? selectedNodeIds : new Set([selectedNodeId].filter(Boolean));
  return (currentWorld?.nodes || []).filter((node) => ids.has(node.id));
}

function nodesTextContent(nodes) {
  return nodes.map((node) => {
    if (node.type === "list") {
      return listContentAsText(node);
    }
    return node.name || "";
  }).filter(Boolean).join("\n\n");
}

async function copyText(value) {
  const text = String(value || "");
  if (!text) return false;
  if (navigator.clipboard) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {}
  }
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch (error) {
    copied = false;
  }
  field.remove();
  return copied;
}

function copySelectedNodes({ duplicate = false } = {}) {
  const nodes = selectedNodes();
  if (!nodes.length) return false;
  nodeClipboard = nodes.map((node) => JSON.parse(JSON.stringify(node)));
  copiedNodeText = nodesTextContent(nodeClipboard);
  if (copiedNodeText && navigator.clipboard) {
    navigator.clipboard.writeText(copiedNodeText).catch(() => {});
  }
  if (duplicate) pasteNodes();
  return true;
}

function pasteNodes() {
  if (!currentWorld || !nodeClipboard.length) return false;
  const created = nodeClipboard.map((copied) => {
    const node = { ...JSON.parse(JSON.stringify(copied)), id: crypto.randomUUID() };
    node.x = (Number(copied.x) || 0) + 28;
    node.y = (Number(copied.y) || 0) + 28;
    currentWorld.nodes.push(node);
    return node;
  });
  for (const copied of nodeClipboard) {
    copied.x = (Number(copied.x) || 0) + 28;
    copied.y = (Number(copied.y) || 0) + 28;
  }
  selectedNodeIds = new Set(created.map((node) => node.id));
  selectedNodeId = created[0].id;
  saveCurrentWorld();
  renderWorldCanvas();
  return true;
}

function nudgeSelectedNode(deltaX, deltaY) {
  const ids = selectedNodeIds.size ? selectedNodeIds : new Set([selectedNodeId]);
  const nodes = (currentWorld?.nodes || []).filter((item) => ids.has(item.id));
  if (!nodes.length) return;
  for (const node of nodes) {
    node.x += deltaX;
    node.y += deltaY;
    const card = canvasContent.querySelector(`[data-id="${CSS.escape(node.id)}"]`);
    if (card) {
      card.style.left = `${node.x}px`;
      card.style.top = `${node.y}px`;
    }
  }
  drawWorldWires();
  clearTimeout(nodeNudgeSaveTimer);
  nodeNudgeSaveTimer = setTimeout(saveCurrentWorld, 400);
}

function removeSelected() {
  if (selectedLinkKey) {
    currentWorld.links = currentWorld.links.filter((link) => linkKey(link[0], link[1]) !== selectedLinkKey);
    selectedLinkKey = null;
    saveCurrentWorld();
    renderWorldCanvas();
    return;
  }
  const ids = selectedNodeIds.size ? selectedNodeIds : new Set([selectedNodeId].filter(Boolean));
  if (!ids.size) return;
  currentWorld.nodes = currentWorld.nodes.filter((item) => !ids.has(item.id));
  currentWorld.links = currentWorld.links.filter((link) => !link.some((id) => ids.has(id)));
  selectedNodeId = null;
  selectedNodeIds = new Set();
  linkingFrom = null;
  saveCurrentWorld();
  renderWorldCanvas();
}

function openNodeFile(node) {
  const library = (window.LIBRARIES || []).find((item) => item.id === node.libraryId);
  const index = (library?.files || []).findIndex(
    (item) => (item.relative || item.name) === node.name,
  );
  if (index >= 0) openLibraryFile(library.id, index);
}

function addNoteFromPrompt() {
  const position = nodePosition(currentWorld.nodes.length);
  const node = {
    id: crypto.randomUUID(),
    type: "note",
    name: "",
    x: position.x,
    y: position.y,
  };
  currentWorld.nodes.push(node);
  selectedNodeId = node.id;
  saveCurrentWorld();
  renderWorldCanvas();
}

async function addListFromPrompt() {
  const name = await askUser({ title: "Nova lista", label: "Nome da lista", confirmText: "Criar lista" });
  if (name) addNode("list", name, { items: [] });
}

async function openHistoryDialog() {
  if (!currentWorld) return;
  historyList.innerHTML = '<div class="inspector-empty">Carregando…</div>';
  historyDialog.showModal();
  const response = await fetch(`/api/worlds/${currentWorld.id}/history`);
  if (!response.ok) {
    historyList.innerHTML = '<div class="inspector-empty">Não foi possível carregar o histórico.</div>';
    return;
  }
  const entries = await response.json();
  if (!entries.length) {
    historyList.innerHTML = '<div class="inspector-empty">Nenhuma versão salva ainda. Uma versão é guardada a cada poucos minutos de edição.</div>';
    return;
  }
  historyList.innerHTML = entries.map((entry) => `
    <div class="history-item">
      <div>
        <strong>${escapeHtml(formatShareDate(entry.at))}</strong>
        <small>${escapeHtml(entry.name || "Mundo sem nome")} · ${entry.nodes} pontos · ${entry.links} conexões</small>
      </div>
      <button class="btn btn-small" type="button" data-history-version-id="${escapeHtml(entry.id)}">Restaurar</button>
    </div>`).join("");
  historyList.querySelectorAll("[data-history-version-id]").forEach((button) => {
    button.addEventListener("click", () => restoreHistoryVersion(button.dataset.historyVersionId));
  });
}

async function restoreHistoryVersion(versionId) {
  if (!currentWorld) return;
  const confirmed = await askUser({
    title: "Restaurar versão",
    message: "Restaurar esta versão do mundo? O estado atual continuará no histórico.",
    withInput: false,
    confirmText: "Restaurar",
  });
  if (!confirmed) return;
  const response = await fetch(`/api/worlds/${currentWorld.id}/history/${versionId}/restore`, { method: "POST" });
  if (!response.ok) return;
  const world = await response.json();
  currentWorld = world;
  worlds = worlds.map((item) => (item.id === world.id ? world : item));
  selectedNodeId = null;
  selectedNodeIds = new Set();
  selectedLinkKey = null;
  document.getElementById("detail-title").textContent = world.name;
  renderWorldCanvas();
  renderWorldCards();
  renderLibrary();
  historyDialog.close();
}

function clampInspectorWidth(width) {
  const available = detailLayout.clientWidth;
  const max = available
    ? Math.max(MIN_INSPECTOR_WIDTH, Math.min(MAX_INSPECTOR_WIDTH, available * 0.6))
    : MAX_INSPECTOR_WIDTH;
  return Math.round(Math.min(max, Math.max(MIN_INSPECTOR_WIDTH, width)));
}

function setInspectorWidth(width, persist = true) {
  const clamped = clampInspectorWidth(width);
  detailLayout.style.setProperty("--inspector-width", `${clamped}px`);
  if (persist) localStorage.setItem(INSPECTOR_WIDTH_STORAGE, String(clamped));
  return clamped;
}

function restoreInspectorWidth() {
  const saved = Number(localStorage.getItem(INSPECTOR_WIDTH_STORAGE));
  if (saved) setInspectorWidth(saved, false);
}

function startInspectorResize(event) {
  if (event.button !== 0) return;
  event.preventDefault();
  const startX = event.clientX;
  const startWidth = worldInspector.getBoundingClientRect().width;
  inspectorResizer.setPointerCapture(event.pointerId);
  inspectorResizer.classList.add("is-active");
  document.body.classList.add("is-resizing-inspector");
  const move = (moveEvent) => {
    setInspectorWidth(startWidth - (moveEvent.clientX - startX), false);
    if (currentWorld) drawWorldWires();
  };
  const up = () => {
    inspectorResizer.removeEventListener("pointermove", move);
    inspectorResizer.removeEventListener("pointerup", up);
    inspectorResizer.removeEventListener("pointercancel", up);
    inspectorResizer.classList.remove("is-active");
    document.body.classList.remove("is-resizing-inspector");
    setInspectorWidth(worldInspector.getBoundingClientRect().width);
  };
  inspectorResizer.addEventListener("pointermove", move);
  inspectorResizer.addEventListener("pointerup", up);
  inspectorResizer.addEventListener("pointercancel", up);
}

function shareUrl(token) {
  return `${window.location.origin}/s/${token}`;
}

function formatShareDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
}

function renderShareDialog(info) {
  const share = info?.share || null;
  const mode = share?.mode || "view";
  document.querySelectorAll('input[name="share-mode"]').forEach((radio) => {
    radio.checked = radio.value === mode;
  });
  const linkBox = document.getElementById("share-link-box");
  const disableButton = document.getElementById("btn-disable-share");
  const saveButton = document.getElementById("btn-save-share");
  if (share?.token) {
    linkBox.classList.remove("hidden");
    document.getElementById("share-link-input").value = shareUrl(share.token);
    disableButton.classList.remove("hidden");
    saveButton.textContent = "Atualizar link";
  } else {
    linkBox.classList.add("hidden");
    disableButton.classList.add("hidden");
    saveButton.textContent = "Gerar link";
  }
  const stats = document.getElementById("share-stats");
  if (!share?.token) {
    stats.innerHTML = '<div class="inspector-empty">Gere um link para acompanhar quem entrou.</div>';
    return;
  }
  const visits = Array.isArray(info.visits) ? info.visits : [];
  const people = Number(info.people) || 0;
  stats.innerHTML = `
    <div class="share-stats-summary">
      <span><strong>${people}</strong> ${people === 1 ? "pessoa entrou" : "pessoas entraram"}</span>
      <span><strong>${visits.length}</strong> ${visits.length === 1 ? "acesso" : "acessos"}</span>
    </div>
    <h4>Histórico</h4>
    <div class="share-history">
      ${visits.length
        ? visits.slice().reverse().map((visit) => `
          <div class="share-history-row">
            <span class="share-history-action ${visit.action === "edit" ? "is-edit" : ""}">${visit.action === "edit" ? "Editou" : "Visualizou"}</span>
            <span>${escapeHtml(formatShareDate(visit.at))}</span>
          </div>`).join("")
        : '<div class="inspector-empty">Ninguém acessou ainda.</div>'}
    </div>`;
}

async function openShareDialog() {
  if (!currentWorld) return;
  renderShareDialog(null);
  shareDialog.showModal();
  const response = await fetch(`/api/worlds/${currentWorld.id}/share`);
  if (!response.ok) {
    document.getElementById("share-stats").innerHTML = '<div class="inspector-empty">Não foi possível carregar os dados do compartilhamento.</div>';
    return;
  }
  shareInfo = await response.json();
  renderShareDialog(shareInfo);
}

async function saveShare(event) {
  event.preventDefault();
  if (!currentWorld) return;
  const mode = document.querySelector('input[name="share-mode"]:checked')?.value || "view";
  const button = document.getElementById("btn-save-share");
  button.disabled = true;
  try {
    const response = await fetch(`/api/worlds/${currentWorld.id}/share`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    });
    if (response.ok) {
      shareInfo = await response.json();
      renderShareDialog(shareInfo);
      if (currentWorld && shareInfo.share) currentWorld.share = shareInfo.share;
    }
  } finally {
    button.disabled = false;
  }
}

async function copyShareLink() {
  const input = document.getElementById("share-link-input");
  if (!input.value) return;
  try {
    await navigator.clipboard.writeText(input.value);
  } catch (error) {
    input.select();
    document.execCommand("copy");
  }
  const button = document.getElementById("btn-copy-share-link");
  button.textContent = "Copiado!";
  setTimeout(() => { button.textContent = "Copiar"; }, 1500);
}

async function disableShare() {
  if (!currentWorld) return;
  const confirmed = await askUser({
    title: "Desativar compartilhamento",
    message: "O link deixará de funcionar para outras pessoas. Desativar?",
    withInput: false,
    confirmText: "Desativar",
  });
  if (!confirmed) return;
  await fetch(`/api/worlds/${currentWorld.id}/share`, { method: "DELETE" });
  if (currentWorld) delete currentWorld.share;
  renderShareDialog(null);
}

function worldBounds(padding = 48) {
  const nodeEls = Array.from(canvasContent.querySelectorAll(".world-node"));
  if (!nodeEls.length) return null;
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const nodeEl of nodeEls) {
    minX = Math.min(minX, nodeEl.offsetLeft);
    minY = Math.min(minY, nodeEl.offsetTop);
    maxX = Math.max(maxX, nodeEl.offsetLeft + nodeEl.offsetWidth);
    maxY = Math.max(maxY, nodeEl.offsetTop + nodeEl.offsetHeight);
  }
  return {
    minX: minX - padding,
    minY: minY - padding,
    width: Math.max(1, maxX - minX + padding * 2),
    height: Math.max(1, maxY - minY + padding * 2),
  };
}

function collectStyleText() {
  const chunks = [];
  for (const sheet of Array.from(document.styleSheets)) {
    let rules = null;
    try {
      rules = sheet.cssRules;
    } catch (error) {
      continue;
    }
    for (const rule of Array.from(rules || [])) chunks.push(rule.cssText);
  }
  return chunks.join("\n");
}

function loadImage(src) {
  return new Promise((resolve, reject) => {
    const image = new Image();
    image.onload = () => resolve(image);
    image.onerror = () => reject(new Error("não foi possível gerar a imagem"));
    image.src = src;
  });
}

function fetchAsDataUrl(url) {
  return fetch(url)
    .then((response) => {
      if (!response.ok) throw new Error("falha ao carregar imagem");
      return response.blob();
    })
    .then((blob) => new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(blob);
    }));
}

async function inlineImages(root) {
  const cache = new Map();
  await Promise.all(Array.from(root.querySelectorAll("img")).map(async (img) => {
    const src = img.getAttribute("src") || "";
    if (!src || src.startsWith("data:")) return;
    try {
      if (!cache.has(src)) cache.set(src, fetchAsDataUrl(src));
      img.setAttribute("src", await cache.get(src));
    } catch (error) {
      img.remove();
    }
  }));
}

async function renderWorldImageBlob() {
  if (!currentWorld) return null;
  const bounds = worldBounds();
  if (!bounds) {
    await askUser({ title: "Nada para exportar", message: "Adicione cards ao mundo antes de exportar.", withInput: false, confirmText: "OK" });
    return null;
  }

  const wrapper = document.createElement("div");
  wrapper.className = "export-stage";
  const bodyStyle = getComputedStyle(document.body);
  Object.assign(wrapper.style, {
    position: "relative",
    width: `${bounds.width}px`,
    height: `${bounds.height}px`,
    overflow: "hidden",
    color: bodyStyle.color,
    fontFamily: bodyStyle.fontFamily,
    backgroundColor: "#0b0d12",
    backgroundImage: "radial-gradient(circle, #30384a 1px, transparent 1px)",
    backgroundSize: `${CANVAS_DOT_SIZE}px ${CANVAS_DOT_SIZE}px`,
  });

  const wiresSvg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  wiresSvg.setAttribute("width", String(bounds.width));
  wiresSvg.setAttribute("height", String(bounds.height));
  wiresSvg.setAttribute("viewBox", `0 0 ${bounds.width} ${bounds.height}`);
  wiresSvg.style.position = "absolute";
  wiresSvg.style.inset = "0";
  wiresSvg.style.zIndex = "1";
  const wiresGroup = document.createElementNS("http://www.w3.org/2000/svg", "g");
  wiresGroup.setAttribute("transform", `translate(${-bounds.minX}, ${-bounds.minY})`);
  worldWires.querySelectorAll("path").forEach((path) => {
    const clone = path.cloneNode(true);
    clone.style.stroke = path.style.stroke || getComputedStyle(path).stroke;
    clone.style.pointerEvents = "none";
    wiresGroup.appendChild(clone);
  });
  wiresSvg.appendChild(wiresGroup);
  wrapper.appendChild(wiresSvg);

  for (const nodeEl of Array.from(canvasContent.querySelectorAll(".world-node"))) {
    const clone = nodeEl.cloneNode(true);
    clone.classList.remove("selected", "linking", "connection-target", "is-connecting");
    clone.style.left = `${nodeEl.offsetLeft - bounds.minX}px`;
    clone.style.top = `${nodeEl.offsetTop - bounds.minY}px`;
    clone.style.zIndex = "2";
    clone.querySelectorAll(".node-resize").forEach((handle) => handle.remove());
    wrapper.appendChild(clone);
  }
  wrapper.querySelectorAll("[contenteditable]").forEach((el) => el.setAttribute("contenteditable", "false"));
  await inlineImages(wrapper);

  const style = document.createElement("style");
  style.textContent = `${collectStyleText()}
    .world-node { cursor: default !important; }
    .world-node-name.editable { overflow: visible !important; }
    .node-resize { display: none !important; }`;
  wrapper.appendChild(style);

  const xml = new XMLSerializer().serializeToString(wrapper);
  const svgMarkup = `<svg xmlns="http://www.w3.org/2000/svg" width="${bounds.width}" height="${bounds.height}"><foreignObject width="100%" height="100%">${xml}</foreignObject></svg>`;
  const image = await loadImage(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(svgMarkup)}`);

  const scale = Math.min(2, Math.max(0.5, 8192 / Math.max(bounds.width, bounds.height)));
  const exportCanvas = document.createElement("canvas");
  exportCanvas.width = Math.round(bounds.width * scale);
  exportCanvas.height = Math.round(bounds.height * scale);
  const context = exportCanvas.getContext("2d");
  context.fillStyle = "#0b0d12";
  context.fillRect(0, 0, exportCanvas.width, exportCanvas.height);
  context.scale(scale, scale);
  context.drawImage(image, 0, 0, bounds.width, bounds.height);
  return new Promise((resolve) => exportCanvas.toBlob(resolve, "image/jpeg", 0.92));
}

function worldFileName() {
  const base = String(currentWorld?.name || "mini-mundo").trim().toLowerCase();
  return base
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "") || "mini-mundo";
}

async function exportWorldJpg() {
  const blob = await renderWorldImageBlob();
  if (!blob) return;
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = `${worldFileName()}.jpg`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 5000);
}

async function exportWorldPdf() {
  const blob = await renderWorldImageBlob();
  if (!blob) return;
  const url = URL.createObjectURL(blob);
  const printWindow = window.open("", "_blank");
  if (!printWindow) {
    URL.revokeObjectURL(url);
    return;
  }
  const title = currentWorld?.name || "Mini Mundo";
  printWindow.document.write(`<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
    <style>
      @page { size: A4 landscape; margin: 10mm; }
      html, body { margin: 0; height: 100%; }
      body { display: grid; place-items: center; background: #0b0d12; }
      img { max-width: 100%; max-height: 100vh; object-fit: contain; }
    </style></head>
    <body><img src="${url}" alt="${escapeAttribute(title)}"></body></html>`);
  printWindow.document.close();
  const image = printWindow.document.querySelector("img");
  const triggerPrint = () => {
    printWindow.focus();
    printWindow.print();
  };
  if (image?.complete) {
    triggerPrint();
  } else if (image) {
    image.addEventListener("load", triggerPrint, { once: true });
  }
  setTimeout(() => URL.revokeObjectURL(url), 60000);
}

async function runExport(button, task) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = "Exportando…";
  try {
    await task();
  } catch (error) {
    await askUser({ title: "Não foi possível exportar", message: "Tente novamente.", withInput: false, confirmText: "OK" });
  } finally {
    button.disabled = false;
    button.textContent = original;
  }
}

inspectorResizer.addEventListener("pointerdown", startInspectorResize);
inspectorResizer.addEventListener("dblclick", () => {
  setInspectorWidth(DEFAULT_INSPECTOR_WIDTH);
  if (currentWorld) drawWorldWires();
});
worldInspector.addEventListener("click", (event) => {
  const swatch = event.target.closest(".palette-swatch");
  if (!swatch) return;
  const paletteEl = swatch.closest(".color-palette");
  const input = paletteEl ? document.getElementById(paletteEl.dataset.paletteTarget) : null;
  if (!input) return;
  input.value = swatch.dataset.color;
  input.dispatchEvent(new Event("input", { bubbles: true }));
  input.dispatchEvent(new Event("change", { bubbles: true }));
});

document.getElementById("tab-login").addEventListener("click", () => setAuthMode("login"));
document.getElementById("tab-signup").addEventListener("click", () => setAuthMode("signup"));
authForm.addEventListener("submit", submitAuth);
document.getElementById("btn-logout").addEventListener("click", logout);
document.getElementById("btn-close-file").addEventListener("click", () => fileDialog.close());
buttonDownloadFile.addEventListener("click", downloadActiveFile);
document.getElementById("btn-image-zoom-out").addEventListener("click", () => setImageZoom(imageZoom - 0.25));
document.getElementById("btn-image-zoom-in").addEventListener("click", () => setImageZoom(imageZoom + 0.25));
document.getElementById("tab-worlds").addEventListener("click", () => showView("worlds"));
document.getElementById("tab-library").addEventListener("click", () => showView("library"));
document.getElementById("btn-new-world").addEventListener("click", () => openWorldDialog());
document.getElementById("btn-edit-world").addEventListener("click", () => {
  if (currentWorld) openWorldDialog(currentWorld);
});
document.getElementById("btn-world-icon-image").addEventListener("click", () => document.getElementById("world-icon-file").click());
document.getElementById("world-icon-file").addEventListener("change", async (event) => {
  const file = event.target.files?.[0];
  event.target.value = "";
  if (!file) return;
  try {
    worldIconImage = await iconFromImageFile(file);
    updateWorldIconPreview();
  } catch (error) {
    worldIconImage = null;
    updateWorldIconPreview();
  }
});
document.getElementById("world-icon").addEventListener("input", () => {
  worldIconImage = null;
  updateWorldIconPreview();
});
document.getElementById("btn-cancel-world").addEventListener("click", () => {
  worldDialog.close();
  resetWorldIcon();
  editingWorldId = null;
});
document.getElementById("world-form").addEventListener("submit", submitWorld);
document.getElementById("btn-toggle-trash").addEventListener("click", toggleTrash);
document.getElementById("btn-history-world").addEventListener("click", openHistoryDialog);
document.getElementById("btn-close-history").addEventListener("click", () => historyDialog.close());
document.getElementById("btn-share-world").addEventListener("click", openShareDialog);
document.getElementById("share-form").addEventListener("submit", saveShare);
document.getElementById("btn-copy-share-link").addEventListener("click", copyShareLink);
document.getElementById("btn-disable-share").addEventListener("click", disableShare);
document.getElementById("btn-close-share").addEventListener("click", () => shareDialog.close());
document.getElementById("btn-export-jpg").addEventListener("click", (event) => runExport(event.currentTarget, exportWorldJpg));
document.getElementById("btn-export-pdf").addEventListener("click", (event) => runExport(event.currentTarget, exportWorldPdf));
buttonZoomIn.addEventListener("click", () => setCanvasZoom(canvasZoom + CANVAS_ZOOM_STEP));
buttonZoomOut.addEventListener("click", () => setCanvasZoom(canvasZoom - CANVAS_ZOOM_STEP));
document.querySelectorAll("[data-task-filter]").forEach((button) => {
  button.addEventListener("click", () => {
    listFilter = button.dataset.taskFilter;
    if (selectedNodeId && currentWorld) {
      const selected = currentWorld.nodes.find((node) => node.id === selectedNodeId);
      if (selected && !listMatchesFilter(selected)) {
        selectedNodeId = null;
        selectedNodeIds = new Set();
      }
    }
    if (currentWorld) renderWorldCanvas();
  });
});
document.getElementById("btn-add-note").addEventListener("click", addNoteFromPrompt);
document.getElementById("btn-add-list").addEventListener("click", addListFromPrompt);
document.getElementById("btn-shortcuts").addEventListener("click", () => document.getElementById("shortcuts-dialog").showModal());
document.getElementById("btn-add-image").addEventListener("click", () => worldImagePicker.click());
worldImagePicker.addEventListener("change", () => {
  const files = Array.from(worldImagePicker.files || []);
  worldImagePicker.value = "";
  if (files.length) uploadFilesToWorld(files);
});
document.addEventListener("paste", handleCanvasPaste);
window.addEventListener("resize", () => currentWorld && drawWorldWires());
worldCanvas.addEventListener("pointerdown", startCanvasPan);
worldCanvas.addEventListener("pointermove", moveCanvasPan);
worldCanvas.addEventListener("pointerup", endCanvasPan);
worldCanvas.addEventListener("pointercancel", endCanvasPan);
worldCanvas.addEventListener("lostpointercapture", endCanvasPan);
worldCanvas.addEventListener("click", handleCanvasClick);
document.addEventListener("keydown", (event) => {
  if (event.code !== "Space" || event.repeat) return;
  if (!currentWorld || worldDetail.classList.contains("hidden")) return;
  if (document.querySelector("dialog[open]")) return;
  if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
  spacePanHeld = true;
  worldCanvas.classList.add("is-space-pan");
  event.preventDefault();
});
document.addEventListener("keyup", (event) => {
  if (event.code !== "Space") return;
  spacePanHeld = false;
  worldCanvas.classList.remove("is-space-pan");
});
window.addEventListener("blur", () => {
  spacePanHeld = false;
  worldCanvas.classList.remove("is-space-pan");
});
canvasContent.addEventListener("dblclick", (event) => {
  const nodeEl = event.target.closest(".world-node");
  if (!nodeEl || !currentWorld) return;
  const node = currentWorld.nodes.find((item) => item.id === nodeEl.dataset.id);
  if (!node) return;
  if (node.type === "file") {
    openNodeFile(node);
  } else if (node.type === "web" && nodeWebUrl(node)) {
    window.open(nodeWebUrl(node), "_blank", "noopener");
  } else if (node.type === "note") {
    const freshEl = canvasContent.querySelector(`[data-id="${CSS.escape(node.id)}"]`);
    const nameEl = freshEl?.querySelector(".world-node-name");
    if (nameEl) beginEditNodeName(node, nameEl);
  }
});
worldCanvas.addEventListener("auxclick", (event) => {
  if (event.button === 1) event.preventDefault();
});
worldCanvas.addEventListener("wheel", handleCanvasWheel, { passive: false });
worldCanvas.addEventListener("dragover", handleCanvasDragOver);
worldCanvas.addEventListener("dragleave", handleCanvasDragLeave);
worldCanvas.addEventListener("drop", handleCanvasDrop);

window.AppShortcuts = {
  isDetailVisible: () => !worldDetail.classList.contains("hidden"),
  isWorldsVisible: () => !worldsView.classList.contains("hidden"),
  isCardInteractionActive: () => cardInteractionActive,
  saveCurrentWorld: () => currentWorld && saveCurrentWorld(),
  hasSelectionState: () => Boolean(connectionMode || linkingFrom || selectedNodeId || selectedNodeIds.size || selectedLinkKey),
  clearSelection: () => {
    connectionMode = false;
    linkingFrom = null;
    selectedNodeId = null;
    selectedNodeIds = new Set();
    selectedLinkKey = null;
    renderWorldCanvas();
  },
  selectAllNodes: () => {
    if (!currentWorld) return;
    selectedNodeIds = new Set(currentWorld.nodes.map((node) => node.id));
    selectedNodeId = selectedNodeIds.values().next().value ?? null;
    selectedLinkKey = null;
    renderWorldCanvas();
  },
  openShortcutsDialog: () => document.getElementById("shortcuts-dialog").showModal(),
  showView: (view) => showView(view),
  addNoteFromPrompt: () => addNoteFromPrompt(),
  addListFromPrompt: () => addListFromPrompt(),
  openImagePicker: () => worldImagePicker.click(),
  selectedNodeId: () => selectedNodeId,
  selectedNode: () => currentWorld?.nodes.find((item) => item.id === selectedNodeId) || null,
  startConnectionAt: (id) => startConnectionAt(id),
  removeSelected: () => removeSelected(),
  openNodeFile: (node) => openNodeFile(node),
  zoomBy: (direction) => setCanvasZoom(canvasZoom + direction * CANVAS_ZOOM_STEP),
  resetZoom: () => setCanvasZoom(1),
  nudgeSelectedNode: (dx, dy) => nudgeSelectedNode(dx, dy),
  copySelectedNodes: (options) => copySelectedNodes(options),
  pasteNodes: () => pasteNodes(),
  openWorldDialog: () => openWorldDialog(),
};

setCanvasZoom(canvasZoom);
restoreInspectorWidth();
if (window.AUTHENTICATED) {
  renderLibrary();
  loadWorlds();
  loadLibraries();
  loadSections();
}