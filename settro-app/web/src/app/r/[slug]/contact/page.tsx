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
      "id, name, dba_name, legal_business_name, generated_contact, website_slug"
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
    title: `Contact Us - ${businessName}`,
    description: `Contact ${businessName}. Get in touch with us or sign up for SMS updates.`,
  };
}

export default async function ContactPage({ params }: Props) {
  const { slug } = await params;
  const restaurant = await getRestaurantBySlug(slug);

  if (!restaurant || !restaurant.generated_contact) {
    notFound();
  }

  return (
    <div
      dangerouslySetInnerHTML={{ __html: sanitizeGeneratedWebsiteHtml(restaurant.generated_contact) }}
      suppressHydrationWarning
    />
  );
}
