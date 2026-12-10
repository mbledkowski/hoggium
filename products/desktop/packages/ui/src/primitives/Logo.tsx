import wordmarkColor from "../../assets/brand/hoggium-logo-full-color-light.svg";
import wordmarkLight from "../../assets/brand/hoggium-logo-full-grayscale-dark.svg";
import mark from "../../assets/brand/hoggium-logo-color.svg";

interface LogoProps {
  /** Render the full lockup (mark + wordmark) instead of the mark alone. */
  wordmark?: boolean;
  className?: string;
}

/**
 * Hoggium brand lockup. The supplied wordmark carries lettering inside the SVG,
 * so it is rendered as artwork rather than assembled from text.
 */
export default function Logo({ wordmark = false, className }: LogoProps) {
  if (!wordmark) {
    return <img src={mark} alt="Hoggium" className={className} />;
  }
  return (
    <>
      <img src={wordmarkColor} alt="Hoggium" className={`dark:hidden ${className ?? ""}`} />
      <img
        src={wordmarkLight}
        alt="Hoggium"
        className={`hidden dark:block ${className ?? ""}`}
      />
    </>
  );
}
