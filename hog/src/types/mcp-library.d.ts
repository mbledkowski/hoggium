// The tool catalog bundle `pnpm --filter @hoggium/mcp build:cli:library` writes. Its contract lives
// in a file with no imports, so hog type-checks without compiling the MCP sources.
declare module '@hoggium/mcp/dist/cli-library.mjs' {
    export function createApiToolLibrary(
        options?: import('@hoggium/mcp/src/cli/library-types').ApiToolLibraryOptions
    ): Promise<import('@hoggium/mcp/src/cli/library-types').ApiToolLibrary>
}

declare module '@hoggium/mcp/dist/cli-skills.mjs' {
    export function createSkillsLibrary(
        options: import('@hoggium/mcp/src/cli/library-types').SkillsLibraryOptions
    ): import('@hoggium/mcp/src/cli/library-types').SkillsLibrary
}
