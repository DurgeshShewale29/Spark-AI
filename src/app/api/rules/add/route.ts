import { NextResponse } from "next/server";
import { connectToDB } from "@/lib/db";
import GlobalRule, { mapCategoryToRuleFields } from "@/models/GlobalRule";
import { currentUser } from "@clerk/nextjs/server";
import { mongoErrorMessage } from "@/lib/mongoErrors";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";
import { requireAdmin } from "@/lib/requireAdmin";
import { sanitizeHiveRule } from "@/lib/sanitizeHiveRule";
import { redactSecrets } from "@/lib/redactSecrets";

/**
 * Auto-learn endpoint used by the IDE when the model emits <NEW_RULE>.
 * Authenticated users may submit candidates; only admins create active rules.
 * Non-admin submissions are stored inactive until an admin activates them.
 */
export async function POST(req: Request) {
  try {
    const rl = rateLimit(`rules-add:${clientKeyFromRequest(req)}`, 20, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Too many rule submissions. Try again shortly." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const user = await currentUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const { content, category, ruleType, scope, enforcement } = await req.json();
    const cleaned = sanitizeHiveRule({ content, enforcement });
    if (!cleaned.ok) {
      return NextResponse.json({ error: cleaned.error }, { status: 400 });
    }

    const admin = await requireAdmin();
    const activateNow = admin.ok;

    await connectToDB();
    const mapped = mapCategoryToRuleFields(category || "auto-learned");
    const newRule = await GlobalRule.create({
      content: cleaned.content,
      ruleType: ruleType || mapped.ruleType,
      scope: scope || mapped.scope,
      enforcement: cleaned.enforcement,
      embedding: [],
      isActive: activateNow,
      isDeleted: false,
    });

    return NextResponse.json({
      success: true,
      rule: newRule,
      pendingReview: !activateNow,
    });
  } catch (error) {
    console.error(
      "[GLOBAL_RULE_ADD_ERROR]",
      redactSecrets(error instanceof Error ? error.message : String(error))
    );
    return NextResponse.json(
      { error: mongoErrorMessage(error, "Internal Server Error") },
      { status: 500 }
    );
  }
}
