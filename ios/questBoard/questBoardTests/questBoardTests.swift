import CoreGraphics
import Foundation
import Testing
@testable import questBoard

struct QuestBoardTests {
    @Test @MainActor func achievementImage() throws {
        let card = AchievementCard(title: String(repeating: "山", count: 100))
        let image = try #require(card.render())
        #expect(image.width == 1080)
        #expect(image.height == 1080)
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
