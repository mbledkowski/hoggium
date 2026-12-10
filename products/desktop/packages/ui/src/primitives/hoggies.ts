import mark from "../assets/brand/hoggium-logo-color.svg";

/**
 * Hoggium ships one mascot mark, so every slug resolves to the same artwork.
 * The parameter is kept so call sites that name a pose stay unchanged.
 */
export function hoggiePng(_slug: string): string {
  return mark;
}
