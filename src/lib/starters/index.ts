import type { ProjectFiles } from "@/lib/sanitizeFiles";
import { landingFiles } from "./landing";
import { dashboardFiles } from "./dashboard";
import { crudFiles } from "./crud";
import { saasFiles } from "./saas";
import { storefrontFiles } from "./storefront";

export type StarterId =
  | "landing"
  | "dashboard"
  | "crud"
  | "saas"
  | "storefront";

export type StarterPack = {
  id: StarterId;
  label: string;
  description: string;
  /** Boot framework for WebContainer */
  framework: "react-vite";
  files: ProjectFiles;
};

const PACKS: StarterPack[] = [
  {
    id: "landing",
    label: "Landing page",
    description: "Hero + features — no backend",
    framework: "react-vite",
    files: landingFiles,
  },
  {
    id: "dashboard",
    label: "Dashboard",
    description: "Sidebar + metric cards — local state only",
    framework: "react-vite",
    files: dashboardFiles,
  },
  {
    id: "crud",
    label: "CRUD list",
    description: "Add / edit / delete in memory — no database",
    framework: "react-vite",
    files: crudFiles,
  },
  {
    id: "saas",
    label: "SaaS marketing",
    description: "Pricing + sign-in UI — no real auth/DB",
    framework: "react-vite",
    files: saasFiles,
  },
  {
    id: "storefront",
    label: "Storefront",
    description: "Catalog + in-memory cart — no payments",
    framework: "react-vite",
    files: storefrontFiles,
  },
];

export function listStarters(): StarterPack[] {
  return PACKS;
}

export function getStarter(id: string): StarterPack | undefined {
  return PACKS.find((p) => p.id === id);
}

/** Paths that must never appear in a Phase 13 starter (no forced DB/API). */
const FORBIDDEN =
  /(?:^|\/)(lib\/db\.ts|app\/api\/|pages\/api\/|prisma\/|\.env)/i;

export function starterHasForcedBackend(files: ProjectFiles): boolean {
  return Object.keys(files).some((p) => FORBIDDEN.test(p.replace(/^\//, "")));
}
