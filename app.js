import { OBSWebSocket } from "https://cdn.jsdelivr.net/npm/obs-websocket-js@5.0.7/+esm";

const STORAGE_KEY = "liveStudioState";
const OBS_KEY = "liveStudioOBS";
const CHANNEL_NAME = "live-studio";

const channel = "BroadcastChannel" in window ? new BroadcastChannel(CHANNEL_NAME) : null;

const elements = {
  sceneList: document.getElementById("sceneList"),
  stageCanvas: document.getElementById("stageCanvas"),
  inspectorBody: document.getElementById("inspectorBody"),
  programStatus: document.getElementById("programStatus"),
  addScene: document.getElementById("addScene"),
  renameScene: document.getElementById("renameScene"),
  deleteScene: document.getElementById("deleteScene"),
  exportScenes: document.getElementById("exportScenes"),
  importScenes: document.getElementById("importScenes"),
  duplicateScene: document.getElementById("duplicateScene"),
  addPanel: document.getElementById("addPanel"),
  deletePanel: document.getElementById("deletePanel"),
  goLive: document.getElementById("goLive"),
  clearLive: document.getElementById("clearLive"),
  transitionLive: document.getElementById("transitionLive"),
  previewLabel: document.getElementById("previewLabel"),
  previewCanvas: document.getElementById("previewCanvas"),
  programCanvas: document.getElementById("programCanvas"),
  openProgram: document.getElementById("openProgram"),
  programMode: document.getElementById("programMode"),
  programOverlay: document.getElementById("programOverlay"),
  programOverlayStage: document.getElementById("programOverlayStage"),
  programOverlayEmpty: document.getElementById("programOverlayEmpty"),
  programOverlayStatus: document.getElementById("programOverlayStatus"),
  exitProgramMode: document.getElementById("exitProgramMode"),
  toggleProgramSize: document.getElementById("toggleProgramSize"),
  programOverlayHeader: document.getElementById("programOverlayHeader"),
  panelTemplate: document.getElementById("panelTemplate"),
  mediaUrl: document.getElementById("mediaUrl"),
  addMediaUrl: document.getElementById("addMediaUrl"),
  mediaUpload: document.getElementById("mediaUpload"),
  mediaList: document.getElementById("mediaList"),
  obsSceneName: document.getElementById("obsSceneName"),
  useSceneName: document.getElementById("useSceneName"),
  obsHost: document.getElementById("obsHost"),
  obsPort: document.getElementById("obsPort"),
  obsPassword: document.getElementById("obsPassword"),
  obsStatus: document.getElementById("obsStatus"),
  obsConnect: document.getElementById("obsConnect"),
  obsDisconnect: document.getElementById("obsDisconnect"),
  obsSync: document.getElementById("obsSync"),
  obsHint: document.getElementById("obsHint"),
};

const defaultState = () => {
  const sceneId = crypto.randomUUID();
  return {
    scenes: [
      {
        id: sceneId,
        name: "Opening",
        obsSceneName: "",
        panels: [
          {
            id: crypto.randomUUID(),
            type: "banner",
            text: "Live Now",
            col: 1,
            row: 1,
            w: 6,
            h: 1,
          },
          {
            id: crypto.randomUUID(),
            type: "ticker",
            text: "Breaking: Welcome to the Live Studio — update this ticker anytime.",
            col: 1,
            row: 6,
            w: 12,
            h: 1,
          },
          {
            id: crypto.randomUUID(),
            type: "iframe",
            url: "https://www.youtube.com/embed/live_stream?channel=CHANNEL_ID",
            col: 1,
            row: 2,
            w: 8,
            h: 4,
          },
          {
            id: crypto.randomUUID(),
            type: "lower-third",
            title: "Host Name",
            subtitle: "Lead Anchor",
            col: 1,
            row: 5,
            w: 6,
            h: 1,
          },
          {
            id: crypto.randomUUID(),
            type: "clock",
            col: 10,
            row: 1,
            w: 3,
            h: 1,
          },
        ],
      },
    ],
    selectedSceneId: sceneId,
    selectedPanelId: null,
    activeSceneId: null,
    media: [],
  };
};

let state = loadState();
const runtime = {
  captures: new Map(),
  drag: null,
  mediaUrls: new Map(),
  mediaDb: null,
  saveTimer: null,
  obs: {
    client: null,
    connected: false,
  },
  programOverlay: {
    nodes: new Map(),
    data: new Map(),
    clockTimer: null,
    drag: null,
    resize: null,
  },
};
let programWindow = null;
initMediaLibrary().then(() => render());
initOBS();

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return defaultState();
  try {
    const parsed = JSON.parse(raw);
    if (!parsed.scenes || parsed.scenes.length === 0) return defaultState();
    if (!Array.isArray(parsed.media)) parsed.media = [];
    parsed.scenes.forEach((scene) => {
      if (scene.obsSceneName === undefined) scene.obsSceneName = "";
    });
    return parsed;
  } catch {
    return defaultState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  if (channel) {
    channel.postMessage({ type: "state", state });
  }
}

function scheduleSave() {
  if (runtime.saveTimer) {
    clearTimeout(runtime.saveTimer);
  }
  runtime.saveTimer = setTimeout(() => {
    runtime.saveTimer = null;
    saveState();
  }, 120);
}

function render() {
  renderScenes();
  renderStage();
  renderInspector();
  renderProgramStatus();
  renderPreviewProgram();
  renderMediaLibrary();
  renderSceneSettings();
  renderObsStatus();
  renderProgramOverlay();
  saveState();
}

function renderScenes() {
  elements.sceneList.innerHTML = "";
  state.scenes.forEach((scene) => {
    const card = document.createElement("div");
    card.className = "scene-card" + (scene.id === state.selectedSceneId ? " active" : "");
    card.innerHTML = `
      <div class="scene-name">${scene.name}</div>
      <div class="scene-meta">${scene.panels.length} panels${scene.id === state.activeSceneId ? " · On Air" : ""}</div>
    `;
    card.addEventListener("click", () => {
      state.selectedSceneId = scene.id;
      state.selectedPanelId = null;
      render();
    });
    card.addEventListener("dblclick", () => goLiveScene(scene.id));
    elements.sceneList.appendChild(card);
  });
}

function renderSceneSettings() {
  const scene = getSelectedScene();
  if (!scene) {
    if (elements.obsSceneName) elements.obsSceneName.value = "";
    return;
  }
  if (elements.obsSceneName) {
    elements.obsSceneName.value = scene.obsSceneName || "";
  }
}

function renderStage() {
  elements.stageCanvas.innerHTML = "";
  const scene = getSelectedScene();
  if (!scene) return;

  scene.panels.forEach((panel) => {
    const node = elements.panelTemplate.content.firstElementChild.cloneNode(true);
    node.dataset.panelId = panel.id;
    node.style.gridColumn = `${panel.col} / span ${panel.w}`;
    node.style.gridRow = `${panel.row} / span ${panel.h}`;
    node.classList.toggle("selected", panel.id === state.selectedPanelId);
    node.querySelector(".panel-title").textContent = `${panel.type}`;

    node.addEventListener("click", () => {
      state.selectedPanelId = panel.id;
      render();
    });

    node.addEventListener("mousedown", (event) => handlePanelMouseDown(event, panel, node));

    elements.stageCanvas.appendChild(node);
  });
}

function renderInspector() {
  const panel = getSelectedPanel();
  if (!panel) {
    elements.inspectorBody.innerHTML = '<p class="muted">Select a panel to edit its content.</p>';
    return;
  }

  const fields = [];

  fields.push(fieldNumber("Column", panel.col, 1, 12, (val) => (panel.col = val)));
  fields.push(fieldNumber("Row", panel.row, 1, 6, (val) => (panel.row = val)));
  fields.push(fieldNumber("Width", panel.w, 1, 12, (val) => (panel.w = val)));
  fields.push(fieldNumber("Height", panel.h, 1, 6, (val) => (panel.h = val)));

  if (panel.type === "banner") {
    fields.push(fieldInput("Text", panel.text || "", (val) => (panel.text = val)));
  }
  if (panel.type === "ticker") {
    fields.push(fieldInput("Ticker Text", panel.text || "", (val) => (panel.text = val)));
    fields.push(fieldNumber("Speed (sec)", panel.speed || 20, 5, 60, (val) => (panel.speed = val)));
  }
  if (panel.type === "lower-third") {
    fields.push(fieldInput("Title", panel.title || "", (val) => (panel.title = val)));
    fields.push(fieldInput("Subtitle", panel.subtitle || "", (val) => (panel.subtitle = val)));
  }
  if (panel.type === "iframe") {
    fields.push(fieldInput("Embed URL", panel.url || "", (val) => (panel.url = val)));
  }
  if (panel.type === "image") {
    fields.push(fieldInput("Image URL", panel.url || "", (val) => (panel.url = val)));
  }
  if (panel.type === "video") {
    fields.push(fieldInput("Video URL", panel.url || "", (val) => (panel.url = val)));
  }
  if (panel.type === "note") {
    fields.push(fieldTextarea("Note", panel.text || "", (val) => (panel.text = val)));
  }
  if (panel.type === "clock") {
    fields.push(fieldInput("Format", panel.format || "HH:mm:ss", (val) => (panel.format = val)));
  }
  if (panel.type === "screen") {
    fields.push(screenCaptureField(panel));
  }

  elements.inspectorBody.innerHTML = "";
  fields.forEach((field) => elements.inspectorBody.appendChild(field));
}

function renderProgramStatus() {
  const liveScene = state.scenes.find((scene) => scene.id === state.activeSceneId);
  elements.programStatus.textContent = liveScene ? `${liveScene.name} is Live` : "No scene on air";
}

function renderProgramOverlay() {
  const overlay = elements.programOverlay;
  if (!overlay || overlay.classList.contains("hidden")) return;
  const activeScene = state.scenes.find((scene) => scene.id === state.activeSceneId) || null;
  elements.programOverlayStatus.textContent = activeScene
    ? `${activeScene.name} is Live`
    : "No scene on air";

  if (runtime.programOverlay.clockTimer) {
    clearInterval(runtime.programOverlay.clockTimer);
    runtime.programOverlay.clockTimer = null;
  }

  if (!activeScene) {
    elements.programOverlayEmpty.classList.remove("hidden");
    return;
  }
  elements.programOverlayEmpty.classList.add("hidden");
  const activeIds = new Set();
  activeScene.panels.forEach((panel) => {
    activeIds.add(panel.id);
    const node = upsertOverlayPanel(panel);
    if (node.parentElement !== elements.programOverlayStage) {
      elements.programOverlayStage.appendChild(node);
    }
  });
  for (const [panelId, node] of runtime.programOverlay.nodes.entries()) {
    if (!activeIds.has(panelId)) {
      node.remove();
      runtime.programOverlay.nodes.delete(panelId);
      runtime.programOverlay.data.delete(panelId);
    }
  }

  runtime.programOverlay.clockTimer = setInterval(() => {
    const nodes = elements.programOverlayStage.querySelectorAll(".program-panel.clock");
    nodes.forEach((node) => {
      const fmt = node.dataset.format || "HH:mm:ss";
      node.textContent = formatTime(new Date(), fmt);
    });
  }, 1000);
}

function upsertOverlayPanel(panel) {
  let node = runtime.programOverlay.nodes.get(panel.id);
  if (!node) {
    node = document.createElement("div");
    runtime.programOverlay.nodes.set(panel.id, node);
  }
  node.className = `program-panel ${panel.type}`;
  node.style.gridColumn = `${panel.col} / span ${panel.w}`;
  node.style.gridRow = `${panel.row} / span ${panel.h}`;

  const prev = runtime.programOverlay.data.get(panel.id) || {};
  const signature = getPanelSignature(panel);
  if (prev.signature === signature) {
    return node;
  }
  runtime.programOverlay.data.set(panel.id, { signature });
  node.innerHTML = "";

  if (panel.type === "banner") {
    node.textContent = panel.text || "";
  } else if (panel.type === "lower-third") {
    const title = document.createElement("div");
    title.textContent = panel.title || "";
    const subtitle = document.createElement("span");
    subtitle.textContent = panel.subtitle || "";
    node.appendChild(title);
    node.appendChild(subtitle);
  } else if (panel.type === "ticker") {
    const track = document.createElement("div");
    track.className = "ticker-track";
    const text = panel.text || "";
    track.textContent = `${text}   •   ${text}   •   ${text}`;
    const speed = panel.speed || 20;
    track.style.animationDuration = `${speed}s`;
    node.appendChild(track);
  } else if (panel.type === "iframe") {
    const frame = document.createElement("iframe");
    frame.src = panel.url || "";
    frame.allow = "autoplay; encrypted-media";
    frame.allowFullscreen = true;
    node.appendChild(frame);
  } else if (panel.type === "video") {
    const video = document.createElement("video");
    video.src = resolvePanelUrl(panel) || "";
    video.autoplay = true;
    video.controls = false;
    video.loop = true;
    video.muted = false;
    video.playsInline = true;
    node.appendChild(video);
  } else if (panel.type === "image") {
    const img = document.createElement("img");
    img.src = resolvePanelUrl(panel) || "";
    img.alt = "";
    node.appendChild(img);
  } else if (panel.type === "note") {
    node.textContent = panel.text || "";
  } else if (panel.type === "clock") {
    const fmt = panel.format || "HH:mm:ss";
    node.dataset.format = fmt;
    node.textContent = formatTime(new Date(), fmt);
  } else if (panel.type === "screen") {
    const stream = runtime.captures.get(panel.id);
    if (stream) {
      const video = document.createElement("video");
      video.autoplay = true;
      video.playsInline = true;
      video.srcObject = stream;
      node.appendChild(video);
    } else {
      const placeholder = document.createElement("div");
      placeholder.className = "screen-placeholder";
      const text = document.createElement("div");
      text.textContent = "No screen selected yet.";
      placeholder.appendChild(text);
      node.appendChild(placeholder);
    }
  }
  return node;
}

function getPanelSignature(panel) {
  return JSON.stringify({
    type: panel.type,
    text: panel.text,
    title: panel.title,
    subtitle: panel.subtitle,
    speed: panel.speed,
    url: panel.url,
    mediaId: panel.mediaId,
  });
}

function formatTime(date, format) {
  const pad = (num) => String(num).padStart(2, "0");
  const map = {
    HH: pad(date.getHours()),
    mm: pad(date.getMinutes()),
    ss: pad(date.getSeconds()),
  };
  return format.replace(/HH|mm|ss/g, (match) => map[match] || match);
}

function initOBS() {
  const saved = loadObsConfig();
  if (elements.obsHost) elements.obsHost.value = saved.host || "localhost";
  if (elements.obsPort) elements.obsPort.value = saved.port || "4455";
  if (elements.obsPassword) elements.obsPassword.value = saved.password || "";
  runtime.obs.client = new OBSWebSocket();
  if (elements.obsHint) {
    elements.obsHint.textContent =
      window.location.protocol === "https:"
        ? "OBS websocket uses ws://localhost. If connect fails, open this page over http:// to avoid mixed-content blocking."
        : "Ready to connect to OBS on your local machine.";
  }
}

function loadObsConfig() {
  const raw = localStorage.getItem(OBS_KEY);
  if (!raw) return {};
  try {
    return JSON.parse(raw);
  } catch {
    return {};
  }
}

function saveObsConfig(config) {
  localStorage.setItem(OBS_KEY, JSON.stringify(config));
}

function obsUrl() {
  const host = elements.obsHost?.value.trim() || "localhost";
  const port = elements.obsPort?.value.trim() || "4455";
  return `ws://${host}:${port}`;
}

async function connectOBS() {
  try {
    const password = elements.obsPassword?.value || "";
    const url = obsUrl();
    saveObsConfig({
      host: elements.obsHost?.value.trim() || "localhost",
      port: elements.obsPort?.value.trim() || "4455",
      password,
    });
    await runtime.obs.client.connect(url, password, { rpcVersion: 1 });
    runtime.obs.connected = true;
    renderObsStatus("Connected");
  } catch {
    runtime.obs.connected = false;
    renderObsStatus("Failed");
    alert("OBS connection failed. Enable obs-websocket and check host/port/password.");
  }
}

async function disconnectOBS() {
  try {
    await runtime.obs.client.disconnect();
  } catch {
    // ignore
  }
  runtime.obs.connected = false;
  renderObsStatus("Disconnected");
}

function renderObsStatus(forced) {
  if (!elements.obsStatus) return;
  if (forced) {
    elements.obsStatus.textContent = forced;
    return;
  }
  elements.obsStatus.textContent = runtime.obs.connected ? "Connected" : "Disconnected";
}

async function sendObsScene(scene) {
  if (!runtime.obs.connected) return;
  const target = scene.obsSceneName?.trim() || scene.name;
  try {
    await runtime.obs.client.call("SetCurrentProgramScene", { sceneName: target });
  } catch {
    renderObsStatus("Error");
  }
}

async function syncObsScenes() {
  if (!runtime.obs.connected) {
    alert("Connect to OBS first.");
    return;
  }
  try {
    const data = await runtime.obs.client.call("GetSceneList");
    const obsScenes = data.scenes?.map((item) => item.sceneName) || [];
    state.scenes.forEach((scene) => {
      if (!scene.obsSceneName && obsScenes.includes(scene.name)) {
        scene.obsSceneName = scene.name;
      }
    });
    render();
  } catch {
    alert("Failed to fetch OBS scenes.");
  }
}

function renderPreviewProgram() {
  const previewScene = getSelectedScene();
  const liveScene = state.scenes.find((scene) => scene.id === state.activeSceneId) || null;

  elements.previewLabel.textContent = previewScene ? previewScene.name : "No scene selected";
  renderMiniCanvas(elements.previewCanvas, previewScene);
  renderMiniCanvas(elements.programCanvas, liveScene);
}

function renderMiniCanvas(container, scene) {
  container.innerHTML = "";
  if (!scene) return;
  scene.panels.forEach((panel) => {
    const mini = document.createElement("div");
    mini.className = "mini-panel";
    mini.style.gridColumn = `${panel.col} / span ${panel.w}`;
    mini.style.gridRow = `${panel.row} / span ${panel.h}`;
    mini.textContent = panel.type;
    container.appendChild(mini);
  });
}

function fieldNumber(label, value, min, max, onChange) {
  const wrapper = document.createElement("div");
  wrapper.className = "field";
  const input = document.createElement("input");
  input.type = "number";
  input.value = value;
  input.min = min;
  input.max = max;
  input.addEventListener("change", () => {
    const next = Number(input.value);
    if (!Number.isNaN(next)) {
      onChange(next);
      render();
    }
  });
  wrapper.appendChild(labelEl(label));
  wrapper.appendChild(input);
  return wrapper;
}

function fieldInput(label, value, onChange) {
  const wrapper = document.createElement("div");
  wrapper.className = "field";
  const input = document.createElement("input");
  input.value = value;
  input.addEventListener("input", () => {
    onChange(input.value);
    scheduleSave();
  });
  wrapper.appendChild(labelEl(label));
  wrapper.appendChild(input);
  return wrapper;
}

function fieldTextarea(label, value, onChange) {
  const wrapper = document.createElement("div");
  wrapper.className = "field";
  const input = document.createElement("textarea");
  input.value = value;
  input.addEventListener("input", () => {
    onChange(input.value);
    scheduleSave();
  });
  wrapper.appendChild(labelEl(label));
  wrapper.appendChild(input);
  return wrapper;
}

function labelEl(text) {
  const label = document.createElement("label");
  label.textContent = text;
  return label;
}

function getSelectedScene() {
  return state.scenes.find((scene) => scene.id === state.selectedSceneId);
}

function getSelectedPanel() {
  const scene = getSelectedScene();
  if (!scene) return null;
  return scene.panels.find((panel) => panel.id === state.selectedPanelId) || null;
}

function createPanel(type) {
  const panel = {
    id: crypto.randomUUID(),
    type,
    col: 1,
    row: 1,
    w: 4,
    h: 2,
  };

  if (type === "banner") panel.text = "Breaking News";
  if (type === "ticker") {
    panel.text = "Live updates go here.";
    panel.speed = 20;
    panel.col = 1;
    panel.row = 6;
    panel.w = 12;
    panel.h = 1;
  }
  if (type === "lower-third") {
    panel.title = "Guest Name";
    panel.subtitle = "Role";
    panel.h = 1;
    panel.w = 6;
    panel.row = 5;
  }
  if (type === "iframe") {
    panel.url = "https://www.youtube.com/embed/live_stream?channel=CHANNEL_ID";
    panel.w = 8;
    panel.h = 4;
  }
  if (type === "video") {
    panel.url = "";
    panel.w = 8;
    panel.h = 4;
  }
  if (type === "image") {
    panel.url = "https://images.unsplash.com/photo-1500530855697-b586d89ba3ee";
    panel.w = 4;
    panel.h = 3;
  }
  if (type === "note") {
    panel.text = "Notes for the stream.";
    panel.w = 4;
    panel.h = 3;
  }
  if (type === "clock") {
    panel.format = "HH:mm:ss";
    panel.w = 3;
    panel.h = 1;
  }
  if (type === "screen") {
    panel.w = 8;
    panel.h = 4;
  }

  return panel;
}

function handlePanelMouseDown(event, panel, node) {
  if (event.button !== 0) return;
  event.preventDefault();
  const isResize = event.target.classList.contains("resize-handle");
  const canvasRect = elements.stageCanvas.getBoundingClientRect();
  const startX = event.clientX;
  const startY = event.clientY;
  runtime.drag = {
    id: panel.id,
    mode: isResize ? "resize" : "move",
    startX,
    startY,
    startCol: panel.col,
    startRow: panel.row,
    startW: panel.w,
    startH: panel.h,
    canvasRect,
    node,
  };
  node.classList.add("dragging");
  window.addEventListener("mousemove", handleDragMove);
  window.addEventListener("mouseup", handleDragEnd, { once: true });
}

function handleDragMove(event) {
  if (!runtime.drag) return;
  const { mode, startX, startY, startCol, startRow, startW, startH, canvasRect, node } = runtime.drag;
  const gridCols = 12;
  const gridRows = 6;
  const colWidth = canvasRect.width / gridCols;
  const rowHeight = canvasRect.height / gridRows;
  const deltaX = event.clientX - startX;
  const deltaY = event.clientY - startY;
  const deltaCols = Math.round(deltaX / colWidth);
  const deltaRows = Math.round(deltaY / rowHeight);

  if (mode === "move") {
    let nextCol = clamp(startCol + deltaCols, 1, gridCols);
    let nextRow = clamp(startRow + deltaRows, 1, gridRows);
    const panel = getPanelById(runtime.drag.id);
    if (!panel) return;
    nextCol = clamp(nextCol, 1, gridCols - panel.w + 1);
    nextRow = clamp(nextRow, 1, gridRows - panel.h + 1);
    node.style.gridColumn = `${nextCol} / span ${panel.w}`;
    node.style.gridRow = `${nextRow} / span ${panel.h}`;
    runtime.drag.next = { col: nextCol, row: nextRow, w: panel.w, h: panel.h };
    return;
  }

  let nextW = clamp(startW + deltaCols, 1, gridCols - startCol + 1);
  let nextH = clamp(startH + deltaRows, 1, gridRows - startRow + 1);
  node.style.gridColumn = `${startCol} / span ${nextW}`;
  node.style.gridRow = `${startRow} / span ${nextH}`;
  runtime.drag.next = { col: startCol, row: startRow, w: nextW, h: nextH };
}

function handleDragEnd() {
  const info = runtime.drag;
  runtime.drag = null;
  window.removeEventListener("mousemove", handleDragMove);
  if (!info) return;
  info.node.classList.remove("dragging");
  if (!info.next) return;
  const panel = getPanelById(info.id);
  if (!panel) return;
  panel.col = info.next.col;
  panel.row = info.next.row;
  panel.w = info.next.w;
  panel.h = info.next.h;
  render();
}

function getPanelById(panelId) {
  const scene = getSelectedScene();
  if (!scene) return null;
  return scene.panels.find((panel) => panel.id === panelId) || null;
}

function clamp(value, min, max) {
  return Math.min(Math.max(value, min), max);
}

function addScene() {
  const name = prompt("Scene name", "New Scene");
  if (!name) return;
  const scene = {
    id: crypto.randomUUID(),
    name,
    panels: [],
    obsSceneName: "",
  };
  state.scenes.push(scene);
  state.selectedSceneId = scene.id;
  state.selectedPanelId = null;
  render();
}

function duplicateScene() {
  const scene = getSelectedScene();
  if (!scene) return;
  const copy = {
    id: crypto.randomUUID(),
    name: `${scene.name} Copy`,
    panels: scene.panels.map((panel) => ({
      ...panel,
      id: crypto.randomUUID(),
    })),
    obsSceneName: scene.obsSceneName || "",
  };
  state.scenes.push(copy);
  state.selectedSceneId = copy.id;
  state.selectedPanelId = null;
  render();
}

function addPanel(type) {
  const requested =
    type ||
    prompt(
      "Panel type (banner, ticker, lower-third, iframe, screen, image, note, clock)",
      "banner"
    );
  const normalized = requested?.trim().toLowerCase();
  if (!normalized) return;
  const allowed = [
    "banner",
    "ticker",
    "lower-third",
    "iframe",
    "screen",
    "video",
    "image",
    "note",
    "clock",
  ];
  if (!allowed.includes(normalized)) {
    alert("Unknown panel type.");
    return;
  }
  const scene = getSelectedScene();
  if (!scene) return;
  const panel = createPanel(normalized);
  scene.panels.push(panel);
  state.selectedPanelId = panel.id;
  render();
}

function deletePanel() {
  const scene = getSelectedScene();
  if (!scene || !state.selectedPanelId) return;
  scene.panels = scene.panels.filter((panel) => panel.id !== state.selectedPanelId);
  state.selectedPanelId = null;
  render();
}

function renameScene() {
  const scene = getSelectedScene();
  if (!scene) return;
  const next = prompt("Rename scene", scene.name);
  if (!next) return;
  scene.name = next.trim();
  render();
}

function deleteScene() {
  const scene = getSelectedScene();
  if (!scene) return;
  const confirmed = confirm(`Delete scene \"${scene.name}\"?`);
  if (!confirmed) return;
  state.scenes = state.scenes.filter((item) => item.id !== scene.id);
  if (state.activeSceneId === scene.id) state.activeSceneId = null;
  if (state.scenes.length === 0) {
    const fresh = defaultState();
    state = fresh;
  } else {
    state.selectedSceneId = state.scenes[0].id;
    state.selectedPanelId = null;
  }
  render();
}

function goLiveScene(sceneId) {
  if (!sceneId) return;
  state.activeSceneId = sceneId;
  const liveScene = state.scenes.find((scene) => scene.id === sceneId);
  if (liveScene) {
    sendObsScene(liveScene);
  }
  render();
}

function clearLiveScene() {
  state.activeSceneId = null;
  render();
}

function openProgramWindow() {
  programWindow = window.open("program.html", "liveStudioProgram", "width=1280,height=720");
  if (programWindow) {
    const sendAll = () => {
      runtime.captures.forEach((stream, panelId) => {
        sendCaptureToProgram(panelId, stream);
      });
    };
    setTimeout(sendAll, 500);
    setTimeout(sendAll, 1500);
  }
}

function enterProgramMode() {
  elements.programOverlay.classList.remove("hidden");
  renderProgramOverlay();
}

function exitProgramMode() {
  elements.programOverlay.classList.add("hidden");
}

function toggleProgramSize() {
  const overlay = elements.programOverlay;
  overlay.classList.toggle("mini");
  elements.toggleProgramSize.textContent = overlay.classList.contains("mini") ? "Maximize" : "Mini";
}

function enableOverlayDrag(event) {
  if (!elements.programOverlay.classList.contains("mini")) return;
  if (event.button !== 0) return;
  if (event.target.closest(".overlay-actions")) return;
  const overlay = elements.programOverlay;
  const rect = overlay.getBoundingClientRect();
  runtime.programOverlay.drag = {
    startX: event.clientX,
    startY: event.clientY,
    startLeft: rect.left,
    startTop: rect.top,
  };
  window.addEventListener("mousemove", handleOverlayDragMove);
  window.addEventListener("mouseup", handleOverlayDragEnd, { once: true });
}

function handleOverlayDragMove(event) {
  const drag = runtime.programOverlay.drag;
  if (!drag) return;
  const overlay = elements.programOverlay;
  const deltaX = event.clientX - drag.startX;
  const deltaY = event.clientY - drag.startY;
  overlay.style.left = `${drag.startLeft + deltaX}px`;
  overlay.style.top = `${drag.startTop + deltaY}px`;
  overlay.style.right = "auto";
  overlay.style.bottom = "auto";
}

function handleOverlayDragEnd() {
  runtime.programOverlay.drag = null;
  window.removeEventListener("mousemove", handleOverlayDragMove);
}

function enableOverlayResize(event) {
  if (!elements.programOverlay.classList.contains("mini")) return;
  const handle = event.target.closest(".overlay-resize-handle");
  if (!handle) return;
  event.preventDefault();
  const dir = handle.dataset.dir;
  const overlay = elements.programOverlay;
  const rect = overlay.getBoundingClientRect();
  runtime.programOverlay.resize = {
    dir,
    startX: event.clientX,
    startY: event.clientY,
    startWidth: rect.width,
    startHeight: rect.height,
    startLeft: rect.left,
    startTop: rect.top,
  };
  window.addEventListener("mousemove", handleOverlayResizeMove);
  window.addEventListener("mouseup", handleOverlayResizeEnd, { once: true });
}

function handleOverlayResizeMove(event) {
  const data = runtime.programOverlay.resize;
  if (!data) return;
  const overlay = elements.programOverlay;
  const deltaX = event.clientX - data.startX;
  const deltaY = event.clientY - data.startY;
  const minW = 320;
  const minH = 200;

  let newWidth = data.startWidth;
  let newHeight = data.startHeight;
  let newLeft = data.startLeft;
  let newTop = data.startTop;

  if (data.dir.includes("e")) newWidth = Math.max(minW, data.startWidth + deltaX);
  if (data.dir.includes("s")) newHeight = Math.max(minH, data.startHeight + deltaY);
  if (data.dir.includes("w")) {
    newWidth = Math.max(minW, data.startWidth - deltaX);
    newLeft = data.startLeft + deltaX;
  }
  if (data.dir.includes("n")) {
    newHeight = Math.max(minH, data.startHeight - deltaY);
    newTop = data.startTop + deltaY;
  }

  overlay.style.width = `${newWidth}px`;
  overlay.style.height = `${newHeight}px`;
  overlay.style.left = `${newLeft}px`;
  overlay.style.top = `${newTop}px`;
  overlay.style.right = "auto";
  overlay.style.bottom = "auto";
}

function handleOverlayResizeEnd() {
  runtime.programOverlay.resize = null;
  window.removeEventListener("mousemove", handleOverlayResizeMove);
}

function screenCaptureField(panel) {
  const wrapper = document.createElement("div");
  wrapper.className = "field";
  wrapper.appendChild(labelEl("Screen Capture"));

  const status = document.createElement("div");
  status.className = "muted";
  status.textContent = runtime.captures.has(panel.id)
    ? "Captured and live."
    : "No capture yet. Choose Window or Screen for continuous streaming.";
  wrapper.appendChild(status);

  const button = document.createElement("button");
  button.className = "btn ghost";
  button.textContent = "Select Window/Tab";
  button.addEventListener("click", async () => {
    await startScreenCapture(panel.id);
  });

  wrapper.appendChild(button);

  const openButton = document.createElement("button");
  openButton.className = "btn ghost";
  openButton.textContent = "Open Window & Capture (recommended)";
  openButton.addEventListener("click", async () => {
    const url = prompt("Open which URL in a new window?", "https://");
    if (!url) return;
    window.open(url, "_blank", "noopener,noreferrer,width=1280,height=720");
    await startScreenCapture(panel.id);
  });
  wrapper.appendChild(openButton);

  const stopButton = document.createElement("button");
  stopButton.className = "btn ghost";
  stopButton.textContent = "Stop Capture";
  stopButton.addEventListener("click", () => {
    stopScreenCapture(panel.id);
  });
  wrapper.appendChild(stopButton);

  const preview = runtime.captures.get(panel.id);
  if (preview) {
    const previewBox = document.createElement("div");
    previewBox.className = "screen-preview";
    const video = document.createElement("video");
    video.autoplay = true;
    video.muted = true;
    video.playsInline = true;
    video.srcObject = preview;
    previewBox.appendChild(video);
    wrapper.appendChild(previewBox);
  }

  return wrapper;
}

async function startScreenCapture(panelId) {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    stopScreenCapture(panelId);
    runtime.captures.set(panelId, stream);
    const track = stream.getVideoTracks()[0];
    if (track) {
      track.onended = () => {
        stopScreenCapture(panelId);
      };
    }
    sendCaptureToProgram(panelId, stream);
    render();
  } catch (err) {
    alert("Screen capture was blocked or canceled.");
  }
}

function stopScreenCapture(panelId) {
  const existing = runtime.captures.get(panelId);
  if (existing) {
    existing.getTracks().forEach((track) => track.stop());
    runtime.captures.delete(panelId);
    sendCaptureToProgram(panelId, null);
    render();
  }
}

function sendCaptureToProgram(panelId, stream) {
  if (channel) {
    try {
      channel.postMessage({ type: "capture", panelId, stream });
    } catch {
      channel.postMessage({ type: "capture-ready", panelId });
    }
  }
  if (programWindow) {
    try {
      programWindow.postMessage({ type: "capture", panelId, stream }, "*");
    } catch {
      programWindow.postMessage({ type: "capture-ready", panelId }, "*");
    }
  }
}

async function initMediaLibrary() {
  runtime.mediaDb = await openMediaDb();
  await hydrateMediaUrls();
}

function renderMediaLibrary() {
  elements.mediaList.innerHTML = "";
  if (!state.media.length) {
    const empty = document.createElement("p");
    empty.className = "muted";
    empty.textContent = "No media yet. Add a URL or upload files.";
    elements.mediaList.appendChild(empty);
    return;
  }

  state.media.forEach((item) => {
    const card = document.createElement("div");
    card.className = "media-card";

    const thumb = document.createElement("div");
    thumb.className = "media-thumb";
    const resolved = resolveMediaUrl(item);
    if (resolved) {
      if (item.type === "video") {
        const video = document.createElement("video");
        video.src = resolved;
        video.muted = true;
        video.playsInline = true;
        video.autoplay = true;
        thumb.appendChild(video);
      } else {
        const img = document.createElement("img");
        img.src = resolved;
        img.alt = "";
        thumb.appendChild(img);
      }
    } else {
      thumb.textContent = "Loading";
    }

    const meta = document.createElement("div");
    meta.className = "media-meta";
    const name = document.createElement("div");
    name.className = "name";
    name.textContent = item.name || item.type;
    const type = document.createElement("div");
    type.className = "type";
    type.textContent = item.type.toUpperCase();
    meta.appendChild(name);
    meta.appendChild(type);

    const actions = document.createElement("div");
    const useBtn = document.createElement("button");
    useBtn.className = "btn ghost";
    useBtn.textContent = "Use";
    useBtn.addEventListener("click", () => applyMediaToSelectedPanel(item));
    const delBtn = document.createElement("button");
    delBtn.className = "btn ghost";
    delBtn.textContent = "Remove";
    delBtn.addEventListener("click", () => removeMedia(item.id));
    actions.appendChild(useBtn);
    actions.appendChild(delBtn);

    card.appendChild(thumb);
    card.appendChild(meta);
    card.appendChild(actions);
    elements.mediaList.appendChild(card);
  });
}

function resolveMediaUrl(item) {
  if (item.sourceType === "blob") {
    return runtime.mediaUrls.get(item.id) || null;
  }
  return item.url || null;
}

function applyMediaToSelectedPanel(item) {
  const panel = getSelectedPanel();
  if (!panel) {
    alert("Select a panel first.");
    return;
  }
  const resolved = resolveMediaUrl(item);
  if (panel.type === "image" && item.type === "image") {
    if (item.sourceType === "blob") {
      panel.mediaId = item.id;
      panel.url = "";
    } else {
      if (!resolved) {
        alert("Media is still loading.");
        return;
      }
      panel.url = resolved;
      panel.mediaId = null;
    }
  } else if (panel.type === "video" && item.type === "video") {
    if (item.sourceType === "blob") {
      panel.mediaId = item.id;
      panel.url = "";
    } else {
      if (!resolved) {
        alert("Media is still loading.");
        return;
      }
      panel.url = resolved;
      panel.mediaId = null;
    }
  } else if (panel.type === "iframe" && item.type === "video") {
    if (!resolved) {
      alert("Media is still loading.");
      return;
    }
    panel.url = resolved;
    panel.mediaId = null;
  } else {
    alert("This media type does not match the selected panel.");
    return;
  }
  render();
}

async function addMediaUrl() {
  const url = elements.mediaUrl.value.trim();
  if (!url) return;
  const type = guessMediaType(url);
  if (!type) {
    alert("URL must be an image or video.");
    return;
  }
  state.media.unshift({
    id: crypto.randomUUID(),
    name: url.split("/").pop() || "Media URL",
    type,
    sourceType: "url",
    url,
  });
  elements.mediaUrl.value = "";
  render();
}

function guessMediaType(url) {
  const lower = url.toLowerCase();
  if (lower.match(/\.(png|jpg|jpeg|gif|webp|svg)$/)) return "image";
  if (lower.match(/\.(mp4|webm|ogg|mov)$/)) return "video";
  if (lower.startsWith("data:image")) return "image";
  if (lower.startsWith("data:video")) return "video";
  return null;
}

async function handleMediaUpload(event) {
  const files = Array.from(event.target.files || []);
  if (!files.length) return;
  for (const file of files) {
    const id = crypto.randomUUID();
    const type = file.type.startsWith("video") ? "video" : "image";
    if (type === "image" && file.size <= 1500000) {
      const dataUrl = await readAsDataUrl(file);
      state.media.unshift({
        id,
        name: file.name,
        type,
        sourceType: "data",
        url: dataUrl,
      });
    } else {
      await saveMediaBlob(id, file);
      const objectUrl = URL.createObjectURL(file);
      runtime.mediaUrls.set(id, objectUrl);
      state.media.unshift({
        id,
        name: file.name,
        type,
        sourceType: "blob",
      });
    }
  }
  event.target.value = "";
  render();
}

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

async function removeMedia(id) {
  state.media = state.media.filter((item) => item.id !== id);
  if (runtime.mediaUrls.has(id)) {
    URL.revokeObjectURL(runtime.mediaUrls.get(id));
    runtime.mediaUrls.delete(id);
  }
  await deleteMediaBlob(id);
  render();
}

function openMediaDb() {
  return new Promise((resolve) => {
    const request = indexedDB.open("liveStudioMedia", 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("media")) {
        db.createObjectStore("media");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => resolve(null);
  });
}

async function saveMediaBlob(id, file) {
  if (!runtime.mediaDb) return;
  await new Promise((resolve) => {
    const tx = runtime.mediaDb.transaction("media", "readwrite");
    tx.objectStore("media").put(file, id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

async function deleteMediaBlob(id) {
  if (!runtime.mediaDb) return;
  await new Promise((resolve) => {
    const tx = runtime.mediaDb.transaction("media", "readwrite");
    tx.objectStore("media").delete(id);
    tx.oncomplete = () => resolve();
    tx.onerror = () => resolve();
  });
}

async function hydrateMediaUrls() {
  if (!runtime.mediaDb) return;
  const blobItems = state.media.filter((item) => item.sourceType === "blob");
  for (const item of blobItems) {
    if (runtime.mediaUrls.has(item.id)) continue;
    const blob = await getMediaBlob(item.id);
    if (blob) {
      runtime.mediaUrls.set(item.id, URL.createObjectURL(blob));
    }
  }
}

function getMediaBlob(id) {
  return new Promise((resolve) => {
    if (!runtime.mediaDb) return resolve(null);
    const tx = runtime.mediaDb.transaction("media", "readonly");
    const request = tx.objectStore("media").get(id);
    request.onsuccess = () => resolve(request.result || null);
    request.onerror = () => resolve(null);
  });
}

function handleStorageEvent(event) {
  if (event.key !== STORAGE_KEY || !event.newValue) return;
  try {
    state = JSON.parse(event.newValue);
    render();
  } catch {
    // ignore
  }
}

window.addEventListener("storage", handleStorageEvent);
if (channel) {
  channel.addEventListener("message", (event) => {
    if (event.data?.type === "state") {
      state = event.data.state;
      render();
    }
    if (event.data?.type === "request-captures") {
      runtime.captures.forEach((stream, panelId) => {
        sendCaptureToProgram(panelId, stream);
      });
    }
  });
}

elements.addScene.addEventListener("click", addScene);
elements.renameScene.addEventListener("click", renameScene);
elements.deleteScene.addEventListener("click", deleteScene);
elements.exportScenes.addEventListener("click", exportScenes);
elements.importScenes.addEventListener("click", importScenes);
elements.obsSceneName?.addEventListener("input", () => {
  const scene = getSelectedScene();
  if (!scene) return;
  scene.obsSceneName = elements.obsSceneName.value;
  scheduleSave();
});
elements.useSceneName?.addEventListener("click", () => {
  const scene = getSelectedScene();
  if (!scene) return;
  scene.obsSceneName = scene.name;
  render();
});
elements.duplicateScene.addEventListener("click", duplicateScene);
elements.addPanel.addEventListener("click", () => addPanel());
elements.deletePanel.addEventListener("click", deletePanel);
elements.goLive.addEventListener("click", () => {
  if (state.selectedSceneId) {
    goLiveScene(state.selectedSceneId);
  }
});
elements.transitionLive.addEventListener("click", () => {
  if (state.selectedSceneId) {
    goLiveScene(state.selectedSceneId);
  }
});
elements.clearLive.addEventListener("click", clearLiveScene);
elements.openProgram.addEventListener("click", openProgramWindow);
elements.programMode.addEventListener("click", enterProgramMode);
elements.exitProgramMode.addEventListener("click", exitProgramMode);
elements.toggleProgramSize.addEventListener("click", toggleProgramSize);
elements.programOverlayHeader.addEventListener("mousedown", enableOverlayDrag);
elements.programOverlay.addEventListener("mousedown", enableOverlayResize);
elements.addMediaUrl.addEventListener("click", addMediaUrl);
elements.mediaUpload.addEventListener("change", handleMediaUpload);
elements.mediaUrl.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    addMediaUrl();
  }
});
elements.obsConnect?.addEventListener("click", connectOBS);
elements.obsDisconnect?.addEventListener("click", disconnectOBS);
elements.obsSync?.addEventListener("click", syncObsScenes);

document.querySelectorAll(".panel-library .pill").forEach((pill) => {
  pill.addEventListener("click", () => addPanel(pill.dataset.panel));
});

window.addEventListener("message", (event) => {
  if (event.data?.type === "request-captures") {
    runtime.captures.forEach((stream, panelId) => {
      sendCaptureToProgram(panelId, stream);
    });
  }
});

function exportScenes() {
  const payload = {
    version: 1,
    exportedAt: new Date().toISOString(),
    scenes: state.scenes,
    activeSceneId: state.activeSceneId,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "live-studio-scenes.json";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function importScenes() {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = "application/json";
  input.addEventListener("change", async () => {
    if (!input.files?.length) return;
    const file = input.files[0];
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      if (!data.scenes || !Array.isArray(data.scenes)) {
        alert("Invalid file.");
        return;
      }
      state.scenes = data.scenes;
      state.selectedSceneId = state.scenes[0]?.id || null;
      state.selectedPanelId = null;
      state.activeSceneId = data.activeSceneId || null;
      render();
    } catch {
      alert("Import failed.");
    }
  });
  input.click();
}

document.addEventListener("keydown", (event) => {
  if (event.target && ["INPUT", "TEXTAREA"].includes(event.target.tagName)) return;
  const key = event.key;
  if (key >= "1" && key <= "9") {
    const index = Number(key) - 1;
    if (state.scenes[index]) {
      goLiveScene(state.scenes[index].id);
    }
  }
});
