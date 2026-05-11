/**
 * Execution Tool: classify_message_intent
 *
 * Uses AI to classify inbound SMS intent as ORDER, GREETING, or NONE.
 *
 * Input (JSON via stdin):
 *   - message: string (the inbound SMS text)
 *
 * Output (JSON to stdout):
 *   - intent: "ORDER" | "GREETING" | "NONE"
 *   - confidence: number (0-1)
 *   - error?: string
 *
 * Exit codes:
 *   0 = success
 *   1 = error or invalid AI response
 */

async function main() {
  let input = '';
  for await (const chunk of process.stdin) {
    input += chunk;
  }

  try {
    const { message } = JSON.parse(input);

    if (!message) {
      console.log(JSON.stringify({ intent: 'NONE', confidence: 0, error: 'Missing message' }));
      process.exit(1);
    }

    const apiKey = process.env.OPENROUTER_API_KEY;
    const model = process.env.OPENROUTER_MODEL || 'anthropic/claude-3-haiku';

    if (!apiKey) {
      console.log(JSON.stringify({ intent: 'NONE', confidence: 0, error: 'OPENROUTER_API_KEY not configured' }));
      process.exit(1);
    }

    const systemPrompt = `You are a message classifier for a restaurant ordering system. Classify the customer's message into exactly one of these categories:

- ORDER: The customer wants to place an order, asks about ordering, mentions food items, or asks about the menu
- GREETING: The customer is saying hello, hi, hey, good morning, etc. without clearly indicating ordering intent
- NONE: The message doesn't fit the above categories (questions about hours, location, complaints, etc.)

Respond ONLY with valid JSON in this exact format:
{"intent": "ORDER" | "GREETING" | "NONE", "confidence": 0.0-1.0}

Do not include any other text.`;

    const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
        'HTTP-Referer': process.env.BASE_URL || 'http://localhost:3000',
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: `Classify this message: "${message}"` },
        ],
        temperature: 0.1,
        max_tokens: 50,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.log(JSON.stringify({ intent: 'NONE', confidence: 0, error: `API error: ${errorText}` }));
      process.exit(1);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content?.trim();

    if (!content) {
      console.log(JSON.stringify({ intent: 'NONE', confidence: 0, error: 'Empty AI response' }));
      process.exit(1);
    }

    // Parse the JSON response
    let result;
    try {
      result = JSON.parse(content);
    } catch {
      // Try to extract JSON from the response
      const jsonMatch = content.match(/\{[^}]+\}/);
      if (jsonMatch) {
        result = JSON.parse(jsonMatch[0]);
      } else {
        console.log(JSON.stringify({ intent: 'NONE', confidence: 0, error: 'Invalid AI response format' }));
        process.exit(1);
      }
    }

    // Validate the result
    const validIntents = ['ORDER', 'GREETING', 'NONE'];
    if (!validIntents.includes(result.intent)) {
      console.log(JSON.stringify({ intent: 'NONE', confidence: 0, error: `Invalid intent: ${result.intent}` }));
      process.exit(1);
    }

    console.log(JSON.stringify({
      intent: result.intent,
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
    }));

    process.exit(0);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ intent: 'NONE', confidence: 0, error: error.message }));
    process.exit(1);
  }
}

main();
