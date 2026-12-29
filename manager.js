import { plain } from './ui.js';
import { createBoard } from './board.js';
import { loadSaved } from './saved.js';

const PAGE = chrome.runtime.getURL('manager.html');
const from = Number(new URLSearchParams(location.search).get('from'));
const q = document.getElementById('q');
const main = document.getElementById('main');
const count = document.getElementById('count');
const notice = document.getElementById('notice');
const self = await chrome.tabs.getCurrent();
// Opened next to a grouped tab, the manager can land inside that group.
if (self.groupId !== chrome.tabGroups.TAB_GROUP_ID_NONE) await chrome.tabs.ungroup(self.id).catch(() => {});

let cards = [];        // visible tab rows in order
let selected = null;   // selected tab id
let timer;
const refresh = () => { clearTimeout(timer); timer = setTimeout(render, 80); };

// Chrome writes saved groups to disk shortly after a change.
let savedTimer;
const reloadSaved = () => {
  clearTimeout(savedTimer);
  savedTimer = setTimeout(() => loadSaved().then(refresh), 700);
};

async function leave() {
  await chrome.tabs.update(from, { active: true }).catch(() => {});
  chrome.tabs.remove(self.id).catch(() => {});
}
async function go(tab) {
  await chrome.tabs.update(tab.id, { active: true });
  await chrome.windows.update(tab.windowId, { focused: true });
  // Other window: restore the original tab here. Must come last, because
  // activating a tab in this window closes the manager.
  if (tab.windowId !== self.windowId) await leave();
  else chrome.tabs.remove(self.id).catch(() => {});
}

function select(id, scroll) {
  selected = id;
  for (const c of cards) c.node.classList.toggle('selected', c.tab.id === id);
  if (scroll) cards.find(c => c.tab.id === id)?.node.scrollIntoView({ block: 'nearest' });
}

const board = createBoard({
  self, go, refresh,
  fail: text => { notice.textContent = text; notice.hidden = false; }
});

let version = 0;
async function render() {
  if (board.busy()) return;   // the board asks for a refresh when it is done
  const mine = ++version;
  const tabs = (await chrome.tabs.query({})).filter(t => !(t.url || t.pendingUrl || '').startsWith(PAGE));
  const groups = new Map((await chrome.tabGroups.query({})).map(g => [g.id, g]));
  const words = plain(q.value).split(/\s+/).filter(Boolean);
  const view = await board.draw(tabs, groups, words);
  if (mine !== version || board.busy()) return;   // a newer render has started
  cards = view.cards;
  main.replaceChildren(...view.out);
  count.textContent = view.summary;
  if (!cards.some(c => c.tab.id === selected)) selected = words.length ? cards[0]?.tab.id : null;
  select(selected);
}

// Up and down go through the tabs in order, left and right jump between groups.
function move(key) {
  const i = cards.findIndex(c => c.tab.id === selected);
  if (i < 0) return cards[0] && select(cards[0].tab.id, true);
  const step = key === 'ArrowDown' || key === 'ArrowRight' ? 1 : -1;
  let n = i + step;
  if (key === 'ArrowLeft' || key === 'ArrowRight') {
    while (cards[n]?.tab.groupId === cards[i].tab.groupId) n += step;
  }
  if (cards[n]) select(cards[n].tab.id, true);
}

q.addEventListener('input', () => { selected = null; render(); });
addEventListener('keydown', e => {
  if (e.isComposing || document.querySelector(':popover-open')) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (q.value) { q.value = ''; selected = null; render(); } else leave();
  } else if (e.key.startsWith('Arrow') && !e.metaKey && !e.altKey && !e.shiftKey) {
    if (q.value && document.activeElement === q && /Left|Right/.test(e.key)) return;
    e.preventDefault();
    move(e.key);
  } else if (e.key === 'Enter' && !e.target.closest('button')) {
    const c = cards.find(c => c.tab.id === selected);
    if (c) go(c.tab);
  } else if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey) q.focus();
});

for (const ev of ['onCreated', 'onRemoved', 'onMoved', 'onAttached']) chrome.tabs[ev].addListener(refresh);
for (const ev of ['onCreated', 'onUpdated', 'onRemoved', 'onMoved']) chrome.tabGroups[ev].addListener(() => { refresh(); reloadSaved(); });
chrome.tabs.onUpdated.addListener((id, info) => { if (info.title || info.url || info.favIconUrl || info.groupId !== undefined) refresh(); });
chrome.storage.onChanged.addListener(refresh);

await render();
loadSaved().then(refresh);
