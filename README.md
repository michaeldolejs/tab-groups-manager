![Tab Groups Manager](docs/cover.png)

# Tab Groups Manager

A Chrome extension that shows all your tab groups in one place and lets you manage them.

- Open or close it with the toolbar icon or `Cmd+Shift+K` (change it at `chrome://extensions/shortcuts`).
- One list of all your groups: the open ones from every window and the ones Chrome has saved.
- Open a group, close it and keep it, or delete it with all its tabs. Delete can be undone right away.
- Drag a group by its handle to move it. Click its name to rename it, or the dot to change its color.
- The arrow shows the tabs. Remove some, or drag them to another group.
- Start typing to search groups and pages. Up and down select a group, `Enter` opens it, `Esc` goes back.

## Install

1. `chrome://extensions` → turn on Developer mode → Load unpacked → select this folder.
2. Double-click `Install.command`. It installs Tab Groups Helper, a small app that reads the saved groups, and opens it. Without it you see open groups only.
3. macOS protects Chrome's data, so the helper needs your permission: System Settings → Privacy & Security → Files & Folders → Tab Groups Helper → Google Chrome. If it is not listed there, add the app under Full Disk Access.

Do this once on each Mac. Needs Apple Silicon and macOS 14 or newer.

Keep Developer mode on, otherwise Chrome disables the extension. After that the extension updates itself: when the version in `manifest.json` changes on disk, it reloads within about a minute of use. When the helper changes, run `Install.command` again and allow the access again.

## Good to know

Chrome does not let extensions see closed saved groups. The helper reads them from Chrome's data on this Mac: only saved tab groups, only from the profile that asks, and it never changes anything. Nothing is sent anywhere. The storage format is internal to Chrome, so a Chrome update may break the list of closed groups; everything else keeps working.

Extensions cannot open, change or delete a saved group while it is closed. Changes to closed groups are therefore kept in this extension: opening such a group creates a copy with your changes, and a deleted one disappears from this list. Chrome's own list of saved groups keeps the original until you delete it there. Deleting an open group removes it from Chrome too.

## Build the helper

`helper/build.sh` (needs Xcode Command Line Tools).
