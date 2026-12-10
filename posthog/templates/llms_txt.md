{% autoescape off %}# Hoggium app

> This is the Hoggium web app. Most pages need a login. Agents get better results from the MCP server or the API than from reading app pages.

- Do not crawl the app. Shared dashboards and shared links are private to the people who got them.
- After a person logs in, the app gives in-page tools through WebMCP. An agent in the browser can call them, so it does not need to click through the UI.

## Use Hoggium from an agent

- Install and configure the SDK with the setup agent: `npx @posthog/wizard@latest`.
{% if webmcp_available %}- Add Hoggium MCP to your agent: `npx @posthog/wizard mcp add`.
{% endif %}- [MCP server docs](https://posthog.com/docs/model-context-protocol): How to connect and authenticate.
- [API reference](https://posthog.com/docs/api): REST API. It uses a personal API key.
- [Personal API keys]({{ site_url }}/settings/user-api-keys): Create a key here.

## Docs

- [PostHog docs](https://posthog.com/docs): Product and SDK docs.
- [Docs for LLMs](https://posthog.com/llms.txt): The full docs index in llms.txt format.
{% endautoescape %}
