import { RawLeadCandidate } from '../types';

export class EmailVerifier {
  
  /**
   * Simulates finding and verifying an email address for a business.
   * In a real implementation, this would call Hunter.io, Apollo, or Snov.io API.
   */
  public async enrichLead(lead: RawLeadCandidate): Promise<RawLeadCandidate> {
    
    // Simulate API latency
    await new Promise(resolve => setTimeout(resolve, 200));

    // Deterministic Mock Logic based on Company Name
    const name = lead.company_name.toLowerCase();
    
    if (name.includes("mario")) {
      // Scenario 1: Personal Verified Owner (Perfect Lead)
      lead.decision_maker = {
        first_name: "Mario",
        last_name: "Rossi",
        full_name: "Mario Rossi",
        email: "mario@mariostrattoria-demo.com",
        email_status: "verified",
        headline: "Owner & Head Chef"
      };
    } else if (name.includes("thai")) {
      // Scenario 2: Generic Verified (Acceptable but lower score)
      lead.decision_maker = {
        first_name: "Manager",
        last_name: "",
        full_name: "Manager",
        email: "info@thaispice-demo.com",
        email_status: "verified",
        headline: "General Manager"
      };
    } else if (name.includes("generic")) {
      // Scenario 3: Risky/Catch-all (Should be discarded)
      lead.decision_maker = {
        first_name: "John",
        last_name: "Doe",
        full_name: "John Doe",
        email: "contact@genericpizza-demo.com",
        email_status: "risky",
        headline: "Manager"
      };
    } else {
      // Scenario 4: No Email Found
      // lead.decision_maker remains undefined
    }

    return lead;
  }
}
