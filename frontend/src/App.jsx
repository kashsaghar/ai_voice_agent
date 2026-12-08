import { useState } from "react";
import {
  LiveKitRoom,
  RoomAudioRenderer,
  useTranscriptions,
  useLocalParticipant,
} from "@livekit/components-react";
import "./App.css";

function TranscriptPanel() {
  const transcriptions = useTranscriptions();
  const { localParticipant } = useLocalParticipant();

  return (
    <section className="transcript">
      <h2>Conversation</h2>

      {transcriptions.length === 0 ? (
        <p>Waiting for conversation...</p>
      ) : (
        transcriptions.map((item, index) => {
          const isUser =
            item.participantInfo?.identity === localParticipant.identity;

          return (
            <div
              key={index}
              className={`transcript-message ${
                isUser ? "user-message" : "agent-message"
              }`}
            >
              <strong>{isUser ? "You" : "AI Assistant"}</strong>
              <p>{item.text}</p>
            </div>
          );
        })
      )}
    </section>
  );
}

function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [customerId] = useState(() => {
    let id = localStorage.getItem("customer_id");

    if (!id) {
      id = crypto.randomUUID();
      localStorage.setItem("customer_id", id);
    }

    return id;
  });

  async function startSession() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("http://127.0.0.1:8000/api/token", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          customer_id: customerId,
        }),
      });

      if (!response.ok) {
        throw new Error("Could not generate LiveKit token");
      }

      const data = await response.json();
      setSession(data);
    } catch (err) {
      setError(err.message || "Something went wrong");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <h1>AI Voice Agent</h1>
      <p>Talk to your AI appointment assistant.</p>

      {!session ? (
        <>
          <button onClick={startSession} disabled={loading}>
            {loading ? "Connecting..." : "Start Voice Session"}
          </button>

          {error && <p style={{ color: "red" }}>{error}</p>}
        </>
      ) : (
        <LiveKitRoom
          serverUrl={session.serverUrl}
          token={session.participantToken}
          connect={true}
          audio={true}
          video={false}
          onDisconnected={() => setSession(null)}
        >
          <RoomAudioRenderer />

          <p>Connected! Your microphone is ready.</p>
          <p>Speak to your AI assistant.</p>

          <TranscriptPanel />
        </LiveKitRoom>
      )}
    </main>
  );
}

export default App;
