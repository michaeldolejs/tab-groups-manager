#!/bin/bash
# Builds the helper for Apple Silicon, macOS 14 or newer.
set -e
cd "$(dirname "$0")"
swiftc -O -target arm64-apple-macos14.0 leveldb.swift main.swift -o tab-groups-helper
codesign --force -s - tab-groups-helper
