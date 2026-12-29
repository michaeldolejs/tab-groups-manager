#!/bin/bash
# Builds "Tab Groups Helper.app" for Apple Silicon, macOS 14 or newer.
set -e
cd "$(dirname "$0")"
APP="Tab Groups Helper.app/Contents"
rm -rf "Tab Groups Helper.app"
mkdir -p "$APP/MacOS" "$APP/Resources"
cp AppIcon.icns "$APP/Resources/"
swiftc -O -target arm64-apple-macos14.0 leveldb.swift main.swift -o "$APP/MacOS/tab-groups-helper"
cat > "$APP/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
  <key>CFBundleIdentifier</key><string>com.michaeldolejs.tab-groups-helper</string>
  <key>CFBundleName</key><string>Tab Groups Helper</string>
  <key>CFBundleExecutable</key><string>tab-groups-helper</string>
  <key>CFBundleIconFile</key><string>AppIcon</string>
  <key>CFBundlePackageType</key><string>APPL</string>
  <key>CFBundleDevelopmentRegion</key><string>en</string>
  <key>CFBundleLocalizations</key><array><string>en</string></array>
  <key>CFBundleShortVersionString</key><string>1.2.0</string>
  <key>CFBundleVersion</key><string>$(date +%Y%m%d%H%M)</string>
  <key>LSMinimumSystemVersion</key><string>14.0</string>
  <key>NSAppDataUsageDescription</key><string>Reads the tab groups saved in Chrome so Tab Groups Manager can list them.</string>
</dict></plist>
PLIST
xattr -cr "Tab Groups Helper.app"
codesign --force -s - "Tab Groups Helper.app"
