#!/bin/bash
# Installs the helper that lets Tab Groups Manager show closed saved groups.
# Run it once on each Mac.
set -e
cd "$(dirname "$0")"
NAME=com.michaeldolejs.tab_groups_manager
APP="$HOME/Library/Application Support/Tab Groups Manager"
# Tests pass their own Chrome data folder.
HOSTS="${1:-$HOME/Library/Application Support/Google/Chrome}/NativeMessagingHosts"

if [ "$(uname -m)" != "arm64" ]; then echo "This helper needs a Mac with Apple Silicon."; exit 1; fi
if ! head -c 1 helper/tab-groups-helper >/dev/null 2>&1; then
  echo "macOS does not let Terminal read this Dropbox folder, or the helper is not synced yet."
  echo "Allow it in System Settings > Privacy & Security > Files and Folders > Terminal,"
  echo "then run Install.command again."
  exit 1
fi
mkdir -p "$APP" "$HOSTS"
# Replace, never overwrite in place: the old copy may be running.
cp helper/tab-groups-helper "$APP/helper.new"
xattr -cr "$APP/helper.new"
codesign --force -s - "$APP/helper.new"
mv -f "$APP/helper.new" "$APP/tab-groups-helper"
cat > "$HOSTS/$NAME.json" <<JSON
{
  "name": "$NAME",
  "description": "Lists saved tab groups for Tab Groups Manager",
  "path": "$APP/tab-groups-helper",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://cehmokhgogjeplknmgadjgncjjlfakjj/"]
}
JSON
echo "Done. Open Tab Groups Manager in Chrome again to see closed groups."
