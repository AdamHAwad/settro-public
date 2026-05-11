import { createAdminClient } from "@/lib/supabase/admin";
import { notFound } from "next/navigation";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import A2PEditableForm from "@/components/admin/A2PEditableForm";
import AgencyWorkflowMonitor from "@/components/admin/AgencyWorkflowMonitor";
import A2PSandboxPanel from "@/components/admin/A2PSandboxPanel";
import DomainAutomationPanel from "@/components/admin/DomainAutomationPanel";

interface Restaurant {
  id: string;
  name: string;
  legal_business_name: string | null;
  dba_name: string | null;
  ein: string | null;
  business_type: string | null;
  company_type: string | null;
  stock_exchange: string | null;
  stock_ticker: string | null;
  rep_first_name: string | null;
  rep_last_name: string | null;
  rep_email: string | null;
  rep_phone: string | null;
  rep_job_title: string | null;
  rep_job_position: string | null;
  street_address: string | null;
  street_address_2: string | null;
  city: string | null;
  state: string | null;
  zip_code: string | null;
  primary_forward_number: string | null;
  ordering_url: string | null;
  timezone: string | null;
  existing_website_url: string | null;
  scraped_brand_data: Record<string, unknown> | null;
  website_slug: string | null;
  website_generated_at: string | null;
  website_contact_phone: string | null;
  facebook_url: string | null;
  instagram_url: string | null;
  a2p_marketing_enabled: boolean | null;
  a2p_brand_type: string | null;
  a2p_compliance_snapshot: Record<string, unknown> | null;
  a2p_compliance_version: string | null;
  a2p_status: string | null;
  twilio_customer_profile_sid: string | null;
  twilio_brand_sid: string | null;
  twilio_campaign_sid: string | null;
  twilio_messaging_service_sid: string | null;
  twilio_number_status: string | null;
  agency_setup_status: string | null;
  agency_last_error: string | null;
  custom_domain: string | null;
  google_business_profile_account_id: string | null;
  google_business_profile_location_id: string | null;
  google_business_profile_name: string | null;
  twilio_number: string | null;
}

async function getRestaurantA2PData(id: string) {
  const supabase = createAdminClient();

  const { data: restaurant } = await supabase
    .from("restaurants")
    .select("*")
    .eq("id", id)
    .single();

  return restaurant as Restaurant | null;
}

function getStatusBadge(status: string | null) {
  const statusConfig: Record<string, { label: string; color: string }> = {
    not_started: { label: "Not Started", color: "badge-neutral" },
    data_collected: { label: "Data Collected", color: "badge-primary" },
    website_generated: { label: "Website Generated", color: "badge-primary" },
    pending_review: { label: "Pending Review", color: "badge-warning" },
    submitted: { label: "Submitted", color: "badge-primary" },
    approved: { label: "Approved", color: "badge-success" },
    rejected: { label: "Rejected", color: "badge-error" },
  };

  const config = statusConfig[status || "not_started"] || statusConfig.not_started;

  return (
    <span className={`badge ${config.color}`}>
      {config.label}
    </span>
  );
}

function getNumberStatusBadge(status: string | null) {
  const statusConfig: Record<string, { label: string; color: string }> = {
    not_configured: { label: "Not Configured", color: "badge-neutral" },
    pending: { label: "Pending", color: "badge-warning" },
    active: { label: "Active", color: "badge-success" },
    failed: { label: "Failed", color: "badge-error" },
    action_required: { label: "Action Required", color: "badge-error" },
  };

  const config = statusConfig[status || "not_configured"] || statusConfig.not_configured;
  return <span className={`badge ${config.color}`}>{config.label}</span>;
}

function getAgencyStatusBadge(status: string | null) {
  const statusConfig: Record<string, { label: string; color: string }> = {
    not_configured: { label: "Not Configured", color: "badge-neutral" },
    queued: { label: "Queued", color: "badge-primary" },
    website_generated: { label: "Website Generated", color: "badge-primary" },
    number_provisioned: { label: "Number Provisioned", color: "badge-primary" },
    waiting_for_data: { label: "Waiting for Data", color: "badge-warning" },
    waiting_for_approval: { label: "Waiting for Approval", color: "badge-warning" },
    waiting_for_number_registration: { label: "Waiting Number Registration", color: "badge-warning" },
    approved: { label: "Approved", color: "badge-success" },
    action_required: { label: "Action Required", color: "badge-error" },
    manual_existing: { label: "Manual Existing", color: "badge-neutral" },
    not_eligible: { label: "Not Eligible", color: "badge-neutral" },
  };

  const config = statusConfig[status || "not_configured"] || statusConfig.not_configured;
  return <span className={`badge ${config.color}`}>{config.label}</span>;
}

export default async function A2PPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const restaurant = await getRestaurantA2PData(id);

  if (!restaurant) {
    notFound();
  }

  const businessName =
    restaurant.dba_name || restaurant.legal_business_name || restaurant.name;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex items-start justify-between">
        <div className="flex items-center gap-4">
          <Link
            href={`/admin/restaurants/${id}`}
            className="p-2 rounded-lg hover:bg-surface-light transition-colors"
          >
            <ArrowLeft className="w-5 h-5 text-text-secondary" />
          </Link>
          <div>
            <h1 className="text-2xl font-bold text-text-primary">
              A2P Registration
            </h1>
            <p className="text-sm text-text-muted">{businessName}</p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          {getStatusBadge(restaurant.a2p_status)}
        </div>
      </div>

      {/* Editable Form */}
      <div className="card p-4 space-y-3">
        <h2 className="text-base font-semibold text-text-primary">Automation Status</h2>
        <div className="flex flex-wrap gap-3 items-center">
          <div className="flex items-center gap-2">
            <span className="text-sm text-text-muted">Twilio Number</span>
            {getNumberStatusBadge(restaurant.twilio_number_status)}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-sm text-text-muted">Agency Workflow</span>
            {getAgencyStatusBadge(restaurant.agency_setup_status)}
          </div>
        </div>
        {restaurant.agency_last_error ? (
          <p
            className={`text-sm ${
              restaurant.agency_last_error.toLowerCase().includes("sandbox mode active") ||
              restaurant.agency_last_error.toLowerCase().includes("auto-submit disabled")
                ? "text-amber-400"
                : "text-red-500"
            }`}
          >
            {restaurant.agency_last_error}
          </p>
        ) : null}
      </div>

      <A2PSandboxPanel restaurantId={restaurant.id} />

      <DomainAutomationPanel restaurantId={restaurant.id} />

      <AgencyWorkflowMonitor restaurantId={restaurant.id} />

      <A2PEditableForm restaurant={restaurant as Parameters<typeof A2PEditableForm>[0]["restaurant"]} />
    </div>
  );
}
