"use client";

import { useState } from "react";
import { cn } from "@/lib/utils";
import {
  Building2,
  UserCheck,
  MapPin,
  Phone,
  Globe,
  ExternalLink,
  Download,
  RefreshCw,
  CheckCircle2,
  Clock,
  AlertCircle,
  Save,
  X,
  Pencil,
  Loader2,
  Image,
  UtensilsCrossed,
  MessageSquare,
} from "lucide-react";
import { AppSelect } from "@/components/ui/app-select";

interface BrandData {
  cuisineType?: string;
  brandVoice?: string;
  priceRange?: string;
  atmosphere?: string;
  targetAudience?: string;
  uniqueSellingPoints?: string[];
  popularDishes?: string[];
  ambiance?: string;
  specialties?: string[];
  logoUrl?: string;
  heroImages?: string[];
  businessName?: string;
  [key: string]: unknown;
}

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
  scraped_brand_data: BrandData | null;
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
  custom_domain: string | null;
  google_business_profile_account_id: string | null;
  google_business_profile_location_id: string | null;
  google_business_profile_name: string | null;
  twilio_number: string | null;
}

interface A2PEditableFormProps {
  restaurant: Restaurant;
}

const BUSINESS_TYPES = [
  { value: "corporation", label: "Corporation" },
  { value: "llc", label: "LLC" },
  { value: "partnership", label: "Partnership" },
  { value: "sole_proprietorship", label: "Sole Proprietorship" },
  { value: "nonprofit", label: "Non-profit" },
];

const JOB_POSITIONS = [
  { value: "owner", label: "Owner" },
  { value: "ceo", label: "CEO" },
  { value: "director", label: "Director" },
  { value: "vp", label: "VP" },
  { value: "cfo", label: "CFO" },
  { value: "general_counsel", label: "General Counsel" },
  { value: "other", label: "Other" },
];

const US_STATES = [
  "AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA",
  "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD",
  "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ",
  "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC",
  "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY",
];

const TIMEZONES = [
  { value: "America/New_York", label: "Eastern Time (ET)" },
  { value: "America/Chicago", label: "Central Time (CT)" },
  { value: "America/Denver", label: "Mountain Time (MT)" },
  { value: "America/Los_Angeles", label: "Pacific Time (PT)" },
  { value: "America/Anchorage", label: "Alaska Time (AKT)" },
  { value: "Pacific/Honolulu", label: "Hawaii Time (HT)" },
];

const APP_BASE_URL = (process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3001").replace(/\/+$/, "");

function getStatusBadge(status: string | null) {
  const statusConfig: Record<
    string,
    { label: string; color: string; icon: React.ReactNode }
  > = {
    not_started: {
      label: "Not Started",
      color: "badge-neutral",
      icon: <Clock className="w-3 h-3" />,
    },
    data_collected: {
      label: "Data Collected",
      color: "badge-primary",
      icon: <Clock className="w-3 h-3" />,
    },
    website_generated: {
      label: "Website Generated",
      color: "badge-primary",
      icon: <CheckCircle2 className="w-3 h-3" />,
    },
    pending_review: {
      label: "Pending Review",
      color: "badge-warning",
      icon: <Clock className="w-3 h-3" />,
    },
    submitted: {
      label: "Submitted",
      color: "badge-primary",
      icon: <Clock className="w-3 h-3" />,
    },
    approved: {
      label: "Approved",
      color: "badge-success",
      icon: <CheckCircle2 className="w-3 h-3" />,
    },
    rejected: {
      label: "Rejected",
      color: "badge-error",
      icon: <AlertCircle className="w-3 h-3" />,
    },
  };

  const config = statusConfig[status || "not_started"] || statusConfig.not_started;

  return (
    <span className={cn("badge flex items-center gap-1", config.color)}>
      {config.icon}
      {config.label}
    </span>
  );
}

export default function A2PEditableForm({ restaurant: initialRestaurant }: A2PEditableFormProps) {
  const [restaurant, setRestaurant] = useState(initialRestaurant);
  const [editingSection, setEditingSection] = useState<string | null>(null);
  const [formData, setFormData] = useState<Partial<Restaurant>>({});
  const [saving, setSaving] = useState(false);
  const [regenerating, setRegenerating] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [refreshingMenu, setRefreshingMenu] = useState(false);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const brandData: BrandData = restaurant.scraped_brand_data || {};
  const businessName = restaurant.dba_name || restaurant.legal_business_name || restaurant.name;
  const complianceSnapshotRecord = restaurant.a2p_compliance_snapshot || {};
  const complianceSnapshotHash =
    typeof complianceSnapshotRecord["hash"] === "string"
      ? String(complianceSnapshotRecord["hash"])
      : null;

  const startEditing = (section: string) => {
    setEditingSection(section);
    setFormData({ ...restaurant });
    setMessage(null);
  };

  const cancelEditing = () => {
    setEditingSection(null);
    setFormData({});
  };

  const handleInputChange = (field: string, value: unknown) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleBrandDataChange = (field: string, value: string) => {
    setFormData((prev) => ({
      ...prev,
      scraped_brand_data: {
        ...(prev.scraped_brand_data || restaurant.scraped_brand_data || {}),
        [field]: value,
      },
    }));
  };

  const handleHeroImageChange = (value: string) => {
    // Store the hero image as the first element in the heroImages array
    setFormData((prev) => ({
      ...prev,
      scraped_brand_data: {
        ...(prev.scraped_brand_data || restaurant.scraped_brand_data || {}),
        heroImages: value ? [value] : [],
      },
    }));
  };

  // Get current logo and hero image URLs
  const currentLogoUrl = (formData.scraped_brand_data as BrandData)?.logoUrl || brandData.logoUrl || "";
  const currentHeroImageUrl = (formData.scraped_brand_data as BrandData)?.heroImages?.[0] || brandData.heroImages?.[0] || "";

  const saveChanges = async () => {
    setSaving(true);
    setMessage(null);

    try {
      const response = await fetch(`/api/admin/restaurants/${restaurant.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to save changes");
      }

      setRestaurant(data.data);
      setEditingSection(null);
      setFormData({});
      setMessage({ type: "success", text: "Changes saved successfully" });
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Failed to save changes",
      });
    } finally {
      setSaving(false);
    }
  };

  const handleRegenerate = async () => {
    if (!confirm("This will regenerate the website with current data. Continue?")) {
      return;
    }

    setRegenerating(true);
    setMessage(null);

    try {
      const response = await fetch(`/api/admin/restaurants/${restaurant.id}/regenerate`, {
        method: "POST",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to regenerate website");
      }

      // Refresh the page to show updated data
      window.location.reload();
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Failed to regenerate website",
      });
    } finally {
      setRegenerating(false);
    }
  };

  const handleDownload = async () => {
    setDownloading(true);
    setMessage(null);

    try {
      const response = await fetch(`/api/admin/restaurants/${restaurant.id}/download`);

      if (!response.ok) {
        const data = await response.json();
        throw new Error(data.error || "Failed to download website");
      }

      // Create download link
      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `${restaurant.website_slug || "website"}-website.zip`;
      document.body.appendChild(a);
      a.click();
      window.URL.revokeObjectURL(url);
      a.remove();

      setMessage({ type: "success", text: "Website downloaded successfully" });
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Failed to download website",
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleRefreshMenu = async () => {
    setRefreshingMenu(true);
    setMessage(null);

    try {
      const response = await fetch("/api/menu/scrape", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ restaurantId: restaurant.id }),
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "Failed to trigger menu refresh");
      }

      setMessage({
        type: "success",
        text: "Menu refresh started. It may take a minute to complete.",
      });
    } catch (error) {
      setMessage({
        type: "error",
        text: error instanceof Error ? error.message : "Failed to refresh menu",
      });
    } finally {
      setRefreshingMenu(false);
    }
  };

  const EditButton = ({ section }: { section: string }) => (
    <button
      onClick={() => startEditing(section)}
      className="p-1.5 rounded hover:bg-surface-light transition-colors text-text-muted hover:text-text-primary"
      title="Edit"
    >
      <Pencil className="w-4 h-4" />
    </button>
  );

  const SaveCancelButtons = () => (
    <div className="flex gap-2">
      <button
        onClick={saveChanges}
        disabled={saving}
        className="btn btn-primary text-sm py-1.5 px-3"
      >
        {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
        <span className="ml-1">Save</span>
      </button>
      <button
        onClick={cancelEditing}
        disabled={saving}
        className="btn btn-secondary text-sm py-1.5 px-3"
      >
        <X className="w-4 h-4" />
        <span className="ml-1">Cancel</span>
      </button>
    </div>
  );

  const renderInput = (
    field: keyof Restaurant,
    label: string,
    type: "text" | "email" | "tel" | "url" | "select" = "text",
    options?: { value: string; label: string }[]
  ) => {
    const value = (formData[field] ?? restaurant[field] ?? "") as string;

    if (type === "select" && options) {
      return (
        <div className="flex justify-between items-center py-2 border-b border-border">
          <dt className="text-sm text-text-muted">{label}</dt>
          <dd>
            <AppSelect
              value={value}
              onValueChange={(nextValue) => handleInputChange(field, nextValue || null)}
              triggerClassName="h-9 w-48 rounded-lg px-3 py-2 text-sm"
              options={[
                { value: "", label: "Select..." },
                ...options,
              ]}
            />
          </dd>
        </div>
      );
    }

    return (
      <div className="flex justify-between items-center py-2 border-b border-border">
        <dt className="text-sm text-text-muted">{label}</dt>
        <dd>
          <input
            type={type}
            value={value}
            onChange={(e) => handleInputChange(field, e.target.value || null)}
            className="input py-1 px-2 text-sm w-48 text-right"
            placeholder={`Enter ${label.toLowerCase()}`}
          />
        </dd>
      </div>
    );
  };

  const renderDisplayField = (value: string | null | undefined, label: string, isLink = false) => (
    <div className="flex justify-between py-2 border-b border-border">
      <dt className="text-sm text-text-muted">{label}</dt>
      <dd className="text-sm text-text-primary font-medium">
        {isLink && value ? (
          <a href={value.startsWith("http") ? value : `mailto:${value}`} className="text-primary hover:underline">
            {value}
          </a>
        ) : (
          value || "—"
        )}
      </dd>
    </div>
  );

  return (
    <div className="space-y-6">
      {/* Message Banner */}
      {message && (
        <div
          className={cn(
            "p-4 rounded-lg",
            message.type === "success" ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400"
          )}
        >
          {message.text}
        </div>
      )}

      {/* Generated Website Section */}
      {restaurant.website_slug && (
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <Globe className="w-5 h-5 text-text-muted" />
              Generated Website
            </h3>
            <div className="flex gap-2">
              {editingSection === "website" ? (
                <SaveCancelButtons />
              ) : (
                <EditButton section="website" />
              )}
              <a
                href={`/r/${restaurant.website_slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary text-sm"
              >
                <ExternalLink className="w-4 h-4 mr-1" />
                View Site
              </a>
              <button
                onClick={handleDownload}
                disabled={downloading}
                className="btn btn-secondary text-sm"
              >
                {downloading ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : (
                  <Download className="w-4 h-4 mr-1" />
                )}
                Download
              </button>
              <button
                onClick={handleRegenerate}
                disabled={regenerating}
                className="btn btn-secondary text-sm"
              >
                {regenerating ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4 mr-1" />
                )}
                Regenerate
              </button>
            </div>
          </div>

          {editingSection === "website" ? (
            <div className="space-y-4">
              <div>
                <label className="text-xs text-text-muted block mb-1">Custom Domain</label>
                <input
                  type="url"
                  value={formData.custom_domain ?? restaurant.custom_domain ?? ""}
                  onChange={(e) => handleInputChange("custom_domain", e.target.value || null)}
                  className="input py-2 px-3 text-sm w-full"
                  placeholder="https://example.com"
                />
                <p className="text-xs text-text-muted mt-1">
                  If set, all internal URLs will use this domain instead of {APP_BASE_URL.replace(/^https?:\/\//, "")}/r/{restaurant.website_slug}
                </p>
              </div>
              <div className="grid grid-cols-3 gap-4 pt-2 border-t border-border">
                <div>
                  <p className="text-xs text-text-muted">Website URL</p>
                  <p className="text-sm text-text-primary font-mono">/r/{restaurant.website_slug}</p>
                </div>
                <div>
                  <p className="text-xs text-text-muted">Privacy Policy</p>
                  <a
                    href={`/r/${restaurant.website_slug}/privacy`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary hover:underline"
                  >
                    View Privacy Policy
                  </a>
                </div>
                <div>
                  <p className="text-xs text-text-muted">Generated</p>
                  <p className="text-sm text-text-primary">
                    {restaurant.website_generated_at
                      ? new Date(restaurant.website_generated_at).toLocaleString()
                      : "—"}
                  </p>
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              {restaurant.custom_domain && (
                <div className="pb-4 border-b border-border">
                  <p className="text-xs text-text-muted">Custom Domain</p>
                  <a
                    href={restaurant.custom_domain}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary hover:underline flex items-center gap-1"
                  >
                    {restaurant.custom_domain}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
              <div className="grid grid-cols-3 gap-4">
                <div>
                  <p className="text-xs text-text-muted">Website URL</p>
                  <p className="text-sm text-text-primary font-mono">/r/{restaurant.website_slug}</p>
                </div>
                <div>
                  <p className="text-xs text-text-muted">Privacy Policy</p>
                  <a
                    href={`/r/${restaurant.website_slug}/privacy`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary hover:underline"
                  >
                    View Privacy Policy
                  </a>
                </div>
                <div>
                  <p className="text-xs text-text-muted">Generated</p>
                  <p className="text-sm text-text-primary">
                    {restaurant.website_generated_at
                      ? new Date(restaurant.website_generated_at).toLocaleString()
                      : "—"}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Website Images Section */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-text-primary flex items-center gap-2">
            <Image className="w-5 h-5 text-text-muted" />
            Website Images
          </h3>
          {editingSection === "images" ? <SaveCancelButtons /> : <EditButton section="images" />}
        </div>
        <p className="text-sm text-text-muted mb-4">
          These images are displayed on the generated website. Update and click Regenerate to apply changes.
        </p>

        {editingSection === "images" ? (
          <div className="space-y-4">
            <div>
              <label className="text-xs text-text-muted block mb-1">Logo Image URL</label>
              <input
                type="url"
                value={currentLogoUrl}
                onChange={(e) => handleBrandDataChange("logoUrl", e.target.value)}
                className="input py-2 px-3 text-sm w-full"
                placeholder="https://example.com/logo.png"
              />
              <p className="text-xs text-text-muted mt-1">The logo shown in the header and footer</p>
            </div>
            <div>
              <label className="text-xs text-text-muted block mb-1">Food Photo / Hero Banner URL</label>
              <input
                type="url"
                value={currentHeroImageUrl}
                onChange={(e) => handleHeroImageChange(e.target.value)}
                className="input py-2 px-3 text-sm w-full"
                placeholder="https://example.com/food-banner.jpg"
              />
              <p className="text-xs text-text-muted mt-1">The background image for the hero banner section</p>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div>
              <p className="text-xs text-text-muted mb-2">Logo Image</p>
              {brandData.logoUrl ? (
                <div className="space-y-2">
                  <div className="bg-surface-light rounded-lg p-4 flex items-center justify-center min-h-[100px]">
                    <img
                      src={brandData.logoUrl}
                      alt="Logo"
                      className="max-h-24 max-w-full object-contain"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                        (e.target as HTMLImageElement).nextElementSibling?.classList.remove('hidden');
                      }}
                    />
                    <span className="hidden text-sm text-red-400">Failed to load image</span>
                  </div>
                  <p className="text-xs text-text-muted truncate" title={brandData.logoUrl}>
                    {brandData.logoUrl}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-text-muted">No logo URL set</p>
              )}
            </div>
            <div>
              <p className="text-xs text-text-muted mb-2">Food Photo / Hero Banner</p>
              {brandData.heroImages?.[0] ? (
                <div className="space-y-2">
                  <div className="bg-surface-light rounded-lg overflow-hidden">
                    <img
                      src={brandData.heroImages[0]}
                      alt="Hero Banner"
                      className="w-full h-24 object-cover"
                      onError={(e) => {
                        (e.target as HTMLImageElement).style.display = 'none';
                        (e.target as HTMLImageElement).nextElementSibling?.classList.remove('hidden');
                      }}
                    />
                    <span className="hidden text-sm text-red-400 p-4 block">Failed to load image</span>
                  </div>
                  <p className="text-xs text-text-muted truncate" title={brandData.heroImages[0]}>
                    {brandData.heroImages[0]}
                  </p>
                </div>
              ) : (
                <p className="text-sm text-text-muted">No hero image URL set</p>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Business Information */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <Building2 className="w-5 h-5 text-text-muted" />
              Business Information
            </h3>
            {editingSection === "business" ? <SaveCancelButtons /> : <EditButton section="business" />}
          </div>

          {editingSection === "business" ? (
            <dl className="space-y-3">
              {renderInput("legal_business_name", "Legal Business Name")}
              {renderInput("dba_name", "DBA / Trade Name")}
              {renderInput("ein", "EIN")}
              {renderInput("business_type", "Business Type", "select", BUSINESS_TYPES)}
              {renderInput("company_type", "Company Type", "select", [
                { value: "private", label: "Private" },
                { value: "public", label: "Public" },
              ])}
              {formData.company_type === "public" && (
                <>
                  {renderInput("stock_exchange", "Stock Exchange")}
                  {renderInput("stock_ticker", "Stock Ticker")}
                </>
              )}
            </dl>
          ) : (
            <dl className="space-y-3">
              {renderDisplayField(restaurant.legal_business_name, "Legal Business Name")}
              {renderDisplayField(restaurant.dba_name, "DBA / Trade Name")}
              {renderDisplayField(restaurant.ein, "EIN")}
              {renderDisplayField(
                BUSINESS_TYPES.find((t) => t.value === restaurant.business_type)?.label || restaurant.business_type,
                "Business Type"
              )}
              {renderDisplayField(
                restaurant.company_type === "public" ? "Public" : "Private",
                "Company Type"
              )}
              {restaurant.company_type === "public" && (
                <>
                  {renderDisplayField(restaurant.stock_exchange, "Stock Exchange")}
                  {renderDisplayField(restaurant.stock_ticker, "Stock Ticker")}
                </>
              )}
            </dl>
          )}
        </div>

        {/* Authorized Representative */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <UserCheck className="w-5 h-5 text-text-muted" />
              Authorized Representative
            </h3>
            {editingSection === "representative" ? <SaveCancelButtons /> : <EditButton section="representative" />}
          </div>

          {editingSection === "representative" ? (
            <dl className="space-y-3">
              {renderInput("rep_first_name", "First Name")}
              {renderInput("rep_last_name", "Last Name")}
              {renderInput("rep_email", "Email", "email")}
              {renderInput("rep_phone", "Phone", "tel")}
              {renderInput("rep_job_title", "Job Title")}
              {renderInput("rep_job_position", "Position", "select", JOB_POSITIONS)}
            </dl>
          ) : (
            <dl className="space-y-3">
              {renderDisplayField(
                restaurant.rep_first_name && restaurant.rep_last_name
                  ? `${restaurant.rep_first_name} ${restaurant.rep_last_name}`
                  : null,
                "Name"
              )}
              {renderDisplayField(restaurant.rep_email, "Email", true)}
              {renderDisplayField(restaurant.rep_phone, "Phone")}
              {renderDisplayField(restaurant.rep_job_title, "Job Title")}
              {renderDisplayField(
                JOB_POSITIONS.find((p) => p.value === restaurant.rep_job_position)?.label || restaurant.rep_job_position,
                "Position"
              )}
            </dl>
          )}
        </div>

        {/* Business Address */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <MapPin className="w-5 h-5 text-text-muted" />
              Business Address
            </h3>
            {editingSection === "address" ? <SaveCancelButtons /> : <EditButton section="address" />}
          </div>

          {editingSection === "address" ? (
            <dl className="space-y-3">
              {renderInput("street_address", "Street Address")}
              {renderInput("street_address_2", "Address Line 2")}
              {renderInput("city", "City")}
              {renderInput("state", "State", "select", US_STATES.map((s) => ({ value: s, label: s })))}
              {renderInput("zip_code", "ZIP Code")}
            </dl>
          ) : (
            <div className="text-sm text-text-primary">
              {restaurant.street_address ? (
                <>
                  <p>{restaurant.street_address}</p>
                  {restaurant.street_address_2 && <p>{restaurant.street_address_2}</p>}
                  <p>
                    {restaurant.city}, {restaurant.state} {restaurant.zip_code}
                  </p>
                </>
              ) : (
                <p className="text-text-muted">No address provided</p>
              )}
            </div>
          )}
        </div>

        {/* Operations */}
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <Phone className="w-5 h-5 text-text-muted" />
              Operations
            </h3>
            {editingSection === "operations" ? <SaveCancelButtons /> : <EditButton section="operations" />}
          </div>

          {editingSection === "operations" ? (
            <dl className="space-y-3">
              {renderInput("primary_forward_number", "Forward Number", "tel")}
              {renderInput("website_contact_phone", "Website Contact Phone", "tel")}
              {renderInput("timezone", "Timezone", "select", TIMEZONES)}
              {renderInput("ordering_url", "Ordering URL", "url")}
            </dl>
          ) : (
            <dl className="space-y-3">
              {renderDisplayField(restaurant.primary_forward_number, "Forward Number")}
              <div className="flex justify-between py-2 border-b border-border">
                <dt className="text-sm text-text-muted">Website Contact Phone</dt>
                <dd className="text-sm text-text-primary font-medium">
                  {restaurant.website_contact_phone || restaurant.rep_phone || "—"}
                  {!restaurant.website_contact_phone && restaurant.rep_phone && (
                    <span className="text-xs text-text-muted ml-1">(from rep)</span>
                  )}
                </dd>
              </div>
              {renderDisplayField(
                TIMEZONES.find((t) => t.value === restaurant.timezone)?.label || restaurant.timezone,
                "Timezone"
              )}
              <div className="py-2">
                <dt className="text-sm text-text-muted mb-1">Ordering URL</dt>
                <dd className="text-sm text-text-primary truncate">
                  {restaurant.ordering_url ? (
                    <a
                      href={restaurant.ordering_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="text-primary hover:underline flex items-center gap-1"
                    >
                      {restaurant.ordering_url}
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  ) : (
                    "—"
                  )}
                </dd>
              </div>
            </dl>
          )}
        </div>
      </div>

      {/* Hosted Menu */}
      {restaurant.website_slug && restaurant.ordering_url && (
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <UtensilsCrossed className="w-5 h-5 text-text-muted" />
              Hosted Menu
            </h3>
            <div className="flex gap-2">
              <a
                href={`/m/${restaurant.website_slug}`}
                target="_blank"
                rel="noopener noreferrer"
                className="btn btn-secondary text-sm"
              >
                <ExternalLink className="w-4 h-4 mr-1" />
                View Menu
              </a>
              <button
                onClick={handleRefreshMenu}
                disabled={refreshingMenu}
                className="btn btn-secondary text-sm"
              >
                {refreshingMenu ? (
                  <Loader2 className="w-4 h-4 mr-1 animate-spin" />
                ) : (
                  <RefreshCw className="w-4 h-4 mr-1" />
                )}
                Refresh Menu
              </button>
            </div>
          </div>
          <div className="space-y-3">
            <div className="flex justify-between py-2 border-b border-border">
              <dt className="text-sm text-text-muted">Menu Page URL</dt>
              <dd className="text-sm text-text-primary font-mono">
                <a
                  href={`/m/${restaurant.website_slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline flex items-center gap-1"
                >
                  /m/{restaurant.website_slug}
                  <ExternalLink className="w-3 h-3" />
                </a>
              </dd>
            </div>
            <div className="flex justify-between py-2 border-b border-border">
              <dt className="text-sm text-text-muted">Full URL (for SMS)</dt>
              <dd className="text-sm text-text-primary font-mono truncate max-w-xs">
                <a
                  href={`${APP_BASE_URL}/m/${restaurant.website_slug}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-primary hover:underline"
                >
                  {APP_BASE_URL.replace(/^https?:\/\//, "")}/m/{restaurant.website_slug}
                </a>
              </dd>
            </div>
            <p className="text-xs text-text-muted pt-2">
              This menu is automatically imported from the restaurant's POS connection (Square/Clover) and refreshes every 24 hours.
              Use the Refresh Menu button to force an immediate update.
            </p>
          </div>
        </div>
      )}

      {/* Social Media */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-text-primary flex items-center gap-2">
            <Globe className="w-5 h-5 text-text-muted" />
            Social Media Links
          </h3>
          {editingSection === "social" ? <SaveCancelButtons /> : <EditButton section="social" />}
        </div>

        {editingSection === "social" ? (
          <dl className="space-y-3">
            {renderInput("facebook_url", "Facebook URL", "url")}
            {renderInput("instagram_url", "Instagram URL", "url")}
          </dl>
        ) : (
          <div className="grid grid-cols-3 gap-4">
            <div>
              <p className="text-xs text-text-muted">Facebook</p>
              {restaurant.facebook_url ? (
                <a
                  href={restaurant.facebook_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-primary hover:underline flex items-center gap-1"
                >
                  View <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <p className="text-sm text-text-muted">Not provided</p>
              )}
            </div>
            <div>
              <p className="text-xs text-text-muted">Instagram</p>
              {restaurant.instagram_url ? (
                <a
                  href={restaurant.instagram_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-sm text-primary hover:underline flex items-center gap-1"
                >
                  View <ExternalLink className="w-3 h-3" />
                </a>
              ) : (
                <p className="text-sm text-text-muted">Not provided</p>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Google Business Profile Management */}
      <GoogleBusinessSection restaurant={restaurant} />

      {/* Scraped Brand Data */}
      {Object.keys(brandData).length > 0 && (
        <div className="card">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-lg font-semibold text-text-primary flex items-center gap-2">
              <Globe className="w-5 h-5 text-text-muted" />
              Scraped Brand Data
            </h3>
            {editingSection === "brand" ? <SaveCancelButtons /> : <EditButton section="brand" />}
          </div>

          {editingSection === "brand" ? (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                <div>
                  <label className="text-xs text-text-muted block mb-1">Business Name</label>
                  <input
                    type="text"
                    value={(formData.scraped_brand_data as BrandData)?.businessName || brandData.businessName || ""}
                    onChange={(e) => handleBrandDataChange("businessName", e.target.value)}
                    className="input py-1 px-2 text-sm w-full"
                  />
                </div>
                <div>
                  <label className="text-xs text-text-muted block mb-1">Cuisine Type</label>
                  <input
                    type="text"
                    value={(formData.scraped_brand_data as BrandData)?.cuisineType || brandData.cuisineType || ""}
                    onChange={(e) => handleBrandDataChange("cuisineType", e.target.value)}
                    className="input py-1 px-2 text-sm w-full"
                  />
                </div>
                <div>
                  <label className="text-xs text-text-muted block mb-1">Brand Voice</label>
                  <input
                    type="text"
                    value={(formData.scraped_brand_data as BrandData)?.brandVoice || brandData.brandVoice || ""}
                    onChange={(e) => handleBrandDataChange("brandVoice", e.target.value)}
                    className="input py-1 px-2 text-sm w-full"
                  />
                </div>
                <div>
                  <label className="text-xs text-text-muted block mb-1">Price Range</label>
                  <input
                    type="text"
                    value={(formData.scraped_brand_data as BrandData)?.priceRange || brandData.priceRange || ""}
                    onChange={(e) => handleBrandDataChange("priceRange", e.target.value)}
                    className="input py-1 px-2 text-sm w-full"
                  />
                </div>
              </div>
              <div>
                <label className="text-xs text-text-muted block mb-1">Atmosphere</label>
                <input
                  type="text"
                  value={(formData.scraped_brand_data as BrandData)?.atmosphere || brandData.atmosphere || ""}
                  onChange={(e) => handleBrandDataChange("atmosphere", e.target.value)}
                  className="input py-1 px-2 text-sm w-full"
                />
              </div>
              <div>
                <label className="text-xs text-text-muted block mb-1">Logo URL</label>
                <input
                  type="url"
                  value={(formData.scraped_brand_data as BrandData)?.logoUrl || brandData.logoUrl || ""}
                  onChange={(e) => handleBrandDataChange("logoUrl", e.target.value)}
                  className="input py-1 px-2 text-sm w-full"
                />
              </div>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
                {brandData.businessName && (
                  <div>
                    <p className="text-xs text-text-muted">Business Name</p>
                    <p className="text-sm text-text-primary font-medium">{brandData.businessName}</p>
                  </div>
                )}
                {brandData.cuisineType && (
                  <div>
                    <p className="text-xs text-text-muted">Cuisine Type</p>
                    <p className="text-sm text-text-primary font-medium">{brandData.cuisineType}</p>
                  </div>
                )}
                {brandData.brandVoice && (
                  <div>
                    <p className="text-xs text-text-muted">Brand Voice</p>
                    <p className="text-sm text-text-primary capitalize">{brandData.brandVoice}</p>
                  </div>
                )}
                {brandData.priceRange && (
                  <div>
                    <p className="text-xs text-text-muted">Price Range</p>
                    <p className="text-sm text-text-primary capitalize">{brandData.priceRange}</p>
                  </div>
                )}
                {brandData.atmosphere && (
                  <div className="col-span-2 lg:col-span-4">
                    <p className="text-xs text-text-muted">Atmosphere</p>
                    <p className="text-sm text-text-primary capitalize">{brandData.atmosphere}</p>
                  </div>
                )}
              </div>
              {brandData.specialties && brandData.specialties.length > 0 && (
                <div className="mt-4">
                  <p className="text-xs text-text-muted mb-2">Specialties</p>
                  <div className="flex flex-wrap gap-2">
                    {brandData.specialties.map((item, i) => (
                      <span
                        key={i}
                        className="px-2 py-1 bg-surface-light rounded text-xs text-text-secondary"
                      >
                        {item}
                      </span>
                    ))}
                  </div>
                </div>
              )}
              {restaurant.existing_website_url && (
                <div className="mt-4 pt-4 border-t border-border">
                  <p className="text-xs text-text-muted">Source Website</p>
                  <a
                    href={restaurant.existing_website_url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-sm text-primary hover:underline flex items-center gap-1"
                  >
                    {restaurant.existing_website_url}
                    <ExternalLink className="w-3 h-3" />
                  </a>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Compliance Controls */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-text-primary flex items-center gap-2">
            <MessageSquare className="w-5 h-5 text-text-muted" />
            A2P Compliance Controls
          </h3>
          {editingSection === "compliance" ? <SaveCancelButtons /> : <EditButton section="compliance" />}
        </div>

        {editingSection === "compliance" ? (
          <div className="space-y-4">
            <label className="label cursor-pointer justify-start gap-3">
              <input
                type="checkbox"
                className="checkbox checkbox-sm"
                checked={Boolean(
                  formData.a2p_marketing_enabled ?? restaurant.a2p_marketing_enabled ?? false
                )}
                onChange={(e) => handleInputChange("a2p_marketing_enabled", e.target.checked)}
              />
              <span className="label-text">
                Enable marketing intent campaign (`MARKETING`) in addition to transactional (`CUSTOMER_CARE`)
              </span>
            </label>
            <div>
              <label className="text-xs text-text-muted block mb-1">Brand Type</label>
              <AppSelect
                value={(formData.a2p_brand_type as string | null) ?? restaurant.a2p_brand_type ?? "STANDARD"}
                onValueChange={(value) => handleInputChange("a2p_brand_type", value)}
                triggerClassName="h-9 w-full max-w-xs rounded-lg px-3 py-2 text-sm"
                options={[
                  { value: "STANDARD", label: "STANDARD" },
                  { value: "SOLE_PROPRIETOR", label: "SOLE_PROPRIETOR" },
                ]}
              />
            </div>
          </div>
        ) : (
          <dl className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div>
              <dt className="text-xs text-text-muted">Marketing Intent</dt>
              <dd className="text-sm text-text-primary">
                {restaurant.a2p_marketing_enabled ? "Enabled" : "Disabled"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted">Compliance Snapshot Version</dt>
              <dd className="text-sm text-text-primary">
                {restaurant.a2p_compliance_version || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted">Compliance Snapshot Hash</dt>
              <dd className="text-sm text-text-primary font-mono break-all">
                {complianceSnapshotHash || "—"}
              </dd>
            </div>
          </dl>
        )}
      </div>

      {/* Twilio Registration Status */}
      <div className="card">
        <div className="flex items-center justify-between mb-4">
          <h3 className="text-lg font-semibold text-text-primary">Twilio Registration IDs</h3>
          {editingSection === "twilio" ? <SaveCancelButtons /> : <EditButton section="twilio" />}
        </div>
        <p className="text-sm text-text-muted mb-4">
          These IDs are populated after manual A2P registration submission.
        </p>

        {editingSection === "twilio" ? (
          <dl className="grid grid-cols-3 gap-4">
            <div>
              <label className="text-xs text-text-muted block mb-1">Customer Profile SID</label>
              <input
                type="text"
                value={formData.twilio_customer_profile_sid ?? restaurant.twilio_customer_profile_sid ?? ""}
                onChange={(e) => handleInputChange("twilio_customer_profile_sid", e.target.value || null)}
                className="input py-1 px-2 text-sm w-full font-mono"
                placeholder="BU..."
              />
            </div>
            <div>
              <label className="text-xs text-text-muted block mb-1">Brand SID</label>
              <input
                type="text"
                value={formData.twilio_brand_sid ?? restaurant.twilio_brand_sid ?? ""}
                onChange={(e) => handleInputChange("twilio_brand_sid", e.target.value || null)}
                className="input py-1 px-2 text-sm w-full font-mono"
                placeholder="BN..."
              />
            </div>
            <div>
              <label className="text-xs text-text-muted block mb-1">Campaign SID</label>
              <input
                type="text"
                value={formData.twilio_campaign_sid ?? restaurant.twilio_campaign_sid ?? ""}
                onChange={(e) => handleInputChange("twilio_campaign_sid", e.target.value || null)}
                className="input py-1 px-2 text-sm w-full font-mono"
                placeholder="QE..."
              />
            </div>
          </dl>
        ) : (
          <dl className="grid grid-cols-3 gap-4">
            <div>
              <dt className="text-xs text-text-muted">Customer Profile SID</dt>
              <dd className="text-sm text-text-primary font-mono">
                {restaurant.twilio_customer_profile_sid || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted">Brand SID</dt>
              <dd className="text-sm text-text-primary font-mono">
                {restaurant.twilio_brand_sid || "—"}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-text-muted">Campaign SID</dt>
              <dd className="text-sm text-text-primary font-mono">
                {restaurant.twilio_campaign_sid || "—"}
              </dd>
            </div>
          </dl>
        )}
      </div>
    </div>
  );
}

// Google Business Profile Management Section
function GoogleBusinessSection({ restaurant }: { restaurant: Restaurant }) {
  const [loading, setLoading] = useState(false);
  const [updatingPhone, setUpdatingPhone] = useState(false);
  const [updatingDescription, setUpdatingDescription] = useState(false);
  const [googleData, setGoogleData] = useState<{
    currentPhone: string | null;
    currentDescription: string | null;
  } | null>(null);
  const [message, setMessage] = useState<{ type: "success" | "error"; text: string } | null>(null);

  const isConnected = !!restaurant.google_business_profile_account_id;

  const fetchGoogleData = async () => {
    if (!isConnected) return;
    setLoading(true);
    try {
      const response = await fetch(`/api/admin/restaurants/${restaurant.id}/google-business`);
      const data = await response.json();
      if (response.ok) {
        setGoogleData({
          currentPhone: data.currentPhone,
          currentDescription: data.currentDescription,
        });
      }
    } catch (error) {
      console.error("Failed to fetch Google Business data:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleSyncPhone = async () => {
    setUpdatingPhone(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/restaurants/${restaurant.id}/google-business`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "update_phone" }),
      });
      const data = await response.json();
      if (response.ok) {
        setMessage({ type: "success", text: data.message });
        fetchGoogleData();
      } else {
        setMessage({ type: "error", text: data.error || "Failed to update phone" });
      }
    } catch (error) {
      setMessage({ type: "error", text: "Failed to update phone" });
    } finally {
      setUpdatingPhone(false);
    }
  };

  const handleAppendDescription = async () => {
    setUpdatingDescription(true);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/restaurants/${restaurant.id}/google-business`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "append_description" }),
      });
      const data = await response.json();
      if (response.ok) {
        setMessage({ type: "success", text: data.message });
        fetchGoogleData();
      } else {
        setMessage({ type: "error", text: data.error || "Failed to update description" });
      }
    } catch (error) {
      setMessage({ type: "error", text: "Failed to update description" });
    } finally {
      setUpdatingDescription(false);
    }
  };

  return (
    <div className="card">
      <div className="flex items-center justify-between mb-4">
        <h3 className="text-lg font-semibold text-text-primary flex items-center gap-2">
          <Building2 className="w-5 h-5 text-text-muted" />
          Google Business Profile
        </h3>
        {isConnected && (
          <button
            onClick={fetchGoogleData}
            disabled={loading}
            className="btn btn-secondary text-sm"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            <span className="ml-1">Fetch Info</span>
          </button>
        )}
      </div>

      {message && (
        <div
          className={cn(
            "p-3 rounded-lg mb-4 text-sm",
            message.type === "success" ? "bg-green-500/10 text-green-400" : "bg-red-500/10 text-red-400"
          )}
        >
          {message.text}
        </div>
      )}

      <div className="space-y-4">
        {/* Connection Status */}
        <div>
          <p className="text-xs text-text-muted">Connection Status</p>
          <p className="text-sm text-text-primary">
            {isConnected ? (
              <span className="flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-green-400" />
                Connected: {restaurant.google_business_profile_name || restaurant.google_business_profile_account_id}
              </span>
            ) : (
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 text-yellow-400" />
                Not Connected - User must connect from Settings
              </span>
            )}
          </p>
        </div>

        {isConnected && (
          <>
            {/* Location ID */}
            {restaurant.google_business_profile_location_id && (
              <div>
                <p className="text-xs text-text-muted">Location ID</p>
                <p className="text-sm text-text-primary font-mono">
                  {restaurant.google_business_profile_location_id}
                </p>
              </div>
            )}

            {/* Twilio Number */}
            <div>
              <p className="text-xs text-text-muted">Twilio Number (to sync)</p>
              <p className="text-sm text-text-primary font-mono">
                {restaurant.twilio_number || "Not provisioned"}
              </p>
            </div>

            {/* Current Google Phone */}
            {googleData && (
              <div>
                <p className="text-xs text-text-muted">Current Phone on Google</p>
                <p className="text-sm text-text-primary">
                  {googleData.currentPhone || "Not set"}
                </p>
              </div>
            )}

            {/* Current Description */}
            {googleData && (
              <div>
                <p className="text-xs text-text-muted">Current Description on Google</p>
                <p className="text-sm text-text-primary whitespace-pre-wrap max-h-32 overflow-y-auto bg-surface-light p-2 rounded">
                  {googleData.currentDescription || "Not set"}
                </p>
              </div>
            )}

            {/* Action Buttons */}
            <div className="pt-4 border-t border-border space-y-3">
              <div className="flex gap-3">
                <button
                  onClick={handleSyncPhone}
                  disabled={updatingPhone || !restaurant.twilio_number}
                  className="btn btn-primary text-sm flex items-center gap-2"
                >
                  {updatingPhone ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Phone className="w-4 h-4" />
                  )}
                  Sync Twilio Number to Google
                </button>
                <button
                  onClick={handleAppendDescription}
                  disabled={updatingDescription}
                  className="btn btn-secondary text-sm flex items-center gap-2"
                >
                  {updatingDescription ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <MessageSquare className="w-4 h-4" />
                  )}
                  Add Ordering Message
                </button>
              </div>
              <p className="text-xs text-text-muted">
                &quot;Add Ordering Message&quot; will append: &quot;Text our phone number, Facebook, or Instagram to order!&quot;
              </p>
            </div>
          </>
        )}

        {!isConnected && (
          <p className="text-xs text-text-muted pt-2 border-t border-border">
            The restaurant owner must connect their Google Business Profile from the Settings page before you can manage it.
          </p>
        )}
      </div>
    </div>
  );
}
