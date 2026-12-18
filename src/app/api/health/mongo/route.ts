import { NextResponse } from "next/server";
import mongoose from "mongoose";

/**
 * Phase 10 — Mongo connectivity probe for signed-in cloud features.
 * Does not throw at import time if MONGODB_URI is missing.
 */
export async function GET() {
  const uri = process.env.MONGODB_URI;
  if (!uri) {
    return NextResponse.json(
      {
        ok: false,
        status: "misconfigured",
        message:
          "MONGODB_URI is not set. Add it to .env.local (see .env.example).",
      },
      { status: 503 }
    );
  }

  try {
    const { connectToDB } = await import("@/lib/db");
    await connectToDB();
    const readyState = mongoose.connection.readyState;
    // 1 = connected
    if (readyState !== 1) {
      return NextResponse.json(
        {
          ok: false,
          status: "connecting",
          readyState,
          message: "MongoDB is not ready yet. Retry in a moment.",
        },
        { status: 503 }
      );
    }
    return NextResponse.json({
      ok: true,
      status: "connected",
      readyState,
      message: "MongoDB connected.",
    });
  } catch (error: unknown) {
    const { mongoErrorMessage } = await import("@/lib/mongoErrors");
    return NextResponse.json(
      {
        ok: false,
        status: "error",
        message: mongoErrorMessage(
          error,
          "Cannot reach MongoDB. Check Atlas Network Access (IP whitelist) and MONGODB_URI."
        ),
      },
      { status: 503 }
    );
  }
}
