// Chrome does not let extensions see its saved groups while they are closed.
// A small native helper (see helper/) reads them from this Mac's Chrome profile.
const HOST = 'com.michaeldolejs.tab_groups_manager';
const signature = g => g.tabs.map(t => t.url).join('\n');

let saved = [];
let state = 'loading';   // loading, ok, missing or error
let error = '';
export const status = () => ({ state, error });

// A random token lets the helper find the profile this extension runs in.
async function profileToken() {
  const { profileToken } = await chrome.storage.local.get('profileToken');
  if (profileToken) return profileToken;
  const token = crypto.randomUUID();
  await chrome.storage.local.set({ profileToken: token });
  return token;
}

export async function loadSaved() {
  const token = await profileToken();
  await new Promise(resolve => {
    const found = [];
    const finish = (s, text = '') => { state = s; error = text; port.disconnect(); resolve(); };
    const port = chrome.runtime.connectNative(HOST);
    port.onMessage.addListener(m => {
      if (m.group) found.push(m.group);
      else if (m.done) { saved = found.filter(g => g.tabs.length); finish('ok'); }
      else finish('error', m.error);
    });
    port.onDisconnect.addListener(() => {
      const text = chrome.runtime.lastError?.message ?? 'The helper stopped unexpectedly.';
      finish(/not found/i.test(text) ? 'missing' : 'error', text);
    });
    port.postMessage({ token });
  });
}

// Extensions cannot change a closed saved group either, so changes to it are kept
// here and applied when it is opened. A change is dropped once Chrome's own
// version of the group gets different pages.
const allEdits = async () => (await chrome.storage.local.get('edits')).edits ?? {};
export async function edit(guid, change) {
  const edits = await allEdits();
  const base = signature(saved.find(g => g.guid === guid));
  const old = edits[guid]?.base === base ? edits[guid] : {};
  await chrome.storage.local.set({ edits: { ...edits, [guid]: { ...old, ...change, base } } });
}

// One list of everything: open groups plus the saved ones that are not open.
// Chrome gives no shared id, so open groups are paired with saved ones by their
// pages and name, best match first.
// Dates: open groups take the creation date of their saved pair. A reopened copy
// inherits the date of its original: by group id while it is open (ids last until
// Chrome quits) and by its saved id for good.
export async function allGroups(open) {
  const { created = {} } = await chrome.storage.local.get('created');
  const { copies = {} } = await chrome.storage.session.get('copies');
  let inherited = false;
  const edits = await allEdits();
  const editOf = g => edits[g.guid]?.base === signature(g) ? edits[g.guid] : {};
  const pairs = [];
  for (const o of open) {
    const urls = new Set(o.tabs.map(t => t.url));
    for (const s of saved) {
      const pages = s.tabs.filter(t => urls.has(t.url)).length / Math.max(o.tabs.length, s.tabs.length);
      const name = !!o.title && o.title === s.title;
      if (pages < 0.5 && !name) continue;
      pairs.push({ o, s, score: pages * 2 + name + (o.color === s.color) / 4 - !!editOf(s).deleted / 8 });
    }
  }
  pairs.sort((a, b) => b.score - a.score);
  const usedOpen = new Set(), usedSaved = new Set();
  for (const { o, s } of pairs) {
    if (usedOpen.has(o) || usedSaved.has(s)) continue;
    usedOpen.add(o);
    usedSaved.add(s);
    const date = copies[o.id];
    if (date && created[s.guid] !== date) {
      created[s.guid] = date;
      inherited = true;
    }
    o.created = date ?? created[s.guid] ?? s.created;
  }
  if (inherited) await chrome.storage.local.set({ created });
  const closed = saved.filter(s => !usedSaved.has(s)).map(s => ({ ...s, created: created[s.guid] ?? s.created, ...editOf(s) }));
  return [...open, ...closed.filter(g => !g.deleted && g.tabs.length)];
}

// Opens the pages as a new group. Extensions cannot open the saved original.
export async function openPages({ title, color, tabs, created: date }, windowId) {
  const ids = [];
  let failed = 0;
  for (const t of tabs) {
    try { ids.push((await chrome.tabs.create({ windowId, url: t.url, active: false })).id); }
    catch { failed++; }
  }
  if (ids.length) {
    const groupId = await chrome.tabs.group({ tabIds: ids, createProperties: { windowId } });
    if (date) {
      const { copies = {} } = await chrome.storage.session.get('copies');
      await chrome.storage.session.set({ copies: { ...copies, [groupId]: date } });
    }
    await chrome.tabGroups.update(groupId, { title, color });
  }
  if (failed) throw new Error(`Chrome could not open ${failed} of the pages in this group.`);
  return ids;
}

// Closing tabs one by one would strip Chrome's saved copy down to its last tab.
// Closing a whole window keeps the saved group complete.
export async function closeGroup(group) {
  const w = await chrome.windows.create({ focused: false, url: 'about:blank' });
  try { await chrome.tabGroups.move(group.id, { windowId: w.id, index: -1 }); }
  catch (e) { await chrome.windows.remove(w.id); throw e; }
  await chrome.windows.remove(w.id);
}
