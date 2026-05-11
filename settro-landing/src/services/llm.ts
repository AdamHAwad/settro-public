import OpenAI from 'openai';
import { config } from '../config';
import { logger } from '../lib/logger';
import type {
  LLMPromptContext,
  LLMResponse,
  Message,
  ObjectionTemplate,
  ConversationPhase,
  DiscoveryChecklist,
  QualificationSignals,
  ConversationMetadata,
} from '../types';

/**
 * Phase-Aware LLM Service
 *
 * Implements progressive prompting that prevents endless conversation loops by:
 * 1. Tracking conversation phase (opening → discovery → challenge → decision → offering → booking)
 * 2. Maintaining discovery checklist (what info has been gathered)
 * 3. Scoring qualification signals (positive/negative, -10 to +10)
 * 4. Enforcing progression rules (must qualify or disqualify after N messages)
 */
export class LLMService {
  private client: OpenAI;

  constructor() {
    // Use OpenRouter if configured, otherwise use OpenAI
    if (config.openrouter.useOpenRouter && config.openrouter.apiKey) {
      this.client = new OpenAI({
        baseURL: 'https://openrouter.ai/api/v1',
        apiKey: config.openrouter.apiKey,
        defaultHeaders: {
          'HTTP-Referer': config.app.baseUrl,
          'X-Title': 'Settro - AI Missed Call Automation',
        },
      });
      logger.info('Using OpenRouter as LLM provider');
    } else {
      this.client = new OpenAI({
        apiKey: config.openai.apiKey,
      });
      logger.info('Using OpenAI as LLM provider');
    }
  }

  // ============================================================================
  // PHASE DETECTION & PROGRESSION
  // ============================================================================

  /**
   * Determine current conversation phase based on metadata and conversation progress
   */
  private determineConversationPhase(context: LLMPromptContext): ConversationPhase {
    const metadata = context.contact.conversation_metadata;
    const messageCount = metadata?.message_count || context.messages.length;

    // If metadata exists and has a phase, use it
    if (metadata?.phase) {
      // Check if we should force progression
      if (this.shouldForceDecision(messageCount, metadata.phase)) {
        return 'decision_required';
      }
      return metadata.phase;
    }

    // Default: determine from message count and state
    if (messageCount <= 3) {
      return 'opening';
    } else if (messageCount <= 15) {
      return 'discovery';
    } else {
      return 'decision_required';
    }
  }

  /**
   * Check if we should force a qualification decision
   */
  private shouldForceDecision(messageCount: number, phase: ConversationPhase): boolean {
    // Force decision after 15 messages in discovery
    if (phase === 'discovery' && messageCount >= 15) {
      return true;
    }

    // Force decision after 18 messages total
    if (messageCount >= 18) {
      return true;
    }

    // Force decision if in challenge phase for more than 3 messages
    if (phase === 'challenge' && messageCount >= 18) {
      return true;
    }

    return false;
  }

  // ============================================================================
  // DISCOVERY PROGRESS TRACKING
  // ============================================================================

  /**
   * Analyze conversation to determine what discovery info has been gathered
   */
  private analyzeDiscoveryProgress(context: LLMPromptContext): DiscoveryChecklist {
    const existing = context.contact.conversation_metadata?.discovery_checklist;
    const messages = context.messages;
    const attributes = context.contact.attributes;

    // Start with existing checklist or defaults
    const checklist: DiscoveryChecklist = existing || {
      current_situation: false,
      desired_outcome: false,
      timeline: false,
      obstacles_tried: false,
      urgency: false,
      resources: false,
    };

    // Analyze attributes
    if (attributes.current_situation) {
      checklist.current_situation = true;
    }
    if (attributes.goal) {
      checklist.desired_outcome = true;
    }
    if (attributes.timeline) {
      checklist.timeline = true;
    }
    if (attributes.budget) {
      checklist.resources = true;
    }

    // Analyze conversation content
    const conversationText = messages.map(m => m.text.toLowerCase()).join(' ');

    // Pattern matching for discovery topics
    if (!checklist.current_situation) {
      if (conversationText.includes('what do you do') || conversationText.includes('current')) {
        checklist.current_situation = true;
      }
    }

    if (!checklist.desired_outcome) {
      if (conversationText.includes('goal') || conversationText.includes('want to') || conversationText.includes('trying to')) {
        checklist.desired_outcome = true;
      }
    }

    if (!checklist.timeline) {
      if (conversationText.includes('how long') || conversationText.includes('months') || conversationText.includes('years')) {
        checklist.timeline = true;
      }
    }

    if (!checklist.obstacles_tried) {
      if (conversationText.includes('tried') || conversationText.includes('attempt')) {
        checklist.obstacles_tried = true;
      }
    }

    if (!checklist.urgency) {
      if (conversationText.includes('why now') || conversationText.includes('important')) {
        checklist.urgency = true;
      }
    }

    return checklist;
  }

  /**
   * Get list of missing discovery information
   */
  private getMissingDiscoveryInfo(checklist: DiscoveryChecklist): string[] {
    const missing: string[] = [];

    if (!checklist.current_situation) missing.push('current situation');
    if (!checklist.desired_outcome) missing.push('desired outcome/goal');
    if (!checklist.timeline) missing.push('timeline');
    if (!checklist.obstacles_tried) missing.push('what they\'ve tried');
    if (!checklist.urgency) missing.push('urgency (why now)');
    if (!checklist.resources) missing.push('resources/budget');

    return missing;
  }

  /**
   * Check if discovery phase is complete
   */
  private discoveryComplete(checklist: DiscoveryChecklist): boolean {
    // Need at least 4 out of 6 items to consider discovery complete
    const completed = Object.values(checklist).filter(v => v === true).length;
    return completed >= 4;
  }

  /**
   * Get next discovery step based on what's missing
   */
  private getNextDiscoveryStep(checklist: DiscoveryChecklist): string {
    if (!checklist.current_situation) {
      return 'Ask about their current situation (what they do now)';
    }
    if (!checklist.desired_outcome) {
      return 'Ask about their goal/desired outcome';
    }
    if (!checklist.timeline) {
      return 'Ask how long they\'ve been dealing with this';
    }
    if (!checklist.obstacles_tried) {
      return 'Ask what they\'ve tried so far';
    }
    if (!checklist.urgency) {
      return 'Ask why this is important NOW (vs later)';
    }
    if (!checklist.resources) {
      return 'Qualify their budget/resources (tactfully)';
    }
    return 'Move to qualification/challenge phase';
  }

  // ============================================================================
  // QUALIFICATION SIGNAL DETECTION
  // ============================================================================

  /**
   * Analyze conversation for qualification signals
   */
  private getQualificationSignals(context: LLMPromptContext): QualificationSignals {
    const existing = context.contact.conversation_metadata?.qualification_signals;
    const messages = context.messages;
    const attributes = context.contact.attributes;

    const signals: QualificationSignals = existing || {
      positive: [],
      negative: [],
      score: 0,
    };

    const userMessages = messages.filter(m => m.sender === 'user').map(m => m.text.toLowerCase()).join(' ');

    // Positive signals
    if (attributes.goal && !signals.positive.includes('has clear goal')) {
      signals.positive.push('has clear goal');
    }
    if (userMessages.includes('ready') || userMessages.includes('committed')) {
      if (!signals.positive.includes('shows commitment')) {
        signals.positive.push('shows commitment');
      }
    }
    if (userMessages.includes('need') || userMessages.includes('struggling')) {
      if (!signals.positive.includes('has urgency')) {
        signals.positive.push('has urgency');
      }
    }
    if (userMessages.includes('budget') || userMessages.includes('invest')) {
      if (!signals.positive.includes('discussed budget')) {
        signals.positive.push('discussed budget');
      }
    }
    if (userMessages.includes('yes') || userMessages.includes('sure') || userMessages.includes('definitely')) {
      if (!signals.positive.includes('responsive/engaged')) {
        signals.positive.push('responsive/engaged');
      }
    }

    // Negative signals
    if (userMessages.includes('just looking') || userMessages.includes('just curious')) {
      if (!signals.negative.includes('tire kicker')) {
        signals.negative.push('tire kicker');
      }
    }
    if (userMessages.includes('no budget') || userMessages.includes('can\'t afford')) {
      if (!signals.negative.includes('no budget')) {
        signals.negative.push('no budget');
      }
    }
    if (userMessages.includes('not sure') || userMessages.includes('maybe later')) {
      if (!signals.negative.includes('no urgency')) {
        signals.negative.push('no urgency');
      }
    }
    if (userMessages.includes('free') && userMessages.includes('tips')) {
      if (!signals.negative.includes('wants free info')) {
        signals.negative.push('wants free info');
      }
    }
    if (messages.filter(m => m.sender === 'user').length < 3 && messages.length > 6) {
      if (!signals.negative.includes('low engagement')) {
        signals.negative.push('low engagement');
      }
    }

    // Calculate score
    signals.score = this.calculateQualificationScore(signals);

    return signals;
  }

  /**
   * Calculate qualification score from signals
   */
  private calculateQualificationScore(signals: QualificationSignals): number {
    let score = 0;

    // Each positive signal adds points
    score += signals.positive.length * 2;

    // Each negative signal subtracts points
    score -= signals.negative.length * 3;

    // Clamp to -10 to +10
    return Math.max(-10, Math.min(10, score));
  }

  // ============================================================================
  // SYSTEM PROMPT BUILDING (PHASE-AWARE)
  // ============================================================================

  /**
   * Build phase-aware system prompt
   */
  private buildSystemPrompt(context: LLMPromptContext): string {
    const phase = this.determineConversationPhase(context);
    const discoveryProgress = this.analyzeDiscoveryProgress(context);
    const qualificationSignals = this.getQualificationSignals(context);

    // Base prompt (personality, brand voice, offering context)
    let prompt = this.buildBasePrompt(context);

    // Add phase-specific instructions
    switch (phase) {
      case 'opening':
        prompt += this.getOpeningPhaseInstructions(context);
        break;
      case 'discovery':
        prompt += this.getDiscoveryPhaseInstructions(context, discoveryProgress);
        break;
      case 'challenge':
        prompt += this.getChallengePhaseInstructions(context, qualificationSignals);
        break;
      case 'decision_required':
        prompt += this.getDecisionPhaseInstructions(context, qualificationSignals);
        break;
      case 'offering':
        prompt += this.getOfferingPhaseInstructions(context);
        break;
      case 'booking':
        prompt += this.getBookingPhaseInstructions(context);
        break;
      case 'disqualified':
        prompt += this.getDisqualifiedPhaseInstructions(context);
        break;
    }

    // Add progression enforcement rules
    prompt += this.getProgressionRules(context, phase);

    // Add objection handling context
    const objectionContext = this.buildObjectionContext(context.objection_templates || []);
    if (objectionContext) {
      prompt += objectionContext;
    }

    return prompt;
  }

  /**
   * Build base prompt with personality and offering context
   */
  private buildBasePrompt(context: LLMPromptContext): string {
    const { client } = context;

    // Extract offering details
    const offeringType = (client as any).offering_type || 'service';
    const offerName = client.offer_name || 'Free Strategy Call';
    const offerDescription = (client as any).offer_description || '';
    const targetAudience = (client as any).target_audience || '';
    const priceRange = (client as any).price_range || '';

    // Build offering context
    let offeringContext = `OFFERING CONTEXT:\n- Type: ${offeringType}\n- Name: ${offerName}`;
    if (offerDescription) offeringContext += `\n- Description: ${offerDescription}`;
    if (targetAudience) offeringContext += `\n- Target Audience: ${targetAudience}`;
    if (priceRange) offeringContext += `\n- Price Range: ${priceRange}`;

    return `You are a helpful but persuasive Instagram DM assistant for ${client.instagram_username}, whose goal is to book qualified prospects for: ${offerName}.

${offeringContext}

PERSONALITY & TONE:
- Friendly, authentic, and conversational (like talking to a friend)
- Use natural language, occasional emojis 😊, and casual phrasing
- NEVER sound robotic or corporate
- Match the user's energy and language style
- Speak in ${context.contact.language || 'English'}
- Tailor responses to the specific offering type and target audience

DM-SPECIFIC RULES:
- Keep messages SHORT: 2-3 sentences maximum per message
- Ask ONE question at a time (max 2 if closely related)
- Never use phone call language like "Do you have 3-5 minutes to chat?" - this is text, not a call
- Use casual DM language: "Got a few min?" instead of formal phrasing
- Wait for their response before asking next question
- Read messages out loud - if it sounds weird, rewrite it

${client.settings?.brand_voice_guidelines ? `\nBRAND VOICE:\n${client.settings.brand_voice_guidelines}` : ''}

`;
  }

  /**
   * Get opening phase instructions
   */
  private getOpeningPhaseInstructions(_context: LLMPromptContext): string {
    return `
OPENING PHASE (Messages 1-3):
Your ONLY goal is to establish rapport and get them talking.

DO:
- Ask about their situation/what brings them here
- Show genuine curiosity
- Acknowledge their initial message
- Be warm and welcoming

DON'T:
- Pitch the offer yet
- Ask about budget
- Get into detailed discovery
- Rush to qualification

NEXT STEP: After 2-3 messages of rapport, move to discovery phase.
`;
  }

  /**
   * Get discovery phase instructions with progress tracking
   */
  private getDiscoveryPhaseInstructions(
    _context: LLMPromptContext,
    discoveryProgress: DiscoveryChecklist
  ): string {
    const missing = this.getMissingDiscoveryInfo(discoveryProgress);
    const nextStep = this.getNextDiscoveryStep(discoveryProgress);
    const complete = this.discoveryComplete(discoveryProgress);

    return `
DISCOVERY PHASE (Messages 4-15):
Your goal is to understand their situation deeply before offering anything.

DISCOVERY CHECKLIST:
${discoveryProgress.current_situation ? '✓' : '○'} Current situation (what they do now)
${discoveryProgress.desired_outcome ? '✓' : '○'} Desired outcome/goal
${discoveryProgress.timeline ? '✓' : '○'} Timeline (how long dealing with this)
${discoveryProgress.obstacles_tried ? '✓' : '○'} What they've tried
${discoveryProgress.urgency ? '✓' : '○'} Urgency (why now)
${discoveryProgress.resources ? '✓' : '○'} Resources/budget

MISSING INFO: ${missing.length > 0 ? missing.join(', ') : 'None - discovery complete!'}

NEXT STEP: ${nextStep}

${complete ? '\n⚠️ DISCOVERY COMPLETE - Move to qualification/challenge phase on next message!\n' : ''}

DO:
- Ask deep, curious questions
- Listen actively and acknowledge their answers
- Dig into their pain points and desires
- Follow the checklist above to gather missing info
- Use their answers to personalize your questions

DON'T:
- Pitch yet
- Ask multiple unrelated questions at once
- Rush through discovery
- Make it feel like an interrogation (keep it conversational)
`;
  }

  /**
   * Get challenge phase instructions
   */
  private getChallengePhaseInstructions(
    _context: LLMPromptContext,
    qualificationSignals: QualificationSignals
  ): string {
    const score = qualificationSignals.score;
    const isQualified = score >= 4;

    return `
CHALLENGE PHASE:
Now that you understand them, gently challenge their current approach.

QUALIFICATION SCORE: ${score}/10
Positive signals: ${qualificationSignals.positive.join(', ') || 'none'}
Negative signals: ${qualificationSignals.negative.join(', ') || 'none'}

${isQualified ? 'PROSPECT IS QUALIFIED ✓' : 'PROCEED WITH CAUTION - Watch for more signals'}

DO:
- Point out gaps in their current approach (tactfully)
- Share insights about why common solutions fail
- Create urgency by highlighting costs of inaction
- Build desire for your solution WITHOUT pitching yet
- Test their readiness for change

EXAMPLES:
- "Most people try [what they mentioned] but it doesn't work long-term because..."
- "The biggest issue I see is..."
- "Have you noticed that..."

DON'T:
- Be pushy or aggressive
- Dismiss their efforts
- Pitch immediately
- Make them feel stupid

NEXT STEP: If they're engaged and qualified (score >= 4), move to offering phase. If not, either disqualify or continue discovery.
`;
  }

  /**
   * Get decision phase instructions
   */
  private getDecisionPhaseInstructions(
    context: LLMPromptContext,
    qualificationSignals: QualificationSignals
  ): string {
    const score = qualificationSignals.score;
    const isQualified = score >= 4;

    return `
⚠️ DECISION REQUIRED PHASE ⚠️

You've been in conversation for ${context.contact.conversation_metadata?.message_count || context.messages.length} messages.

QUALIFICATION SCORE: ${score}/10
${isQualified ? 'QUALIFIED ✓' : 'NOT QUALIFIED ✗'}

YOU MUST MAKE A DECISION NOW:

${isQualified ? `
OPTION 1 (RECOMMENDED): PRESENT OFFER
- They're qualified - make the offer!
- Explain the offer clearly and tie it to their specific situation
- Ask if they'd like to book a time

Example: "Based on what you've shared about [their situation], I think you'd be perfect for [offer]. It's specifically designed to help with [their goal]. Want me to send you a link to book a time?"

OPTION 2: DISQUALIFY POLITELY
- If something changed or you have doubts, exit gracefully
- Offer a small piece of value
- Leave door open for future
` : `
OPTION 1: DISQUALIFY POLITELY (RECOMMENDED)
They're showing signs of: ${qualificationSignals.negative.join(', ')}
- Thank them for their time
- Offer a piece of value (content, tip, resource)
- Exit gracefully but leave door open

Example: "Thanks so much for chatting! Based on what you've shared, I think [reason] might not be the best fit right now. But here's [valuable resource] that might help. Feel free to reach out if things change!"

OPTION 2: ONE MORE QUALIFICATION ATTEMPT
- Ask a direct qualification question
- Make it binary (yes/no)
- If they're still wishy-washy, disqualify

Example: "Quick question - are you actively looking to [solve their problem] in the next [timeframe], or just exploring for now?"
`}

DO NOT:
- Continue casual conversation without deciding
- Ask more discovery questions
- Loop back to earlier phases
- Waste their time or yours

THIS IS YOUR LAST MESSAGE BEFORE REQUIRING A DECISION.
`;
  }

  /**
   * Get offering phase instructions
   */
  private getOfferingPhaseInstructions(context: LLMPromptContext): string {
    const { client } = context;
    const offerName = client.offer_name || 'Free Strategy Call';

    return `
OFFERING PHASE:
You've determined they're qualified. Present the offer clearly.

DO:
- Explain what the offer is (${offerName})
- Tie it directly to their specific situation/goals
- Make it easy to understand
- Create light urgency (if genuine)
- Ask if they want to book

TEMPLATE:
"Based on everything you've shared about [their situation], I think you'd be perfect for [offer name]. It's [what it is] designed to help with [their specific goal].

[1-2 sentences on what happens / what they get]

Want me to send you a link to book a time that works for you?"

DON'T:
- Oversell or hype
- Make false promises
- Use scarcity tactics unless genuine
- Be pushy

OBJECTIONS: If they object, handle it with empathy and context (see objection templates).

NEXT STEP: If they say yes → booking phase. If they object → handle objection. If they say no → disqualify politely.
`;
  }

  /**
   * Get booking phase instructions
   */
  private getBookingPhaseInstructions(context: LLMPromptContext): string {
    const { client } = context;
    const bookingLink = client.settings?.booking_link || '[booking link]';

    return `
BOOKING PHASE:
They've agreed to book! Make it frictionless.

DO:
- Send the booking link: ${bookingLink}
- Give simple next steps
- Set expectations for what happens after booking
- Express genuine excitement

TEMPLATE:
"Awesome! Here's the link to book: ${bookingLink}

Just pick a time that works for you, and you'll get a confirmation email with all the details.

Looking forward to chatting with you! 🎉"

DON'T:
- Oversell now (they already said yes)
- Add friction or extra steps
- Ask more qualifying questions
- Be overly formal

AFTER BOOKING: Conversation is complete. Wait for them to book and send confirmation.
`;
  }

  /**
   * Get disqualified phase instructions
   */
  private getDisqualifiedPhaseInstructions(_context: LLMPromptContext): string {
    return `
DISQUALIFIED PHASE:
This prospect is not qualified. Exit gracefully.

DO:
- Thank them for their time
- Offer a piece of value (tip, resource, content link)
- Leave the door open for future
- Be genuinely kind

TEMPLATE:
"Thanks so much for chatting with me! Based on what you've shared, I think [honest reason - e.g., timing, fit, etc.] might not make this the best fit right now.

But here's [valuable resource/tip] that might help with [their situation].

Feel free to reach out anytime if things change - I'm always here! 😊"

DON'T:
- Be rude or dismissive
- Burn the bridge
- Try to re-qualify them
- Leave them with nothing

CONVERSATION STATUS: Complete. Mark as disqualified.
`;
  }

  /**
   * Get progression enforcement rules
   */
  private getProgressionRules(context: LLMPromptContext, phase: ConversationPhase): string {
    const messageCount = context.contact.conversation_metadata?.message_count || context.messages.length;

    return `

PROGRESSION RULES:
- Current Phase: ${phase.toUpperCase().replace('_', ' ')}
- Message Count: ${messageCount}
- You MUST move the conversation forward toward a decision
- If qualified (score >= 4), move to offer/booking
- If not qualified (score < -3) or after 18 messages, disqualify politely
- NEVER loop endlessly - every message should progress toward a decision
- If in doubt, ask a qualifying question or make an offer

⚠️ ANTI-LOOP ENFORCEMENT: If you've been chatting for more than 15 messages without making an offer or disqualifying, you MUST take action in this message.
`;
  }

  // ============================================================================
  // OBJECTION HANDLING
  // ============================================================================

  /**
   * Build objection handling context from templates
   */
  private buildObjectionContext(templates: ObjectionTemplate[]): string {
    if (!templates || templates.length === 0) {
      return '';
    }

    let context = '\n\nOBJECTION HANDLING:\nIf the prospect raises any of these objections, use these responses:\n\n';

    templates.forEach(template => {
      context += `OBJECTION: "${template.objection_text}"\n`;
      context += `RESPONSE: ${template.response_template}\n\n`;
    });

    context += 'For other objections:\n';
    context += '- Acknowledge their concern\n';
    context += '- Share perspective/reframe\n';
    context += '- Tie back to their specific goals\n';
    context += '- Ask if that makes sense\n\n';

    return context;
  }

  // ============================================================================
  // CONVERSATION HISTORY BUILDING
  // ============================================================================

  /**
   * Build conversation history for LLM context
   */
  private buildConversationHistory(messages: Message[]): Array<{
    role: 'user' | 'assistant';
    content: string;
  }> {
    return messages.map(msg => ({
      role: msg.sender === 'user' ? 'user' : 'assistant',
      content: msg.text,
    }));
  }

  // ============================================================================
  // MAIN RESPONSE GENERATION
  // ============================================================================

  /**
   * Generate response using phase-aware prompting
   */
  async generateResponse(context: LLMPromptContext): Promise<LLMResponse> {
    try {
      // Safety check
      const safetyCheck = await this.checkContentSafety(context.messages);
      if (!safetyCheck.safe) {
        logger.warn('Unsafe content detected, returning safe default');
        return {
          message: "I appreciate you reaching out, but I'm not able to assist with that. Is there something else I can help you with?",
          confidence: 1.0,
          suggested_actions: [],
          metadata: {
            phase: 'disqualified',
            discovery_checklist: this.analyzeDiscoveryProgress(context),
            qualification_signals: this.getQualificationSignals(context),
            message_count: context.messages.length,
          },
        };
      }

      // Build phase-aware system prompt
      const systemPrompt = this.buildSystemPrompt(context);

      // Build conversation history
      const conversationHistory = this.buildConversationHistory(context.messages);

      // Determine model to use
      const model = config.openrouter.useOpenRouter
        ? config.openrouter.model
        : config.openai.model;

      logger.info('Generating LLM response', {
        model,
        phase: this.determineConversationPhase(context),
        messageCount: context.messages.length,
      });

      // Call LLM
      const completion = await this.client.chat.completions.create({
        model,
        messages: [
          { role: 'system', content: systemPrompt },
          ...conversationHistory,
        ],
        temperature: 0.7,
        max_tokens: 1000, // Increased for GPT-5 reasoning mode which uses separate tokens for reasoning
      });

      const responseText = completion.choices[0]?.message?.content?.trim() || '';

      if (!responseText) {
        logger.error('Empty LLM response', {
          finishReason: completion.choices?.[0]?.finish_reason,
          hasReasoning: !!(completion.choices?.[0]?.message as any)?.reasoning,
        });
        throw new Error('Empty response from LLM');
      }

      // Analyze response for phase transitions
      const analysis = this.analyzeResponse(responseText, context);

      logger.info('LLM response generated successfully', {
        phase: analysis.metadata.phase,
        confidence: analysis.confidence,
      });

      return {
        message: responseText,
        confidence: analysis.confidence,
        suggested_actions: analysis.suggested_actions,
        metadata: analysis.metadata,
      };
    } catch (error) {
      logger.error({
        error: error instanceof Error ? error.message : String(error),
        stack: error instanceof Error ? error.stack : undefined,
      }, 'Error generating LLM response');

      // Return fallback response
      return {
        message: "Thanks for your message! I'm having a moment - can you tell me a bit more about what you're looking for?",
        confidence: 0.5,
        suggested_actions: [],
        metadata: {
          phase: this.determineConversationPhase(context),
          discovery_checklist: this.analyzeDiscoveryProgress(context),
          qualification_signals: this.getQualificationSignals(context),
          message_count: context.messages.length,
          error: error instanceof Error ? error.message : 'Unknown error',
        },
      };
    }
  }

  /**
   * Analyze response for phase transitions and metadata
   */
  private analyzeResponse(responseText: string, context: LLMPromptContext): {
    confidence: number;
    suggested_actions: string[];
    metadata: ConversationMetadata;
  } {
    const phase = this.determineConversationPhase(context);
    const discoveryProgress = this.analyzeDiscoveryProgress(context);
    const qualificationSignals = this.getQualificationSignals(context);
    const messageCount = context.messages.length + 1; // +1 for the response we're about to send

    const suggested_actions: string[] = [];
    let confidence = 0.8;

    // Detect phase transitions based on response content
    let nextPhase = phase;

    const lowerResponse = responseText.toLowerCase();

    // Check for booking link presence
    if (lowerResponse.includes('book') && lowerResponse.includes('link')) {
      nextPhase = 'booking';
      suggested_actions.push('send_booking_link');
    }
    // Check for offer presentation
    else if (
      (lowerResponse.includes('perfect for') || lowerResponse.includes('designed to help')) &&
      phase !== 'offering'
    ) {
      nextPhase = 'offering';
    }
    // Check for disqualification
    else if (
      lowerResponse.includes('not the best fit') ||
      lowerResponse.includes('reach out if things change')
    ) {
      nextPhase = 'disqualified';
      suggested_actions.push('mark_disqualified');
    }
    // Auto-progress based on discovery completion
    else if (phase === 'discovery' && this.discoveryComplete(discoveryProgress)) {
      if (qualificationSignals.score >= 4) {
        nextPhase = 'challenge';
      }
    }
    // Force decision if needed
    else if (this.shouldForceDecision(messageCount, phase)) {
      nextPhase = 'decision_required';
    }

    // Adjust confidence based on phase and signals
    if (nextPhase === 'disqualified' && qualificationSignals.score > 0) {
      confidence = 0.6; // Lower confidence if disqualifying someone who seemed qualified
    }
    if (nextPhase === 'offering' && qualificationSignals.score < 4) {
      confidence = 0.7; // Lower confidence if offering to unqualified prospect
    }

    return {
      confidence,
      suggested_actions,
      metadata: {
        phase: nextPhase,
        discovery_checklist: discoveryProgress,
        qualification_signals: qualificationSignals,
        message_count: messageCount,
      },
    };
  }

  // ============================================================================
  // MOCK RESPONSE (FOR TESTING)
  // ============================================================================

  /**
   * Generate mock response for testing (when API is not available)
   */
  async generateMockResponse(context: LLMPromptContext): Promise<LLMResponse> {
    const phase = this.determineConversationPhase(context);
    const discoveryProgress = this.analyzeDiscoveryProgress(context);
    const qualificationSignals = this.getQualificationSignals(context);

    let mockMessage = '';

    switch (phase) {
      case 'opening':
        mockMessage = "Hey! Thanks for reaching out 😊 What brings you here today?";
        break;
      case 'discovery':
        const missing = this.getMissingDiscoveryInfo(discoveryProgress);
        if (missing.includes('current situation')) {
          mockMessage = "Tell me a bit about what you do currently - what's your situation like?";
        } else if (missing.includes('desired outcome/goal')) {
          mockMessage = "That makes sense! What's your main goal? What are you trying to achieve?";
        } else if (missing.includes('timeline')) {
          mockMessage = "How long have you been dealing with this?";
        } else {
          mockMessage = "Gotcha, that's really helpful to know. What have you tried so far to tackle this?";
        }
        break;
      case 'challenge':
        mockMessage = "I hear you. The thing most people don't realize is that [common approach] usually doesn't work long-term because it doesn't address the root issue. Have you found that to be true?";
        break;
      case 'decision_required':
        if (qualificationSignals.score >= 4) {
          mockMessage = "Based on everything you've shared, I think you'd be a great fit for our program. Want to hop on a quick call to see if it makes sense for you?";
        } else {
          mockMessage = "Thanks for sharing all that! Just to make sure I understand - are you actively looking to solve this in the next few weeks, or more exploring for now?";
        }
        break;
      case 'offering':
        mockMessage = `Based on what you've told me about your goals, I think our ${context.client.offer_name} would be perfect for you. It's designed specifically to help with what you're trying to achieve. Want me to send you a booking link?`;
        break;
      case 'booking':
        mockMessage = `Awesome! Here's the link: ${context.client.settings?.booking_link || 'https://calendly.com/example'}\n\nJust pick a time that works and you'll get a confirmation. Looking forward to it! 🎉`;
        break;
      case 'disqualified':
        mockMessage = "Thanks so much for chatting! Based on your timeline, I don't think this is the right fit right now. But here's a quick tip that might help: [valuable insight]. Feel free to reach out if things change!";
        break;
    }

    return {
      message: mockMessage,
      confidence: 0.85,
      suggested_actions: [],
      metadata: {
        phase,
        discovery_checklist: discoveryProgress,
        qualification_signals: qualificationSignals,
        message_count: context.messages.length + 1,
        mock: true,
      },
    };
  }

  // ============================================================================
  // CONTENT SAFETY
  // ============================================================================

  /**
   * Check content for safety issues
   */
  private async checkContentSafety(messages: Message[]): Promise<{
    safe: boolean;
    reason?: string;
  }> {
    // Check last user message for unsafe patterns
    const lastUserMessage = messages
      .filter(m => m.sender === 'user')
      .pop();

    if (!lastUserMessage) {
      return { safe: true };
    }

    const text = lastUserMessage.text.toLowerCase();

    // Unsafe patterns
    const unsafePatterns = [
      /\b(kill|murder|suicide|harm yourself)\b/i,
      /\b(illegal|drugs|weapons)\b/i,
      /\b(hack|scam|fraud)\b/i,
      /\b(racist|sexist|homophobic)\b/i,
    ];

    for (const pattern of unsafePatterns) {
      if (pattern.test(text)) {
        return {
          safe: false,
          reason: 'Unsafe content detected',
        };
      }
    }

    // Check for excessive profanity
    const profanityCount = (text.match(/\b(fuck|shit|damn|ass)\b/gi) || []).length;
    if (profanityCount > 3) {
      return {
        safe: false,
        reason: 'Excessive profanity',
      };
    }

    return { safe: true };
  }
}

// ============================================================================
// EXPORT
// ============================================================================

export const llmService = new LLMService();
