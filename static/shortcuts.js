function isTypingTarget(target) {
  if (!(target instanceof Element)) return false;
  return Boolean(target.closest("input, textarea, select, [contenteditable]:not([contenteditable='false']), [role='textbox']"));
}

const shortcuts = window.AppShortcuts;

document.addEventListener("keydown", (event) => {
  if (!shortcuts) return;
  if (isTypingTarget(event.target)) return;
  if (shortcuts.isCardInteractionActive()) return;
  if (document.querySelector("dialog[open]")) return;
  if (document.getElementById("app").classList.contains("hidden")) return;

  const key = event.key;
  const lower = key.toLowerCase();
  const detailVisible = shortcuts.isDetailVisible();
  const worldsVisible = shortcuts.isWorldsVisible();

  if ((event.ctrlKey || event.metaKey) && lower === "s") {
    event.preventDefault();
    if (detailVisible) shortcuts.saveCurrentWorld();
    return;
  }

  if ((event.ctrlKey || event.metaKey) && lower === "a" && detailVisible) {
    event.preventDefault();
    shortcuts.selectAllNodes();
    return;
  }

  if ((event.ctrlKey || event.metaKey) && lower === "c" && detailVisible) {
    const selectionText = String(window.getSelection?.() || "").trim();
    if (!selectionText && shortcuts.copySelectedNodes()) {
      event.preventDefault();
      return;
    }
  }

  if (key === "Escape") {
    if (detailVisible && shortcuts.hasSelectionState()) {
      event.preventDefault();
      shortcuts.clearSelection();
    }
    return;
  }

  if (event.ctrlKey || event.metaKey || event.altKey) return;

  if (key === "?") {
    event.preventDefault();
    shortcuts.openShortcutsDialog();
    return;
  }
  if (lower === "1") {
    shortcuts.showView("worlds");
    return;
  }
  if (lower === "2") {
    shortcuts.showView("library");
    return;
  }

  if (detailVisible) {
    if (lower === "n") {
      event.preventDefault();
      shortcuts.addNoteFromPrompt();
      return;
    }
    if (lower === "l") {
      event.preventDefault();
      shortcuts.addListFromPrompt();
      return;
    }
    if (lower === "f") {
      event.preventDefault();
      shortcuts.openImagePicker();
      return;
    }
    if (lower === "c" && shortcuts.selectedNodeId()) {
      event.preventDefault();
      shortcuts.startConnectionAt(shortcuts.selectedNodeId());
      return;
    }
    if (key === "Delete" || key === "Backspace") {
      if (shortcuts.hasSelectionState()) {
        event.preventDefault();
        shortcuts.removeSelected();
      }
      return;
    }
    if (key === "Enter") {
      if (event.target.closest("button, a")) return;
      const node = shortcuts.selectedNode();
      if (node?.type === "file") {
        event.preventDefault();
        shortcuts.openNodeFile(node);
      }
      return;
    }
    if (key === "+" || key === "=") {
      event.preventDefault();
      shortcuts.zoomBy(1);
      return;
    }
    if (key === "-" || key === "_") {
      event.preventDefault();
      shortcuts.zoomBy(-1);
      return;
    }
    if (lower === "0") {
      event.preventDefault();
      shortcuts.resetZoom();
      return;
    }
    if (key.startsWith("Arrow")) {
      const node = shortcuts.selectedNode();
      if (!node) return;
      event.preventDefault();
      const step = event.shiftKey ? 50 : 10;
      if (key === "ArrowLeft") shortcuts.nudgeSelectedNode(-step, 0);
      if (key === "ArrowRight") shortcuts.nudgeSelectedNode(step, 0);
      if (key === "ArrowUp") shortcuts.nudgeSelectedNode(0, -step);
      if (key === "ArrowDown") shortcuts.nudgeSelectedNode(0, step);
      return;
    }
  } else if (worldsVisible) {
    if (lower === "n") {
      event.preventDefault();
      shortcuts.openWorldDialog();
    }
  }
});
