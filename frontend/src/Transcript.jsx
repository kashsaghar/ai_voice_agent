import { useEffect, useMemo, useRef, useState } from "react";
import { useTranscriptions, useLocalParticipant } from "@livekit/components-react";

// How close to the bottom (in pixels) counts as "already following the latest
// messages". A small tolerance absorbs rounding/subpixel scroll differences.
const BOTTOM_THRESHOLD_PX = 48;

// Combine consecutive messages from the same speaker into one group, so
// "Hello." then "How are you?" from the same speaker render as one bubble
// instead of two. Messages from a different speaker always start a new group.
function groupBySpeaker(transcriptions, localIdentity) {
  const groups = [];

  for (const item of transcriptions) {
    const isUser = item.participantInfo?.identity === localIdentity;
    const lastGroup = groups[groups.length - 1];

    if (lastGroup && lastGroup.isUser === isUser) {
      lastGroup.texts.push(item.text);
      lastGroup.key += `:${item.id ?? item.text}`;
    } else {
      groups.push({
        key: String(item.id ?? `${isUser ? "user" : "agent"}-${groups.length}-${item.text}`),
        isUser,
        texts: [item.text],
      });
    }
  }

  return groups;
}

function Transcript() {
  const transcriptions = useTranscriptions();
  const { localParticipant } = useLocalParticipant();
  const scrollRef = useRef(null);
  const [isAtBottom, setIsAtBottom] = useState(true);

  const groups = useMemo(
    () => groupBySpeaker(transcriptions, localParticipant.identity),
    [transcriptions, localParticipant.identity],
  );

  // Auto-scroll to the newest message, but only if the user was already
  // following the latest messages (i.e. hadn't scrolled up to read history).
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !isAtBottom) return;
    el.scrollTop = el.scrollHeight;
  }, [groups, isAtBottom]);

  function handleScroll() {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    setIsAtBottom(distanceFromBottom <= BOTTOM_THRESHOLD_PX);
  }

  function scrollToLatest() {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTop = el.scrollHeight;
    setIsAtBottom(true);
  }

  return (
    <aside className="transcript-card" aria-label="Conversation">
      <div className="transcript-header">
        <span className="transcript-title">Conversation</span>
      </div>

      <div className="transcript-scroll" ref={scrollRef} onScroll={handleScroll}>
        {groups.length === 0 ? (
          <p className="transcript-empty">Waiting for conversation...</p>
        ) : (
          groups.map((group) => (
            <div
              key={group.key}
              className={`transcript-message ${
                group.isUser ? "transcript-message-user" : "transcript-message-agent"
              }`}
            >
              {!group.isUser && <span className="transcript-speaker">AI Assistant</span>}
              <p>{group.texts.join(" ")}</p>
            </div>
          ))
        )}
      </div>

      {!isAtBottom && (
        <button
          type="button"
          className="transcript-latest-button"
          onClick={scrollToLatest}
        >
          Latest messages
        </button>
      )}
    </aside>
  );
}

export default Transcript;
