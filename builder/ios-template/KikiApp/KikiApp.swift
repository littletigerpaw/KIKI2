// The business's iPhone app: its KIKI site, full screen, with native touches (swipe back, pull to refresh,
// an offline screen, links to other sites and phone/email links opening in their own apps).
// AppConfig (Config.swift) is written by KIKI's builder for each business.
import SwiftUI
import WebKit

@main
struct KikiApp: App {
    var body: some Scene {
        WindowGroup { RootView() }
    }
}

struct RootView: View {
    @State private var loading = true

    var body: some View {
        ZStack {
            AppConfig.background.ignoresSafeArea()
            WebView(url: AppConfig.startURL, loading: $loading)
                .ignoresSafeArea(.container, edges: .bottom)
            if loading {
                VStack(spacing: 16) {
                    Text(AppConfig.name).font(.title2.bold()).foregroundStyle(AppConfig.brand)
                    ProgressView().tint(AppConfig.brand)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity)
                .background(AppConfig.background)
                .transition(.opacity)
            }
        }
        .animation(.easeOut(duration: 0.3), value: loading)
    }
}

struct WebView: UIViewRepresentable {
    let url: URL
    @Binding var loading: Bool

    func makeCoordinator() -> Coordinator { Coordinator(self) }

    func makeUIView(context: Context) -> WKWebView {
        let config = WKWebViewConfiguration()
        config.allowsInlineMediaPlayback = true
        config.applicationNameForUserAgent = "KIKIApp/1.0"
        let web = WKWebView(frame: .zero, configuration: config)
        web.navigationDelegate = context.coordinator
        web.uiDelegate = context.coordinator
        web.allowsBackForwardNavigationGestures = true
        web.scrollView.contentInsetAdjustmentBehavior = .automatic
        let refresh = UIRefreshControl()
        refresh.addTarget(context.coordinator, action: #selector(Coordinator.reload(_:)), for: .valueChanged)
        web.scrollView.refreshControl = refresh
        context.coordinator.web = web
        web.load(URLRequest(url: url))
        return web
    }

    func updateUIView(_ web: WKWebView, context: Context) {}

    final class Coordinator: NSObject, WKNavigationDelegate, WKUIDelegate {
        let parent: WebView
        weak var web: WKWebView?
        init(_ parent: WebView) { self.parent = parent }

        /// This store's own pages stay in the app; other sites open in Safari; phone, email and maps in their apps.
        private func isOurs(_ url: URL) -> Bool {
            guard let host = url.host?.lowercased() else { return url.scheme == "about" }
            return host == AppConfig.host || host.hasSuffix("." + AppConfig.host)
        }

        func webView(_ webView: WKWebView, decidePolicyFor action: WKNavigationAction, decisionHandler: @escaping (WKNavigationActionPolicy) -> Void) {
            guard let url = action.request.url else { return decisionHandler(.allow) }
            if url.scheme == "http" || url.scheme == "https" {
                if isOurs(url) || action.targetFrame?.isMainFrame == false { return decisionHandler(.allow) }
                // Payments (Stripe) and sign-in pages open inside the app; everything else in Safari
                if let host = url.host, host.hasSuffix("stripe.com") || host.hasSuffix("stripe.network") { return decisionHandler(.allow) }
            }
            if url.scheme == "about" || url.scheme == "data" || url.scheme == "blob" { return decisionHandler(.allow) }
            UIApplication.shared.open(url)
            decisionHandler(.cancel)
        }

        /// Links that open a new window (target="_blank") open here if they're ours, else outside.
        func webView(_ webView: WKWebView, createWebViewWith configuration: WKWebViewConfiguration, for action: WKNavigationAction, windowFeatures: WKWindowFeatures) -> WKWebView? {
            if let url = action.request.url {
                if isOurs(url) { webView.load(action.request) } else { UIApplication.shared.open(url) }
            }
            return nil
        }

        func webView(_ webView: WKWebView, didFinish navigation: WKNavigation!) {
            parent.loading = false
            webView.scrollView.refreshControl?.endRefreshing()
        }

        func webView(_ webView: WKWebView, didFailProvisionalNavigation navigation: WKNavigation!, withError error: Error) { showOffline(webView, error) }
        func webView(_ webView: WKWebView, didFail navigation: WKNavigation!, withError error: Error) { showOffline(webView, error) }

        private func showOffline(_ webView: WKWebView, _ error: Error) {
            parent.loading = false
            webView.scrollView.refreshControl?.endRefreshing()
            let code = (error as NSError).code
            guard [NSURLErrorNotConnectedToInternet, NSURLErrorNetworkConnectionLost, NSURLErrorTimedOut, NSURLErrorCannotFindHost, NSURLErrorCannotConnectToHost].contains(code) else { return }
            webView.loadHTMLString(AppConfig.offlineHTML, baseURL: AppConfig.startURL)
        }

        @objc func reload(_ sender: UIRefreshControl) {
            guard let web else { return sender.endRefreshing() }
            if web.url == nil || web.url?.absoluteString == "about:blank" { web.load(URLRequest(url: parent.url)) } else { web.reload() }
        }
    }
}
