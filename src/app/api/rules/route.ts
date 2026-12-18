import { NextResponse } from "next/server";
import { connectToDB } from "@/lib/db";
import GlobalRule, { mapCategoryToRuleFields } from "@/models/GlobalRule";
import { requireAdmin } from "@/lib/requireAdmin";
import { mongoErrorMessage } from "@/lib/mongoErrors";
import { sanitizeHiveRule } from "@/lib/sanitizeHiveRule";
import { rateLimit, clientKeyFromRequest } from "@/lib/rateLimit";

// GET: Fetch all rules (admin only)
export async function GET() {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    await connectToDB();
    const rules = await GlobalRule.find({}).sort({ createdAt: -1 });
    return NextResponse.json(rules);
  } catch (error: unknown) {
    return NextResponse.json(
      { error: mongoErrorMessage(error, "Failed to fetch rules") },
      { status: 500 }
    );
  }
}

// POST: Manually inject a master rule (admin only)
export async function POST(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const rl = rateLimit(`rules-admin:${clientKeyFromRequest(req)}`, 30, 60_000);
    if (!rl.ok) {
      return NextResponse.json(
        { error: "Too many rule writes." },
        { status: 429, headers: { "Retry-After": String(rl.retryAfterSec) } }
      );
    }

    const { content, category, ruleType, scope, enforcement } = await req.json();
    const cleaned = sanitizeHiveRule({ content, enforcement });
    if (!cleaned.ok) {
      return NextResponse.json({ error: cleaned.error }, { status: 400 });
    }

    await connectToDB();

    const mapped = mapCategoryToRuleFields(category);
    const newRule = await GlobalRule.create({
      content: cleaned.content,
      ruleType: ruleType || mapped.ruleType,
      scope: scope || mapped.scope,
      enforcement: cleaned.enforcement,
      embedding: [],
      isActive: true,
      isDeleted: false,
    });

    return NextResponse.json({ success: true, rule: newRule });
  } catch (error: unknown) {
    return NextResponse.json(
      { error: mongoErrorMessage(error, "Failed to create rule") },
      { status: 500 }
    );
  }
}

// PATCH: Toggle active / soft-delete (admin only)
export async function PATCH(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { id, isActive, isDeleted } = await req.json();
    if (!id) return NextResponse.json({ error: "Rule ID is required" }, { status: 400 });

    await connectToDB();

    const updateData: Record<string, boolean> = {};
    if (isActive !== undefined) updateData.isActive = isActive;
    if (isDeleted !== undefined) updateData.isDeleted = isDeleted;

    const updatedRule = await GlobalRule.findByIdAndUpdate(id, updateData, { new: true });
    if (!updatedRule) return NextResponse.json({ error: "Rule not found" }, { status: 404 });

    return NextResponse.json({ success: true, rule: updatedRule });
  } catch (error: unknown) {
    return NextResponse.json(
      { error: mongoErrorMessage(error, "Failed to update rule") },
      { status: 500 }
    );
  }
}

// DELETE: Permanently remove a rule (admin only)
export async function DELETE(req: Request) {
  const auth = await requireAdmin();
  if (!auth.ok) {
    return NextResponse.json({ error: auth.error }, { status: auth.status });
  }

  try {
    const { id } = await req.json();
    if (!id) return NextResponse.json({ error: "Rule ID is required" }, { status: 400 });

    await connectToDB();
    const deletedRule = await GlobalRule.findByIdAndDelete(id);
    if (!deletedRule) return NextResponse.json({ error: "Rule not found" }, { status: 404 });

    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    return NextResponse.json(
      { error: mongoErrorMessage(error, "Failed to delete rule") },
      { status: 500 }
    );
  }
}
