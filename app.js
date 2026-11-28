const DB_NAME = "personal-message-journal";
const DB_VERSION = 1;
const STORE = "entries";
const messagesEl = document.getElementById("messages");
const input = document.getElementById("messageInput");
const composer = document.getElementById("composer");
const searchInput = document.getElementById("search");
const clearSearch = document.getElementById("clearSearch");
const toast = document.getElementById("toast");
const datePanel = document.getElementById("datePanel");
const dateFrom = document.getElementById("dateFrom");
const dateTo = document.getElementById("dateTo");
const dateRangeStatus = document.getElementById("dateRangeStatus");

let db;
let entries = [];
let toastTimer;

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        const store = database.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function storeEntry(entry) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).put(entry);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

function removeEntry(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, "readwrite");
    tx.objectStore(STORE).delete(id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

function loadEntries() {
  return new Promise((resolve, reject) => {
    const request = db.transaction(STORE, "readonly").objectStore(STORE).getAll();
    request.onsuccess = () => resolve(request.result.sort((a, b) => a.createdAt - b.createdAt));
    request.onerror = () => reject(request.error);
  });
}

function pad(value) { return String(value).padStart(2, "0"); }
function dateKey(date) {
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`;
}
function dateNumeric(date) {
  return `${pad(date.getDate())}-${pad(date.getMonth()+1)}-${date.getFullYear()}`;
}
function dateReadable(date) {
  const monthYear = new Intl.DateTimeFormat("en-US", { month:"long", year:"numeric" }).format(date);
  const weekday = new Intl.DateTimeFormat("en-US", { weekday:"long" }).format(date);
  return `${monthYear} ${weekday}`;
}
function timeString(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}
function showToast(message) {
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 1900);
}

function render() {
  const query = searchInput.value.trim().toLocaleLowerCase();
  const visible = entries.filter(entry => entry.text.toLocaleLowerCase().includes(query));
  messagesEl.replaceChildren();

  if (!visible.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const mark = document.createElement("div");
    mark.className = "empty-mark";
    mark.textContent = query ? "⌕" : "✳";
    const heading = document.createElement("h2");
    heading.textContent = query ? "No matching entries." : "Your journal starts here.";
    const paragraph = document.createElement("p");
    paragraph.textContent = query ? "Try another word or clear your search." : "Write a thought, record what happened, or leave yourself a note.";
    empty.append(mark, heading, paragraph);
    messagesEl.append(empty);
    return;
  }

  const groups = new Map();
  for (const entry of visible) {
    const date = new Date(entry.createdAt);
    const key = dateKey(date);
    if (!groups.has(key)) groups.set(key, { date, entries: [] });
    groups.get(key).entries.push(entry);
  }

  for (const group of groups.values()) {
    const section = document.createElement("section");
    section.className = "day-group";
    const heading = document.createElement("div");
    heading.className = "day-heading";
    heading.textContent = `${dateNumeric(group.date)} · ${dateReadable(group.date)}`;
    section.append(heading);

    for (const entry of group.entries) {
      const bubble = document.createElement("article");
      bubble.className = "message";
      const content = document.createElement("div");
      content.textContent = entry.text;
      const meta = document.createElement("div");
      meta.className = "message-time";
      const time = document.createElement("span");
      time.textContent = timeString(new Date(entry.createdAt));
      const actions = document.createElement("span");
      actions.className = "message-actions";
      const edit = document.createElement("button");
      edit.textContent = "Edit";
      edit.type = "button";
      edit.addEventListener("click", () => editEntry(entry));
      const remove = document.createElement("button");
      remove.textContent = "Delete";
      remove.type = "button";
      remove.addEventListener("click", () => deleteEntry(entry.id));
      actions.append(edit, remove);
      meta.append(time, actions);
      bubble.append(content, meta);
      section.append(bubble);
    }
    messagesEl.append(section);
  }

  if (!query) messagesEl.scrollTop = messagesEl.scrollHeight;
}

async function refresh() {
  entries = await loadEntries();
  render();
}

async function sendMessage(text) {
  const entry = { id: crypto.randomUUID(), text, createdAt: Date.now() };
  await storeEntry(entry);
  await refresh();
}

async function editEntry(entry) {
  const revised = prompt("Edit this entry:", entry.text);
  if (revised === null) return;
  if (!revised.trim()) {
    showToast("An entry cannot be empty.");
    return;
  }
  await storeEntry({ ...entry, text: revised.trim() });
  await refresh();
  showToast("Entry updated.");
}

async function deleteEntry(id) {
  if (!confirm("Delete this entry? This cannot be undone.")) return;
  await removeEntry(id);
  await refresh();
  showToast("Entry deleted.");
}

function copiedText() {
  // Each calendar day gets its own two-line heading, so multi-day copies stay clear.
  const groups = new Map();
  for (const entry of entries) {
    const date = new Date(entry.createdAt);
    const key = dateKey(date);
    if (!groups.has(key)) groups.set(key, { date, entries: [] });
    groups.get(key).entries.push(entry);
  }
  return [...groups.values()].map(group => {
    const heading = `${dateNumeric(group.date)}\n${dateReadable(group.date)}`;
    const body = group.entries.map(entry => `${timeString(new Date(entry.createdAt))} ${entry.text}`).join("\n");
    return `${heading}\n\n${body}`;
  }).join("\n\n\n");
}

async function writeClipboard(text) {
  try { await navigator.clipboard.writeText(text); return true; }
  catch {
    const temp = document.createElement("textarea");
    temp.value = text;
    temp.style.position = "fixed";
    temp.style.opacity = "0";
    document.body.append(temp);
    temp.select();
    const ok = document.execCommand("copy");
    temp.remove();
    return ok;
  }
}

async function copyAll() {
  if (!entries.length) { showToast("There are no entries to copy yet."); return; }
  const ok = await writeClipboard(copiedText());
  showToast(ok ? "All entries copied." : "Copy was blocked by the browser.");
}

async function copyToday() {
  const today = dateKey(new Date());
  const selected = entries.filter(entry => dateKey(new Date(entry.createdAt)) === today);
  if (!selected.length) { showToast("There are no entries from today to copy."); return; }
  const ok = await writeClipboard(copyTextForSelection(selected));
  showToast(ok ? `${selected.length} ${selected.length === 1 ? "entry" : "entries"} from today copied.` : "Copy was blocked by the browser.");
}

function inputDate(date) {
  return `${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`;
}

function copyTextForSelection(selected) {
  const groups = new Map();
  for (const entry of selected) {
    const date = new Date(entry.createdAt);
    const key = dateKey(date);
    if (!groups.has(key)) groups.set(key, { date, entries: [] });
    groups.get(key).entries.push(entry);
  }
  return [...groups.values()].map(group => {
    const heading = `${dateNumeric(group.date)}\n${dateReadable(group.date)}`;
    const body = group.entries.map(entry =>
      `${timeString(new Date(entry.createdAt))} ${entry.text}`
    ).join("\n");
    return `${heading}\n\n${body}`;
  }).join("\n\n\n");
}

function openDatePanel() {
  if (!entries.length) { showToast("There are no entries to copy yet."); return; }
  const times = entries.map(e => e.createdAt);
  const earliest = new Date(Math.min(...times));
  const latest = new Date(Math.max(...times));
  dateFrom.value = inputDate(earliest);
  dateTo.value = inputDate(latest);
  dateFrom.max = inputDate(latest);
  dateTo.max = inputDate(latest);
  dateTo.min = dateFrom.value;
  dateRangeStatus.textContent = `${entries.length} ${entries.length === 1 ? "entry" : "entries"} available`;
  datePanel.hidden = false;
  dateFrom.focus();
}

async function copyDateRange() {
  const from = dateFrom.value, to = dateTo.value;
  if (!from || !to) { dateRangeStatus.textContent = "Please choose both dates."; return; }
  if (to < from) { dateRangeStatus.textContent = "End date must be on or after start date."; return; }
  const [fy,fm,fd] = from.split("-").map(Number);
  const [ty,tm,td] = to.split("-").map(Number);
  const start = new Date(fy, fm-1, fd).getTime();
  const end = new Date(ty, tm-1, td+1).getTime();
  const selected = entries.filter(e => e.createdAt >= start && e.createdAt < end);
  if (!selected.length) { dateRangeStatus.textContent = "No entries found in that date range."; return; }
  const ok = await writeClipboard(copyTextForSelection(selected));
  if (ok) {
    showToast(`${selected.length} ${selected.length === 1 ? "entry" : "entries"} copied.`);
    datePanel.hidden = true;
  } else dateRangeStatus.textContent = "Your browser blocked copying. Try again.";
}

function exportText() {
  if (!entries.length) {
    showToast("There are no entries to export yet.");
    return;
  }
  const blob = new Blob([copiedText()], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `journal-${dateNumeric(new Date()).replaceAll("-", "")}.txt`;
  link.click();
  URL.revokeObjectURL(url);
  showToast("Text file exported.");
}

composer.addEventListener("submit", async event => {
  event.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  await sendMessage(text);
  input.value = "";
  input.style.height = "auto";
  input.focus();
});
input.addEventListener("keydown", event => {
  if (event.key === "Enter" && !event.shiftKey) {
    event.preventDefault();
    composer.requestSubmit();
  }
});
input.addEventListener("input", () => {
  input.style.height = "auto";
  input.style.height = `${Math.min(input.scrollHeight, 180)}px`;
});
searchInput.addEventListener("input", () => {
  clearSearch.hidden = !searchInput.value;
  render();
});
clearSearch.addEventListener("click", () => {
  searchInput.value = "";
  clearSearch.hidden = true;
  render();
});
document.getElementById("copyAll").addEventListener("click", copyAll);
document.getElementById("copyToday").addEventListener("click", copyToday);
document.getElementById("copyByDate").addEventListener("click", openDatePanel);
document.getElementById("closeDatePanel").addEventListener("click", () => { datePanel.hidden = true; });
document.getElementById("copyDateRange").addEventListener("click", copyDateRange);
dateFrom.addEventListener("change", () => {
  dateTo.min = dateFrom.value;
  if (dateTo.value && dateTo.value < dateFrom.value) dateTo.value = dateFrom.value;
});
dateTo.addEventListener("change", () => {
  if (dateFrom.value && dateTo.value < dateFrom.value) dateFrom.value = dateTo.value;
});
document.getElementById("exportTxt").addEventListener("click", exportText);

(async function init() {
  try {
    db = await openDatabase();
    await refresh();
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("./service-worker.js").catch(() => {});
    }
  } catch (error) {
    console.error(error);
    showToast("Could not open journal storage in this browser.");
  }
})();
