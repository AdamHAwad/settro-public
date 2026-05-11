import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    {
      error: "Studio music search has been removed.",
      code: "studio_feature_removed",
    },
    { status: 410 }
  );
}
