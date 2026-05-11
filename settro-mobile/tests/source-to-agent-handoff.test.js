const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

const appModelSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/App/AppModel.swift'
);
const agentGenerateViewsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/AgentGenerateViews.swift'
);
const sheetViewsSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/SheetViews.swift'
);
const sourcePickerSourcePath = path.resolve(
  __dirname,
  '../SettroStudioMobile/Features/StudioFlowViews.swift'
);

test('source selection hands off directly into agent startup instead of waiting on an extra refresh', async () => {
  const source = await fs.readFile(appModelSourcePath, 'utf8');
  const uploadInputImageBlock = source.match(
    /func uploadInputImage[\s\S]*?\n    }\n\n    func importWebsiteAsset/
  )?.[0];
  const importWebsiteAssetBlock = source.match(
    /func importWebsiteAsset[\s\S]*?\n    }\n\n    func refreshWebsiteAssets/
  )?.[0];

  assert.ok(uploadInputImageBlock, 'Expected to find uploadInputImage in AppModel.swift.');
  assert.ok(importWebsiteAssetBlock, 'Expected to find importWebsiteAsset in AppModel.swift.');

  assert.match(
    uploadInputImageBlock,
    /return try await startAgent\([\s\S]*projectID: projectID,[\s\S]*brief: briefSeed\(for: project\(for: projectID\)\)/,
    'Expected uploadInputImage to start the Studio agent directly after upload instead of waiting for a separate refresh round trip.'
  );

  assert.doesNotMatch(
    uploadInputImageBlock,
    /return try await refreshProject\(projectID: projectID\)/,
    'uploadInputImage should not block source-to-agent handoff on a refreshProject round trip.'
  );

  assert.match(
    importWebsiteAssetBlock,
    /return try await startAgent\([\s\S]*projectID: projectID,[\s\S]*brief: briefSeed\(for: project\(for: projectID\)\)/,
    'Expected importWebsiteAsset to start the Studio agent directly after website import instead of waiting for a separate refresh round trip.'
  );

  assert.doesNotMatch(
    importWebsiteAssetBlock,
    /return try await refreshProject\(projectID: projectID\)/,
    'importWebsiteAsset should not block source-to-agent handoff on a refreshProject round trip.'
  );
});

test('agent chat polls async startup and only auto-recovers stale startup states', async () => {
  const appModelSource = await fs.readFile(appModelSourcePath, 'utf8');
  const agentGenerateViewsSource = await fs.readFile(agentGenerateViewsSourcePath, 'utf8');
  const pollStartupBlock = agentGenerateViewsSource.match(
    /private func pollStartupIfNeeded\(\) async \{[\s\S]*?\n    \}/
  )?.[0];
  const autoStartBlock = agentGenerateViewsSource.match(
    /private func autoStartIfNeeded\(\) async \{[\s\S]*?\n    \}/
  )?.[0];

  assert.ok(
    pollStartupBlock,
    'Expected to find pollStartupIfNeeded in AgentGenerateViews.swift.'
  );
  assert.ok(
    autoStartBlock,
    'Expected to find autoStartIfNeeded in AgentGenerateViews.swift.'
  );

  assert.match(
    agentGenerateViewsSource,
    /pollStartupIfNeeded\(/,
    'AgentChatView should poll for async startup completion instead of assuming startAgent returns the first assistant reply.'
  );

  assert.match(
    agentGenerateViewsSource,
    /project\?\.isAgentStartupInProgress == true/,
    'AgentChatView should keep showing startup state while the server-reported startup status is still analyzing or collecting.'
  );

  assert.match(
    appModelSource,
    /recoveredProject\.hasAgentStartupError/,
    'retryAgentStartup should surface persisted startup failures from the server instead of looping indefinitely.'
  );

  assert.match(
    appModelSource,
    /recoveredProject\.isAgentStartupInProgress/,
    'retryAgentStartup should return healthy async startup runs without restarting them.'
  );

  assert.match(
    pollStartupBlock,
    /refreshedProject\.requiresAgentStartupRecovery/,
    'AgentChatView should detect stale in-progress startup states while polling instead of leaving the startup card on screen indefinitely.'
  );

  assert.match(
    pollStartupBlock,
    /appModel\.retryAgentStartup\(projectID: projectID\)/,
    'AgentChatView should trigger startup recovery when a polled startup state becomes stale.'
  );

  assert.match(
    autoStartBlock,
    /pendingResponse\?\.kind != \.startup/,
    'AgentChatView should not auto-start again while the background upload or import flow already owns the startup request.'
  );

  assert.doesNotMatch(
    pollStartupBlock,
    /catch\s*\{\s*return\s*\}/,
    'AgentChatView should not abandon startup polling after a single refresh failure.'
  );

  assert.match(
    agentGenerateViewsSource,
    /guard project\?\.hasAgentStartupError != true else \{ return false \}/,
    'AgentChatView should stop showing the loading card once the server has persisted a startup error.'
  );
});

test('camera and gallery source handlers navigate immediately via background kickoff helpers', async () => {
  const appModelSource = await fs.readFile(appModelSourcePath, 'utf8');
  const sheetViewsSource = await fs.readFile(sheetViewsSourcePath, 'utf8');
  const sourcePickerSource = await fs.readFile(sourcePickerSourcePath, 'utf8');

  assert.match(
    appModelSource,
    /func beginAgentFlowForUploadedImage\(/,
    'Expected AppModel.swift to expose a dedicated helper that navigates to chat immediately and finishes upload plus agent startup in the background.'
  );

  assert.match(
    appModelSource,
    /func beginAgentFlowForWebsiteAsset\(/,
    'Expected AppModel.swift to expose a dedicated helper for website-image imports that navigates immediately and finishes import plus agent startup in the background.'
  );

  assert.match(
    sheetViewsSource,
    /appModel\.beginAgentFlowForUploadedImage\(/,
    'Photo-library selection should use the immediate background kickoff helper instead of awaiting upload before navigation.'
  );

  assert.match(
    sheetViewsSource,
    /appModel\.beginAgentFlowForWebsiteAsset\(/,
    'Website-image selection should use the immediate background kickoff helper instead of awaiting import before navigation.'
  );

  assert.match(
    sourcePickerSource,
    /appModel\.beginAgentFlowForUploadedImage\(/,
    'Camera capture should use the immediate background kickoff helper instead of awaiting upload before navigation.'
  );
});
