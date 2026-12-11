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
const buttonDownloadFile = document.getElementById("btn-download-file");
const promptDialog = document.getElementById("prompt-dialog");
const promptForm = document.getElementById("prompt-form");
const promptInput = document.getElementById("prompt-input");
const buttonPromptCancel = document.getElementById("btn-prompt-cancel");
const buttonPromptConfirm = document.getElementById("btn-prompt-confirm");
const IMAGE_PATTERN = /\.(png|jpe?g|gif|webp|svg|bmp|ico|avif|tiff?)$/i;
const MIN_NODE_WIDTH = 120;
const MAX_NODE_WIDTH = 640;
const MIN_NODE_HEIGHT = 80;
const MAX_NODE_HEIGHT = 640;
const NODE_WIDTH_STEP = 60;
const NODE_WIDTH_WHEEL_STEP = 30;
const CANVAS_DOT_SIZE = 24;
let imageZoom = 1;

let authMode = "login";
let activeFile = null;
let worldIconImage = null;

let worlds = [];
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
const DEFAULT_LINK_COLOR = "#657087";
const DEFAULT_NODE_COLOR = "#171d2a";
const MIN_CANVAS_ZOOM = 0.5;
const MAX_CANVAS_ZOOM = 2;
const CANVAS_ZOOM_STEP = 0.1;
const DEFAULT_INSPECTOR_WIDTH = 280;
const MIN_INSPECTOR_WIDTH = 220;
const MAX_INSPECTOR_WIDTH = 720;
const INSPECTOR_WIDTH_STORAGE = "mundinhos.inspectorWidth";

function linkKey(aId, bId) {
  return [aId, bId].sort().join("|");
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
}

function startCanvasPan(event) {
  if (event.target.closest(".canvas-zoom-controls, .canvas-footer")) return;
  const onNode = event.target.closest(".world-node");
  const onWire = event.target.closest(".world-wires path");
  if (event.button !== 1 && (event.button !== 0 || onNode || onWire)) return;
  event.preventDefault();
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
  if (!activeCanvasPan || event.pointerId !== activeCanvasPan.pointerId) return;
  const deltaX = event.clientX - activeCanvasPan.startX;
  const deltaY = event.clientY - activeCanvasPan.startY;
  if (Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3) canvasPanMoved = true;
  canvasPanX = activeCanvasPan.originX + deltaX;
  canvasPanY = activeCanvasPan.originY + deltaY;
  updateCanvasTransform();
}

function endCanvasPan(event) {
  if (!activeCanvasPan || event.pointerId !== activeCanvasPan.pointerId) return;
  activeCanvasPan = null;
  worldCanvas.classList.remove("is-panning");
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

function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = String(value ?? "");
  return span.innerHTML;
}

const MARKDOWN_INLINE_TAGS = "b|strong|i|em|u|s|del|code|mark|small|sub|sup|br";
const MARKDOWN_BLOCK_TAGS = "p|h1|h2|h3|h4|h5|h6|ul|ol|li|blockquote|pre|hr|span|div|a";
const ALLOWED_HTML_TAGS = new RegExp(`^(?:${MARKDOWN_INLINE_TAGS}|${MARKDOWN_BLOCK_TAGS})$`, "i");
const BLOCK_TAG_PATTERN = /<(?:p|h[1-6]|ul|ol|li|blockquote|pre|hr|span|div)\b[^>]*>/i;
const HTML_TOKEN_PATTERN = /(<\/?[a-z][^>]*>)/gi;

function escapeAttribute(value) {
  return escapeHtml(value).replace(/"/g, "&quot;").replace(/'/g, "&#39;");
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

function sanitizeHtmlTag(match) {
  const nameMatch = match.match(/^<\/?\s*([a-z0-9]+)/i);
  if (!nameMatch) return "";
  const tag = nameMatch[1].toLowerCase();
  if (!ALLOWED_HTML_TAGS.test(tag)) return "";
  if (/^<\//.test(match)) return `</${tag}>`;
  if (tag === "br" || tag === "hr") return `<${tag}>`;
  if (tag === "a") {
    const hrefMatch = match.match(/href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const href = hrefMatch ? (hrefMatch[1] ?? hrefMatch[2] ?? hrefMatch[3] ?? "") : "";
    if (/^https?:\/\//i.test(href)) {
      return `<a href="${escapeAttribute(href)}" target="_blank" rel="noopener noreferrer">`;
    }
    return "<a>";
  }
  return `<${tag}>`;
}

function markdownText(source) {
  let text = escapeHtml(source);
  text = text.replace(/`([^`]+)`/g, "<code>$1</code>");
  text = text.replace(/\*\*([^*]+)\*\*/g, "<strong>$1</strong>");
  text = text.replace(/__([^_]+)__/g, "<strong>$1</strong>");
  text = text.replace(/~~([^~]+)~~/g, "<del>$1</del>");
  text = text.replace(/(^|[^*])\*([^*\s][^*]*)\*/g, "$1<em>$2</em>");
  text = text.replace(/(^|[^_])_([^_\s][^_]*)_/g, "$1<em>$2</em>");
  text = text.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)"]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
  return text;
}

function inlineMarkdown(source) {
  return String(source)
    .split(HTML_TOKEN_PATTERN)
    .map((part) => (/^<\/?[a-z][^>]*>$/i.test(part) ? sanitizeHtmlTag(part) : markdownText(part)))
    .join("");
}

function renderMarkdown(source) {
  const text = String(source || "");
  if (!text.trim()) return "";
  const lines = text.split(/\r?\n/);
  const out = [];
  let inList = false;
  const closeList = () => {
    if (inList) {
      out.push("</ul>");
      inList = false;
    }
  };
  for (const line of lines) {
    const heading = line.match(/^(#{1,3})\s+(.*)$/);
    const bullet = line.match(/^\s*[-*+]\s+(.*)$/);
    if (heading) {
      closeList();
      const level = Math.min(5, heading[1].length + 2);
      out.push(`<h${level}>${inlineMarkdown(heading[2])}</h${level}>`);
    } else if (bullet) {
      if (!inList) {
        out.push("<ul>");
        inList = true;
      }
      out.push(`<li>${inlineMarkdown(bullet[1])}</li>`);
    } else if (!line.trim()) {
      closeList();
    } else if (BLOCK_TAG_PATTERN.test(line)) {
      closeList();
      out.push(inlineMarkdown(line));
    } else {
      closeList();
      out.push(`<p>${inlineMarkdown(line)}</p>`);
    }
  }
  closeList();
  return out.join("");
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
      <button class="world-card" type="button" data-world-id="${escapeHtml(world.id)}">
        <span class="world-icon">${isImageIcon(world.icon) ? `<img src="${escapeAttribute(world.icon)}" alt="">` : escapeHtml(world.icon || "🌍")}</span>
        <h3>${escapeHtml(world.name)}</h3>
        <p>${escapeHtml(world.description || "Sem descrição")}</p>
        <footer><span>${nodes} pontos</span><span>${links} conexões</span></footer>
      </button>`;
  }).join("");

  worldGrid.querySelectorAll(".world-card").forEach((card) => {
    card.addEventListener("click", () => openWorld(card.dataset.worldId));
  });
}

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
          : `<span>${/\.pdf$/i.test(file.name || relative) ? "📕" : "📄"}</span>`;
        return `
        <div class="library-item-row">
          <button class="library-item" type="button" data-library-id="${escapeHtml(library.id)}" data-file-index="${index}">
            ${icon}<span>${escapeHtml(relative)}</span>
          </button>
          <div class="library-worlds">
            ${linkedWorlds.map((world) => `<span class="library-world-chip">${worldIconInline(world.icon)} ${escapeHtml(world.name)}</span>`).join("") || '<span class="library-world-empty">Sem mundo vinculado</span>'}
          </div>
        </div>`;
      }).join("")}
    </div>`;

  libraryGrid.querySelectorAll("[data-file-index]").forEach((button) => {
    button.addEventListener("click", () => openLibraryFile(button.dataset.libraryId, Number(button.dataset.fileIndex)));
  });
}

async function loadLibraries() {
  const response = await fetch("/api/libraries");
  if (!response.ok) return;
  window.LIBRARIES = await response.json();
  renderLibrary();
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
  if (event.target instanceof Element && event.target.closest("input, textarea, select, [contenteditable='true']")) return;
  const files = clipboardImageFiles(event);
  if (files.length) {
    event.preventDefault();
    uploadFilesToWorld(files);
    return;
  }
  const text = String(event.clipboardData?.getData("text/plain") || "").trim();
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
  if (IMAGE_PATTERN.test(file.name || file.relative || "")) {
    body.textContent = "";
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
  if (/\.pdf$/i.test(file.name || file.relative || "")) {
    body.textContent = "";
    const frame = document.createElement("iframe");
    frame.src = url;
    frame.title = file.name;
    frame.className = "file-pdf-frame";
    body.appendChild(frame);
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

async function createWorld(event) {
  event.preventDefault();
  const name = document.getElementById("world-name").value.trim();
  if (!name) return;
  const response = await fetch("/api/worlds", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      name,
      icon: worldIconImage || document.getElementById("world-icon").value.trim() || "🌍",
      description: document.getElementById("world-description").value.trim(),
      nodes: [],
      links: [],
      notes: [],
      folders: [],
    }),
  });
  if (!response.ok) return;
  const world = await response.json();
  worlds.push(world);
  renderWorldCards();
  worldDialog.close();
  document.getElementById("world-form").reset();
  resetWorldIcon();
  openWorld(world.id);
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
  renderWorldCanvas();
}

function beginEditNodeName(node, element) {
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
  return Math.min(MAX_NODE_WIDTH, Math.max(MIN_NODE_WIDTH, width));
}

function clampNodeHeight(value) {
  if (value === undefined || value === null || value === "") return null;
  const height = Number(value) || MIN_NODE_HEIGHT;
  return Math.min(MAX_NODE_HEIGHT, Math.max(MIN_NODE_HEIGHT, height));
}

function nodeImage(node) {
  if (node.type !== "file" || !IMAGE_PATTERN.test(node.name || "")) return null;
  const library = (window.LIBRARIES || []).find((item) => item.id === node.libraryId);
  const file = (library?.files || []).find((item) => (item.relative || item.name) === node.name);
  return file ? fileUrl(library.id, file) : null;
}

function defaultNodeWidth(node) {
  return nodeImage(node) ? 320 : 150;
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
    const el = document.createElement("div");
    el.className = "world-node";
    el.dataset.id = node.id;
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
    const imageUrl = nodeImage(node);
    el.style.width = `${nodeWidth(node)}px`;
    const nodeHeight = clampNodeHeight(node.height);
    if (nodeHeight) el.style.height = `${nodeHeight}px`;
    el.classList.toggle("selected", selectedNodeIds.has(node.id));
    el.classList.toggle("linking", node.id === linkingFrom);
    el.classList.toggle("connection-target", connectionMode && node.id !== linkingFrom);
    el.classList.toggle("is-connecting", connectionMode);
    el.classList.toggle("has-image", Boolean(imageUrl));
    el.classList.toggle("is-list", node.type === "list");
    if (!imageUrl) {
      el.style.backgroundColor = /^#[0-9a-f]{6}$/i.test(node.color || "") ? node.color : DEFAULT_NODE_COLOR;
    }
    const visual = imageUrl
      ? `<img class="world-node-image" src="${escapeHtml(imageUrl)}" alt="${escapeHtml(node.name)}" draggable="false">`
      : "";
    el.innerHTML = imageUrl
      ? `${visual}<span class="node-resize" title="Arrastar para redimensionar" aria-hidden="true"></span>`
      : `
        <span class="world-node-name${node.type === "note" ? " editable" : ""}">${node.type === "note" ? renderMarkdown(node.name) : escapeHtml(node.name)}</span>
        ${node.type === "list" ? renderListItems(node) : ""}
        <span class="node-resize" title="Arrastar para redimensionar" aria-hidden="true"></span>`;
    if (imageUrl && nodeHeight) {
      el.querySelector(".world-node-image").style.height = "100%";
    }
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
  if (node.type === "file") {
    if (IMAGE_PATTERN.test(node.name || "")) return "🖼️";
    if (/\.pdf$/i.test(node.name || "")) return "📕";
    return "📄";
  }
  if (node.type === "list") return "☑️";
  return "📝";
}

function nodeTypeLabel(node) {
  if (node.type === "folder") return "Pasta";
  if (node.type === "file") return "Arquivo";
  if (node.type === "list") return "Lista";
  return "Nota";
}

function listProgress(node) {
  const items = Array.isArray(node.items) ? node.items : [];
  if (!items.length) return "";
  const done = items.filter((item) => item.done).length;
  return `<small class="world-node-progress">${done}/${items.length} concluído(s)</small>`;
}

function renderListItems(node) {
  const items = Array.isArray(node.items) ? node.items : [];
  if (!items.length) return '<div class="node-list-empty">Lista vazia</div>';
  return `<ul class="node-list">
    ${items.map((item, index) => `
      <li class="node-list-item${item.done ? " is-done" : ""}">
        <input type="checkbox" data-node-list-toggle="${index}" ${item.done ? "checked" : ""}>
        <span>${inlineMarkdown(item.text)}</span>
      </li>`).join("")}
  </ul>`;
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
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`);
    const key = linkKey(aId, bId);
    path.style.stroke = /^#[0-9a-f]{6}$/i.test(link[2] || "") ? link[2] : DEFAULT_LINK_COLOR;
    if (key === selectedLinkKey) path.classList.add("wire-selected");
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
      worldInspector.innerHTML = `
        <span class="world-node-type">Conexão</span>
        <h3>${escapeHtml(a?.name || "Ponto")} ↔ ${escapeHtml(b?.name || "Ponto")}</h3>
        <label class="color-control" for="link-color">Cor da linha
          <input id="link-color" type="color" value="${/^#[0-9a-f]{6}$/i.test(link[2] || "") ? link[2] : DEFAULT_LINK_COLOR}">
        </label>
        <p>Clique em outra linha para alterar a cor dela.</p>
        <button class="btn btn-danger" id="btn-remove-link" type="button">Remover conexão</button>`;
      document.getElementById("link-color").addEventListener("input", (event) => {
        link[2] = event.target.value;
        drawWorldWires();
      });
      document.getElementById("link-color").addEventListener("change", saveCurrentWorld);
      document.getElementById("btn-remove-link").addEventListener("click", removeSelected);
      return;
    }
    selectedLinkKey = null;
  }

  if (connectionMode) {
    worldInspector.innerHTML = `<div class="inspector-empty">${linkingFrom ? "Ponto inicial selecionado. Clique em outro ponto para concluir a conexão." : "Clique em dois pontos para conectá-los."}</div>`;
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
  worldInspector.innerHTML = `
    <h3 contenteditable="true" id="inspector-name">${escapeHtml(node.name)}</h3>
    ${isImage ? "" : `<label class="color-control" for="node-color">Fundo do card
      <input id="node-color" type="color" value="${/^#[0-9a-f]{6}$/i.test(node.color || "") ? node.color : DEFAULT_NODE_COLOR}">
    </label>`}
    ${node.library ? `<p>Biblioteca: ${escapeHtml(node.library)}</p>` : ""}
    ${node.type === "file" ? `<button class="btn" id="btn-open-node-file" type="button">Abrir arquivo</button>` : ""}
    <h4>Tamanho</h4>
    <div class="node-size-controls">
      <button class="btn btn-small" id="btn-node-smaller" type="button" aria-label="Diminuir card">−</button>
      <span id="node-size-level">${nodeWidth(node)}px</span>
      <button class="btn btn-small" id="btn-node-bigger" type="button" aria-label="Aumentar card">+</button>
    </div>
    ${node.type === "list" ? `
      <h4>Itens da lista</h4>
      <div class="list-items">
        ${listItems.map((item, index) => `
          <div class="list-item-row">
            <label class="list-item-check">
              <input type="checkbox" data-list-toggle="${index}" ${item.done ? "checked" : ""}>
              <span class="${item.done ? "is-done" : ""}">${escapeHtml(item.text)}</span>
            </label>
            <button class="btn btn-ghost btn-small" type="button" data-list-remove="${index}" aria-label="Remover item">✕</button>
          </div>`).join("") || '<div class="inspector-empty">Nenhum item</div>'}
      </div>
      <form class="list-add-form" id="list-add-form">
        <input type="text" id="list-new-item" placeholder="Novo item" maxlength="120" required>
        <button class="btn btn-primary btn-small" type="submit">Adicionar</button>
      </form>` : ""}
    <h4>Conexões (${connections.length})</h4>
    ${connections.map((item) => `<div class="inspector-row">${nodeIcon(item)} ${escapeHtml(item.name)}</div>`).join("") || '<div class="inspector-empty">Sem conexões</div>'}
    <div class="inspector-actions">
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
    nodeColorInput.addEventListener("change", saveCurrentWorld);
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
    worldInspector.querySelectorAll("[data-list-remove]").forEach((button) => {
      button.addEventListener("click", () => {
        node.items.splice(Number(button.dataset.listRemove), 1);
        saveCurrentWorld();
        renderWorldCanvas();
      });
    });
    document.getElementById("list-add-form").addEventListener("submit", (event) => {
      event.preventDefault();
      const input = document.getElementById("list-new-item");
      const text = input.value.trim();
      if (!text) return;
      node.items.push({ text, done: false });
      saveCurrentWorld();
      renderWorldCanvas();
    });
  }
  const openNodeFileButton = document.getElementById("btn-open-node-file");
  if (openNodeFileButton) {
    openNodeFileButton.addEventListener("click", () => openNodeFile(node));
  }
  document.getElementById("btn-connect-node").addEventListener("click", () => startConnectionAt(node.id));
  const smallerButton = document.getElementById("btn-node-smaller");
  if (smallerButton) smallerButton.addEventListener("click", () => resizeNode(node, -NODE_WIDTH_STEP));
  const biggerButton = document.getElementById("btn-node-bigger");
  if (biggerButton) biggerButton.addEventListener("click", () => resizeNode(node, NODE_WIDTH_STEP));
  document.getElementById("btn-remove-node").addEventListener("click", removeSelected);
}

function startDrag(event) {
  if (event.button !== 0 || connectionMode) return;
  const el = event.currentTarget;
  const id = el.dataset.id;
  const node = currentWorld.nodes.find((item) => item.id === id);
  if (!node) return;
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
    if (moved) {
      nodeDragMoved = true;
      setTimeout(() => { nodeDragMoved = false; }, 0);
      saveCurrentWorld();
    }
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
}

function startNodeResize(event, node, el) {
  if (event.button !== 0) return;
  event.preventDefault();
  event.stopPropagation();
  const startX = event.clientX;
  const startY = event.clientY;
  const startWidth = nodeWidth(node);
  const startHeight = clampNodeHeight(node.height) || el.offsetHeight;
  el.setPointerCapture(event.pointerId);
  const move = (moveEvent) => {
    node.width = clampNodeWidth(startWidth + (moveEvent.clientX - startX) / canvasZoom);
    node.height = clampNodeHeight(startHeight + (moveEvent.clientY - startY) / canvasZoom);
    el.style.width = `${node.width}px`;
    el.style.height = `${node.height}px`;
    const image = el.querySelector(".world-node-image");
    if (image) image.style.height = "100%";
    drawWorldWires();
  };
  const up = () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    saveCurrentWorld();
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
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

async function deleteCurrentWorld() {
  const confirmed = await askUser({
    title: "Excluir mundo",
    message: `Excluir o mundo “${currentWorld.name}”?`,
    withInput: false,
    confirmText: "Excluir",
  });
  if (!confirmed) return;
  await fetch(`/api/worlds/${currentWorld.id}`, { method: "DELETE" });
  worlds = worlds.filter((world) => world.id !== currentWorld.id);
  currentWorld = null;
  renderWorldCards();
  showView("worlds");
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

inspectorResizer.addEventListener("pointerdown", startInspectorResize);
inspectorResizer.addEventListener("dblclick", () => {
  setInspectorWidth(DEFAULT_INSPECTOR_WIDTH);
  if (currentWorld) drawWorldWires();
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
document.getElementById("btn-new-world").addEventListener("click", () => {
  resetWorldIcon();
  worldDialog.showModal();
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
});
document.getElementById("world-form").addEventListener("submit", createWorld);
document.getElementById("btn-delete-world").addEventListener("click", deleteCurrentWorld);
buttonZoomIn.addEventListener("click", () => setCanvasZoom(canvasZoom + CANVAS_ZOOM_STEP));
buttonZoomOut.addEventListener("click", () => setCanvasZoom(canvasZoom - CANVAS_ZOOM_STEP));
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
canvasContent.addEventListener("dblclick", (event) => {
  const nodeEl = event.target.closest(".world-node");
  if (!nodeEl || !currentWorld) return;
  const node = currentWorld.nodes.find((item) => item.id === nodeEl.dataset.id);
  if (!node) return;
  if (node.type === "file") {
    openNodeFile(node);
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
  openWorldDialog: () => worldDialog.showModal(),
};

setCanvasZoom(canvasZoom);
restoreInspectorWidth();
if (window.AUTHENTICATED) {
  renderLibrary();
  loadWorlds();
  loadLibraries();
}