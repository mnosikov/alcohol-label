import { describe, expect, it } from "vitest";
import { filterCases } from "./ReviewQueue";
import type { CaseSummary } from "../api";

const cases: CaseSummary[] = [
  {
    id: "1",
    batch_id: null,
    source: "upload",
    status: "needs_review",
    current_recommendation: "needs_review",
    final_decision: null,
    issue_summary: "Warning mismatch",
    application_fields: { brand_name: "Alpha Brew", class_type: "Beer" },
    created_at: "2026-01-01T00:00:00Z",
  },
  {
    id: "2",
    batch_id: null,
    source: "upload",
    status: "approved",
    current_recommendation: "pass",
    final_decision: "approved",
    issue_summary: "",
    application_fields: { brand_name: "Beta Wine", class_type: "Wine" },
    created_at: "2026-01-02T00:00:00Z",
  },
];

describe("filterCases", () => {
  it("filters by status", () => {
    expect(filterCases(cases, "approved", "")).toHaveLength(1);
    expect(filterCases(cases, "approved", "")[0].id).toBe("2");
  });

  it("filters by query across brand and issue", () => {
    expect(filterCases(cases, null, "alpha")).toHaveLength(1);
    expect(filterCases(cases, null, "warning")).toHaveLength(1);
  });
});
