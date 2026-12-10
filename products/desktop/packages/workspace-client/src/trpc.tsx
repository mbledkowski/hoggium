import type { AppRouter } from "@hoggium/workspace-server/trpc";
import { createTRPCContext } from "@trpc/tanstack-react-query";

export const {
  TRPCProvider: WorkspaceTRPCProvider,
  useTRPC: useWorkspaceTRPC,
} = createTRPCContext<AppRouter>();
