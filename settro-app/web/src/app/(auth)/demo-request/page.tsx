import { DemoRequestForm } from "@/components/acquisition/DemoRequestForm";
import { extractAttributionFields } from "@/lib/acquisition/shared.js";

export default async function DemoRequestPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedSearchParams = await searchParams;
  const interestKind =
    typeof resolvedSearchParams.interest === "string" &&
    resolvedSearchParams.interest.trim()
      ? resolvedSearchParams.interest.trim()
      : "demo_request";

  return (
    <div className="w-full flex justify-center px-4">
      <DemoRequestForm
        initialAttribution={extractAttributionFields(resolvedSearchParams)}
        initialInterestKind={interestKind}
      />
    </div>
  );
}

