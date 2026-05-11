"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Check, Loader2, MapPin } from "lucide-react";

declare global {
  interface Window {
    google?: any;
    __settroGoogleMapsInit?: () => void;
  }
}

let googleMapsLoadPromise: Promise<void> | null = null;

function loadGoogleMaps(apiKey: string): Promise<void> {
  if (typeof window === "undefined") return Promise.resolve();
  if (window.google?.maps?.places) return Promise.resolve();
  if (googleMapsLoadPromise) return googleMapsLoadPromise;

  googleMapsLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[data-settro-google-maps="1"]');
    if (existing) {
      existing.addEventListener("load", () => resolve());
      existing.addEventListener("error", () => reject(new Error("Failed to load Google Maps script")));
      return;
    }

    window.__settroGoogleMapsInit = () => resolve();

    const script = document.createElement("script");
    script.async = true;
    script.defer = true;
    script.dataset.settroGoogleMaps = "1";
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(
      apiKey
    )}&v=weekly&libraries=places&callback=__settroGoogleMapsInit`;
    script.onerror = () => reject(new Error("Failed to load Google Maps script"));
    document.head.appendChild(script);
  });

  return googleMapsLoadPromise;
}

interface GooglePlaceIdPickerProps {
  restaurantId: string;
  initialPlaceId?: string;
  onPlaceIdChange: (placeId: string) => void;
  onPlaceIdSaved?: (result: {
    suggestedForwardNumber: string | null;
    forwardNumberSource: "places_new" | "places_legacy" | "places_client" | null;
    persistedForwardNumber: boolean;
  }) => void;
}

function normalizeUsForwardNumber(value: string | null | undefined): string | null {
  const digits = String(value || "").replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  return null;
}

async function fetchClientSuggestedForwardNumber(placeId: string, map: any): Promise<string | null> {
  if (!placeId || !window.google?.maps?.places) return null;
  const anchor = map || document.createElement("div");

  try {
    const details = await new Promise<any>((resolve) => {
      const placesService = new window.google.maps.places.PlacesService(anchor);
      placesService.getDetails(
        {
          placeId,
          fields: ["formatted_phone_number", "international_phone_number"],
        },
        (place: any, status: any) => {
          if (status !== window.google.maps.places.PlacesServiceStatus.OK) {
            resolve(null);
            return;
          }
          resolve(place || null);
        }
      );
    });

    return (
      normalizeUsForwardNumber(details?.international_phone_number) ||
      normalizeUsForwardNumber(details?.formatted_phone_number)
    );
  } catch {
    return null;
  }
}

export default function GooglePlaceIdPicker({
  restaurantId,
  initialPlaceId,
  onPlaceIdChange,
  onPlaceIdSaved,
}: GooglePlaceIdPickerProps) {
  const apiKey = useMemo(() => process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY || "", []);

  const mapElRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const mapRef = useRef<any>(null);
  const markerRef = useRef<any>(null);
  const autocompleteRef = useRef<any>(null);

  const [selectedPlaceId, setSelectedPlaceId] = useState(initialPlaceId || "");
  const [selectedLabel, setSelectedLabel] = useState<string>("");
  const [loadingMap, setLoadingMap] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveOk, setSaveOk] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSelectedPlaceId(initialPlaceId || "");
  }, [initialPlaceId]);

  useEffect(() => {
    let cancelled = false;

    async function init() {
      if (!apiKey) return;
      if (!mapElRef.current || !inputRef.current) return;
      if (mapRef.current) return;

      setLoadingMap(true);
      setError(null);

      try {
        await loadGoogleMaps(apiKey);
        if (cancelled) return;

        const center = { lat: 39.5, lng: -98.35 }; // US centroid
        const map = new window.google.maps.Map(mapElRef.current, {
          center,
          zoom: 4,
          mapTypeControl: false,
          streetViewControl: false,
          fullscreenControl: false,
        });

        const marker = new window.google.maps.Marker({
          map,
        });

        const autocomplete = new window.google.maps.places.Autocomplete(inputRef.current, {
          fields: ["place_id", "geometry", "name", "formatted_address"],
          types: ["establishment"],
        });
        autocomplete.bindTo("bounds", map);
        autocomplete.addListener("place_changed", () => {
          const place = autocomplete.getPlace();
          const placeId = place?.place_id as string | undefined;
          if (!placeId) return;

          setSaveOk(false);
          setSelectedPlaceId(placeId);
          setSelectedLabel(place?.name || place?.formatted_address || "");

          if (place?.geometry?.location) {
            map.setCenter(place.geometry.location);
            map.setZoom(16);
            marker.setPosition(place.geometry.location);
          }

          onPlaceIdChange(placeId);

          // Persist immediately so Square OAuth redirects don't lose this selection.
          void (async () => {
            try {
              setSaving(true);
              setError(null);
              const clientSuggestedForwardNumber = await fetchClientSuggestedForwardNumber(placeId, map);
              const resp = await fetch("/api/onboarding/save-place-id", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  restaurantId,
                  placeId,
                  clientSuggestedForwardNumber,
                }),
              });
              const payload = await resp.json().catch(() => ({}));
              if (!resp.ok) {
                throw new Error(payload?.error || "Failed to save Place ID");
              }
              const suggestedForwardNumber =
                typeof payload?.suggestedForwardNumber === "string"
                  ? payload.suggestedForwardNumber
                  : clientSuggestedForwardNumber;
              onPlaceIdSaved?.({
                suggestedForwardNumber,
                forwardNumberSource:
                  payload?.forwardNumberSource === "places_new" ||
                  payload?.forwardNumberSource === "places_legacy" ||
                  payload?.forwardNumberSource === "places_client"
                    ? payload.forwardNumberSource
                    : suggestedForwardNumber
                    ? "places_client"
                    : null,
                persistedForwardNumber: Boolean(payload?.persistedForwardNumber),
              });
              setSaveOk(true);
            } catch (e: any) {
              setSaveOk(false);
              setError(e?.message || "Failed to save Place ID");
            } finally {
              setSaving(false);
            }
          })();
        });

        mapRef.current = map;
        markerRef.current = marker;
        autocompleteRef.current = autocomplete;
      } catch (e: any) {
        setError(e?.message || "Failed to load Google Maps");
      } finally {
        setLoadingMap(false);
      }
    }

    void init();

    return () => {
      cancelled = true;
    };
  }, [apiKey, onPlaceIdChange, onPlaceIdSaved, restaurantId]);

  if (!apiKey) {
    return (
      <div className="rounded-xl border border-border p-4 bg-surface-light">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
            <MapPin className="w-4 h-4 text-primary" />
          </div>
          <div>
            <div className="font-medium text-text-primary">Google Place ID (for reviews)</div>
            <div className="text-sm text-text-muted mt-1">
              Set <code className="font-mono text-xs">NEXT_PUBLIC_GOOGLE_MAPS_API_KEY</code> to enable the Place ID picker.
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border p-4 bg-surface-light space-y-3">
      <div className="flex items-start gap-3">
        <div className="w-9 h-9 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
          <MapPin className="w-4 h-4 text-primary" />
        </div>
        <div className="flex-1">
          <div className="font-medium text-text-primary">Google Place ID (for reviews)</div>
          <div className="text-sm text-text-muted mt-1">
            Search your restaurant and select the correct listing. We’ll store the Place ID for automated review requests later.
          </div>
        </div>
        <div className="shrink-0">
          {saving || loadingMap ? (
            <span className="inline-flex items-center gap-2 text-xs text-text-muted">
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              {loadingMap ? "Loading map..." : "Saving..."}
            </span>
          ) : saveOk ? (
            <span className="inline-flex items-center gap-1 text-xs text-success">
              <Check className="w-3.5 h-3.5" />
              Saved
            </span>
          ) : null}
        </div>
      </div>

      <div className="space-y-2">
        <label className="label" htmlFor="google_place_search">
          Restaurant search
        </label>
        <input
          id="google_place_search"
          ref={inputRef}
          className="input"
          placeholder="Type your restaurant name and select the correct place..."
        />
        {selectedPlaceId && selectedLabel && (
          <div className="text-xs text-text-muted">
            Selected: <span className="text-text-secondary">{selectedLabel}</span>
          </div>
        )}
        {error && <div className="text-xs text-error">{error}</div>}
      </div>

      <div
        ref={mapElRef}
        className="w-full rounded-xl border border-border overflow-hidden"
        style={{ height: 240 }}
      />
    </div>
  );
}
