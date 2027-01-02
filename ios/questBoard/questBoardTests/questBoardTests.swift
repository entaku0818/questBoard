import CoreGraphics
import Foundation
import Testing
@testable import questBoard

struct QuestBoardTests {
    #if os(iOS)
    @Test @MainActor func reviewPrivacyAndLimit() throws {
        func records(_ name: String) -> [AnnualGoal] {
            (1...6).map { day in
                AnnualGoal(id: String(day), year: 2027, month: 4, title: name + String(day),
                           date: "2027-03-0" + String(day), note: name, photo: name, position: nil, bucketId: nil)
            }
        }
        for month in [0, 3] {
            let visible = ReviewSummary(year: 2027, month: month, goals: records("目標"), hidden: false)
            #expect(visible.count == 6)
            #expect(visible.titles == ["目標6", "目標5", "目標4", "目標3"])
            let hidden = ReviewSummary(year: 2027, month: month, goals: records("目標"), hidden: true)
            let other = ReviewSummary(year: 2027, month: month, goals: records("別名"), hidden: true)
            let pixels = try #require(hidden.render()?.dataProvider?.data)
            let alternate = try #require(other.render()?.dataProvider?.data)
            let original = try #require(visible.render()?.dataProvider?.data)
            #expect(CFEqual(pixels, alternate))
            #expect(!CFEqual(pixels, original))
        }
    }

    @Test @MainActor func reviewUsesCompletionMonth() throws {
        let goals = try JSONDecoder().decode([AnnualGoal].self, from: Data("""
        [{"id":"a","year":2026,"month":1,"title":"旅","date":"2027-02-03","note":"秘密"},
         {"id":"b","year":2027,"month":1,"title":"読書","date":"2027-02-01"},
         {"id":"c","year":2027,"month":2,"title":"散歩"}]
        """.utf8))
        let annual = ReviewSummary(year: 2027, month: 0, goals: goals, hidden: false)
        #expect(annual.result == "1 / 2 件達成　50%")
        #expect(annual.titles == ["読書"])
        let month = ReviewSummary(year: 2027, month: 2, goals: goals, hidden: false)
        #expect(month.titles == ["旅", "読書"])
        #expect(month.result == "2件達成")
        #expect(!month.caption.contains("秘密"))
        let hidden = ReviewSummary(year: 2027, month: 2, goals: goals, hidden: true)
        #expect(hidden.titles.isEmpty)
        let image = try #require(hidden.render())
        #expect(image.width == 1080 && image.height == 1080)
    }
    #endif

    @Test @MainActor func achievementImage() throws {
        let card = AchievementCard(title: String(repeating: "山", count: 100))
        let image = try #require(card.render())
        #expect(image.width == 1080)
        #expect(image.height == 1080)
    }

    @Test @MainActor func hiddenAchievementOmitsGoal() throws {
        let first = AchievementCard(title: "内緒の予定", hideTitle: true)
        let second = AchievementCard(title: "別の目標", hideTitle: true)
        #expect(first.title == "目標をひとつ達成しました")
        let pixels = try #require(first.render()?.dataProvider?.data)
        let other = try #require(second.render()?.dataProvider?.data)
        #expect(CFEqual(pixels, other))
        let visible = try #require(AchievementCard(title: "内緒の予定").render()?.dataProvider?.data)
        #expect(!CFEqual(pixels, visible))
    }

    @Test @MainActor func filteredSort() {
        let a = BucketItem(title: "旅")
        let b = BucketItem(title: "料理")
        let c = BucketItem(title: "旅")
        let rows = [a, b, c]
        #expect(rows.reorderingVisible([c, a]) == [c, b, a])
        #expect(rows.reorderingVisible([a, a]) == nil)
        #expect(rows.reorderingVisible([BucketItem(title: "別")]) == nil)
    }

    @Test @MainActor func multiLine() {
        let input = BucketItem(title: " 読書 \r\n　\n登山 ", category: "体験", deadline: "2027-09-01",
                               notes: "週末", actions: [BucketAction(text: "予約")])
        let goals = input.goals(titles: input.goalTitles(splitLines: true))
        #expect(goals.map(\.title) == ["読書", "登山"])
        #expect(Set(goals.map(\.id)).count == 2)
        #expect(Set(goals.compactMap { $0.actions?.first?.id }).count == 2)
        #expect(goals.allSatisfy { $0.notes == "週末" && $0.deadline == "2027-09-01" && $0.category == "体験" })
        #expect(input.goalTitles(splitLines: false).count == 1)
    }

    @Test @MainActor func roundTrip() throws {
        let dir = FileManager.default.temporaryDirectory.appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = LifeStore(file: dir.appending(path: "goals.json"))
        #expect(try store.load().isEmpty)
        var goal = BucketItem(title: "旅行", notes: "京都", actions: [BucketAction(text: "予約")])
        goal.beforeCheck = "進行中"
        try store.save([goal])
        #expect(try store.load() == [goal])
        try Data("invalid".utf8).write(to: store.file)
        #expect(throws: DecodingError.self) { try store.load() }
    }
}

extension QuestBoardTests {
    @Test @MainActor func suggestionPreservesDraft() throws {
        let dir = URL.temporaryDirectory.appending(path: UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: dir) }
        let store = LifeStore(file: dir.appending(path: "goals.json"))
        let item = BucketItem(title: "読書", deadline: "2027-04-03", notes: "図書館")
        let draft = GoalDraft(item: item, actionText: "予約", originalStatus: item.status)
        try store.writeDraft(draft, for: nil)
        for _ in 0..<2 { try store.appendSuggestion("登山", to: BucketItem(title: "")) }
        var expected = draft
        expected.item.title = "読書\n登山"
        #expect(try store.draft(for: nil) == expected)
        #expect(try store.load().isEmpty)
    }

    @Test @MainActor func webCompatibility() throws {
        let decoder = JSONDecoder()
        func read(_ json: String) throws -> [BucketItem] {
            try decoder.decode(UserData.self, from: Data(json.utf8)).bucketList
        }
        #expect(try read("{}").isEmpty)
        let legacy = try read(#"{"bucketList":[{"id":"a","title":"旅","beforeCheck":"進行中","status":"完了"},{"id":"b","title":"走る","deadline":null}]}"#)
        #expect(legacy.count == 2)
        #expect(legacy.first?.beforeCheck == "進行中")
        #expect(legacy.last?.notes == "")
        #expect(legacy.last?.status == "未着手")
        #expect(throws: DecodingError.self) { try read(#"{"bucketList":[{"id":"a","title":"旅"},{"title":"壊れた行"}]}"#) }
        #expect(throws: DecodingError.self) { try read(#"{"bucketList":[{"id":"a","title":"旅"},{"id":"a","title":"散歩"}]}"#) }
        #expect(throws: DecodingError.self) { try read(#"{"bucketList":null}"#) }
        let draft = GoalDraft(item: BucketItem(title: "", notes: "メモから入力"), actionText: "", originalStatus: "未着手")
        #expect(try decoder.decode(GoalDraft.self, from: JSONEncoder().encode(draft)) == draft)
    }
}

#if os(iOS)
extension QuestBoardTests {
    @Test @MainActor func cloudPreservesWebFields() throws {
        let item = BucketItem(id: "a", title: "旅行", status: "進行中")
        var row = try #require(JSONSerialization.jsonObject(with: JSONEncoder().encode(item)) as? [String: Any])
        row["webOnly"] = "残す"
        let done = try CloudLife.modify([row], toggle: item, add: [])
        #expect(done.first?["webOnly"] as? String == "残す")
        #expect(done.first?["beforeCheck"] as? String == "進行中")
        #expect(done.first?["status"] as? String == "完了")
        #expect(throws: CloudLife.Failure.self) { try CloudLife.modify(done, toggle: item, add: []) }
        let newItem = BucketItem(id: "b", title: "読書")
        let merged = try CloudLife.modify(done, toggle: nil, add: [item, newItem, newItem])
        #expect(merged.count == 2)
        #expect(merged.first?["status"] as? String == "完了")
        let checked = try JSONDecoder().decode(BucketItem.self, from: JSONSerialization.data(withJSONObject: done[0]))
        let undone = try CloudLife.modify(merged, toggle: checked, add: [])
        #expect(undone.first?["status"] as? String == "進行中")
        #expect(undone.first?["beforeCheck"] == nil)
        #expect(undone.last?["title"] as? String == "読書")
    }
}
#endif

#if os(iOS)
extension QuestBoardTests {
    @Test @MainActor func webUpdatesRequireCurrentServerSnapshot() {
        var feed = CloudFeed()
        let session = feed.subscription
        feed.selected = ["a", "b"]
        let data = ["bucketList": [["id": "a", "title": "旅行"]]]
        feed.receive(data, subscription: session, cached: true, pending: false)
        #expect(feed.remote == nil)
        feed.receive(data, subscription: session, cached: false, pending: true)
        #expect(feed.remote == nil)
        feed.receive(data, subscription: session, cached: false, pending: false)
        #expect(feed.remote?.first?.title == "旅行")
        #expect(feed.selected == ["b"])
        feed.receive(["bucketList": [["id": "a", "title": "温泉"]]], subscription: session, cached: false, pending: false)
        #expect(feed.remote?.first?.title == "温泉")
        feed.receive([:], subscription: session, cached: true, pending: false)
        #expect(feed.remote?.first?.title == "温泉")
        feed = CloudFeed()
        feed.receive(data, subscription: session, cached: false, pending: false)
        #expect(feed.remote == nil)
    }
}
#endif

#if os(iOS)
extension QuestBoardTests {
    @Test func annualDraftRecovery() throws {
        let folder = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        defer { try? FileManager.default.removeItem(at: folder) }
        let file = AnnualDraft.file(uid: "user", year: 2027, directory: folder)
        let draft = AnnualDraft(text: "花見\r\n\n 登山 ", month: 4)
        try draft.persist(to: file)
        #expect(try AnnualDraft.load(file) == draft)
        #expect(try AnnualDraft.load(AnnualDraft.file(uid: "other", year: 2027, directory: folder)) == nil)
        #expect(try AnnualDraft.load(AnnualDraft.file(uid: "user", year: 2028, directory: folder)) == nil)
        #expect(draft.titles == ["花見", "登山"])
        #expect(!AnnualDraft(text: String(repeating: "春", count: 151)).valid)
        let other = AnnualDraft(text: "読書")
        try other.persist(to: file)
        try draft.clear(file)
        #expect(try AnnualDraft.load(file) == other)
        try other.clear(file)
        #expect(try AnnualDraft.load(file) == nil)
    }
}
#endif

#if os(iOS)
extension QuestBoardTests {
    @Test func reflectionMergesOnlyIndependentChanges() throws {
        func trip(_ photo: String?, note: String = "海", date: String? = "2027-07-12", title: String = "旅") -> AnnualGoal {
            AnnualGoal(id: "trip", year: 2027, month: 7, title: title, date: date,
                       note: note, photo: photo, position: nil, bucketId: nil)
        }
        var local = ReflectionDraft(trip("old"))
        local.value.note = "朝の海"
        let latest = trip("new", date: "2027-07-13")
        let merged = try #require(local.mergingChanges(from: latest))
        #expect(merged.original == ReflectionDraft.Record(latest))
        #expect(merged.value.photo == "new")
        #expect(merged.value.note == "朝の海")
        #expect(merged.value.date == "2027-07-13")
        #expect(local.mergingChanges(from: trip("new", note: "夕方")) == nil)
        #expect(local.mergingChanges(from: trip(nil, date: nil)) == nil)
        #expect(local.mergingChanges(from: trip("new", title: "別の旅")) == nil)
        local.value.photo = nil
        #expect(local.mergingChanges(from: latest) == nil)
        #expect(local.mergingChanges(from: trip("old"))?.value.photo == nil)
    }

    @Test func reflectionDestinationSurvivesRelaunch() throws {
        func goal(_ title: String, _ bucket: String?, month: Int = 3) -> AnnualGoal {
            AnnualGoal(id: "trip", year: 2027, month: month, title: title, date: nil,
                       note: nil, photo: nil, position: nil, bucketId: bucket)
        }
        let trip = goal("旅", nil)
        var draft = ReflectionDraft(trip)
        draft.value.note = "海"
        draft.value.photo = "photo"
        let data = try JSONEncoder().encode(draft)
        let loaded = try JSONDecoder().decode(ReflectionDraft.self, from: data)
        #expect(loaded.matches(goal("旅", nil, month: 7)))
        #expect(!loaded.matches(goal("旅", "other")))
        #expect(!loaded.matches(goal("別の旅", nil)))
        var old = try #require(JSONSerialization.jsonObject(with: data) as? [String: Any])
        old.removeValue(forKey: "destination")
        var legacy = try JSONDecoder().decode(ReflectionDraft.self, from: JSONSerialization.data(withJSONObject: old))
        #expect(!legacy.matches(trip))
        legacy.confirmDestination(trip)
        #expect(legacy == draft)
    }

    @Test func accountDraftIsolation() throws {
        let dir = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString)
        try FileManager.default.createDirectory(at: dir, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: dir) }
        let goal = AnnualGoal(id: "id", year: 2027, month: 3, title: "写真", date: nil,
                              note: nil, photo: nil, position: nil, bucketId: nil)
        func drafts(_ uid: String) -> [URL] {
            [AnnualDraft.file(uid: uid, year: 2026, directory: dir),
             AnnualDraft.file(uid: uid, year: 2027, directory: dir),
             ReflectionDraft.file(uid: uid, goal: goal, directory: dir)]
        }
        let owned = drafts("abc")
        let keep = drafts("abcd") + [dir.appendingPathComponent("local.json")]
        for url in owned + keep { try Data("draft".utf8).write(to: url) }
        try CloudLife.removeAnnualDrafts(uid: "abc", directory: dir)
        try CloudLife.removeAnnualDrafts(uid: "abc", directory: dir)
        for url in owned { #expect(!FileManager.default.fileExists(atPath: url.path)) }
        for url in keep { #expect(try Data(contentsOf: url) == Data("draft".utf8)) }
    }
}
#endif

#if os(iOS)
extension QuestBoardTests {
    @Test func appleSignInUsesIndependentChallenges() {
        let first = AppleLoginAttempt()
        let second = AppleLoginAttempt()
        #expect(first.nonce != second.nonce)
        #expect(first.digest != second.digest)
        #expect(first.digest.count == 64)
        #expect(first.digest.allSatisfy { $0.isHexDigit && !$0.isUppercase })
        #expect(Data(base64Encoded: first.nonce)?.count == 32)
    }
}
#endif

#if os(iOS)
extension QuestBoardTests {
    @Test func deletionRequiresExplicitAvailability() throws {
        let endpoint = try #require(URL(string: "https://example.test/api/account"))
        for status in [200, 204, 401, 404, 503] {
            let response = try #require(HTTPURLResponse(url: endpoint, statusCode: status, httpVersion: nil, headerFields: nil))
            #expect(CloudLife.canStartDeletion(response, endpoint: endpoint) == (status == 204))
            #expect(!CloudLife.canStartDeletion(response, endpoint: endpoint.appendingPathComponent("redirect")))
        }
    }
}
#endif
