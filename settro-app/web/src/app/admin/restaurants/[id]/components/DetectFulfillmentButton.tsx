"use client";

import { useState } from "react";
import { Truck, Store, Save, Check } from "lucide-react";

interface FulfillmentSettingsProps {
  restaurantId: string;
  orderingUrl: string | null;
  currentModes: string[] | null;
}

export default function DetectFulfillmentButton({
  restaurantId,
  currentModes,
}: FulfillmentSettingsProps) {
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [pickupEnabled, setPickupEnabled] = useState(
    currentModes?.includes("pickup") ?? true
  );
  const [deliveryEnabled, setDeliveryEnabled] = useState(
    currentModes?.includes("delivery") ?? false
  );
  const [error, setError] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    setError(null);
    setSaved(false);

    const modes: string[] = [];
    if (pickupEnabled) modes.push("pickup");
    if (deliveryEnabled) modes.push("delivery");

    if (modes.length === 0) {
      setError("At least one fulfillment mode must be enabled");
      setSaving(false);
      return;
    }

    try {
      const response = await fetch(
        `/api/admin/restaurants/${restaurantId}`,
        {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
          },
          body: JSON.stringify({
            fulfillment_modes: modes,
          }),
        }
      );

      if (!response.ok) {
        const data = await response.json();
        setError(data.error || "Failed to save");
      } else {
        setSaved(true);
        setTimeout(() => setSaved(false), 2000);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setSaving(false);
    }
  };

  const hasChanges = () => {
    const currentPickup = currentModes?.includes("pickup") ?? true;
    const currentDelivery = currentModes?.includes("delivery") ?? false;

    return (
      pickupEnabled !== currentPickup ||
      deliveryEnabled !== currentDelivery
    );
  };

  return (
    <div className="space-y-3">
      <div className="flex items-center gap-2 mb-2">
        <Truck className="w-4 h-4 text-text-muted" />
        <p className="text-xs text-text-muted font-medium">Fulfillment Modes</p>
      </div>

      {/* Toggle buttons */}
      <div className="flex gap-2">
        <button
          onClick={() => setPickupEnabled(!pickupEnabled)}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors ${
            pickupEnabled
              ? "bg-primary/10 border-primary text-primary"
              : "bg-surface-light border-border text-text-muted hover:border-text-muted"
          }`}
        >
          <Store className="w-4 h-4" />
          Pickup
          {pickupEnabled && <Check className="w-3 h-3" />}
        </button>
        <button
          onClick={() => setDeliveryEnabled(!deliveryEnabled)}
          className={`flex items-center gap-2 px-3 py-2 rounded-lg border text-sm transition-colors ${
            deliveryEnabled
              ? "bg-primary/10 border-primary text-primary"
              : "bg-surface-light border-border text-text-muted hover:border-text-muted"
          }`}
        >
          <Truck className="w-4 h-4" />
          Delivery
          {deliveryEnabled && <Check className="w-3 h-3" />}
        </button>
      </div>

      {/* Save button */}
      {hasChanges() && (
        <button
          onClick={handleSave}
          disabled={saving}
          className="btn btn-sm btn-primary flex items-center gap-2"
        >
          {saved ? (
            <>
              <Check className="w-4 h-4" />
              Saved!
            </>
          ) : (
            <>
              <Save className={`w-4 h-4 ${saving ? "animate-pulse" : ""}`} />
              {saving ? "Saving..." : "Save Changes"}
            </>
          )}
        </button>
      )}

      {/* Error message */}
      {error && (
        <div className="p-2 rounded text-xs bg-error/10 text-error">
          {error}
        </div>
      )}
    </div>
  );
}
