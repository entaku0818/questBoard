import SwiftUI
#if os(iOS)
import FirebaseCore
import GoogleSignIn
#if DEBUG && targetEnvironment(simulator)
import FirebaseAuth
import FirebaseFirestore
#endif
#endif

@main
struct questBoardApp: App {
    init() {
        #if os(iOS)
        if !ProcessInfo.processInfo.arguments.contains("-QuestUITest"),
           let path = Bundle.main.path(forResource: "GoogleService-Info", ofType: "plist"),
           let options = FirebaseOptions(contentsOfFile: path),
           options.bundleID == Bundle.main.bundleIdentifier,
           options.projectID == "questboard-entaku",
           let client = options.clientID {
            FirebaseApp.configure(options: options)
            GIDSignIn.sharedInstance.configuration = GIDConfiguration(clientID: client)
        }
        #endif
    }

    var body: some Scene {
        WindowGroup {
            #if DEBUG && os(iOS)
            if ProcessInfo.processInfo.arguments.contains("-QuestUITest"),
               let raw = ProcessInfo.processInfo.environment["QUEST_STORE_ANNUAL"],
               let records = try? JSONDecoder().decode([AnnualGoal].self, from: Data(raw.utf8)) {
                #if targetEnvironment(simulator)
                StoreSampleSession(records: records)
                #endif
            } else if ProcessInfo.processInfo.arguments.contains("-QuestUITest"),
               let run = ProcessInfo.processInfo.environment["QUEST_ANNUAL_DRAFT"],
               let key = UUID(uuidString: run) {
                AnnualComposer(uid: key.uuidString, year: 2027, preview: true)
            } else if ProcessInfo.processInfo.arguments.contains("-QuestUITest"),
               let raw = ProcessInfo.processInfo.environment["QUEST_ANNUAL"],
               let records = try? JSONDecoder().decode([AnnualGoal].self, from: Data(raw.utf8)) {
                let testID = ProcessInfo.processInfo.environment["QUEST_RUN"].flatMap(UUID.init(uuidString:))
                NavigationStack { AnnualBoard(uid: testID?.uuidString ?? "", previewGoals: records) }
            } else {
                root
            }
            #else
            root
            #endif
        }
    }

    private var root: some View {
        ContentView()
            #if os(iOS)
            .onOpenURL { _ = GIDSignIn.sharedInstance.handle($0) }
            #endif
    }
}

#if DEBUG && os(iOS) && targetEnvironment(simulator)
private struct StoreSampleSession: View {
    let records: [AnnualGoal]
    @State private var ready = false
    @State private var failed = false

    var body: some View {
        if ready {
            ContentView()
        } else if failed {
            Text("撮影用エミュレーターに接続できませんでした")
        } else {
            ProgressView().task {
                guard FirebaseApp.app() == nil else { failed = true; return }
                let options = FirebaseOptions(googleAppID: "1:123456789:ios:123456789abcdef0", gcmSenderID: "123456789")
                options.projectID = "demo-questboard"
                options.apiKey = "demo-key"
                FirebaseApp.configure(options: options)
                let auth = Auth.auth()
                auth.useEmulator(withHost: "127.0.0.1", port: 19099)
                let db = Firestore.firestore()
                let settings = db.settings
                settings.host = "127.0.0.1:18732"
                settings.isSSLEnabled = false
                settings.cacheSettings = MemoryCacheSettings()
                db.settings = settings
                do {
                    let key = UUID().uuidString
                    let account = try await auth.createUser(withEmail: key + "@example.test", password: key)
                    let user = db.collection("users").document(account.user.uid)
                    let batch = db.batch()
                    batch.setData(["bucketList": []], forDocument: user)
                    for record in records {
                        batch.setData(try Firestore.Encoder().encode(record), forDocument: user.collection("annual").document(record.key))
                    }
                    try await batch.commit()
                    ready = true
                } catch { failed = true }
            }
        }
    }
}
#endif
