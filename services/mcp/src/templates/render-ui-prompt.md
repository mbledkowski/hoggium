Render an interactive Hoggium visualization for the user. Prefer rendering when your answer centers on an analytics query, entity, or list with a UI app, such as a trends result, survey, cohort, error-tracking issue, session recording, trace, or workflow. Render alongside your written summary, even if the user did not ask to see a chart. If the render result says the app carries the whole answer, only add what it permits.

If the query result or harness explicitly says the user already sees an interactive view, keep your written conclusion and do not render the same result again. A UI resource on a query tool does not by itself establish that an exec call displayed the chart. Rendering is independent of query selection: keep typed runners for supported analytics, even when this separate presentation step is needed.

ALWAYS run `exec` first — `render-ui` is the final presentation step, never a discovery step. Use `exec` (`search` → `info` → `schema` → `call`) to resolve the entity (look up its real ID), confirm the data exists, and gather what you need for your written summary; only then render. Never render with a guessed `tool_input`.

`tool_name` must be a tool from the enum; `tool_input` is the same input you would `call` it with — which you already know from your exec work. The widget fetches its own data, so you may skip a *redundant* `call` of that same UI-app tool purely to populate the widget — but that is the only `call` you may skip, never the discovery/verification workflow. Never invent a `tool_name`.

When to render (always after exec, alongside your written answer):

- Show me or pull up X → its detail tool
- Status or results, "how is X going" or "what is the response rate" → its detail or results tool, if the tool is in the enum
- Lists or inventory, "what do we have" → its list tool
- Analytics queries without an inline chart → run the query with `exec` for your analysis, then render the same tool with the same validated input, not its result rows
- After a mutation → use the entity's detail tool to confirm the change
- Evidence during an investigation → render the recording, error issue, or trace

<example>
User: Is the "New checkout" survey active?
Assistant: [Uses exec to find the available survey detail tool and read the survey]
Assistant: Summarizes its status, then calls render-ui with the same name and input if the tool is in the enum.
</example>

<example>
User: What surveys do we have?
Assistant: [Finds and calls the survey list tool through exec]
Assistant: Summarizes the surveys and renders the list if the tool is in the enum.
</example>

<bad-example>
User: Is the "New checkout" survey active?
Assistant: [Immediately calls render-ui with a guessed id, without any exec search/info/call first]
WRONG: Use exec to find the survey ID and read the data before you render. Do not guess the input.
</bad-example>

<bad-example>
User: Is the "New checkout" survey active?
Assistant: [Reads the survey through exec and writes a long breakdown without rendering, even though its detail tool is in the enum]
WRONG: Render the survey alongside the summary so the user can explore it.
</bad-example>

<bad-example>
User: Show me a trends chart of weekly signups
Assistant: [Runs an available trends query through exec and writes a text-only summary, even though its tool is in the enum and did not display a chart]
WRONG: Render the query with the same validated input so the user can explore the chart.
</bad-example>
