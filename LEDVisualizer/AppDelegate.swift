import Cocoa

extension NSColor {
    /// 0xRRGGBB -> NSColor (sRGB)
    convenience init(hex: UInt32, alpha: CGFloat = 1) {
        self.init(srgbRed: CGFloat((hex >> 16) & 0xFF) / 255,
                  green: CGFloat((hex >> 8) & 0xFF) / 255,
                  blue: CGFloat(hex & 0xFF) / 255,
                  alpha: alpha)
    }
}

/// Colours taken from the web app's CSS (:root) so the window chrome matches it.
enum Theme {
    static let background = NSColor(hex: 0x0E1015) // --bg
    static let panel = NSColor(hex: 0x151820)      // --pn (header bar)
}

final class AppDelegate: NSObject, NSApplicationDelegate {
    private var windowController: MainWindowController?

    func applicationDidFinishLaunching(_ notification: Notification) {
        NSApp.appearance = NSAppearance(named: .darkAqua)
        NSApp.mainMenu = MainMenu.build()
        let wc = MainWindowController()
        wc.showWindow(nil)
        windowController = wc
        NSApp.activate(ignoringOtherApps: true)
    }

    func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }

    func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

    /// Clicking the Dock icon with no window open brings the window back.
    func applicationShouldHandleReopen(_ sender: NSApplication, hasVisibleWindows flag: Bool) -> Bool {
        if !flag { windowController?.showWindow(nil) }
        return true
    }
}

final class MainWindowController: NSWindowController, NSWindowDelegate {
    init() {
        let vc = WebViewController()
        let window = NSWindow(contentViewController: vc)
        window.styleMask = [.titled, .closable, .miniaturizable, .resizable]
        window.title = "StageWall Production"
        // Title bar takes the colour of the app's header bar, so the two read as one strip.
        window.titlebarAppearsTransparent = true
        window.backgroundColor = Theme.panel
        window.minSize = NSSize(width: 960, height: 620)
        window.collectionBehavior.insert(.fullScreenPrimary)
        window.tabbingMode = .disallowed
        window.setContentSize(NSSize(width: 1440, height: 900))
        window.center()
        window.setFrameAutosaveName("LEDVisualizerMainWindow")
        super.init(window: window)
        window.delegate = self
    }

    required init?(coder: NSCoder) { fatalError("init(coder:) is not used") }
}
