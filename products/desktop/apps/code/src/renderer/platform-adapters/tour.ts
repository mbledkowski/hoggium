import { registerTour } from "@hoggium/core/tour/tourRegistry";
import { useOnboardingStore } from "@hoggium/ui/features/onboarding/onboardingStore";
import { useTourStore } from "@hoggium/ui/features/tour/tourStore";
import { createFirstTaskTour } from "@hoggium/ui/features/tour/tours/createFirstTaskTour";

export function initTours(): void {
  registerTour(createFirstTaskTour);
  const { hasCompletedOnboarding } = useOnboardingStore.getState();
  useTourStore.getState().applyReturningUserMigration(hasCompletedOnboarding);
}
