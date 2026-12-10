import { Heart } from "@phosphor-icons/react";
import { Button } from "@posthog/quill";
import { useState } from "react";

const AFFIRMATIONS = [
  "You don't need help. You are enough.",
  "You can do it. Try harder.",
  "Have you tried believing in yourself?",
  "The answer was inside you the whole time.",
  "This is not a setback. It is a growth opportunity.",
  "You are exactly where you need to be.",
  "Somewhere out there, someone believes in you.",
];

function pickAffirmation(): string {
  return AFFIRMATIONS[Math.floor(Math.random() * AFFIRMATIONS.length)];
}

export function AffirmationButton() {
  const [affirmation, setAffirmation] = useState(pickAffirmation);

  return (
    <div className="flex items-center gap-3">
      <Button
        variant="default"
        size="sm"
        className="text-(--gray-11) opacity-50"
        data-attr="affirmation-cycle"
        onClick={() => setAffirmation(pickAffirmation())}
      >
        <Heart size={14} />
        {affirmation}
      </Button>
    </div>
  );
}
