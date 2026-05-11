import XCTest
@testable import SettroStudioMobile

final class WebsiteCrawlPollingPolicyTests: XCTestCase {
    func testRetryDelayUsesServerRetryAfterWhenPresent() {
        let error = APIClientError.server(
            statusCode: 429,
            code: "too_many_requests",
            message: "Too Many Requests",
            retryAfterSeconds: 7
        )

        XCTAssertEqual(
            WebsiteCrawlPollingPolicy.retryDelayMs(for: error, currentDelayMs: 1_500),
            7_000
        )
    }

    func testRetryDelayFallsBackToCurrentDelayWhenRetryAfterMissing() {
        let error = APIClientError.server(
            statusCode: 429,
            code: "too_many_requests",
            message: "Too Many Requests"
        )

        XCTAssertEqual(
            WebsiteCrawlPollingPolicy.retryDelayMs(for: error, currentDelayMs: 3_000),
            3_000
        )
    }

    func testNextPollDelayBacksOffAndCaps() {
        XCTAssertEqual(
            WebsiteCrawlPollingPolicy.nextWebsiteCrawlPollDelayMs(after: 1_500),
            3_000
        )
        XCTAssertEqual(
            WebsiteCrawlPollingPolicy.nextWebsiteCrawlPollDelayMs(after: 9_000),
            10_000
        )
    }

    func testOnboardingUnlockPolicyReturnsEarlyForRunningCrawlOnceSixFoodCandidatesAreAvailable() {
        XCTAssertTrue(
            WebsiteCrawlUnlockPolicy.shouldReturnEarly(
                status: "running",
                foodCandidateCount: 6,
                minimumFoodCandidateCount: WebsiteCrawlUnlockPolicy.onboardingMinimumFoodCandidateCount
            )
        )
    }

    func testOnboardingUnlockPolicyKeepsPollingWhenRunningCrawlHasFewerThanSixFoodCandidates() {
        XCTAssertFalse(
            WebsiteCrawlUnlockPolicy.shouldReturnEarly(
                status: "running",
                foodCandidateCount: 5,
                minimumFoodCandidateCount: WebsiteCrawlUnlockPolicy.onboardingMinimumFoodCandidateCount
            )
        )
    }
}
