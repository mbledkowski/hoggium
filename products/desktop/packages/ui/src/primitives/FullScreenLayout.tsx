import { DotPatternBackground } from "@hoggium/ui/primitives/DotPatternBackground";
import { MathGridBackground } from "@hoggium/ui/primitives/MathGridBackground";
import { useThemeStore } from "@hoggium/ui/shell/themeStore";
import { Flex, Theme } from "@radix-ui/themes";
import type { ReactNode } from "react";
import { DraggableTitleBar } from "./DraggableTitleBar";

interface FullScreenLayoutProps {
  children: ReactNode;
  backgroundPattern?: "dots" | "grid";
  footerLeft?: ReactNode;
  footerRight?: ReactNode;
  /** Host-provided update banner shown in the default footer. */
  banner?: ReactNode;
  showFooter?: boolean;
  titleBarContent?: ReactNode;
}

export function FullScreenLayout({
  children,
  backgroundPattern = "dots",
  footerLeft,
  footerRight,
  banner,
  showFooter = true,
  titleBarContent,
}: FullScreenLayoutProps) {
  const isDarkMode = useThemeStore((state) => state.isDarkMode);

  return (
    <Theme
      appearance={isDarkMode ? "dark" : "light"}
      accentColor={isDarkMode ? "purple" : "ruby"}
      radius="medium"
    >
      <Flex
        direction="column"
        height="100vh"
        className="relative overflow-hidden"
      >
        <DraggableTitleBar>{titleBarContent}</DraggableTitleBar>

        <div className="absolute inset-0 bg-(--color-background)" />
        {backgroundPattern === "grid" ? (
          <MathGridBackground />
        ) : (
          <DotPatternBackground />
        )}

        <Flex
          direction="column"
          flexGrow="1"
          className="relative z-[1] min-h-0 w-full"
        >
          <Flex
            direction="column"
            flexGrow="1"
            overflow="hidden"
            className="min-h-0"
          >
            {children}
          </Flex>

          {showFooter && (
            <Flex
              justify="between"
              className="absolute right-[32px] bottom-[20px] left-[32px] z-[2]"
            >
              {footerLeft ?? (
                <Flex align="center" gap="3">
                  {banner}
                </Flex>
              )}
              {footerRight ?? <div />}
            </Flex>
          )}
        </Flex>
      </Flex>
    </Theme>
  );
}
