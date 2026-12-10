export interface ConsentRequirement {
  organizationId: string;
  required: boolean;
  needsAiConsent: boolean;
}

export function sampleConsentRequirement(
  current: ConsentRequirement | undefined,
  organizationId: string,
  needsAiConsent: boolean,
): ConsentRequirement {
  if (current?.organizationId === organizationId) return current;
  return {
    organizationId,
    required: needsAiConsent,
    needsAiConsent,
  };
}
