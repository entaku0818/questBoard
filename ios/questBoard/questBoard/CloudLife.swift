#if os(iOS)
import SwiftUI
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

struct CloudLife: View {
    static var available: Bool { FirebaseApp.app() != nil }
    let local: [BucketItem]
    @Environment(\.dismiss) private var dismiss
    @State private var user = Auth.auth().currentUser
    @State private var feed = CloudFeed()
    @State private var listener: ListenerRegistration?
    @State private var busy = false
    @State private var message = ""
    @State private var confirming = false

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
                    Text("Web版と同じGoogleアカウントで、年間ボードの確認・予定月の変更や、人生リストの達成チェックができます。この端末の目標は自動で送信されません。")
                    Button("Googleでログイン") { perform { try await login() } }
                }
                Link("プライバシーポリシー", destination: URL(string: "https://myquestboard.entaku.app/privacy")!)
                Link("サポート・お問い合わせ", destination: URL(string: "https://myquestboard.entaku.app/support")!)
                if busy { ProgressView("通信中…") }
                if !message.isEmpty { Text(message).foregroundStyle(.red) }
            }
            .disabled(busy)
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

    private func login() async throws {
        guard var presenter = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene })
            .first(where: { $0.activationState == .foregroundActive })?.keyWindow?.rootViewController
        else { throw Failure.invalid }
        while let next = presenter.presentedViewController { presenter = next }
        let result = try await GIDSignIn.sharedInstance.signIn(withPresenting: presenter)
        guard let token = result.user.idToken?.tokenString else { throw Failure.invalid }
        let credential = GoogleAuthProvider.credential(withIDToken: token, accessToken: result.user.accessToken.tokenString)
        let account = try await Auth.auth().signIn(with: credential).user
        user = account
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
