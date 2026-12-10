import type { Schemas } from '@/api/generated'

// Local shapes for the event/property definition payloads returned by the
// projects endpoints. These used to alias the EE-generated
// `EnterpriseEventDefinition` / `EnterprisePropertyDefinition` schemas, which
// are no longer generated; the surviving project tools only need the wire
// shape, so it is declared here instead.
export interface ApiEventDefinition {
    readonly id: string
    name: string
    readonly owner?: Schemas.UserBasic | null
    description?: string | null
    tags?: unknown[]
    readonly created_at: string | null
    readonly updated_at: string | null
    readonly updated_by: Schemas.UserBasic
    readonly last_seen_at: string | null
    readonly last_updated_at: string
    verified?: boolean
    readonly verified_at: string | null
    readonly verified_by: Schemas.UserBasic
    hidden?: boolean | null
    readonly scheduled_deletion_at: string | null
    enforcement_mode?: Schemas.SchemaEnforcementModeEnum
    primary_property?: string | null
    readonly is_action: boolean
    readonly action_id: number
    readonly is_calculating: boolean
    readonly last_calculated_at: string
    readonly created_by: Schemas.UserBasic
    post_to_slack?: boolean
    default_columns?: string[]
    readonly media_preview_urls: readonly string[]
    readonly query_usage: Schemas.QueryUsage | null
}

export interface ApiPropertyDefinition {
    readonly id: string
    readonly name: string
    description?: string | null
    tags?: unknown[]
    readonly is_numerical: boolean
    readonly updated_at: string | null
    readonly updated_by: Schemas.UserBasic
    readonly is_seen_on_filtered_events: boolean | null
    property_type?: Schemas.PropertyTypeEnum | Schemas.BlankEnum | null
    verified?: boolean
    readonly verified_at: string | null
    readonly verified_by: Schemas.UserBasic
    hidden?: boolean | null
    readonly warehouse_origin: unknown
    readonly type: Schemas.PropertyDefinitionTypeNameEnum
    readonly group_type_index: number | null
    readonly query_usage: Schemas.QueryUsage | null
    readonly example_values: readonly string[] | null
}

export interface ApiUser {
    distinct_id: string
    first_name?: string
    last_name?: string
    email: string
    // Gates discovery of staff-only tools (those requiring an OAUTH_SCOPES_HIDDEN
    // scope). Optional because some tests construct partial users; treat absence
    // as not staff.
    is_staff?: boolean
    organizations: Array<{ id: string; name: string }>
    // `team` and `organization` mirror the Django User's nullable `current_team`
    // / `current_organization` FKs — the `/api/users/@me/` serializer returns
    // `null` when the user has no current selection (e.g. newly provisioned
    // accounts or users who left their last org). Callers must null-check.
    team: {
        id: number
        name: string
        timezone: string
        organization: string
    } | null
    organization: {
        id: string
        name: string
        // `/api/users/@me/` embeds the full OrganizationSerializer for the
        // current org, so the consent flag is always present on the wire; it is
        // optional here because some tests construct partial users.
        is_ai_data_processing_approved?: boolean | null
        // `/api/users/@me/` embeds the full OrganizationSerializer, so the org's
        // plan entitlements ride along too; used by the fallback path when a
        // team-scoped token can't fetch the org directly.
        available_product_features?: Array<{ key: string }> | null
    } | null
}

// `scoped_teams` and `scoped_organizations` arrive from the API as either an
// array or `null` (DRF serializer default). Callers must normalize null to []
// at the wire boundary (see `StateManager._fetchApiKey`); this type represents
// the post-normalization shape that the rest of the codebase consumes.
export interface ApiRedactedPersonalApiKey {
    is_impersonated?: boolean
    suppress_analytics?: boolean
    scopes: string[]
    scoped_teams: number[]
    scoped_organizations: string[]
    // Set only for a token minted for a sandboxed task run. Read from introspection, never a header.
    sandbox_task_id?: string
    // The tools a run with a picked tool list holds. Absent means no per-tool policy.
    mcp_allowed_tools?: string[]
    supports_step_up?: boolean
    user_distinct_id?: string | null
    current_organization_id?: string | null
    current_team_id?: number | null
}

export type ApiOAuthIntrospection =
    | {
          active: true
          is_impersonated?: boolean
          scope: string
          scoped_teams: number[]
          scoped_organizations: string[]
          client_name?: string
          client_id?: string
          sandbox_task_id?: string
          mcp_allowed_tools?: string[]
          supports_step_up?: boolean
          user_distinct_id?: string | null
          current_organization_id?: string | null
          current_team_id?: number | null
      }
    | {
          active: false
      }
