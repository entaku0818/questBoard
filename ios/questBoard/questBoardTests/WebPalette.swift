// Opt-in production smoke test. Uses an ephemeral, signed-out WebKit store.
#if os(iOS) && WEB_PALETTE_QA
import Testing
import UIKit
import WebKit

struct WebPalette {
    @Test @MainActor func palette() async throws {
        let config = WKWebViewConfiguration()
        config.websiteDataStore = .nonPersistent()
        config.userContentController.addUserScript(WKUserScript(source: """
        window.framesSeen = []
        requestAnimationFrame(function tick(){
          const root = document.querySelector('.board-app')
          if (root && framesSeen.length < 90) framesSeen.push(getComputedStyle(root).getPropertyValue('--accent').trim())
          if (framesSeen.length < 90) requestAnimationFrame(tick)
        })
        """, injectionTime: .atDocumentStart, forMainFrameOnly: true))
        let window = try #require(UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first?.windows.first)
        let web = WKWebView(frame: window.bounds, configuration: config)
        window.addSubview(web)
        defer { web.removeFromSuperview() }
        let url = URL(string:"https://myquestboard.entaku.app/")!
        func ready() async throws {
            for _ in 0..<120 {
                if !web.isLoading, let found = try? await web.evaluateJavaScript("document.querySelectorAll('.palette button').length === 5") as? Bool, found { return }
                try await Task.sleep(for: .milliseconds(200))
            }

            throw URLError(.timedOut)
        }
        web.load(URLRequest(url:url))
        try await ready()
        for (index,color) in ["#235ca0","#ac482c","#73509b","#a23b63","#11614c"].enumerated() {
            _ = try await web.evaluateJavaScript("document.querySelectorAll('.palette button')[\((index+1)%5)].click()")
            try await Task.sleep(for: .milliseconds(300))
            web.reload()
            try await ready()
            try await Task.sleep(for: .milliseconds(350))
            let js = """
            (() => {
              const root = document.querySelector('.board-app')
              const meta = document.querySelectorAll('meta[name="theme-color"]')
              return [localStorage.getItem('questboard-theme'),meta.length,meta[0]?.content,
                 [...new Set(framesSeen)].join(','),getComputedStyle(root,'::before').backgroundColor,
                 getComputedStyle(root,'::after').backgroundColor,
                 document.querySelector('.palette [aria-pressed=true]').style.backgroundColor,
                 Array.from(document.querySelectorAll('.palette button')).every(button => {
                   const rect = button.getBoundingClientRect()
                   return rect.width >= 44 && rect.height >= 44
                 }),
                 document.documentElement.scrollWidth <= innerWidth].join('|')
            })()
            """
            let result = try await web.evaluateJavaScript(js) as? String ?? ""
            print("PALETTE",result)
            let parts = result.components(separatedBy:"|")
            try #require(parts.count == 9)
            #expect(Array(parts.prefix(4)) == [color,"1",color,color])
            #expect(parts[4] == parts[5] && parts[5] == parts[6])
            #expect(parts[7] == "true" && parts[8] == "true")
        }
    }
}
#endif
