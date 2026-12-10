import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { approveAiDataProcessing, track } = vi.hoisted(() => ({
  approveAiDataProcessing: vi.fn(),
  track: vi.fn(),
}));

vi.mock("@hoggium/ui/features/auth/authClient", () => ({
  useAuthenticatedClient: () => ({
    approveAiDataProcessing,
  }),
}));

vi.mock("@hoggium/ui/features/auth/useCurrentUser", () => ({
  authKeys: { currentUsers: () => ["auth", "current-user"] },
  useCurrentUser: () => ({
    data: { organization: { id: "org-id", name: "Example Org" } },
  }),
}));

vi.mock("@hoggium/ui/shell/analytics", () => ({ track }));

import { ANALYTICS_EVENTS } from "@posthog/shared/analytics-events";
import { ConsentPanel } from "./ConsentPanel";

function renderPanel(
  needsAiConsent: boolean,
  isAdmin = true,
  requirements?: { needsAiConsent: boolean },
  retry = vi.fn().mockResolvedValue(undefined),
) {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return render(
    <QueryClientProvider client={queryClient}>
      <ConsentPanel
        consent={{
          status: "resolved",
          organizationId: "org-id",
          needsAiConsent,
          satisfied: !needsAiConsent,
          retry,
        }}
        requirements={requirements}
        isAdmin={isAdmin}
      />
    </QueryClientProvider>,
  );
}

describe("ConsentPanel", () => {
  beforeEach(() => {
    approveAiDataProcessing.mockReset();
    track.mockReset();
  });

  it("lets an admin approve AI data processing", async () => {
    approveAiDataProcessing.mockResolvedValue(undefined);
    const user = userEvent.setup();
    renderPanel(true);

    await user.click(
      screen.getByRole("button", { name: "Approve AI data processing" }),
    );

    await waitFor(() =>
      expect(approveAiDataProcessing).toHaveBeenCalledExactlyOnceWith("org-id"),
    );
    expect(track).toHaveBeenCalledWith(
      ANALYTICS_EVENTS.AI_CONSENT_GRANTED_INAPP,
    );
  });

  it("keeps a failed decision recoverable", async () => {
    approveAiDataProcessing.mockRejectedValue(new Error("reauth required"));
    const user = userEvent.setup();
    renderPanel(true);

    await user.click(
      screen.getByRole("button", { name: "Approve AI data processing" }),
    );

    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(
      screen.getByRole("button", { name: "Approve AI data processing" }),
    ).toBeEnabled();
  });

  it("tells members to ask an admin", () => {
    renderPanel(true, false);

    expect(
      screen.queryByRole("button", { name: "Approve AI data processing" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(
        "Ask an organization admin to approve AI data processing.",
      ),
    ).toBeVisible();
  });

  it("marks the approved decision accepted", () => {
    renderPanel(false, true, { needsAiConsent: true });

    // Quill keeps a disabled button focusable, so the state is aria-disabled
    // rather than the native attribute.
    expect(screen.getByRole("button", { name: "Accepted" })).toHaveAttribute(
      "aria-disabled",
      "true",
    );
  });
});
