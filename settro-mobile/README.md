# Settro Mobile

Native SwiftUI iOS application for Settro Studio mobile workflows.

## Structure

- `SettroStudioMobile/App/` - app entry point, configuration, and `AppModel`.
- `SettroStudioMobile/Design/` - theme and shared components.
- `SettroStudioMobile/Features/` - auth, onboarding, subscription, studio, generation, review, publish, and sheet views.
- `SettroStudioMobile/Models/` - shared models and progress estimation.
- `SettroStudioMobile/Services/` - API client, session storage, WorkOS auth, Clover POS auth, app-state persistence, and haptics.
- `SettroStudioMobile/Resources/` - assets, Info.plist, and fonts.
- `SettroStudioMobileTests/` - native unit/UI-adjacent tests.
- `SettroStudioMobileUITests/` - UI tests.
- `tests/` - JavaScript contract tests for mobile/backend handoffs.
- `docs/` - mobile handoff docs.

## Run

Open the project in Xcode:

```bash
open settro-mobile/SettroStudioMobile.xcodeproj
```

## Test

```bash
xcodebuild test \
  -project settro-mobile/SettroStudioMobile.xcodeproj \
  -scheme SettroStudioMobile \
  -destination 'platform=iOS Simulator,name=iPhone 17'
```

Run JavaScript contract tests from the repository root:

```bash
node --test settro-mobile/tests/*.test.js
```
