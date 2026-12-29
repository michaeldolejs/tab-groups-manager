// The list of all tab groups, open and closed alike.
import { el, plain, icon, tabCount } from './ui.js';
import { allGroups, edit, openPages, closeGroup, status } from './saved.js';

const COLORS = ['grey', 'blue', 'red', 'yellow', 'green', 'pink', 'purple', 'cyan', 'orange'];
const RAINBOW = ['red', 'orange', 'yellow', 'green', 'cyan', 'blue', 'purple', 'pink', 'grey'];
// Sort values; groups without one go last in either direction.
const SORT = {
  name: e => e.title && plain(e.title),
  color: e => RAINBOW.indexOf(e.color) + 1,   // same color keeps the user's own order
  created: e => e.created,
  used: e => e.used
};
const day = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' });
const urlOf = t => t.url || t.pendingUrl || '';

export function createBoard({ self, go, refresh, tell }) {
  const expanded = new Set();   // keys of groups showing their tabs
  let drag = null;              // { entry } or { entry, tab }
  let menuOpen = false;
  let entries = [];             // the whole list in its current order

  const menu = el('div', 'menu');
  menu.popover = 'auto';
  menu.addEventListener('toggle', e => {
    menuOpen = e.newState === 'open';
    if (!menuOpen) refresh();
  });
  document.body.append(menu);

  // Runs a change, shows a failure and redraws either way.
  const act = async fn => {
    try { await fn(); } catch (e) { tell(e.message); }
    refresh();
  };
  // Same for moves between windows, which must not close the manager.
  const move = fn => act(async () => {
    await chrome.runtime.sendMessage({ hold: true });
    try { await fn(); } finally {
      await chrome.tabs.update(self.id, { active: true });
      await chrome.runtime.sendMessage({ hold: false });
    }
  });
  const button = (cls, text, label, fn) => {
    const b = el('button', cls, text);
    b.title = label;
    b.setAttribute('aria-label', label);
    b.onclick = fn;
    return b;
  };

  // The order is this list's own, because closed groups have no place in the tab strip.
  const loadOrder = async () => (await chrome.storage.local.get('order')).order ?? [];
  const saveOrder = order => chrome.storage.local.set({ order });

  // What can be done with a group. Closed ones are changed through edit().
  const pages = e => e.tabs.map(({ url, title }) => ({ url, title }));
  const update = async (e, change) => {
    if (e.open) await chrome.tabGroups.update(e.id, change);
    else await edit(e.guid, change);
  };
  const rename = async (e, title) => {
    await update(e, { title });
    const order = await loadOrder();
    if (title && order.includes(e.key)) await saveOrder(order.map(k => k === e.key ? `t:${title}` : k));
  };
  async function openGroup(e) {
    if (e.open) return go(e.tabs[0]);
    await openPages(e, self.windowId);
    await edit(e.guid, { deleted: true });   // the new copy takes its place
  }
  async function remove(e) {
    if (e.open) {
      const ids = e.tabs.map(t => t.id);
      await chrome.tabs.ungroup(ids);   // makes Chrome drop its saved copy too
      await chrome.tabs.remove(ids);
    } else await edit(e.guid, { deleted: true });
    tell(`Deleted ${e.title || 'Unnamed group'}, ${tabCount(e.tabs.length)}.`, () => act(() => e.open
      ? openPages({ ...e, tabs: pages(e) }, self.windowId)
      : edit(e.guid, { deleted: false })));
  }
  async function removeTab(e, tab) {
    if (e.open) return chrome.tabs.remove(tab.id);
    await edit(e.guid, { tabs: pages({ tabs: e.tabs.filter(t => t !== tab) }) });
  }
  async function moveTab(from, tab, to) {
    if (from.open && to.open) return chrome.tabs.group({ groupId: to.id, tabIds: [tab.id] });
    if (to.open) {
      const made = await chrome.tabs.create({ windowId: to.windowId, url: tab.url, active: false });
      await chrome.tabs.group({ groupId: to.id, tabIds: [made.id] });
    } else await edit(to.guid, { tabs: [...pages(to), { url: tab.url, title: tab.title }] });
    await removeTab(from, tab);
  }
  // Dragging down lands after the target, dragging up lands before it.
  async function moveGroup(e, target) {
    const keys = entries.map(x => x.key);
    const to = keys.indexOf(target.key);
    keys.splice(keys.indexOf(e.key), 1);
    keys.splice(to, 0, e.key);
    await saveOrder(keys);
    if (!e.open || !target.open || e.windowId !== target.windowId) return;
    const at = target.tabs.map(t => t.index);
    const down = e.tabs[0].index < at[0];
    await chrome.tabGroups.move(e.id, { index: down ? Math.max(...at) - e.tabs.length + 1 : Math.min(...at) });
  }

  function draggable(node, what) {
    node.draggable = true;
    node.addEventListener('dragstart', e => {
      e.stopPropagation();
      drag = what;
      e.dataTransfer.effectAllowed = 'move';
      e.dataTransfer.setData('text/plain', '');
    });
    node.addEventListener('dragend', () => { drag = null; refresh(); });
  }
  function droppable(node, entry) {
    const ok = () => drag && drag.entry.key !== entry.key;
    node.addEventListener('dragover', e => {
      if (!ok()) return;
      e.preventDefault();
      node.classList.add('over');
    });
    node.addEventListener('dragleave', e => { if (!node.contains(e.relatedTarget)) node.classList.remove('over'); });
    node.addEventListener('drop', e => {
      node.classList.remove('over');
      if (!ok()) return;
      e.preventDefault();
      const what = drag;
      drag = null;
      move(() => what.tab ? moveTab(what.entry, what.tab, entry) : moveGroup(what.entry, entry));
    });
  }

  function pickColor(e, dot) {
    menu.replaceChildren(el('div', 'swatches', ...COLORS.map(color => {
      const b = button('swatch', '', color, () => { menu.hidePopover(); act(() => update(e, { color })); });
      b.dataset.color = color;
      b.setAttribute('aria-pressed', color === e.color);
      return b;
    })));
    menu.showPopover();
    const at = dot.getBoundingClientRect();
    menu.style.left = `${Math.max(8, Math.min(at.left, innerWidth - menu.offsetWidth - 8))}px`;
    menu.style.top = `${Math.max(8, Math.min(at.bottom + 4, innerHeight - menu.offsetHeight - 8))}px`;
    menu.querySelector('[aria-pressed=true]')?.focus();
  }

  function nameField(e) {
    const input = el('input', 'rename');
    input.value = e.title;
    input.placeholder = 'Unnamed group';
    input.setAttribute('aria-label', 'Group name');
    input.spellcheck = false;
    input.addEventListener('change', () => act(() => rename(e, input.value.trim())));
    input.addEventListener('blur', refresh);
    input.addEventListener('keydown', k => {
      if (k.isComposing) return;
      k.stopPropagation();   // the page has its own shortcuts
      if (k.key === 'Escape') { k.preventDefault(); input.value = e.title; }
      if (k.key === 'Enter' || k.key === 'Escape') input.blur();
    });
    return input;
  }

  function tabRow(e, tab) {
    const title = tab.title || tab.url;
    const label = el('button', 'tab-open', icon(tab.url, 32), el('span', '', title));
    label.title = `${title}\n${tab.url}`;
    label.onclick = () => e.open ? go(tab) : act(() => chrome.tabs.create({ windowId: self.windowId, url: tab.url, active: false }));
    const node = el('div', 'tab', label, button('remove', '×', `Remove ${title}`, () => act(() => removeTab(e, tab))));
    draggable(node, { entry: e, tab });
    return node;
  }

  function groupRow(e, tabs, forceOpen, by) {
    const show = forceOpen || expanded.has(e.key);
    const toggle = button('toggle', show ? '▾' : '▸', show ? 'Hide tabs' : 'Show tabs', () => {
      if (!expanded.delete(e.key)) expanded.add(e.key);
      refresh();
    });
    toggle.setAttribute('aria-expanded', show);
    const dot = button('dot', '', 'Change color', () => pickColor(e, dot));
    const grip = el('span', 'grip', '⠿');
    grip.title = 'Drag to move';
    grip.hidden = by !== 'own';   // moving makes sense only in the user's own order
    const date = (by === 'created' || by === 'used') && e[by];
    const head = el('div', 'head', grip, toggle, dot, nameField(e),
      ...(date ? [el('span', 'number', day.format(date))] : []),
      el('span', 'number', `${tabCount(e.tabs.length)}${e.open ? ', open' : ''}`));
    if (e.open && !e.incognito) head.append(button('action', 'Close', 'Close the tabs and keep the group', () => move(() => closeGroup(e))));
    head.append(
      button('action main', e.open ? 'Go to' : 'Open', e.open ? 'Switch to this group' : 'Open all tabs of this group', () => act(() => openGroup(e))),
      button('action', 'Delete', 'Delete the group with its tabs', () => act(() => remove(e))));
    draggable(grip, { entry: e });
    const node = el('div', 'group-row', head);
    if (show) node.append(el('div', 'tabs', ...tabs.map(t => tabRow(e, t))));
    node.dataset.color = e.color;
    droppable(node, e);
    return node;
  }

  return {
    // Redrawing now would throw away what the user is doing.
    busy: () => menuOpen || !!drag || !!document.activeElement?.closest?.('.rename'),

    async draw(all, groups, words, { by, down }) {
      const strip = [...all].sort((a, b) =>
        (b.windowId === self.windowId) - (a.windowId === self.windowId) || a.windowId - b.windowId || a.index - b.index);
      const open = [...new Set(strip.map(t => t.groupId))].filter(id => groups.has(id)).map(id => {
        const g = groups.get(id);
        const tabs = strip.filter(t => t.groupId === id);
        return {
          open: true, id, windowId: g.windowId, title: g.title || '', color: g.color, incognito: tabs[0].incognito,
          used: Math.max(...tabs.map(t => t.lastAccessed ?? 0)),
          tabs: tabs.map(t => ({ id: t.id, windowId: t.windowId, index: t.index, url: urlOf(t), title: t.title || '' }))
        };
      });
      const list = await allGroups(open);
      // Names survive reopening, ids don't; only repeated or missing names need an id.
      const names = list.map(e => e.title);
      for (const e of list) {
        e.key = e.title && names.indexOf(e.title) === names.lastIndexOf(e.title) ? `t:${e.title}` : e.guid ?? `o:${e.id}`;
      }
      const order = new Map((await loadOrder()).map((k, i) => [k, i]));
      const place = e => order.get(e.key) ?? Infinity;
      list.sort((a, b) => place(a) === place(b) ? 0 : place(a) - place(b));
      const value = SORT[by];
      if (value) {
        list.sort((a, b) => {
          const x = value(a), y = value(b);
          if (!x || !y) return !x - !y;
          return (x < y ? -1 : x > y ? 1 : 0) * (down ? -1 : 1);
        });
      }
      entries = list;

      const cards = [];
      for (const e of list) {
        const hits = e.tabs.filter(t => words.every(w => plain(`${t.title} ${t.url} ${e.title}`).includes(w)));
        if (words.length && !hits.length) continue;
        // A search that matched the group's name does not need its tabs unfolded.
        const byName = words.every(w => plain(e.title).includes(w));
        cards.push({ key: e.key, open: () => act(() => openGroup(e)), node: groupRow(e, hits, words.length > 0 && !byName, by) });
      }
      const out = cards.length ? [el('div', 'list', ...cards.map(c => c.node))] : [];
      const { state, error } = status();
      if (state === 'missing') out.push(el('p', 'hint', 'Only open groups are listed. To see all of them, run Install.command from the extension folder once on this Mac, then open this page again.'));
      if (state === 'error') out.push(el('p', 'hint', `Only open groups are listed. ${error}`));
      if (state === 'ok' && by === 'created' && list.length && !list.some(e => e.created)) {
        out.push(el('p', 'hint', 'To sort by creation date, run Install.command from the extension folder again. It updates Tab Groups Helper.'));
      }
      if (!cards.length && state !== 'loading') out.unshift(el('p', 'empty', words.length ? 'No groups match your search.' : 'You have no tab groups.'));
      return { out, cards, summary: `${list.length} ${list.length === 1 ? 'group' : 'groups'}` };
    }
  };
}
