import { Component, lazy, Suspense, useState } from "react";
import "./App.css";

const Avatar = lazy(() => import("./Avatar"));
const LiveKitRoom = lazy(() =>
  import("@livekit/components-react").then(({ LiveKitRoom: Component }) => ({
    default: Component,
  })),
);
const RoomAudioRenderer = lazy(() =>
  import("@livekit/components-react").then(({ RoomAudioRenderer: Component }) => ({
    default: Component,
  })),
);
const Transcript = lazy(() => import("./Transcript"));

function AvatarLoading({ error = false }) {
  return (
    <section className="avatar-card" aria-label="Avatar" aria-busy={!error}>
      <div className="avatar-card-header">
        <span className="avatar-name">Assistant</span>
      </div>
      <div className="avatar-stage">
        <div className="avatar-ring avatar-ring-outer" aria-hidden="true" />
        <div className="avatar-ring avatar-ring-inner" aria-hidden="true" />
        <p
          className={`avatar-overlay-message${error ? " avatar-overlay-error" : ""}`}
          role={error ? "alert" : "status"}
        >
          {error ? "The avatar could not be loaded." : "Loading avatar..."}
        </p>
      </div>
    </section>
  );
}

class AvatarErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return <AvatarLoading error />;
    }

    return this.props.children;
  }
}

function SessionLoading({ error = false }) {
  return (
    <div className="session-loading" role={error ? "alert" : "status"}>
      {error
        ? "The voice session could not be loaded. End the session and try again."
        : "Loading voice session..."}
    </div>
  );
}

class SessionErrorBoundary extends Component {
  state = { hasError: false };

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  render() {
    if (this.state.hasError) {
      return <SessionLoading error />;
    }

    return this.props.children;
  }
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
        <SessionErrorBoundary>
          <Suspense fallback={<SessionLoading />}>
            <LiveKitRoom
              serverUrl={session.serverUrl}
              token={session.participantToken}
              connect={true}
              audio={true}
              video={false}
              onDisconnected={() => setSession(null)}
              className="session-room"
            >
              <Suspense fallback={<SessionLoading />}>
                <RoomAudioRenderer />
                <main className="session-layout">
                  <AvatarErrorBoundary>
                    <Suspense fallback={<AvatarLoading />}>
                      <Avatar />
                    </Suspense>
                  </AvatarErrorBoundary>
                  <Transcript />
                </main>
              </Suspense>
            </LiveKitRoom>
          </Suspense>
        </SessionErrorBoundary>
      )}
    </div>
  );
}

export default App;
