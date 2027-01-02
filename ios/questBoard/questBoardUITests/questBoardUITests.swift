import XCTest

final class QuestBoardUITests: XCTestCase {
    @MainActor private func dismissShareSheet(_ app: XCUIApplication, heading: String) {
        let sheet = app.otherElements["ActivityListView"].firstMatch
        XCTAssertTrue(sheet.waitForExistence(timeout: 8))
        XCTAssertTrue(sheet.navigationBars[heading].waitForExistence(timeout: 5))
        // Nested iPad sheets have multiple dismissal regions extending beyond the screen.
        let outside = app.coordinate(withNormalizedOffset: CGVector(dx: 0.08, dy: 0.15))
        XCTAssertTrue(app.frame.contains(outside.screenPoint))
        if sheet.frame.contains(outside.screenPoint) {
            // On compact screens the activity sheet can cover the entire backdrop.
            sheet.navigationBars[heading].swipeDown()
        } else {
            outside.tap()
        }
        XCTAssertTrue(sheet.waitForNonExistence(timeout: 5))
    }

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
        let choosePhoto = app.buttons["写真を選ぶ"]
        XCTAssertTrue(choosePhoto.waitForExistence(timeout: 5))
        choosePhoto.tap()
        let cancelPicker = app.buttons.matching(NSPredicate(format: "label IN %@", ["キャンセル", "Cancel"])).firstMatch
        XCTAssertTrue(cancelPicker.waitForExistence(timeout: 10))
        cancelPicker.tap()
        XCTAssertTrue(cancelPicker.waitForNonExistence(timeout: 5))
        XCTAssertEqual(note.value as? String, "Sunrise")
        XCTAssertFalse(app.buttons["写真を外す"].exists)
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
        for _ in 0..<4 where !confirm.isHittable {
            app.collectionViews.firstMatch.swipeUp(velocity: .slow)
        }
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
        app.buttons["振り返り画像を作る"].tap()
        let preview = app.descendants(matching: .any)["reviewPreview"].firstMatch
        XCTAssertTrue(preview.waitForExistence(timeout: 6))
        XCTAssertTrue(preview.label.contains("50%"))
        XCTAssertFalse(preview.label.contains("流れ星"))
        let card = XCTAttachment(screenshot: app.screenshot())
        card.name = "AnnualCard"
        card.lifetime = .keepAlways
        add(card)
        app.buttons["reviewPeriod"].tap()
        app.buttons["1月"].firstMatch.tap()
        XCTAssertTrue(preview.waitForExistence(timeout: 6))
        XCTAssertEqual(preview.label, "\(year)年1月の振り返り、1件達成、島で星を眺める")
        app.switches["hideReviewTitles"].firstMatch.tap()
        XCTAssertEqual(preview.label, "\(year)年1月の振り返り、1件達成")
        let share = app.buttons["shareReview"]
        XCTAssertTrue(share.isHittable)
        share.tap()
        dismissShareSheet(app, heading: "\(year)年1月の振り返り")
        XCTAssertEqual(preview.label, "\(year)年1月の振り返り、1件達成")
        app.buttons["reviewPeriod"].tap()
        app.buttons["年間"].firstMatch.tap()
        XCTAssertTrue(preview.waitForExistence(timeout: 6))
        XCTAssertEqual(preview.label, "\(year)年の振り返り、1 / 2 件達成　50%")
        share.tap()
        dismissShareSheet(app, heading: "\(year)年の振り返り")
        app.buttons["closeReview"].tap()
        app.buttons["振り返り画像を作る"].tap()
        XCTAssertTrue(preview.waitForExistence(timeout: 6))
        XCTAssertEqual(preview.label, "\(year)年の振り返り、1 / 2 件達成　50%")
        XCTAssertTrue(app.staticTexts["目標名・写真・感想は画像に入りません。"].exists)
        app.switches["hideReviewTitles"].firstMatch.tap()
        XCTAssertTrue(preview.label.contains("島で星を眺める"))
        app.buttons["closeReview"].tap()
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
        let preview = app.descendants(matching: .any)["achievementPreview"].firstMatch
        XCTAssertEqual(preview.label, "叶えたこと、" + title)
        let privacy = app.switches["hideAchievementTitle"].firstMatch
        privacy.tap()
        XCTAssertEqual(preview.label, "叶えたこと、目標をひとつ達成しました")
        XCTAssertTrue(app.buttons["shareImage"].exists)
        let hidden = XCTAttachment(screenshot: app.screenshot())
        hidden.name = "HiddenAchievement"
        hidden.lifetime = .keepAlways
        add(hidden)
        app.buttons["shareImage"].tap()
        dismissShareSheet(app, heading: "叶えたこと")
        XCTAssertEqual(preview.label, "叶えたこと、目標をひとつ達成しました")
        privacy.tap()
        XCTAssertEqual(preview.label, "叶えたこと、" + title)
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
        let appearance = device.appearance
        defer {
            device.orientation = .portrait
            device.appearance = appearance
        }
        device.appearance = .dark
        app.launch()
        device.orientation = .landscapeLeft
        let guide = app.buttons["guideAdd"]
        XCTAssertTrue(guide.waitForExistence(timeout: 8))
        try XCTSkipUnless(app.frame.width > app.frame.height, "Requires a landscape window")
        let sample = app.buttons["useSuggestion"]
        let list = app.collectionViews.firstMatch
        for _ in 0..<12 {
            if sample.isHittable { break }
            let start = list.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.78))
            let end = list.coordinate(withNormalizedOffset: CGVector(dx: 0.5, dy: 0.32))
            start.press(forDuration: 0.05, thenDragTo: end)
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

final class StoreScreenshots: XCTestCase {
    @MainActor func testJapaneseScreens() async throws {
        let url = URL(string: "http://127.0.0.1:19099/")!
        guard let _ = try? await URLSession.shared.data(from: url) else {
            throw XCTSkip("Start the local Auth and Firestore emulators for store captures")
        }
        continueAfterFailure = false
        let device = XCUIDevice.shared
        let appearance = device.appearance
        let orientation = device.orientation
        defer {
            device.appearance = appearance
            if orientation.isLandscape { device.orientation = orientation }
        }
        device.appearance = .light
        device.orientation = .portrait
        let app = XCUIApplication()
        let year = Calendar(identifier: .gregorian).component(.year, from: Date())
        app.launchArguments = ["-QuestUITest", "-AppleLanguages", "(ja)", "-AppleLocale", "ja_JP"]
        app.launchEnvironment["QUEST_RUN"] = UUID().uuidString
        app.launchEnvironment["QUEST_SAMPLE_LIST"] = """
        {"bucketList":[
        {"id":"1","title":"屋久島で星空を見る","category":"旅行","status":"進行中","notes":"新月の夜に、海辺で天の川を眺めたい。","actions":[{"id":"a","text":"新月の日を調べる","done":true},{"id":"b","text":"海の近くの宿を探す","done":false}]},
        {"id":"2","title":"自分で焼いたパンで朝食","category":"体験","status":"完了"},
        {"id":"3","title":"家族のレシピを一冊にする","category":"創作","status":"進行中"},
        {"id":"4","title":"朝の公園を一周する","category":"健康","status":"完了"},
        {"id":"5","title":"陶芸でマグカップを作る","category":"体験"},
        {"id":"6","title":"手話で自己紹介する","category":"学習"},
        {"id":"7","title":"瀬戸内の島を自転車で巡る","category":"旅行"},
        {"id":"8","title":"小さな読書会を開く","category":"体験"}]}
        """
        app.launchEnvironment["QUEST_STORE_ANNUAL"] = """
        [{"id":"a","year":\(year),"month":1,"title":"自分で焼いたパンで朝食","date":"\(year)-01-01","note":"焼きたての香りで家族が起きてきた。"},
         {"id":"b","year":\(year),"month":1,"title":"朝の公園を一周する","date":"\(year)-01-02","note":"池の水面がきらきらしていた。"},
         {"id":"c","year":\(year),"month":3,"title":"陶芸でマグカップを作る"},
         {"id":"d","year":\(year),"month":7,"title":"屋久島で星空を見る"},
         {"id":"e","year":\(year),"month":9,"title":"瀬戸内の島を自転車で巡る"}]
        """
        func capture(_ name: String, when element: XCUIElement) {
            XCTAssertTrue(element.waitForExistence(timeout: 10))
            XCTAssertTrue(element.isHittable)
            let shot = XCTAttachment(screenshot: XCUIScreen.main.screenshot())
            shot.name = name
            shot.lifetime = .keepAlways
            add(shot)
        }
        app.launch()
        capture("01-Life", when: app.buttons["屋久島で星空を見るを達成"])
        app.buttons.matching(NSPredicate(format: "label BEGINSWITH %@ AND label CONTAINS %@", "屋久島で星空を見る", "進行中")).firstMatch.tap()
        capture("02-Steps", when: app.buttons["saveGoal"])
        app.buttons["閉じる"].tap()
        app.buttons["自分で焼いたパンで朝食をシェア"].tap()
        XCTAssertTrue(app.switches["hideAchievementTitle"].firstMatch.waitForExistence(timeout: 5))
        capture("04-Share", when: app.buttons["shareImage"])
        app.buttons["closeShare"].tap()
        app.buttons["年間ボード・Web版の人生リスト"].tap()
        let annual = app.buttons["年間ボード"]
        XCTAssertTrue(annual.waitForExistence(timeout: 8))
        annual.tap()
        capture("03-Year", when: app.staticTexts["40%"])
        app.buttons["振り返り画像を作る"].tap()
        let review = app.descendants(matching: .any)["reviewPreview"].firstMatch
        XCTAssertTrue(review.waitForExistence(timeout: 8))
        XCTAssertTrue(review.label.contains("40%"))
        app.buttons["reviewPeriod"].tap()
        app.buttons["1月"].firstMatch.tap()
        let january = "\(year)年1月の振り返り、2件達成、朝の公園を一周する、自分で焼いたパンで朝食"
        let ready = XCTNSPredicateExpectation(predicate: NSPredicate(format: "label == %@", january), object: review)
        await fulfillment(of: [ready], timeout: 10)
        let monthly = XCTAttachment(screenshot: app.screenshot())
        monthly.name = "MonthlyPreview"
        monthly.lifetime = .keepAlways
        add(monthly)
        app.buttons["closeReview"].tap()
        app.buttons["目標を追加"].tap()
        let titles = app.descendants(matching: .any)["annualTitles"].firstMatch
        XCTAssertTrue(titles.waitForExistence(timeout: 6))
        titles.tap()
        titles.typeText("Walk")
        app.buttons["annualSubmit"].tap()
        XCTAssertTrue(app.staticTexts["33%"].waitForExistence(timeout: 8))
        app.buttons["予定月を変更"].firstMatch.tap()
        app.buttons["2月"].tap()
        let record = app.cells.containing(.staticText, identifier: "Walk 未達成").buttons["達成を記録"].firstMatch
        let month = app.staticTexts["2月"]
        for _ in 0..<5 {
            if month.exists && record.isHittable { break }
            app.collectionViews.firstMatch.swipeUp(velocity: .slow)
        }
        XCTAssertTrue(month.exists)
        XCTAssertTrue(record.isHittable)
        record.tap()
        let note = app.descendants(matching: .any)["reflectionNote"].firstMatch
        XCTAssertTrue(note.waitForExistence(timeout: 6))
        XCTAssertTrue(app.staticTexts.matching(NSPredicate(format: "label ==[c] %@", "Walk")).firstMatch.exists)
        note.tap()
        note.typeText("Morning walk")
        app.buttons["保存"].tap()
        XCTAssertTrue(note.waitForNonExistence(timeout: 8))
        for _ in 0..<5 {
            if app.staticTexts["50%"].isHittable { break }
            app.collectionViews.firstMatch.swipeDown()
        }
        XCTAssertTrue(app.staticTexts["50%"].waitForExistence(timeout: 8))
    }
}
