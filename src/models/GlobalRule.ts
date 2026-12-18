import mongoose, { Schema, Document } from "mongoose";

export type RuleType = "auto-learned" | "project-directive";
export type RuleScope = "frontend" | "backend" | "database" | "config" | "general";
/** Phase 7: strict = MUST obey; suggestion = soft guidance */
export type RuleEnforcement = "strict" | "suggestion";

export interface IGlobalRule extends Document {
  content: string;
  ruleType: RuleType;
  scope: RuleScope;
  enforcement: RuleEnforcement;
  isActive: boolean;
  isDeleted: boolean;
  embedding: number[];
}

/** Map legacy admin `category` strings onto schema fields. */
export function mapCategoryToRuleFields(category?: string): {
  ruleType: RuleType;
  scope: RuleScope;
} {
  const raw = (category || "").toLowerCase().trim();
  if (raw === "auto-learned") {
    return { ruleType: "auto-learned", scope: "general" };
  }
  if (
    raw === "frontend" ||
    raw === "backend" ||
    raw === "database" ||
    raw === "config" ||
    raw === "general"
  ) {
    return { ruleType: "project-directive", scope: raw };
  }
  // manual-injection / project-directive / unknown → static directive
  return { ruleType: "project-directive", scope: "general" };
}

const GlobalRuleSchema = new Schema<IGlobalRule>(
  {
    content: { type: String, required: true },
    ruleType: {
      type: String,
      default: "auto-learned",
      enum: ["auto-learned", "project-directive"],
    },
    scope: {
      type: String,
      default: "general",
      enum: ["frontend", "backend", "database", "config", "general"],
    },
    enforcement: {
      type: String,
      default: "suggestion",
      enum: ["strict", "suggestion"],
    },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    // Embeddings unused — Phase 7: filter-based Hive only (no vector RAG)
    embedding: { type: [Number], default: [] },
  },
  { timestamps: true }
);

// Admin UI historically used `category`; expose a virtual for display
GlobalRuleSchema.virtual("category").get(function (this: IGlobalRule) {
  if (this.ruleType === "auto-learned") return "auto-learned";
  if (this.scope && this.scope !== "general") return this.scope;
  return "project-directive";
});

GlobalRuleSchema.set("toJSON", { virtuals: true });
GlobalRuleSchema.set("toObject", { virtuals: true });

export default mongoose.models.GlobalRule ||
  mongoose.model<IGlobalRule>("GlobalRule", GlobalRuleSchema);