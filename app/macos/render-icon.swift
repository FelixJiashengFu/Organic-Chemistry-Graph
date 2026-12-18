// 用系统 WebKit 把 SVG 渲染成 1024×1024 透明 PNG（构建 App 图标用）。
// 用法：swift render-icon.swift AppIcon.svg out.png
import AppKit
import WebKit

let args = CommandLine.arguments
guard args.count == 3 else { FileHandle.standardError.write("用法：swift render-icon.swift in.svg out.png\n".data(using: .utf8)!); exit(2) }
let svg = try String(contentsOfFile: args[1], encoding: .utf8)
let outURL = URL(fileURLWithPath: args[2])
let size: CGFloat = 1024

final class Loader: NSObject, WKNavigationDelegate {
  var done = false
  func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) { done = true }
  func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { fatalError(error.localizedDescription) }
}

let app = NSApplication.shared
app.setActivationPolicy(.prohibited)
let web = WKWebView(frame: NSRect(x: 0, y: 0, width: size, height: size))
web.setValue(false, forKey: "drawsBackground")
let loader = Loader()
web.navigationDelegate = loader
let html = "<!doctype html><html><head><style>html,body{margin:0;background:transparent}svg{display:block;width:\(Int(size))px;height:\(Int(size))px}</style></head><body>\(svg)</body></html>"
web.loadHTMLString(html, baseURL: nil)
while !loader.done { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }
RunLoop.main.run(until: Date().addingTimeInterval(0.3))

let cfg = WKSnapshotConfiguration()
cfg.rect = NSRect(x: 0, y: 0, width: size, height: size)
cfg.snapshotWidth = NSNumber(value: Double(size))
var image: NSImage?
web.takeSnapshot(with: cfg) { img, err in
  if let err = err { fatalError(err.localizedDescription) }
  image = img
}
while image == nil { RunLoop.main.run(until: Date().addingTimeInterval(0.05)) }

// 按像素重画一遍，保证输出正好 1024×1024 且保留透明
let rep = NSBitmapImageRep(bitmapDataPlanes: nil, pixelsWide: Int(size), pixelsHigh: Int(size), bitsPerSample: 8, samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB, bytesPerRow: 0, bitsPerPixel: 0)!
rep.size = NSSize(width: size, height: size)
NSGraphicsContext.saveGraphicsState()
NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
NSColor.clear.set()
NSRect(x: 0, y: 0, width: size, height: size).fill()
image!.draw(in: NSRect(x: 0, y: 0, width: size, height: size))
NSGraphicsContext.restoreGraphicsState()
try rep.representation(using: .png, properties: [:])!.write(to: outURL)
