import SwiftUI
#if os(iOS)
import FirebaseCore
import GoogleSignIn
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
