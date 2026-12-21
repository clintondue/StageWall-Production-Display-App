// swhz: lists the displays' refresh rates and changes one (CoreGraphics display modes).
//   swhz list                → [{"id":…,"name":"","w":…,"h":…,"x":…,"y":…,"hz":…,"rates":[…]}]
//   swhz set <displayID> <Hz> → {"ok":true} or {"ok":false,"error":"…"}
import Foundation
import CoreGraphics

typealias J = [String: Any]

func allModes(_ id: CGDirectDisplayID) -> [CGDisplayMode] {
  let opts: CFDictionary = [kCGDisplayShowDuplicateLowResolutionModes as String: true] as CFDictionary
  guard let list = CGDisplayCopyAllDisplayModes(id, opts) as? [CGDisplayMode] else { return [] }
  return list
}
func same(_ a: CGDisplayMode, _ b: CGDisplayMode) -> Bool {
  return a.width == b.width && a.height == b.height && a.pixelWidth == b.pixelWidth && a.pixelHeight == b.pixelHeight
}
func r3(_ v: Double) -> Double { return (v * 1000).rounded() / 1000 }
func say(_ o: Any) {
  if JSONSerialization.isValidJSONObject(o), let d = try? JSONSerialization.data(withJSONObject: o, options: []),
     let s = String(data: d, encoding: .utf8) { print(s) }
}
func fail(_ msg: String, _ code: Int32) -> Never {
  let o: J = ["ok": false, "error": msg]
  say(o)
  exit(code)
}

let args = CommandLine.arguments
if args.count >= 4 && args[1] == "set" {
  guard let id = UInt32(args[2]), let want = Double(args[3]) else { fail("bad arguments", 1) }
  guard let cur = CGDisplayCopyDisplayMode(id) else { fail("no display", 1) }
  let cands = allModes(id).filter { same($0, cur) && $0.refreshRate > 0 && abs($0.refreshRate - want) < 0.5 }
  guard let mode = cands.min(by: { abs($0.refreshRate - want) < abs($1.refreshRate - want) }) else {
    fail("\(want) Hz isn't offered at this resolution", 2)
  }
  var cfg: CGDisplayConfigRef? = nil
  if CGBeginDisplayConfiguration(&cfg) != .success { fail("macOS refused the change", 3) }
  _ = CGConfigureDisplayWithDisplayMode(cfg, id, mode, nil)
  let r = CGCompleteDisplayConfiguration(cfg, .permanently)
  if r != .success { fail("macOS refused the change (\(r.rawValue))", 4) }
  let ok: J = ["ok": true]
  say(ok)
  exit(0)
}

var ids = [CGDirectDisplayID](repeating: 0, count: 32)
var n: UInt32 = 0
_ = CGGetActiveDisplayList(32, &ids, &n)
var out: [J] = []
for i in 0..<Int(n) {
  let id = ids[i]
  guard let cur = CGDisplayCopyDisplayMode(id) else { continue }
  let rates: [Double] = Array(Set(allModes(id).filter { same($0, cur) && $0.refreshRate > 0 }.map { r3($0.refreshRate) })).sorted()
  let b = CGDisplayBounds(id)
  var o: J = ["id": Int(id), "name": "", "w": cur.pixelWidth, "h": cur.pixelHeight, "x": Int(b.origin.x), "y": Int(b.origin.y), "rates": rates]
  if cur.refreshRate > 0 { o["hz"] = r3(cur.refreshRate) } else { o["hz"] = NSNull() }   // built-in panels can report 0 (variable)
  out.append(o)
}
say(out)
