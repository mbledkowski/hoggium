import { autoresearchCoreModule } from "@hoggium/core/autoresearch/autoresearch.module";
import { taskThreadCoreModule } from "@hoggium/core/canvas/taskThread.module";
import { inboxCoreModule } from "@hoggium/core/inbox/inbox.module";
import { githubConnectModule } from "@hoggium/core/integrations/githubConnect.module";
import { localMcpCoreModule } from "@hoggium/core/local-mcp/local-mcp.module";
import { onboardingModule } from "@hoggium/core/onboarding/onboarding.module";
import { setupCoreModule } from "@hoggium/core/setup/setup.module";
import { skillsCoreModule } from "@hoggium/core/skills/skills.module";
import { speechCoreModule } from "@hoggium/core/speech/speech.module";
import { CONTRIBUTION } from "@hoggium/di/contribution";
import { agentUiModule } from "@hoggium/ui/features/agent/agent.module";
import { authUiModule } from "@hoggium/ui/features/auth/auth.module";
import { billingUiModule } from "@hoggium/ui/features/billing/billing.module";
import { browserTabsUiModule } from "@hoggium/ui/features/browser-tabs/browser-tabs.module";
import { taskActivityUiModule } from "@hoggium/ui/features/canvas/task-activity/taskActivity.module";
import { cloneUiModule } from "@hoggium/ui/features/clone/clone.module";
import { connectivityUiModule } from "@hoggium/ui/features/connectivity/connectivity.module";
import { discordPresenceUiModule } from "@hoggium/ui/features/discord-presence/discordPresence.module";
import { fileWatcherUiModule } from "@hoggium/ui/features/file-watcher/file-watcher.module";
import { focusUiModule } from "@hoggium/ui/features/focus/focus.module";
import { missionControlUiModule } from "@hoggium/ui/features/mission-control/missionControl.module";
import { notificationsUiModule } from "@hoggium/ui/features/notifications/notifications.module";
import { provisioningUiModule } from "@hoggium/ui/features/provisioning/provisioning.module";
import { settingsUiModule } from "@hoggium/ui/features/settings/settings.module";
import { setupUiModule } from "@hoggium/ui/features/setup/setup.module";
import { workspaceUiModule } from "@hoggium/ui/features/workspace/workspace.module";
import {
  AnalyticsBootContribution,
  InboxDemoDevContribution,
} from "@renderer/contributions/app-boot.contributions";
import { container } from "@renderer/di/container";

export function registerDesktopContributions(): void {
  for (const module of [
    agentUiModule,
    authUiModule,
    autoresearchCoreModule,
    billingUiModule,
    taskActivityUiModule,
    taskThreadCoreModule,
    browserTabsUiModule,
    cloneUiModule,
    connectivityUiModule,
    discordPresenceUiModule,
    fileWatcherUiModule,
    focusUiModule,
    githubConnectModule,
    inboxCoreModule,
    localMcpCoreModule,
    missionControlUiModule,
    notificationsUiModule,
    onboardingModule,
    provisioningUiModule,
    settingsUiModule,
    setupCoreModule,
    setupUiModule,
    skillsCoreModule,
    speechCoreModule,
    workspaceUiModule,
  ]) {
    container.load(module);
  }

  container.bind(CONTRIBUTION).to(AnalyticsBootContribution).inSingletonScope();
  container.bind(CONTRIBUTION).to(InboxDemoDevContribution).inSingletonScope();
}
