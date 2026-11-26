const projects = [
  { id: "neoapi",        group: "neo",     name: "NeoAPI",          icon: "🔌", meta: "Node · API central",        desc: "API central que serve os demais módulos Neo." },
  { id: "neopedido",     group: "neo",     name: "NeoPedido",       icon: "📦", meta: "Flask · Pedidos",            desc: "Gestão e automação de pedidos." },
  { id: "neocotacao",    group: "neo",     name: "NeoCotacao",      icon: "💱", meta: "React · Cotações",           desc: "Interface de cotações e acompanhamento." },
  { id: "neocatalogo",   group: "neo",     name: "NeoCatalogo",     icon: "📚", meta: "Python · Catálogo",          desc: "Catálogo de produtos com painel web." },
  { id: "neotrello",     group: "neo",     name: "NeoTrello",       icon: "🗂️", meta: "Python · Fluxos",            desc: "Quadro de tarefas e integrações." },
  { id: "neoautomation", group: "neo",     name: "NeoAutomation",   icon: "🤖", meta: "Python · Robôs",             desc: "Automações e rotinas recorrentes." },
  { id: "neobanco",      group: "neo",     name: "NeoBanco",        icon: "🏦", meta: "Docker · Financeiro",        desc: "Serviços financeiros e conciliação." },
  { id: "neorh",         group: "neo",     name: "NeoRH",           icon: "🧑‍💼", meta: "Electron · Recursos",   desc: "Gestão de recursos humanos." },
  { id: "neocoreal",     group: "neo",     name: "NeoCoreal",       icon: "🖥️", meta: "Python · Desktop",          desc: "Aplicação desktop compacta." },
  { id: "aom",           group: "aom",     name: "AOM",             icon: "📊", meta: "Python · Sincronização",     desc: "Sincronização e relatórios AOM." },
  { id: "tnt",           group: "aom",     name: "TNT",             icon: "🚚", meta: "Back + Front · Logística",   desc: "Portal logístico TNT (back e front)." },
  { id: "analista",      group: "pessoal", name: "Analista",        icon: "🔍", meta: "Flask · Análises",           desc: "Este app — ferramenta pessoal de análise." },
  { id: "gerador",       group: "pessoal", name: "Gerador JSON",    icon: "🧩", meta: "TypeScript · Utilitário",    desc: "Gera JSON por entidade a partir de texto." },
];

const links = [
  ["neoapi", "neopedido"], ["neoapi", "neocotacao"], ["neoapi", "neocatalogo"],
  ["neoapi", "neotrello"], ["neopedido", "neocotacao"], ["neopedido", "neoautomation"],
  ["neopedido", "neobanco"], ["neotrello", "neoautomation"], ["neoautomation", "neocoreal"],
  ["neobanco", "neorh"], ["neocatalogo", "neocoreal"], ["tnt", "aom"],
  ["neopedido", "aom"], ["neoautomation", "aom"], ["gerador", "analista"],
  ["gerador", "neoapi"], ["analista", "neorh"],
];

const nodesRoot = {
  neo: document.getElementById("nodes-neo"),
  aom: document.getElementById("nodes-aom"),
  pessoal: document.getElementById("nodes-pessoal"),
};

const board = document.getElementById("board");
const svg = document.getElementById("wires");
const inspector = document.getElementById("inspector");
const byId = Object.fromEntries(projects.map((p) => [p.id, p]));
const elements = {};
let selected = null;

for (const p of projects) {
  const el = document.createElement("div");
  el.className = "node";
  el.dataset.id = p.id;
  el.dataset.group = p.group;
  el.innerHTML = `
    <div class="node-icon">${p.icon}</div>
    <div class="node-body">
      <div class="node-name">${p.name}</div>
      <div class="node-meta">${p.meta}</div>
    </div>
    <span class="node-port"></span>`;
  el.addEventListener("click", () => select(p.id));
  nodesRoot[p.group].appendChild(el);
  elements[p.id] = el;
}

function pathBetween(a, b, boardRect) {
  const ra = a.getBoundingClientRect();
  const rb = b.getBoundingClientRect();
  const x1 = ra.right - boardRect.left;
  const y1 = ra.top + ra.height / 2 - boardRect.top;
  const x2 = rb.left - boardRect.left;
  const y2 = rb.top + rb.height / 2 - boardRect.top;
  const dx = Math.max(24, Math.abs(x2 - x1) * 0.45);
  if (x2 >= x1) {
    return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
  }
  const midY = (y1 + y2) / 2;
  return `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x1 + dx} ${midY}, ${x1} ${midY} C ${x1 - dx} ${midY}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
}

function drawWires() {
  const r = board.getBoundingClientRect();
  svg.setAttribute("viewBox", `0 0 ${r.width} ${r.height}`);
  svg.innerHTML = "";
  for (const [a, b] of links) {
    if (!elements[a] || !elements[b]) continue;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", pathBetween(elements[a], elements[b], r));
    path.dataset.a = a;
    path.dataset.b = b;
    if (selected && (a === selected || b === selected)) path.classList.add("active");
    svg.appendChild(path);
  }
}

function neighbors(id) {
  const out = new Set();
  for (const [a, b] of links) {
    if (a === id) out.add(b);
    if (b === id) out.add(a);
  }
  return [...out];
}

function select(id) {
  selected = selected === id ? null : id;
  for (const [key, el] of Object.entries(elements)) {
    el.classList.toggle("selected", key === selected);
    el.classList.toggle("related", !!selected && neighbors(selected).includes(key));
  }
  drawWires();
  renderInspector();
}

function renderInspector() {
  if (!selected) {
    inspector.innerHTML = '<div class="inspector-empty">Clique em um mundinho para ver detalhes</div>';
    return;
  }
  const p = byId[selected];
  const near = neighbors(selected).map((id) => byId[id]).filter(Boolean);
  inspector.innerHTML = `
    <div class="node-icon" style="margin-bottom:14px">${p.icon}</div>
    <h3>${p.name}</h3>
    <span class="tag">${p.group}</span>
    <div class="desc">${p.desc}</div>
    <h4>Conexões (${near.length})</h4>
    ${near.map((n) => `<div class="conn-item" data-id="${n.id}"><span class="conn-arrow">↔</span>${n.icon} ${n.name}</div>`).join("") || '<div class="inspector-empty">Sem conexões</div>'}
  `;
  inspector.querySelectorAll(".conn-item").forEach((item) => {
    item.addEventListener("click", () => select(item.dataset.id));
  });
}

window.addEventListener("resize", drawWires);
document.fonts?.ready.then(drawWires);
drawWires();
