import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { AuthLaunchScreen } from "../src/components/auth/AuthLaunchScreen";
import { he } from "../src/i18n/he";

describe("AuthLaunchScreen · branded loader (Wave 1)", () => {
  it("shows the large branded loader with the existing brand copy while verifying", () => {
    const { container } = render(<AuthLaunchScreen phase="session" />);
    const status = screen.getByRole("status");
    expect(status).toHaveAttribute("aria-live", "polite");
    expect(container.querySelector("svg[data-size='large']")).toBeInTheDocument();
    expect(status).toHaveTextContent(he.brand);
    expect(status).toHaveTextContent(he.authPlatformLabel);
    expect(status).toHaveTextContent(he.authLaunchVerifying);
    expect(status).toHaveTextContent(he.authLaunchPreparingWorkspace);
  });

  it("keeps the generic CSS spinner / pulsing diamond out of the screen", () => {
    const { container } = render(<AuthLaunchScreen phase="session" />);
    expect(container.querySelector(".auth-launch-diamond")).toBeNull();
    expect(container.querySelector(".auth-launch-step-spin")).toBeNull();
  });

  it("marks only the current stage with a small loader and keeps stage semantics", () => {
    const { container } = render(<AuthLaunchScreen phase="workspace" workspaceName="אבטחת הצפון" />);
    expect(screen.getByText("אבטחת הצפון")).toBeInTheDocument();
    const current = container.querySelector("[aria-current='step']");
    expect(current).toHaveTextContent("אבטחת הצפון");
    expect(current?.querySelector("svg[data-size='small']")).toBeInTheDocument();
    expect(container.querySelectorAll("svg[data-size='small']")).toHaveLength(1);
    expect(container.querySelectorAll("li.is-done")).toHaveLength(1);
  });

  it("keeps every loader decorative so the live region announces the text once", () => {
    const { container } = render(<AuthLaunchScreen phase="session" />);
    expect(screen.getAllByRole("status")).toHaveLength(1);
    for (const svg of container.querySelectorAll("svg")) expect(svg).toHaveAttribute("aria-hidden", "true");
  });

  it("swaps the loader for the ready state when initialisation completes", () => {
    const { container, rerender } = render(<AuthLaunchScreen phase="workspace" workspaceName="אבטחת הצפון" />);
    expect(container.querySelector("svg[data-size='large']")).toBeInTheDocument();
    rerender(<AuthLaunchScreen phase="ready" ready workspaceName="אבטחת הצפון" />);
    expect(container.querySelector("svg[data-size='large']")).toBeNull();
    expect(container.querySelector("svg[data-size='small']")).toBeNull();
    expect(screen.getByRole("status")).toHaveTextContent(he.authLaunchReady);
    expect(container.querySelector(".auth-launch-success")).toBeInTheDocument();
  });

  it("does not delay or fake progress: stages follow the phase prop only", () => {
    const { container, rerender } = render(<AuthLaunchScreen phase="session" />);
    expect(container.querySelector("[aria-current='step']")).toHaveTextContent(he.authLaunchVerifying);
    rerender(<AuthLaunchScreen phase="workspace" />);
    expect(container.querySelector("[aria-current='step']")).toHaveTextContent(he.authLaunchWorkspaceFallback);
  });
});
