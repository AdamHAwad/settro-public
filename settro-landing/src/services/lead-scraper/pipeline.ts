import { ScraperConfig, N8nLead, RawLeadCandidate } from './types';
import { LeadSource } from './sources/mock-google-places';
import { EmailVerifier } from './enrichment/email-verifier';
import { LeadScorer } from './scoring/scorer';

export class ScraperPipeline {
  constructor(
    private source: LeadSource,
    private enricher: EmailVerifier
  ) {}

  public async run(config: ScraperConfig): Promise<N8nLead[]> {
    console.log(`\n--- Starting Scraper Pipeline ---`);
    console.log(`Targeting: ${config.keywords.join(', ')}`);

    // 1. EXTRACT (Business Data)
    const rawLeads = await this.source.fetchCandidates(config);
    console.log(`[Pipeline] Fetched ${rawLeads.length} raw candidates.`);

    const processedLeads: N8nLead[] = [];

    for (const lead of rawLeads) {
      // 2. FILTER: Business Gates
      if (!lead.website_url) {
        console.log(`[Pipeline] Discarding "${lead.company_name}": Missing Website.`);
        continue;
      }

      // 3. ENRICH (Person Data)
      const enrichedLead = await this.enricher.enrichLead(lead);

      // 4. FILTER: Email Gates (Strict Deliverability)
      if (!enrichedLead.decision_maker || enrichedLead.decision_maker.email_status !== 'verified') {
        const status = enrichedLead.decision_maker?.email_status || 'not_found';
        console.log(`[Pipeline] Discarding "${enrichedLead.company_name}": Email status is "${status}" (Must be verified).`);
        continue;
      }

      // 5. SCORE
      const { score, tier } = LeadScorer.score(enrichedLead);
      enrichedLead.score = score;
      enrichedLead.tier = tier;
      
      if (tier === 'F') {
        console.log(`[Pipeline] Discarding "${enrichedLead.company_name}": Tier F (Score: ${score}).`);
        continue;
      }
      
      console.log(`[Pipeline] Accepted "${enrichedLead.company_name}": Tier ${tier} (Score: ${score})`);

      // 6. TRANSFORM (N8n Schema)
      processedLeads.push(this.transformToN8n(enrichedLead));
    }

    console.log(`--- Pipeline Complete. Generated ${processedLeads.length} leads. ---\n`);
    return processedLeads;
  }

  private transformToN8n(lead: RawLeadCandidate): N8nLead {
    const dm = lead.decision_maker!;
    
    return {
      first_name: dm.first_name || "",
      last_name: dm.last_name || "",
      email: dm.email,
      email_status: "verified", // We gated this earlier, so it's safe
      contact_headline: dm.headline || "",
      
      company_name: lead.company_name,
      company_website_url: lead.website_url,
      company_phone: lead.phone || "",
      contact_formatted_address: lead.address || "",
      
      // Optional/Bonus
      lead_quality_score: lead.score || 0,
      ordering_provider: lead.metadata?.ordering_system || "",
      latest_positive_review: lead.metadata?.latest_review_text || ""
    };
  }
}
