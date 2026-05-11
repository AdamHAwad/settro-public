import * as Sentry from "@sentry/nextjs";
import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { logMobileFlowEvent, summarizeErrorForLogs } from "@/lib/mobile-flow-logging";

const GOOGLE_AUTOCOMPLETE_URL = "https://places.googleapis.com/v1/places:autocomplete";
const GOOGLE_FIELD_MASK = [
  "suggestions.placePrediction.place",
  "suggestions.placePrediction.placeId",
  "suggestions.placePrediction.text.text",
  "suggestions.placePrediction.structuredFormat.mainText.text",
  "suggestions.placePrediction.structuredFormat.secondaryText.text",
].join(",");
const MIN_QUERY_LENGTH = 3;
const MAX_QUERY_LENGTH = 120;
const MAX_SESSION_TOKEN_LENGTH = 120;
const MAX_RESULTS = 5;
const DEFAULT_LOCATION_BIAS_RADIUS_METERS = 15_000;
const MIN_LOCATION_BIAS_RADIUS_METERS = 5_000;
const MAX_LOCATION_BIAS_RADIUS_METERS = 50_000;
const SERVER_KEY_ERROR = "Google Places server key is not configured.";

type GooglePlacesApiKeySource =
  | "google_places_api_key"
  | "google_maps_api_key"
  | "next_public_google_maps_api_key"
  | "missing";

type GooglePlacesApiKeyResolution = {
  apiKey: string;
  isServerKey: boolean;
  source: GooglePlacesApiKeySource;
};

type GooglePlacesTextValue = {
  text?: unknown;
};

type GooglePlacesSuggestion = {
  placePrediction?: {
    placeId?: unknown;
    text?: GooglePlacesTextValue;
    structuredFormat?: {
      mainText?: GooglePlacesTextValue;
      secondaryText?: GooglePlacesTextValue;
    };
  };
};

type GooglePlacesAutocompletePayload = {
  suggestions?: GooglePlacesSuggestion[];
  error?: {
    message?: unknown;
    status?: unknown;
  };
};

type GooglePlacesAutocompleteRequestBody = {
  input: string;
  includeQueryPredictions: false;
  sessionToken: string;
  origin?: {
    latitude: number;
    longitude: number;
  };
  locationBias?: {
    circle: {
      center: {
        latitude: number;
        longitude: number;
      };
      radius: number;
    };
  };
};

type ParsedLocationBias = {
  locationBiasApplied: boolean;
  locationBiasRadiusMeters: number | null;
  originApplied: boolean;
  requestBodyFields: Pick<GooglePlacesAutocompleteRequestBody, "locationBias" | "origin">;
};

function normalizeSearchValue(value: unknown): string {
  return String(value || "").trim();
}

function normalizeLogValue(value: unknown, maxLength = 240): string | null {
  const normalized = normalizeSearchValue(value);
  if (!normalized) {
    return null;
  }

  return normalized.slice(0, maxLength);
}

function resolveGooglePlacesApiKey(): GooglePlacesApiKeyResolution {
  const googlePlacesApiKey = normalizeSearchValue(process.env.GOOGLE_PLACES_API_KEY);
  if (googlePlacesApiKey) {
    return {
      apiKey: googlePlacesApiKey,
      isServerKey: true,
      source: "google_places_api_key",
    };
  }

  const googleMapsApiKey = normalizeSearchValue(process.env.GOOGLE_MAPS_API_KEY);
  if (googleMapsApiKey) {
    return {
      apiKey: googleMapsApiKey,
      isServerKey: true,
      source: "google_maps_api_key",
    };
  }

  const publicGoogleMapsApiKey = normalizeSearchValue(process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY);
  if (publicGoogleMapsApiKey) {
    return {
      apiKey: publicGoogleMapsApiKey,
      isServerKey: false,
      source: "next_public_google_maps_api_key",
    };
  }

  return {
    apiKey: "",
    isServerKey: false,
    source: "missing",
  };
}

function parseGoogleAutocompletePayload(rawPayload: string): GooglePlacesAutocompletePayload | null {
  if (!rawPayload.trim()) {
    return null;
  }

  try {
    return JSON.parse(rawPayload) as GooglePlacesAutocompletePayload;
  } catch {
    return null;
  }
}

function parseCoordinate(value: string | null, minimum: number, maximum: number): number | null {
  if (!value) {
    return null;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed < minimum || parsed > maximum) {
    return null;
  }

  return parsed;
}

function parseAccuracyMeters(value: string | null): number | null {
  if (!value) {
    return null;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return null;
  }

  return parsed;
}

function computeLocationBiasRadiusMeters(accuracyMeters: number | null): number {
  if (accuracyMeters == null) {
    return DEFAULT_LOCATION_BIAS_RADIUS_METERS;
  }

  return Math.min(
    MAX_LOCATION_BIAS_RADIUS_METERS,
    Math.max(MIN_LOCATION_BIAS_RADIUS_METERS, accuracyMeters * 2)
  );
}

function parseLocationBias(searchParams: URLSearchParams): ParsedLocationBias {
  const latitude = parseCoordinate(searchParams.get("latitude"), -90, 90);
  const longitude = parseCoordinate(searchParams.get("longitude"), -180, 180);

  if (latitude == null || longitude == null) {
    return {
      locationBiasApplied: false,
      locationBiasRadiusMeters: null,
      originApplied: false,
      requestBodyFields: {},
    };
  }

  const radius = computeLocationBiasRadiusMeters(parseAccuracyMeters(searchParams.get("accuracyMeters")));

  return {
    locationBiasApplied: true,
    locationBiasRadiusMeters: radius,
    originApplied: true,
    requestBodyFields: {
      origin: {
        latitude,
        longitude,
      },
      locationBias: {
        circle: {
          center: {
            latitude,
            longitude,
          },
          radius,
        },
      },
    },
  };
}

function normalizePredictions(payload: GooglePlacesAutocompletePayload) {
  const suggestions = Array.isArray(payload.suggestions) ? payload.suggestions : [];

  return suggestions
    .map((suggestion) => {
      const placePrediction = suggestion?.placePrediction;
      const placeId = normalizeSearchValue(placePrediction?.placeId);
      const primaryText = normalizeSearchValue(
        placePrediction?.structuredFormat?.mainText?.text || placePrediction?.text?.text
      );
      const secondaryText = normalizeSearchValue(
        placePrediction?.structuredFormat?.secondaryText?.text
      );

      if (!placeId || !primaryText) {
        return null;
      }

      return {
        placeId,
        primaryText,
        secondaryText,
      };
    })
    .filter((suggestion): suggestion is NonNullable<typeof suggestion> => suggestion != null)
    .slice(0, MAX_RESULTS);
}

function buildPlaceSearchLogContext(request: Request, meta: Record<string, unknown> = {}) {
  return {
    path: new URL(request.url).pathname,
    method: request.method,
    requestId: normalizeLogValue(request.headers.get("x-settro-request-id"), 128),
    ...meta,
  };
}

export async function GET(request: Request) {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const query = normalizeSearchValue(searchParams.get("query"));
  const sessionToken = normalizeSearchValue(searchParams.get("sessionToken"));

  if (query.length < MIN_QUERY_LENGTH || query.length > MAX_QUERY_LENGTH) {
    return NextResponse.json(
      { error: `query must be between ${MIN_QUERY_LENGTH} and ${MAX_QUERY_LENGTH} characters` },
      { status: 400 }
    );
  }

  if (!sessionToken || sessionToken.length > MAX_SESSION_TOKEN_LENGTH) {
    return NextResponse.json({ error: "sessionToken required" }, { status: 400 });
  }

  const apiKey = resolveGooglePlacesApiKey();
  const locationBias = parseLocationBias(searchParams);
  const logContext = buildPlaceSearchLogContext(request, {
    userId: user.id,
    queryLength: query.length,
    sessionTokenLength: sessionToken.length,
    googleApiKeySource: apiKey.source,
    locationBiasApplied: locationBias.locationBiasApplied,
    locationBiasRadiusMeters: locationBias.locationBiasRadiusMeters,
    originApplied: locationBias.originApplied,
  });

  if (!apiKey.apiKey || !apiKey.isServerKey) {
    logMobileFlowEvent(
      "onboarding_place_search_failed_config",
      {
        ...logContext,
        reason: !apiKey.apiKey
          ? "missing_server_google_places_key"
          : "browser_google_maps_key_cannot_be_used_for_server_place_search",
      },
      "error"
    );
    return NextResponse.json(
      {
        code: "google_places_server_key_missing",
        error: SERVER_KEY_ERROR,
      },
      { status: 503 }
    );
  }

  const googleRequestBody: GooglePlacesAutocompleteRequestBody = {
    input: query,
    includeQueryPredictions: false,
    sessionToken,
    ...locationBias.requestBodyFields,
  };

  try {
    const response = await fetch(GOOGLE_AUTOCOMPLETE_URL, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
        "X-Goog-Api-Key": apiKey.apiKey,
        "X-Goog-FieldMask": GOOGLE_FIELD_MASK,
      },
      body: JSON.stringify(googleRequestBody),
    });

    const rawPayload = await response.text();
    const payload = parseGoogleAutocompletePayload(rawPayload);
    const googleStatus = normalizeLogValue(payload?.error?.status, 120);
    const googleErrorMessage = normalizeLogValue(payload?.error?.message);

    if (!response.ok) {
      logMobileFlowEvent(
        "onboarding_place_search_failed_google",
        {
          ...logContext,
          googleHttpStatus: response.status,
          googleStatus,
          googleErrorMessage,
          responseBodyPresent: rawPayload.trim().length > 0,
        },
        "error"
      );
      return NextResponse.json(
        {
          code: "google_places_search_failed",
          error: googleErrorMessage || "Failed to search places.",
        },
        { status: 502 }
      );
    }

    if (!payload) {
      logMobileFlowEvent(
        "onboarding_place_search_failed_google_payload",
        {
          ...logContext,
          googleHttpStatus: response.status,
          responseBodyPresent: rawPayload.trim().length > 0,
        },
        "error"
      );
      return NextResponse.json(
        {
          code: "google_places_invalid_payload",
          error: "Failed to search places.",
        },
        { status: 502 }
      );
    }

    if (payload.error) {
      logMobileFlowEvent(
        "onboarding_place_search_failed_google",
        {
          ...logContext,
          googleHttpStatus: response.status,
          googleStatus,
          googleErrorMessage,
          responseBodyPresent: rawPayload.trim().length > 0,
        },
        "error"
      );
      return NextResponse.json(
        {
          code: "google_places_search_failed",
          error: googleErrorMessage || "Failed to search places.",
        },
        { status: 502 }
      );
    }

    const suggestions = normalizePredictions(payload);
    logMobileFlowEvent("onboarding_place_search_succeeded", {
      ...logContext,
      googleHttpStatus: response.status,
      googleStatus: "OK",
      suggestionCount: suggestions.length,
    });
    return NextResponse.json(suggestions);
  } catch (error) {
    Sentry.captureException(error);
    logMobileFlowEvent(
      "onboarding_place_search_failed_transport",
      {
        ...logContext,
        error: summarizeErrorForLogs(error),
      },
      "error"
    );
    return NextResponse.json(
      {
        code: "google_places_transport_failed",
        error: "Failed to search places.",
      },
      { status: 502 }
    );
  }
}
