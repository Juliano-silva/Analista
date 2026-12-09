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
const worldDialog = document.getElementById("world-dialog");
const folderDialog = document.getElementById("folder-dialog");
const libraryFileInput = document.getElementById("library-file-picker");
const buttonAddFiles = document.getElementById("btn-upload-files");
const buttonSelectLibraryFiles = document.getElementById("btn-select-library-files");
const authView = document.getElementById("auth-view");
const authForm = document.getElementById("auth-form");
const authStatus = document.getElementById("auth-status");
const authSubmit = document.getElementById("auth-submit");
const fileDialog = document.getElementById("file-dialog");

let authMode = "login";

let worlds = [];
let currentWorld = null;
let selectedNodeId = null;
let selectedLinkKey = null;
let linkingFrom = null;
let connectionMode = false;
let linkingFile = null;
let canvasZoom = 1;
let canvasPanX = 0;
let canvasPanY = 0;
let activeCanvasPan = null;
const DEFAULT_LINK_COLOR = "#657087";
const DEFAULT_NODE_COLOR = "#171d2a";
const MIN_CANVAS_ZOOM = 0.5;
const MAX_CANVAS_ZOOM = 2;
const CANVAS_ZOOM_STEP = 0.1;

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
}

function startCanvasPan(event) {
  if (event.button !== 1 || event.target.closest(".canvas-zoom-controls")) return;
  event.preventDefault();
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
  canvasPanX = activeCanvasPan.originX + event.clientX - activeCanvasPan.startX;
  canvasPanY = activeCanvasPan.originY + event.clientY - activeCanvasPan.startY;
  updateCanvasTransform();
}

function endCanvasPan(event) {
  if (!activeCanvasPan || event.pointerId !== activeCanvasPan.pointerId) return;
  activeCanvasPan = null;
  worldCanvas.classList.remove("is-panning");
}

function panCanvasWithWheel(event) {
  if (event.target.closest(".canvas-zoom-controls")) return;
  event.preventDefault();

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

function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = String(value ?? "");
  return span.innerHTML;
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
}

async function loadWorlds() {
  const response = await fetch("/api/worlds");
  if (response.status === 401) {
    window.location.reload();
    return;
  }
  worlds = await response.json();
  renderWorldCards();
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
        <span class="world-icon">${escapeHtml(world.icon || "🌍")}</span>
        <h3>${escapeHtml(world.name)}</h3>
        <p>${escapeHtml(world.description || "Sem descrição")}</p>
        <footer><span>${nodes} pontos</span><span>${links} conexões</span></footer>
      </button>`;
  }).join("");

  worldGrid.querySelectorAll(".world-card").forEach((card) => {
    card.addEventListener("click", () => openWorld(card.dataset.worldId));
  });
}

function renderLibrary() {
  const libraries = window.LIBRARIES || [];
  if (!libraries.length) {
    libraryGrid.innerHTML = '<div class="inspector-empty">Envie arquivos para começar.</div>';
    return;
  }

  libraryGrid.innerHTML = libraries.map((library) => {
    const links = Array.isArray(library.links) ? library.links : [];
    return `
    <section class="library-card">
      <div class="library-card-heading">
        <h3>${escapeHtml(library.name)}</h3>
        <button class="btn btn-ghost btn-small" type="button" data-delete-library="${escapeHtml(library.id)}" aria-label="Excluir biblioteca">✕</button>
      </div>
      <div class="library-items">
        ${(library.files || []).map((item, index) => {
          const relative = item.relative || item.name;
          const isLinking = linkingFile && linkingFile.libraryId === library.id && linkingFile.relative === relative;
          return `
          <div class="library-item-row">
            <button class="library-item" type="button" data-library-id="${escapeHtml(library.id)}" data-file-index="${index}">
              <span>📄</span><span>${escapeHtml(relative)}</span>
            </button>
            <button class="btn btn-ghost btn-small library-connect${isLinking ? " is-linking" : ""}" type="button" data-connect-library="${escapeHtml(library.id)}" data-connect-file="${escapeHtml(relative)}" aria-label="Conectar ${escapeHtml(relative)}">🔗</button>
          </div>`;
        }).join("") || '<div class="inspector-empty">Nenhum arquivo</div>'}
      </div>
      <div class="library-links">
        <h4>Conexões (${links.length})</h4>
        ${links.map((link, index) => `
          <div class="library-link">
            <span>${escapeHtml(link[0])} ↔ ${escapeHtml(link[1])}</span>
            <button class="btn btn-ghost btn-small" type="button" data-link-library="${escapeHtml(library.id)}" data-remove-link="${index}" aria-label="Remover conexão">✕</button>
          </div>`).join("") || '<div class="inspector-empty">Nenhuma conexão</div>'}
      </div>
    </section>`;
  }).join("");

  libraryGrid.querySelectorAll("[data-file-index]").forEach((button) => {
    button.addEventListener("click", () => openLibraryFile(button.dataset.libraryId, Number(button.dataset.fileIndex)));
  });
  libraryGrid.querySelectorAll("[data-delete-library]").forEach((button) => {
    button.addEventListener("click", () => deleteLibrary(button.dataset.deleteLibrary));
  });
  libraryGrid.querySelectorAll("[data-connect-library]").forEach((button) => {
    button.addEventListener("click", () => connectLibraryFile(button.dataset.connectLibrary, button.dataset.connectFile));
  });
  libraryGrid.querySelectorAll("[data-remove-link]").forEach((button) => {
    button.addEventListener("click", () => removeLibraryLink(button.dataset.linkLibrary, Number(button.dataset.removeLink)));
  });
}

function connectLibraryFile(libraryId, relative) {
  if (linkingFile && linkingFile.libraryId === libraryId && linkingFile.relative === relative) {
    linkingFile = null;
    setLibraryStatus("");
    renderLibrary();
    return;
  }
  if (!linkingFile || linkingFile.libraryId !== libraryId) {
    linkingFile = { libraryId, relative };
    setLibraryStatus(`Escolha outro arquivo para conectar a “${relative}”.`);
    renderLibrary();
    return;
  }
  const library = (window.LIBRARIES || []).find((item) => item.id === libraryId);
  if (!library) return;
  library.links = Array.isArray(library.links) ? library.links : [];
  const key = linkKey(linkingFile.relative, relative);
  if (!library.links.some((link) => linkKey(link[0], link[1]) === key)) {
    library.links.push([linkingFile.relative, relative]);
    saveLibrary(library);
    setLibraryStatus(`“${linkingFile.relative}” conectado a “${relative}”.`);
  } else {
    setLibraryStatus("Esses arquivos já estão conectados.", true);
  }
  linkingFile = null;
  renderLibrary();
}

function removeLibraryLink(libraryId, index) {
  const library = (window.LIBRARIES || []).find((item) => item.id === libraryId);
  if (!library || !Array.isArray(library.links)) return;
  library.links.splice(index, 1);
  saveLibrary(library);
  renderLibrary();
}

async function saveLibrary(library) {
  try {
    const response = await fetch(`/api/libraries/${encodeURIComponent(library.id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: library.name, links: library.links || [] }),
    });
    if (!response.ok) {
      setLibraryStatus("Não foi possível salvar as conexões.", true);
      return;
    }
    Object.assign(library, await response.json());
  } catch (error) {
    setLibraryStatus("Não foi possível conectar ao servidor.", true);
  }
}

function setLibraryStatus(message, isError = false) {
  const status = document.getElementById("library-status");
  status.textContent = message;
  status.classList.toggle("error", isError);
}

async function loadLibraries() {
  const response = await fetch("/api/libraries");
  if (!response.ok) return;
  window.LIBRARIES = await response.json();
  renderLibrary();
  populateLibraryOptions();
  setLibraryStatus("Selecione arquivos do computador para enviar.");
}

function relativePathOf(file) {
  return file.name;
}

async function addLibrary() {
  const nameInput = document.getElementById("library-name");
  const name = nameInput.value.trim();
  const files = Array.from(libraryFileInput.files || []);
  if (!files.length) {
    setLibraryStatus("Selecione ao menos um arquivo.", true);
    return;
  }
  if (!name) {
    setLibraryStatus("Informe um nome para a biblioteca.", true);
    return;
  }
  if ((window.LIBRARIES || []).some((library) => library.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    setLibraryStatus("Já existe uma biblioteca com esse nome.", true);
    return;
  }

  const form = new FormData();
  form.append("name", name);
  for (const file of files) {
    form.append("files", file);
    form.append("relative_paths", relativePathOf(file));
  }

  buttonAddFiles.disabled = true;
  setLibraryStatus(`Enviando ${files.length} arquivo(s)...`);
  try {
    const response = await fetch("/api/libraries/upload", { method: "POST", body: form });
    const result = await response.json();
    if (!response.ok) {
      setLibraryStatus(result.error || "Não foi possível enviar os arquivos.", true);
      return;
    }
    window.LIBRARIES.push(result);
    nameInput.value = "";
    libraryFileInput.value = "";
    renderLibrary();
    populateLibraryOptions();
    setLibraryStatus(`Biblioteca “${name}” enviada com ${result.files.length} arquivo(s).`);
  } catch (error) {
    setLibraryStatus("Não foi possível conectar ao servidor.", true);
  } finally {
    buttonAddFiles.disabled = false;
  }
}

async function deleteLibrary(id) {
  if (!confirm("Excluir esta biblioteca e todos os seus arquivos?")) return;
  const response = await fetch(`/api/libraries/${encodeURIComponent(id)}`, { method: "DELETE" });
  if (!response.ok) return;
  window.LIBRARIES = (window.LIBRARIES || []).filter((library) => library.id !== id);
  renderLibrary();
  populateLibraryOptions();
}

async function openLibraryFile(libraryId, index) {
  const library = (window.LIBRARIES || []).find((item) => item.id === libraryId);
  const file = library?.files?.[index];
  if (!file) return;
  const response = await fetch(
    `/api/libraries/${encodeURIComponent(libraryId)}/files/${file.relative || file.path}`,
  );
  const body = document.getElementById("file-dialog-body");
  document.getElementById("file-dialog-title").textContent = file.name;
  if (!response.ok) {
    body.textContent = "Não foi possível ler o arquivo.";
  } else {
    const content = await response.text();
    body.textContent = content.length > 100000 ? `${content.slice(0, 100000)}\n\n[arquivo truncado]` : content;
  }
  fileDialog.showModal();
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
      icon: document.getElementById("world-icon").value.trim() || "🌍",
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
  openWorld(world.id);
}

function openWorld(id) {
  currentWorld = worlds.find((world) => world.id === id);
  if (!currentWorld) return;
  selectedNodeId = null;
  selectedLinkKey = null;
  linkingFrom = null;
  connectionMode = false;
  document.getElementById("detail-title").textContent = currentWorld.name;
  showView("detail");
  renderWorldCanvas();
}

function nodePosition(nodesLength) {
  const gap = 190;
  return {
    x: 50 + ((nodesLength * gap) % 520),
    y: 50 + (Math.floor(nodesLength / 3) * 130),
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

function renderWorldCanvas() {
  currentWorld.nodes = Array.isArray(currentWorld.nodes) ? currentWorld.nodes : [];
  currentWorld.links = Array.isArray(currentWorld.links) ? currentWorld.links : [];
  canvasContent.querySelectorAll(".world-node").forEach((node) => node.remove());

  for (const node of currentWorld.nodes) {
    const el = document.createElement("div");
    el.className = "world-node";
    el.dataset.id = node.id;
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
    el.style.backgroundColor = /^#[0-9a-f]{6}$/i.test(node.color || "") ? node.color : DEFAULT_NODE_COLOR;
    el.classList.toggle("selected", node.id === selectedNodeId);
    el.classList.toggle("linking", node.id === linkingFrom);
    el.classList.toggle("connection-target", connectionMode && node.id !== linkingFrom);
    el.innerHTML = `
      <span class="world-node-icon">${node.type === "folder" ? "📁" : "📝"}</span>
      <span class="world-node-name"><small class="world-node-type">${node.type === "folder" ? "Pasta" : "Nota"}</small>${escapeHtml(node.name)}</span>
      <button class="node-connect" type="button" aria-label="Conectar ${escapeHtml(node.name)}">${connectionMode && node.id === linkingFrom ? "Selecionado" : "Conectar"}</button>`;
    el.addEventListener("pointerdown", startDrag);
    el.addEventListener("click", () => handleNodeClick(node.id));
    const connectButton = el.querySelector(".node-connect");
    connectButton.addEventListener("pointerdown", (event) => event.stopPropagation());
    connectButton.addEventListener("click", (event) => {
      event.stopPropagation();
      startConnectionAt(node.id);
    });
    canvasContent.appendChild(el);
  }
  drawWorldWires();
  renderInspector();
}

function handleNodeClick(id) {
  selectedNodeId = id;
  selectedLinkKey = null;
  if (!connectionMode) {
    linkingFrom = null;
  } else if (!linkingFrom) {
    linkingFrom = id;
  } else if (linkingFrom !== id) {
    const key = linkKey(linkingFrom, id);
    const exists = currentWorld.links.some((link) => linkKey(link[0], link[1]) === key);
    if (!exists) currentWorld.links.push([linkingFrom, id, DEFAULT_LINK_COLOR]);
    selectedLinkKey = key;
    linkingFrom = null;
    connectionMode = false;
    saveCurrentWorld();
  } else if (linkingFrom === id) {
    linkingFrom = null;
  }
  renderWorldCanvas();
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
  selectedLinkKey = null;
  renderWorldCanvas();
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
      document.getElementById("btn-remove-link").addEventListener("click", () => {
        currentWorld.links = currentWorld.links.filter((item) => item !== link);
        selectedLinkKey = null;
        saveCurrentWorld();
        renderWorldCanvas();
      });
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
    worldInspector.innerHTML = '<div class="inspector-empty">Clique em um ponto para ver seus detalhes.<br><br>Use “Conectar” no card de origem e depois no card de destino.<br><br>Clique em uma linha para trocar sua cor.</div>';
    return;
  }
  const connections = currentWorld.links
    .filter((link) => link.includes(node.id))
    .map((link) => link.find((id) => id !== node.id))
    .map((id) => currentWorld.nodes.find((item) => item.id === id))
    .filter(Boolean);

  worldInspector.innerHTML = `
    <span class="world-node-type">${node.type === "folder" ? "Pasta" : "Nota"}</span>
    <h3 contenteditable="true" id="inspector-name">${escapeHtml(node.name)}</h3>
    <label class="color-control" for="node-color">Fundo do card
      <input id="node-color" type="color" value="${/^#[0-9a-f]{6}$/i.test(node.color || "") ? node.color : DEFAULT_NODE_COLOR}">
    </label>
    ${node.library ? `<p>Biblioteca: ${escapeHtml(node.library)}</p>` : ""}
    <h4>Conexões (${connections.length})</h4>
    ${connections.map((item) => `<div class="inspector-row">${item.type === "folder" ? "📁" : "📝"} ${escapeHtml(item.name)}</div>`).join("") || '<div class="inspector-empty">Sem conexões</div>'}
    <button class="btn btn-danger" id="btn-remove-node" type="button" style="margin-top:16px">Remover ponto</button>`;

  document.getElementById("inspector-name").addEventListener("blur", (event) => {
    node.name = event.target.textContent.trim() || node.name;
    saveCurrentWorld();
    renderWorldCanvas();
  });
  document.getElementById("node-color").addEventListener("input", (event) => {
    node.color = event.target.value;
    const card = worldCanvas.querySelector(`[data-id="${CSS.escape(node.id)}"]`);
    if (card) card.style.backgroundColor = node.color;
  });
  document.getElementById("node-color").addEventListener("change", saveCurrentWorld);
  document.getElementById("btn-remove-node").addEventListener("click", () => {
    currentWorld.nodes = currentWorld.nodes.filter((item) => item.id !== node.id);
    currentWorld.links = currentWorld.links.filter((link) => !link.includes(node.id));
    selectedNodeId = null;
    linkingFrom = null;
    saveCurrentWorld();
    renderWorldCanvas();
  });
}

function startDrag(event) {
  if (event.button !== 0) return;
  const el = event.currentTarget;
  const id = el.dataset.id;
  const node = currentWorld.nodes.find((item) => item.id === id);
  const startX = event.clientX;
  const startY = event.clientY;
  const originX = node.x;
  const originY = node.y;
  el.setPointerCapture(event.pointerId);
  let moved = false;

  const move = (moveEvent) => {
    moved = true;
    node.x = Math.max(
      0,
      Math.min(
        worldCanvas.clientWidth - el.offsetWidth,
        originX + (moveEvent.clientX - startX) / canvasZoom,
      ),
    );
    node.y = Math.max(
      0,
      Math.min(
        worldCanvas.clientHeight - el.offsetHeight,
        originY + (moveEvent.clientY - startY) / canvasZoom,
      ),
    );
    el.style.left = `${node.x}px`;
    el.style.top = `${node.y}px`;
    drawWorldWires();
  };
  const up = () => {
    el.removeEventListener("pointermove", move);
    el.removeEventListener("pointerup", up);
    if (moved) saveCurrentWorld();
  };
  el.addEventListener("pointermove", move);
  el.addEventListener("pointerup", up);
}

async function deleteCurrentWorld() {
  if (!confirm(`Excluir o mundo “${currentWorld.name}”?`)) return;
  await fetch(`/api/worlds/${currentWorld.id}`, { method: "DELETE" });
  worlds = worlds.filter((world) => world.id !== currentWorld.id);
  currentWorld = null;
  renderWorldCards();
  showView("worlds");
}

function populateFolderOptions(libraryId) {
  const select = document.getElementById("folder-name");
  const library = (window.LIBRARIES || []).find((item) => item.id === libraryId);
  const items = (library?.files || []).map((item) => item.relative || item.name).filter(Boolean);
  select.replaceChildren();
  for (const item of items) {
    const option = document.createElement("option");
    option.value = item;
    option.textContent = item;
    select.appendChild(option);
  }
  select.disabled = items.length === 0;
}

function populateLibraryOptions() {
  const select = document.getElementById("folder-library");
  const libraries = window.LIBRARIES || [];
  select.replaceChildren();
  for (const library of libraries) {
    const option = document.createElement("option");
    option.value = library.id;
    option.textContent = library.name;
    select.appendChild(option);
  }
  select.disabled = libraries.length === 0;
  if (libraries.length) {
    populateFolderOptions(libraries[0].id);
  } else {
    document.getElementById("folder-name").innerHTML = "";
    document.getElementById("folder-name").disabled = true;
  }
}

document.getElementById("tab-login").addEventListener("click", () => setAuthMode("login"));
document.getElementById("tab-signup").addEventListener("click", () => setAuthMode("signup"));
authForm.addEventListener("submit", submitAuth);
document.getElementById("btn-logout").addEventListener("click", logout);
document.getElementById("btn-close-file").addEventListener("click", () => fileDialog.close());
document.getElementById("tab-worlds").addEventListener("click", () => showView("worlds"));
document.getElementById("tab-library").addEventListener("click", () => showView("library"));
document.getElementById("btn-new-world").addEventListener("click", () => worldDialog.showModal());
document.getElementById("btn-cancel-world").addEventListener("click", () => worldDialog.close());
document.getElementById("world-form").addEventListener("submit", createWorld);
document.getElementById("btn-delete-world").addEventListener("click", deleteCurrentWorld);
buttonZoomIn.addEventListener("click", () => setCanvasZoom(canvasZoom + CANVAS_ZOOM_STEP));
buttonZoomOut.addEventListener("click", () => setCanvasZoom(canvasZoom - CANVAS_ZOOM_STEP));
buttonAddFiles.addEventListener("click", addLibrary);
buttonSelectLibraryFiles.addEventListener("click", () => libraryFileInput.click());
libraryFileInput.addEventListener("change", () => {
  const files = Array.from(libraryFileInput.files || []);
  buttonAddFiles.disabled = files.length === 0;
  if (files.length) {
    if (!document.getElementById("library-name").value.trim()) {
      document.getElementById("library-name").value = files[0].name.replace(/\.[^.]+$/, "");
    }
    setLibraryStatus(`${files.length} arquivo(s) selecionado(s). Clique em “Enviar arquivos”.`);
  } else {
    setLibraryStatus("Selecione ao menos um arquivo.", true);
  }
});
document.getElementById("btn-add-note").addEventListener("click", () => {
  const name = prompt("Texto da nota:");
  if (name?.trim()) addNode("note", name.trim());
});
document.getElementById("btn-add-folder").addEventListener("click", () => {
  const librarySelect = document.getElementById("folder-library");
  populateFolderOptions(librarySelect.value);
  folderDialog.showModal();
});
document.getElementById("folder-library").addEventListener("change", (event) => populateFolderOptions(event.target.value));
document.getElementById("btn-cancel-folder").addEventListener("click", () => folderDialog.close());
document.getElementById("folder-form").addEventListener("submit", (event) => {
  event.preventDefault();
  const librarySelect = document.getElementById("folder-library");
  const folderSelect = document.getElementById("folder-name");
  if (folderSelect.value) {
    addNode("folder", folderSelect.value, {
      library: librarySelect.options[librarySelect.selectedIndex].text,
      libraryId: librarySelect.value,
    });
  }
  folderDialog.close();
});
window.addEventListener("resize", () => currentWorld && drawWorldWires());
worldCanvas.addEventListener("pointerdown", startCanvasPan);
worldCanvas.addEventListener("pointermove", moveCanvasPan);
worldCanvas.addEventListener("pointerup", endCanvasPan);
worldCanvas.addEventListener("pointercancel", endCanvasPan);
worldCanvas.addEventListener("lostpointercapture", endCanvasPan);
worldCanvas.addEventListener("auxclick", (event) => {
  if (event.button === 1) event.preventDefault();
});
worldCanvas.addEventListener("wheel", panCanvasWithWheel, { passive: false });

setCanvasZoom(canvasZoom);
if (window.AUTHENTICATED) {
  renderLibrary();
  loadWorlds();
  loadLibraries();
}