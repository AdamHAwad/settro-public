/**
 * Execution Tool: extract_full_name
 *
 * Uses AI to extract a full name from a message.
 *
 * Input (JSON via stdin):
 *   - message: string (the inbound SMS text)
 *
 * Output (JSON to stdout):
 *   - extracted: boolean (true if name was extracted)
 *   - name: string | null (the extracted name)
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
      console.log(JSON.stringify({ extracted: false, name: null, confidence: 0, error: 'Missing message' }));
      process.exit(1);
    }

    const apiKey = process.env.OPENROUTER_API_KEY;
    const model = process.env.OPENROUTER_MODEL || 'anthropic/claude-3-haiku';

    if (!apiKey) {
      console.log(JSON.stringify({ extracted: false, name: null, confidence: 0, error: 'OPENROUTER_API_KEY not configured' }));
      process.exit(1);
    }

    const systemPrompt = `You are a name extractor for a restaurant ordering system. The customer was asked for their full name after placing an order.

Extract the full name from their message if present. The name should be a person's name (first name, or first and last name).

Respond ONLY with valid JSON in this exact format:
{"extracted": true | false, "name": "Full Name" | null, "confidence": 0.0-1.0}

Examples:
- "John Smith" -> {"extracted": true, "name": "John Smith", "confidence": 0.95}
- "My name is Sarah" -> {"extracted": true, "name": "Sarah", "confidence": 0.9}
- "It's under Mike Johnson" -> {"extracted": true, "name": "Mike Johnson", "confidence": 0.9}
- "Thanks!" -> {"extracted": false, "name": null, "confidence": 0.1}
- "What time?" -> {"extracted": false, "name": null, "confidence": 0.05}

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
          { role: 'user', content: `Extract the name from this message: "${message}"` },
        ],
        temperature: 0.1,
        max_tokens: 100,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.log(JSON.stringify({ extracted: false, name: null, confidence: 0, error: `API error: ${errorText}` }));
      process.exit(1);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content?.trim();

    if (!content) {
      console.log(JSON.stringify({ extracted: false, name: null, confidence: 0, error: 'Empty AI response' }));
      process.exit(1);
    }

    // Parse the JSON response
    let result;
    try {
      result = JSON.parse(content);
    } catch {
      const jsonMatch = content.match(/\{[^}]+\}/);
      if (jsonMatch) {
        result = JSON.parse(jsonMatch[0]);
      } else {
        console.log(JSON.stringify({ extracted: false, name: null, confidence: 0, error: 'Invalid AI response format' }));
        process.exit(1);
      }
    }

    console.log(JSON.stringify({
      extracted: Boolean(result.extracted),
      name: result.name || null,
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
    }));

    process.exit(0);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ extracted: false, name: null, confidence: 0, error: error.message }));
    process.exit(1);
  }
}

main();
