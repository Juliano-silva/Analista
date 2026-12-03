const worldsView = document.getElementById("worlds-view");
const libraryView = document.getElementById("library-view");
const worldDetail = document.getElementById("world-detail");
const worldGrid = document.getElementById("world-grid");
const libraryGrid = document.getElementById("library-grid");
const worldCanvas = document.getElementById("world-canvas");
const worldWires = document.getElementById("world-wires");
const worldInspector = document.getElementById("world-inspector");
const worldDialog = document.getElementById("world-dialog");
const folderDialog = document.getElementById("folder-dialog");
const buttonAddFolder = document.getElementById("btn-new-folder");
const LIBRARY_STORAGE_KEY = "analista.libraries";

let worlds = [];
let currentWorld = null;
let selectedNodeId = null;
let selectedLinkKey = null;
let linkingFrom = null;
let connectionMode = false;
const DEFAULT_LINK_COLOR = "#657087";
const DEFAULT_NODE_COLOR = "#171d2a";

function linkKey(aId, bId) {
  return [aId, bId].sort().join("|");
}

function escapeHtml(value) {
  const span = document.createElement("span");
  span.textContent = String(value ?? "");
  return span.innerHTML;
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
  const libraries = Object.entries(window.LIBRARIES || {});
  if (!libraries.length) {
    libraryGrid.innerHTML = '<div class="inspector-empty">Adicione uma pasta para começar.</div>';
    return;
  }

  libraryGrid.innerHTML = libraries.map(([name, items]) => `
    <section class="library-card">
      <h3>${escapeHtml(name)}</h3>
      <div class="library-items">
        ${(items || []).map((item) => `<div class="library-item"><span>${item.endsWith(".") ? "📄" : "📁"}</span><span>${escapeHtml(item)}</span></div>`).join("") || '<div class="inspector-empty">Pasta vazia ou não encontrada</div>'}
      </div>
    </section>`).join("");
}

function setLibraryStatus(message, isError = false) {
  const status = document.getElementById("library-status");
  status.textContent = message;
  status.classList.toggle("error", isError);
}

function readSavedLibraries() {
  const stored = localStorage.getItem(LIBRARY_STORAGE_KEY);
  const folders = stored ? JSON.parse(stored) : [];
  if (!Array.isArray(folders)) {
    throw new Error("A lista de pastas salva no navegador é inválida.");
  }
  return folders.map((folder) => {
    if (
      !folder ||
      typeof folder.name !== "string" ||
      typeof folder.path !== "string"
    ) {
      throw new Error("Há uma pasta inválida salva no navegador.");
    }
    return { name: folder.name, path: folder.path };
  });
}

async function refreshLibraries(folders) {
  const response = await fetch("/api/libraries", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ folders }),
  });
  const result = await response.json();
  if (!response.ok) {
    throw new Error(result.error || "Não foi possível carregar as pastas.");
  }
  if (
    !result.libraries ||
    typeof result.libraries !== "object" ||
    Array.isArray(result.libraries)
  ) {
    throw new Error("O servidor retornou uma lista de pastas inválida.");
  }
  window.LIBRARIES = result.libraries;
  renderLibrary();
  populateLibraryOptions();
}

async function loadLibraries() {
  renderLibrary();
  try {
    const folders = readSavedLibraries();
    await refreshLibraries(folders);
    setLibraryStatus("");
  } catch (error) {
    setLibraryStatus(error.message, true);
  }
}

async function addLibrary() {
  const nameInput = document.getElementById("library-name");
  const pathInput = document.getElementById("library-search");
  const name = nameInput.value.trim();
  const path = pathInput.value.trim();
  if (!name || !path) {
    setLibraryStatus("Informe o nome e o caminho relativo da pasta.", true);
    return;
  }

  let folders;
  try {
    folders = readSavedLibraries();
  } catch (error) {
    setLibraryStatus(error.message, true);
    return;
  }
  if (folders.some((folder) => folder.name.toLocaleLowerCase() === name.toLocaleLowerCase())) {
    setLibraryStatus("Já existe uma pasta com esse nome.", true);
    return;
  }

  const previousFolders = folders.slice();
  folders.push({ name, path });
  try {
    localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(folders));
  } catch (error) {
    setLibraryStatus(`Não foi possível salvar no navegador: ${error.message}`, true);
    return;
  }

  buttonAddFolder.disabled = true;
  try {
    await refreshLibraries(folders);
    nameInput.value = "";
    pathInput.value = "";
    setLibraryStatus(`Pasta “${name}” adicionada.`);
  } catch (error) {
    try {
      localStorage.setItem(LIBRARY_STORAGE_KEY, JSON.stringify(previousFolders));
      setLibraryStatus(`O servidor não conseguiu listar a pasta: ${error.message}`, true);
    } catch (storageError) {
      setLibraryStatus(
        `Não foi possível validar a pasta (${error.message}) nem restaurar o localStorage (${storageError.message}).`,
        true,
      );
    }
  } finally {
    buttonAddFolder.disabled = false;
  }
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
  worldCanvas.querySelectorAll(".world-node").forEach((node) => node.remove());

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
    worldCanvas.appendChild(el);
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
  const canvasRect = worldCanvas.getBoundingClientRect();
  worldWires.setAttribute("viewBox", `0 0 ${canvasRect.width} ${canvasRect.height}`);
  worldWires.innerHTML = "";
  for (const link of currentWorld.links) {
    const [aId, bId] = link;
    const a = worldCanvas.querySelector(`[data-id="${CSS.escape(aId)}"]`);
    const b = worldCanvas.querySelector(`[data-id="${CSS.escape(bId)}"]`);
    if (!a || !b) continue;
    const ar = a.getBoundingClientRect();
    const br = b.getBoundingClientRect();
    const x1 = ar.left + ar.width / 2 - canvasRect.left;
    const y1 = ar.top + ar.height / 2 - canvasRect.top;
    const x2 = br.left + br.width / 2 - canvasRect.left;
    const y2 = br.top + br.height / 2 - canvasRect.top;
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
  const el = event.currentTarget;
  const id = el.dataset.id;
  const node = currentWorld.nodes.find((item) => item.id === id);
  const canvasRect = worldCanvas.getBoundingClientRect();
  const startX = event.clientX;
  const startY = event.clientY;
  const originX = node.x;
  const originY = node.y;
  el.setPointerCapture(event.pointerId);
  let moved = false;

  const move = (moveEvent) => {
    moved = true;
    node.x = Math.max(0, Math.min(canvasRect.width - el.offsetWidth, originX + moveEvent.clientX - startX));
    node.y = Math.max(0, Math.min(canvasRect.height - el.offsetHeight, originY + moveEvent.clientY - startY));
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

function populateFolderOptions(libraryKey) {
  const select = document.getElementById("folder-name");
  const items = (window.LIBRARIES[libraryKey] || []).filter((item) => item && item !== "." && item !== "..");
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
  const libraries = Object.keys(window.LIBRARIES || {});
  select.replaceChildren();
  for (const name of libraries) {
    const option = document.createElement("option");
    option.value = name;
    option.textContent = name;
    select.appendChild(option);
  }
  select.disabled = libraries.length === 0;
  if (libraries.length) {
    populateFolderOptions(libraries[0]);
  } else {
    document.getElementById("folder-name").innerHTML = "";
    document.getElementById("folder-name").disabled = true;
  }
}

document.getElementById("tab-worlds").addEventListener("click", () => showView("worlds"));
document.getElementById("tab-library").addEventListener("click", () => showView("library"));
document.getElementById("btn-new-world").addEventListener("click", () => worldDialog.showModal());
document.getElementById("btn-cancel-world").addEventListener("click", () => worldDialog.close());
document.getElementById("world-form").addEventListener("submit", createWorld);
document.getElementById("btn-delete-world").addEventListener("click", deleteCurrentWorld);
buttonAddFolder.addEventListener("click", addLibrary);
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
    addNode("folder", folderSelect.value, { library: librarySelect.options[librarySelect.selectedIndex].text });
  }
  folderDialog.close();
});
window.addEventListener("resize", () => currentWorld && drawWorldWires());

renderLibrary();
loadWorlds();
loadLibraries();