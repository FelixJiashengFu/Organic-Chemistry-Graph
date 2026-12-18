// Organic Chemistry Graph — macOS 外壳。
// 一个原生窗口装下 Resources/index.html（与单文件版同一份）：侧栏透出系统毛玻璃，
// 下载走保存面板，外部链接交给默认浏览器，菜单与快捷键接到页面里的 window.OCG。
import Cocoa
import WebKit
import UniformTypeIdentifiers

let repoURL = URL(string: "https://github.com/FelixJiashengFu/Organic-Chemistry-Graph")!
let releasesURL = URL(string: "https://github.com/FelixJiashengFu/Organic-Chemistry-Graph/releases")!
let siteURL = URL(string: "https://felixjiashengfu.github.io/Organic-Chemistry-Graph/")!

/// 顶部 52px 的透明条：拖动窗口、双击按系统设置缩放或最小化。
final class DragStrip: NSView {
  override var mouseDownCanMoveWindow: Bool { true }
  override func mouseDown(with event: NSEvent) {
    if event.clickCount == 2 {
      let action = UserDefaults.standard.string(forKey: "AppleActionOnDoubleClick") ?? "Maximize"
      if action == "Minimize" { window?.performMiniaturize(nil) } else if action != "None" { window?.performZoom(nil) }
    } else {
      window?.performDrag(with: event)
    }
  }
}

@MainActor
final class AppDelegate: NSObject, NSApplicationDelegate, NSWindowDelegate, WKNavigationDelegate, WKUIDelegate, WKDownloadDelegate, WKScriptMessageHandler {
  var window: NSWindow!
  var webView: WKWebView!
  var pendingSpec: (String, String)?
  var loaded = false
  var downloadNames: [ObjectIdentifier: String] = [:]

  func applicationDidFinishLaunching(_ notification: Notification) {
    buildMenu()

    let config = WKWebViewConfiguration()
    let ucc = WKUserContentController()
    ucc.add(self, name: "ocg")
    ucc.addUserScript(WKUserScript(source: "window.__OCG_SHELL__='mac';", injectionTime: .atDocumentStart, forMainFrameOnly: true))
    config.userContentController = ucc
    config.preferences.setValue(true, forKey: "allowFileAccessFromFileURLs")

    let frame = NSRect(x: 0, y: 0, width: 1280, height: 820)
    window = NSWindow(contentRect: frame, styleMask: [.titled, .closable, .miniaturizable, .resizable, .fullSizeContentView], backing: .buffered, defer: false)
    window.title = "有机化学图解"
    window.titleVisibility = .hidden
    window.titlebarAppearsTransparent = true
    window.minSize = NSSize(width: 960, height: 620)
    window.isReleasedWhenClosed = false
    window.delegate = self
    window.tabbingMode = .disallowed
    let toolbar = NSToolbar(identifier: "main")
    toolbar.showsBaselineSeparator = false
    window.toolbar = toolbar
    window.toolbarStyle = .unified

    let effect = NSVisualEffectView(frame: frame)
    effect.material = .sidebar
    effect.blendingMode = .behindWindow
    effect.state = .followsWindowActiveState
    effect.autoresizingMask = [.width, .height]
    window.contentView = effect

    webView = WKWebView(frame: effect.bounds, configuration: config)
    webView.autoresizingMask = [.width, .height]
    webView.setValue(false, forKey: "drawsBackground")
    webView.navigationDelegate = self
    webView.uiDelegate = self
    webView.allowsMagnification = true
    webView.allowsBackForwardNavigationGestures = false
    if #available(macOS 13.3, *) { webView.isInspectable = true }
    effect.addSubview(webView)

    let strip = DragStrip(frame: NSRect(x: 0, y: effect.bounds.height - 52, width: effect.bounds.width, height: 52))
    strip.autoresizingMask = [.width, .minYMargin]
    effect.addSubview(strip)

    if let url = Bundle.main.url(forResource: "index", withExtension: "html") {
      webView.loadFileURL(url, allowingReadAccessTo: url.deletingLastPathComponent())
    }

    window.setFrameAutosaveName("OCGMainWindow")
    if !window.setFrameUsingName("OCGMainWindow") { window.center() }
    window.makeKeyAndOrderFront(nil)
    NSApp.activate(ignoringOtherApps: true)
  }

  func applicationShouldTerminateAfterLastWindowClosed(_ sender: NSApplication) -> Bool { true }
  func applicationSupportsSecureRestorableState(_ app: NSApplication) -> Bool { true }

  func application(_ application: NSApplication, open urls: [URL]) {
    if let url = urls.first(where: { $0.pathExtension.lowercased() == "json" }) { openSpec(at: url) }
  }

  // MARK: 菜单

  func buildMenu() {
    let main = NSMenu()
    func item(_ title: String, _ action: Selector?, _ key: String = "", _ mods: NSEvent.ModifierFlags = .command, target: AnyObject? = nil, tag: Int = 0) -> NSMenuItem {
      let m = NSMenuItem(title: title, action: action, keyEquivalent: key)
      m.keyEquivalentModifierMask = mods
      m.target = target
      m.tag = tag
      return m
    }
    func submenu(_ title: String, _ items: [NSMenuItem]) -> NSMenuItem {
      let top = NSMenuItem(title: title, action: nil, keyEquivalent: "")
      let menu = NSMenu(title: title)
      items.forEach { menu.addItem($0) }
      top.submenu = menu
      main.addItem(top)
      return top
    }
    let appName = "Organic Chemistry Graph"
    _ = submenu(appName, [
      item("关于 \(appName)", #selector(showAbout), target: self),
      .separator(),
      item("隐藏 \(appName)", #selector(NSApplication.hide(_:)), "h"),
      item("隐藏其他", #selector(NSApplication.hideOtherApplications(_:)), "h", [.command, .option]),
      item("全部显示", #selector(NSApplication.unhideAllApplications(_:))),
      .separator(),
      item("退出 \(appName)", #selector(NSApplication.terminate(_:)), "q"),
    ])
    _ = submenu("文件", [
      item("打开机理规格…", #selector(openSpecPanel), "o", target: self),
      .separator(),
      item("关闭窗口", #selector(NSWindow.performClose(_:)), "w"),
    ])
    _ = submenu("编辑", [
      item("撤销", Selector(("undo:")), "z"),
      item("重做", Selector(("redo:")), "z", [.command, .shift]),
      .separator(),
      item("剪切", #selector(NSText.cut(_:)), "x"),
      item("拷贝", #selector(NSText.copy(_:)), "c"),
      item("粘贴", #selector(NSText.paste(_:)), "v"),
      item("全选", #selector(NSText.selectAll(_:)), "a"),
      .separator(),
      item("搜索专题与命令…", #selector(showPalette), "k", target: self),
    ])
    let views: [(String, String)] = [("概览", "home"), ("机理专题", "library"), ("分子工作台", "molecule"), ("反应与对比", "reaction"), ("机理工作室", "studio"), ("关于与许可", "about")]
    var viewItems: [NSMenuItem] = views.enumerated().map { i, v in
      let m = item(v.0, #selector(goView(_:)), "\(i + 1)", target: self, tag: i)
      m.representedObject = v.1
      return m
    }
    viewItems += [
      .separator(),
      item("实际大小", #selector(zoomReset), "0", target: self),
      item("放大", #selector(zoomIn), "+", target: self),
      item("缩小", #selector(zoomOut), "-", target: self),
      .separator(),
      item("进入全屏幕", #selector(NSWindow.toggleFullScreen(_:)), "f", [.command, .control]),
    ]
    _ = submenu("显示", viewItems)
    let windowMenu = submenu("窗口", [
      item("最小化", #selector(NSWindow.performMiniaturize(_:)), "m"),
      item("缩放", #selector(NSWindow.performZoom(_:))),
    ])
    NSApp.windowsMenu = windowMenu.submenu
    let help = submenu("帮助", [
      item("项目主页", #selector(openLink(_:)), target: self, tag: 0),
      item("版本发布", #selector(openLink(_:)), target: self, tag: 1),
      item("在线网站", #selector(openLink(_:)), target: self, tag: 2),
    ])
    NSApp.helpMenu = help.submenu
    NSApp.mainMenu = main
  }

  func js(_ code: String) { webView?.evaluateJavaScript(code, completionHandler: nil) }
  func jsString(_ s: String) -> String {
    let data = try! JSONSerialization.data(withJSONObject: [s], options: [])
    let arr = String(data: data, encoding: .utf8)!
    return String(arr.dropFirst().dropLast())
  }

  @objc func goView(_ sender: NSMenuItem) {
    window.makeKeyAndOrderFront(nil)
    if let v = sender.representedObject as? String { js("window.OCG&&OCG.go(\(jsString(v)))") }
  }
  @objc func showPalette() { window.makeKeyAndOrderFront(nil); js("window.OCG&&OCG.palette()") }
  @objc func zoomIn() { webView.pageZoom = min(webView.pageZoom + 0.1, 2.0) }
  @objc func zoomOut() { webView.pageZoom = max(webView.pageZoom - 0.1, 0.6) }
  @objc func zoomReset() { webView.pageZoom = 1.0 }
  @objc func openLink(_ sender: NSMenuItem) { NSWorkspace.shared.open([repoURL, releasesURL, siteURL][sender.tag]) }

  @objc func showAbout() {
    let credits = NSMutableAttributedString(string: "逐帧核验的有机反应机理、分子工作台、机理工作室与 ChemDraw 可编辑导出。整个 App 离线运行。\n\n代码：AGPL-3.0-only · 文字与图示：CC BY-SA 4.0\n合并了 ChemDraw Skill（ZiChenWang114514/chemdraw-skill）。", attributes: [
      .font: NSFont.systemFont(ofSize: 11), .foregroundColor: NSColor.secondaryLabelColor,
    ])
    NSApp.orderFrontStandardAboutPanel(options: [
      .applicationName: "有机化学图解",
      .credits: credits,
    ])
  }

  @objc func openSpecPanel() {
    let panel = NSOpenPanel()
    panel.allowedContentTypes = [.json]
    panel.allowsMultipleSelection = false
    panel.message = "选择一个机理规格 JSON 文件"
    panel.beginSheetModal(for: window) { [weak self] resp in
      guard resp == .OK, let url = panel.url else { return }
      self?.openSpec(at: url)
    }
  }

  func openSpec(at url: URL) {
    guard let text = try? String(contentsOf: url, encoding: .utf8) else { return }
    if loaded { js("window.OCG&&OCG.openSpec(\(jsString(text)),\(jsString(url.lastPathComponent)))") } else { pendingSpec = (text, url.lastPathComponent) }
  }

  // MARK: 页面 → 原生

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage) {
    guard let body = message.body as? [String: Any], let type = body["type"] as? String else { return }
    if type == "open", let s = body["url"] as? String, let url = URL(string: s), ["http", "https", "mailto"].contains(url.scheme ?? "") {
      NSWorkspace.shared.open(url)
    }
  }

  // MARK: 导航与下载

  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
    loaded = true
    if let (text, name) = pendingSpec {
      pendingSpec = nil
      js("window.OCG&&OCG.openSpec(\(jsString(text)),\(jsString(name)))")
    }
  }

  func webView(_ webView: WKWebView, decidePolicyFor navigationAction: WKNavigationAction, decisionHandler: @escaping @MainActor @Sendable (WKNavigationActionPolicy) -> Void) {
    if navigationAction.shouldPerformDownload { decisionHandler(.download); return }
    if let url = navigationAction.request.url, let scheme = url.scheme?.lowercased(), ["http", "https", "mailto"].contains(scheme) {
      NSWorkspace.shared.open(url)
      decisionHandler(.cancel)
      return
    }
    decisionHandler(.allow)
  }

  func webView(_ webView: WKWebView, decidePolicyFor navigationResponse: WKNavigationResponse, decisionHandler: @escaping @MainActor @Sendable (WKNavigationResponsePolicy) -> Void) {
    decisionHandler(navigationResponse.canShowMIMEType ? .allow : .download)
  }

  func webView(_ webView: WKWebView, navigationAction: WKNavigationAction, didBecome download: WKDownload) { download.delegate = self }
  func webView(_ webView: WKWebView, navigationResponse: WKNavigationResponse, didBecome download: WKDownload) { download.delegate = self }

  func download(_ download: WKDownload, decideDestinationUsing response: URLResponse, suggestedFilename: String, completionHandler: @escaping @MainActor @Sendable (URL?) -> Void) {
    let panel = NSSavePanel()
    panel.nameFieldStringValue = suggestedFilename
    panel.canCreateDirectories = true
    panel.isExtensionHidden = false
    if let dl = FileManager.default.urls(for: .downloadsDirectory, in: .userDomainMask).first { panel.directoryURL = dl }
    panel.beginSheetModal(for: window) { [weak self] resp in
      guard resp == .OK, let url = panel.url else { completionHandler(nil); return }
      try? FileManager.default.removeItem(at: url)
      self?.downloadNames[ObjectIdentifier(download)] = url.lastPathComponent
      completionHandler(url)
    }
  }

  func downloadDidFinish(_ download: WKDownload) {
    if let name = downloadNames.removeValue(forKey: ObjectIdentifier(download)) { js("window.OCG&&OCG.saved(\(jsString(name)))") }
  }

  func download(_ download: WKDownload, didFailWithError error: Error, resumeData: Data?) {
    downloadNames.removeValue(forKey: ObjectIdentifier(download))
    js("window.OCG&&OCG.toast(\(jsString("保存失败：" + error.localizedDescription)),'bad')")
  }

  // MARK: 页面里的弹窗、新窗口与文件选择

  func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for navigationAction: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
    if let url = navigationAction.request.url, ["http", "https", "mailto"].contains(url.scheme?.lowercased() ?? "") { NSWorkspace.shared.open(url) }
    return nil
  }

  func webView(_ webView: WKWebView, runOpenPanelWith parameters: WKOpenPanelParameters, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable ([URL]?) -> Void) {
    let panel = NSOpenPanel()
    panel.allowsMultipleSelection = parameters.allowsMultipleSelection
    panel.canChooseDirectories = false
    panel.allowedContentTypes = [.json]
    panel.beginSheetModal(for: window) { resp in completionHandler(resp == .OK ? panel.urls : nil) }
  }

  func webView(_ webView: WKWebView, runJavaScriptAlertPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable () -> Void) {
    let alert = NSAlert()
    alert.messageText = message
    alert.beginSheetModal(for: window) { _ in completionHandler() }
  }

  func webView(_ webView: WKWebView, runJavaScriptConfirmPanelWithMessage message: String, initiatedByFrame frame: WKFrameInfo, completionHandler: @escaping @MainActor @Sendable (Bool) -> Void) {
    let alert = NSAlert()
    alert.messageText = message
    alert.addButton(withTitle: "好")
    alert.addButton(withTitle: "取消")
    alert.beginSheetModal(for: window) { resp in completionHandler(resp == .alertFirstButtonReturn) }
  }

  func webViewWebContentProcessDidTerminate(_ webView: WKWebView) { webView.reload() }
}

@main
struct OrganicChemistryGraphApp {
  @MainActor static func main() {
    let app = NSApplication.shared
    let delegate = AppDelegate()
    app.delegate = delegate
    app.setActivationPolicy(.regular)
    app.run()
  }
}
