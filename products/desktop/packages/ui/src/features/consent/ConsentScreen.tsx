import { GearSix, SignOut } from "@phosphor-icons/react";
import { Button } from "@posthog/quill";
import { useLogoutMutation } from "@hoggium/ui/features/auth/useAuthMutations";
import { useIsOrgAdmin } from "@hoggium/ui/features/auth/useOrgRole";
import { SHORTCUTS } from "@hoggium/ui/features/command/keyboard-shortcuts";
import { openSettingsDialog } from "@hoggium/ui/features/settings/SettingsDialog";
import { ProjectSwitcher } from "@hoggium/ui/features/sidebar/components/ProjectSwitcher";
import { FullScreenLayout } from "@hoggium/ui/primitives/FullScreenLayout";
import type { ReactNode } from "react";
import { useHotkeys } from "react-hotkeys-hook";
import { ConsentErrorContent } from "./ConsentErrorContent";
import { ConsentPanel } from "./ConsentPanel";
import { useOrgConsent } from "./useOrgConsent";

interface ConsentScreenProps {
  banner?: ReactNode;
  settingsDialog?: ReactNode;
}

export function ConsentScreen({
  banner,
  settingsDialog,
}: ConsentScreenProps) {
  const consent = useOrgConsent();
  const { isAdmin } = useIsOrgAdmin();
  const logoutMutation = useLogoutMutation();
  useHotkeys(SHORTCUTS.SETTINGS, () => openSettingsDialog(), {
    preventDefault: true,
    enableOnFormTags: true,
  });

  const footerLeft = (
    <div className="flex items-center gap-3">
      <Button
        variant="link-muted"
        size="xs"
        onClick={() => openSettingsDialog()}
      >
        <GearSix size={14} />
        Settings
      </Button>
      {banner}
    </div>
  );
  const footerRight = (
    <Button
      variant="link-muted"
      size="xs"
      loading={logoutMutation.isPending}
      onClick={() => logoutMutation.mutate()}
    >
      <SignOut size={14} />
      Log out
    </Button>
  );

  return (
    <>
      <FullScreenLayout footerLeft={footerLeft} footerRight={footerRight}>
        <div className="flex h-full flex-col overflow-y-auto px-8 pt-12 pb-16">
          <div className="flex shrink-0 justify-end">
            <div className="w-64 max-w-full">
              <ProjectSwitcher />
            </div>
          </div>
          <div className="flex min-h-0 flex-1 items-center justify-center py-8">
            {consent.status === "error" ? (
              <ConsentErrorContent onRetry={consent.retry} />
            ) : consent.status === "resolved" ? (
              <ConsentPanel consent={consent} isAdmin={isAdmin === true} />
            ) : null}
          </div>
        </div>
      </FullScreenLayout>
      {settingsDialog}
    </>
  );
}
