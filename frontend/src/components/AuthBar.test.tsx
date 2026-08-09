import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import AuthBar from "../components/AuthBar";

describe("AuthBar", () => {
  it("shows sign-in when auth is required and logged out", () => {
    render(
      <AuthBar user={null} authRequired loading={false} onLogout={vi.fn()} />,
    );
    expect(screen.getByRole("heading", { name: "Sign in required" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Sign in with Google" })).toHaveAttribute(
      "href",
      "/api/auth/login",
    );
  });

  it("shows user chrome when logged in", () => {
    render(
      <AuthBar
        user={{
          id: "u1",
          email: "ada@example.com",
          name: "Ada",
          picture_url: null,
        }}
        authRequired
        loading={false}
        onLogout={vi.fn()}
      />,
    );
    expect(screen.getByText("Ada")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();
  });
});
