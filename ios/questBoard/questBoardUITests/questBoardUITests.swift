import XCTest

final class QuestBoardUITests: XCTestCase {
    @MainActor func testAnnualDraft() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-QuestUITest"]
        app.launchEnvironment["QUEST_ANNUAL_DRAFT"] = UUID().uuidString
        app.launch()
        let field = app.descendants(matching: .any)["annualTitles"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        field.tap()
        field.typeText("Spring\n\nSummer")
        XCTAssertTrue(app.buttons["annualSubmit"].label.contains("2"))
        app.terminate()
        app.launch()
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        XCTAssertTrue((field.value as? String)?.contains("Summer") == true)
        XCTAssertTrue(app.buttons["annualSubmit"].label.contains("2"))
        app.buttons["下書きを破棄"].tap()
        app.buttons["破棄する"].tap()
        app.terminate()
        app.launch()
        XCTAssertTrue(field.waitForExistence(timeout: 8))
        XCTAssertFalse(app.buttons["annualSubmit"].isEnabled)
    }

    @MainActor func testReflectionDraft() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-QuestUITest"]
        app.launchEnvironment["QUEST_RUN"] = UUID().uuidString
        let year = Calendar(identifier: .gregorian).component(.year, from: Date())
        app.launchEnvironment["QUEST_ANNUAL"] = """
        [{"id":"one","year":\(year),"month":1,"title":"初日の出を見る"}]
        """
        let open = app.buttons["達成を記録"]
        let note = app.descendants(matching: .any)["reflectionNote"].firstMatch
        app.launch()
        XCTAssertTrue(open.waitForExistence(timeout: 8))
        open.tap()
        XCTAssertTrue(note.waitForExistence(timeout: 5))
        note.tap()
        note.typeText("Sunrise")
        app.buttons["閉じる"].tap()
        app.terminate()
        app.launchEnvironment["QUEST_ANNUAL"] = """
        [{"id":"one","year":\(year),"month":1,"title":"山で初日の出を見る"}]
        """
        app.launch()
        XCTAssertTrue(open.waitForExistence(timeout: 8))
        open.tap()
        XCTAssertTrue(note.waitForExistence(timeout: 5))
        XCTAssertEqual(note.value as? String, "Sunrise")
        let confirm = app.buttons["保存先を確認"]
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        confirm.tap()
        app.buttons["キャンセル"].tap()
        XCTAssertTrue(confirm.waitForExistence(timeout: 5))
        confirm.tap()
        app.buttons["この目標に使う"].tap()
        XCTAssertTrue(confirm.waitForNonExistence(timeout: 5))
        XCTAssertEqual(note.value as? String, "Sunrise")
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "Reflection"
        shot.lifetime = .keepAlways
        add(shot)
        app.buttons["下書きを破棄"].tap()
        app.buttons["破棄する"].tap()
        XCTAssertTrue(note.waitForNonExistence(timeout: 5))
        open.tap()
        XCTAssertTrue(note.waitForExistence(timeout: 5))
        XCTAssertNotEqual(note.value as? String, "Sunrise")
    }

    @MainActor func testAnnualReview() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-QuestUITest"]
        let year = Calendar(identifier: .gregorian).component(.year, from: Date())
        app.launchEnvironment["QUEST_ANNUAL"] = """
        [{"id":"a","year":\(year),"month":1,"title":"島で星を眺める","date":"\(year)-01-01","note":"流れ星が見えた"},
         {"id":"b","year":\(year),"month":3,"title":"初めての陶芸"}]
        """
        app.launch()
        XCTAssertTrue(app.staticTexts["50%"].waitForExistence(timeout: 8))
        XCTAssertTrue(app.staticTexts["流れ星が見えた"].exists)
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "Annual"
        shot.lifetime = .keepAlways
        add(shot)
        app.buttons["翌年"].tap()
        XCTAssertTrue(app.staticTexts["この年の目標はありません"].waitForExistence(timeout: 5))
        app.buttons["前年"].tap()
        XCTAssertTrue(app.staticTexts["50%"].waitForExistence(timeout: 5))
    }

    @MainActor func testMultipleGoals() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-QuestUITest"]
        app.launchEnvironment["QUEST_RUN"] = UUID().uuidString
        app.launch()
        XCTAssertTrue(app.buttons["guideAdd"].waitForExistence(timeout: 6))
        app.buttons["guideAdd"].tap()
        let field = app.descendants(matching: .any)["goalTitle"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.tap()
        field.typeText("First\n\nSecond")
        XCTAssertTrue(app.buttons["saveGoal"].label.contains("2"))
        app.buttons["saveGoal"].tap()
        XCTAssertTrue(app.buttons["Firstを達成"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Secondを達成"].exists)
        app.buttons["showGuide"].tap()
        XCTAssertTrue(app.buttons["guideAdd"].waitForExistence(timeout: 5))
        let guide = XCTAttachment(screenshot: app.screenshot())
        guide.name = "Guide"
        guide.lifetime = .keepAlways
        add(guide)
        let suggestion = app.buttons["useSuggestion"]
        if !suggestion.isHittable { app.swipeUp() }
        suggestion.tap()
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        XCTAssertEqual(field.value as? String, "屋久島で星空を見る")
        app.buttons["saveGoal"].tap()
        XCTAssertTrue(app.buttons["屋久島で星空を見るを達成"].waitForExistence(timeout: 5))
        app.buttons["sortGoals"].tap()
        app.buttons["Secondを上へ"].tap()
        app.buttons["saveOrder"].tap()
        XCTAssertTrue(app.buttons["sortGoals"].waitForExistence(timeout: 5))
        app.terminate()
        app.launch()
        let second = app.buttons["Secondを達成"]
        XCTAssertTrue(second.waitForExistence(timeout: 6))
        XCTAssertLessThan(second.frame.minY, app.buttons["Firstを達成"].frame.minY)
    }

    @MainActor func testDraftSurvivesRelaunchAndClearsOnSave() {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-QuestUITest"]
        app.launchEnvironment["QUEST_RUN"] = UUID().uuidString
        app.launch()
        let title = "Draft" + String(UUID().uuidString.prefix(6))
        let field = app.descendants(matching: .any)["goalTitle"].firstMatch
        let notes = app.descendants(matching: .any)["goalNotes"].firstMatch
        app.buttons["addGoal"].tap()
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        field.tap()
        field.typeText(title)
        notes.tap()
        notes.typeText("Weekend")
        app.terminate()
        app.launch()
        app.buttons["addGoal"].tap()
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        XCTAssertEqual(field.value as? String, title)
        XCTAssertEqual(notes.value as? String, "Weekend")
        app.buttons["saveGoal"].tap()
        XCTAssertTrue(app.buttons[title + "を達成"].waitForExistence(timeout: 5))
        app.buttons["addGoal"].tap()
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        XCTAssertNotEqual(field.value as? String, title)
        XCTAssertNotEqual(notes.value as? String, "Weekend")
    }

    @MainActor func testAddCompleteAndReopen() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-QuestUITest"]
        app.launchEnvironment["QUEST_RUN"] = UUID().uuidString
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
        app.buttons[title + "をシェア"].tap()
        XCTAssertTrue(app.buttons["shareImage"].waitForExistence(timeout: 5))
        let shot = XCTAttachment(screenshot: app.screenshot())
        shot.name = "Achievement"
        shot.lifetime = .keepAlways
        add(shot)
        app.buttons["closeShare"].tap()
        undo.tap()
        XCTAssertFalse(app.buttons[title + "をシェア"].exists)
        XCTAssertTrue(check.waitForExistence(timeout: 5))
    }
}

extension QuestBoardUITests {
    @MainActor func testLandscapeLargeTypeGuide() throws {
        continueAfterFailure = false
        let app = XCUIApplication()
        app.launchArguments = ["-QuestUITest", "-UIPreferredContentSizeCategoryName", "UICTContentSizeCategoryAccessibilityXL"]
        app.launchEnvironment["QUEST_RUN"] = UUID().uuidString
        let device = XCUIDevice.shared
        let original = device.orientation
        let appearance = device.appearance
        defer {
            device.orientation = original.isLandscape ? original : .portrait
            device.appearance = appearance
        }
        device.appearance = .dark
        app.launch()
        device.orientation = .landscapeLeft
        let guide = app.buttons["guideAdd"]
        XCTAssertTrue(guide.waitForExistence(timeout: 8))
        try XCTSkipUnless(app.frame.width > app.frame.height, "Requires a landscape window")
        let sample = app.buttons["useSuggestion"]
        for _ in 0..<6 {
            if sample.isHittable { break }
            app.swipeUp()
        }
        XCTAssertTrue(sample.isHittable)
        XCTAssertEqual(device.appearance, .dark)
        let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
        shot.name = "LargeTypeGuide"
        shot.lifetime = .keepAlways
        add(shot)
        sample.tap()
        let field = app.descendants(matching: .any)["goalTitle"].firstMatch
        XCTAssertTrue(field.waitForExistence(timeout: 6))
        XCTAssertEqual(field.value as? String, "屋久島で星空を見る")
        XCTAssertTrue(app.buttons["saveGoal"].isHittable)
        app.buttons["saveGoal"].tap()
        XCTAssertTrue(app.buttons["屋久島で星空を見るを達成"].waitForExistence(timeout: 6))
    }
}
