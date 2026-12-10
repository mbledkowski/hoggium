import { AvailableFeature } from '~/types'

// The backend refuses these features with an error when the organization lacks them
// (`is_feature_available` / `get_available_feature` under `posthog/` and `products/`), so on an
// installation without the proprietary components no pay gate for them can ever open.
// No backend code refuses the other features for lacking an entitlement, so their gates fall through.
export const BACKEND_ENFORCED_FEATURES: ReadonlySet<AvailableFeature> = new Set<AvailableFeature>([
    AvailableFeature.ACCESS_CONTROL,
    AvailableFeature.ROLE_BASED_ACCESS,
    AvailableFeature.PROPERTY_ACCESS_CONTROL,
    AvailableFeature.APPROVALS,
    AvailableFeature.ORGANIZATIONS_PROJECTS,
    AvailableFeature.ORGANIZATION_INVITE_SETTINGS,
    AvailableFeature.TWOFA_ENFORCEMENT,
    AvailableFeature.AUTOMATIC_PROVISIONING,
    AvailableFeature.ORGANIZATION_SECURITY_SETTINGS,
    AvailableFeature.IP_RESTRICTIONS,
    AvailableFeature.SAML,
    AvailableFeature.OIDC,
    AvailableFeature.SCIM,
    AvailableFeature.XAA_AUTHENTICATION,
    AvailableFeature.DATA_COLOR_THEMES,
    AvailableFeature.WHITE_LABELLING,
    AvailableFeature.HIGH_FREQUENCY_ALERTS,
    AvailableFeature.REAL_TIME_ALERTS,
    AvailableFeature.MEMBER_GOVERNANCE,
    AvailableFeature.SESSION_REPLAY_DATA_RETENTION,
])

export const isBackendEnforcedFeature = (feature: AvailableFeature): boolean => BACKEND_ENFORCED_FEATURES.has(feature)
