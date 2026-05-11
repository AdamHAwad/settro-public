import XCTest

final class SettroStudioMobileUITests: XCTestCase {
    override func setUpWithError() throws {
        continueAfterFailure = false
    }

    // MARK: - Auth Gate

    @MainActor
    func testSignedOutLaunchShowsAuthGate() throws {
        let app = XCUIApplication()
        app.launch()

        XCTAssertTrue(app.staticTexts["Settro - AI for Restaurants"].waitForExistence(timeout: 20))
        XCTAssertTrue(app.buttons["auth.continue"].waitForExistence(timeout: 5))
    }

    // MARK: - Signed-In Shell

    @MainActor
    func testMockLaunchShowsStudioHome() throws {
        let app = launchMock()

        XCTAssertTrue(app.buttons["Studio"].waitForExistence(timeout: 20))
        XCTAssertTrue(app.buttons["New Reel"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.buttons["Settings"].waitForExistence(timeout: 5))
    }

    @MainActor
    func testStudioHomeShowsHeroProjectCard() throws {
        let app = launchMock()

        XCTAssertTrue(app.otherElements["studio.home"].waitForExistence(timeout: 20))
        XCTAssertTrue(app.buttons["All Projects"].waitForExistence(timeout: 5))
    }

    // MARK: - Tab Navigation

    @MainActor
    func testSettingsTabShowsSettingsView() throws {
        let app = launchMock()

        app.buttons["Settings"].tap()
        XCTAssertTrue(app.otherElements["settings.root"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["settings.signOut"].waitForExistence(timeout: 5))
    }

    // MARK: - Sign Out

    @MainActor
    func testSignOutReturnsToAuthGate() throws {
        let app = launchMock()

        app.buttons["Settings"].tap()
        XCTAssertTrue(app.buttons["settings.signOut"].waitForExistence(timeout: 10))
        app.buttons["settings.signOut"].tap()

        XCTAssertTrue(app.staticTexts["Settro - AI for Restaurants"].waitForExistence(timeout: 10))
    }

    @MainActor
    func testGeneratingProjectShowsProgressPreviewWithoutVideoTagOrMenu() throws {
        let app = launchMock()

        app.buttons["All Projects"].tap()
        XCTAssertTrue(app.otherElements["projects.home"].waitForExistence(timeout: 10))

        let generatingProject = app.buttons["project.open.project_generating"]
        XCTAssertTrue(generatingProject.waitForExistence(timeout: 5))
        generatingProject.tap()

        XCTAssertTrue(app.otherElements["project.detail"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.buttons["View Progress"].waitForExistence(timeout: 5))
        app.buttons["View Progress"].tap()

        XCTAssertTrue(app.otherElements["generation.status"].waitForExistence(timeout: 10))
        XCTAssertTrue(app.otherElements["generation.preview"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["Processing 15%"].waitForExistence(timeout: 5))
        XCTAssertTrue(app.staticTexts["About 3 minutes remaining."].waitForExistence(timeout: 5))
        XCTAssertFalse(app.staticTexts["Video"].exists)
        XCTAssertFalse(app.buttons["project.detail.menu"].exists)
    }

    // MARK: - Helpers

    @MainActor
    private func launchMock() -> XCUIApplication {
        let app = XCUIApplication()
        app.launchArguments = ["-use-mock-studio-api"]
        app.launch()
        _ = app.buttons["Studio"].waitForExistence(timeout: 20)
        return app
    }
}
