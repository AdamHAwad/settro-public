import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import ReelStudio from "./ReelStudio";

export default async function StudioPage() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: userRestaurant } = await supabase
    .from("user_restaurants")
    .select("restaurant_id")
    .eq("user_id", user.id)
    .single();

  if (!userRestaurant) {
    redirect("/onboarding");
  }

  return <ReelStudio />;
}
