import { ArrowClockwise, CheckCircle } from "@phosphor-icons/react";
import {
  Button,
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
  Text,
} from "@posthog/quill";
import { ANALYTICS_EVENTS } from "@posthog/shared/analytics-events";
import { useAuthenticatedClient } from "@hoggium/ui/features/auth/authClient";
import {
  authKeys,
  useCurrentUser,
} from "@hoggium/ui/features/auth/useCurrentUser";
import { track } from "@hoggium/ui/shell/analytics";
import { useQueryClient } from "@tanstack/react-query";
import { type ReactNode, useState } from "react";
import type { OrgConsent } from "./useOrgConsent";

interface ConsentPanelProps {
  consent: Extract<OrgConsent, { status: "resolved" }>;
  requirements?: {
    needsAiConsent: boolean;
  };
  isAdmin: boolean;
  onSubmittingChange?: (isSubmitting: boolean) => void;
}

export function ConsentPanel({
  consent,
  requirements,
  isAdmin,
  onSubmittingChange,
}: ConsentPanelProps) {
  const client = useAuthenticatedClient();
  const queryClient = useQueryClient();
  const { data: currentUser } = useCurrentUser({
    client,
    refetchOnWindowFocus: "always",
  });
  const [submitting, setSubmitting] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const organization = currentUser?.organization;
  const showAiConsent = requirements?.needsAiConsent ?? consent.needsAiConsent;

  const accept = async (): Promise<void> => {
    if (!organization || submitting) return;
    setError(null);
    setSubmitting(true);
    onSubmittingChange?.(true);

    try {
      await client.approveAiDataProcessing(organization.id);
      track(ANALYTICS_EVENTS.AI_CONSENT_GRANTED_INAPP);
      await queryClient.invalidateQueries({
        queryKey: authKeys.currentUsers(),
      });
    } catch {
      setError(
        "Could not approve AI data processing. Try again or contact your administrator.",
      );
    } finally {
      setSubmitting(false);
      onSubmittingChange?.(false);
    }
  };

  const refresh = async (): Promise<void> => {
    if (refreshing || submitting) return;
    setRefreshing(true);
    setError(null);
    try {
      await consent.retry();
    } catch {
      setError(
        "Could not refresh organization consent. Try again or contact your administrator.",
      );
    } finally {
      setRefreshing(false);
    }
  };

  return (
    <div className="flex w-full max-w-[560px] flex-col gap-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="font-bold text-2xl text-foreground tracking-[-0.02em]">
            Before you continue
          </h1>
          <Text size="sm" variant="muted">
            {organization?.name
              ? `Review the required items for ${organization.name}.`
              : "Review the required items for your organization."}
          </Text>
        </div>
        <Button
          variant="outline"
          size="sm"
          className="shrink-0"
          loading={refreshing}
          disabled={submitting}
          data-attr="consent-refresh"
          onClick={() => void refresh()}
        >
          <ArrowClockwise />
          Refresh
        </Button>
      </div>

      {showAiConsent && (
        <ConsentDecision
          title="AI data processing needs your approval"
          summary={
            organization?.name ? (
              <>
                Your "<strong>{organization.name}</strong>" organization hasn't
                approved AI data processing yet.
              </>
            ) : (
              "Your organization hasn't approved AI data processing yet."
            )
          }
          actionLabel="Approve AI data processing"
          adminHelp="Ask an organization admin to approve AI data processing."
          accepted={!consent.needsAiConsent}
          isAdmin={isAdmin}
          isLoading={submitting}
          isDisabled={submitting || !organization}
          onAccept={() => void accept()}
        >
          <Text size="sm" variant="muted">
            AI features send the relevant context to the AI gateway configured
            for this instance. Your data isn't used to train models by those
            providers.
          </Text>
        </ConsentDecision>
      )}

      {error && (
        <div
          role="alert"
          className="rounded-lg border border-destructive/40 bg-destructive/10 p-3 text-destructive-foreground text-sm"
        >
          {error}
        </div>
      )}
    </div>
  );
}

interface ConsentDecisionProps {
  title: string;
  summary: ReactNode;
  actionLabel: string;
  adminHelp: string;
  accepted: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  isDisabled: boolean;
  onAccept: () => void;
  children: ReactNode;
}

function ConsentDecision({
  title,
  summary,
  actionLabel,
  adminHelp,
  accepted,
  isAdmin,
  isLoading,
  isDisabled,
  onAccept,
  children,
}: ConsentDecisionProps) {
  return (
    <section
      className="rounded-lg border border-border bg-surface-primary px-4 py-4 transition-colors data-[accepted=true]:border-success-foreground/25"
      data-accepted={accepted}
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="min-w-0">
          <h2 className="font-semibold text-base text-foreground">{title}</h2>
          <Text className="mt-1" size="sm" variant="muted">
            {summary}
          </Text>
        </div>
        {accepted ? (
          <Button
            variant="outline"
            size="lg"
            className="h-9 shrink-0 px-3 text-sm text-success-foreground"
            disabled
          >
            <CheckCircle size={16} />
            Accepted
          </Button>
        ) : isAdmin ? (
          <Button
            variant="primary"
            size="lg"
            className="h-9 shrink-0 px-3 text-sm"
            loading={isLoading}
            disabled={isDisabled}
            onClick={onAccept}
          >
            {actionLabel}
          </Button>
        ) : null}
      </div>
      {!accepted && !isAdmin && (
        <div className="mt-3 flex flex-col items-start gap-2">
          <Text size="sm" variant="muted">
            {adminHelp}
          </Text>
        </div>
      )}
      <Collapsible className="mt-3 border-border border-t pt-2">
        <CollapsibleTrigger className="-ml-2 h-7 rounded-md px-2 text-muted-foreground hover:bg-fill-hover hover:text-foreground">
          Details
        </CollapsibleTrigger>
        <CollapsibleContent className="mt-1 ml-1 border-border border-l py-1 pl-3 text-sm leading-relaxed">
          {children}
        </CollapsibleContent>
      </Collapsible>
    </section>
  );
}
