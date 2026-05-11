/**
 * Google Business Profile API utilities
 * Used to refresh OAuth tokens and update business information
 */

interface RefreshTokenResponse {
  access_token: string;
  expires_in: number;
  token_type: string;
  scope: string;
  error?: string;
  error_description?: string;
}

/**
 * Refresh an expired Google OAuth access token using the refresh token
 */
export async function refreshGoogleToken(refreshToken: string): Promise<{
  access_token: string;
  expires_in: number;
}> {
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_BUSINESS_CLIENT_ID!,
      client_secret: process.env.GOOGLE_BUSINESS_CLIENT_SECRET!,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });

  const data: RefreshTokenResponse = await response.json();

  if (!response.ok || data.error) {
    throw new Error(
      data.error_description || data.error || "Failed to refresh token"
    );
  }

  return {
    access_token: data.access_token,
    expires_in: data.expires_in,
  };
}

/**
 * Update the primary phone number for a Google Business Profile location
 *
 * @param locationId - Full location resource name (e.g., "locations/123456789")
 * @param accessToken - Valid OAuth access token
 * @param phoneNumber - Phone number in E.164 format (e.g., "+15551234567")
 */
export async function updateBusinessPhone(
  locationId: string,
  accessToken: string,
  phoneNumber: string
): Promise<void> {
  const response = await fetch(
    `https://mybusinessbusinessinformation.googleapis.com/v1/${locationId}?updateMask=phoneNumbers`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        phoneNumbers: {
          primaryPhone: phoneNumber,
        },
      }),
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to update phone: ${errorText}`);
  }
}

/**
 * Get the current business information for a location
 */
export async function getBusinessLocation(
  locationId: string,
  accessToken: string
): Promise<{
  name: string;
  title: string;
  phoneNumbers?: {
    primaryPhone?: string;
    additionalPhones?: string[];
  };
  profile?: {
    description?: string;
  };
}> {
  const response = await fetch(
    `https://mybusinessbusinessinformation.googleapis.com/v1/${locationId}?readMask=name,title,phoneNumbers,profile`,
    {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to get location: ${errorText}`);
  }

  return response.json();
}

/**
 * Update the business description for a Google Business Profile location
 *
 * @param locationId - Full location resource name (e.g., "locations/123456789")
 * @param accessToken - Valid OAuth access token
 * @param description - The new business description
 */
export async function updateBusinessDescription(
  locationId: string,
  accessToken: string,
  description: string
): Promise<void> {
  const response = await fetch(
    `https://mybusinessbusinessinformation.googleapis.com/v1/${locationId}?updateMask=profile`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        profile: {
          description,
        },
      }),
    }
  );

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`Failed to update description: ${errorText}`);
  }
}

/**
 * Append text to the existing business description
 *
 * @param locationId - Full location resource name
 * @param accessToken - Valid OAuth access token
 * @param textToAppend - Text to append to the description
 */
export async function appendToBusinessDescription(
  locationId: string,
  accessToken: string,
  textToAppend: string
): Promise<{ oldDescription: string; newDescription: string }> {
  // First, get the current description
  const location = await getBusinessLocation(locationId, accessToken);
  const currentDescription = location.profile?.description || "";

  // Check if the text is already there
  if (currentDescription.includes(textToAppend)) {
    return {
      oldDescription: currentDescription,
      newDescription: currentDescription,
    };
  }

  // Append the new text
  const newDescription = currentDescription
    ? `${currentDescription}\n\n${textToAppend}`
    : textToAppend;

  // Update the description
  await updateBusinessDescription(locationId, accessToken, newDescription);

  return {
    oldDescription: currentDescription,
    newDescription,
  };
}
