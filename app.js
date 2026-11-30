const DB_NAME = "personal-message-journal";
const DB_VERSION = 4;
const STORE = "entries";
const TOMBSTONES = "tombstones";
const DEVICE_KEYS = "deviceKeys";
const EDIT_HISTORY = "editHistory";
const TRASH = "trash";
const DRAFTS = "drafts";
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
const navigationPanel = document.getElementById("navigationPanel");
const jumpDateInput = document.getElementById("jumpDate");
const filterFromInput = document.getElementById("filterFrom");
const filterToInput = document.getElementById("filterTo");
let searchMatchIds = [];
let activeMatchIndex = -1;
let dateFilterFrom = "";
let dateFilterTo = "";

let db;
let entries = [];
let toastTimer;
let selectionMode = false;
const selectedIds = new Set();

function openDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, DB_VERSION);
    request.onupgradeneeded = () => {
      const database = request.result;
      if (!database.objectStoreNames.contains(STORE)) {
        const store = database.createObjectStore(STORE, { keyPath: "id" });
        store.createIndex("createdAt", "createdAt");
      }
      if (!database.objectStoreNames.contains(TOMBSTONES)) {
        database.createObjectStore(TOMBSTONES, { keyPath: "id" });
      }
      if (!database.objectStoreNames.contains(DEVICE_KEYS)) {
        database.createObjectStore(DEVICE_KEYS, { keyPath: "userId" });
      }
      // Additive V5 stores. Existing entries, tombstones and CryptoKeys are untouched.
      if (!database.objectStoreNames.contains(EDIT_HISTORY)) {
        const history = database.createObjectStore(EDIT_HISTORY, { keyPath: "versionId" });
        history.createIndex("entryId", "entryId");
      }
      if (!database.objectStoreNames.contains(TRASH)) {
        const trash = database.createObjectStore(TRASH, { keyPath: "id" });
        trash.createIndex("deletedAt", "deletedAt");
      }
      if (!database.objectStoreNames.contains(DRAFTS)) {
        database.createObjectStore(DRAFTS, { keyPath: "key" });
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

function storeEntry(entry) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE, TOMBSTONES], "readwrite");
    tx.objectStore(STORE).put({ ...entry, updatedAt: entry.updatedAt || Date.now() });
    tx.objectStore(TOMBSTONES).delete(entry.id);
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
  });
}

function removeEntry(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE, TOMBSTONES, TRASH], "readwrite");
    const entryStore = tx.objectStore(STORE);
    const request = entryStore.get(id);
    request.onsuccess = () => {
      if (request.result) tx.objectStore(TRASH).put({ ...request.result, deletedAt: Date.now() });
      entryStore.delete(id);
      tx.objectStore(TOMBSTONES).put({ id, updatedAt: Date.now() });
    };
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Deletion was interrupted."));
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
  const visible = entries.filter(entry => {
    const date = dateKey(new Date(entry.createdAt));
    const textMatch = !query || entry.text.toLocaleLowerCase().includes(query);
    const fromMatch = !dateFilterFrom || date >= dateFilterFrom;
    const toMatch = !dateFilterTo || date <= dateFilterTo;
    return textMatch && fromMatch && toMatch;
  });
  searchMatchIds = query ? visible.map(entry => entry.id) : [];
  if (activeMatchIndex >= searchMatchIds.length) activeMatchIndex = searchMatchIds.length - 1;
  updateSearchControls();
  messagesEl.replaceChildren();
  updateSelectionUI(visible);

  if (!visible.length) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const mark = document.createElement("div"); mark.className = "empty-mark"; mark.textContent = query ? "⌕" : "✳";
    const heading = document.createElement("h2"); heading.textContent = query ? "No matching entries." : "Your journal starts here.";
    const paragraph = document.createElement("p"); paragraph.textContent = query ? "Try another word, change the date filter, or clear your search." : "Write a thought, record what happened, or leave yourself a note.";
    empty.append(mark, heading, paragraph); messagesEl.append(empty); return;
  }

  const groups = new Map();
  for (const entry of visible) {
    const date = new Date(entry.createdAt); const key = dateKey(date);
    if (!groups.has(key)) groups.set(key, { date, entries: [] });
    groups.get(key).entries.push(entry);
  }
  for (const [key, group] of groups) {
    const section = document.createElement("section"); section.className = "day-group";
    const heading = document.createElement("div"); heading.className = "day-heading"; heading.dataset.date = key;
    heading.textContent = `${dateNumeric(group.date)} · ${dateReadable(group.date)}`; section.append(heading);
    for (const entry of group.entries) {
      const bubble = document.createElement("article"); bubble.className = "message"; bubble.dataset.entryId = entry.id;
      if (selectedIds.has(entry.id)) bubble.classList.add("message-selected");
      if (query && entry.text.toLocaleLowerCase().includes(query)) bubble.classList.add("search-match");
      attachMessageSelection(bubble, entry, visible);
      const content = document.createElement("div");
      if (query) appendHighlightedText(content, entry.text, query); else content.textContent = entry.text;
      const meta = document.createElement("div"); meta.className = "message-time";
      const time = document.createElement("span"); time.textContent = timeString(new Date(entry.createdAt));
      const actions = document.createElement("span"); actions.className = "message-actions";
      if (!selectionMode) {
        const edit = document.createElement("button"); edit.textContent = "Edit"; edit.type = "button"; edit.addEventListener("click", () => editEntry(entry));
        const history = document.createElement("button"); history.textContent = "History"; history.type = "button"; history.addEventListener("click", () => showEditHistory(entry));
        const remove = document.createElement("button"); remove.textContent = "Delete"; remove.type = "button"; remove.addEventListener("click", () => deleteEntry(entry.id));
        actions.append(edit, history, remove);
      }
      meta.append(time, actions); bubble.append(content, meta); section.append(bubble);
    }
    messagesEl.append(section);
  }
  if (!query && !dateFilterFrom && !dateFilterTo) messagesEl.scrollTop = messagesEl.scrollHeight;
}

function appendHighlightedText(container, text, query) {
  const lower = text.toLocaleLowerCase(); let cursor = 0; let index;
  while ((index = lower.indexOf(query, cursor)) !== -1) {
    container.append(document.createTextNode(text.slice(cursor, index)));
    const mark = document.createElement("mark"); mark.className = "search-highlight"; mark.textContent = text.slice(index, index + query.length); container.append(mark);
    cursor = index + query.length;
  }
  container.append(document.createTextNode(text.slice(cursor)));
}

function updateSearchControls() {
  const count = document.getElementById("searchCount");
  const previous = document.getElementById("previousMatch");
  const next = document.getElementById("nextMatch");
  const hasQuery = !!searchInput.value.trim();
  count.textContent = hasQuery ? `${searchMatchIds.length} ${searchMatchIds.length === 1 ? "match" : "matches"}` : "";
  previous.hidden = next.hidden = !hasQuery || searchMatchIds.length === 0;
  previous.disabled = next.disabled = searchMatchIds.length === 0;
}

function navigateSearchMatch(direction) {
  if (!searchMatchIds.length) return;
  if (activeMatchIndex < 0) activeMatchIndex = direction > 0 ? -1 : 0;
  activeMatchIndex = (activeMatchIndex + direction + searchMatchIds.length) % searchMatchIds.length;
  const id = searchMatchIds[activeMatchIndex];
  const target = [...messagesEl.querySelectorAll(".message")].find(node => node.dataset.entryId === id);
  if (target) {
    target.scrollIntoView({ behavior: "smooth", block: "center" });
    target.classList.add("active-search-match");
    setTimeout(() => target.classList.remove("active-search-match"), 1100);
    document.getElementById("searchCount").textContent = `${activeMatchIndex + 1} of ${searchMatchIds.length}`;
  }
}

function jumpToDate() {
  const value = jumpDateInput.value;
  if (!value) return;
  dateFilterFrom = dateFilterTo = "";
  filterFromInput.value = filterToInput.value = "";
  searchInput.value = ""; clearSearch.hidden = true;
  render();
  const heading = messagesEl.querySelector(`.day-heading[data-date="${value}"]`);
  if (heading) { heading.scrollIntoView({ behavior: "smooth", block: "start" }); document.getElementById("navigationStatus").textContent = "Showing that day."; }
  else document.getElementById("navigationStatus").textContent = "No entries on that day.";
}

function updateSelectionUI(visibleEntries = entries) {
  const bar = document.getElementById("selectionBar");
  const count = selectedIds.size;
  bar.hidden = !selectionMode;
  document.getElementById("selectionCount").textContent = `${count} selected`;
  const visibleIds = visibleEntries.map(entry => entry.id);
  const allVisibleSelected = visibleIds.length > 0 && visibleIds.every(id => selectedIds.has(id));
  document.getElementById("selectVisible").textContent = allVisibleSelected ? "Deselect visible" : "Select visible";
  document.getElementById("copySelected").disabled = count === 0;
  document.getElementById("deleteSelected").disabled = count === 0;
}

function attachMessageSelection(bubble, entry, visibleEntries) {
  let holdTimer = null;
  let startX = 0;
  let startY = 0;
  let suppressClick = false;

  const cancelHold = () => {
    if (holdTimer !== null) clearTimeout(holdTimer);
    holdTimer = null;
  };

  bubble.addEventListener("pointerdown", event => {
    if (event.button !== 0) return;
    startX = event.clientX;
    startY = event.clientY;
    if (selectionMode) return;
    cancelHold();
    holdTimer = setTimeout(() => {
      holdTimer = null;
      selectionMode = true;
      selectedIds.add(entry.id);
      suppressClick = true;
      render();
    }, 500);
  });
  bubble.addEventListener("pointermove", event => {
    if (Math.abs(event.clientX - startX) > 10 || Math.abs(event.clientY - startY) > 10) cancelHold();
  });
  bubble.addEventListener("pointerup", cancelHold);
  bubble.addEventListener("pointercancel", cancelHold);
  bubble.addEventListener("pointerleave", cancelHold);
  bubble.addEventListener("click", event => {
    if (suppressClick) {
      suppressClick = false;
      event.preventDefault();
      event.stopPropagation();
      return;
    }
    if (!selectionMode) return;
    if (selectedIds.has(entry.id)) selectedIds.delete(entry.id);
    else selectedIds.add(entry.id);
    event.preventDefault();
    event.stopPropagation();
    render();
  });
  bubble.addEventListener("contextmenu", event => {
    if (selectionMode) event.preventDefault();
  });
}

function leaveSelectionMode() {
  selectionMode = false;
  selectedIds.clear();
  render();
}

function toggleVisibleSelection() {
  const query = searchInput.value.trim().toLocaleLowerCase();
  const visible = entries.filter(entry => entry.text.toLocaleLowerCase().includes(query));
  const allSelected = visible.length > 0 && visible.every(entry => selectedIds.has(entry.id));
  for (const entry of visible) {
    if (allSelected) selectedIds.delete(entry.id);
    else selectedIds.add(entry.id);
  }
  render();
}

async function copySelectedEntries() {
  const chosen = entries.filter(entry => selectedIds.has(entry.id));
  if (!chosen.length) return;
  const ok = await writeClipboard(copyTextForSelection(chosen));
  showToast(ok ? `${chosen.length} ${chosen.length === 1 ? "message" : "messages"} copied.` : "Copy was blocked by the browser.");
}

async function deleteSelectedEntries() {
  const ids = [...selectedIds];
  if (!ids.length) return;
  if (!confirm(`Delete ${ids.length} selected ${ids.length === 1 ? "message" : "messages"}? This deletion will sync to your other devices.`)) return;
  const timestamp = Date.now();
  await new Promise((resolve, reject) => {
    const tx = db.transaction([STORE, TOMBSTONES, TRASH], "readwrite");
    const entryStore = tx.objectStore(STORE);
    const tombstoneStore = tx.objectStore(TOMBSTONES);
    const trashStore = tx.objectStore(TRASH);
    for (const id of ids) {
      const request = entryStore.get(id);
      request.onsuccess = () => { if (request.result) trashStore.put({ ...request.result, deletedAt: timestamp }); };
      entryStore.delete(id);
      tombstoneStore.put({ id, updatedAt: timestamp });
    }
    tx.oncomplete = resolve;
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Deletion was interrupted."));
  });
  selectedIds.clear();
  await refresh();
  scheduleAutomaticSync(600);
  showToast(`${ids.length} ${ids.length === 1 ? "message" : "messages"} deleted.`);
}

async function refresh() {
  entries = await loadEntries();
  render();
}

async function sendMessage(text) {
  const entry = { id: crypto.randomUUID(), text, createdAt: Date.now() };
  await storeEntry(entry);
  await refresh();
  scheduleAutomaticSync(600);
}

async function editEntry(entry) {
  const revised = prompt("Edit this entry:", entry.text);
  if (revised === null) return;
  if (!revised.trim()) {
    showToast("An entry cannot be empty.");
    return;
  }
  await saveEditVersion(entry);
  await storeEntry({ ...entry, text: revised.trim(), updatedAt: Date.now() });
  await refresh();
  scheduleAutomaticSync(600);
  showToast("Entry updated. Previous version saved in history.");
}

async function deleteEntry(id) {
  if (!confirm("Delete this entry? This cannot be undone.")) return;
  await removeEntry(id);
  await refresh();
  scheduleAutomaticSync(600);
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
  clearTimeout(draftSaveTimer);
  input.value = "";
  input.style.height = "auto";
  await saveDraft("");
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
let draftSaveTimer;
input.addEventListener("input", () => {
  clearTimeout(draftSaveTimer);
  draftSaveTimer = setTimeout(() => saveDraft(input.value).catch(console.error), 250);
});
searchInput.addEventListener("input", () => {
  clearSearch.hidden = !searchInput.value;
  activeMatchIndex = -1;
  render();
});
clearSearch.addEventListener("click", () => {
  searchInput.value = "";
  clearSearch.hidden = true;
  activeMatchIndex = -1;
  render();
});
document.getElementById("previousMatch").addEventListener("click", () => navigateSearchMatch(-1));
document.getElementById("nextMatch").addEventListener("click", () => navigateSearchMatch(1));
document.getElementById("toggleDateFilter").addEventListener("click", () => {
  navigationPanel.hidden = !navigationPanel.hidden;
  document.getElementById("toggleDateFilter").setAttribute("aria-expanded", String(!navigationPanel.hidden));
});
document.getElementById("closeNavigationPanel").addEventListener("click", () => {
  navigationPanel.hidden = true; document.getElementById("toggleDateFilter").setAttribute("aria-expanded", "false");
});
jumpDateInput.addEventListener("change", jumpToDate);
document.getElementById("applyDateFilter").addEventListener("click", () => {
  dateFilterFrom = filterFromInput.value; dateFilterTo = filterToInput.value;
  if (dateFilterFrom && dateFilterTo && dateFilterTo < dateFilterFrom) { showToast("End date must be on or after start date."); return; }
  render(); document.getElementById("navigationStatus").textContent = `${searchMatchIds.length || entries.filter(e => (!dateFilterFrom || dateKey(new Date(e.createdAt)) >= dateFilterFrom) && (!dateFilterTo || dateKey(new Date(e.createdAt)) <= dateFilterTo)).length} entries in view.`;
});
document.getElementById("clearDateFilter").addEventListener("click", () => {
  dateFilterFrom = dateFilterTo = ""; filterFromInput.value = filterToInput.value = ""; render();
  document.getElementById("navigationStatus").textContent = "Date filter cleared.";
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
document.getElementById("doneSelecting").addEventListener("click", leaveSelectionMode);
document.getElementById("selectVisible").addEventListener("click", toggleVisibleSelection);
document.getElementById("copySelected").addEventListener("click", copySelectedEntries);
document.getElementById("deleteSelected").addEventListener("click", deleteSelectedEntries);


// --- Optional encrypted Supabase sync ---
const SUPABASE_URL = "https://rtbadogzrhjaewmqfsva.supabase.co";
const SUPABASE_PUBLISHABLE_KEY = "sb_publishable_H7H7zXbR1TSHucRMTr7USQ_6FSsAqK-";
const VAULT_CHECK_ID = "__journal_vault_check_v1__";
let supabaseClient = null;
let currentUser = null;
let encryptionKey = null;
let vaultSalt = null;
let cloudReady = false;
let syncInProgress = false;
let syncTimer = null;
let lastSuccessfulSync = 0;
const syncStatusEl = document.getElementById("syncStatus");

const cloudEls = {
  summary: document.getElementById("cloudSummaryStatus"),
  signedOut: document.getElementById("authSignedOut"),
  signedIn: document.getElementById("authSignedIn"),
  email: document.getElementById("authEmail"),
  password: document.getElementById("authPassword"),
  signedInEmail: document.getElementById("signedInEmail"),
  passphrase: document.getElementById("vaultPassphrase"),
  confirm: document.getElementById("vaultPassphraseConfirm"),
  confirmWrap: document.getElementById("confirmPassphraseWrap"),
  vaultStatus: document.getElementById("vaultStatus"),
  message: document.getElementById("cloudMessage"),
  unlock: document.getElementById("unlockVault"),
  sync: document.getElementById("syncNow"),
  remember: document.getElementById("rememberDevice"),
  forget: document.getElementById("forgetDevice")
};

function cloudMessage(message) { cloudEls.message.textContent = message; }
function setVaultState(message, unlocked = false) {
  cloudEls.vaultStatus.textContent = message;
  cloudEls.sync.disabled = !unlocked;
  cloudEls.summary.textContent = currentUser ? (unlocked ? "Encryption unlocked" : "Signed in · locked") : "Not connected";
}
function updateAuthUI() {
  const signedIn = !!currentUser;
  cloudEls.signedOut.hidden = signedIn;
  cloudEls.signedIn.hidden = !signedIn;
  if (signedIn) cloudEls.signedInEmail.textContent = currentUser.email || "Signed-in account";
  cloudEls.confirmWrap.hidden = true;
  cloudEls.confirm.value = "";
  if (!signedIn) {
    encryptionKey = null; vaultSalt = null; cloudReady = false;
    setVaultState("Sign in, then set up or unlock encryption.", false);
  } else {
    setVaultState("Encryption is locked on this device.", false);
  }
}

async function loadSupabaseSdk() {
  // Load the ESM build. The old classic-script CDN build declares a global
  // `supabase` identifier and can collide when a fallback is attempted.
  // Dynamic import keeps the SDK out of the page's global lexical scope.
  try {
    return await import("https://esm.sh/@supabase/supabase-js@2");
  } catch (firstError) {
    console.warn("Supabase ESM CDN fallback:", firstError);
    return await import("https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2/+esm");
  }
}

async function initSupabase() {
  try {
    // Import the ESM package; do not inject a classic script or rely on a global.
    const sdk = await loadSupabaseSdk();
    if (typeof sdk.createClient !== "function") {
      throw new Error("The Supabase module loaded, but createClient was not exported.");
    }
    supabaseClient = sdk.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true }
    });
    const { data, error } = await supabaseClient.auth.getSession();
    if (error) throw error;
    currentUser = data.session?.user || null;
    updateAuthUI();
    supabaseClient.auth.onAuthStateChange(async (_event, session) => {
      // getSession() above handles the initial session; avoid racing a second restore.
      if (_event === "INITIAL_SESSION") return;
      currentUser = session?.user || null;
      encryptionKey = null; vaultSalt = null; cloudReady = false; clearTimeout(syncTimer);
      syncStatusEl.textContent = "Automatic sync is inactive until encryption is unlocked.";
      updateAuthUI();
      if (currentUser) {
        cloudMessage("Signed in. Checking this device for a remembered encryption key…");
        await restoreRememberedKey();
      } else cloudMessage("You are signed out. Your local journal is still available on this device.");
    });
    if (currentUser) {
      cloudMessage("Signed in. Checking this device for a remembered encryption key…");
      await restoreRememberedKey();
    }
  } catch (error) {
    console.error("Supabase initialisation:", error);
    cloudMessage(`Cloud setup failed: ${error.message || error}. Your local journal still works. If the message mentions a CDN, the browser or network may be blocking that library.`);
  }
}

async function signUp() {
  if (!supabaseClient) { cloudMessage("Cloud connection is not ready. Check your internet connection and reload."); return; }
  const email = cloudEls.email.value.trim();
  const password = cloudEls.password.value;
  if (!email || password.length < 6) { cloudMessage("Enter an email address and a password of at least 6 characters."); return; }
  cloudMessage("Creating your account…");
  const { data, error } = await supabaseClient.auth.signUp({ email, password });
  if (error) { cloudMessage(error.message); return; }
  if (data.session) {
    currentUser = data.user; updateAuthUI();
    cloudMessage("Account created and signed in. Set up your encryption passphrase next.");
  } else {
    cloudMessage("Account request received. Check your email for a confirmation link, then return here and sign in.");
  }
}

async function signIn() {
  if (!supabaseClient) { cloudMessage("Cloud connection is not ready. Check your internet connection and reload."); return; }
  const email = cloudEls.email.value.trim();
  const password = cloudEls.password.value;
  if (!email || !password) { cloudMessage("Enter your email address and account password."); return; }
  cloudMessage("Signing in…");
  const { data, error } = await supabaseClient.auth.signInWithPassword({ email, password });
  if (error) { cloudMessage(error.message); return; }
  currentUser = data.user; updateAuthUI();
  cloudMessage("Signed in. Set up or unlock your encryption passphrase to continue.");
}

function deviceKeyTransaction(mode, userId, value) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DEVICE_KEYS, mode);
    const store = tx.objectStore(DEVICE_KEYS);
    let request;
    if (mode === "readonly") request = store.get(userId);
    else if (value === null) request = store.delete(userId);
    else request = store.put({ userId, key: value, savedAt: Date.now() });
    tx.oncomplete = () => resolve(request?.result || null);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Device-key storage was interrupted."));
  });
}

async function rememberCurrentKey() {
  if (!currentUser || !encryptionKey) return;
  if (cloudEls.remember.checked) {
    await deviceKeyTransaction("readwrite", currentUser.id, encryptionKey);
    cloudMessage("Encryption unlocked. This device will remember it for future visits.");
  } else {
    await deviceKeyTransaction("readwrite", currentUser.id, null);
    cloudMessage("Encryption unlocked for this session only. This device will not remember the key.");
  }
  cloudEls.forget.hidden = !cloudEls.remember.checked;
}

async function restoreRememberedKey() {
  if (!currentUser || !db) return;
  try {
    const saved = await deviceKeyTransaction("readonly", currentUser.id);
    if (!saved?.key) {
      cloudEls.remember.checked = false;
      cloudEls.forget.hidden = true;
      setVaultState("Encryption is locked on this device.", false);
      cloudMessage("Signed in. Enter your encryption passphrase to unlock this device.");
      return;
    }
    // Verify the locally stored, non-extractable CryptoKey against the cloud vault check.
    const { data: checkRow, error } = await supabaseClient.from("journal_entries")
      .select("ciphertext,iv").eq("user_id", currentUser.id)
      .eq("entry_id", VAULT_CHECK_ID).maybeSingle();
    if (error) throw error;
    if (!checkRow) throw new Error("The cloud encryption verification record is missing.");
    encryptionKey = saved.key;
    const verified = await decryptPayload(checkRow.ciphertext, checkRow.iv);
    if (verified?.check !== "personal-message-journal-vault-v1") throw new Error("The remembered key did not pass verification.");
    const { data: vault, error: vaultError } = await supabaseClient.from("journal_vault")
      .select("encryption_salt").eq("user_id", currentUser.id).maybeSingle();
    if (vaultError) throw vaultError;
    if (!vault) throw new Error("The cloud encryption vault is missing.");
    vaultSalt = base64ToBytes(vault.encryption_salt);
    cloudReady = true;
    cloudEls.remember.checked = true;
    cloudEls.forget.hidden = false;
    setVaultState("Encryption remembered and unlocked on this device.", true);
    cloudMessage("This device is unlocked. Automatic sync is enabled while the journal is open.");
    startAutomaticSync();
    scheduleAutomaticSync(700);
  } catch (error) {
    encryptionKey = null; vaultSalt = null; cloudReady = false;
    setVaultState("Encryption is locked on this device.", false);
    cloudMessage(`Could not restore the remembered key: ${error.message || error}. Enter your passphrase to unlock manually.`);
  }
}

function bytesToBase64(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}
function base64ToBytes(value) {
  const binary = atob(value);
  return Uint8Array.from(binary, char => char.charCodeAt(0));
}
async function deriveEncryptionKey(passphrase, saltBytes) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(passphrase), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt: saltBytes, iterations: 310000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"]
  );
}
async function encryptPayload(value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = new TextEncoder().encode(JSON.stringify(value));
  const encrypted = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, encryptionKey, plaintext);
  return { ciphertext: bytesToBase64(new Uint8Array(encrypted)), iv: bytesToBase64(iv) };
}
async function decryptPayload(ciphertext, iv) {
  const decrypted = await crypto.subtle.decrypt({ name: "AES-GCM", iv: base64ToBytes(iv) }, encryptionKey, base64ToBytes(ciphertext));
  return JSON.parse(new TextDecoder().decode(decrypted));
}

async function unlockVault() {
  if (!currentUser || !supabaseClient) { cloudMessage("Sign in first."); return; }
  const passphrase = cloudEls.passphrase.value;
  if (passphrase.length < 12) { cloudMessage("Choose an encryption passphrase at least 12 characters long. A longer, unique passphrase is better."); return; }
  cloudEls.unlock.disabled = true;
  cloudMessage("Checking your encryption setup…");
  try {
    let { data: vault, error } = await supabaseClient.from("journal_vault").select("encryption_salt").eq("user_id", currentUser.id).maybeSingle();
    if (error) throw error;
    if (!vault) {
      const confirmation = cloudEls.confirm.value;
      if (confirmation !== passphrase) {
        cloudEls.confirmWrap.hidden = false;
        throw new Error("This account has no encryption vault yet. Enter the passphrase again in Confirm passphrase, then select Set up / unlock encryption.");
      }
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const saltText = bytesToBase64(salt);
      const { error: insertError } = await supabaseClient.from("journal_vault").insert({ user_id: currentUser.id, encryption_salt: saltText });
      if (insertError) throw insertError;
      vault = { encryption_salt: saltText };
      vaultSalt = salt;
      encryptionKey = await deriveEncryptionKey(passphrase, salt);
      const check = await encryptPayload({ check: "personal-message-journal-vault-v1" });
      const { error: checkError } = await supabaseClient.from("journal_entries").upsert({ user_id: currentUser.id, entry_id: VAULT_CHECK_ID, ciphertext: check.ciphertext, iv: check.iv, updated_at: new Date().toISOString(), deleted_at: null });
      if (checkError) throw checkError;
    } else {
      vaultSalt = base64ToBytes(vault.encryption_salt);
      encryptionKey = await deriveEncryptionKey(passphrase, vaultSalt);
      const { data: checkRow, error: checkFetchError } = await supabaseClient.from("journal_entries").select("ciphertext,iv").eq("user_id", currentUser.id).eq("entry_id", VAULT_CHECK_ID).maybeSingle();
      if (checkFetchError) throw checkFetchError;
      if (!checkRow) throw new Error("The encryption verification record is missing. Stop here and contact me before changing anything.");
      let checkValue;
      try { checkValue = await decryptPayload(checkRow.ciphertext, checkRow.iv); }
      catch { throw new Error("That encryption passphrase did not unlock this journal. Try again. Do not reset or replace the vault."); }
      if (checkValue.check !== "personal-message-journal-vault-v1") throw new Error("Encryption verification failed. No journal data was changed.");
    }
    cloudEls.passphrase.value = ""; cloudEls.confirm.value = ""; cloudEls.confirmWrap.hidden = true;
    cloudReady = true;
    await rememberCurrentKey();
    setVaultState(cloudEls.remember.checked ? "Encryption remembered and unlocked on this device." : "Encryption unlocked for this session.", true);
    cloudMessage(cloudEls.remember.checked
      ? "Encryption is ready and this device will remember it. Automatic sync is enabled while the journal is open."
      : "Encryption is ready for this session. Automatic sync is enabled until you close or reload this session.");
    startAutomaticSync();
    scheduleAutomaticSync(500);
  } catch (error) {
    console.error(error);
    cloudMessage(error.message || "Could not unlock encryption.");
    if (error.message?.includes("no encryption vault yet")) cloudEls.confirmWrap.hidden = false;
  } finally { cloudEls.unlock.disabled = false; }
}

function loadTombstones() {
  return new Promise((resolve, reject) => {
    const request = db.transaction(TOMBSTONES, "readonly").objectStore(TOMBSTONES).getAll();
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
function saveTombstone(item) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(TOMBSTONES, "readwrite");
    tx.objectStore(TOMBSTONES).put(item);
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
}
async function fetchAllRemoteRows() {
  const pageSize = 1000;
  const rows = [];
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await supabaseClient.from("journal_entries")
      .select("entry_id,ciphertext,iv,updated_at,deleted_at")
      .eq("user_id", currentUser.id)
      .order("entry_id", { ascending: true })
      .range(from, from + pageSize - 1);
    if (error) throw error;
    rows.push(...(data || []));
    if (!data || data.length < pageSize) break;
  }
  return rows;
}

async function syncNow(options = {}) {
  const quiet = options.quiet === true;
  if (syncInProgress) return;
  if (!currentUser || !cloudReady || !encryptionKey) {
    if (!quiet) cloudMessage("Sign in and unlock encryption first.");
    return;
  }
  syncInProgress = true;
  cloudEls.sync.disabled = true;
  syncStatusEl.textContent = "Syncing with your other devices…";
  if (!quiet) cloudMessage("Synchronising encrypted entries in both directions… Please keep this page open.");
  try {
    const [localEntries, localTombstones, remoteRows] = await Promise.all([
      loadEntries(), loadTombstones(), fetchAllRemoteRows()
    ]);
    const remote = new Map((remoteRows || []).filter(row => row.entry_id !== VAULT_CHECK_ID).map(row => [row.entry_id, row]));
    const localMap = new Map(localEntries.map(entry => [entry.id, entry]));
    const tombMap = new Map(localTombstones.map(item => [item.id, item]));
    const allIds = new Set([...localMap.keys(), ...tombMap.keys(), ...remote.keys()]);
    let uploaded = 0, downloaded = 0, deleted = 0, unchanged = 0;

    for (const id of allIds) {
      const local = localMap.get(id);
      const tomb = tombMap.get(id);
      const remoteRow = remote.get(id);
      const localTime = local ? Number(local.updatedAt || local.createdAt) : -1;
      const tombTime = tomb ? Number(tomb.updatedAt) : -1;
      const remoteTime = remoteRow ? new Date(remoteRow.updated_at).getTime() : -1;
      const remoteDeleteTime = remoteRow?.deleted_at ? new Date(remoteRow.deleted_at).getTime() : -1;

      // Deletion is permanent for an entry ID. This deliberately takes
      // precedence over edits on another device, avoiding resurrection
      // caused by stale offline copies or device-clock differences.
      if (tomb || remoteDeleteTime >= 0) {
        const deletionTime = Math.max(tombTime, remoteDeleteTime, remoteTime, 0);
        if (local) await removeLocalOnly(id);
        if (!tomb || tombTime !== deletionTime) await saveTombstone({ id, updatedAt: deletionTime });
        if (!remoteRow || remoteDeleteTime < deletionTime) {
          await upsertRemoteTombstone(id, deletionTime);
          uploaded++;
        } else unchanged++;
        deleted++;
        continue;
      }

      if (!local && remoteRow) {
        const decoded = await decryptPayload(remoteRow.ciphertext, remoteRow.iv);
        if (!decoded || decoded.id !== id || typeof decoded.text !== "string") throw new Error(`Cloud entry ${id} could not be validated. Sync stopped to protect your local data.`);
        await storeEntry({ ...decoded, updatedAt: remoteTime });
        downloaded++;
      } else if (local && !remoteRow) {
        const encrypted = await encryptPayload({ id: local.id, text: local.text, createdAt: local.createdAt, updatedAt: localTime });
        const { error: upsertError } = await supabaseClient.from("journal_entries").upsert({ user_id: currentUser.id, entry_id: id, ciphertext: encrypted.ciphertext, iv: encrypted.iv, updated_at: new Date(localTime).toISOString(), deleted_at: null });
        if (upsertError) throw upsertError;
        uploaded++;
      } else if (local && remoteRow) {
        if (remoteTime > localTime) {
          const decoded = await decryptPayload(remoteRow.ciphertext, remoteRow.iv);
          if (!decoded || decoded.id !== id || typeof decoded.text !== "string") throw new Error(`Cloud entry ${id} could not be validated. Sync stopped to protect your local data.`);
          await storeEntry({ ...decoded, updatedAt: remoteTime });
          downloaded++;
        } else if (localTime > remoteTime) {
          const encrypted = await encryptPayload({ id: local.id, text: local.text, createdAt: local.createdAt, updatedAt: localTime });
          const { error: upsertError } = await supabaseClient.from("journal_entries").upsert({ user_id: currentUser.id, entry_id: id, ciphertext: encrypted.ciphertext, iv: encrypted.iv, updated_at: new Date(localTime).toISOString(), deleted_at: null });
          if (upsertError) throw upsertError;
          uploaded++;
        } else unchanged++;
      }
    }
    await refresh();
    lastSuccessfulSync = Date.now();
    syncStatusEl.textContent = `Last synced ${new Date(lastSuccessfulSync).toLocaleTimeString([], {hour:"2-digit", minute:"2-digit"})}. ${uploaded} uploaded · ${downloaded} downloaded · ${deleted} deletions checked.`;
    if (!quiet) {
      cloudMessage(`Sync complete: ${uploaded} uploaded, ${downloaded} downloaded, ${deleted} deletions enforced. ${unchanged} unchanged. Deletions take precedence and will not be restored by an older offline copy.`);
      showToast("Journal synchronised.");
    }
  } catch (error) {
    console.error("Sync error:", error);
    syncStatusEl.textContent = `Sync issue: ${error.message || "unknown error"}. Local entries are safe; retrying automatically.`;
    if (!quiet) cloudMessage(`Sync stopped: ${error.message || "unknown error"}. Your local journal has been retained.`);
  } finally {
    syncInProgress = false;
    cloudEls.sync.disabled = !cloudReady;
  }
}

function removeLocalOnly(id) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction([STORE, TRASH], "readwrite");
    const store = tx.objectStore(STORE);
    const request = store.get(id);
    request.onsuccess = () => {
      if (request.result) tx.objectStore(TRASH).put({ ...request.result, deletedAt: Date.now(), source: "synced-deletion" });
      store.delete(id);
    };
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error("Local deletion was interrupted."));
  });
}
function scheduleAutomaticSync(delay = 900) {
  if (!cloudReady || !currentUser) return;
  clearTimeout(syncTimer);
  syncTimer = setTimeout(() => syncNow({ quiet: true }), delay);
}
function startAutomaticSync() {
  if (!cloudReady || !currentUser) return;
  syncStatusEl.textContent = "Automatic sync is active. Checking every 15 seconds while this page is open.";
  scheduleAutomaticSync(700);
}
window.addEventListener("online", () => scheduleAutomaticSync(300));
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") scheduleAutomaticSync(250);
});
window.addEventListener("focus", () => scheduleAutomaticSync(250));
setInterval(() => {
  if (document.visibilityState === "visible" && navigator.onLine) scheduleAutomaticSync(100);
}, 15000);

async function upsertRemoteTombstone(id, timestamp) {
  const { error } = await supabaseClient.from("journal_entries").upsert({ user_id: currentUser.id, entry_id: id, ciphertext: "", iv: "", updated_at: new Date(timestamp).toISOString(), deleted_at: new Date(timestamp).toISOString() });
  if (error) throw error;
}

// --- V5 local archive, encrypted backup, draft and edit history ---
function readStoreAll(storeName) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(storeName, "readonly").objectStore(storeName).getAll();
    request.onsuccess = () => resolve(request.result || []);
    request.onerror = () => reject(request.error);
  });
}
function saveDraft(text) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(DRAFTS, "readwrite");
    if (text) tx.objectStore(DRAFTS).put({ key: "composer", text, savedAt: Date.now() });
    else tx.objectStore(DRAFTS).delete("composer");
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
}
async function loadDraft() {
  return new Promise((resolve, reject) => {
    const request = db.transaction(DRAFTS, "readonly").objectStore(DRAFTS).get("composer");
    request.onsuccess = () => resolve(request.result?.text || "");
    request.onerror = () => reject(request.error);
  });
}
function saveEditVersion(entry) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction(EDIT_HISTORY, "readwrite");
    tx.objectStore(EDIT_HISTORY).put({
      versionId: `${entry.id}:${Date.now()}:${crypto.randomUUID()}`,
      entryId: entry.id, text: entry.text, createdAt: entry.createdAt,
      updatedAt: entry.updatedAt || entry.createdAt, savedAt: Date.now()
    });
    tx.oncomplete = resolve; tx.onerror = () => reject(tx.error);
  });
}
function getEditHistory(entryId) {
  return new Promise((resolve, reject) => {
    const request = db.transaction(EDIT_HISTORY, "readonly").objectStore(EDIT_HISTORY).index("entryId").getAll(entryId);
    request.onsuccess = () => resolve((request.result || []).sort((a,b) => b.savedAt-a.savedAt));
    request.onerror = () => reject(request.error);
  });
}
async function showEditHistory(entry) {
  setSettingsOpen(true);
  const versions = await getEditHistory(entry.id);
  const panel = document.getElementById("historyPanel");
  const list = document.getElementById("historyList");
  list.replaceChildren();
  const current = document.createElement("p");
  current.className = "archive-note";
  current.textContent = "Current version is shown first. Previous versions are stored on this device and included in encrypted backups.";
  list.append(current);
  const currentCard = document.createElement("article");
  currentCard.className = "archive-card";
  const currentLabel = document.createElement("strong"); currentLabel.textContent = "Current version";
  const currentText = document.createElement("p"); currentText.textContent = entry.text;
  currentCard.append(currentLabel,currentText); list.append(currentCard);
  if (!versions.length) {
    const none = document.createElement("p"); none.className="archive-note"; none.textContent="No previous versions yet."; list.append(none);
  }
  for (const version of versions) {
    const card = document.createElement("article"); card.className="archive-card";
    const label=document.createElement("strong"); label.textContent=`Previous version · ${new Date(version.savedAt).toLocaleString()}`;
    const text=document.createElement("p"); text.textContent=version.text;
    const restore=document.createElement("button"); restore.type="button"; restore.className="button secondary"; restore.textContent="Restore this text";
    restore.addEventListener("click", async () => {
      if (!confirm("Replace the current entry with this previous version? The current text will first be saved in history.")) return;
      await saveEditVersion(entry);
      await storeEntry({ ...entry, text: version.text, updatedAt: Date.now() });
      await refresh(); panel.hidden=true; scheduleAutomaticSync(600); showToast("Previous version restored.");
    });
    card.append(label,text,restore); list.append(card);
  }
  panel.hidden=false;
}
async function loadTrash() {
  return (await readStoreAll(TRASH)).sort((a,b)=>(b.deletedAt||0)-(a.deletedAt||0));
}
async function showTrash() {
  const panel=document.getElementById("trashPanel"), list=document.getElementById("trashList");
  list.replaceChildren();
  const items=await loadTrash();
  if (!items.length) {
    const empty=document.createElement("p"); empty.className="archive-note"; empty.textContent="Trash is empty on this device."; list.append(empty);
  }
  for (const item of items) {
    const card=document.createElement("article"); card.className="archive-card";
    const label=document.createElement("strong"); label.textContent=`Deleted ${new Date(item.deletedAt||Date.now()).toLocaleString()}`;
    const body=document.createElement("p"); body.textContent=item.text;
    const restore=document.createElement("button"); restore.type="button"; restore.className="button secondary"; restore.textContent="Restore as new entry";
    restore.addEventListener("click", async()=>{
      if (!confirm("Restore this message as a new entry? Its original deletion record will remain, so other devices will not resurrect the old copy.")) return;
      const restored={ id:crypto.randomUUID(), text:item.text, createdAt:item.createdAt, updatedAt:Date.now() };
      await storeEntry(restored);
      await new Promise((resolve,reject)=>{const tx=db.transaction(TRASH,"readwrite");tx.objectStore(TRASH).delete(item.id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
      await refresh(); await showTrash(); scheduleAutomaticSync(600); showToast("Restored as a new entry.");
    });
    const purge=document.createElement("button"); purge.type="button"; purge.className="text-button"; purge.textContent="Remove from trash permanently";
    purge.addEventListener("click",async()=>{
      if(!confirm("Permanently remove this trashed copy from this device? The synced deletion record will remain.")) return;
      await new Promise((resolve,reject)=>{const tx=db.transaction(TRASH,"readwrite");tx.objectStore(TRASH).delete(item.id);tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);});
      await showTrash(); showToast("Trashed copy removed.");
    });
    card.append(label,body,restore,purge); list.append(card);
  }
  panel.hidden=false;
}
function backupKey(passphrase,salt) {
  return crypto.subtle.importKey("raw",new TextEncoder().encode(passphrase),"PBKDF2",false,["deriveKey"])
    .then(material=>crypto.subtle.deriveKey({name:"PBKDF2",salt,iterations:310000,hash:"SHA-256"},material,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]));
}
async function makeEncryptedBackup() {
  const pass=prompt("Create a backup password (at least 12 characters). Keep it safe; it is separate from your cloud encryption passphrase.");
  if(pass===null)return;
  if(pass.length<12){showToast("Backup password must be at least 12 characters.");return;}
  const confirmPass=prompt("Enter the backup password again.");
  if(confirmPass===null)return;
  if(pass!==confirmPass){showToast("The passwords did not match.");return;}
  try {
    const [allEntries,tombstones,trash,history,drafts]=await Promise.all([
      readStoreAll(STORE),readStoreAll(TOMBSTONES),readStoreAll(TRASH),readStoreAll(EDIT_HISTORY),readStoreAll(DRAFTS)
    ]);
    const payload={format:"personal-message-journal-backup",version:1,createdAt:new Date().toISOString(),entries:allEntries,tombstones,trash,editHistory:history,drafts};
    const salt=crypto.getRandomValues(new Uint8Array(16)),iv=crypto.getRandomValues(new Uint8Array(12));
    const key=await backupKey(pass,salt);
    const cipher=await crypto.subtle.encrypt({name:"AES-GCM",iv},key,new TextEncoder().encode(JSON.stringify(payload)));
    const envelope={format:"PMJ-ENCRYPTED-BACKUP",version:1,kdf:"PBKDF2-SHA256",iterations:310000,salt:bytesToBase64(salt),iv:bytesToBase64(iv),ciphertext:bytesToBase64(new Uint8Array(cipher))};
    const blob=new Blob([JSON.stringify(envelope)],{type:"application/vnd.personal-message-journal.backup+json"});
    const url=URL.createObjectURL(blob),link=document.createElement("a");link.href=url;link.download=`journal-backup-${dateNumeric(new Date()).replaceAll("-","")}.pmjbackup`;link.click();setTimeout(()=>URL.revokeObjectURL(url),1000);
    showToast("Encrypted backup created.");
  } catch(error){console.error(error);showToast(`Backup failed: ${error.message||error}`);}
}
async function restoreEncryptedBackup(file) {
  if(!file)return;
  const pass=prompt("Enter the backup password."); if(pass===null)return;
  try {
    const envelope=JSON.parse(await file.text());
    if(envelope.format!=="PMJ-ENCRYPTED-BACKUP"||envelope.version!==1)throw new Error("This is not a supported journal backup.");
    const key=await backupKey(pass,base64ToBytes(envelope.salt));
    const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv:base64ToBytes(envelope.iv)},key,base64ToBytes(envelope.ciphertext));
    const payload=JSON.parse(new TextDecoder().decode(plain));
    if(payload.format!=="personal-message-journal-backup"||!Array.isArray(payload.entries)||!Array.isArray(payload.tombstones)||!Array.isArray(payload.trash)||!Array.isArray(payload.editHistory)||!Array.isArray(payload.drafts))throw new Error("Backup contents are incomplete or invalid.");
    if(!confirm(`Verified backup from ${payload.createdAt||"an unknown date"}. Merge its data into this device? Existing entries will not be replaced by older copies, and deletion records take precedence.`))return;
    await new Promise((resolve,reject)=>{
      const tx=db.transaction([STORE,TOMBSTONES,TRASH,EDIT_HISTORY,DRAFTS],"readwrite");
      const entriesStore=tx.objectStore(STORE), tombStore=tx.objectStore(TOMBSTONES), trashStore=tx.objectStore(TRASH), histStore=tx.objectStore(EDIT_HISTORY), draftStore=tx.objectStore(DRAFTS);
      const incomingTombs=new Set(payload.tombstones.map(t=>t.id));
      for(const tomb of payload.tombstones){tombStore.put(tomb);entriesStore.delete(tomb.id);}
      for(const entry of payload.entries){if(incomingTombs.has(entry.id))continue;const req=tombStore.get(entry.id);req.onsuccess=()=>{if(!req.result) {const existingReq=entriesStore.get(entry.id);existingReq.onsuccess=()=>{if(!existingReq.result||Number(entry.updatedAt||entry.createdAt)>Number(existingReq.result.updatedAt||existingReq.result.createdAt))entriesStore.put(entry);};}};}
      for(const item of payload.trash)trashStore.put(item);
      for(const version of payload.editHistory)histStore.put(version);
      for(const draft of payload.drafts)draftStore.put(draft);
      tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error("Restore transaction was interrupted."));
    });
    await refresh(); const draft=await loadDraft(); if(draft){input.value=draft;input.style.height="auto";input.style.height=`${Math.min(input.scrollHeight,180)}px`;}
    showToast("Backup merged successfully. Check the journal and Trash.");
  } catch(error){console.error(error);showToast(`Restore failed: ${error.message||"wrong password or damaged backup"}. No partial import was applied.`);}
  finally{document.getElementById("restoreBackupFile").value="";}
}

document.getElementById("createBackup").addEventListener("click", makeEncryptedBackup);
document.getElementById("restoreBackup").addEventListener("click", () => document.getElementById("restoreBackupFile").click());
document.getElementById("restoreBackupFile").addEventListener("change", event => restoreEncryptedBackup(event.target.files?.[0]));
document.getElementById("openTrash").addEventListener("click", showTrash);
document.getElementById("closeTrash").addEventListener("click",()=>document.getElementById("trashPanel").hidden=true);
document.getElementById("closeHistory").addEventListener("click",()=>document.getElementById("historyPanel").hidden=true);

document.getElementById("signUp").addEventListener("click", signUp);
document.getElementById("signIn").addEventListener("click", signIn);
document.getElementById("signOut").addEventListener("click", async () => {
  const { error } = await supabaseClient.auth.signOut();
  if (error) { cloudMessage(error.message); return; }
  currentUser = null; encryptionKey = null; cloudReady = false; clearTimeout(syncTimer); syncStatusEl.textContent = "Automatic sync is inactive until encryption is unlocked."; updateAuthUI();
  cloudMessage("Signed out. Your local journal remains on this device.");
});
cloudEls.unlock.addEventListener("click", unlockVault);
cloudEls.sync.addEventListener("click", () => syncNow({ quiet: false }));
cloudEls.remember.addEventListener("change", async () => {
  if (!currentUser) return;
  if (encryptionKey && cloudReady) {
    try { await rememberCurrentKey(); }
    catch (error) {
      cloudEls.remember.checked = false;
      cloudMessage(`Could not update this device's remembered-key setting: ${error.message || error}`);
    }
  }
});
cloudEls.forget.addEventListener("click", async () => {
  if (!currentUser) return;
  try {
    await deviceKeyTransaction("readwrite", currentUser.id, null);
    cloudEls.remember.checked = false;
    cloudEls.forget.hidden = true;
    cloudMessage("The remembered key has been removed from this device. Your cloud journal and local entries are unchanged.");
  } catch (error) { cloudMessage(`Could not forget this device: ${error.message || error}`); }
});

(async function init() {
  try {
    db = await openDatabase();
    await refresh();
    const savedDraft = await loadDraft();
    if (savedDraft) { input.value = savedDraft; input.style.height = "auto"; input.style.height = `${Math.min(input.scrollHeight, 180)}px`; }
    initSupabase();
    if ("serviceWorker" in navigator && location.protocol.startsWith("http")) {
      navigator.serviceWorker.register("./service-worker.js").catch(() => {});
    }
  } catch (error) {
    console.error(error);
    showToast("Could not open journal storage in this browser.");
  }
})();


// V5.1 settings navigation and archive index
function setSettingsOpen(open) {
  document.getElementById("settingsView").hidden = !open;
  document.getElementById("journalView").hidden = open;
  const trigger = document.getElementById("openSettings");
  trigger.setAttribute("aria-expanded", String(open));
  if (open) window.scrollTo({ top: 0, behavior: "smooth" });
}
document.getElementById("openSettings").addEventListener("click", () => setSettingsOpen(true));
document.getElementById("closeSettings").addEventListener("click", () => setSettingsOpen(false));
document.getElementById("openHistoryBrowser").addEventListener("click", async () => {
  const history = await readStoreAll(EDIT_HISTORY);
  const list = document.getElementById("historyList");
  list.replaceChildren();
  if (!history.length) {
    const empty = document.createElement("p"); empty.className = "archive-note";
    empty.textContent = "No edit history has been saved on this device yet. Edit a message to create its first previous version.";
    list.append(empty);
  } else {
    history.sort((a,b) => (b.savedAt||0) - (a.savedAt||0));
    for (const version of history) {
      const card = document.createElement("article"); card.className = "archive-card";
      const label = document.createElement("strong"); label.textContent = `Saved ${new Date(version.savedAt).toLocaleString()}`;
      const body = document.createElement("p"); body.textContent = version.text;
      const open = document.createElement("button"); open.type = "button"; open.className = "button secondary"; open.textContent = "Open entry history";
      open.addEventListener("click", async () => {
        const entry = (await loadEntries()).find(item => item.id === version.entryId);
        if (entry) await showEditHistory(entry);
        else { showToast("The original entry is no longer on this device. This saved version remains in history and backup."); }
      });
      card.append(label, body, open); list.append(card);
    }
  }
  document.getElementById("historyPanel").hidden = false;
  document.getElementById("historyPanel").scrollIntoView({ behavior: "smooth", block: "start" });
});
