const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const onboardingViewsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/OnboardingViews.swift'
);

test('mobile Step 7 business verification formats EIN visually and uses the shared onboarding dropdown for A2P business types', async () => {
  const source = await fs.readFile(onboardingViewsSourcePath, 'utf8');
  const verificationBusinessBlock = source.match(
    /struct VerificationBusinessView: View \{[\s\S]*?\n\}\n\n\/\/ MARK: - Step 8: Verification — Representative/
  )?.[0];

  assert.ok(
    verificationBusinessBlock,
    'Expected to find VerificationBusinessView in OnboardingViews.swift.'
  );

  assert.match(
    source,
    /private func formatVerificationBusinessEIN\(_ value: String\) -> String \{[\s\S]*?prefix\(9\)[\s\S]*?digits\.prefix\(2\)[\s\S]*?digits\.dropFirst\(2\)/,
    'Step 7 should normalize EIN input to nine digits and insert the dash after the first two digits.'
  );

  assert.match(
    source,
    /private struct VerificationBusinessEINTextField: UIViewRepresentable \{/,
    'The EIN field should use a dedicated UIKit-backed text field so formatting updates on every edit event.'
  );

  assert.match(
    source,
    /addTarget\([\s\S]*?context\.coordinator[\s\S]*?#selector\(Coordinator\.handleEditingChanged\)[\s\S]*?for: \.editingChanged[\s\S]*?\)/,
    'The UIKit-backed EIN field should format during editingChanged instead of waiting for a later SwiftUI reconciliation pass.'
  );

  assert.match(
    source,
    /func textField\([\s\S]*?shouldChangeCharactersIn range: NSRange,[\s\S]*?replacementString string: String[\s\S]*?\) -> Bool \{/,
    'The EIN field should intercept character edits directly so formatting stays in sync while the user types.'
  );

  assert.match(
    verificationBusinessBlock,
    /VerificationBusinessEINField\(text: \$ein\)/,
    'The EIN field should render through the dedicated real-time formatting field.'
  );

  assert.doesNotMatch(
    verificationBusinessBlock,
    /SettroInputField\("EIN", text: einBinding, placeholder: "XX-XXXXXXX"\)/,
    'The EIN field should stop using the generic SettroInputField because it is not updating visually in real time.'
  );

  assert.match(
    source,
    /private let verificationBusinessTypeOptions: \[OnboardingDropdownOption\] = \[[\s\S]*?value: "corporation", label: "Corporation"[\s\S]*?value: "llc", label: "LLC"[\s\S]*?value: "partnership", label: "Partnership"[\s\S]*?value: "sole_proprietorship", label: "Sole Proprietorship"[\s\S]*?value: "nonprofit", label: "Non-profit"[\s\S]*?\]/,
    'Step 7 should constrain Business Type to the A2P-supported options already used elsewhere in onboarding/admin flows.'
  );

  assert.match(
    verificationBusinessBlock,
    /OnboardingDropdownField\(\s*label: "BUSINESS TYPE",[\s\S]*?options: verificationBusinessTypeOptions,[\s\S]*?selection: \$businessType/,
    'The Business Type field should reuse the onboarding dropdown component instead of free text entry.'
  );

  assert.doesNotMatch(
    verificationBusinessBlock,
    /SettroInputField\("BUSINESS TYPE"/,
    'Business Type should no longer render as a freeform text input.'
  );
});

test('mobile onboarding dropdown rows only show an icon for the selected option', async () => {
  const source = await fs.readFile(onboardingViewsSourcePath, 'utf8');
  const dropdownRowBlock = source.match(
    /private struct OnboardingDropdownOptionRow: View \{[\s\S]*?\n\}\n\nprivate struct POSConnectButton: View/
  )?.[0];

  assert.ok(
    dropdownRowBlock,
    'Expected to find OnboardingDropdownOptionRow in OnboardingViews.swift.'
  );

  assert.doesNotMatch(
    dropdownRowBlock,
    /chevron\.right/,
    'Unselected dropdown rows should not render a chevron because the list has no nested navigation.'
  );

  assert.match(
    dropdownRowBlock,
    /if isSelected \{[\s\S]*?Image\(systemName: "checkmark"\)/,
    'Only the selected dropdown row should render a trailing checkmark.'
  );
});
