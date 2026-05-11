# Website Template Variables

This document defines all template variables used in the generated website templates.

## Basic Business Information

| Variable | Description | Source |
|----------|-------------|--------|
| `{{BUSINESS_NAME}}` | Display name (DBA or legal name) | `dba_name` or `legal_business_name` |
| `{{PHONE_NUMBER}}` | Formatted phone number | `primary_forward_number` formatted as (XXX) XXX-XXXX |
| `{{PHONE_NUMBER_E164}}` | Phone in E.164 format | `primary_forward_number` as +1XXXXXXXXXX |
| `{{BUSINESS_EMAIL}}` | Business contact email | `rep_email` or generated |

## Address

| Variable | Description | Source |
|----------|-------------|--------|
| `{{STREET_ADDRESS}}` | Street address line 1 | `street_address` |
| `{{STREET_ADDRESS_2}}` | Street address line 2 | `street_address_2` |
| `{{CITY}}` | City name | `city` |
| `{{STATE}}` | State abbreviation (2 letters) | `state` |
| `{{ZIP_CODE}}` | ZIP code | `zip_code` |
| `{{FULL_ADDRESS}}` | Complete address | `street_address, city state zip_code` |
| `{{FULL_ADDRESS_WITH_COUNTRY}}` | Address with country | `street_address, city, state zip_code, USA` |

## Hours and Operations

| Variable | Description | Source |
|----------|-------------|--------|
| `{{BUSINESS_HOURS}}` | Formatted business hours | Formatted from `open_hours` JSON |
| `{{TIMEZONE}}` | Business timezone | `timezone` |

## Branding (AI-Generated)

| Variable | Description | Source |
|----------|-------------|--------|
| `{{LOGO_URL}}` | Logo image URL | `logo_url` or default |
| `{{CUISINE_TYPE}}` | Type of cuisine | AI-extracted from scraped website |
| `{{HERO_TAGLINE}}` | Main hero tagline | AI-generated |
| `{{BUSINESS_DESCRIPTION}}` | About text | AI-generated |
| `{{WELCOME_MESSAGE}}` | Welcome/intro text | AI-generated |

## URLs

| Variable | Description | Source |
|----------|-------------|--------|
| `{{ORDERING_URL}}` | Online ordering link | `ordering_url` |
| `{{WEBSITE_URL}}` | Generated website URL | Constructed from `website_slug` |
| `{{FACEBOOK_URL}}` | Facebook page | AI-scraped or empty |
| `{{INSTAGRAM_URL}}` | Instagram profile | AI-scraped or empty |
| `{{YELP_URL}}` | Yelp page | AI-scraped or empty |

## Legal and Dates

| Variable | Description | Source |
|----------|-------------|--------|
| `{{CURRENT_YEAR}}` | Current year | `new Date().getFullYear()` |
| `{{CURRENT_DATE}}` | Current date formatted | `new Date().toLocaleDateString()` |
| `{{PRIVACY_POLICY_CONTENT}}` | Privacy policy text | AI-generated |
| `{{TERMS_CONTENT}}` | Terms of service text | AI-generated |

## A2P Compliance

| Variable | Description | Source |
|----------|-------------|--------|
| `{{SMS_OPT_IN_DISCLOSURE}}` | Standard opt-in text | Template-based |
| `{{SMS_DATA_RATES_DISCLAIMER}}` | Data rates notice | "Message and data rates may apply" |
| `{{SMS_OPT_OUT_INSTRUCTIONS}}` | Opt-out instructions | "Reply STOP to unsubscribe" |

## Usage

All variables are surrounded by double curly braces: `{{VARIABLE_NAME}}`

### Example Usage in Template

```html
<h1>Welcome to {{BUSINESS_NAME}}</h1>
<p>Call us at <a href="tel:{{PHONE_NUMBER_E164}}">{{PHONE_NUMBER}}</a></p>
<p>Visit us at {{FULL_ADDRESS}}</p>
```

### Replacement Code

```javascript
function replaceTemplateVariables(template, data) {
  let result = template;

  for (const [variable, value] of Object.entries(data)) {
    const placeholder = `{{${variable}}}`;
    result = result.replaceAll(placeholder, value || '');
  }

  return result;
}
```
