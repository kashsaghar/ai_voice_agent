import { render, screen, fireEvent } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const useTranscriptionsMock = vi.fn()
const useLocalParticipantMock = vi.fn()

vi.mock('@livekit/components-react', () => ({
  useTranscriptions: () => useTranscriptionsMock(),
  useLocalParticipant: () => useLocalParticipantMock(),
}))

import Transcript from './Transcript.jsx'

const LOCAL_IDENTITY = 'user-1'

function userMsg(id, text) {
  return { id, text, participantInfo: { identity: LOCAL_IDENTITY } }
}

function agentMsg(id, text) {
  return { id, text, participantInfo: { identity: 'agent-identity' } }
}

// jsdom has no real layout engine, so scrollHeight/clientHeight are always 0
// unless we define them ourselves. This stubs the scroll container to behave
// like a box with `scrollHeight` content in a `clientHeight` viewport.
function stubScrollMetrics(el, { scrollHeight, clientHeight }) {
  Object.defineProperty(el, 'scrollHeight', { value: scrollHeight, configurable: true })
  Object.defineProperty(el, 'clientHeight', { value: clientHeight, configurable: true })
}

describe('Transcript', () => {
  beforeEach(() => {
    useLocalParticipantMock.mockReturnValue({ localParticipant: { identity: LOCAL_IDENTITY } })
  })

  it('shows a waiting message when there is no conversation yet', () => {
    useTranscriptionsMock.mockReturnValue([])
    render(<Transcript />)
    expect(screen.getByText(/waiting for conversation/i)).toBeInTheDocument()
  })

  it('renders a user message and an assistant message as separate groups', () => {
    useTranscriptionsMock.mockReturnValue([userMsg('1', 'Hello.'), agentMsg('2', 'Hi there!')])
    render(<Transcript />)

    expect(screen.getByText('Hello.')).toBeInTheDocument()
    expect(screen.getByText('Hi there!')).toBeInTheDocument()
    expect(screen.getByText('AI Assistant')).toBeInTheDocument()
  })

  it('combines consecutive messages from the same speaker into one group', () => {
    useTranscriptionsMock.mockReturnValue([
      userMsg('1', 'Hello.'),
      userMsg('2', 'How are you?'),
      agentMsg('3', 'Hi!'),
      agentMsg('4', 'How can I help?'),
    ])
    render(<Transcript />)

    expect(screen.getByText('Hello. How are you?')).toBeInTheDocument()
    expect(screen.getByText('Hi! How can I help?')).toBeInTheDocument()
    // Only one "AI Assistant" label for the whole combined agent group.
    expect(screen.getAllByText('AI Assistant')).toHaveLength(1)
  })

  it('does not combine messages when the speaker changes and then changes back', () => {
    useTranscriptionsMock.mockReturnValue([
      userMsg('1', 'Hello.'),
      agentMsg('2', 'Hi!'),
      userMsg('3', 'How are you?'),
    ])
    render(<Transcript />)

    expect(screen.getByText('Hello.')).toBeInTheDocument()
    expect(screen.getByText('Hi!')).toBeInTheDocument()
    expect(screen.getByText('How are you?')).toBeInTheDocument()
  })

  it('auto-scrolls to the newest message when already following the latest messages', () => {
    useTranscriptionsMock.mockReturnValue([userMsg('1', 'Hello.')])
    const { container, rerender } = render(<Transcript />)
    const scrollEl = container.querySelector('.transcript-scroll')
    stubScrollMetrics(scrollEl, { scrollHeight: 500, clientHeight: 300 })

    useTranscriptionsMock.mockReturnValue([userMsg('1', 'Hello.'), agentMsg('2', 'Hi!')])
    rerender(<Transcript />)

    expect(scrollEl.scrollTop).toBe(500)
  })

  it('does not force the user back to the bottom after they scroll up to read history', () => {
    useTranscriptionsMock.mockReturnValue([userMsg('1', 'Hello.')])
    const { container, rerender } = render(<Transcript />)
    const scrollEl = container.querySelector('.transcript-scroll')
    stubScrollMetrics(scrollEl, { scrollHeight: 1000, clientHeight: 300 })

    // User scrolls up, away from the bottom.
    scrollEl.scrollTop = 100
    fireEvent.scroll(scrollEl)

    // A new message arrives.
    useTranscriptionsMock.mockReturnValue([userMsg('1', 'Hello.'), agentMsg('2', 'Hi!')])
    stubScrollMetrics(scrollEl, { scrollHeight: 1100, clientHeight: 300 })
    rerender(<Transcript />)

    expect(scrollEl.scrollTop).toBe(100)
    expect(screen.getByRole('button', { name: /latest messages/i })).toBeInTheDocument()
  })

  it('jumps back to the latest message when the "Latest messages" button is clicked', () => {
    useTranscriptionsMock.mockReturnValue([userMsg('1', 'Hello.')])
    const { container } = render(<Transcript />)
    const scrollEl = container.querySelector('.transcript-scroll')
    stubScrollMetrics(scrollEl, { scrollHeight: 1000, clientHeight: 300 })

    scrollEl.scrollTop = 100
    fireEvent.scroll(scrollEl)

    const latestButton = screen.getByRole('button', { name: /latest messages/i })
    fireEvent.click(latestButton)

    expect(scrollEl.scrollTop).toBe(1000)
    expect(screen.queryByRole('button', { name: /latest messages/i })).not.toBeInTheDocument()
  })
})
