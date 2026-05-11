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

test('agent chat uses an explicit pending assistant indicator with phased motion and rotating one-liners', async () => {
  const agentViewSource = await fs.readFile(agentViewSourcePath, 'utf8');
  const appModelSource = await fs.readFile(appModelSourcePath, 'utf8');

  assert.match(
    appModelSource,
    /struct AgentPendingResponse/,
    'Expected AppModel.swift to model pending assistant responses explicitly instead of inferring them from missing messages.'
  );

  assert.match(
    appModelSource,
    /func pendingAgentResponse\(for projectID: String\)/,
    'Expected AppModel.swift to expose pending assistant state per project for the chat UI.'
  );

  assert.match(
    agentViewSource,
    /AgentThinkingIndicator/,
    'Expected AgentGenerateViews.swift to render a dedicated thinking indicator instead of reusing the static startup placeholder.'
  );

  assert.match(
    agentViewSource,
    /\.phaseAnimator\(/,
    'Expected the thinking indicator to use SwiftUI phase-based animation for a native repeating left-right pulse.'
  );

  assert.match(
    appModelSource,
    /Thinking…|Cooking up…|Plating the next take…/,
    'Expected AppModel.swift to rotate through short assistant-status one-liners instead of a single static loading label.'
  );
});
