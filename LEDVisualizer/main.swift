import Cocoa

// Plain AppKit entry point (no storyboard), so the same sources build
// both from Xcode and from build.sh with swiftc alone.
let app = NSApplication.shared
let delegate = AppDelegate()
app.delegate = delegate
app.setActivationPolicy(.regular)
app.run()
