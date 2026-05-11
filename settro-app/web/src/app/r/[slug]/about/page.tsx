import { createAdminClient } from "@/lib/supabase/admin";
import { sanitizeGeneratedWebsiteHtml } from "@/lib/sanitize";
import { notFound } from "next/navigation";
import { Metadata } from "next";

interface Props {
  params: Promise<{ slug: string }>;
}

async function getRestaurantBySlug(slug: string) {
  const supabase = createAdminClient();

  const { data: restaurant } = await supabase
    .from("restaurants")
    .select(
      "id, name, dba_name, legal_business_name, generated_about, website_slug"
    )
    .eq("website_slug", slug)
    .single();

  return restaurant;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  const restaurant = await getRestaurantBySlug(slug);

  if (!restaurant) {
    return {
      title: "Not Found",
    };
  }

  const businessName =
    restaurant.dba_name || restaurant.legal_business_name || restaurant.name;

  return {
    title: `About Us - ${businessName}`,
    description: `Learn more about ${businessName}. Our story, our mission, and what makes us special.`,
  };
}

export default async function AboutPage({ params }: Props) {
  const { slug } = await params;
  const restaurant = await getRestaurantBySlug(slug);

  if (!restaurant || !restaurant.generated_about) {
    notFound();
  }

  return (
    <div
      dangerouslySetInnerHTML={{ __html: sanitizeGeneratedWebsiteHtml(restaurant.generated_about) }}
      suppressHydrationWarning
    />
  );
}
