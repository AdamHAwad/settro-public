import { describe, it } from 'node:test';
import assert from 'node:assert';
import fs from 'node:fs/promises';
import { buildPreserveTerms } from '../../src/services/customer-messaging.js';

describe('customer messaging preserve terms', () => {
  it('collects restaurant/contact names, cart items, modifiers, and quoted terms', () => {
    const order = {
      restaurant_name: 'Riverside Diner',
      contact_name: 'Jordan Lee',
      cart_summary: {
        items: [
          { name: 'Crispy Chicken Plate', modifiers: ['No Onions', 'Extra Sauce'] },
          { name: 'Seasonal Wrap', modifiers: [] },
        ],
      },
    };

    const message = 'Would you like to reorder "Crispy Chicken Plate, Seasonal Wrap" for pickup?';
    const terms = buildPreserveTerms(order, message);

    assert.ok(terms.includes('Riverside Diner'));
    assert.ok(terms.includes('Jordan Lee'));
    assert.ok(terms.includes('Crispy Chicken Plate'));
    assert.ok(terms.includes('Seasonal Wrap'));
    assert.ok(terms.includes('No Onions'));
    assert.ok(terms.includes('Extra Sauce'));
    assert.ok(terms.includes('Crispy Chicken Plate, Seasonal Wrap'));
  });

  it('parses cart_summary when it is stored as JSON text', () => {
    const order = {
      restaurant_name: 'Riverside Diner',
      cart_summary: JSON.stringify({
        items: [{ name: 'Turkey Slider', modifiers: ['No Mayo'] }],
      }),
    };

    const terms = buildPreserveTerms(order, 'Here is your order');
    assert.ok(terms.includes('Turkey Slider'));
    assert.ok(terms.includes('No Mayo'));
  });

  it('deduplicates terms case-insensitively', () => {
    const order = {
      restaurant_name: 'Riverside Diner',
      cart_summary: {
        items: [
          { name: 'Crispy Chicken Plate', modifiers: ['No Onions'] },
          { name: 'crispy chicken plate', modifiers: ['no onions'] },
        ],
      },
    };

    const terms = buildPreserveTerms(order, '"Crispy Chicken Plate"');
    const lower = terms.map((term) => term.toLowerCase());
    const uniqueLowerCount = new Set(lower).size;

    assert.strictEqual(uniqueLowerCount, lower.length);
  });

  it('does not fail closed on demo cart-ready sends just because the restaurant lacks a Twilio sender', async () => {
    const [messagingSource, repositorySource] = await Promise.all([
      fs.readFile('src/services/customer-messaging.js', 'utf8'),
      fs.readFile('src/services/order-orchestrator/repository.js', 'utf8'),
    ]);

    assert.match(
      repositorySource,
      /conv\.is_demo\s+as\s+conversation_is_demo/,
      'the order context needs the conversation demo flag so downstream messaging can make the right delivery decision'
    );

    assert.match(
      messagingSource,
      /missingSmsSender[\s\S]*(conversation_is_demo|isDemoConversation)/,
      'demo cart-ready notifications should not be blocked by the generic missing-SMS-sender guard'
    );
  });
});
