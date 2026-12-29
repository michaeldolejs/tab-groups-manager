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
  echo "Terminal cannot read this folder, or the helper app is missing from it."
  echo "Allow it in System Settings > Privacy & Security > Files and Folders > Terminal,"
  echo "then run Install.command again."
  exit 1
fi
mkdir -p "$HOME/Applications" "$HOSTS"
version() { codesign -dvvv "$APP" 2>&1 | sed -n "s/^CDHash=//p"; }
BEFORE="$(version || true)"
rm -rf "$APP"
ditto --norsrc --noextattr "helper/Tab Groups Helper.app" "$APP"
xattr -cr "$APP"                     # strip Dropbox attributes
codesign --force -s - "$APP" 2>/dev/null
# macOS ties the permission to the exact build. After an update the old entry only
# blocks the new one, so drop it and let macOS ask again. Affects this app only.
if [ -z "$1" ] && [ -n "$BEFORE" ] && [ "$BEFORE" != "$(version)" ]; then
  for service in SystemPolicyAppDataDetailed SystemPolicyAppData; do
    tccutil reset "$service" com.michaeldolejs.tab-groups-helper >/dev/null 2>&1 || true
  done
fi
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
