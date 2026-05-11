# Directive: Business Hours Router

## Goal
Determine whether a restaurant is currently open for business and route triggers appropriately.

## Inputs
- **restaurant_timezone**: IANA timezone string (e.g., "America/New_York")
- **restaurant_open_hours**: JSON object with daily schedules
- **current_timestamp**: Current UTC timestamp

## Preconditions
- Restaurant record exists with valid timezone and open_hours configuration
- System clock is synchronized

## Tools Required
- `src/services/business-hours.js` → `isRestaurantOpen()`
- `src/services/business-hours.js` → `getClosureMessage()`

## Procedure

### 1. Get Current Time in Restaurant Timezone
Convert the current UTC time to the restaurant's local timezone using the Luxon library.

### 2. Determine Day of Week
Map the weekday number (1-7) to the day key (mon, tue, wed, thu, fri, sat, sun).

### 3. Look Up Hours for Today
Retrieve the open and close times from the restaurant's `open_hours` configuration.

### 4. Compare Current Time to Business Hours
- If current time is >= open time AND < close time → **OPEN**
- Otherwise → **CLOSED**

### 5. Return Result
Return an object with:
- `isOpen`: boolean
- `reason`: string (within_hours, outside_hours, invalid_timezone, no_hours_configured)
- `currentTime`: ISO timestamp in restaurant timezone
- `dayOfWeek`: string (mon, tue, etc.)
- `openTime`: string (HH:MM)
- `closeTime`: string (HH:MM)

## Outputs
```json
{
  "isOpen": true,
  "reason": "within_hours",
  "currentTime": "2024-01-15T14:30:00-05:00",
  "dayOfWeek": "mon",
  "openTime": "11:00",
  "closeTime": "20:00"
}
```

## Edge Cases

### Invalid Timezone
If the timezone is invalid or cannot be parsed:
- Return `isOpen: false`
- Return `reason: "invalid_timezone"`
- Notify staff for configuration fix

### Missing Hours Configuration
If the `open_hours` object is missing or malformed:
- Return `isOpen: false`
- Return `reason: "no_hours_configured"`
- Notify staff for configuration fix

### Timezone Change (DST)
The Luxon library handles DST transitions automatically. No special handling required.

## Default Business Hours
Per the product specification:
- **Monday-Saturday**: 11:00 AM - 8:00 PM (11:00 - 20:00)
- **Sunday**: 11:00 AM - 7:00 PM (11:00 - 19:00)

## Closed Behavior
When `isOpen` is false:
1. Send the closure SMS message to the customer
2. Do NOT create a waiting state
3. Do NOT proceed with any ordering flow
4. Log the event for analytics

## Closure Message
> "Hi! We're currently closed. Please text us again during business hours and we'll help you place a pickup order."

## Validation
- [ ] Verify timezone string is valid IANA format
- [ ] Verify open_hours JSON structure is correct
- [ ] Verify time comparisons account for edge cases (midnight crossover)
- [ ] Verify DST transitions are handled correctly

## Error Handling
- **Invalid timezone**: Log error, notify staff, return closed with error reason
- **Parsing errors**: Log error, notify staff, return closed with error reason
- **System clock issues**: Use fallback or notify staff immediately
