import { useState } from "react";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import Avatar from "./Avatar";
import Transcript from "./Transcript";
import "./App.css";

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
    <div className="app">
      <header className="app-header">
        <h1 className="app-title">AI Voice Agent</h1>

        {session && (
          <div className="app-header-actions">
            <span className="connection-status connection-status-connected">
              <span className="connection-status-dot" />
              Connected
            </span>
            <button
              type="button"
              className="end-session-button"
              onClick={() => setSession(null)}
            >
              End Session
            </button>
          </div>
        )}
      </header>

      {!session ? (
        <main className="start-screen">
          <p className="start-screen-subtitle">Talk to your AI appointment assistant.</p>
          <button
            type="button"
            className="start-session-button"
            onClick={startSession}
            disabled={loading}
          >
            {loading ? "Connecting..." : "Start Voice Session"}
          </button>
          {error && <p className="start-screen-error">{error}</p>}
        </main>
      ) : (
        <LiveKitRoom
          serverUrl={session.serverUrl}
          token={session.participantToken}
          connect={true}
          audio={true}
          video={false}
          onDisconnected={() => setSession(null)}
          className="session-room"
        >
          <RoomAudioRenderer />

          <main className="session-layout">
            <Avatar />
            <Transcript />
          </main>
        </LiveKitRoom>
      )}
    </div>
  );
}

export default App;
