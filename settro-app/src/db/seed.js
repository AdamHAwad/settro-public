import { pool } from './pool.js';
import { v4 as uuidv4 } from 'uuid';

async function seed() {
  console.log('Seeding database with test data...');

  try {
    // Create a test restaurant
    const restaurantId = uuidv4();
    await pool.query(`
      INSERT INTO restaurants (id, name, timezone, primary_forward_number, twilio_number, ordering_url, staff_notification_targets)
      VALUES ($1, $2, $3, $4, $5, $6, $7)
      ON CONFLICT (twilio_number) DO UPDATE SET
        name = EXCLUDED.name,
        primary_forward_number = EXCLUDED.primary_forward_number,
        ordering_url = EXCLUDED.ordering_url
    `, [
      restaurantId,
      'Demo Restaurant',
      'America/New_York',
      '+15551234567',  // Restaurant's real phone
      '+15559876543',  // Settro tracking number
      'https://order.demorestaurant.com',
      JSON.stringify([
        { type: 'sms', target: '+15551111111' },
        { type: 'email', target: 'staff@demorestaurant.com' }
      ])
    ]);

    console.log(`Created restaurant: Demo Restaurant (ID: ${restaurantId})`);
    console.log('Seed completed successfully!');
  } catch (error) {
    console.error('Seed failed:', error.message);
    process.exit(1);
  } finally {
    await pool.end();
  }
}

seed();
