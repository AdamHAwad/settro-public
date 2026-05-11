import { describe, it } from 'node:test';
import assert from 'node:assert';
import { findUnresolvedTemplateTokens, renderTemplate } from '../../src/lib/template-renderer.js';

describe('template renderer', () => {
  it('replaces variables and escapes HTML', () => {
    const html = renderTemplate('<h1>{{TITLE}}</h1>', { TITLE: '<Hello>' });
    assert.equal(html, '<h1>&lt;Hello&gt;</h1>');
  });

  it('resolves conditional blocks when value is truthy', () => {
    const html = renderTemplate('{{#if MENU_URL}}<a href="{{MENU_URL}}">MENU</a>{{/if}}', {
      MENU_URL: 'https://example.com/menu',
    });
    assert.equal(html, '<a href="https://example.com/menu">MENU</a>');
  });

  it('removes conditional blocks when value is missing', () => {
    const html = renderTemplate('{{#if MENU_URL}}menu{{/if}}', {});
    assert.equal(html, '');
  });

  it('detects unresolved tokens in rendered output', () => {
    const unresolved = findUnresolvedTemplateTokens('ok {{UNKNOWN}} {{#if TEST}}');
    assert.deepEqual(unresolved, ['{{UNKNOWN}}', '{{#if TEST}}']);
  });
});
