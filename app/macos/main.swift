// Organic Chemistry Graph — macOS 外壳。
// 一个原生窗口装下 Resources/index.html（与单文件版同一份）：侧栏透出系统毛玻璃，
// 下载走保存面板，外部链接交给默认浏览器，菜单与快捷键接到页面里的 window.OCG。
import Cocoa
import WebKit
import UniformTypeIdentifiers

let repoURL = URL(string: "https://github.com/FelixJiashengFu/Organic-Chemistry-Reaction")!
let releasesURL = URL(string: "https://github.com/FelixJiashengFu/Organic-Chemistry-Reaction/releases")!
let siteURL = URL(string: "https://felixjiashengfu.github.io/Organic-Chemistry-Reaction/")!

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
  let net = NetBridge()

  func applicationDidFinishLaunching(_ notification: Notification) {
    buildMenu()

    let config = WKWebViewConfiguration()
    let ucc = WKUserContentController()
    ucc.add(self, name: "ocg")
    ucc.addScriptMessageHandler(net, contentWorld: .page, name: "ocgNet")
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
    net.webView = webView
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
      item("联网与模型…", #selector(showSettings), ",", target: self),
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
    let views: [(String, String)] = [("概览", "home"), ("机理专题", "library"), ("分子工作台", "molecule"), ("反应与对比", "reaction"), ("机理工作室", "studio"), ("联网与模型", "settings"), ("关于与许可", "about")]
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
  @objc func showSettings() { window.makeKeyAndOrderFront(nil); js("window.OCG&&OCG.go('settings')") }
  @objc func showPalette() { window.makeKeyAndOrderFront(nil); js("window.OCG&&OCG.palette()") }
  @objc func zoomIn() { webView.pageZoom = min(webView.pageZoom + 0.1, 2.0) }
  @objc func zoomOut() { webView.pageZoom = max(webView.pageZoom - 0.1, 0.6) }
  @objc func zoomReset() { webView.pageZoom = 1.0 }
  @objc func openLink(_ sender: NSMenuItem) { NSWorkspace.shared.open([repoURL, releasesURL, siteURL][sender.tag]) }

  @objc func showAbout() {
    let credits = NSMutableAttributedString(string: "逐帧核验的有机反应机理、分子工作台、机理工作室与 ChemDraw 可编辑导出。默认离线运行；联网查询与模型 API 需要在「联网与模型」里手动打开。\n\n代码：AGPL-3.0-only · 文字与图示：CC BY-SA 4.0\n合并了 ChemDraw Skill（ZiChenWang114514/chemdraw-skill）。", attributes: [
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

// MARK: - 联网（默认关闭）
// 页面只能经 ocgNet 这一条通道上网：化学数据库只认 OPSIN 与 PubChem 两个地址；模型请求只发往设置里的接口地址
// （https，或本机 http），鉴权头由这里加上。API 密钥存在钥匙串里，与接口主机绑定，页面永远拿不到。

let keychainService = "io.github.felixjiashengfu.organic-chemistry-graph.api-key"
let anthropicVersion = "2026-10-21"

struct Endpoint {
  var baseURL: String
  var model: String
}

struct OnlineConfig {
  var lookups = false
  var ai = false
  var provider = "anthropic"
  var anthropic = Endpoint(baseURL: "https://api.anthropic.com", model: "claude-opus-5-5")
  var openai = Endpoint(baseURL: "", model: "")

  static let defaultsKey = "OCGOnline"

  var current: Endpoint { provider == "openai" ? openai : anthropic }

  static func load() -> OnlineConfig {
    var c = OnlineConfig()
    guard let d = UserDefaults.standard.dictionary(forKey: defaultsKey) else { return c }
    c.lookups = d["lookups"] as? Bool ?? false
    c.ai = d["ai"] as? Bool ?? false
    if let p = d["provider"] as? String, ["anthropic", "openai"].contains(p) { c.provider = p }
    for (name, kp) in [("anthropic", \OnlineConfig.anthropic), ("openai", \OnlineConfig.openai)] {
      if let e = d[name] as? [String: Any] {
        if let b = e["baseURL"] as? String, let ok = OnlineConfig.cleanBaseURL(b) { c[keyPath: kp].baseURL = ok }
        if let m = e["model"] as? String, OnlineConfig.validModel(m) { c[keyPath: kp].model = m }
      }
    }
    return c
  }

  /// 页面传来的设置：每一项都重新校验，不合格就整体拒绝
  static func from(_ d: [String: Any]) throws -> OnlineConfig {
    var c = OnlineConfig()
    c.lookups = d["lookups"] as? Bool ?? false
    c.ai = d["ai"] as? Bool ?? false
    guard let p = d["provider"] as? String, ["anthropic", "openai"].contains(p) else { throw NetError.bad("未知的模型来源") }
    c.provider = p
    for (name, kp) in [("anthropic", \OnlineConfig.anthropic), ("openai", \OnlineConfig.openai)] {
      let e = d[name] as? [String: Any] ?? [:]
      guard let b = OnlineConfig.cleanBaseURL(e["baseURL"] as? String ?? "") else { throw NetError.bad("接口地址要用 https，只有本机（localhost）可以用 http") }
      let m = (e["model"] as? String ?? "").trimmingCharacters(in: .whitespaces)
      guard m.isEmpty || OnlineConfig.validModel(m) else { throw NetError.bad("模型名里有不支持的字符") }
      c[keyPath: kp] = Endpoint(baseURL: b, model: m)
    }
    return c
  }

  func save() {
    UserDefaults.standard.set([
      "lookups": lookups, "ai": ai, "provider": provider,
      "anthropic": ["baseURL": anthropic.baseURL, "model": anthropic.model],
      "openai": ["baseURL": openai.baseURL, "model": openai.model],
    ] as [String: Any], forKey: OnlineConfig.defaultsKey)
  }

  func dict() -> [String: Any] {
    [
      "lookups": lookups, "ai": ai, "provider": provider,
      "anthropic": ["baseURL": anthropic.baseURL, "model": anthropic.model],
      "openai": ["baseURL": openai.baseURL, "model": openai.model],
    ]
  }

  static func isLocalHost(_ host: String) -> Bool { ["localhost", "127.0.0.1", "::1"].contains(host.lowercased()) }

  /// 空串表示还没填；nil 表示不合格
  static func cleanBaseURL(_ raw: String) -> String? {
    var s = raw.trimmingCharacters(in: .whitespacesAndNewlines)
    if s.isEmpty { return "" }
    while s.hasSuffix("/") { s.removeLast() }
    guard let u = URLComponents(string: s), let scheme = u.scheme?.lowercased(), let host = u.host, !host.isEmpty,
          u.user == nil, u.password == nil, u.query == nil, u.fragment == nil else { return nil }
    if scheme == "https" { return s }
    if scheme == "http" && isLocalHost(host) { return s }
    return nil
  }

  static func validModel(_ m: String) -> Bool {
    !m.isEmpty && m.count <= 200 && m.unicodeScalars.allSatisfy { CharacterSet.alphanumerics.contains($0) || "._:/@+-".unicodeScalars.contains($0) }
  }

  /// 密钥绑定的“主机[:端口]”
  static func hostKey(_ baseURL: String) -> String? {
    guard let u = URLComponents(string: baseURL), let host = u.host?.lowercased(), !host.isEmpty else { return nil }
    return u.port.map { "\(host):\($0)" } ?? host
  }
}

enum NetError: LocalizedError {
  case bad(String)
  var errorDescription: String? { if case .bad(let s) = self { return s }; return nil }
}

/// 钥匙串：每个来源一条通用密码，备注里记着绑定的主机
enum Keychain {
  static func base(_ provider: String) -> [String: Any] {
    [kSecClass as String: kSecClassGenericPassword, kSecAttrService as String: keychainService, kSecAttrAccount as String: provider]
  }

  /// 只读属性（不读密钥本身，不会弹出授权）
  static func boundHost(_ provider: String) -> String? {
    var q = base(provider)
    q[kSecReturnAttributes as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var out: CFTypeRef?
    guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let a = out as? [String: Any] else { return nil }
    return a[kSecAttrComment as String] as? String
  }

  static func save(_ provider: String, key: String, host: String) -> OSStatus {
    SecItemDelete(base(provider) as CFDictionary)
    var q = base(provider)
    q[kSecValueData as String] = Data(key.utf8)
    q[kSecAttrComment as String] = host
    q[kSecAttrLabel as String] = "Organic Chemistry Graph — \(provider == "openai" ? "OpenAI 兼容接口" : "Claude") API 密钥"
    return SecItemAdd(q as CFDictionary, nil)
  }

  static func read(_ provider: String, host: String) -> String? {
    var q = base(provider)
    q[kSecReturnData as String] = true
    q[kSecReturnAttributes as String] = true
    q[kSecMatchLimit as String] = kSecMatchLimitOne
    var out: CFTypeRef?
    guard SecItemCopyMatching(q as CFDictionary, &out) == errSecSuccess, let a = out as? [String: Any],
          (a[kSecAttrComment as String] as? String) == host, let data = a[kSecValueData as String] as? Data else { return nil }
    return String(data: data, encoding: .utf8)
  }

  static func delete(_ provider: String) { SecItemDelete(base(provider) as CFDictionary) }
}

@MainActor
final class NetBridge: NSObject, WKScriptMessageHandlerWithReply {
  weak var webView: WKWebView?
  var tasks: [String: Task<Void, Never>] = [:]
  let session: URLSession = {
    let c = URLSessionConfiguration.ephemeral
    c.timeoutIntervalForRequest = 180
    c.timeoutIntervalForResource = 900
    c.httpCookieStorage = nil
    c.urlCache = nil
    let v = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as? String ?? "dev"
    c.httpAdditionalHeaders = ["User-Agent": "OrganicChemistryGraph/\(v) (macOS)"]
    return URLSession(configuration: c)
  }()

  func userContentController(_ userContentController: WKUserContentController, didReceive message: WKScriptMessage, replyHandler: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
    guard message.frameInfo.isMainFrame, let body = message.body as? [String: Any], let op = body["op"] as? String else {
      replyHandler(nil, "只接受主页面的请求")
      return
    }
    switch op {
    case "config.get":
      replyHandler(state(), nil)
    case "config.set":
      do {
        try OnlineConfig.from(body["config"] as? [String: Any] ?? [:]).save()
        replyHandler(state(), nil)
      } catch { replyHandler(nil, error.localizedDescription) }
    case "key.set":
      let provider = body["provider"] as? String ?? ""
      let key = (body["key"] as? String ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
      let cfg = OnlineConfig.load()
      let ep = provider == "openai" ? cfg.openai : cfg.anthropic
      guard ["anthropic", "openai"].contains(provider) else { replyHandler(nil, "未知的模型来源"); return }
      guard !key.isEmpty, key.count <= 1000, !key.contains(where: { $0.isWhitespace }) else { replyHandler(nil, "密钥格式不对"); return }
      guard let host = OnlineConfig.hostKey(ep.baseURL) else { replyHandler(nil, "先填好接口地址，再保存密钥"); return }
      let st = Keychain.save(provider, key: key, host: host)
      if st == errSecSuccess { replyHandler(state(), nil) } else { replyHandler(nil, "钥匙串写入失败（\(st)）") }
    case "key.delete":
      let provider = body["provider"] as? String ?? ""
      guard ["anthropic", "openai"].contains(provider) else { replyHandler(nil, "未知的模型来源"); return }
      Keychain.delete(provider)
      replyHandler(state(), nil)
    case "fetch":
      lookup(body, replyHandler)
    case "ai":
      model(body, replyHandler)
    case "ai.cancel":
      if let id = body["id"] as? String { tasks[id]?.cancel() }
      replyHandler(true, nil)
    default:
      replyHandler(nil, "未知操作")
    }
  }

  func state() -> [String: Any] {
    let c = OnlineConfig.load()
    var d = c.dict()
    var keys: [String: Any] = [:]
    for (p, ep) in [("anthropic", c.anthropic), ("openai", c.openai)] {
      let bound = Keychain.boundHost(p)
      keys[p] = ["saved": bound != nil, "host": bound ?? "", "ok": bound != nil && bound == OnlineConfig.hostKey(ep.baseURL)]
    }
    d["keys"] = keys
    return d
  }

  // 化学数据库：只放行这两个地址
  static func allowedLookup(_ url: URL) -> Bool {
    guard url.scheme == "https", let host = url.host?.lowercased(), url.user == nil, url.port == nil else { return false }
    if host == "www.ebi.ac.uk" { return url.path.hasPrefix("/opsin/ws/") }
    if host == "pubchem.ncbi.nlm.nih.gov" { return url.path.hasPrefix("/rest/pug/") }
    return false
  }

  static func formEncode(_ form: [String: String]) -> Data {
    let ok = CharacterSet(charactersIn: "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~")
    let s = form.keys.sorted().map { k in
      (k.addingPercentEncoding(withAllowedCharacters: ok) ?? "") + "=" + (form[k]!.addingPercentEncoding(withAllowedCharacters: ok) ?? "")
    }.joined(separator: "&")
    return Data(s.utf8)
  }

  func lookup(_ body: [String: Any], _ reply: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
    guard OnlineConfig.load().lookups else { reply(nil, "联网查询没有打开"); return }
    guard let s = body["url"] as? String, let url = URL(string: s), NetBridge.allowedLookup(url) else { reply(nil, "这个地址不在允许名单里"); return }
    var req = URLRequest(url: url, timeoutInterval: 25)
    req.setValue("application/json", forHTTPHeaderField: "Accept")
    if (body["method"] as? String) == "POST" {
      guard let form = body["form"] as? [String: String], form.values.allSatisfy({ $0.count <= 4000 }) else { reply(nil, "表单格式不对"); return }
      req.httpMethod = "POST"
      req.setValue("application/x-www-form-urlencoded", forHTTPHeaderField: "Content-Type")
      req.httpBody = NetBridge.formEncode(form)
    }
    let session = self.session
    Task { @MainActor in
      do {
        let (data, resp) = try await session.data(for: req)
        let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
        reply(["status": status, "body": String(decoding: data.prefix(2_000_000), as: UTF8.self)], nil)
      } catch {
        reply(nil, "网络错误：" + error.localizedDescription)
      }
    }
  }

  // 模型：地址与鉴权全由设置决定；页面只给请求体
  func model(_ body: [String: Any], _ reply: @escaping @MainActor @Sendable (Any?, String?) -> Void) {
    let cfg = OnlineConfig.load()
    guard cfg.ai else { reply(nil, "模型 API 没有打开"); return }
    guard let id = body["id"] as? String, !id.isEmpty, id.count <= 80, tasks[id] == nil else { reply(nil, "请求编号不对"); return }
    let kind = body["kind"] as? String ?? ""
    let ep = cfg.current
    guard !ep.baseURL.isEmpty, let host = OnlineConfig.hostKey(ep.baseURL) else { reply(nil, "还没填接口地址"); return }
    let local = URLComponents(string: ep.baseURL).flatMap { $0.host }.map(OnlineConfig.isLocalHost) ?? false
    let key = Keychain.read(cfg.provider, host: host)
    if key == nil && !(cfg.provider == "openai" && local) { reply(nil, "还没有为 \(host) 保存密钥"); return }

    let path: String
    switch (cfg.provider, kind) {
    case ("anthropic", "chat"): path = "/v1/messages"
    case ("anthropic", "models"): path = "/v1/models?limit=1000"
    case ("openai", "chat"): path = "/chat/completions"
    case ("openai", "models"): path = "/models"
    default: reply(nil, "未知请求"); return
    }
    guard let url = URL(string: ep.baseURL + path) else { reply(nil, "接口地址不对"); return }
    var req = URLRequest(url: url, timeoutInterval: 180)
    if kind == "chat" {
      guard let text = body["body"] as? String, text.utf8.count <= 4_000_000, let data = text.data(using: .utf8),
            (try? JSONSerialization.jsonObject(with: data)) is [String: Any] else { reply(nil, "请求体不对"); return }
      req.httpMethod = "POST"
      req.httpBody = data
      req.setValue("application/json", forHTTPHeaderField: "Content-Type")
      req.setValue("text/event-stream", forHTTPHeaderField: "Accept")
    }
    if cfg.provider == "anthropic" {
      req.setValue(key, forHTTPHeaderField: "x-api-key")
      req.setValue(anthropicVersion, forHTTPHeaderField: "anthropic-version")
      if let beta = body["beta"] as? String, !beta.isEmpty {
        guard beta.range(of: "^[a-z0-9-]+(,[a-z0-9-]+)*$", options: .regularExpression) != nil else { reply(nil, "beta 头不对"); return }
        req.setValue(beta, forHTTPHeaderField: "anthropic-beta")
      }
    } else if let key {
      req.setValue("Bearer " + key, forHTTPHeaderField: "Authorization")
    }

    let session = self.session
    tasks[id] = Task { @MainActor [weak self] in
      defer { self?.tasks[id] = nil }
      do {
        if kind == "models" {
          let (data, resp) = try await session.data(for: req)
          reply(["status": (resp as? HTTPURLResponse)?.statusCode ?? 0, "body": String(decoding: data.prefix(2_000_000), as: UTF8.self)], nil)
          return
        }
        let (bytes, resp) = try await session.bytes(for: req)
        let status = (resp as? HTTPURLResponse)?.statusCode ?? 0
        if status != 200 {
          var data = Data()
          for try await b in bytes { data.append(b); if data.count >= 65_536 { break } }
          reply(["status": status, "body": String(decoding: data, as: UTF8.self)], nil)
          return
        }
        var batch: [String] = []
        var last = Date()
        var total = 0
        for try await line in bytes.lines {
          total += line.utf8.count
          if total > 30_000_000 { throw NetError.bad("回复太长") }
          batch.append(line)
          if Date().timeIntervalSince(last) > 0.08 {
            self?.push(id, batch)
            batch = []
            last = Date()
          }
        }
        reply(["status": status, "lines": batch], nil)
      } catch is CancellationError {
        reply(["status": 0, "cancelled": true], nil)
      } catch let e as URLError where e.code == .cancelled {
        reply(["status": 0, "cancelled": true], nil)
      } catch {
        reply(nil, "网络错误：" + error.localizedDescription)
      }
    }
  }

  func push(_ id: String, _ lines: [String]) {
    guard let data = try? JSONSerialization.data(withJSONObject: [id, lines]), let args = String(data: data, encoding: .utf8) else { return }
    webView?.evaluateJavaScript("window.OCGOnline&&OCGOnline._chunk&&OCGOnline._chunk.apply(null,\(args))", completionHandler: nil)
  }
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
