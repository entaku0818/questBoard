import Foundation
import Testing
@testable import questBoard

struct QuestBoardTests {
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
