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

// Sorting, remembered between openings.
const sort = document.getElementById('sort');
const direction = document.getElementById('direction');
let down = localStorage.getItem('down') !== 'false';
sort.value = localStorage.getItem('sort') ?? 'own';
if (!sort.value) sort.value = 'own';
function showSorting() {
  const [normal, reversed] = { name: ['A to Z', 'Z to A'], color: ['Red first', 'Grey first'] }[sort.value]
    ?? ['Oldest first', 'Newest first'];
  direction.textContent = down ? `↓ ${reversed}` : `↑ ${normal}`;
  direction.title = 'Reverse the order';
  direction.hidden = sort.value === 'own';
  localStorage.setItem('sort', sort.value);
  localStorage.setItem('down', down);
}
sort.addEventListener('change', () => {
  down = !['name', 'color'].includes(sort.value);   // dates start with the newest
  showSorting();
  render();
});
direction.addEventListener('click', () => { down = !down; showSorting(); render(); });
showSorting();

let cards = [];        // visible groups in order
let selected = null;   // key of the selected group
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

function select(key, scroll) {
  selected = key;
  for (const c of cards) c.node.classList.toggle('selected', c.key === key);
  if (scroll) cards.find(c => c.key === key)?.node.scrollIntoView({ block: 'nearest' });
}

function tell(text, undo) {
  notice.replaceChildren(text);
  if (undo) {
    const b = document.createElement('button');
    b.textContent = 'Undo';
    b.onclick = () => { notice.hidden = true; undo(); };
    notice.append(b);
  }
  notice.hidden = false;
}

const board = createBoard({ self, go, refresh, tell });

let version = 0;
async function render() {
  if (board.busy()) return;   // the board asks for a refresh when it is done
  const mine = ++version;
  // Groups first: a group created in between then still comes with its tabs.
  const groups = new Map((await chrome.tabGroups.query({})).map(g => [g.id, g]));
  const tabs = (await chrome.tabs.query({})).filter(t => !(t.url || t.pendingUrl || '').startsWith(PAGE));
  const words = plain(q.value).split(/\s+/).filter(Boolean);
  const view = await board.draw(tabs, groups, words, { by: sort.value, down });
  if (mine !== version || board.busy()) return;   // a newer render has started
  cards = view.cards;
  main.replaceChildren(...view.out);
  count.textContent = view.summary;
  if (!cards.some(c => c.key === selected)) selected = words.length ? cards[0]?.key : null;
  select(selected);
}

function move(step) {
  const i = cards.findIndex(c => c.key === selected);
  const next = i < 0 ? cards[0] : cards[i + step];
  if (next) select(next.key, true);
}

q.addEventListener('input', () => { selected = null; render(); });
addEventListener('keydown', e => {
  if (e.isComposing || e.target === sort || document.querySelector(':popover-open')) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (q.value) { q.value = ''; selected = null; render(); } else leave();
  } else if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
    e.preventDefault();
    move(e.key === 'ArrowDown' ? 1 : -1);
  } else if (e.key === 'Enter' && !e.target.closest('button')) {
    cards.find(c => c.key === selected)?.open();
  } else if (e.key.length === 1 && e.key !== ' ' && !e.metaKey && !e.ctrlKey) q.focus();
});

for (const ev of ['onCreated', 'onRemoved', 'onMoved', 'onAttached']) chrome.tabs[ev].addListener(refresh);
for (const ev of ['onCreated', 'onUpdated', 'onRemoved', 'onMoved']) chrome.tabGroups[ev].addListener(() => { refresh(); reloadSaved(); });
chrome.tabs.onUpdated.addListener((id, info) => { if (info.title || info.url || info.favIconUrl || info.groupId !== undefined) refresh(); });
chrome.storage.onChanged.addListener(refresh);

await render();
loadSaved().then(refresh);
