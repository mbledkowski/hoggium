import {
  BreadcrumbSegment,
  BreadcrumbSeparator,
} from "@hoggium/ui/primitives/Breadcrumb";
import { LoopIcon } from "@hoggium/ui/primitives/LoopIcon";
import { navigateToLoops } from "@hoggium/ui/router/navigationBridge";

export function LoopHeaderTitle({ label }: { label: string }) {
  return (
    <div className="flex w-full min-w-0 items-center gap-0.5">
      <BreadcrumbSegment
        icon={<LoopIcon size={12} className="shrink-0 text-gray-10" />}
        label="Loops"
        strong
        onClick={() => navigateToLoops()}
      />
      <BreadcrumbSeparator />
      <BreadcrumbSegment label={label} />
    </div>
  );
}
