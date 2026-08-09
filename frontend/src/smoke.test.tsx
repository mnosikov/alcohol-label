import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

function Smoke() {
  return <h1>Alcohol Label Verifier</h1>;
}

describe("frontend harness", () => {
  it("renders a smoke component", () => {
    render(<Smoke />);
    expect(screen.getByRole("heading", { name: "Alcohol Label Verifier" })).toBeInTheDocument();
  });
});
