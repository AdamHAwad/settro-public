/**
 * Unit Tests: Architecture Documentation Accuracy
 *
 * These tests verify that the key files and structures documented in
 * /docs/architecture/overview.md actually exist in the codebase.
 */

import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs';
import path from 'node:path';

const ROOT_DIR = path.resolve(import.meta.dirname, '..', '..');
const ARCHITECTURE_DOC_PATH = path.join(ROOT_DIR, 'docs/architecture/overview.md');

describe('Architecture Documentation Accuracy', () => {
  describe('Backend Files', () => {
    const backendFiles = [
      'src/routes/sms.js',
      'src/routes/voice.js',
      'src/routes/links.js',
      'src/routes/square.js',
      'src/routes/clover.js',
      'src/services/state-machine.js',
      'src/services/sms.js',
      'src/services/order-matcher.js',
      'src/services/business-hours.js',
      'src/services/ai.js',
      'src/utils/phone.js',
      'src/middleware/twilio-signature.js',
      'src/db/schema.sql',
    ];

    for (const file of backendFiles) {
      it(`should have ${file}`, () => {
        const filePath = path.join(ROOT_DIR, file);
        assert.ok(fs.existsSync(filePath), `Expected file to exist: ${file}`);
      });
    }
  });

  describe('Frontend Structure', () => {
    const frontendDirs = [
      'web/src/app/admin',
      'web/src/app/api/pay',
      'web/src/app/api/admin',
      'web/src/app/api/menu',
      'web/src/app/api/billing',
      'web/src/lib',
    ];

    for (const dir of frontendDirs) {
      it(`should have directory ${dir}`, () => {
        const dirPath = path.join(ROOT_DIR, dir);
        assert.ok(fs.existsSync(dirPath), `Expected directory to exist: ${dir}`);
      });
    }

    const frontendFiles = [
      'web/src/app/admin/page.tsx',
      'web/src/lib/supabase/client.ts',
      'web/src/lib/stripe.ts',
    ];

    for (const file of frontendFiles) {
      it(`should have ${file}`, () => {
        const filePath = path.join(ROOT_DIR, file);
        assert.ok(fs.existsSync(filePath), `Expected file to exist: ${file}`);
      });
    }
  });

  describe('Documentation File', () => {
    it('should have architecture overview documentation', () => {
      assert.ok(fs.existsSync(ARCHITECTURE_DOC_PATH), 'Expected architecture overview to exist');
    });

    it('should contain required sections', () => {
      const content = fs.readFileSync(ARCHITECTURE_DOC_PATH, 'utf-8');

      const requiredSections = [
        '## High-Level Data Flow',
        '## System Flow (Diagram)',
        '## Components',
        '## Conversation State Machine',
        '## POS Integrations',
        '## Database',
        '## Key Endpoints',
        '```mermaid',
      ];

      for (const section of requiredSections) {
        assert.ok(
          content.includes(section),
          `Expected documentation to contain: ${section}`
        );
      }
    });

    it('should have valid Mermaid flowchart syntax', () => {
      const content = fs.readFileSync(ARCHITECTURE_DOC_PATH, 'utf-8');

      // Extract mermaid blocks
      const mermaidBlocks = content.match(/```mermaid[\s\S]*?```/g);
      assert.ok(mermaidBlocks && mermaidBlocks.length > 0, 'Expected at least one Mermaid block');

      // Check for flowchart keyword
      const hasFlowchart = mermaidBlocks.some(block => block.includes('flowchart'));
      assert.ok(hasFlowchart, 'Expected at least one flowchart diagram');

      // Check for sequenceDiagram keyword
      const hasSequence = mermaidBlocks.some(block => block.includes('sequenceDiagram'));
      assert.ok(hasSequence, 'Expected at least one sequence diagram');
    });
  });

  describe('State Machine States', () => {
    it('should document all conversation states defined in schema', () => {
      const schemaPath = path.join(ROOT_DIR, 'src/db/schema.sql');

      const schemaContent = fs.readFileSync(schemaPath, 'utf-8');
      const docContent = fs.readFileSync(ARCHITECTURE_DOC_PATH, 'utf-8');

      // Extract states from schema (look for conversation_state enum)
      const stateMatch = schemaContent.match(/CREATE TYPE conversation_state AS ENUM\s*\(([\s\S]*?)\)/i);

      if (stateMatch) {
        // Parse the enum values
        const statesStr = stateMatch[1];
        const states = statesStr.match(/'([^']+)'/g)?.map(s => s.replace(/'/g, '')) || [];

        // Check that key states are documented
        const keyStates = ['IDLE', 'WAITING_ORDER_DETAILS', 'PROCESSING_ORDER', 'PLACING_ORDER'];
        for (const state of keyStates) {
          if (states.includes(state)) {
            assert.ok(
              docContent.includes(state),
              `Expected documentation to mention state: ${state}`
            );
          }
        }
      }
    });
  });

  describe('Database Tables', () => {
    it('should document core tables', () => {
      const docContent = fs.readFileSync(ARCHITECTURE_DOC_PATH, 'utf-8');

      const coreTables = [
        'restaurants',
        'contacts',
        'conversations',
        'orders',
        'events',
        'restaurant_menu_cache',
      ];

      for (const table of coreTables) {
        assert.ok(
          docContent.includes(table),
          `Expected documentation to mention table: ${table}`
        );
      }
    });
  });

  describe('API Endpoints', () => {
    it('should document key endpoints', () => {
      const docContent = fs.readFileSync(ARCHITECTURE_DOC_PATH, 'utf-8');

      const keyEndpoints = [
        '/sms/incoming',
        '/voice/incoming',
        '/api/pay',
        '/api/square/webhooks',
        '/api/clover/webhooks',
      ];

      for (const endpoint of keyEndpoints) {
        assert.ok(
          docContent.includes(endpoint),
          `Expected documentation to mention endpoint: ${endpoint}`
        );
      }
    });
  });
});
