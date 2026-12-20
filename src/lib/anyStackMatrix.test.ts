/**
 * Any-language / any-domain coverage matrix for Spark profiles.
 * Asserts WC vs bridge paths — not that every stack boots in-browser.
 */
import { describe, expect, it } from "vitest";
import {
  inferProfileFromPrompt,
  profileFromCustomStack,
  detectProfileFromFiles,
  resolveProjectProfile,
  formatRunGuidance,
} from "./projectProfile";
import { listStarters, starterHasForcedBackend } from "./starters";

describe("any-language matrix", () => {
  const cases: { label: string; input: string; language: string; wc: boolean }[] =
    [
      { label: "Next.js", input: "nextjs", language: "typescript", wc: true },
      { label: "React Vite", input: "react-vite", language: "typescript", wc: true },
      { label: "Vue", input: "vue", language: "typescript", wc: true },
      { label: "Angular", input: "angular", language: "typescript", wc: true },
      { label: "Vanilla", input: "vanilla-vite", language: "javascript", wc: true },
      { label: "Python FastAPI", input: "python-fastapi", language: "python", wc: false },
      { label: "Flask", input: "flask", language: "python", wc: false },
      { label: "Django", input: "django", language: "python", wc: false },
      { label: "Go", input: "go gin", language: "go", wc: false },
      { label: "Rust", input: "rust axum", language: "rust", wc: false },
      { label: "Java Spring", input: "java spring", language: "java", wc: false },
      { label: "PHP Laravel", input: "php laravel", language: "php", wc: false },
      { label: "Express Node", input: "express nestjs", language: "typescript", wc: false },
      { label: "Static HTML", input: "static html", language: "html", wc: false },
    ];

  for (const c of cases) {
    it(`custom stack: ${c.label} → ${c.language} (wc=${c.wc})`, () => {
      const p = profileFromCustomStack(c.input);
      expect(p.language).toBe(c.language);
      expect(p.webcontainer).toBe(c.wc);
      if (!c.wc) {
        expect(p.previewKind).not.toBe("webcontainer");
        expect(formatRunGuidance(p).length).toBeGreaterThan(10);
      }
    });
  }

  it("prompt inference covers non-JS languages", () => {
    expect(inferProfileFromPrompt("Build a FastAPI CRM").language).toBe("python");
    expect(inferProfileFromPrompt("Go microservice with chi").language).toBe("go");
    expect(inferProfileFromPrompt("Rust axum API").language).toBe("rust");
    expect(inferProfileFromPrompt("Spring Boot inventory").language).toBe("java");
    expect(inferProfileFromPrompt("Laravel blog").language).toBe("php");
  });

  it("file detection covers lockfiles for major languages", () => {
    expect(
      detectProfileFromFiles({ "/requirements.txt": "fastapi\n" }).language
    ).toBe("python");
    expect(detectProfileFromFiles({ "/go.mod": "module x" }).language).toBe("go");
    expect(
      detectProfileFromFiles({ "/Cargo.toml": "[package]\nname='x'" }).language
    ).toBe("rust");
    expect(detectProfileFromFiles({ "/pom.xml": "<project/>" }).language).toBe(
      "java"
    );
    expect(
      detectProfileFromFiles({ "/composer.json": "{}" }).language
    ).toBe("php");
  });
});

describe("any-domain matrix (starters + resolve)", () => {
  it("instant starters cover multiple product domains without forced DB", () => {
    const ids = listStarters().map((s) => s.id).sort();
    expect(ids).toEqual([
      "crud",
      "dashboard",
      "landing",
      "saas",
      "storefront",
    ]);
    for (const pack of listStarters()) {
      expect(starterHasForcedBackend(pack.files)).toBe(false);
      expect(pack.framework).toBe("react-vite");
    }
  });

  it("domain prompts still resolve a usable profile (Auto)", () => {
    const domains = [
      "Build a hospital appointment booking portal",
      "Create an ecommerce fashion storefront",
      "Fintech wallet dashboard for transfers",
      "Edtech quiz app for students",
      "Real estate listings site",
      "Food delivery restaurant menu",
    ];
    for (const prompt of domains) {
      const p = resolveProjectProfile({ mode: "auto", prompt });
      expect(p.id).toBeTruthy();
      expect(p.label.length).toBeGreaterThan(0);
      // Greenfield web domains default to WC Next unless language hinted
      expect(p.webcontainer).toBe(true);
    }
  });

  it("domain + language together prefers language", () => {
    const p = resolveProjectProfile({
      mode: "auto",
      prompt: "Hospital appointments API in FastAPI with SQLAlchemy",
    });
    expect(p.language).toBe("python");
    expect(p.webcontainer).toBe(false);
  });
});
