import { useEffect, useRef, useState } from "react";
import {
  useIsSpeaking,
  useLocalParticipant,
  useVoiceAssistant,
} from "@livekit/components-react";
import { TalkingHead } from "@met4citizen/talkinghead";
import { HeadAudio } from "@met4citizen/headaudio/dist/headaudio.min.mjs";
import headWorkletUrl from "@met4citizen/headaudio/dist/headworklet.min.mjs?url";
import headModelUrl from "@met4citizen/headaudio/dist/model-en-mixed.bin?url";
import {
  classifyAssistantResponse,
  EXPRESSION_RESET_DELAY_MS,
  NOD_COOLDOWN_MS,
  NOD_GESTURE_DURATION_SECONDS,
  NOD_GESTURE_TRANSITION_MS,
  registerAvatarAnimations,
} from "./avatarExpressions";

const AVATAR_URL = "/avatars/brunette.glb";

const STATE_LABELS = {
  disconnected: "Disconnected",
  connecting: "Connecting...",
  "pre-connect-buffering": "Connecting...",
  initializing: "Connecting...",
  idle: "Ready",
  listening: "Listening...",
  thinking: "Thinking...",
  speaking: "Speaking...",
  failed: "Connection failed",
};

function Avatar() {
  const containerRef = useRef(null);
  const headRef = useRef(null);
  const headAudioRef = useRef(null);
  const sourceNodeRef = useRef(null);
  const processedTranscriptionIdsRef = useRef(new Set());
  const lastNodAtRef = useRef(null);

  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");
  const [expression, setExpression] = useState("neutral");
  const [expressionRevision, setExpressionRevision] = useState(0);

  const { state, audioTrack, agentTranscriptions = [] } = useVoiceAssistant();
  const { localParticipant } = useLocalParticipant();
  const userIsSpeaking = useIsSpeaking(localParticipant);

  // Load the 3D avatar and wire up audio-driven lip-sync once on mount.
  useEffect(() => {
    let cancelled = false;

    async function init() {
      const head = new TalkingHead(containerRef.current, {
        lipsyncModules: ["en"],
        cameraView: "upper",
        cameraRotateEnable: false,
        avatarSpeakingEyeContact: 1,
      });
      headRef.current = head;

      // The renderer is created with alpha:true, but three.js still clears
      // to an opaque color by default. Force a fully transparent clear so
      // the avatar floats on whatever background the page provides.
      head.renderer.setClearColor(0x000000, 0);

      try {
        await head.audioCtx.audioWorklet.addModule(headWorkletUrl);
        if (cancelled) return;

        const headaudio = new HeadAudio(head.audioCtx, {});
        await headaudio.loadModel(headModelUrl);
        if (cancelled) {
          headaudio.disconnect();
          return;
        }

        headaudio.onvalue = (key, value) => {
          const morphTarget = head.mtAvatar?.[key];
          if (morphTarget) {
            Object.assign(morphTarget, { newvalue: value, needsUpdate: true });
          }
        };
        head.opt.update = headaudio.update.bind(headaudio);
        headAudioRef.current = headaudio;

        await head.showAvatar({
          url: AVATAR_URL,
          body: "F",
          lipsyncLang: "en",
        });

        if (!cancelled) {
          registerAvatarAnimations(head);
          setStatus("ready");
        }
      } catch (err) {
        if (!cancelled) {
          setError(err.message || "Failed to load the avatar");
          setStatus("error");
        }
      }
    }

    init();

    return () => {
      cancelled = true;
      headRef.current?.stopGesture(NOD_GESTURE_TRANSITION_MS);
      sourceNodeRef.current?.disconnect();
      headAudioRef.current?.disconnect();
      headRef.current?.dispose();
      headRef.current = null;
      headAudioRef.current = null;
    };
  }, []);

  // Pipe the agent's live audio track into headaudio for real-time lip-sync.
  // Keyed on the native MediaStreamTrack (stable across re-renders) rather
  // than the TrackReference wrapper, so we only resubscribe when LiveKit
  // actually hands us a different track (e.g. the agent reconnects) instead
  // of on every agent-state change.
  const mediaStreamTrack = audioTrack?.publication?.track?.mediaStreamTrack;

  useEffect(() => {
    const head = headRef.current;
    const headaudio = headAudioRef.current;

    if (status !== "ready" || !head || !headaudio || !mediaStreamTrack) {
      return undefined;
    }

    const stream = new MediaStream([mediaStreamTrack]);
    const source = head.audioCtx.createMediaStreamSource(stream);
    source.connect(headaudio);
    sourceNodeRef.current = source;

    return () => {
      source.disconnect();
      if (sourceNodeRef.current === source) {
        sourceNodeRef.current = null;
      }
    };
  }, [status, mediaStreamTrack]);

  useEffect(() => {
    const head = headRef.current;
    if (status === "ready" && head) {
      head.setMood(expression);
    }
  }, [expression, status]);

  // Process only finalized agent transcription segments. A stable segment ID
  // prevents the final update from being handled more than once.
  useEffect(() => {
    const head = headRef.current;
    if (status !== "ready" || !head) return;

    for (const segment of agentTranscriptions) {
      if (!segment.final || processedTranscriptionIdsRef.current.has(segment.id)) {
        continue;
      }

      processedTranscriptionIdsRef.current.add(segment.id);
      const response = classifyAssistantResponse(segment.text);
      setExpression(response.expression);
      setExpressionRevision((revision) => revision + 1);

      const now = Date.now();
      const lastNodAt = lastNodAtRef.current;
      if (
        response.shouldNod &&
        state === "speaking" &&
        (lastNodAt === null || now - lastNodAt >= NOD_COOLDOWN_MS)
      ) {
        head.playGesture(
          "nod",
          NOD_GESTURE_DURATION_SECONDS,
          false,
          NOD_GESTURE_TRANSITION_MS,
        );
        lastNodAtRef.current = now;
      }
    }
  }, [agentTranscriptions, state, status]);

  // Nod occasionally while the user is actively speaking and the agent is
  // listening. The shared cooldown prevents overlap with response nods.
  useEffect(() => {
    const head = headRef.current;
    if (status !== "ready" || state !== "listening" || !userIsSpeaking || !head) {
      return undefined;
    }

    const nodWhileListening = () => {
      const now = Date.now();
      const lastNodAt = lastNodAtRef.current;
      if (lastNodAt === null || now - lastNodAt >= NOD_COOLDOWN_MS) {
        head.playGesture(
          "nod",
          NOD_GESTURE_DURATION_SECONDS,
          false,
          NOD_GESTURE_TRANSITION_MS,
        );
        lastNodAtRef.current = now;
      }
    };

    nodWhileListening();
    const interval = setInterval(nodWhileListening, NOD_COOLDOWN_MS);
    return () => clearInterval(interval);
  }, [state, status, userIsSpeaking]);

  // Hold the expression through speech, then ease back to neutral. A new
  // completed response or a return to speaking restarts/cancels this timer.
  useEffect(() => {
    if (status !== "ready" || expression === "neutral" || state === "speaking") {
      return undefined;
    }

    const timeout = setTimeout(
      () => setExpression("neutral"),
      EXPRESSION_RESET_DELAY_MS,
    );
    return () => clearTimeout(timeout);
  }, [expression, expressionRevision, state, status]);

  // Face the camera while speaking, and turn/tilt the head to one side while
  // listening, as a visual cue that the avatar is paying attention.
  // `lookAtCamera`/`lookAt` hold their pose for `HOLD_MS`, refreshed whenever
  // `state` changes, so a pose keeps holding even through a long utterance.
  useEffect(() => {
    const head = headRef.current;
    if (status !== "ready" || !head) return;

    const HOLD_MS = 60000;

    if (state === "listening") {
      const rect = containerRef.current?.getBoundingClientRect();
      const x = rect ? rect.left + rect.width * 0.18 : null;
      const y = rect ? rect.top + rect.height * 0.35 : null;
      head.lookAt(x, y, HOLD_MS);
    } else {
      head.lookAtCamera(HOLD_MS);
    }
  }, [state, status]);

  return (
    <section className="avatar-card" aria-label="Avatar">
      <div className="avatar-card-header">
        <span className="avatar-name">Assistant</span>
        {status === "ready" && (
          <span className={`avatar-state avatar-state-${state}`}>
            <span className="avatar-state-dot" />
            {STATE_LABELS[state] || state}
          </span>
        )}
      </div>

      <div className="avatar-stage">
        <div className="avatar-ring avatar-ring-outer" aria-hidden="true" />
        <div className="avatar-ring avatar-ring-inner" aria-hidden="true" />
        <div ref={containerRef} className="avatar-canvas" />

        {status === "loading" && (
          <p className="avatar-overlay-message">Loading avatar...</p>
        )}
        {status === "error" && (
          <p className="avatar-overlay-message avatar-overlay-error">{error}</p>
        )}
      </div>
    </section>
  );
}

export default Avatar;
