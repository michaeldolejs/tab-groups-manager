// A minimal read-only LevelDB reader. It never takes the database lock and never writes.
import Foundation

typealias Bytes = [UInt8]
enum DBError: Error { case corrupt(String) }

struct Cursor {
  let b: Bytes
  var i = 0
  init(_ b: Bytes, at i: Int = 0) { self.b = b; self.i = i }
  var done: Bool { i >= b.count }
  mutating func byte() throws -> UInt8 {
    guard i < b.count else { throw DBError.corrupt("end of data") }
    i += 1
    return b[i - 1]
  }
  mutating func take(_ n: Int) throws -> Bytes {
    guard n >= 0, n <= b.count - i else { throw DBError.corrupt("end of data") }
    i += n
    return Bytes(b[(i - n)..<i])
  }
  mutating func varint() throws -> Int {
    var v: UInt64 = 0, shift: UInt64 = 0
    while true {
      let x = try byte()
      v |= UInt64(x & 0x7f) << shift
      if x < 0x80 { return Int(truncatingIfNeeded: v) }
      shift += 7
      if shift > 63 { throw DBError.corrupt("varint") }
    }
  }
  mutating func fixed(_ n: Int) throws -> UInt64 {
    try take(n).enumerated().reduce(0) { $0 | UInt64($1.element) << UInt64($1.offset * 8) }
  }
  mutating func string() throws -> Bytes { try take(try varint()) }
}

func unsnappy(_ src: Bytes) throws -> Bytes {
  var c = Cursor(src)
  let size = try c.varint()
  var out = Bytes()
  while !c.done {
    let tag = Int(try c.byte())
    if tag & 3 == 0 {
      var n = tag >> 2
      if n >= 60 { n = Int(try c.fixed(n - 59)) }
      out += try c.take(n + 1)
      continue
    }
    let n: Int, back: Int
    switch tag & 3 {
    case 1: n = (tag >> 2 & 7) + 4; back = (tag >> 5) << 8 | Int(try c.byte())
    case 2: n = (tag >> 2) + 1; back = Int(try c.fixed(2))
    default: n = (tag >> 2) + 1; back = Int(try c.fixed(4))
    }
    guard back > 0, back <= out.count else { throw DBError.corrupt("snappy") }
    for _ in 0..<n { out.append(out[out.count - back]) }
  }
  guard out.count == size else { throw DBError.corrupt("snappy size") }
  return out
}

/// Records of a write-ahead log or manifest. A torn record at the end is ignored.
func logRecords(_ data: Bytes) -> [Bytes] {
  var out: [Bytes] = [], part = Bytes(), i = 0
  while i + 7 <= data.count {
    let left = 32768 - i % 32768
    if left < 7 { i += left; continue }
    let n = Int(data[i + 4]) | Int(data[i + 5]) << 8, type = data[i + 6]
    if type == 0 { i += left; continue }
    guard i + 7 + n <= data.count else { break }
    let body = data[(i + 7)..<(i + 7 + n)]
    if type == 1 || type == 2 { part = [] }
    part += body
    if type == 1 || type == 4 { out.append(part) }
    i += 7 + n
  }
  return out
}

struct LevelDB {
  private var found: [Bytes: (seq: UInt64, value: Bytes?)] = [:]
  private let prefix: Bytes

  /// Reads all live entries whose key starts with `prefix`.
  static func read(_ dir: URL, prefix: String) throws -> [Bytes: Bytes] {
    // Chrome may compact files while they are being read; then simply start over.
    for attempt in 0..<4 {
      do {
        var db = LevelDB(prefix: Bytes(prefix.utf8))
        try db.load(dir)
        return db.found.compactMapValues { $0.value }
      } catch {
        if attempt == 3 { throw error }
        usleep(150_000)
      }
    }
    return [:]
  }
  private init(prefix: Bytes) { self.prefix = prefix }

  private mutating func add(_ key: Bytes, _ seq: UInt64, _ value: Bytes?) {
    guard key.starts(with: prefix) else { return }
    if let old = found[key], old.seq >= seq { return }
    found[key] = (seq, value)
  }

  private mutating func load(_ dir: URL) throws {
    func file(_ name: String) throws -> Bytes { Bytes(try Data(contentsOf: dir.appendingPathComponent(name))) }
    let current = String(decoding: try file("CURRENT"), as: UTF8.self).trimmingCharacters(in: .whitespacesAndNewlines)
    var tables = Set<Int>(), firstLog = 0
    for record in logRecords(try file(current)) {
      var c = Cursor(record)
      while !c.done {
        switch try c.varint() {
        case 1: _ = try c.string()
        case 2: firstLog = try c.varint()
        case 3, 4, 9: _ = try c.varint()
        case 5: _ = try c.varint(); _ = try c.string()
        case 6: _ = try c.varint(); tables.remove(try c.varint())
        case 7:
          _ = try c.varint(); tables.insert(try c.varint())
          _ = try c.varint(); _ = try c.string(); _ = try c.string()
        default: throw DBError.corrupt("manifest")
        }
      }
    }
    for n in tables { try table(try file(String(format: "%06d.ldb", n))) }
    for name in try FileManager.default.contentsOfDirectory(atPath: dir.path) where name.hasSuffix(".log") {
      guard let n = Int(name.dropLast(4)), n >= firstLog else { continue }
      for record in logRecords(try file(name)) {
        var c = Cursor(record)
        var seq = try c.fixed(8)
        for _ in 0..<(try c.fixed(4)) {
          let put = try c.byte() == 1
          let key = try c.string()
          add(key, seq, put ? try c.string() : nil)
          seq += 1
        }
      }
    }
  }

  private mutating func table(_ data: Bytes) throws {
    guard data.count >= 48 else { throw DBError.corrupt("table") }
    func block(_ c: inout Cursor) throws -> [(Bytes, Bytes)] {
      let at = try c.varint(), size = try c.varint()
      guard at >= 0, size >= 0, at + size < data.count else { throw DBError.corrupt("block") }
      var raw = Bytes(data[at..<(at + size)])
      switch data[at + size] {
      case 0: break
      case 1: raw = try unsnappy(raw)
      default: throw DBError.corrupt("unknown compression")
      }
      var tail = Cursor(raw, at: raw.count - 4)
      let end = raw.count - 4 - 4 * Int(try tail.fixed(4))
      var e = Cursor(raw), key = Bytes(), out: [(Bytes, Bytes)] = []
      while e.i < end {
        let shared = try e.varint(), own = try e.varint(), length = try e.varint()
        key = Bytes(key.prefix(shared)) + (try e.take(own))
        out.append((key, try e.take(length)))
      }
      return out
    }
    var footer = Cursor(data, at: data.count - 48)
    _ = try footer.varint(); _ = try footer.varint()
    for (_, handle) in try block(&footer) {
      var h = Cursor(handle)
      for (key, value) in try block(&h) where key.count >= 8 {
        var t = Cursor(key, at: key.count - 8)
        let tag = try t.fixed(8)
        add(Bytes(key.dropLast(8)), tag >> 8, tag & 0xff == 1 ? value : nil)
      }
    }
  }
}
