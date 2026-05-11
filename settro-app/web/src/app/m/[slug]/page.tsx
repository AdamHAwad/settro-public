import { notFound } from "next/navigation";
import { Metadata } from "next";
import { createAdminClient } from "@/lib/supabase/admin";
import MenuPage from "./MenuPage";

interface MenuPageProps {
  params: Promise<{ slug: string }>;
}

export async function generateMetadata({ params }: MenuPageProps): Promise<Metadata> {
  const { slug } = await params;
  const supabase = createAdminClient();

  const { data: restaurant } = await supabase
    .from("restaurants")
    .select("name")
    .eq("website_slug", slug)
    .single();

  if (!restaurant) {
    return { title: "Menu" };
  }

  const name = restaurant.name;

  return {
    title: `${name} — Menu`,
    description: `View the menu for ${name}. Order online for pickup or delivery.`,
    openGraph: {
      title: `${name} — Menu`,
      description: `View the menu for ${name}. Order online for pickup or delivery.`,
      type: "website",
    },
  };
}

interface MenuCacheRow {
  menu_data: {
    categories: Array<{
      name: string;
      items: Array<{
        name: string;
        description?: string;
        price: string;
        price_cents?: number;
        image_url?: string;
        category: string;
        modifiers?: Array<{
          name: string;
          required: boolean;
          options: Array<{
            name: string;
            price_cents: number;
          }>;
        }>;
      }>;
    }>;
    total_items: number;
    total_categories: number;
  };
  scrape_status: string;
  last_synced_at: string | null;
}

export default async function MenuSlugPage({ params }: MenuPageProps) {
  const { slug } = await params;
  const supabase = createAdminClient();

  // Fetch restaurant with menu cache (include twilio_number for SMS ordering)
  const { data: restaurant, error } = await supabase
    .from("restaurants")
    .select("id, name, logo_url, ordering_url, website_slug, twilio_number, ordering_site_type")
    .eq("website_slug", slug)
    .single();

  if (error || !restaurant) {
    notFound();
  }

  const orderingSiteType =
    typeof restaurant.ordering_site_type === "string"
      ? restaurant.ordering_site_type
      : null;
  const posType =
    orderingSiteType === "square"
      ? "square"
      : orderingSiteType === "clover"
        ? "clover"
        : null;

  // Fetch menu cache separately
  const { data: menuCacheRows } = posType
    ? await supabase
        .from("restaurant_menu_cache")
        .select("menu_data, scrape_status, last_synced_at")
        .eq("restaurant_id", restaurant.id)
        .eq("pos_type", posType)
        .limit(1)
    : { data: null };

  const menuCache = menuCacheRows?.[0] as MenuCacheRow | undefined;
  const menuData = menuCache?.menu_data;
  const scrapeStatus = menuCache?.scrape_status;

  // If menu is scraped and complete, show the hosted menu page
  if (menuData && scrapeStatus === "completed" && menuData.categories?.length > 0) {
    return (
      <MenuPage
        restaurant={{
          name: restaurant.name,
          logo_url: restaurant.logo_url,
          ordering_url: restaurant.ordering_url,
          website_slug: restaurant.website_slug,
          phone_number: restaurant.twilio_number,
        }}
        menuData={menuData}
      />
    );
  }

  // Fallback: Show loading state with link to ordering URL
  return (
    <div className="min-h-screen bg-white flex items-center justify-center font-sans">
      <div className="text-center p-8 max-w-md">
        <h1 className="text-2xl font-bold text-gray-900 mb-4">
          {restaurant.name}
        </h1>

        {scrapeStatus === "in_progress" ? (
          <>
            <div className="flex justify-center mb-6">
              <div className="w-8 h-8 border-4 border-purple-600 border-t-transparent rounded-full animate-spin" />
            </div>
            <p className="text-gray-600 mb-6">
              We&apos;re preparing the menu for you...
            </p>
          </>
        ) : scrapeStatus === "failed" ? (
          <p className="text-gray-600 mb-6">
            Menu is temporarily unavailable. Please view it directly.
          </p>
        ) : (
          <p className="text-gray-600 mb-6">
            Menu is being prepared...
          </p>
        )}

        <p className="text-sm text-gray-600">
          Ordering is handled directly in chat. Message the restaurant to place your order.
        </p>

        <p className="text-xs text-gray-400 mt-8">
          Powered by <span className="text-purple-600 font-medium">Settro</span>
        </p>
      </div>
    </div>
  );
}
