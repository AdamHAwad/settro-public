const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const onboardingViewsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/OnboardingViews.swift'
);

test('mobile Step 8 representative verification formats phone in real time and uses a dropdown for job title', async () => {
  const source = await fs.readFile(onboardingViewsSourcePath, 'utf8');
  const representativeBlock = source.match(
    /struct VerificationRepresentativeView: View \{[\s\S]*?\n\}\n\n\/\/ MARK: - Step 9: Verification — Address/
  )?.[0];

  assert.ok(
    representativeBlock,
    'Expected to find VerificationRepresentativeView in OnboardingViews.swift.'
  );

  assert.match(
    source,
    /private func formatVerificationRepresentativePhone\(_ value: String\) -> String \{[\s\S]*?prefix\(10\)[\s\S]*?digits\.prefix\(3\)[\s\S]*?digits\.dropFirst\(3\)\.prefix\(3\)[\s\S]*?digits\.dropFirst\(6\)/,
    'Step 8 should normalize representative phone input to ten digits and format it as a US phone number.'
  );

  assert.match(
    source,
    /if digits\.count > 10,\s*digits\.first == "1" \{[\s\S]*?digits\.removeFirst\(\)/,
    'Representative phone formatting should drop a leading US country code when iOS autofill inserts +1-prefixed numbers.'
  );

  assert.match(
    source,
    /private struct VerificationRepresentativePhoneTextField: UIViewRepresentable \{/,
    'The representative phone field should use a dedicated UIKit-backed text field for immediate formatting.'
  );

  assert.match(
    source,
    /addTarget\([\s\S]*?context\.coordinator[\s\S]*?#selector\(Coordinator\.handleEditingChanged\)[\s\S]*?for: \.editingChanged[\s\S]*?\)/,
    'The representative phone field should update during editingChanged instead of waiting for a later SwiftUI reconciliation pass.'
  );

  assert.match(
    source,
    /func textField\([\s\S]*?shouldChangeCharactersIn range: NSRange,[\s\S]*?replacementString string: String[\s\S]*?\) -> Bool \{/,
    'The representative phone field should intercept character edits directly so formatting stays in sync while the user types.'
  );

  assert.match(
    representativeBlock,
    /VerificationRepresentativePhoneField\(text: \$phone\)/,
    'The representative phone field should render through the dedicated real-time formatting field.'
  );

  assert.doesNotMatch(
    representativeBlock,
    /SettroInputField\("PHONE", text: \$phone, placeholder: "\(\d{3}\) \d{3}-\d{4}"\)/,
    'The representative phone field should stop using the generic SettroInputField path.'
  );

  assert.match(
    source,
    /private let verificationRepresentativeJobPositionOptions: \[OnboardingDropdownOption\] = \[[\s\S]*?value: "owner", label: "Owner"[\s\S]*?value: "ceo", label: "CEO"[\s\S]*?value: "director", label: "Director"[\s\S]*?value: "vp", label: "VP"[\s\S]*?value: "cfo", label: "CFO"[\s\S]*?value: "general_counsel", label: "General Counsel"[\s\S]*?value: "other", label: "Other"[\s\S]*?\]/,
    'Step 8 should constrain Job Title to the shared A2P representative-position options.'
  );

  assert.match(
    representativeBlock,
    /OnboardingDropdownField\(\s*label: "JOB TITLE",[\s\S]*?options: verificationRepresentativeJobPositionOptions,[\s\S]*?selection: \$jobPosition/,
    'The Step 8 Job Title field should reuse the onboarding dropdown component instead of free text entry.'
  );

  assert.doesNotMatch(
    representativeBlock,
    /SettroInputField\("JOB TITLE"/,
    'The Step 8 Job Title field should no longer render as a freeform text input.'
  );

  assert.match(
    representativeBlock,
    /repJobTitle: selectedRepresentativeJobTitle,[\s\S]*?repJobPosition: jobPosition\.isEmpty \? nil : jobPosition/,
    'The Step 8 save path should keep sending both representative job title and normalized job position from the selected dropdown option.'
  );
});
