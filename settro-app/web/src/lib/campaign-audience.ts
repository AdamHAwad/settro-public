import {
  type CampaignChannel,
  type CampaignSegment,
  isValidSmsAddress,
  normalizeCampaignSegment,
} from "@/lib/campaigns";

interface OrderRow {
  id: string;
  status: string;
  total_cents: number | null;
  completed_at: string | null;
}

interface ContactRow {
  id: string;
  name: string | null;
  phone_e164: string | null;
  facebook_user_id: string | null;
  instagram_user_id: string | null;
  opted_out: boolean;
  created_at: string;
  orders: OrderRow[];
}

interface ConsentRow {
  phone: string | null;
  sms_consent: boolean | null;
  marketing_consent: boolean | null;
  consent_captured_at: string | null;
  created_at: string;
}

interface ContactConsent {
  smsConsent: boolean;
  marketingConsent: boolean;
  capturedAt: string | null;
}

export interface CampaignRecipient {
  contactId: string;
  channel: CampaignChannel;
  destination: string;
  contactName: string | null;
  phoneE164: string | null;
  facebookUserId: string | null;
  instagramUserId: string | null;
  consent: ContactConsent;
}

export interface CampaignAudienceResult {
  totalRecipients: number;
  recipientsByChannel: Record<CampaignChannel, number>;
  matchedContacts: number;
  recipients: CampaignRecipient[];
  preview: Array<{ id: string; name: string; primaryIdentity: string }>;
  reasonCounts: Record<string, number>;
}

function normalizePhoneForConsent(phone: string | null | undefined): string | null {
  if (!phone || typeof phone !== "string") return null;
  const digits = phone.replace(/\D/g, "");
  if (!digits) return null;
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (phone.startsWith("+") && digits.length >= 10) return `+${digits}`;
  return null;
}

function getContactOrderStats(contact: ContactRow) {
  const orders = Array.isArray(contact.orders) ? contact.orders : [];
  const completedOrders = orders.filter((order) => order.status === "completed");
  const totalSpentCents = completedOrders.reduce(
    (sum, order) => sum + Number(order.total_cents || 0),
    0
  );
  const lastCompletedAt = completedOrders.length
    ? new Date(
        Math.max(
          ...completedOrders.map((order) => new Date(order.completed_at || 0).getTime())
        )
      )
    : null;

  return {
    completedCount: completedOrders.length,
    totalSpentCents,
    lastCompletedAt,
    createdAt: new Date(contact.created_at),
  };
}

function passesSegment(contact: ContactRow, segment: CampaignSegment): boolean {
  const now = new Date();
  const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
  const sixtyDaysAgo = new Date(now.getTime() - 60 * 24 * 60 * 60 * 1000);

  const stats = getContactOrderStats(contact);

  switch (segment) {
    case "all_customers":
      return stats.completedCount > 0;
    case "repeat_customers":
      return stats.completedCount >= 3;
    case "inactive_customers":
      return (
        stats.completedCount > 0 &&
        !!stats.lastCompletedAt &&
        stats.lastCompletedAt < sixtyDaysAgo
      );
    case "high_value":
      return stats.totalSpentCents >= 20_000;
    case "new_customers":
      return (
        stats.completedCount > 0 &&
        stats.completedCount <= 2 &&
        stats.createdAt >= thirtyDaysAgo
      );
    default:
      return stats.completedCount > 0;
  }
}

function incrementReason(reasonCounts: Record<string, number>, key: string) {
  reasonCounts[key] = (reasonCounts[key] || 0) + 1;
}

function buildIdentityPreview(recipient: CampaignRecipient): string {
  if (recipient.channel === "sms") {
    const phone = recipient.destination;
    const visible = phone.slice(-4);
    return `sms:***${visible}`;
  }
  if (recipient.channel === "facebook") {
    return `facebook:${recipient.destination.slice(0, 8)}...`;
  }
  return `instagram:${recipient.destination.slice(0, 8)}...`;
}

export async function buildCampaignAudience(adminSupabase: any, options: {
  restaurantId: string;
  segment: string;
  channels: CampaignChannel[];
  isPromotional: boolean;
  targetCriteria?: Record<string, unknown> | null;
}): Promise<CampaignAudienceResult> {
  const segment = normalizeCampaignSegment(options.segment);

  const { data: contactsRaw } = await adminSupabase
    .from("contacts")
    .select(
      `
      id,
      name,
      phone_e164,
      facebook_user_id,
      instagram_user_id,
      opted_out,
      created_at,
      orders!orders_contact_id_fkey(id, status, total_cents, completed_at)
    `
    )
    .eq("restaurant_id", options.restaurantId);

  const { data: consentRowsRaw } = await adminSupabase
    .from("contact_submissions")
    .select("phone, sms_consent, marketing_consent, consent_captured_at, created_at")
    .eq("restaurant_id", options.restaurantId)
    .not("phone", "is", null)
    .order("created_at", { ascending: false });

  const contacts = (contactsRaw || []) as ContactRow[];
  const consentRows = (consentRowsRaw || []) as ConsentRow[];

  const consentByPhone = new Map<string, ContactConsent>();
  for (const row of consentRows) {
    const normalizedPhone = normalizePhoneForConsent(row.phone);
    if (!normalizedPhone || consentByPhone.has(normalizedPhone)) {
      continue;
    }

    consentByPhone.set(normalizedPhone, {
      smsConsent: row.sms_consent === true,
      marketingConsent: row.marketing_consent === true,
      capturedAt: row.consent_captured_at || row.created_at || null,
    });
  }

  const recipients: CampaignRecipient[] = [];
  const reasonCounts: Record<string, number> = {};
  const recipientsByChannel: Record<CampaignChannel, number> = {
    sms: 0,
    facebook: 0,
    instagram: 0,
  };

  const matchedContacts = contacts.filter((contact) => passesSegment(contact, segment));

  for (const contact of matchedContacts) {
    const normalizedPhone = normalizePhoneForConsent(contact.phone_e164);
    const consent = normalizedPhone
      ? consentByPhone.get(normalizedPhone) || {
          smsConsent: false,
          marketingConsent: false,
          capturedAt: null,
        }
      : {
          smsConsent: false,
          marketingConsent: false,
          capturedAt: null,
        };

    for (const channel of options.channels) {
      if (contact.opted_out) {
        incrementReason(reasonCounts, "opted_out");
        continue;
      }

      if (channel === "sms") {
        if (!isValidSmsAddress(contact.phone_e164)) {
          incrementReason(reasonCounts, "sms_invalid_identity");
          continue;
        }

        if (options.isPromotional && (!consent.smsConsent || !consent.marketingConsent)) {
          incrementReason(reasonCounts, "sms_missing_promotional_consent");
          continue;
        }

        recipients.push({
          contactId: contact.id,
          channel,
          destination: String(contact.phone_e164),
          contactName: contact.name,
          phoneE164: contact.phone_e164,
          facebookUserId: contact.facebook_user_id,
          instagramUserId: contact.instagram_user_id,
          consent,
        });
        recipientsByChannel.sms += 1;
        continue;
      }

      if (channel === "facebook") {
        if (!contact.facebook_user_id) {
          incrementReason(reasonCounts, "facebook_missing_identity");
          continue;
        }

        recipients.push({
          contactId: contact.id,
          channel,
          destination: contact.facebook_user_id,
          contactName: contact.name,
          phoneE164: contact.phone_e164,
          facebookUserId: contact.facebook_user_id,
          instagramUserId: contact.instagram_user_id,
          consent,
        });
        recipientsByChannel.facebook += 1;
        continue;
      }

      if (channel === "instagram") {
        if (!contact.instagram_user_id) {
          incrementReason(reasonCounts, "instagram_missing_identity");
          continue;
        }

        recipients.push({
          contactId: contact.id,
          channel,
          destination: contact.instagram_user_id,
          contactName: contact.name,
          phoneE164: contact.phone_e164,
          facebookUserId: contact.facebook_user_id,
          instagramUserId: contact.instagram_user_id,
          consent,
        });
        recipientsByChannel.instagram += 1;
      }
    }
  }

  const previewMap = new Map<string, { id: string; name: string; primaryIdentity: string }>();
  for (const recipient of recipients) {
    if (previewMap.has(recipient.contactId)) {
      continue;
    }

    previewMap.set(recipient.contactId, {
      id: recipient.contactId,
      name: recipient.contactName || "Unknown",
      primaryIdentity: buildIdentityPreview(recipient),
    });

    if (previewMap.size >= 5) {
      break;
    }
  }

  return {
    totalRecipients: recipients.length,
    recipientsByChannel,
    matchedContacts: matchedContacts.length,
    recipients,
    preview: Array.from(previewMap.values()),
    reasonCounts,
  };
}
