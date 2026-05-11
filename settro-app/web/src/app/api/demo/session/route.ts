import { NextRequest, NextResponse } from "next/server";
import * as Sentry from "@sentry/nextjs";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBackendApiBaseUrl } from "@/lib/runtime-urls";
import {
  shouldShowCloverDemo,
} from "@/lib/restaurant-access";
import { selectAuthorizedDemoRestaurantMembership } from "@/lib/demo-session-access.mjs";

const DEMO_MESSAGE_EVENT_TYPES = [
  "inbound_sms",
  "outbound_sms",
  "inbound_facebook",
  "outbound_facebook",
  "inbound_instagram",
  "outbound_instagram",
] as const;

function generateDemoPhoneNumber() {
  const suffix = Math.floor(Math.random() * 10_000_000)
    .toString()
    .padStart(7, "0");
  return `+1555${suffix}`;
}

function unwrapContact<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) {
    return value[0] || null;
  }

  return value ?? null;
}

function normalizeDemoText(value: unknown) {
  return String(value || "").trim().toLowerCase();
}

function extractEventMessageText(
  event: { type?: string | null; payload?: Record<string, unknown> | null } | null
) {
  const payload = event?.payload || {};
  if (
    event?.type === "inbound_sms" ||
    event?.type === "inbound_facebook" ||
    event?.type === "inbound_instagram"
  ) {
    return String(payload.message || payload.body || "");
  }

  if (
    event?.type === "outbound_sms" ||
    event?.type === "outbound_facebook" ||
    event?.type === "outbound_instagram"
  ) {
    return String(payload.body || "");
  }

  return "";
}

async function getAuthorizedDemoRestaurant(userId: string) {
  const admin = createAdminClient();
  const { data: userRestaurants, error } = await admin
    .from("user_restaurants")
    .select(
      "restaurant_id, restaurants(id, name, subscription_status, subscription_plan, onboarding_completed, install_source, ordering_site_type, ordering_site_config, clover_merchant_id)"
    )
    .eq("user_id", userId);

  if (error) {
    throw error;
  }

  return selectAuthorizedDemoRestaurantMembership(
    userRestaurants as Array<Record<string, unknown>>,
    shouldShowCloverDemo
  );
}

async function getLatestDemoConversation(restaurantId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("conversations")
    .select(
      "id, contact_id, state, created_at, updated_at, contacts(id, name, phone_e164)"
    )
    .eq("restaurant_id", restaurantId)
    .eq("is_demo", true)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  if (!data) {
    return null;
  }

  return {
    id: data.id,
    contactId: data.contact_id,
    state: data.state,
    createdAt: data.created_at,
    updatedAt: data.updated_at,
    contact: unwrapContact(data.contacts as any),
  };
}

async function getLatestMenuSync(restaurantId: string) {
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("restaurant_menu_cache")
    .select("scrape_status, scrape_started_at, last_synced_at, scrape_error")
    .eq("restaurant_id", restaurantId)
    .eq("pos_type", "clover")
    .limit(1)
    .maybeSingle();

  if (error) {
    throw error;
  }

  return data || null;
}

async function reconcileFailedDemoSend({
  conversationId,
  message,
  idempotencyKey,
}: {
  conversationId: string;
  message: string;
  idempotencyKey: string;
}) {
  const admin = createAdminClient();
  const normalizedMessage = normalizeDemoText(message);
  const { data, error } = await admin
    .from("events")
    .select("type, payload, idempotency_key, created_at")
    .eq("conversation_id", conversationId)
    .in("type", [...DEMO_MESSAGE_EVENT_TYPES])
    .order("created_at", { ascending: false })
    .limit(12);

  if (error) {
    throw error;
  }

  const events = data || [];

  return events.some((event) => {
    const eventType = String(event.type || "");
    if (
      eventType !== "inbound_sms" &&
      eventType !== "inbound_facebook" &&
      eventType !== "inbound_instagram"
    ) {
      return false;
    }

    const sameIdempotencyKey =
      typeof event.idempotency_key === "string" &&
      event.idempotency_key === idempotencyKey;
    const sameMessageText =
      normalizeDemoText(extractEventMessageText(event as any)) === normalizedMessage;

    return sameIdempotencyKey || sameMessageText;
  });
}

async function createDemoConversation(restaurantId: string) {
  const admin = createAdminClient();
  const demoPhone = generateDemoPhoneNumber();

  const { data: contact, error: contactError } = await admin
    .from("contacts")
    .insert({
      restaurant_id: restaurantId,
      phone_e164: demoPhone,
      name: "Clover Demo Reviewer",
    })
    .select("id, name, phone_e164")
    .single();

  if (contactError || !contact) {
    throw contactError ?? new Error("Failed to create demo contact");
  }

  const { data: conversation, error: conversationError } = await admin
    .from("conversations")
    .insert({
      restaurant_id: restaurantId,
      contact_id: contact.id,
      last_trigger_source: "inbound_sms",
      channel: "sms",
      is_demo: true,
    })
    .select("id, state, created_at, updated_at")
    .single();

  if (conversationError || !conversation) {
    throw conversationError ?? new Error("Failed to create demo conversation");
  }

  return {
    id: conversation.id,
    contactId: contact.id,
    state: conversation.state,
    createdAt: conversation.created_at,
    updatedAt: conversation.updated_at,
    contact,
  };
}

async function resetDemoConversation(restaurantId: string) {
  const admin = createAdminClient();
  await admin
    .from("conversations")
    .update({
      state: "IDLE",
      state_expires_at: null,
    })
    .eq("restaurant_id", restaurantId)
    .eq("is_demo", true);

  return createDemoConversation(restaurantId);
}

function buildSessionResponse(
  restaurantName: string,
  conversation: Awaited<ReturnType<typeof getLatestDemoConversation>>,
  menuSync: Awaited<ReturnType<typeof getLatestMenuSync>>
) {
  return {
    restaurantName,
    conversation: conversation
      ? {
          id: conversation.id,
          contactId: conversation.contactId,
          state: conversation.state,
          createdAt: conversation.createdAt,
          updatedAt: conversation.updatedAt,
          contact: conversation.contact,
        }
      : null,
    menuSync,
  };
}

export async function GET() {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const restaurant = await getAuthorizedDemoRestaurant(user.id);
    if (!restaurant) {
      return NextResponse.json({ error: "Demo not available" }, { status: 403 });
    }

    const [conversation, menuSync] = await Promise.all([
      getLatestDemoConversation(restaurant.restaurantId),
      getLatestMenuSync(restaurant.restaurantId),
    ]);

    return NextResponse.json(
      buildSessionResponse(restaurant.restaurantName, conversation, menuSync)
    );
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: "Failed to load Clover demo session" },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const restaurant = await getAuthorizedDemoRestaurant(user.id);
    if (!restaurant) {
      return NextResponse.json({ error: "Demo not available" }, { status: 403 });
    }

    const body = await request.json().catch(() => ({}));
    const action = typeof body?.action === "string" ? body.action : "start";

    if (action === "reset") {
      const conversation = await resetDemoConversation(restaurant.restaurantId);
      const menuSync = await getLatestMenuSync(restaurant.restaurantId);
      return NextResponse.json(
        buildSessionResponse(restaurant.restaurantName, conversation, menuSync)
      );
    }

    if (action === "start") {
      const existingConversation = await getLatestDemoConversation(
        restaurant.restaurantId
      );
      const conversation =
        existingConversation || (await createDemoConversation(restaurant.restaurantId));
      const menuSync = await getLatestMenuSync(restaurant.restaurantId);
      return NextResponse.json(
        buildSessionResponse(restaurant.restaurantName, conversation, menuSync)
      );
    }

    if (action === "message") {
      const message = typeof body?.message === "string" ? body.message.trim() : "";
      const idempotencyKey =
        typeof body?.idempotencyKey === "string" ? body.idempotencyKey.trim() : "";
      if (!message) {
        return NextResponse.json(
          { error: "Message is required" },
          { status: 400 }
        );
      }

      const conversation =
        (await getLatestDemoConversation(restaurant.restaurantId)) ||
        (await createDemoConversation(restaurant.restaurantId));
      const forwardedIdempotencyKey =
        idempotencyKey || `demo_${conversation.id}_${Date.now()}`;
      const proxyPayload = {
        restaurantId: restaurant.restaurantId,
        contactId: conversation.contactId,
        message,
        idempotencyKey: forwardedIdempotencyKey,
      };

      const response = await fetch(
        `${getBackendApiBaseUrl()}/demo/process-message`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            ...(process.env.INTERNAL_API_KEY
              ? { "x-internal-api-key": process.env.INTERNAL_API_KEY }
              : {}),
          },
          body: JSON.stringify(proxyPayload),
          cache: "no-store",
        }
      );

      if (!response.ok) {
        const errorPayload = await response.json().catch(() => ({}));
        const recovered = await reconcileFailedDemoSend({
          conversationId: conversation.id,
          message,
          idempotencyKey: forwardedIdempotencyKey,
        });

        if (recovered) {
          const [latestConversation, menuSync] = await Promise.all([
            getLatestDemoConversation(restaurant.restaurantId),
            getLatestMenuSync(restaurant.restaurantId),
          ]);

          return NextResponse.json(
            buildSessionResponse(
              restaurant.restaurantName,
              latestConversation,
              menuSync
            )
          );
        }

        return NextResponse.json(
          {
            error:
              typeof errorPayload?.error === "string"
                ? errorPayload.error
                : "Failed to process demo message",
          },
          { status: 500 }
        );
      }

      const [latestConversation, menuSync] = await Promise.all([
        getLatestDemoConversation(restaurant.restaurantId),
        getLatestMenuSync(restaurant.restaurantId),
      ]);

      return NextResponse.json(
        buildSessionResponse(
          restaurant.restaurantName,
          latestConversation,
          menuSync
        )
      );
    }

    return NextResponse.json({ error: "Unsupported action" }, { status: 400 });
  } catch (error) {
    Sentry.captureException(error);
    return NextResponse.json(
      { error: "Failed to update Clover demo session" },
      { status: 500 }
    );
  }
}
