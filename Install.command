#!/bin/bash
# Installs the helper that lets Tab Groups Manager show closed saved groups.
# Run it once on each Mac.
set -e
cd "$(dirname "$0")"
NAME=com.michaeldolejs.tab_groups_manager
APP="$HOME/Applications/Tab Groups Helper.app"
# Tests pass their own Chrome data folder.
HOSTS="${1:-$HOME/Library/Application Support/Google/Chrome}/NativeMessagingHosts"

if [ "$(uname -m)" != "arm64" ]; then echo "This helper needs a Mac with Apple Silicon."; exit 1; fi
if ! head -c 1 "helper/Tab Groups Helper.app/Contents/Info.plist" >/dev/null 2>&1; then
  echo "macOS does not let Terminal read this Dropbox folder, or the helper is not synced yet."
  echo "Allow it in System Settings > Privacy & Security > Files and Folders > Terminal,"
  echo "then run Install.command again."
  exit 1
fi
mkdir -p "$HOME/Applications" "$HOSTS"
rm -rf "$APP"
ditto --norsrc --noextattr "helper/Tab Groups Helper.app" "$APP"
xattr -cr "$APP"                     # strip Dropbox attributes
codesign --force -s - "$APP" 2>/dev/null
cat > "$HOSTS/$NAME.json" <<JSON
{
  "name": "$NAME",
  "description": "Lists saved tab groups for Tab Groups Manager",
  "path": "$APP/Contents/MacOS/tab-groups-helper",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://cehmokhgogjeplknmgadjgncjjlfakjj/"]
}
JSON
echo "Installed: $APP"
# Lets macOS ask for access to Chrome's data, or shows where to allow it.
if [ -z "$1" ]; then open "$APP"; fi
