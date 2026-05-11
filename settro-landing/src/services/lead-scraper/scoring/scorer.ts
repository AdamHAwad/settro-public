import { RawLeadCandidate } from '../types';

export class LeadScorer {
  
  /**
   * Calculates the final Lead Quality Score (0-100) and assigns a Tier.
   */
  public static score(lead: RawLeadCandidate): { score: number; tier: 'A' | 'B' | 'F' } {
    
    // 1. Critical Fail Safe: Unverified Email = Automatic F
    if (lead.decision_maker?.email_status !== 'verified') {
      return { score: 0, tier: 'F' };
    }

    let totalScore = 0;

    // ---------------------------------------------------------
    // Factor 1: Contact Quality (Weight: 40%)
    // ---------------------------------------------------------
    let contactScore = 0;
    const email = lead.decision_maker.email.toLowerCase();
    const isGeneric = this.isGenericEmail(email);
    
    if (!isGeneric) {
      contactScore = 100; // Personal Verified
    } else {
      contactScore = 30; // Generic Verified (info@, etc.)
    }
    totalScore += contactScore * 0.40;


    // ---------------------------------------------------------
    // Factor 2: Review Volume (Weight: 20%)
    // ---------------------------------------------------------
    let reviewScore = 0;
    const reviews = lead.reviews_count || 0;
    if (reviews > 1000) reviewScore = 100;
    else if (reviews > 500) reviewScore = 80;
    else if (reviews > 100) reviewScore = 50;
    else reviewScore = 20;
    totalScore += reviewScore * 0.20;


    // ---------------------------------------------------------
    // Factor 3: Ordering Friction (Weight: 20%)
    // ---------------------------------------------------------
    // Logic: If they rely on 3rd party (Slice, Grubhub), they pay high fees -> Good Prospect.
    // If they have Toast/Own system -> Lower friction -> Harder sell.
    let frictionScore = 0;
    const system = lead.metadata?.ordering_system?.toLowerCase() || '';
    
    if (['slice', 'grubhub', 'ubereats', 'doordash', 'chownow'].some(s => system.includes(s))) {
      frictionScore = 100;
    } else if (!system) {
      frictionScore = 80; // Assuming no online ordering is also a pain point (missing revenue)
    } else {
      frictionScore = 20; // Toast, Square, etc.
    }
    totalScore += frictionScore * 0.20;


    // ---------------------------------------------------------
    // Factor 4: Busy Factor (Weight: 10%)
    // ---------------------------------------------------------
    const busyFactor = lead.metadata?.busy_factor || 0;
    totalScore += busyFactor * 0.10;


    // ---------------------------------------------------------
    // Factor 5: Cuisine Fit (Weight: 10%)
    // ---------------------------------------------------------
    let cuisineScore = 0;
    const cuisine = (lead.metadata?.cuisine || '').toLowerCase();
    const highFit = ['pizza', 'thai', 'chinese', 'indian', 'sushi', 'wings', 'burger'];
    
    if (highFit.some(c => cuisine.includes(c))) {
      cuisineScore = 100;
    } else {
      cuisineScore = 50;
    }
    totalScore += cuisineScore * 0.10;


    // Final Rounding
    const finalScore = Math.round(totalScore);

    // Tier Assignment
    let tier: 'A' | 'B' | 'F' = 'F';
    if (finalScore >= 85) tier = 'A';
    else if (finalScore >= 60) tier = 'B';
    else tier = 'F';

    return { score: finalScore, tier };
  }

  private static isGenericEmail(email: string): boolean {
    const genericPrefixes = [
      'info', 'contact', 'admin', 'hello', 'support', 'orders', 
      'reservations', 'office', 'team', 'jobs', 'careers'
    ];
    const prefix = email.split('@')[0];
    return genericPrefixes.includes(prefix);
  }
}
