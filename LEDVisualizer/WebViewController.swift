import Cocoa
import WebKit

/// Hosts the StageWall Production page (bundled in Resources/Web) in a WKWebView
/// and supplies the native pieces a browser would normally give it:
/// file pickers, Save dialogs for downloads, alerts, and external links.
final class WebViewController: NSViewController, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate {

    private(set) var webView: WKWebView!

    // MARK: - Setup

    override func loadView() {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .default()            // keeps localStorage (your saved stage) between launches
        config.mediaTypesRequiringUserActionForPlayback = [] // videos on screens can autoplay
        config.applicationNameForUserAgent = "LEDVisualizerMac/1.0 Safari/605.1.15"

        let prefs = config.preferences
        prefs.javaScriptCanOpenWindowsAutomatically = false
        if #available(macOS 12.3, *) { prefs.isElementFullscreenEnabled = true }
        // The page is loaded from file://. These let WebGL use images/videos the page
        // loads itself without WebKit treating them as cross-origin.
        prefs.setValue(true, forKey: "allowFileAccessFromFileURLs")
        config.setValue(true, forKey: "allowUniversalAccessFromFileURLs")

        // Small Mac touch: tooltips say ⌘ instead of Ctrl.
        let macKeys = """
        document.addEventListener('DOMContentLoaded', () => {
          for (const el of document.querySelectorAll('[title]'))
            el.title = el.title.replace(/Ctrl\\+/g, '⌘');
        });
        """
        config.userContentController.addUserScript(
            WKUserScript(source: macKeys, injectionTime: .atDocumentStart, forMainFrameOnly: true))

        let wv = WKWebView(frame: NSRect(x: 0, y: 0, width: 1440, height: 900), configuration: config)
        wv.navigationDelegate = self
        wv.uiDelegate = self
        wv.allowsBackForwardNavigationGestures = false // two-finger swipes orbit the 3D view, not "go back"
        wv.allowsMagnification = false                 // pinch belongs to the 3D view
        wv.setValue(false, forKey: "drawsBackground")   // no white flash while loading
        wv.underPageBackgroundColor = Theme.background
        // Lets Safari's Develop menu inspect the app's page, to diagnose problems.
        if #available(macOS 13.3, *) { wv.isInspectable = true }
        wv.autoresizingMask = [.width, .height]
        webView = wv
        view = wv
    }

    private var didLoad = false

    // Load once the window is on screen: on some Macs WebGL hands out a dead
    // context if the page starts its 3D view while the window is still hidden.
    override func viewDidAppear() {
        super.viewDidAppear()
        guard !didLoad else { return }
        didLoad = true
        loadApp()
    }

    private func loadApp() {
        guard let webDir = Bundle.main.url(forResource: "Web", withExtension: nil) else {
            showError("The app's web files are missing from the bundle (Contents/Resources/Web).")
            return
        }
        let index = webDir.appendingPathComponent("index.html")
        webView.loadFileURL(index, allowingReadAccessTo: webDir)
    }

    // MARK: - Menu actions

    @objc func reloadPage(_ sender: Any?) { webView.reload() }
    @objc func actualSize(_ sender: Any?) { webView.pageZoom = 1 }
    @objc func zoomIn(_ sender: Any?) { webView.pageZoom = min(webView.pageZoom + 0.1, 2) }
    @objc func zoomOut(_ sender: Any?) { webView.pageZoom = max(webView.pageZoom - 0.1, 0.5) }
    @objc func openWebVersion(_ sender: Any?) { NSWorkspace.shared.open(MainMenu.webVersionURL) }
    @objc func saveShow(_ sender: Any?) {
        webView.evaluateJavaScript("document.getElementById('b-save')?.click()", completionHandler: nil)
    }

    // MARK: - Navigation

    func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction,
                 decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
        // <a download> links (Save show, Export, WAV, media) become native downloads.
        if navigationAction.shouldPerformDownload {
            decisionHandler(.download)
            return
        }
        // Anything on the web opens in the default browser, not inside the app.
        if let url = navigationAction.request.url, let scheme = url.scheme?.lowercased(),
           ["http", "https", "mailto"].contains(scheme) {
            NSWorkspace.shared.open(url)
            decisionHandler(.cancel)
            return
        }
        decisionHandler(.allow)
    }

    func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse,
                 decisionHandler: @escaping (WKNavigationResponsePolicy) -> Void) {
        decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
    }

    func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) {
        download.delegate = self
    }

    func webViewWebContentProcessDidTerminate(_ webView: WKWebView) {
        // If WebKit's renderer crashes (e.g. a huge video), come back instead of showing a blank window.
        loadApp()
    }

    // MARK: - Downloads -> Save dialog

    func download(_ download: WKDownload, decideDestinationUsing response: URLResponse,
                  suggestedFilename: String, completionHandler: @escaping (URL?) -> Void) {
        let panel = NSSavePanel()
        panel.nameFieldStringValue = suggestedFilename
        panel.canCreateDirectories = true
        panel.directoryURL = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first
        let finish: (NSApplication.ModalResponse) -> Void = { result in
            guard result == .OK, let url = panel.url else { completionHandler(nil); return }
            // The user already agreed to replace it in the Save dialog; WKDownload won't overwrite by itself.
            try? FileManager.default.removeItem(at: url)
            completionHandler(url)
        }
        if let window = view.window { panel.beginSheetModal(for: window, completionHandler: finish) }
        else { finish(panel.runModal()) }
    }

    func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
        let ns = error as NSError
        if ns.domain == NSURLErrorDomain && ns.code == NSURLErrorCancelled { return }
        showError("The file couldn't be saved.\n\(error.localizedDescription)")
    }

    // MARK: - File pickers (<input type=file>) and JS dialogs

    func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping ([URL]?) -> Void) {
        let panel = NSOpenPanel()
        panel.canChooseFiles = true
        panel.canChooseDirectories = parameters.allowsDirectories
        panel.allowsMultipleSelection = parameters.allowsMultipleSelection
        if let window = view.window {
            panel.beginSheetModal(for: window) { completionHandler($0 == .OK ? panel.urls : nil) }
        } else {
            completionHandler(panel.runModal() == .OK ? panel.urls : nil)
        }
    }

    func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping () -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        showAlert(alert) { _ in completionHandler() }
    }

    func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String,
                 initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping (Bool) -> Void) {
        let alert = NSAlert()
        alert.messageText = message
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        showAlert(alert) { completionHandler($0 == .alertFirstButtonReturn) }
    }

    func webView(_ webView: WKWebView, runJavaScriptTextInputPanelWithPrompt prompt: String,
                 defaultText: String?, initiatedByFrame frame: WKFrameInfo,
                 completionHandler: @escaping (String?) -> Void) {
        let alert = NSAlert()
        alert.messageText = prompt
        let field = NSTextField(frame: NSRect(x: 0, y: 0, width: 280, height: 24))
        field.stringValue = defaultText ?? ""
        alert.accessoryView = field
        alert.addButton(withTitle: "OK")
        alert.addButton(withTitle: "Cancel")
        alert.window.initialFirstResponder = field
        showAlert(alert) { completionHandler($0 == .alertFirstButtonReturn ? field.stringValue : nil) }
    }

    /// window.open / target=_blank: send to the default browser.
    func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration,
                 for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
        if let url = navigationAction.request.url, url.scheme?.hasPrefix("http") == true {
            NSWorkspace.shared.open(url)
        }
        return nil
    }

    // MARK: - Helpers

    private func showAlert(_ alert: NSAlert, _ done: @escaping (NSApplication.ModalResponse) -> Void) {
        if let window = view.window { alert.beginSheetModal(for: window, completionHandler: done) }
        else { done(alert.runModal()) }
    }

    private func showError(_ text: String) {
        let alert = NSAlert()
        alert.alertStyle = .warning
        alert.messageText = "StageWall Production"
        alert.informativeText = text
        alert.addButton(withTitle: "OK")
        showAlert(alert) { _ in }
    }
}
