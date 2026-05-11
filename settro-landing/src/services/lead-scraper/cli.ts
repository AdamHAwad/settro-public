import { ScraperPipeline } from './pipeline';
import { MockGooglePlacesSource } from './sources/mock-google-places';
import { EmailVerifier } from './enrichment/email-verifier';
import { ScraperConfig } from './types';

async function main() {
  // 1. Setup Dependencies
  const source = new MockGooglePlacesSource();
  const enricher = new EmailVerifier();
  const pipeline = new ScraperPipeline(source, enricher);

  // 2. Define Configuration
  const config: ScraperConfig = {
    target_location: {
      lat: 40.7128,
      lng: -74.0060, // NYC
      radius_meters: 5000
    },
    keywords: ["pizza", "italian"],
    max_results: 10
  };

  // 3. Execute
  try {
    const results = await pipeline.run(config);
    
    // 4. Output Result (Simulating API Response)
    console.log(JSON.stringify(results, null, 2));
    
  } catch (error) {
    console.error("Pipeline failed:", error);
  }
}

main();
