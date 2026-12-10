import { Text } from "@posthog/quill";
import Logo from "@hoggium/ui/primitives/Logo";

/**
 * The mascot mark beside the product name. Logo's own wordmark is brand
 * lettering inside the SVG, so setting only part of the name as text cannot
 * match it. The whole name is text instead.
 */
export function ProductWordmark() {
  return (
    <div className="flex items-center gap-2">
      <span className="flex [&>img]:h-[18px] [&>img]:w-auto">
        <Logo wordmark={false} />
      </span>
      <Text className="font-bold text-foreground text-md leading-none tracking-[-0.05em]">
        Hoggium Desktop
      </Text>
    </div>
  );
}
