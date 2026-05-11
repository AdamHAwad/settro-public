type Ga4EventParams = Record<string, string | number | boolean | null | undefined>;

function getMeasurementConfig() {
  const measurementId = process.env.GA4_MEASUREMENT_ID?.trim() || "";
  const apiSecret = process.env.GA4_API_SECRET?.trim() || "";
  return {
    measurementId,
    apiSecret,
    enabled: Boolean(measurementId && apiSecret),
  };
}

export async function sendGa4Event(
  eventName: string,
  params: Ga4EventParams,
  clientId: string
) {
  const config = getMeasurementConfig();
  if (!config.enabled) {
    return;
  }

  try {
    const response = await fetch(
      `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(
        config.measurementId
      )}&api_secret=${encodeURIComponent(config.apiSecret)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          client_id: clientId,
          events: [
            {
              name: eventName,
              params: Object.fromEntries(
                Object.entries(params).filter(([, value]) => value !== undefined)
              ),
            },
          ],
        }),
      }
    );

    if (!response.ok) {
      console.warn(
        `[acquisition-ga4] Failed to send ${eventName}: ${response.status} ${response.statusText}`
      );
    }
  } catch (error) {
    console.warn(
      `[acquisition-ga4] Failed to send ${eventName}:`,
      error instanceof Error ? error.message : String(error)
    );
  }
}

