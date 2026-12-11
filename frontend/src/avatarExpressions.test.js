import { describe, expect, it } from "vitest";
import {
  classifyAssistantResponse,
  registerAvatarAnimations,
} from "./avatarExpressions";

describe("classifyAssistantResponse", () => {
  it.each([
    ["Hello! How can I help?", "happy", true],
    ["I'm glad we found a time that works.", "happy", false],
    ["Thanks for confirming your appointment.", "happy", true],
    ["I'm sorry, that time is unavailable.", "concerned", false],
    ["There are no available slots for that date.", "concerned", false],
    ["No appointments are available at that time.", "concerned", false],
    ["That date is fully booked.", "concerned", false],
    ["I understand this is frustrating.", "concerned", false],
    ["What date would you prefer?", "neutral", false],
    ["", "neutral", false],
  ])("classifies %j", (text, expression, shouldNod) => {
    expect(classifyAssistantResponse(text)).toEqual({ expression, shouldNod });
  });

  it("prioritizes concern cues when a response contains mixed sentiment", () => {
    expect(classifyAssistantResponse("I'm sorry, but I'm glad to help.")).toEqual({
      expression: "concerned",
      shouldNod: false,
    });
  });

  it("registers subtle concern and nod animations without replacing built-in templates", () => {
    const neutralMood = {
      baseline: { eyesLookDown: 0.1 },
      speech: { deltaRate: 0 },
      anims: [],
    };
    const existingGesture = {};
    const head = {
      animMoods: { neutral: neutralMood, happy: {} },
      gestureTemplates: { existing: existingGesture },
    };

    registerAvatarAnimations(head);

    expect(head.animMoods.concerned).toEqual({
      ...neutralMood,
      baseline: {
        eyesLookDown: 0.1,
        browInnerUp: 0.2,
        browDownLeft: 0.1,
        browDownRight: 0.1,
        mouthFrownLeft: 0.1,
        mouthFrownRight: 0.1,
      },
    });
    expect(head.animMoods.neutral).toBe(neutralMood);
    expect(head.animMoods.happy).toEqual({});
    expect(head.gestureTemplates.existing).toBe(existingGesture);
    expect(head.gestureTemplates.nod).toEqual({
      "Neck.rotation": { x: -0.05, y: 0, z: 0 },
      "Head.rotation": { x: -0.08, y: 0, z: 0 },
    });
  });
});
