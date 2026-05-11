import { createAdminClient } from "@/lib/supabase/admin";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ExternalLink, Eye } from "lucide-react";

interface Props {
  params: Promise<{ slug: string }>;
}

async function getRestaurantBySlug(slug: string) {
  const supabase = createAdminClient();

  const { data: restaurant } = await supabase
    .from("restaurants")
    .select(
      "id, name, dba_name, legal_business_name, generated_website_html, website_slug, website_generated_at"
    )
    .eq("website_slug", slug)
    .single();

  return restaurant;
}

export default async function PreviewPage({ params }: Props) {
  const { slug } = await params;
  const restaurant = await getRestaurantBySlug(slug);

  if (!restaurant) {
    notFound();
  }

  // If no generated HTML, redirect to public page (which will show 404)
  if (!restaurant.generated_website_html) {
    redirect(`/r/${slug}`);
  }

  const businessName =
    restaurant.dba_name || restaurant.legal_business_name || restaurant.name;

  return (
    <div className="min-h-screen bg-surface">
      {/* Preview Header */}
      <div className="sticky top-0 z-50 bg-surface border-b border-border">
        <div className="max-w-7xl mx-auto px-4 py-3 flex items-center justify-between">
          <div className="flex items-center gap-4">
            <Link
              href={`/admin/restaurants/${restaurant.id}/a2p`}
              className="p-2 rounded-lg hover:bg-surface-light transition-colors"
            >
              <ArrowLeft className="w-5 h-5 text-text-secondary" />
            </Link>
            <div>
              <div className="flex items-center gap-2">
                <Eye className="w-4 h-4 text-primary" />
                <span className="text-sm font-medium text-text-primary">
                  Preview Mode
                </span>
              </div>
              <p className="text-xs text-text-muted">{businessName}</p>
            </div>
          </div>
          <div className="flex items-center gap-3">
            <span className="text-xs text-text-muted">
              Generated:{" "}
              {restaurant.website_generated_at
                ? new Date(restaurant.website_generated_at).toLocaleString()
                : "Unknown"}
            </span>
            <a
              href={`/r/${slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-primary text-sm"
            >
              <ExternalLink className="w-4 h-4 mr-1" />
              View Live
            </a>
          </div>
        </div>
      </div>

      {/* Preview Frame */}
      <div className="max-w-7xl mx-auto p-4">
        <div className="bg-white rounded-xl shadow-lg overflow-hidden border border-border">
          {/* Browser-like header */}
          <div className="bg-surface-light px-4 py-2 border-b border-border flex items-center gap-2">
            <div className="flex gap-1.5">
              <div className="w-3 h-3 rounded-full bg-red-400" />
              <div className="w-3 h-3 rounded-full bg-yellow-400" />
              <div className="w-3 h-3 rounded-full bg-green-400" />
            </div>
            <div className="flex-1 mx-4">
              <div className="bg-white rounded-lg px-3 py-1 text-sm text-text-muted font-mono">
                yoursite.settro.com/r/{slug}
              </div>
            </div>
          </div>

          {/* Website Content */}
          <div
            dangerouslySetInnerHTML={{
              __html: restaurant.generated_website_html,
            }}
            suppressHydrationWarning
          />
        </div>

        {/* Quick Links */}
        <div className="mt-4 flex items-center justify-center gap-4">
          <a
            href={`/r/${slug}/privacy`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary hover:underline flex items-center gap-1"
          >
            Privacy Policy
            <ExternalLink className="w-3 h-3" />
          </a>
          <span className="text-text-muted">•</span>
          <a
            href={`/r/${slug}/terms`}
            target="_blank"
            rel="noopener noreferrer"
            className="text-sm text-primary hover:underline flex items-center gap-1"
          >
            Terms of Service
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </div>
    </div>
  );
}
