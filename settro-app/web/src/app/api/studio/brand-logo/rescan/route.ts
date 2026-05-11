import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    {
      error: "Studio logo enhancement has been removed.",
      code: "studio_feature_removed",
    },
    { status: 410 }
  );
}
