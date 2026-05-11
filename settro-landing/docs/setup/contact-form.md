# Contact Form Setup Guide

This guide explains how to set up the contact form with Resend email integration.

## Features

- Modal contact form on landing page
- Sends emails to support@settro.net
- Stores submissions in database
- Reply-to functionality for easy response

## Setup Steps

### 1. Install Dependencies

```bash
npm install
```

This will install the `resend` package that was added to `package.json`.

### 2. Get Resend API Key

1. Go to [resend.com](https://resend.com) and sign up
2. Verify your domain (or use the Resend test domain for development)
3. Create an API key at [resend.com/api-keys](https://resend.com/api-keys)
4. Copy the API key (starts with `re_`)

### 3. Configure Environment Variables

Add these to your `.env` file:

```env
# Email (Resend)
RESEND_API_KEY=re_your_actual_api_key_here
RESEND_FROM_EMAIL=Settro Contact <noreply@yourdomain.com>
```

**Important Notes:**
- For production, use a verified domain email
- For development/testing, you can use Resend's test domain: `onboarding@resend.dev`
- The `RESEND_FROM_EMAIL` format must be: `Name <email@domain.com>`

### 4. Run Database Migration

Apply the contact_submissions table migration:

```bash
# If using Supabase CLI
supabase db push

# Or apply manually via SQL
psql $DATABASE_URL < supabase/migrations/010_contact_submissions.sql
```

### 5. Test the Form

1. Start the backend:
   ```bash
   npm run dev
   ```

2. Start the frontend:
   ```bash
   cd frontend && npm run dev
   ```

3. Open `http://localhost:5173`
4. Click "Contact Us" button
5. Fill out and submit the form
6. Check that:
   - Email arrives at support@settro.net
   - Submission is stored in `contact_submissions` table

## API Endpoint

**POST** `/api/contact`

### Request Body

```json
{
  "name": "John Doe",
  "email": "john@example.com",
  "phone": "(555) 123-4567",
  "restaurantName": "Joe's Pizza",
  "message": "I'm interested in learning more about Settro"
}
```

### Response

Success:
```json
{
  "success": true,
  "data": {
    "submitted": true
  }
}
```

Error:
```json
{
  "success": false,
  "error": {
    "code": "INVALID_EMAIL",
    "message": "Valid email is required"
  }
}
```

## Database Schema

The `contact_submissions` table stores all form submissions:

```sql
CREATE TABLE contact_submissions (
  id UUID PRIMARY KEY,
  name VARCHAR(255) NOT NULL,
  email VARCHAR(255) NOT NULL,
  phone VARCHAR(50),
  restaurant_name VARCHAR(255) NOT NULL,
  message TEXT,
  created_at TIMESTAMP WITH TIME ZONE DEFAULT NOW(),
  updated_at TIMESTAMP WITH TIME ZONE DEFAULT NOW()
);
```

## Troubleshooting

### Email not sending

1. **Check API key**: Verify `RESEND_API_KEY` is correct in `.env`
2. **Check domain**: Ensure the `from` email domain is verified in Resend
3. **Check logs**: Look for errors in backend logs
4. **Test with Resend dashboard**: Try sending a test email from Resend dashboard

### Form not submitting

1. **Check backend**: Ensure backend is running on port 3000
2. **Check CORS**: Verify CORS is configured for frontend origin
3. **Check network**: Open browser DevTools → Network tab
4. **Check console**: Look for JavaScript errors in browser console

### Database errors

1. **Run migration**: Ensure migration 010 has been applied
2. **Check connection**: Verify `DATABASE_URL` in `.env`
3. **Check permissions**: Database user needs INSERT permission

## Resend Pricing

- **Free tier**: 3,000 emails/month
- **Pro tier**: $20/month for 50,000 emails
- See [resend.com/pricing](https://resend.com/pricing)

## Support

For issues with:
- **Resend**: Check [resend.com/docs](https://resend.com/docs)
- **Contact form**: Check backend logs and browser console
- **Database**: Check Supabase dashboard or run migration manually
