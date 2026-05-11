import { RawLeadCandidate, ScraperConfig } from '../types';

export interface LeadSource {
  fetchCandidates(config: ScraperConfig): Promise<RawLeadCandidate[]>;
}

export class MockGooglePlacesSource implements LeadSource {
  async fetchCandidates(config: ScraperConfig): Promise<RawLeadCandidate[]> {
    console.log(`[MockSource] Fetching candidates for keywords: ${config.keywords.join(', ')} near ${config.target_location.lat}, ${config.target_location.lng}`);
    
    // Simulate network delay
    await new Promise(resolve => setTimeout(resolve, 500));

    const mockLeads: RawLeadCandidate[] = [
      {
        source_id: 'place_001',
        company_name: "Mario's Trattoria",
        address: "123 Mulberry St, New York, NY 10013",
        phone: "+1 212-555-0100",
        website_url: "https://www.mariostrattoria-demo.com",
        reviews_count: 520,
        rating: 4.8,
        types: ["restaurant", "food", "point_of_interest", "establishment"],
        metadata: {
          cuisine: "Italian Pizza",
          ordering_system: "Slice",
          busy_factor: 90,
          latest_review_text: "Best pepperoni slice in the city! Service was quick."
        }
      },
      {
        source_id: 'place_002',
        company_name: "Burger Barn",
        address: "456 Oak Ave, Brooklyn, NY 11201",
        phone: "+1 718-555-0200",
        website_url: "", // Missing website -> Should be filtered out
        reviews_count: 120,
        rating: 4.2,
        metadata: {
          cuisine: "Burgers",
          busy_factor: 50
        }
      },
      {
        source_id: 'place_003',
        company_name: "Thai Spice Express",
        address: "789 Main St, Queens, NY 11101",
        phone: "+1 347-555-0300",
        website_url: "https://www.thaispice-demo.com",
        reviews_count: 85,
        rating: 4.5,
        metadata: {
          cuisine: "Thai",
          ordering_system: "Toast", // Low friction score
          busy_factor: 70,
          latest_review_text: "Great Pad Thai, loved the spice level."
        }
      },
      {
        source_id: 'place_004',
        company_name: "Generic Pizza Co",
        address: "321 Plain Rd, Jersey City, NJ 07302",
        phone: "+1 201-555-0400",
        website_url: "https://www.genericpizza-demo.com",
        reviews_count: 1500, // High review volume
        rating: 4.0,
        metadata: {
          cuisine: "Pizza",
          ordering_system: "UberEats",
          busy_factor: 40
        }
      }
    ];

    // Filter to limit
    return mockLeads.slice(0, config.max_results);
  }
}
