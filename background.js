const PAGE = chrome.runtime.getURL('manager.html');
const isManager = t => (t.url || t.pendingUrl || '').startsWith(PAGE);

// Moving tabs in from another window can activate one of them. The manager asks
// to stay open meanwhile and then brings itself back to the front.
let holdUntil = 0;
chrome.runtime.onMessage.addListener(({ hold }, sender, reply) => {
  if (hold === undefined) return;
  holdUntil = hold ? Date.now() + 3000 : 0;
  reply(true);
});

// The manager closes itself once another tab is activated.
chrome.tabs.onActivated.addListener(async ({ tabId, windowId }) => {
  checkUpdate();
  if (Date.now() < holdUntil) return;
  for (const t of await chrome.tabs.query({ windowId })) {
    if (t.id !== tabId && isManager(t)) chrome.tabs.remove(t.id).catch(() => {});
  }
});

// Icon or shortcut: open, press again to close.
chrome.action.onClicked.addListener(async tab => {
  if (isManager(tab)) {
    const from = Number(new URL(tab.url).searchParams.get('from'));
    await chrome.tabs.update(from, { active: true }).catch(() => {});
    await chrome.tabs.remove(tab.id).catch(() => {});
    return;
  }
  await chrome.tabs.create({ windowId: tab.windowId, index: tab.index + 1, url: `${PAGE}?from=${tab.id}` });
});

// Self-update: the unpacked folder is synced by Dropbox. When its manifest has
// a different version than the running one, reload the extension from disk.
async function selfUpdate() {
  const disk = await (await fetch(chrome.runtime.getURL('manifest.json'), { cache: 'no-store' })).json();
  if (disk.version === chrome.runtime.getManifest().version) return;
  // Reloading would close an open manager; wait for the next check.
  if ((await chrome.tabs.query({})).some(isManager)) return;
  chrome.runtime.reload();
}
let checked = 0;
function checkUpdate() {
  if (Date.now() - checked < 60000) return;
  checked = Date.now();
  selfUpdate().catch(() => {});
}
checkUpdate();
