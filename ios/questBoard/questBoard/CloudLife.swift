#if os(iOS)
import SwiftUI
import AuthenticationServices
import CryptoKit
import FirebaseCore
import FirebaseAuth
import FirebaseFirestore
import GoogleSignIn

struct CloudFeed {
    var subscription = UUID()
    var connection = ""
    var remote: [BucketItem]?
    var selected = Set<String>()

    mutating func receive(_ data: [String: Any], subscription current: UUID, cached: Bool, pending: Bool) {
        guard subscription == current else { return }
        if cached {
            connection = "接続待ちです。最新の内容と異なる場合があります。"
            return
        }
        guard !pending else { return }
        do {
            let items = try Firestore.Decoder().decode(UserData.self, from: data).bucketList
            remote = items
            selected.subtract(items.map(\.id))
            connection = "Web版の変更を自動で反映しています"
        } catch {
            remote = nil
            connection = "目標の形式を確認できませんでした。"
        }
    }
}

nonisolated struct AppleLoginAttempt {
    let nonce: String
    var digest: String {
        SHA256.hash(data: Data(nonce.utf8)).map { String(format: "%02x", $0) }.joined()
    }

    init() {
        var random = SystemRandomNumberGenerator()
        nonce = Data((0..<32).map { _ in UInt8.random(in: .min ... .max, using: &random) }).base64EncodedString()
    }

    func credential(_ apple: ASAuthorizationAppleIDCredential) throws -> AuthCredential {
        guard let data = apple.identityToken, let token = String(data: data, encoding: .utf8),
              !token.isEmpty else { throw CocoaError(.coderReadCorrupt) }
        return OAuthProvider.appleCredential(withIDToken: token, rawNonce: nonce, fullName: nil)
    }
}

struct CloudLife: View {
    @Environment(\.authorizationController) private var authorizationController
    @Environment(\.colorScheme) private var scheme
    @State private var appleAttempt: AppleLoginAttempt?
    static var available: Bool { FirebaseApp.app() != nil }
    let local: [BucketItem]
    @Environment(\.dismiss) private var dismiss
    @State private var user = Auth.auth().currentUser
    @State private var feed = CloudFeed()
    @State private var listener: ListenerRegistration?
    @State private var busy = false
    @State private var message = ""
    @State private var confirming = false
    @State private var deletionPrompt = false
    @State private var deletionNotice = ""

    var body: some View {
        NavigationStack {
            List {
                if let user {
                    Section {
                        Text(user.email ?? "ログイン中")
                        Button("ログアウト") {
                            do {
                                try Auth.auth().signOut()
                                stopListening()
                                GIDSignIn.sharedInstance.signOut()
                                self.user = nil
                                feed = CloudFeed()
                                message = ""
                            } catch { message = "ログアウトできませんでした。" }
                        }
                    }
                    NavigationLink {
                        AnnualBoard(uid: user.uid)
                    } label: { Label("年間ボード", systemImage: "calendar") }
                    if !feed.connection.isEmpty { Text(feed.connection).font(.footnote).foregroundStyle(.secondary) }
                    if let remote = feed.remote {
                        Section("Web版の目標") {
                            if remote.isEmpty { Text("まだ目標がありません") }
                            ForEach(remote) { item in
                                Button {
                                    perform { try await write(user.uid, toggle: item) }
                                } label: {
                                    Label(item.title, systemImage: item.isDone ? "checkmark.circle.fill" : "circle")
                                }.accessibilityLabel(item.title + (item.isDone ? "の達成を取り消す" : "を達成"))
                            }
                        }
                        let candidates = local.filter { item in !remote.contains { $0.id == item.id } }
                        if !candidates.isEmpty {
                            Section("この端末から追加") {
                                Text("選んだ目標のメモ・期限・アクションも追加します。追加後、端末版とWeb版は別々に編集できます。").font(.footnote)
                                ForEach(candidates) { item in
                                    Button {
                                        if !feed.selected.insert(item.id).inserted { feed.selected.remove(item.id) }
                                    } label: {
                                        Label(item.title, systemImage: feed.selected.contains(item.id) ? "checkmark.square.fill" : "square")
                                    }
                                }
                                Button("選択した目標を追加（\(feed.selected.count)件）") { confirming = true }
                                    .disabled(feed.selected.isEmpty)
                                    .confirmationDialog("このアカウントに追加しますか？", isPresented: $confirming) {
                                        Button("追加する") { perform { try await write(user.uid, toggle: nil) } }
                                    } message: { Text(user.email ?? "ログイン中のアカウント") }
                            }
                        }
                    }
                    Button("再接続") { listen(user.uid) }
                } else {
                    #if QUEST_APPLE_LOGIN
                    Text("年間ボードとクラウドの人生リストを利用できます。Web版でGoogleを使っている方は、同じGoogleアカウントを選んでください。Appleで始めると別のリストになる場合があります。端末の目標は自動送信されません。")
                    SignInWithAppleButton(.signIn) { request in
                        let attempt = AppleLoginAttempt()
                        appleAttempt = attempt
                        request.nonce = attempt.digest
                        request.requestedScopes = [.email]
                    } onCompletion: { result in
                        guard let attempt = appleAttempt else { return }
                        appleAttempt = nil
                        if case .failure(let error) = result, (error as? ASAuthorizationError)?.code == .canceled { return }
                        perform {
                            guard let apple = try result.get().credential as? ASAuthorizationAppleIDCredential else { throw Failure.invalid }
                            user = try await Auth.auth().signIn(with: attempt.credential(apple)).user
                        }
                    }
                    .signInWithAppleButtonStyle(scheme == .dark ? .white : .black)
                    .frame(height: 48)
                    #else
                    Text("Web版と同じGoogleアカウントで、年間ボードの確認・予定月の変更や、人生リストの達成チェックができます。この端末の目標は自動で送信されません。")
                    #endif
                    Button("Googleでログイン") { perform { try await login() } }
                }
                if let user {
                    Section {
                        Button("アカウントを削除", role: .destructive) { deletionPrompt = true }
                            .alert("QuestBoardアカウントを削除しますか？", isPresented: $deletionPrompt) {
                                Button("キャンセル", role: .cancel) {}
                                Button("本人確認して削除", role: .destructive) {
                                    perform { await deleteAccount(user) }
                                }
                            } message: {
                                Text("""
                                \(user.email ?? "ログイン中のアカウント")
                                本人確認後、Web版を含む全年度の目標、写真、感想、共有リンク、訪問記録と、この端末の年間ボードの下書きを削除します。元に戻せません。
                                端末用の人生リスト、他の端末の下書き、共有済み画像、GoogleやAppleのアカウントは残ります。
                                """)
                            }
                    }
                }
                Link("プライバシーポリシー", destination: URL(string: "https://myquestboard.entaku.app/privacy")!)
                Link("サポート・お問い合わせ", destination: URL(string: "https://myquestboard.entaku.app/support")!)
                if busy { ProgressView("通信中…") }
                if !message.isEmpty { Text(message).foregroundStyle(.red) }
            }
            .disabled(busy)
            .interactiveDismissDisabled(busy)
            .alert("アカウント削除", isPresented: Binding(
                get: { !deletionNotice.isEmpty },
                set: { if !$0 { deletionNotice = "" } }
            )) { Button("閉じる") {} } message: { Text(deletionNotice) }
            .navigationTitle("Web版と連携")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar { Button("閉じる") { dismiss() } }
            .onAppear { if let user { listen(user.uid) } }
            .onChange(of: user?.uid) { _, uid in
                if let uid { listen(uid) } else { stopListening() }
            }
            .onDisappear { stopListening() }
        }
    }

    private func perform(_ operation: @escaping @MainActor () async throws -> Void) {
        guard !busy else { return }
        busy = true
        message = ""
        Task { @MainActor in
            defer { busy = false }
            do { try await operation() }
            catch {
                message = user == nil ? "ログインが完了しませんでした。" : "通信または更新に失敗しました。再接続してからお試しください。"
            }
        }
    }

    private func googleCredential() async throws -> AuthCredential {
        guard var presenter = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
            .first(where: { $0.activationState == .foregroundActive })?.keyWindow?.rootViewController
        else { throw Failure.invalid }
        while let next = presenter.presentedViewController { presenter = next }
        let result = try await GIDSignIn.sharedInstance.signIn(withPresenting: presenter)
        guard let token = result.user.idToken?.tokenString else { throw Failure.invalid }
        return GoogleAuthProvider.credential(withIDToken: token, accessToken: result.user.accessToken.tokenString)
    }

    private func login() async throws {
        let credential = try await googleCredential()
        let account = try await Auth.auth().signIn(with: credential).user
        user = account
    }

    nonisolated static func canStartDeletion(_ response: URLResponse, endpoint: URL) -> Bool {
        response.url == endpoint && (response as? HTTPURLResponse)?.statusCode == 204
    }

    private func deleteAccount(_ account: User) async {
        var sent = false
        do {
            let endpoint = URL(string: "https://myquestboard.entaku.app/api/account")!
            var check = URLRequest(url: endpoint, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 10)
            check.httpShouldHandleCookies = false
            let availability = try? await URLSession.shared.data(for: check).1
            guard let availability, Self.canStartDeletion(availability, endpoint: endpoint) else {
                deletionNotice = "現在、削除機能を利用できません。データは削除されていません。時間をおいて再度お試しください。"
                return
            }
            guard Auth.auth().currentUser?.uid == account.uid else { throw Failure.invalid }
            if account.providerData.contains(where: { $0.providerID == "apple.com" }) {
                let attempt = AppleLoginAttempt()
                let request = ASAuthorizationAppleIDProvider().createRequest()
                request.nonce = attempt.digest
                guard case .appleID(let apple) = try await authorizationController.performRequest(request),
                      let data = apple.authorizationCode, let code = String(data: data, encoding: .utf8),
                      !code.isEmpty else { throw Failure.invalid }
                try await account.reauthenticate(with: attempt.credential(apple))
                guard Auth.auth().currentUser?.uid == account.uid else { throw Failure.invalid }
                try await Auth.auth().revokeToken(withAuthorizationCode: code)
            } else {
                let credential = try await googleCredential()
                try await account.reauthenticate(with: credential)
            }
            let token = try await account.getIDToken(forcingRefresh: true)
            guard Auth.auth().currentUser?.uid == account.uid else { throw Failure.invalid }
            var request = URLRequest(url: endpoint)
            request.httpMethod = "DELETE"
            request.timeoutInterval = 75
            request.setValue("Bearer " + token, forHTTPHeaderField: "Authorization")
            request.setValue(account.uid, forHTTPHeaderField: "X-Confirm-Delete")
            sent = true
            let (_, response) = try await URLSession.shared.data(for: request)
            if (response as? HTTPURLResponse)?.statusCode == 501 {
                deletionNotice = "削除機能は現在利用できません。データは削除されていません。"
                return
            }
            guard let http = response as? HTTPURLResponse, http.statusCode == 204,
                  http.url == request.url else { throw Failure.invalid }
        } catch {
            deletionNotice = sent
                ? "削除の完了を確認できませんでした。一部のデータが削除された可能性があります。再試行するか、サポートにお問い合わせください。"
                : "本人確認が完了しなかったため、削除を開始していません。ログイン時と同じアカウントで再度お試しください。"
            return
        }
        stopListening()
        feed = CloudFeed()
        user = nil
        GIDSignIn.sharedInstance.signOut()
        let signedOut = (try? Auth.auth().signOut()) != nil
        do {
            try Self.removeAnnualDrafts(uid: account.uid, directory: .applicationSupportDirectory)
            deletionNotice = signedOut ? "アカウントを削除しました。" : "削除しましたが、端末からログアウトできませんでした。アプリを再起動してください。"
        } catch {
            deletionNotice = "アカウントを削除しましたが、この端末に下書きが残っている可能性があります。"
        }
    }

    nonisolated static func removeAnnualDrafts(uid: String, directory: URL) throws {
        guard !uid.isEmpty, FileManager.default.fileExists(atPath: directory.path) else { return }
        for file in try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil) {
            guard file.pathExtension == "json" else { continue }
            let parts = file.deletingPathExtension().lastPathComponent.split(separator: "-", omittingEmptySubsequences: false)
            guard let last = parts.last,
                  let data = Data(base64Encoded: last.replacingOccurrences(of: "_", with: "/")) else { continue }
            let annual = parts.count == 3 && parts[0] == "annual" && Int(parts[1]) != nil && data == Data(uid.utf8)
            let reflection = parts.count == 2 && parts[0] == "reflection" && data.starts(with: Data((uid + "\u{0}").utf8))
            if annual || reflection { try FileManager.default.removeItem(at: file) }
        }
    }

    private func stopListening() {
        feed.subscription = UUID()
        listener?.remove()
        listener = nil
        feed.connection = ""
    }

    private func listen(_ uid: String) {
        stopListening()
        let current = feed.subscription
        feed.connection = "Web版に接続中…"
        message = ""
        listener = Firestore.firestore().collection("users").document(uid)
            .addSnapshotListener(includeMetadataChanges: true) { snapshot, error in
                Task { @MainActor in
                    guard current == feed.subscription, user?.uid == uid else { return }
                    guard Auth.auth().currentUser?.uid == uid, error == nil, let snapshot else {
                        stopListening()
                        feed = CloudFeed()
                        message = "Web版に接続できませんでした。ログイン状態を確認して再接続してください。"
                        return
                    }
                    feed.receive(snapshot.data() ?? [:], subscription: current,
                                 cached: snapshot.metadata.isFromCache, pending: snapshot.metadata.hasPendingWrites)
                }
            }
    }

    enum Failure: Error { case invalid }

    nonisolated static func modify(_ rows: [[String: Any]], toggle: BucketItem?, add: [BucketItem]) throws -> [[String: Any]] {
        var result = rows
        let items = try Firestore.Decoder().decode(UserData.self, from: ["bucketList": rows]).bucketList
        if let toggle {
            guard let index = items.firstIndex(of: toggle) else { throw Failure.invalid }
            // A manual choice supersedes annual completion, including stale flags from older clients.
            result[index].removeValue(forKey: "beforeAnnual")
            if toggle.isDone {
                result[index]["status"] = toggle.beforeCheck ?? toggle.beforeAnnual ?? "未着手"
                result[index].removeValue(forKey: "beforeCheck")
            } else {
                result[index]["beforeCheck"] = toggle.status
                result[index]["status"] = "完了"
            }
        } else {
            var ids = Set(items.map(\.id))
            for item in add where ids.insert(item.id).inserted {
                result.append(try Firestore.Encoder().encode(item))
            }
        }
        return result
    }

    private func write(_ uid: String, toggle: BucketItem?) async throws {
        guard Auth.auth().currentUser?.uid == uid else { throw Failure.invalid }
        let add = local.filter { feed.selected.contains($0.id) }
        try await Self.commit(db: Firestore.firestore(), uid: uid, toggle: toggle, add: add)
        if toggle == nil { feed.selected.subtract(add.map(\.id)) }
    }

    static func commit(db: Firestore, uid: String, toggle: BucketItem?, add: [BucketItem]) async throws {
        let ref = db.collection("users").document(uid)
        _ = try await db.runTransaction { tx, error in
            do {
                let data = try tx.getDocument(ref).data() ?? [:]
                guard let rows = (data["bucketList"] ?? []) as? [[String: Any]] else { throw Failure.invalid }
                let next = try Self.modify(rows, toggle: toggle, add: add)
                tx.setData(["bucketList": next, "updatedAt": Int64(Date().timeIntervalSince1970 * 1000)], forDocument: ref, merge: true)
            } catch let failure { error?.pointee = failure as NSError }
            return nil
        }
    }
}
#endif
