"use client";

import { useState, useEffect, use, useRef, useCallback, useMemo, useId } from "react";
import { CreditCard, Loader2, ShieldCheck, Clock, AlertCircle, CheckCircle } from "lucide-react";
import {
  type AddressSuggestionOption,
  getCitySuggestionOptions,
  getCountrySuggestionOptions,
  getUSStateSuggestionOptions,
  normalizeBillingCity,
  normalizeCountryCode,
  normalizeUSStateCode,
} from "@/lib/billing-address";

interface OrderDetails {
  orderId: string;
  restaurantName: string;
  items: Array<{
    name: string;
    quantity: number;
    price_cents: number;
  }>;
  subtotal_cents: number;
  tax_cents: number;
  total_cents: number;
  fulfillment_type: "pickup" | "delivery";
  requires_phone?: boolean;
  ordering_site_type?: string;
  square?: {
    app_id: string | null;
    location_id: string;
    environment: string;
  } | null;
  clover?: {
    merchant_id: string;
    api_access_key: string;
    environment: string;
    apple_pay_session_identifier?: string;
  } | null;
}

interface SquareBillingAddress {
  addressLine1: string;
  addressLine2: string;
  city: string;
  state: string;
  postalCode: string;
  countryCode: string;
}

interface CloverBillingAddress {
  city: string;
  state: string;
  countryCode: string;
}

type CloverWalletBillingAddress = {
  addressLine1?: string;
  addressLine2?: string;
  locality?: string;
  administrativeDistrictLevel1?: string;
  postalCode?: string;
  country?: string;
};

// Tip options as percentages
const TIP_OPTIONS = [
  { label: "15%", percentage: 15 },
  { label: "20%", percentage: 20 },
  { label: "22%", percentage: 22 },
  { label: "Custom", percentage: null },
];

type PaymentStatus = "form" | "processing" | "success" | "error";

function normalizeBuyerPhoneForProviders(rawValue: string, defaultCountryCode = "1"): string | null {
  const raw = String(rawValue || "").trim();
  if (!raw) return null;

  const startsWithPlus = raw.startsWith("+");
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return null;

  if (startsWithPlus) {
    if (digits.length < 9 || digits.length > 16) return null;
    return `+${digits}`;
  }

  if (digits.length === 10) {
    return `+${defaultCountryCode}${digits}`;
  }

  if (digits.length === 11 && digits.startsWith(defaultCountryCode)) {
    return `+${digits}`;
  }

  if (digits.length >= 9 && digits.length <= 16) {
    return `+${digits}`;
  }

  return null;
}

function formatBuyerPhoneInput(rawValue: string, defaultCountryCode = "1"): string {
  const raw = String(rawValue || "").trim();
  if (!raw) return "";

  const startsWithPlus = raw.startsWith("+");
  const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return "";

  const isUsStyle =
    digits.length <= 11 && (!startsWithPlus || digits.startsWith(defaultCountryCode));

  if (!isUsStyle) {
    return startsWithPlus ? `+${digits}` : digits;
  }

  const nationalDigits =
    digits.length > 10 && digits.startsWith(defaultCountryCode)
      ? digits.slice(1, 11)
      : digits.slice(0, 10);

  if (nationalDigits.length <= 3) {
    return nationalDigits.length > 0 ? `(${nationalDigits}` : "";
  }
  if (nationalDigits.length <= 6) {
    return `(${nationalDigits.slice(0, 3)}) ${nationalDigits.slice(3)}`;
  }
  return `(${nationalDigits.slice(0, 3)}) ${nationalDigits.slice(3, 6)}-${nationalDigits.slice(6)}`;
}

function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  const timeoutPromise = new Promise<T>((_, reject) => {
    timeoutId = setTimeout(() => reject(new Error(label)), timeoutMs);
  });

  return Promise.race([promise, timeoutPromise]).finally(() => {
    if (timeoutId) clearTimeout(timeoutId);
  }) as Promise<T>;
}

function normalizeCloverWalletBillingAddress(input: unknown): CloverWalletBillingAddress | null {
  if (!input || typeof input !== "object") return null;
  const value = input as Record<string, unknown>;
  const toStringOrNull = (raw: unknown): string | null => {
    if (typeof raw !== "string") return null;
    const trimmed = raw.trim();
    return trimmed.length > 0 ? trimmed : null;
  };

  const addressLine1 = toStringOrNull(value.address_line1) || toStringOrNull(value.addressLine1);
  const addressLine2 = toStringOrNull(value.address_line2) || toStringOrNull(value.addressLine2);
  const locality = toStringOrNull(value.address_city) || toStringOrNull(value.locality) || toStringOrNull(value.city);
  const rawState =
    toStringOrNull(value.address_state) ||
    toStringOrNull(value.administrativeDistrictLevel1) ||
    toStringOrNull(value.state);
  const postalCode = toStringOrNull(value.address_zip) || toStringOrNull(value.postalCode);
  const country = (
    toStringOrNull(value.address_country) ||
    toStringOrNull(value.country) ||
    toStringOrNull(value.countryCode) ||
    ""
  ).toUpperCase() || null;
  const administrativeDistrictLevel1 =
    country === "US" && rawState && /^[a-z]{2}$/i.test(rawState) ? rawState.toUpperCase() : rawState;

  const normalized: CloverWalletBillingAddress = {
    ...(addressLine1 ? { addressLine1 } : {}),
    ...(addressLine2 ? { addressLine2 } : {}),
    ...(locality ? { locality } : {}),
    ...(administrativeDistrictLevel1 ? { administrativeDistrictLevel1 } : {}),
    ...(postalCode ? { postalCode } : {}),
    ...(country ? { country } : {}),
  };

  return Object.keys(normalized).length > 0 ? normalized : null;
}

interface TypeaheadInputProps {
  id: string;
  label: string;
  name: string;
  value: string;
  placeholder: string;
  autoComplete: string;
  options: AddressSuggestionOption[];
  required?: boolean;
  className?: string;
  inputMode?: React.HTMLAttributes<HTMLInputElement>["inputMode"];
  autoCapitalize?: string;
  spellCheck?: boolean;
  onChange: (value: string) => void;
}

function TypeaheadInput({
  id,
  label,
  name,
  value,
  placeholder,
  autoComplete,
  options,
  required = false,
  className = "input w-full",
  inputMode,
  autoCapitalize,
  spellCheck,
  onChange,
}: TypeaheadInputProps) {
  const listboxId = useId();
  const blurTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const query = value.trim().toLowerCase();
  const filteredOptions = useMemo(() => {
    if (!query) return options.slice(0, 8);
    return options
      .filter((option) => option.keywords.some((keyword) => keyword.includes(query)))
      .slice(0, 8);
  }, [options, query]);

  useEffect(() => {
    return () => {
      if (blurTimerRef.current) clearTimeout(blurTimerRef.current);
    };
  }, []);

  useEffect(() => {
    if (activeIndex >= filteredOptions.length) {
      setActiveIndex(filteredOptions.length > 0 ? 0 : -1);
    }
  }, [activeIndex, filteredOptions]);

  const closeDropdown = () => {
    setIsOpen(false);
    setActiveIndex(-1);
  };

  const clearBlurTimer = () => {
    if (blurTimerRef.current) {
      clearTimeout(blurTimerRef.current);
      blurTimerRef.current = null;
    }
  };

  const openDropdown = () => {
    if (filteredOptions.length > 0) setIsOpen(true);
  };

  const commitValue = (nextValue: string) => {
    onChange(nextValue);
    closeDropdown();
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (!isOpen && (event.key === "ArrowDown" || event.key === "ArrowUp")) {
      event.preventDefault();
      openDropdown();
      setActiveIndex(0);
      return;
    }

    if (!isOpen) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => {
        if (filteredOptions.length === 0) return -1;
        if (prev < 0) return 0;
        return Math.min(prev + 1, filteredOptions.length - 1);
      });
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => {
        if (filteredOptions.length === 0) return -1;
        if (prev <= 0) return 0;
        return prev - 1;
      });
      return;
    }

    if (event.key === "Enter" && activeIndex >= 0 && activeIndex < filteredOptions.length) {
      event.preventDefault();
      commitValue(filteredOptions[activeIndex].value);
      return;
    }

    if (event.key === "Escape") {
      event.preventDefault();
      closeDropdown();
    }
  };

  return (
    <div>
      <label htmlFor={id} className="block text-sm font-medium text-text-secondary mb-1">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          name={name}
          type="text"
          value={value}
          onChange={(event) => {
            clearBlurTimer();
            onChange(event.target.value);
            setIsOpen(true);
            setActiveIndex(-1);
          }}
          onFocus={() => {
            clearBlurTimer();
            openDropdown();
          }}
          onBlur={() => {
            clearBlurTimer();
            blurTimerRef.current = setTimeout(() => closeDropdown(), 120);
          }}
          onKeyDown={handleKeyDown}
          className={className}
          placeholder={placeholder}
          autoComplete={autoComplete}
          inputMode={inputMode}
          autoCapitalize={autoCapitalize}
          spellCheck={spellCheck}
          required={required}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={isOpen && filteredOptions.length > 0}
          aria-controls={listboxId}
          aria-activedescendant={
            isOpen && activeIndex >= 0 && activeIndex < filteredOptions.length
              ? `${listboxId}-option-${activeIndex}`
              : undefined
          }
        />
        {isOpen && filteredOptions.length > 0 && (
          <ul
            id={listboxId}
            role="listbox"
            className="absolute z-20 mt-1 max-h-52 w-full overflow-y-auto rounded-lg border border-border bg-surface shadow-lg"
          >
            {filteredOptions.map((option, index) => (
              <li key={`${option.value}-${index}`} id={`${listboxId}-option-${index}`} role="option" aria-selected={index === activeIndex}>
                <button
                  type="button"
                  className={`w-full px-3 py-2 text-left text-sm ${
                    index === activeIndex
                      ? "bg-primary/20 text-text-primary"
                      : "text-text-secondary hover:bg-surface-light"
                  }`}
                  onMouseDown={(event) => event.preventDefault()}
                  onClick={() => commitValue(option.value)}
                >
                  {option.label}
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export default function PaymentPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState<PaymentStatus>("form");
  const [error, setError] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [orderDetails, setOrderDetails] = useState<OrderDetails | null>(null);
  const [orderId, setOrderId] = useState<string | null>(null);
  const [squareReady, setSquareReady] = useState(false);
  const [cloverReady, setCloverReady] = useState(false);
  const [cloverApplePayReady, setCloverApplePayReady] = useState(false);
  const [buyerEmail, setBuyerEmail] = useState("");
  const [squareBillingAddress, setSquareBillingAddress] = useState<SquareBillingAddress>({
    addressLine1: "",
    addressLine2: "",
    city: "",
    state: "",
    postalCode: "",
    countryCode: "US",
  });
  const [cloverBillingAddress, setCloverBillingAddress] = useState<CloverBillingAddress>({
    city: "",
    state: "",
    countryCode: "US",
  });
  const stateSuggestionOptions = useMemo(() => getUSStateSuggestionOptions(), []);
  const countrySuggestionOptions = useMemo(() => getCountrySuggestionOptions(), []);
  const normalizedSquareCountryForSuggestions = useMemo(
    () => normalizeCountryCode(squareBillingAddress.countryCode),
    [squareBillingAddress.countryCode],
  );
  const normalizedSquareStateForSuggestions = useMemo(
    () => normalizeUSStateCode(squareBillingAddress.state),
    [squareBillingAddress.state],
  );
  const squareCitySuggestionOptions = useMemo(
    () =>
      getCitySuggestionOptions({
        countryCode: normalizedSquareCountryForSuggestions,
        stateCode: normalizedSquareStateForSuggestions,
      }),
    [normalizedSquareCountryForSuggestions, normalizedSquareStateForSuggestions],
  );
  const normalizedCloverCountryForSuggestions = useMemo(
    () => normalizeCountryCode(cloverBillingAddress.countryCode),
    [cloverBillingAddress.countryCode],
  );
  const normalizedCloverStateForSuggestions = useMemo(
    () => normalizeUSStateCode(cloverBillingAddress.state),
    [cloverBillingAddress.state],
  );
  const cloverCitySuggestionOptions = useMemo(
    () =>
      getCitySuggestionOptions({
        countryCode: normalizedCloverCountryForSuggestions,
        stateCode: normalizedCloverStateForSuggestions,
      }),
    [normalizedCloverCountryForSuggestions, normalizedCloverStateForSuggestions],
  );

  // Phone number state (for Instagram/Facebook orders)
  const [phone, setPhone] = useState("");
  const normalizedBuyerPhone = useMemo(
    () => normalizeBuyerPhoneForProviders(phone),
    [phone]
  );

  // Tip state for delivery orders
  const [selectedTipOption, setSelectedTipOption] = useState<number | null>(20);
  const [customTipAmount, setCustomTipAmount] = useState<string>("");
  const [showCustomTip, setShowCustomTip] = useState(false);

  // ETA state
  const [estimatedPickupTime, setEstimatedPickupTime] = useState<string | null>(null);

  // Polling refs
  const pollingRef = useRef<NodeJS.Timeout | null>(null);
  const pollCountRef = useRef(0);

  // Clover hosted iFrame can fail silently in some embedded/in-app browsers.
  const [isInAppBrowser, setIsInAppBrowser] = useState(false);
  const cloverMessageCountRef = useRef(0);

  const squareCardRef = useRef<any>(null);
  const cloverRef = useRef<any>(null);
  const cloverElementsRef = useRef<any>(null);
  const cloverApplePayButtonRef = useRef<any>(null);
  const cloverElementRefs = useRef<{
    cardName?: any;
    cardNumber?: any;
    cardDate?: any;
    cardCvv?: any;
    cardPostal?: any;
    cardStreet?: any;
  } | null>(null);

  // Calculate tip amount in cents based on selection
  const calculateTipCents = (): number => {
    if (!orderDetails) return 0;
    if (showCustomTip) {
      const customAmount = parseFloat(customTipAmount) || 0;
      return Math.round(customAmount * 100);
    }
    if (selectedTipOption === null || selectedTipOption === 0) return 0;
    return Math.round((orderDetails.subtotal_cents * selectedTipOption) / 100);
  };

  const tipCents = calculateTipCents();
  const isDelivery = orderDetails?.fulfillment_type === "delivery";
  const isSquare = orderDetails?.ordering_site_type === "square";
  const isClover = orderDetails?.ordering_site_type === "clover";

  useEffect(() => {
    if (typeof navigator === "undefined") return;
    const ua = navigator.userAgent || "";
    const inApp = /FBAN|FBAV|FB_IAB|Instagram|Line\//i.test(ua);
    setIsInAppBrowser(inApp);
  }, []);

  // Stop polling
  const stopPolling = useCallback(() => {
    if (pollingRef.current) {
      clearInterval(pollingRef.current);
      pollingRef.current = null;
    }
    pollCountRef.current = 0;
  }, []);

  // Poll order status
  const pollStatus = useCallback(async () => {
    if (!orderId) return;

    pollCountRef.current += 1;

    // Max 60 polls (2 minutes at 2s intervals)
    if (pollCountRef.current > 60) {
      stopPolling();
      setStatus("error");
      setError("Order is taking longer than expected. Please check your text messages for updates.");
      return;
    }

    try {
      const response = await fetch(`/api/pay/${token}/status?orderId=${orderId}`);
      if (!response.ok) return;

      const data = await response.json();

      // Capture estimated pickup time if available
      if (data.estimatedPickupTime) {
        setEstimatedPickupTime(data.estimatedPickupTime);
      }

      if (data.status === "completed") {
        stopPolling();
        setStatus("success");
      } else if (data.status === "failed") {
        stopPolling();
        setStatus("error");
        setError("Order could not be completed. Please try again or contact the restaurant.");
      }
      // Keep polling for "placing" status
    } catch {
      // Ignore polling errors, will retry
    }
  }, [orderId, token, stopPolling]);

  // Start polling
  const startPolling = useCallback(() => {
    stopPolling();
    pollCountRef.current = 0;
    pollingRef.current = setInterval(pollStatus, 2000);
    // Also poll immediately
    pollStatus();
  }, [pollStatus, stopPolling]);

  // Cleanup on unmount
  useEffect(() => {
    return () => stopPolling();
  }, [stopPolling]);

  const loadSquareScript = useCallback(async (src: string) => {
    if (typeof window === "undefined") return;

    // If already loaded, skip.
    if ((window as any).Square) return;

    const existing = document.querySelector(`script[data-square-sdk="true"]`) as HTMLScriptElement | null;
    if (existing) {
      await new Promise<void>((resolve, reject) => {
        existing.addEventListener("load", () => resolve());
        existing.addEventListener("error", () => reject(new Error("Failed to load Square SDK")));
      });
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.defer = true;
      script.setAttribute("data-square-sdk", "true");
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load Square SDK"));
      document.head.appendChild(script);
    });
  }, []);

  const loadCloverScript = useCallback(async (src: string) => {
    if (typeof window === "undefined") return;

    if ((window as any).Clover) return;

    const existing = document.querySelector(`script[data-clover-sdk="true"]`) as HTMLScriptElement | null;
    if (existing) {
      await new Promise<void>((resolve, reject) => {
        existing.addEventListener("load", () => resolve());
        existing.addEventListener("error", () => reject(new Error("Failed to load Clover SDK")));
      });
      return;
    }

    await new Promise<void>((resolve, reject) => {
      const script = document.createElement("script");
      script.src = src;
      script.async = true;
      script.defer = true;
      script.setAttribute("data-clover-sdk", "true");
      script.onload = () => resolve();
      script.onerror = () => reject(new Error("Failed to load Clover SDK"));
      document.head.appendChild(script);
    });
  }, []);

  // Initialize Square Web Payments SDK when needed
  useEffect(() => {
    const initSquare = async () => {
      if (!isSquare || status !== "form") return;
      const appId = orderDetails?.square?.app_id;
      const locationId = orderDetails?.square?.location_id;
      const env = String(orderDetails?.square?.environment || "").toLowerCase();
      if (!appId || !locationId) return;

      try {
        setSquareReady(false);
        const scriptSrc =
          env === "sandbox"
            ? "https://sandbox.web.squarecdn.com/v1/square.js"
            : "https://web.squarecdn.com/v1/square.js";

        await loadSquareScript(scriptSrc);

        const Square = (window as any).Square;
        if (!Square?.payments) {
          throw new Error("Square payments SDK not available");
        }

        const payments = await Square.payments(appId, locationId);
        const card = await payments.card();
        await card.attach("#square-card-container");
        squareCardRef.current = card;
        setSquareReady(true);
      } catch (err) {
        console.error("Square init error:", err);
        setError("Unable to load secure card form. Please refresh and try again.");
      }
    };

    initSquare();
  }, [isSquare, loadSquareScript, orderDetails?.square?.app_id, orderDetails?.square?.location_id, orderDetails?.square?.environment, status]);

  // Initialize Clover Hosted iFrame tokenization when needed
  useEffect(() => {
    const initClover = async () => {
      if (!isClover || status !== "form") return;
      const merchantId = orderDetails?.clover?.merchant_id;
      const apiAccessKey = orderDetails?.clover?.api_access_key;
      const env = String(orderDetails?.clover?.environment || "").toLowerCase();
      if (!merchantId || !apiAccessKey) return;

      try {
        setCloverReady(false);
        setCloverApplePayReady(false);
        const scriptSrc =
          env === "sandbox"
            ? "https://checkout.sandbox.dev.clover.com/sdk.js"
            : "https://checkout.clover.com/sdk.js";

        await loadCloverScript(scriptSrc);

        const Clover = (window as any).Clover;
        if (!Clover) {
          throw new Error("Clover SDK not available");
        }

        const handleCloverMessage = (event: MessageEvent) => {
          try {
            const origin = String(event.origin || "");
            if (!origin.includes("clover.com")) return;
            cloverMessageCountRef.current += 1;
          } catch {
            // ignore
          }
        };
        window.addEventListener("message", handleCloverMessage);

        const clover = new Clover(apiAccessKey, { merchantId });
        cloverRef.current = clover;

        const elements = clover.elements();
        cloverElementsRef.current = elements;
        // Clover supports a simple CSS-in-JS style object as the second parameter.
        // Use explicit height/line-height and horizontal padding so placeholders/values
        // are visually centered inside our 48px containers.
        const styles = {
          body: {
            fontFamily:
              "ui-sans-serif, system-ui, -apple-system, Segoe UI, Roboto, Helvetica, Arial, Apple Color Emoji, Segoe UI Emoji",
            fontSize: "16px",
          },
          input: {
            fontSize: "16px",
            height: "48px",
            lineHeight: "48px",
            padding: "0 14px",
          },
        };

        // Keep element instances referenced. Some hosted-field SDKs behave poorly if element
        // instances are not retained (even though the iframes remain mounted).
        const cardName = elements.create("CARD_NAME", styles);
        const cardNumber = elements.create("CARD_NUMBER", styles);
        const cardDate = elements.create("CARD_DATE", styles);
        const cardCvv = elements.create("CARD_CVV", styles);
        const cardPostal = elements.create("CARD_POSTAL_CODE", styles);
        const cardStreet = elements.create("CARD_STREET_ADDRESS", styles);

        cardName.mount("#clover-card-name");
        cardNumber.mount("#clover-card-number");
        cardDate.mount("#clover-card-date");
        cardCvv.mount("#clover-card-cvv");
        cardPostal.mount("#clover-card-postal");
        cardStreet.mount("#clover-card-street");

        cloverElementRefs.current = { cardName, cardNumber, cardDate, cardCvv, cardPostal, cardStreet };

        const applePaySessionIdentifier = String(orderDetails?.clover?.apple_pay_session_identifier || merchantId || "").trim();
        const applePaySupported =
          !isInAppBrowser &&
          typeof (window as any).ApplePaySession !== "undefined" &&
          typeof (window as any).ApplePaySession?.canMakePayments === "function" &&
          Boolean((window as any).ApplePaySession.canMakePayments()) &&
          applePaySessionIdentifier.length > 0 &&
          typeof clover.createApplePaymentRequest === "function";

        if (applePaySupported) {
          try {
            const applePayRequest = clover.createApplePaymentRequest({
              amount: orderDetails?.total_cents || 0,
              countryCode: "US",
              currencyCode: "USD",
            });
            const paymentRequestAppleButton = elements.create("PAYMENT_REQUEST_BUTTON_APPLE_PAY", {
              applePaymentRequest: applePayRequest,
              sessionIdentifier: applePaySessionIdentifier,
            });
            paymentRequestAppleButton.mount("#clover-apple-pay-button");
            cloverApplePayButtonRef.current = paymentRequestAppleButton;
            setCloverApplePayReady(true);
          } catch (walletErr) {
            console.warn("Clover Apple Pay init skipped:", walletErr);
            setCloverApplePayReady(false);
          }
        }

        setCloverReady(true);

        return () => {
          window.removeEventListener("message", handleCloverMessage);
        };
      } catch (err) {
        console.error("Clover init error:", err);
        setError("Unable to load secure card form. Please refresh and try again.");
      }
    };

    const cleanupPromise = initClover();
    return () => {
      Promise.resolve(cleanupPromise)
        .then((cleanup) => {
          if (typeof cleanup === "function") cleanup();
        })
        .catch(() => {});
    };
  }, [
    isClover,
    isInAppBrowser,
    loadCloverScript,
    orderDetails?.clover?.merchant_id,
    orderDetails?.clover?.api_access_key,
    orderDetails?.clover?.environment,
    orderDetails?.clover?.apple_pay_session_identifier,
    orderDetails?.total_cents,
    status,
  ]);

  useEffect(() => {
    if (!isClover || !cloverApplePayReady || !cloverRef.current) return;
    if (typeof cloverRef.current.updateApplePaymentRequest !== "function") return;

    try {
      cloverRef.current.updateApplePaymentRequest({
        amount: orderDetails ? orderDetails.total_cents + (isDelivery ? tipCents : 0) : 0,
        countryCode: "US",
        currencyCode: "USD",
      });
    } catch (err) {
      console.warn("Clover Apple Pay update skipped:", err);
    }
  }, [cloverApplePayReady, isClover, isDelivery, orderDetails, tipCents]);

  useEffect(() => {
    if (!isClover || status !== "form") return;

    const handleApplePaymentMethod = async (event: Event) => {
      const detail = (event as CustomEvent)?.detail || {};
      const tokenReceived = detail?.tokenRecieved || detail?.tokenReceived || null;
      const tokenValue =
        typeof tokenReceived?.id === "string" && tokenReceived.id.trim().length > 0
          ? tokenReceived.id.trim()
          : null;

      if (!cloverRef.current || !tokenValue) {
        try {
          await Promise.resolve(cloverRef.current?.updateApplePaymentStatus?.("failed"));
        } catch {
          // ignore
        }
        setError("Apple Pay did not return a usable payment token. Please try again or use card entry.");
        setStatus("form");
        setIsSubmitting(false);
        return;
      }

      setError(null);
      setIsSubmitting(true);

      try {
        const walletBillingAddress = normalizeCloverWalletBillingAddress(tokenReceived?.wallet);
        const walletEmail = typeof detail?.customerEmail === "string" ? detail.customerEmail.trim() : "";
        const effectiveBuyerEmail = walletEmail || buyerEmail.trim();

        if (!effectiveBuyerEmail || !effectiveBuyerEmail.includes("@")) {
          throw new Error("Apple Pay did not provide an email address. Please enter your email address and try again.");
        }

        if (orderDetails?.requires_phone && !normalizedBuyerPhone) {
          throw new Error("Please enter a valid phone number");
        }

        const response = await fetch(`/api/pay/${token}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clover_source: tokenValue,
            clover_wallet: "apple_pay",
            buyerEmailAddress: effectiveBuyerEmail,
            driver_tip_cents: isDelivery ? tipCents : null,
            billingAddress: walletBillingAddress,
            ...(orderDetails?.requires_phone && normalizedBuyerPhone
              ? { phone: normalizedBuyerPhone }
              : {}),
          }),
        });

        const data = await response.json();
        if (!response.ok) {
          const msg = data?.error || "Payment failed. Please try again.";
          throw new Error(data?.requestId ? `${msg} (ref: ${data.requestId})` : msg);
        }

        await Promise.resolve(cloverRef.current.updateApplePaymentStatus("success"));
        setBuyerEmail((prev) => prev || effectiveBuyerEmail);
        setOrderId(data.orderId);
        setStatus("processing");
        startPolling();
      } catch (err) {
        try {
          await Promise.resolve(cloverRef.current.updateApplePaymentStatus("failed"));
        } catch {
          // ignore
        }
        setError(err instanceof Error ? err.message : "Payment failed. Please try again.");
        setStatus("form");
      } finally {
        setIsSubmitting(false);
      }
    };

    const handleApplePaymentMethodEnd = (event: Event) => {
      const detail = (event as CustomEvent)?.detail || {};
      if (detail?.status === "session_cancelled") {
        setIsSubmitting(false);
      }
    };

    window.addEventListener("paymentMethod", handleApplePaymentMethod);
    window.addEventListener("paymentMethodEnd", handleApplePaymentMethodEnd);
    return () => {
      window.removeEventListener("paymentMethod", handleApplePaymentMethod);
      window.removeEventListener("paymentMethodEnd", handleApplePaymentMethodEnd);
    };
  }, [buyerEmail, isClover, isDelivery, normalizedBuyerPhone, orderDetails?.requires_phone, startPolling, status, tipCents, token]);

  // Fetch order details on mount
  useEffect(() => {
    const fetchOrderDetails = async () => {
      try {
        const response = await fetch(`/api/pay/${token}`);

        if (!response.ok) {
          if (response.status === 404) {
            setError("This payment link has expired or is invalid.");
          } else {
            setError("Unable to load order details. Please try again.");
          }
          setStatus("error");
          setLoading(false);
          return;
        }

        const data = await response.json();
        setOrderDetails(data);
        setOrderId(data.orderId);
        setLoading(false);
      } catch {
        setError("Unable to load order details. Please check your connection.");
        setStatus("error");
        setLoading(false);
      }
    };

    fetchOrderDetails();
  }, [token]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setIsSubmitting(true);

    try {
      if (!isSquare && !isClover) {
        throw new Error("This restaurant is not connected for in-app payments. Please contact the restaurant.");
      }

      if (isSquare) {
        if (!squareCardRef.current || !squareReady) {
          throw new Error("Secure card form is still loading. Please try again.");
        }
        if (!buyerEmail.trim() || !buyerEmail.includes("@")) {
          throw new Error("Please enter a valid email address");
        }
        if (orderDetails?.requires_phone) {
          if (!normalizedBuyerPhone) {
            throw new Error("Please enter a valid phone number");
          }
        }
        const billingAddressLine1 = squareBillingAddress.addressLine1.trim();
        const billingAddressLine2 = squareBillingAddress.addressLine2.trim();
        const billingCity = normalizeBillingCity(squareBillingAddress.city);
        const billingPostalCode = squareBillingAddress.postalCode.trim();
        const billingCountryCode = normalizeCountryCode(squareBillingAddress.countryCode);
        const normalizedUSStateCode = normalizeUSStateCode(squareBillingAddress.state);
        const billingState =
          billingCountryCode === "US"
            ? normalizedUSStateCode || ""
            : squareBillingAddress.state.trim();

        if (!billingCountryCode) {
          throw new Error("Please enter a valid 2-letter billing country code (for example, US)");
        }
        if (billingCountryCode === "US" && !normalizedUSStateCode) {
          throw new Error("Please enter a valid US state abbreviation (for example, NY)");
        }
        if (!billingAddressLine1 || !billingCity || !billingState || !billingPostalCode) {
          throw new Error("Please enter your full billing address");
        }

        setSquareBillingAddress((prev) => ({
          ...prev,
          city: billingCity,
          state: billingState,
          countryCode: billingCountryCode,
        }));

        const finalAmountCents = (orderDetails?.total_cents || 0) + (isDelivery ? tipCents : 0);
        const finalAmount = (finalAmountCents / 100).toFixed(2);
        const billingContact: Record<string, unknown> = {
          ...(buyerEmail.trim() ? { email: buyerEmail.trim() } : {}),
          ...(normalizedBuyerPhone ? { phone: normalizedBuyerPhone } : {}),
          addressLines: billingAddressLine2
            ? [billingAddressLine1, billingAddressLine2]
            : [billingAddressLine1],
          city: billingCity,
          state: billingState,
          postalCode: billingPostalCode,
          countryCode: billingCountryCode,
        };

        const verificationDetails = {
          amount: finalAmount,
          currencyCode: "USD",
          intent: "CHARGE",
          customerInitiated: true,
          sellerKeyedIn: false,
          ...(Object.keys(billingContact).length > 0 ? { billingContact } : {}),
        };

        const result = await squareCardRef.current.tokenize(verificationDetails);
        if (!result || result.status !== "OK") {
          const msg = result?.errors?.[0]?.message || "Card tokenization failed";
          throw new Error(msg);
        }

        const response = await fetch(`/api/pay/${token}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sourceId: result.token,
            buyerEmailAddress: buyerEmail.trim(),
            driver_tip_cents: isDelivery ? tipCents : null,
            billingAddress: {
              addressLine1: billingAddressLine1,
              ...(billingAddressLine2 ? { addressLine2: billingAddressLine2 } : {}),
              locality: billingCity,
              administrativeDistrictLevel1: billingState,
              postalCode: billingPostalCode,
              country: billingCountryCode,
            },
            ...(orderDetails?.requires_phone && normalizedBuyerPhone
              ? { phone: normalizedBuyerPhone }
              : {}),
          }),
        });

	        const data = await response.json();
	        if (!response.ok) {
	          const msg = data?.error || "Payment failed. Please try again.";
	          throw new Error(data?.requestId ? `${msg} (ref: ${data.requestId})` : msg);
	        }

	        setOrderId(data.orderId);
	        setStatus("processing");
	        startPolling();
	        return;
	      }

      if (isClover) {
        if (!cloverRef.current || !cloverReady) {
          throw new Error("Secure card form is still loading. Please try again.");
        }
        if (!buyerEmail.trim() || !buyerEmail.includes("@")) {
          throw new Error("Please enter a valid email address");
        }
        if (orderDetails?.requires_phone) {
          if (!normalizedBuyerPhone) {
            throw new Error("Please enter a valid phone number");
          }
        }
        const cloverCity = normalizeBillingCity(cloverBillingAddress.city);
        const cloverCountryCode = normalizeCountryCode(cloverBillingAddress.countryCode);
        const cloverNormalizedUSStateCode = normalizeUSStateCode(cloverBillingAddress.state);
        const cloverState =
          cloverCountryCode === "US"
            ? cloverNormalizedUSStateCode || ""
            : cloverBillingAddress.state.trim();

        if (!cloverCountryCode) {
          throw new Error("Please enter a valid 2-letter billing country code (for example, US)");
        }
        if (cloverCountryCode === "US" && !cloverNormalizedUSStateCode) {
          throw new Error("Please enter a valid US state abbreviation (for example, NY)");
        }
        if (!cloverCity || !cloverState) {
          throw new Error("Please enter your billing city, state, and country");
        }

        setCloverBillingAddress((prev) => ({
          ...prev,
          city: cloverCity,
          state: cloverState,
          countryCode: cloverCountryCode,
        }));

        // Pre-validate hosted field state when available. This avoids calling createToken()
        // when fields are incomplete, which can otherwise appear to "hang" in some browsers.
        const elState =
          cloverElementsRef.current && typeof cloverElementsRef.current.getElementState === "function"
            ? cloverElementsRef.current.getElementState()
            : null;
        if (elState && typeof elState === "object") {
          const states: any[] = [];
          for (const key of Object.keys(elState)) {
            const s = (elState as any)[key];
            if (s && typeof s === "object") states.push({ key, ...s });
          }

          const firstError = states.find((s) => typeof s?.error === "string" && s.error.trim().length > 0);
          if (firstError?.error) {
            throw new Error(firstError.error);
          }

          // Require Clover-recommended hosted fields for card + AVS checks.
          const requiredFields = new Set([
            "CARD_NAME",
            "CARD_NUMBER",
            "CARD_DATE",
            "CARD_CVV",
            "CARD_POSTAL_CODE",
            "CARD_STREET_ADDRESS",
          ]);
          const required = states.filter((s) => requiredFields.has(String(s.key || "").toUpperCase()));
          if (required.length > 0 && required.some((s) => s?.touched === false)) {
            throw new Error("Please complete your card and billing details.");
          }
        }

        // Clover tokenization can hang if the hosted iFrame fails to respond (misconfig/blocked/in-app browser).
        // Ensure we always return control to the user instead of spinning forever.
        let tokenizeResult: any;
        try {
          tokenizeResult = await withTimeout(
            Promise.resolve(cloverRef.current.createToken()),
            20_000,
            "Secure card tokenization timed out. Please refresh and try again."
          );
        } catch (tokenizeErr: any) {
          if (String(tokenizeErr?.message || "").includes("Secure card tokenization timed out")) {
            const clientRequestId =
              globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(16).slice(2)}`;

            fetch(`/api/pay/${token}/tokenize-timeout`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                clientRequestId,
                isInAppBrowser,
                userAgent: typeof navigator !== "undefined" ? navigator.userAgent : null,
                cloverEnv: String(orderDetails?.clover?.environment || ""),
                cloverScriptSrc: String(orderDetails?.clover?.environment || "").toLowerCase() === "sandbox"
                  ? "https://checkout.sandbox.dev.clover.com/sdk.js"
                  : "https://checkout.clover.com/sdk.js",
                messageCount: cloverMessageCountRef.current,
                hasIntermediateIframe: Boolean(document.querySelector('iframe[title="INTERMEDIATE"]')),
                hasCardNameIframe: Boolean(document.querySelector("#clover-card-name iframe")),
                hasCardNumberIframe: Boolean(document.querySelector("#clover-card-number iframe")),
                hasCardDateIframe: Boolean(document.querySelector("#clover-card-date iframe")),
                hasCardCvvIframe: Boolean(document.querySelector("#clover-card-cvv iframe")),
                hasCardPostalIframe: Boolean(document.querySelector("#clover-card-postal iframe")),
                hasCardStreetIframe: Boolean(document.querySelector("#clover-card-street iframe")),
              }),
            }).catch(() => {});

            const hint = isInAppBrowser
              ? " If you opened this link inside Messenger/Instagram, use the menu to open it in Safari/Chrome and try again."
              : "";
            throw new Error(`Secure card tokenization timed out. Please refresh and try again.${hint} (ref: ${clientRequestId})`);
          }
          throw tokenizeErr;
        }

        // Clover SDK response shapes can vary (string token vs object token).
        const tokenValue =
          typeof (tokenizeResult as any)?.token === "string"
            ? (tokenizeResult as any).token
            : typeof (tokenizeResult as any)?.token?.id === "string"
              ? (tokenizeResult as any).token.id
              : null;

        const tokenErrors = (tokenizeResult as any)?.errors;
        if (tokenErrors) {
          // Docs show errors as an object keyed by element; older samples show arrays.
          const first =
            Array.isArray(tokenErrors)
              ? tokenErrors[0]
              : typeof tokenErrors === "object"
                ? (Object.values(tokenErrors as any)[0] as any)
                : null;
          const msg =
            typeof first?.message === "string" ? first.message :
            typeof first?.error === "string" ? first.error :
            typeof first === "string" ? first :
            "Card tokenization failed";
          throw new Error(msg);
        }

	        if (!tokenValue) {
	          throw new Error("Card tokenization failed");
	        }

	        const response = await fetch(`/api/pay/${token}`, {
	          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            clover_source: tokenValue,
            buyerEmailAddress: buyerEmail.trim(),
            driver_tip_cents: isDelivery ? tipCents : null,
            billingAddress: {
              locality: cloverCity,
              administrativeDistrictLevel1: cloverState,
              country: cloverCountryCode,
            },
            ...(orderDetails?.requires_phone && normalizedBuyerPhone
              ? { phone: normalizedBuyerPhone }
              : {}),
          }),
        });

	        const data = await response.json();
	        if (!response.ok) {
	          const msg = data?.error || "Payment failed. Please try again.";
	          throw new Error(data?.requestId ? `${msg} (ref: ${data.requestId})` : msg);
	        }

	        setOrderId(data.orderId);
	        setStatus("processing");
	        startPolling();
	        return;
	      }

      throw new Error("Unsupported payment provider.");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Payment failed. Please try again.");
      setStatus("form");
    } finally {
      setIsSubmitting(false);
    }
  };

  // Loading state
  if (loading) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="bg-surface-light rounded-2xl p-8 text-center max-w-md w-full">
          <Loader2 className="w-8 h-8 animate-spin text-primary mx-auto" />
          <p className="text-text-secondary mt-4">Loading order details...</p>
        </div>
      </div>
    );
  }

  // Initial error state (no order loaded)
  if (status === "error" && !orderDetails) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="bg-surface-light rounded-2xl p-8 text-center max-w-md w-full">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-error/10 flex items-center justify-center">
            <AlertCircle className="w-8 h-8 text-error" />
          </div>
          <h1 className="text-xl font-bold text-text-primary mb-2">Payment Link Expired</h1>
          <p className="text-text-secondary">{error}</p>
          <p className="text-text-muted text-sm mt-4">
            Please text your order again to get a new payment link.
          </p>
        </div>
      </div>
    );
  }

  // Processing state (after payment submitted, polling for status)
  if (status === "processing") {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="bg-surface-light rounded-2xl p-8 text-center max-w-md w-full">
          <Loader2 className="w-10 h-10 animate-spin text-primary mx-auto" />
          <h1 className="text-xl font-bold text-text-primary mt-4 mb-2">Processing Payment</h1>
          <p className="text-text-secondary">
            Please wait while we process your order...
          </p>
          <p className="text-text-muted text-sm mt-4">
            This may take up to a minute.
          </p>
        </div>
      </div>
    );
  }

  // Success state
  if (status === "success") {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="bg-surface-light rounded-2xl p-8 text-center max-w-md w-full">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-success/10 flex items-center justify-center">
            <CheckCircle className="w-8 h-8 text-success" />
          </div>
          <h1 className="text-xl font-bold text-text-primary mb-2">Order Complete!</h1>
          <p className="text-text-secondary">
            Your order has been placed. You&apos;ll receive a confirmation text shortly.
          </p>
          {estimatedPickupTime && (
            <div className="mt-4 p-3 bg-primary/10 rounded-lg">
              <div className="flex items-center justify-center gap-2 text-primary">
                <Clock className="w-5 h-5" />
                <span className="font-semibold">{estimatedPickupTime}</span>
              </div>
            </div>
          )}
          <p className="text-text-muted text-sm mt-4">
            You can close this page.
          </p>
        </div>
      </div>
    );
  }

  // Error state (after order loaded but something failed)
  if (status === "error" && orderDetails) {
    return (
      <div className="min-h-screen bg-surface flex items-center justify-center p-4">
        <div className="bg-surface-light rounded-2xl p-8 text-center max-w-md w-full">
          <div className="w-16 h-16 mx-auto mb-4 rounded-full bg-error/10 flex items-center justify-center">
            <AlertCircle className="w-8 h-8 text-error" />
          </div>
          <h1 className="text-xl font-bold text-text-primary mb-2">Something Went Wrong</h1>
          <p className="text-text-secondary">{error}</p>
          <button
            onClick={() => {
              setStatus("form");
              setError(null);
            }}
            className="btn btn-primary mt-6"
          >
            Try Again
          </button>
        </div>
      </div>
    );
  }

  // Default: Payment form
  return (
    <div className="min-h-screen bg-surface py-8 px-4">
      <div className="max-w-md mx-auto">
        {/* Header */}
        <div className="text-center mb-6">
          <div className="w-12 h-12 mx-auto mb-3 rounded-full bg-primary/10 flex items-center justify-center">
            <CreditCard className="w-6 h-6 text-primary" />
          </div>
          <h1 className="text-xl font-bold text-text-primary">
            Complete Your Order
          </h1>
          {orderDetails && (
            <p className="text-text-secondary mt-1">{orderDetails.restaurantName}</p>
          )}
        </div>

        {/* Order Summary */}
        {orderDetails && (
          <div className="bg-surface-light rounded-xl p-4 mb-6">
            <h2 className="font-semibold text-text-primary mb-3">Order Summary</h2>
            <div className="space-y-2">
              {orderDetails.items.map((item, index) => (
                <div key={index} className="flex justify-between text-sm">
                  <span className="text-text-secondary">
                    {item.quantity}x {item.name}
                  </span>
                  <span className="text-text-primary">
                    ${(item.price_cents / 100).toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
            <div className="border-t border-border mt-3 pt-3 space-y-1">
              <div className="flex justify-between text-sm">
                <span className="text-text-muted">Subtotal</span>
                <span className="text-text-secondary">
                  ${(orderDetails.subtotal_cents / 100).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between text-sm">
                <span className="text-text-muted">Tax</span>
                <span className="text-text-secondary">
                  ${(orderDetails.tax_cents / 100).toFixed(2)}
                </span>
              </div>
              {isDelivery && (
                <div className="flex justify-between text-sm">
                  <span className="text-text-muted">Driver Tip</span>
                  <span className="text-text-secondary">
                    ${(tipCents / 100).toFixed(2)}
                  </span>
                </div>
              )}
              <div className="flex justify-between font-semibold">
                <span className="text-text-primary">Total</span>
                <span className="text-text-primary">
                  ${((orderDetails.total_cents + (isDelivery ? tipCents : 0)) / 100).toFixed(2)}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* Driver Tip Selector - Only for delivery orders */}
        {isDelivery && orderDetails && (
          <div className="bg-surface-light rounded-xl p-4 mb-6">
            <h2 className="font-semibold text-text-primary mb-3">Driver Tip</h2>
            <p className="text-sm text-text-muted mb-3">
              Show your appreciation for your delivery driver
            </p>

            {/* Tip percentage buttons */}
            <div className="grid grid-cols-4 gap-2 mb-3">
              {TIP_OPTIONS.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  onClick={() => {
                    if (option.percentage === null) {
                      setShowCustomTip(true);
                      setSelectedTipOption(null);
                    } else {
                      setShowCustomTip(false);
                      setSelectedTipOption(option.percentage);
                      setCustomTipAmount("");
                    }
                  }}
                  className={`py-2 px-3 rounded-lg text-sm font-medium transition-colors ${
                    (option.percentage === null && showCustomTip) ||
                    (option.percentage !== null && selectedTipOption === option.percentage && !showCustomTip)
                      ? "bg-primary text-white"
                      : "bg-surface border border-border text-text-secondary hover:border-primary"
                  }`}
                >
                  {option.label}
                </button>
              ))}
            </div>

            {/* No tip option */}
            <button
              type="button"
              onClick={() => {
                setShowCustomTip(false);
                setSelectedTipOption(0);
                setCustomTipAmount("");
              }}
              className={`w-full py-2 px-3 rounded-lg text-sm font-medium transition-colors mb-3 ${
                selectedTipOption === 0 && !showCustomTip
                  ? "bg-primary text-white"
                  : "bg-surface border border-border text-text-muted hover:border-primary"
              }`}
            >
              No tip
            </button>

            {/* Custom tip input */}
            {showCustomTip && (
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-text-muted">$</span>
                <input
                  type="text"
                  inputMode="decimal"
                  placeholder="0.00"
                  value={customTipAmount}
                  onChange={(e) => {
                    const value = e.target.value.replace(/[^0-9.]/g, "");
                    const parts = value.split(".");
                    if (parts.length > 2) return;
                    if (parts[1] && parts[1].length > 2) return;
                    setCustomTipAmount(value);
                  }}
                  className="input w-full pl-7"
                  autoFocus
                />
              </div>
            )}
          </div>
        )}

        {/* Expiration Notice */}
        <div className="flex items-center gap-2 text-sm text-warning bg-warning/10 rounded-lg p-3 mb-6">
          <Clock className="w-4 h-4 flex-shrink-0" />
          <span>This payment link expires in 15 minutes</span>
        </div>

        {/* Payment Form */}
        <form onSubmit={handleSubmit} className="bg-surface-light rounded-xl p-4">
          <h2 className="font-semibold text-text-primary mb-4">Payment Details</h2>

          {error && (
            <div className="bg-error/10 border border-error/20 rounded-lg p-3 mb-4">
              <p className="text-sm text-error">{error}</p>
            </div>
          )}

          <div className="space-y-4">
            {isSquare ? (
              <>
                {/* Square Card */}
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    Card
                  </label>
                  <div
                    id="square-card-container"
                    className="input w-full min-h-[48px] flex items-center"
                  />
                  <p className="text-xs text-text-muted mt-1">
                    Secure card entry powered by Square
                  </p>
                </div>

                {/* Email (still required for receipts / confirmation) */}
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    className="input w-full"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    Billing Street Address
                  </label>
                  <input
                    id="billing-address-line1"
                    name="billing-address-line1"
                    type="text"
                    autoComplete="billing address-line1"
                    placeholder="123 Main St"
                    value={squareBillingAddress.addressLine1}
                    onChange={(e) => setSquareBillingAddress((prev) => ({ ...prev, addressLine1: e.target.value }))}
                    className="input w-full"
                    autoCapitalize="words"
                    required
                  />
                </div>

                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    Apt, Suite, etc. (Optional)
                  </label>
                  <input
                    id="billing-address-line2"
                    name="billing-address-line2"
                    type="text"
                    autoComplete="billing address-line2"
                    placeholder="Apartment 2B"
                    value={squareBillingAddress.addressLine2}
                    onChange={(e) => setSquareBillingAddress((prev) => ({ ...prev, addressLine2: e.target.value }))}
                    className="input w-full"
                    autoCapitalize="words"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <TypeaheadInput
                    id="billing-city"
                    label="City"
                    name="billing-city"
                    value={squareBillingAddress.city}
                    placeholder="Rochester"
                    autoComplete="billing address-level2"
                    options={squareCitySuggestionOptions}
                    required
                    autoCapitalize="words"
                    onChange={(nextValue) => setSquareBillingAddress((prev) => ({ ...prev, city: nextValue }))}
                  />
                  <TypeaheadInput
                    id="billing-state"
                    label="State"
                    name="billing-state"
                    value={squareBillingAddress.state}
                    placeholder="NY"
                    autoComplete="billing address-level1"
                    options={stateSuggestionOptions}
                    required
                    autoCapitalize="characters"
                    spellCheck={false}
                    onChange={(nextValue) => setSquareBillingAddress((prev) => ({ ...prev, state: nextValue }))}
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="block text-sm font-medium text-text-secondary mb-1">
                      ZIP/Postal Code
                    </label>
                    <input
                      id="billing-postal-code"
                      name="billing-postal-code"
                      type="text"
                      autoComplete="billing postal-code"
                      placeholder="33101"
                      value={squareBillingAddress.postalCode}
                      onChange={(e) => setSquareBillingAddress((prev) => ({ ...prev, postalCode: e.target.value }))}
                      className="input w-full"
                      autoCapitalize="characters"
                      spellCheck={false}
                      required
                    />
                  </div>
                  <TypeaheadInput
                    id="billing-country"
                    label="Country"
                    name="billing-country"
                    value={squareBillingAddress.countryCode}
                    placeholder="US"
                    autoComplete="billing country"
                    options={countrySuggestionOptions}
                    required
                    autoCapitalize="characters"
                    spellCheck={false}
                    onChange={(nextValue) => setSquareBillingAddress((prev) => ({ ...prev, countryCode: nextValue }))}
                    className="input w-full uppercase"
                  />
                </div>
              </>
            ) : isClover ? (
              <>
                {cloverApplePayReady && (
                  <div className="space-y-3">
                    <div>
                      <label className="block text-sm font-medium text-text-secondary mb-1">
                        Apple Pay
                      </label>
                      <div
                        id="clover-apple-pay-button"
                        className="h-11 min-h-8 w-full min-w-[200px] overflow-hidden rounded-md"
                      />
                      <p className="text-xs text-text-muted mt-1">
                        Available on supported Safari and Apple Pay devices.
                      </p>
                    </div>
                    <div className="flex items-center gap-3">
                      <div className="h-px flex-1 bg-border" />
                      <span className="text-[11px] font-medium uppercase tracking-[0.18em] text-text-muted">
                        Or pay with card
                      </span>
                      <div className="h-px flex-1 bg-border" />
                    </div>
                  </div>
                )}

                {/* Clover Card */}
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    Card
                  </label>
                  <div className="grid grid-cols-1 gap-3">
                    <div id="clover-card-name" className="hosted-card-field w-full" />
                    <div id="clover-card-number" className="hosted-card-field w-full" />
                    <div id="clover-card-street" className="hosted-card-field w-full" />
                    <div className="grid grid-cols-3 gap-3">
                      <div id="clover-card-date" className="hosted-card-field w-full" />
                      <div id="clover-card-cvv" className="hosted-card-field w-full" />
                      <div id="clover-card-postal" className="hosted-card-field w-full" />
                    </div>
                  </div>
                  <p className="text-xs text-text-muted mt-1">
                    Secure card entry powered by Clover
                  </p>
                </div>

                {/* Email (still required for receipts / confirmation) */}
                <div>
                  <label className="block text-sm font-medium text-text-secondary mb-1">
                    Email Address
                  </label>
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="you@example.com"
                    value={buyerEmail}
                    onChange={(e) => setBuyerEmail(e.target.value)}
                    className="input w-full"
                    required
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <TypeaheadInput
                    id="clover-billing-city"
                    label="Billing City"
                    name="clover-billing-city"
                    value={cloverBillingAddress.city}
                    placeholder="Rochester"
                    autoComplete="billing address-level2"
                    options={cloverCitySuggestionOptions}
                    required
                    autoCapitalize="words"
                    onChange={(nextValue) => setCloverBillingAddress((prev) => ({ ...prev, city: nextValue }))}
                  />
                  <TypeaheadInput
                    id="clover-billing-state"
                    label="Billing State"
                    name="clover-billing-state"
                    value={cloverBillingAddress.state}
                    placeholder="NY"
                    autoComplete="billing address-level1"
                    options={stateSuggestionOptions}
                    required
                    autoCapitalize="characters"
                    spellCheck={false}
                    onChange={(nextValue) => setCloverBillingAddress((prev) => ({ ...prev, state: nextValue }))}
                  />
                </div>

                <TypeaheadInput
                  id="clover-billing-country"
                  label="Billing Country"
                  name="clover-billing-country"
                  value={cloverBillingAddress.countryCode}
                  placeholder="US"
                  autoComplete="billing country"
                  options={countrySuggestionOptions}
                  required
                  autoCapitalize="characters"
                  spellCheck={false}
                  onChange={(nextValue) => setCloverBillingAddress((prev) => ({ ...prev, countryCode: nextValue }))}
                  className="input w-full uppercase"
                />
              </>
            ) : (
              <div className="rounded-lg border border-border bg-surface p-3 text-sm text-text-muted">
                Payments are only available for restaurants connected to Square or Clover.
              </div>
            )}

            {/* Phone Number (for Instagram/Facebook orders) */}
            {orderDetails?.requires_phone && (
              <div>
                <label className="block text-sm font-medium text-text-secondary mb-1">
                  Phone Number
                </label>
                <input
                  type="tel"
                  autoComplete="tel"
                  placeholder="(555) 123-4567"
                  value={phone}
                  onChange={(e) => {
                    setPhone(formatBuyerPhoneInput(e.target.value));
                  }}
                  className="input w-full"
                  required
                />
                <p className="text-xs text-text-muted mt-1">
                  Required to complete your order on the restaurant&apos;s system
                </p>
              </div>
            )}
          </div>

          {/* Submit Button */}
          <button
            type="submit"
            className="btn btn-accent w-full mt-6"
            disabled={isSubmitting || (!isSquare && !isClover) || (isSquare && !squareReady) || (isClover && !cloverReady)}
          >
            {isSubmitting
              ? "Processing..."
              : `Pay $${orderDetails ? ((orderDetails.total_cents + (isDelivery ? tipCents : 0)) / 100).toFixed(2) : "0.00"}`}
          </button>

          {/* Security Notice */}
          <div className="flex items-center justify-center gap-2 mt-4 text-xs text-text-muted">
            <ShieldCheck className="w-4 h-4" />
            <span>Your payment is secure and encrypted</span>
          </div>
        </form>

        {/* Footer */}
        <p className="text-center text-xs text-text-muted mt-6">
          Powered by Settro
        </p>
      </div>
    </div>
  );
}
