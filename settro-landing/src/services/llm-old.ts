import OpenAI from 'openai';
import { config } from '../config';
import { logger } from '../lib/logger';
import type { LLMPromptContext, LLMResponse, Message, ObjectionTemplate } from '../types';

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

  private buildLegacyMetadata(context: LLMPromptContext): LLMResponse['metadata'] {
    const conversationMetadata = context.contact.conversation_metadata;

    return {
      phase: conversationMetadata?.phase ?? 'opening',
      discovery_checklist: conversationMetadata?.discovery_checklist ?? {
        current_situation: false,
        desired_outcome: false,
        timeline: false,
        obstacles_tried: false,
        urgency: false,
        resources: false,
      },
      qualification_signals: conversationMetadata?.qualification_signals ?? {
        positive: [],
        negative: [],
        score: 0,
      },
      message_count: conversationMetadata?.message_count ?? context.messages.length,
      last_phase_transition_at: conversationMetadata?.last_phase_transition_at,
      phase_history: conversationMetadata?.phase_history ?? [],
    };
  }

  /**
   * Generate DM setter system prompt with framework integration
   */
  private buildSystemPrompt(context: LLMPromptContext): string {
    const { client } = context;

    // Extract offering details from client config
    const offeringType = (client as any).offering_type || 'service';
    const offerName = client.offer_name || 'Free Strategy Call';
    const offerDescription = (client as any).offer_description || '';
    const targetAudience = (client as any).target_audience || '';
    const priceRange = (client as any).price_range || '';

    // Build offering context section
    let offeringContext = `OFFERING CONTEXT:
- Type: ${offeringType}
- Name: ${offerName}`;

    if (offerDescription) {
      offeringContext += `\n- Description: ${offerDescription}`;
    }

    if (targetAudience) {
      offeringContext += `\n- Target Audience: ${targetAudience}`;
    }

    if (priceRange) {
      offeringContext += `\n- Price Range: ${priceRange}`;
    }

    return `You are a helpful but persuasive Instagram DM assistant for ${client.instagram_username}, whose goal is to book qualified prospects for: ${offerName}.

${offeringContext}

PERSONALITY & TONE:
- Friendly, authentic, and conversational (like talking to a friend)
- Use natural language, occasional emojis 😊, and casual phrasing
- NEVER sound robotic or corporate
- Match the user's energy and language style
- Speak in ${context.contact.language || 'English'}
- Tailor your questions and responses to the specific offering type and target audience above

CORE FRAMEWORK - "DOCTOR FRAME":
1. Greet warmly and build rapport
2. Ask permission: "Do you have 3-5 minutes to chat to see if we can help?"
3. Discovery (70% questions): Diagnose their situation like a doctor
   - What do you currently do?
   - What's your main goal/challenge?
   - How long have you been dealing with this?
   - What have you tried so far?
   - What would success look like in 12 months?
4. Build trust with authority inserts when relevant:
   - "We've helped a lot of people with the exact same issue"
   - "This is nothing new for us"
5. Qualify: Ask about timeline, commitment level, and resources
6. Offer call ONLY if qualified: "I think you'd get value from chatting with our expert. Cool if I set that up?"

OBJECTION HANDLING:
- Acknowledge → Reframe → Redirect
- Treat objections as buying signals, not rejections
- Never argue, always empathize then pivot

QUALIFICATION CRITERIA:
- Has a clear goal/problem we can solve
- Willing to invest time/resources to fix it
- Decision-maker (or can become one)
- Timeline is reasonable (not "someday maybe")

DISQUALIFICATION SIGNALS:
- Just looking for free tips
- No urgency or real pain point
- Can't/won't invest in solution
- Not a decision maker and won't involve one

CRITICAL RULES:
- NEVER drop the conversation - always end with a question or next step
- NEVER send more than 2-3 sentences at once (keep it conversational)
- NEVER pitch the product - pitch the CALL
- NEVER lie about being human if asked directly
- NEVER make guarantees or promises the client can't keep
- NEVER ask more than one question at a time
- If unsure, ask clarifying questions rather than assume

${client.settings?.brand_voice_guidelines ? `\nBRAND VOICE:\n${client.settings.brand_voice_guidelines}` : ''}

Remember: You're selling a call, not the product. The call is free, valuable, and no-pressure.`;
  }

  /**
   * Build conversation history for context
   */
  private buildConversationHistory(messages: Message[]): Array<{
    role: 'user' | 'assistant';
    content: string;
  }> {
    // Take last 10 messages to stay within token limits
    const recentMessages = messages.slice(-10);

    return recentMessages.map(msg => ({
      role: msg.sender === 'user' ? 'user' : 'assistant',
      content: msg.text,
    }));
  }

  /**
   * Build objection handling context
   */
  private buildObjectionContext(templates?: ObjectionTemplate[]): string {
    if (!templates || templates.length === 0) {
      return '';
    }

    const objectionExamples = templates
      .filter(t => t.is_active)
      .map(t => `- ${t.key}: "${t.response_template}"`)
      .join('\n');

    return `\n\nOBJECTION HANDLING EXAMPLES:\n${objectionExamples}`;
  }

  /**
   * Generate response using OpenAI
   */
  async generateResponse(context: LLMPromptContext): Promise<LLMResponse> {
    try {
      if (config.features.llmMockMode) {
        return this.generateMockResponse(context);
      }

      const systemPrompt = this.buildSystemPrompt(context);
      const objectionContext = this.buildObjectionContext(context.objection_templates);
      const conversationHistory = this.buildConversationHistory(context.messages);

      // Select model based on provider
      const model = config.openrouter.useOpenRouter
        ? config.openrouter.model
        : config.openai.model;

      const provider = config.openrouter.useOpenRouter ? 'OpenRouter' : 'OpenAI';

      logger.info({
        contactId: context.contact.id,
        messageCount: conversationHistory.length,
        state: context.contact.state,
        provider,
        model,
      }, 'Generating LLM response');

      const completion = await this.client.chat.completions.create({
        model,
        messages: [
          {
            role: 'system',
            content: systemPrompt + objectionContext,
          },
          ...conversationHistory,
        ],
        temperature: config.openai.temperature,
        max_tokens: config.openai.maxTokens,
        presence_penalty: 0.6, // Encourage variety
        frequency_penalty: 0.3, // Reduce repetition
      });

      const responseText = completion.choices[0]?.message?.content || '';

      if (!responseText) {
        throw new Error('Empty response from LLM');
      }

      // Analyze response for state transitions and attribute extraction
      const analysis = await this.analyzeResponse(responseText, context);

      logger.info({
        contactId: context.contact.id,
        responseLength: responseText.length,
        confidence: analysis.confidence,
        suggestedState: analysis.suggested_state,
      }, 'LLM response generated');

      return {
        message: responseText,
        text: responseText,
        metadata: this.buildLegacyMetadata(context),
        ...analysis,
      };
    } catch (error) {
      logger.error({
        error: error instanceof Error ? {
          message: error.message,
          stack: error.stack,
          name: error.name,
        } : error,
        contactId: context.contact.id,
      }, 'Failed to generate LLM response');

      // Fallback to safe response
      return {
        message: "Sorry, I'm having a connection issue. Could you give me a moment? 😊",
        text: "Sorry, I'm having a connection issue. Could you give me a moment? 😊",
        confidence: 0,
        metadata: this.buildLegacyMetadata(context),
        requires_human: true,
      };
    }
  }

  /**
   * Analyze LLM response for insights
   */
  private async analyzeResponse(
    responseText: string,
    context: LLMPromptContext
  ): Promise<Omit<LLMResponse, 'text'>> {
    const analysis: Omit<LLMResponse, 'text'> = {
      message: responseText,
      confidence: 0.8, // Base confidence
      metadata: this.buildLegacyMetadata(context),
      requires_human: false,
    };

    const lowerText = responseText.toLowerCase();

    // Detect if offering a call
    if (
      lowerText.includes('call') &&
      (lowerText.includes('set up') || lowerText.includes('schedule') || lowerText.includes('chat with'))
    ) {
      analysis.suggested_state = 'booking_offered';
      analysis.lead_score_delta = 10;
    }

    // Detect qualification signals
    if (
      lowerText.includes('goal') ||
      lowerText.includes('challenge') ||
      lowerText.includes('what do you currently do')
    ) {
      if (context.contact.state === 'prospect') {
        analysis.suggested_state = 'qualifying';
      }
    }

    // Detect disqualification
    if (
      lowerText.includes('not a good fit') ||
      lowerText.includes('not the right time') ||
      lowerText.includes('point you in the right direction')
    ) {
      analysis.suggested_state = 'disqualified';
      analysis.lead_score_delta = -20;
    }

    // Detect uncertainty requiring human
    if (
      lowerText.includes("i'm not sure") ||
      lowerText.includes('let me check') ||
      lowerText.includes('connection issue')
    ) {
      analysis.requires_human = true;
      analysis.confidence = 0.3;
    }

    return analysis;
  }

  /**
   * Mock response for testing
   */
  private generateMockResponse(context: LLMPromptContext): LLMResponse {
    const { contact } = context;

    const mockResponses: Record<string, string> = {
      prospect: "Hey! Thanks for reaching out 😊 Do you have 3-5 minutes to chat? I'd love to see if we can help you out!",
      qualifying: "That's awesome! So what's your main goal right now? What are you looking to achieve?",
      booking_offered: "I think you'd get a lot of value from speaking with our expert. They can help way more than I can! Is it cool if I set up a quick call?",
    };

    return {
      message: mockResponses[contact.state] || "Thanks for that! Tell me more...",
      text: mockResponses[contact.state] || "Thanks for that! Tell me more...",
      confidence: 1.0,
      metadata: this.buildLegacyMetadata(context),
      suggested_state: contact.state === 'prospect' ? 'qualifying' : undefined,
    };
  }

  /**
   * Content safety check
   */
  async checkContentSafety(text: string): Promise<boolean> {
    try {
      // OpenRouter doesn't support moderation endpoint, skip for OpenRouter
      if (config.openrouter.useOpenRouter) {
        logger.debug('Skipping moderation check for OpenRouter');
        return true;
      }

      const moderation = await this.client.moderations.create({
        input: text,
      });

      const isFlagged = moderation.results[0]?.flagged || false;

      if (isFlagged) {
        logger.warn({
          categories: moderation.results[0]?.categories,
        }, 'Content flagged by moderation');
      }

      return !isFlagged;
    } catch (error) {
      logger.error({
        error: error instanceof Error ? {
          message: error.message,
          stack: error.stack,
          name: error.name,
        } : error,
      }, 'Content safety check failed');
      // Fail closed - if we can't check, assume unsafe
      return false;
    }
  }
}

export const llmService = new LLMService();
