![Tab Groups Manager](docs/cover.png)

# Tab Groups Manager

A Chrome extension that shows all your tab groups in one place and lets you manage them.

- Open or close it with the toolbar icon or `Cmd+Shift+K` (change it at `chrome://extensions/shortcuts`).
- Every open group, from all windows, is a compact card. Start typing to search groups and tabs. Click a tab to switch to it. `Esc` goes back.
- Click a name to rename the group, click the dot to change its color.
- Drag tabs between groups, out of a group, or onto the empty card to make a new group. `Cmd`-click picks several tabs to drag at once.
- Drag a group by its handle to reorder it.
- The ⋯ menu collapses, ungroups or closes a group, or moves it to this window.
- "Close and keep for later" closes the tabs. The group moves to Closed groups, where you can open it again.
- Closed groups lists every group Chrome has saved, not only the ones closed here. Hide the ones you don't want to see.

## Install

1. `chrome://extensions` → turn on Developer mode → Load unpacked → select this folder.
2. Double-click `Install.command`. It installs the small helper that reads closed groups. Without it you see open groups only.

Do both once on each Mac. Needs Apple Silicon and macOS 14 or newer.

Keep Developer mode on, otherwise Chrome disables the extension. After that the extension updates itself: when the version in `manifest.json` changes on disk, it reloads within about a minute of use. When the helper changes, run `Install.command` again.

## Good to know

Chrome does not let extensions see closed saved groups. The helper reads them from Chrome's data on this Mac: only saved tab groups, only from the profile that asks, and it never changes anything. Nothing is sent anywhere. The storage format is internal to Chrome, so a Chrome update may break the list of closed groups; everything else keeps working.

Extensions cannot open, rename or delete a closed saved group. Open therefore creates a copy, and the original is hidden here but stays in Chrome's own list of saved groups until you delete it there.

## Build the helper

`helper/build.sh` (needs Xcode Command Line Tools).
