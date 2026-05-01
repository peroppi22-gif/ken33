const storageKey = "codex-mobile-settings-v1";

const commands = [
  {
    id: "demo_report",
    title: "デモ取引レポート",
    meta: "損益、利確、損切りライン",
    icon: "line-chart"
  },
  {
    id: "pullback_report",
    title: "押し目候補検索",
    meta: "監視リスト、候補、バックテスト",
    icon: "scan-search"
  },
  {
    id: "codex_usage",
    title: "Codex利用状況",
    meta: "利用量ダッシュボードを更新",
    icon: "gauge"
  },
  {
    id: "verify_opend",
    title: "OpenD接続確認",
    meta: "ログイン状態とAPI接続",
    icon: "plug-zap"
  }
];

const $ = (selector) => document.querySelector(selector);
const $$ = (selector) => Array.from(document.querySelectorAll(selector));

let settings = loadSettings();

function loadSettings() {
  const fallback = {
    owner: "",
    repo: "",
    token: "",
    label: "codex-mobile"
  };
  try {
    return { ...fallback, ...JSON.parse(localStorage.getItem(storageKey) || "{}") };
  } catch {
    return fallback;
  }
}

function saveSettings() {
  settings = {
    owner: $("#ownerInput").value.trim(),
    repo: $("#repoInput").value.trim(),
    token: $("#tokenInput").value.trim(),
    label: $("#labelInput").value.trim() || "codex-mobile"
  };
  localStorage.setItem(storageKey, JSON.stringify(settings));
  renderConnection();
  toast("保存しました");
}

function apiReady() {
  return Boolean(settings.owner && settings.repo && settings.token);
}

function apiBase() {
  return `https://api.github.com/repos/${encodeURIComponent(settings.owner)}/${encodeURIComponent(settings.repo)}`;
}

async function github(path, options = {}) {
  if (!apiReady()) {
    throw new Error("GitHub設定が未完了です");
  }
  const response = await fetch(`${apiBase()}${path}`, {
    ...options,
    headers: {
      "Accept": "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Authorization": `Bearer ${settings.token}`,
      "Content-Type": "application/json",
      ...(options.headers || {})
    }
  });

  if (!response.ok) {
    const text = await response.text();
    throw new Error(`${response.status} ${response.statusText}: ${text.slice(0, 240)}`);
  }

  if (response.status === 204) {
    return null;
  }
  return response.json();
}

async function ensureLabel(name, color, description) {
  try {
    await github("/labels", {
      method: "POST",
      body: JSON.stringify({ name, color, description })
    });
  } catch (error) {
    if (!String(error.message).includes("422")) {
      throw error;
    }
  }
}

function requestBody(payload) {
  return [
    "<!-- codex-mobile-request -->",
    "```json",
    JSON.stringify(payload, null, 2),
    "```"
  ].join("\n");
}

async function createRequest(command, title, text = "") {
  const requestId = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const payload = {
    version: 1,
    request_id: requestId,
    command,
    title,
    text,
    created_from: "mobile",
    created_at: new Date().toISOString()
  };

  await ensureLabel(settings.label, "0f766e", "Codex Mobile requests");
  await ensureLabel(`${settings.label}-pending`, "f59e0b", "Waiting for PC agent");
  await ensureLabel(`${settings.label}-done`, "10b981", "Finished by PC agent");
  await ensureLabel(`${settings.label}-error`, "ef4444", "Failed on PC agent");

  const issue = await github("/issues", {
    method: "POST",
    body: JSON.stringify({
      title: `[Codex Mobile] ${title}`,
      body: requestBody(payload),
      labels: [settings.label, `${settings.label}-pending`]
    })
  });
  toast("依頼を送信しました");
  await refreshHistory();
  return issue;
}

function parsePayload(body) {
  const match = String(body || "").match(/```json\s*([\s\S]*?)```/);
  if (!match) {
    return null;
  }
  try {
    return JSON.parse(match[1]);
  } catch {
    return null;
  }
}

function statusFromLabels(issue) {
  const labels = (issue.labels || []).map((label) => label.name);
  if (labels.includes(`${settings.label}-error`)) return "error";
  if (labels.includes(`${settings.label}-done`)) return "done";
  if (labels.includes(`${settings.label}-pending`)) return "pending";
  return issue.state === "closed" ? "done" : "pending";
}

function statusText(status) {
  return {
    done: "完了",
    error: "失敗",
    pending: "待機"
  }[status] || status;
}

function renderConnection() {
  $("#connectionState").textContent = apiReady() ? `${settings.owner}/${settings.repo}` : "未設定";
}

function renderCommands() {
  const grid = $("#commandGrid");
  grid.innerHTML = "";
  commands.forEach((command) => {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "command-button";
    button.innerHTML = `
      <span class="command-icon"><i data-lucide="${command.icon}"></i></span>
      <span class="command-body">
        <span class="command-title">${escapeHtml(command.title)}</span>
        <span class="command-meta">${escapeHtml(command.meta)}</span>
      </span>
      <span class="command-chevron"><i data-lucide="chevron-right"></i></span>
    `;
    button.addEventListener("click", async () => {
      await guarded(() => createRequest(command.id, command.title));
    });
    grid.appendChild(button);
  });
  renderIcons();
}

async function refreshHistory() {
  if (!apiReady()) {
    renderHistory([]);
    renderConnection();
    return;
  }
  const issues = await github(`/issues?state=all&labels=${encodeURIComponent(settings.label)}&sort=updated&direction=desc&per_page=30`);
  renderHistory(issues);
}

function renderHistory(issues) {
  const list = $("#historyList");
  const pending = issues.filter((issue) => statusFromLabels(issue) === "pending").length;
  $("#pendingCount").textContent = String(pending);
  $("#lastRefresh").textContent = new Date().toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit" });

  if (!issues.length) {
    list.innerHTML = `<div class="empty-state">履歴なし</div>`;
    return;
  }

  list.innerHTML = "";
  issues.forEach((issue) => {
    const payload = parsePayload(issue.body) || {};
    const status = statusFromLabels(issue);
    const item = document.createElement("button");
    item.type = "button";
    item.className = "history-item";
    item.innerHTML = `
      <span>
        <p class="history-title">${escapeHtml(payload.title || issue.title)}</p>
        <p class="history-meta">#${issue.number} / ${new Date(issue.updated_at).toLocaleString("ja-JP")}</p>
      </span>
      <span class="pill is-${status}">${statusText(status)}</span>
    `;
    item.addEventListener("click", () => window.open(issue.html_url, "_blank", "noopener"));
    list.appendChild(item);
  });
}

function bindNavigation() {
  $$(".nav-button").forEach((button) => {
    button.addEventListener("click", () => {
      const view = button.dataset.view;
      $$(".nav-button").forEach((nav) => nav.classList.toggle("is-active", nav === button));
      $$(".view").forEach((section) => section.classList.toggle("is-active", section.id === `view-${view}`));
      renderIcons();
    });
  });
}

function bindSettings() {
  $("#ownerInput").value = settings.owner;
  $("#repoInput").value = settings.repo;
  $("#tokenInput").value = settings.token;
  $("#labelInput").value = settings.label;
  $("#saveSettingsButton").addEventListener("click", saveSettings);
}

function bindActions() {
  $("#refreshButton").addEventListener("click", () => guarded(refreshHistory));
  $("#historyRefreshButton").addEventListener("click", () => guarded(refreshHistory));
  $("#openGitHubButton").addEventListener("click", () => {
    if (settings.owner && settings.repo) {
      window.open(`https://github.com/${settings.owner}/${settings.repo}/issues`, "_blank", "noopener");
    } else {
      toast("GitHub設定が未完了です");
    }
  });
  $("#sendNoteButton").addEventListener("click", async () => {
    const title = $("#noteTitle").value.trim() || "Codexへの依頼";
    const text = $("#noteText").value.trim();
    if (!text) {
      toast("内容を入力してください");
      return;
    }
    await guarded(async () => {
      await createRequest("codex_note", title, text);
      $("#noteText").value = "";
    });
  });
}

function toast(message) {
  const node = $("#toast");
  node.textContent = message;
  node.classList.add("is-visible");
  window.clearTimeout(toast.timer);
  toast.timer = window.setTimeout(() => node.classList.remove("is-visible"), 2200);
}

async function guarded(fn) {
  try {
    await fn();
  } catch (error) {
    console.error(error);
    toast(error.message || "処理に失敗しました");
  }
}

function renderIcons() {
  if (window.lucide) {
    window.lucide.createIcons();
  }
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (char) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;"
  }[char]));
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    navigator.serviceWorker.register("service-worker.js").catch(() => {});
  }
}

function init() {
  bindNavigation();
  bindSettings();
  bindActions();
  renderCommands();
  renderConnection();
  guarded(refreshHistory);
  registerServiceWorker();
  renderIcons();
}

document.addEventListener("DOMContentLoaded", init);
