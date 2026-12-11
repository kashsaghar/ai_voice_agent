const CONCERNED_RESPONSE =
  /\b(?:sorry|apolog(?:y|ize|ise)|unfortunately|i(?:'m| am) afraid|concern(?:ed|ing)?|frustrat(?:ing|ed)|difficult|problem|issue|trouble|unavailable|not available|cannot|can't|unable|no\s+(?:(?:available|open)\s+)?(?:appointments?|slots?|times?|openings?)|(?:there are )?no availability|none available|fully booked|booked up)\b/i;

const GREETING =
  /^\s*(?:hello|hi|hey|good (?:morning|afternoon|evening)|welcome)\b/i;

const HAPPY_RESPONSE =
  /\b(?:glad|happy|great|wonderful|perfect|excellent|fantastic|congratulations|confirmed|thank you|thanks|you(?:'re| are) welcome)\b/i;

const NOD_WORTHY_RESPONSE =
  /\b(?:yes|absolutely|certainly|of course|thank you|thanks|you(?:'re| are) welcome|great|wonderful|perfect|confirmed)\b/i;

export const EXPRESSION_RESET_DELAY_MS = 1800;
export const NOD_COOLDOWN_MS = 8000;
export const NOD_GESTURE_DURATION_SECONDS = 0.5;
export const NOD_GESTURE_TRANSITION_MS = 180;

export function classifyAssistantResponse(text) {
  const response = typeof text === "string" ? text : "";
  const expression = CONCERNED_RESPONSE.test(response)
    ? "concerned"
    : GREETING.test(response) || HAPPY_RESPONSE.test(response)
      ? "happy"
      : "neutral";

  return {
    expression,
    shouldNod: GREETING.test(response) || NOD_WORTHY_RESPONSE.test(response),
  };
}

export function registerAvatarAnimations(head) {
  const neutralMood = head.animMoods?.neutral;
  if (!neutralMood || !head.gestureTemplates) {
    throw new Error("TalkingHead mood and gesture templates are unavailable");
  }

  head.animMoods.concerned = {
    ...neutralMood,
    baseline: {
      ...neutralMood.baseline,
      browInnerUp: 0.2,
      browDownLeft: 0.1,
      browDownRight: 0.1,
      mouthFrownLeft: 0.1,
      mouthFrownRight: 0.1,
    },
  };
  head.gestureTemplates.nod = {
    "Neck.rotation": { x: -0.05, y: 0, z: 0 },
    "Head.rotation": { x: -0.08, y: 0, z: 0 },
  };
}
