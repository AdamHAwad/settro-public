import { createAdminClient } from "@/lib/supabase/admin";
import { notFound } from "next/navigation";
import { Metadata } from "next";

interface Props {
  params: Promise<{ requestId: string }>;
  searchParams: Promise<{ code?: string }>;
}

const STATUS_COPY: Record<string, { title: string; body: string }> = {
  received: {
    title: "Request Received",
    body: "We received your deletion request and will process it shortly.",
  },
  queued: {
    title: "Request Queued",
    body: "Your deletion request is queued for processing.",
  },
  processing: {
    title: "Processing",
    body: "We are currently processing your deletion request.",
  },
  completed: {
    title: "Completed",
    body: "Your deletion request has been completed.",
  },
  no_data_found: {
    title: "No Matching Data Found",
    body: "We could not find matching data for this request in our systems.",
  },
  failed: {
    title: "Request Failed",
    body: "We could not complete your request automatically. Contact support with your confirmation code.",
  },
};

export const metadata: Metadata = {
  title: "Data Deletion Request Status",
  description: "Status page for Meta data deletion requests.",
};

export default async function DeletionStatusPage({ params, searchParams }: Props) {
  const { requestId } = await params;
  const { code } = await searchParams;

  const supabase = createAdminClient();
  const { data: record } = await supabase
    .from("meta_data_deletion_requests")
    .select("id, confirmation_code, status, created_at, completed_at, result_summary")
    .eq("id", requestId)
    .maybeSingle();

  if (!record) {
    notFound();
  }

  const hasValidCode = !!code && code === record.confirmation_code;
  const copy = STATUS_COPY[record.status] || {
    title: "Status Available",
    body: "Your request status is available.",
  };

  return (
    <main className="min-h-screen bg-gray-50 py-12">
      <div className="mx-auto max-w-2xl rounded-lg border border-gray-200 bg-white p-8 shadow-sm">
        <h1 className="text-2xl font-semibold text-gray-900">{copy.title}</h1>
        <p className="mt-3 text-sm text-gray-700">{copy.body}</p>

        <dl className="mt-8 space-y-4 text-sm">
          <div>
            <dt className="font-medium text-gray-900">Request ID</dt>
            <dd className="mt-1 break-all text-gray-700">{record.id}</dd>
          </div>
          <div>
            <dt className="font-medium text-gray-900">Status</dt>
            <dd className="mt-1 text-gray-700">{record.status}</dd>
          </div>
          <div>
            <dt className="font-medium text-gray-900">Submitted</dt>
            <dd className="mt-1 text-gray-700">{new Date(record.created_at).toLocaleString()}</dd>
          </div>
          {record.completed_at ? (
            <div>
              <dt className="font-medium text-gray-900">Completed</dt>
              <dd className="mt-1 text-gray-700">{new Date(record.completed_at).toLocaleString()}</dd>
            </div>
          ) : null}
          <div>
            <dt className="font-medium text-gray-900">Confirmation Code</dt>
            <dd className="mt-1 break-all text-gray-700">{record.confirmation_code}</dd>
          </div>
          {hasValidCode && record.result_summary ? (
            <div>
              <dt className="font-medium text-gray-900">Processing Summary</dt>
              <dd className="mt-1 overflow-x-auto rounded bg-gray-100 p-3 font-mono text-xs text-gray-800">
                {JSON.stringify(record.result_summary, null, 2)}
              </dd>
            </div>
          ) : null}
        </dl>

        {!hasValidCode ? (
          <p className="mt-6 rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            Provide a valid confirmation code in the URL query parameter (`?code=`) to view detailed processing summary.
          </p>
        ) : null}
      </div>
    </main>
  );
}
