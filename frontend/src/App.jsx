import { useState } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import "./App.css";

function App() {
  const [session, setSession] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function startSession() {
    setLoading(true);
    setError("");

    try {
      const response = await fetch("http://127.0.0.1:8000/api/token", {
        method: "POST",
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
        </LiveKitRoom>
      )}
    </main>
  );
}

export default App;
