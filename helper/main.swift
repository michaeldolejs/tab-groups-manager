// Tab Groups Helper has two modes. Opened by the user, it asks macOS for access to
// Chrome's data. Started by Chrome, it is a native messaging helper: lists the tab groups Chrome has saved on this Mac.
// Chrome starts it on request. It only reads, only saved tab groups, only from
// the profile that asked, and only answers this extension.
import AppKit

struct Tab { let group: String, position: Int, url: String, title: String, changed: Int }
struct Group { let guid: String, title: String, color: Int, created: Int, used: Int }
let colors = ["grey", "grey", "blue", "red", "yellow", "green", "pink", "purple", "cyan", "orange"]

/// Protobuf fields by number: numbers for varints, bytes for everything nested.
func fields(_ data: Bytes) throws -> (numbers: [Int: Int], bytes: [Int: Bytes]) {
  var c = Cursor(data), numbers: [Int: Int] = [:], bytes: [Int: Bytes] = [:]
  while !c.done {
    let tag = try c.varint()
    switch tag & 7 {
    case 0: numbers[tag >> 3] = try c.varint()
    case 1: _ = try c.take(8)
    case 2: bytes[tag >> 3] = try c.string()
    case 5: _ = try c.take(4)
    default: throw DBError.corrupt("protobuf")
    }
  }
  return (numbers, bytes)
}
func text(_ b: Bytes?) -> String { String(decoding: b ?? [], as: UTF8.self) }

/// Chrome counts microseconds since 1601, JavaScript milliseconds since 1970.
func milliseconds(_ time: Int) -> Int { time > 0 ? time / 1000 - 11_644_473_600_000 : 0 }

func savedGroups(_ profile: URL) throws -> [[String: Any]] {
  var groups: [(Int, Group)] = [], tabs: [Tab] = []
  let entries = try LevelDB.read(profile.appendingPathComponent("Sync Data/LevelDB"), prefix: "saved_tab_group-dt-")
  for value in entries.values {
    guard let entry = try? fields(value), let item = entry.bytes[2], let f = try? fields(item) else { continue }
    let changed = f.numbers[3] ?? 0
    if let raw = f.bytes[4], let g = try? fields(raw) {
      let color = g.numbers[3] ?? 0
      groups.append((g.numbers[1] ?? .max, Group(guid: text(f.bytes[1]), title: text(g.bytes[2]), color: colors.indices.contains(color) ? color : 0,
        created: f.numbers[2] ?? 0, used: max(changed, entry.bytes[3].flatMap { try? fields($0).numbers[4] } ?? 0))))
    } else if let raw = f.bytes[5], let t = try? fields(raw) {
      tabs.append(Tab(group: text(t.bytes[1]), position: t.numbers[2] ?? .max, url: text(t.bytes[3]), title: text(t.bytes[4]), changed: changed))
    }
  }
  let byGroup = Dictionary(grouping: tabs, by: \.group)
  return groups.sorted { ($0.0, $0.1.guid) < ($1.0, $1.1.guid) }.map { _, g in
    let own = (byGroup[g.guid] ?? []).sorted { ($0.position, $0.url) < ($1.position, $1.url) }
    let used = own.map(\.changed).reduce(g.used, max)
    return ["guid": g.guid, "created": milliseconds(g.created), "used": milliseconds(used), "title": g.title, "color": colors[g.color], "tabs": own.map { ["url": $0.url, "title": $0.title] }]
  }
}

/// The extension stores a random token; the profile holding it is the one asking.
func findProfile(extensionID: String, token: String) -> URL? {
  let fm = FileManager.default
  let google = fm.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Google")
  var roots = ["Chrome", "Chrome Beta", "Chrome Dev", "Chrome Canary"].map { google.appendingPathComponent($0) }
  if let custom = ProcessInfo.processInfo.environment["TGM_USER_DATA"] { roots = [URL(fileURLWithPath: custom)] }
  let want = Bytes("\"\(token)\"".utf8)
  for root in roots {
    for name in (try? fm.contentsOfDirectory(atPath: root.path)) ?? [] where name == "Default" || name.hasPrefix("Profile ") {
      let profile = root.appendingPathComponent(name)
      let store = profile.appendingPathComponent("Local Extension Settings/\(extensionID)")
      guard let found = try? LevelDB.read(store, prefix: "profileToken") else { continue }
      if found.values.contains(want) { return profile }
    }
  }
  return nil
}

func send(_ message: [String: Any]) {
  guard let body = try? JSONSerialization.data(withJSONObject: message), body.count < 1_000_000 else { return }
  var size = UInt32(body.count).littleEndian
  FileHandle.standardOutput.write(Data(bytes: &size, count: 4) + body)
}

func receive() -> [String: Any]? {
  let input = FileHandle.standardInput
  guard let head = try? input.read(upToCount: 4), head.count == 4 else { return nil }
  let size = head.enumerated().reduce(0) { $0 | Int($1.element) << ($1.offset * 8) }
  guard size < 65536, let body = try? input.read(upToCount: size) else { return nil }
  return (try? JSONSerialization.jsonObject(with: body)) as? [String: Any]
}

let chromeData = FileManager.default.homeDirectoryForCurrentUser.appendingPathComponent("Library/Application Support/Google/Chrome")
func canRead() -> Bool { (try? FileManager.default.contentsOfDirectory(atPath: chromeData.path)) != nil }

func askForAccess() {
  let app = NSApplication.shared
  app.setActivationPolicy(.regular)
  app.activate()
  let alert = NSAlert()
  // Reading the folder is what makes macOS ask or add this app to its list.
  if canRead() {
    alert.messageText = "Tab Groups Helper is ready"
    alert.informativeText = "Open Tab Groups Manager in Chrome again to see all your groups."
    alert.runModal()
    return
  }
  alert.messageText = "Allow access to Chrome's data"
  alert.informativeText = "macOS blocks this helper from reading the tab groups saved in Chrome.\n\nIn System Settings > Privacy & Security > Files & Folders, turn on Google Chrome under Tab Groups Helper. If it is not listed there, add the app under Full Disk Access instead.\n\nThe helper only reads saved tab groups and sends nothing anywhere."
  alert.addButton(withTitle: "Open System Settings")
  alert.addButton(withTitle: "Cancel")
  if alert.runModal() == .alertFirstButtonReturn {
    NSWorkspace.shared.open(URL(string: "x-apple.systempreferences:com.apple.preference.security?Privacy_FilesAndFolders")!)
  }
}
if !CommandLine.arguments.dropFirst().contains(where: { $0.hasPrefix("chrome-extension://") }) {
  askForAccess()
  exit(0)
}

let origin = CommandLine.arguments.dropFirst().first ?? ""
guard origin.hasPrefix("chrome-extension://"), let id = URL(string: origin)?.host,
      id.count == 32, id.allSatisfy({ ("a"..."p").contains($0) }),
      let token = receive()?["token"] as? String else { exit(1) }
if let profile = findProfile(extensionID: id, token: token) {
  do {
    // One message per group: Chrome limits a single message to 1 MB.
    for group in try savedGroups(profile) { send(["group": group]) }
    send(["done": true])
  } catch { send(["error": "Chrome's saved groups could not be read (\(error))."]) }
} else {
  let custom = ProcessInfo.processInfo.environment["TGM_USER_DATA"] != nil
  send(["error": custom || canRead() ? "The Chrome profile with this extension was not found."
    : "macOS blocks access to the groups saved in Chrome. Open Tab Groups Helper in your Applications folder and follow the steps."])
}
