const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const agentViewSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/AgentGenerateViews.swift'
);
const appModelSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/App/AppModel.swift'
);

test('agent chat reserves explicit top scroll content margin and renders a local source preview immediately', async () => {
  const agentViewSource = await fs.readFile(agentViewSourcePath, 'utf8');
  const appModelSource = await fs.readFile(appModelSourcePath, 'utf8');

  assert.match(
    appModelSource,
    /struct PendingSourcePreview/,
    'Expected AppModel.swift to model a per-project source preview so the selected image can render before the backend round trip finishes.'
  );

  assert.match(
    appModelSource,
    /func pendingSourcePreview\(for projectID: String\)/,
    'Expected AppModel.swift to expose the current pending source preview per project.'
  );

  assert.match(
    agentViewSource,
    /contentMargins\(\.top,\s*SettroTheme\.Spacing\./,
    'Expected AgentGenerateViews.swift to use an explicit top scroll content margin so the first chat item clears the inline navigation bar.'
  );

  assert.match(
    agentViewSource,
    /appModel\.pendingSourcePreview\(for: projectID\)/,
    'Expected AgentGenerateViews.swift to read immediate source-preview state from AppModel.'
  );

  assert.match(
    agentViewSource,
    /AgentImagePreview\(preview:/,
    'Expected AgentGenerateViews.swift to render a preview from local pending source state before the server-backed project image URL is available.'
  );
});
