/**
 * Execution Tool: classify_yes_no
 *
 * Uses AI to classify a message as YES, NO, or UNCLEAR.
 *
 * Input (JSON via stdin):
 *   - message: string (the inbound SMS text)
 *   - context: string (optional, context about what the question was)
 *
 * Output (JSON to stdout):
 *   - classification: "YES" | "NO" | "UNCLEAR"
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
    const { message, context } = JSON.parse(input);

    if (!message) {
      console.log(JSON.stringify({ classification: 'UNCLEAR', confidence: 0, error: 'Missing message' }));
      process.exit(1);
    }

    const apiKey = process.env.OPENROUTER_API_KEY;
    const model = process.env.OPENROUTER_MODEL || 'anthropic/claude-3-haiku';

    if (!apiKey) {
      console.log(JSON.stringify({ classification: 'UNCLEAR', confidence: 0, error: 'OPENROUTER_API_KEY not configured' }));
      process.exit(1);
    }

    const contextInfo = context ? `\nContext: ${context}` : '';

    const systemPrompt = `You are a yes/no classifier for a restaurant ordering system. The customer was asked a yes/no question and this is their response.${contextInfo}

Classify their response as:
- YES: The customer is affirming, agreeing, or saying yes (includes "yeah", "sure", "ok", "yep", "definitely", "please", etc.)
- NO: The customer is declining, disagreeing, or saying no (includes "nope", "not now", "no thanks", "nah", etc.)
- UNCLEAR: The response doesn't clearly indicate yes or no, or is off-topic

Respond ONLY with valid JSON in this exact format:
{"classification": "YES" | "NO" | "UNCLEAR", "confidence": 0.0-1.0}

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
          { role: 'user', content: `Classify this response: "${message}"` },
        ],
        temperature: 0.1,
        max_tokens: 50,
      }),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.log(JSON.stringify({ classification: 'UNCLEAR', confidence: 0, error: `API error: ${errorText}` }));
      process.exit(1);
    }

    const data = await response.json();
    const content = data.choices?.[0]?.message?.content?.trim();

    if (!content) {
      console.log(JSON.stringify({ classification: 'UNCLEAR', confidence: 0, error: 'Empty AI response' }));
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
        console.log(JSON.stringify({ classification: 'UNCLEAR', confidence: 0, error: 'Invalid AI response format' }));
        process.exit(1);
      }
    }

    // Validate the result
    const validClassifications = ['YES', 'NO', 'UNCLEAR'];
    if (!validClassifications.includes(result.classification)) {
      console.log(JSON.stringify({ classification: 'UNCLEAR', confidence: 0, error: `Invalid classification: ${result.classification}` }));
      process.exit(1);
    }

    console.log(JSON.stringify({
      classification: result.classification,
      confidence: typeof result.confidence === 'number' ? result.confidence : 0.5,
    }));

    process.exit(0);
  } catch (error) {
    console.error(`Error: ${error.message}`);
    console.log(JSON.stringify({ classification: 'UNCLEAR', confidence: 0, error: error.message }));
    process.exit(1);
  }
}

main();
