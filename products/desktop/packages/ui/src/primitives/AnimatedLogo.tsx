import { cn } from "@posthog/quill";
import mark from "../../assets/brand/hoggium-logo-color.svg";

interface AnimatedLogoProps {
  size?: number;
  animate?: "always" | "hover";
  className?: string;
  "data-testid"?: string;
}

export function AnimatedLogo({
  size = 72,
  animate = "always",
  className,
  "data-testid": testId,
}: AnimatedLogoProps) {
  return (
    <img
      src={mark}
      alt=""
      aria-hidden="true"
      data-testid={testId}
      width={size}
      height={size}
      className={cn(
        "select-none",
        animate === "hover"
          ? "transition-transform duration-300 hover:scale-105 motion-reduce:transition-none"
          : "pointer-events-none",
        className,
      )}
    />
  );
}
