const STORAGE_KEY = "liveStudioState";
const CHANNEL_NAME = "live-studio";

const channel = "BroadcastChannel" in window ? new BroadcastChannel(CHANNEL_NAME) : null;

const programStage = document.getElementById("programStage");
const programEmpty = document.getElementById("programEmpty");
const runtime = {
  captures: new Map(),
  mediaUrls: new Map(),
  mediaDb: null,
  panelNodes: new Map(),
  panelData: new Map(),
};

let state = loadState();
let clockTimer = null;
initMediaLibrary().then(() => render());

function loadState() {
  const raw = localStorage.getItem(STORAGE_KEY);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function render() {
  clearClockTimer();

  const activeScene = state?.scenes?.find((scene) => scene.id === state.activeSceneId);
  if (!activeScene) {
    programEmpty.style.display = "block";
    return;
  }

  programEmpty.style.display = "none";
  const activeIds = new Set();
  activeScene.panels.forEach((panel) => {
    activeIds.add(panel.id);
    const node = upsertPanelNode(panel);
    if (node.parentElement !== programStage) {
      programStage.appendChild(node);
    }
  });

  for (const [panelId, node] of runtime.panelNodes.entries()) {
    if (!activeIds.has(panelId)) {
      node.remove();
      runtime.panelNodes.delete(panelId);
      runtime.panelData.delete(panelId);
    }
  }
}

function upsertPanelNode(panel) {
  let node = runtime.panelNodes.get(panel.id);
  if (!node) {
    node = document.createElement("div");
    runtime.panelNodes.set(panel.id, node);
  }
  node.className = `program-panel ${panel.type}`;
  node.style.gridColumn = `${panel.col} / span ${panel.w}`;
  node.style.gridRow = `${panel.row} / span ${panel.h}`;

  const prev = runtime.panelData.get(panel.id) || {};
  const signature = getPanelSignature(panel);
  if (prev.signature === signature) {
    return node;
  }
  runtime.panelData.set(panel.id, { signature });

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
    node.textContent = formatTime(new Date(), panel.format || "HH:mm:ss");
    clockTimer = setInterval(() => {
      node.textContent = formatTime(new Date(), panel.format || "HH:mm:ss");
    }, 1000);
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
        text.textContent = "No screen selected yet. Capture a Window or Screen for best results.";
        const button = document.createElement("button");
        button.textContent = "Select Window/Tab";
        button.addEventListener("click", () => requestCapture(panel.id));
        placeholder.appendChild(text);
      placeholder.appendChild(button);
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

function clearClockTimer() {
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
}

function resolvePanelUrl(panel) {
  if (panel.mediaId) {
    const cached = runtime.mediaUrls.get(panel.mediaId);
    if (cached) return cached;
    hydrateMediaUrl(panel.mediaId);
    return "";
  }
  return panel.url || "";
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
      hydrateAllMedia();
      render();
    }
    if (event.data?.type === "capture") {
      if (event.data.stream) {
        runtime.captures.set(event.data.panelId, event.data.stream);
      } else {
        runtime.captures.delete(event.data.panelId);
      }
      render();
    }
  });
}

window.addEventListener("message", (event) => {
  if (event.data?.type === "capture") {
    if (event.data.stream) {
      runtime.captures.set(event.data.panelId, event.data.stream);
    } else {
      runtime.captures.delete(event.data.panelId);
    }
    render();
  }
  if (event.data?.type === "request-captures") {
    if (window.opener) {
      window.opener.postMessage({ type: "request-captures" }, "*");
    }
  }
});

window.addEventListener("load", () => {
  if (window.opener) {
    window.opener.postMessage({ type: "request-captures" }, "*");
  }
});

async function initMediaLibrary() {
  runtime.mediaDb = await openMediaDb();
  await hydrateAllMedia();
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

async function hydrateAllMedia() {
  if (!runtime.mediaDb || !state?.media) return;
  const blobItems = state.media.filter((item) => item.sourceType === "blob");
  for (const item of blobItems) {
    await hydrateMediaUrl(item.id);
  }
}

async function hydrateMediaUrl(id) {
  if (!runtime.mediaDb || runtime.mediaUrls.has(id)) return;
  const blob = await getMediaBlob(id);
  if (blob) {
    runtime.mediaUrls.set(id, URL.createObjectURL(blob));
    render();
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

async function requestCapture(panelId) {
  try {
    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false });
    runtime.captures.set(panelId, stream);
    render();
  } catch {
    // ignore
  }
}
