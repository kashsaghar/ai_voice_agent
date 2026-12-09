import { useEffect, useRef, useState } from "react";
import { useVoiceAssistant } from "@livekit/components-react";
import { TalkingHead } from "@met4citizen/talkinghead";
import { HeadAudio } from "@met4citizen/headaudio/dist/headaudio.min.mjs";
import headWorkletUrl from "@met4citizen/headaudio/dist/headworklet.min.mjs?url";
import headModelUrl from "@met4citizen/headaudio/dist/model-en-mixed.bin?url";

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

  const [status, setStatus] = useState("loading");
  const [error, setError] = useState("");

  const { state, audioTrack } = useVoiceAssistant();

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

        const headaudio = new HeadAudio(head.audioCtx, {});
        await headaudio.loadModel(headModelUrl);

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

        if (!cancelled) setStatus("ready");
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
