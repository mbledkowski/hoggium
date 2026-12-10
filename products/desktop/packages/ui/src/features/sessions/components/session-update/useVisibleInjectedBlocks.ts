import type { InjectedBlock } from "@hoggium/core/editor/injectedBlocks";
import { visibleInjectedBlocks } from "@hoggium/ui/features/sessions/components/session-update/injectedBlocks";
import { useMemo } from "react";

export function useVisibleInjectedBlocks(
  blocks: InjectedBlock[],
): InjectedBlock[] {
  return useMemo(() => visibleInjectedBlocks(blocks), [blocks]);
}
