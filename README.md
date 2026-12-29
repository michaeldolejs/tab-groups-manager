![Tab Groups Manager](docs/cover.png)

# Tab Groups Manager

A Chrome extension that shows all your tab groups in one place and lets you manage them.

- Open or close it with the toolbar icon or `Cmd+Shift+K` (change it at `chrome://extensions/shortcuts`).
- One list of all your groups: the open ones from every window and the ones Chrome has saved.
- Open a group, close it and keep it, or delete it with all its tabs. Delete can be undone right away.
- Drag a group by its handle to move it. Click its name to rename it, or the dot to change its color.
- Sort by your own order, last used, created, name or color, in either direction.
- The arrow shows the tabs. Remove some, or drag them to another group.
- Start typing to search groups and pages. Up and down select a group, `Enter` opens it, `Esc` goes back.

## Install

You need Google Chrome and a Mac with Apple Silicon and macOS 14 or newer. It takes about five minutes, once per Mac.

### 1. Download

Click **Code → Download ZIP** at the top of this page and unzip it. Move the folder somewhere it can stay, for example your Documents. Chrome runs the extension from this folder, so don't delete it later.

### 2. Add the extension to Chrome

1. Open `chrome://extensions`.
2. Turn on **Developer mode** in the top right corner. Leave it on, otherwise Chrome disables the extension.
3. Click **Load unpacked** and select the folder with `manifest.json` in it.
4. Press `Cmd+Shift+K`. You now see the groups that are open.

### 3. Install the helper

Chrome does not let extensions see saved groups that are closed. A small app, Tab Groups Helper, reads them instead. If open groups are enough for you, skip the rest.

1. Double-click `Install.command` in the folder. It copies Tab Groups Helper to the Applications folder in your home folder, tells Chrome where to find it, and opens it.
2. If macOS refuses to open `Install.command` because it was downloaded from the internet, go to **System Settings → Privacy & Security**, scroll down and click **Open Anyway**. The app is not notarized by Apple; its source code is in `helper/`.
3. If the installer says that Terminal cannot read the folder, allow it under **Privacy & Security → Files & Folders → Terminal** and run it again.

### 4. Allow access to Chrome's data

macOS protects Chrome's data from other apps, so the helper needs your permission.

1. Open **System Settings → Privacy & Security → Files & Folders**.
2. Find **Tab Groups Helper**, expand it and turn on **Google Chrome**.
3. Close Tab Groups Manager and open it again with `Cmd+Shift+K`. All your groups are there.

If Tab Groups Helper is not in the list, open it once from the Applications folder in your home folder and look again. As a last resort you can add it under **Full Disk Access**, which is a much broader permission.

## Update

Replace the contents of the folder with the new version. The extension notices within about a minute of use and reloads itself. If the helper changed too, run `Install.command` again and repeat step 4, because macOS treats it as a new app.

## Uninstall

Remove the extension at `chrome://extensions`, then delete Tab Groups Helper from the Applications folder in your home folder and `com.michaeldolejs.tab_groups_manager.json` from `~/Library/Application Support/Google/Chrome/NativeMessagingHosts`.

## Good to know

Chrome does not let extensions see closed saved groups. The helper reads them from Chrome's data on this Mac: only saved tab groups, only from the profile that asks, and it never changes anything. Nothing is sent anywhere. The storage format is internal to Chrome, so a Chrome update may break the list of closed groups; everything else keeps working.

"Last used" is the last visit for open groups and the last change Chrome recorded for closed ones.

Extensions cannot open, change or delete a saved group while it is closed. Changes to closed groups are therefore kept in this extension: opening such a group creates a copy with your changes, and a deleted one disappears from this list. Chrome's own list of saved groups keeps the original until you delete it there. Deleting an open group removes it from Chrome too.

## Build the helper

`helper/build.sh` (needs Xcode Command Line Tools).
