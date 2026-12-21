// swhz: lists the displays' refresh rates and changes one (CoreGraphics display modes).
//   swhz list               → [{"id":…,"name":"","w":…,"h":…,"x":…,"y":…,"hz":…,"rates":[…]}]
//   swhz set <displayID> <Hz> → {"ok":true} or {"ok":false,"error":"…"}
import Foundation
import CoreGraphics

func allModes(_ id: CGDirectDisplayID) -> [CGDisplayMode] {
  let opts = [kCGDisplayShowDuplicateLowResolutionModes as String: kCFBooleanTrue as Any] as CFDictionary
  return (CGDisplayCopyAllDisplayModes(id, opts) as? [CGDisplayMode]) ?? []
}
func same(_ a: CGDisplayMode, _ b: CGDisplayMode) -> Bool {
  return a.width == b.width && a.height == b.height && a.pixelWidth == b.pixelWidth && a.pixelHeight == b.pixelHeight
}
func r3(_ v: Double) -> Double { return (v * 1000).rounded() / 1000 }
func say(_ o: Any) {
  if let d = try? JSONSerialization.data(withJSONObject: o), let s = String(data: d, encoding: .utf8) { print(s) }
}

let args = CommandLine.arguments
if args.count >= 4 && args[1] == "set" {
  guard let id = UInt32(args[2]), let want = Double(args[3]), let cur = CGDisplayCopyDisplayMode(id) else {
    say(["ok": false, "error": "no display"]); exit(1)
  }
  let cands = allModes(id).filter { same($0, cur) && $0.refreshRate > 0 && abs($0.refreshRate - want) < 0.5 }
  guard let mode = cands.min(by: { abs($0.refreshRate - want) < abs($1.refreshRate - want) }) else {
    say(["ok": false, "error": "\(want) Hz isn't offered at this resolution"]); exit(2)
  }
  var cfg: CGDisplayConfigRef?
  guard CGBeginDisplayConfiguration(&cfg) == .success else { say(["ok": false, "error": "macOS refused the change"]); exit(3) }
  CGConfigureDisplayWithDisplayMode(cfg, id, mode, nil)
  let r = CGCompleteDisplayConfiguration(cfg, .permanently)
  say(r == .success ? ["ok": true] : ["ok": false, "error": "macOS refused the change (\(r.rawValue))"])
  exit(0)
}

var ids = [CGDirectDisplayID](repeating: 0, count: 32)
var n: UInt32 = 0
CGGetActiveDisplayList(32, &ids, &n)
var out: [[String: Any]] = []
for i in 0..<Int(n) {
  let id = ids[i]
  guard let cur = CGDisplayCopyDisplayMode(id) else { continue }
  let rates = Set(allModes(id).filter { same($0, cur) && $0.refreshRate > 0 }.map { r3($0.refreshRate) }).sorted()
  let b = CGDisplayBounds(id)
  var o: [String: Any] = ["id": Int(id), "name": "", "w": cur.pixelWidth, "h": cur.pixelHeight, "x": Int(b.origin.x), "y": Int(b.origin.y), "rates": rates]
  o["hz"] = cur.refreshRate > 0 ? r3(cur.refreshRate) : NSNull()   // built-in panels can report 0 (variable)
  out.append(o)
}
say(out)
