import XCTest

final class QuestBoardUITests: XCTestCase {
    @MainActor func testAddCompleteAndReopen() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-QuestUITest"]
        app.launch()
        let title = "Goal" + String(UUID().uuidString.prefix(6))
        app.buttons["addGoal"].tap()
        let field = app.descendants(matching: .any)["goalTitle"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.tap()
        field.typeText(title)
        app.buttons["saveGoal"].tap()
        let check = app.buttons[title + "を達成"]
        XCTAssertTrue(check.waitForExistence(timeout: 5))
        check.tap()
        app.terminate()
        app.launch()
        let undo = app.buttons[title + "の達成を取り消す"]
        XCTAssertTrue(undo.waitForExistence(timeout: 5))
        undo.tap()
        XCTAssertTrue(check.waitForExistence(timeout: 5))
    }
}
