#if os(iOS) && targetEnvironment(simulator)
import XCTest
import UIKit
import FirebaseCore
import FirebaseAuth
import FirebaseFirestore
@testable import questBoard

final class CloudEmulatorTests: XCTestCase {
    @MainActor func testWebRoundTrip() async throws {
        let url = URL(string: "http://127.0.0.1:18733/questboard-test")!
        guard let (data, _) = try? await URLSession.shared.data(from: url),
              let seed = String(data: data, encoding: .utf8), UUID(uuidString: seed) != nil else {
            throw XCTSkip("Run web/scripts/ios-roundtrip.mjs with the local Firebase emulators")
        }
        let options = FirebaseOptions(googleAppID: "1:123456789:ios:123456789abcdef0", gcmSenderID: "123456789")
        options.projectID = "demo-questboard"
        options.apiKey = "demo-key"
        FirebaseApp.configure(name: seed, options: options)
        let app = try XCTUnwrap(FirebaseApp.app(name: seed))
        let auth = Auth.auth(app: app)
        auth.useEmulator(withHost: "127.0.0.1", port: 19099)
        let db = Firestore.firestore(app: app)
        let settings = FirestoreSettings()
        settings.host = "127.0.0.1:18732"
        settings.isSSLEnabled = false
        settings.cacheSettings = MemoryCacheSettings()
        db.settings = settings
        XCTAssertFalse(db.settings.isSSLEnabled)
        let account = try await auth.signIn(withEmail: seed + "@example.test", password: seed)
        defer { try? auth.signOut() }
        let uid = account.user.uid
        let ref = db.collection("users").document(uid)
        let annual = try await ref.collection("annual").whereField("year", isEqualTo: 2027).getDocuments(source: .server)
        let doc = try XCTUnwrap(annual.documents.first { $0.documentID == "2027-life-web" })
        let goal = try AnnualGoal.decode(doc.data(), key: doc.documentID)
        XCTAssertTrue(goal.done)
        XCTAssertEqual(goal.note, "感想")
        XCTAssertEqual(goal.month, 3)
        try await goal.move(to: 5, db: db, uid: uid)
        do {
            try await goal.move(to: 6, db: db, uid: uid)
            XCTFail("Stale update should be rejected")
        } catch { }
        let past = try await ref.collection("annual").whereField("year", isEqualTo: 2026).getDocuments(source: .server)
        let records = try past.documents.map { try AnnualGoal.decode($0.data(), key: $0.documentID) }
        try await ref.collection("annual").document("2026-late").updateData(["date": "2026-12-31"])
        let copied = try await AnnualGoal.carry(records, year: 2026, db: db, uid: uid)
        XCTAssertEqual(copied, 1)
        let repeated = try await AnnualGoal.carry(records, year: 2026, db: db, uid: uid)
        XCTAssertEqual(repeated, 0)
        let draft = AnnualDraft(text: "  花見 \r\n\n  登山 ", month: 4)
        try await draft.submit(db: db, uid: uid, year: 2027)
        try await draft.submit(db: db, uid: uid, year: 2027)
        let first = try await ref.getDocument(source: .server)
        var feed = CloudFeed()
        feed.receive(first.data() ?? [:], subscription: feed.subscription, cached: false, pending: false)
        let item = try XCTUnwrap(feed.remote?.first)
        XCTAssertEqual(item.title, "読書")
        let updated = expectation(description: "Web edit reaches iOS")
        let listener = ref.addSnapshotListener { snapshot, _ in
            guard let snapshot, !snapshot.metadata.isFromCache, !snapshot.metadata.hasPendingWrites,
                  let rows = snapshot.data()?["bucketList"] as? [[String: Any]],
                  rows.first?["title"] as? String == "読書会",
                  rows.first?["status"] as? String == "完了" else { return }
            updated.fulfill()
        }
        defer { listener.remove() }
        try await CloudLife.commit(db: db, uid: uid, toggle: item, add: [])
        await fulfillment(of: [updated], timeout: 15)
        let latest = try await ref.getDocument(source: .server)
        feed.receive(latest.data() ?? [:], subscription: feed.subscription, cached: false, pending: false)
        let changed = try XCTUnwrap(feed.remote?.first)
        XCTAssertEqual(changed.title, "読書会")
        XCTAssertEqual(changed.notes, "感想")
        XCTAssertTrue(changed.isDone)
        try await CloudLife.commit(db: db, uid: uid, toggle: changed, add: [])
        let extra = BucketItem(id: "ios", title: "散歩")
        try await CloudLife.commit(db: db, uid: uid, toggle: nil, add: [extra, extra])
        let carried = try await ref.collection("annual").document("2027-carry").getDocument(source: .server)
        let trip = try AnnualGoal.decode(carried.data() ?? [:], key: carried.documentID)
        var reflection = ReflectionDraft(trip)
        reflection.value.date = "2027-07-12"
        reflection.value.note = "海がきれいだった"
        let card = try XCTUnwrap(AchievementCard(title: trip.title).render())
        let png = try XCTUnwrap(UIImage(cgImage: card).pngData())
        reflection.value.photo = try ReflectionDraft.photo(png)
        try await reflection.submit(trip, db: db, uid: uid)
        try await reflection.submit(trip, db: db, uid: uid)
        reflection.value.note = "古い編集"
        do {
            try await reflection.submit(trip, db: db, uid: uid)
            XCTFail("Stale reflection overwrote the server copy")
        } catch { }
    }
}
#endif
