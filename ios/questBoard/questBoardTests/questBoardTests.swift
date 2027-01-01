import Foundation
import Testing
@testable import questBoard

struct QuestBoardTests {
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
