import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const avatarLoader = vi.hoisted(() => ({
  load: vi.fn(),
  hold: false,
  resolve: null,
}))
const livekitLoader = vi.hoisted(() => ({
  load: vi.fn(),
  hold: false,
  resolve: null,
}))

vi.mock('@livekit/components-react', async () => {
  livekitLoader.load()
  if (livekitLoader.hold) {
    await new Promise((resolve) => {
      livekitLoader.resolve = resolve
    })
  }
  const { createElement } = await import('react')
  return {
    LiveKitRoom: ({ children, serverUrl, token, audio, video, onDisconnected }) =>
      createElement(
        'div',
        {
          'data-testid': 'livekit-room',
          'data-server-url': serverUrl,
          'data-token': token,
          'data-audio': String(audio),
          'data-video': String(video),
        },
        createElement('button', { onClick: onDisconnected }, 'simulate disconnect'),
        children,
      ),
    RoomAudioRenderer: () => createElement('div', { 'data-testid': 'audio-renderer' }),
  }
})

vi.mock('./Avatar', async () => {
  avatarLoader.load()
  if (avatarLoader.hold) {
    await new Promise((resolve) => {
      avatarLoader.resolve = resolve
    })
  }
  const { createElement } = await import('react')
  return {
    default: () => createElement('div', { 'data-testid': 'avatar' }),
  }
})

vi.mock('./Transcript', async () => {
  const { createElement } = await import('react')
  return {
    default: () => createElement('div', { 'data-testid': 'transcript' }),
  }
})

import App from './App.jsx'

const SESSION = {
  serverUrl: 'wss://test.livekit.cloud',
  participantIdentity: 'user-1',
  roomName: 'voice-room-1',
  participantToken: 'fake-jwt',
}

const jsonResponse = (body, ok = true) => ({ ok, json: async () => body })

const startButton = () => screen.getByRole('button', { name: /start voice session/i })

describe('App', () => {
  let fetchMock

  beforeEach(() => {
    fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)
    avatarLoader.hold = false
    avatarLoader.resolve = null
    livekitLoader.hold = false
    livekitLoader.resolve = null
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('shows the title and a start button before any session', () => {
    render(<App />)
    expect(screen.getByRole('heading', { name: 'AI Voice Agent' })).toBeInTheDocument()
    expect(startButton()).toBeEnabled()
    expect(screen.queryByTestId('livekit-room')).not.toBeInTheDocument()
  })

  it('loads session and avatar chunks on demand with loading placeholders', async () => {
    livekitLoader.hold = true
    avatarLoader.hold = true
    fetchMock.mockResolvedValue(jsonResponse(SESSION))
    render(<App />)

    expect(avatarLoader.load).not.toHaveBeenCalled()
    expect(livekitLoader.load).not.toHaveBeenCalled()
    await userEvent.setup().click(startButton())
    expect(await screen.findByText('Loading voice session...')).toBeInTheDocument()

    expect(livekitLoader.load).toHaveBeenCalledTimes(1)
    expect(avatarLoader.load).not.toHaveBeenCalled()
    livekitLoader.resolve()
    await screen.findByTestId('livekit-room')
    expect(await screen.findByText('Loading avatar...')).toBeInTheDocument()
    expect(avatarLoader.load).toHaveBeenCalledTimes(1)

    avatarLoader.resolve()
    expect(await screen.findByTestId('avatar')).toBeInTheDocument()
    avatarLoader.hold = false
  })

  it('requests a token from the backend with a POST and the customer id', async () => {
    fetchMock.mockResolvedValue(jsonResponse(SESSION))
    render(<App />)
    await userEvent.setup().click(startButton())
    await screen.findByTestId('livekit-room')

    expect(fetchMock).toHaveBeenCalledTimes(1)
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe('http://127.0.0.1:8000/api/token')
    expect(options.method).toBe('POST')
    expect(options.headers).toEqual({ 'Content-Type': 'application/json' })
    expect(JSON.parse(options.body)).toEqual({
      customer_id: expect.any(String),
    })
  })

  it('disables the button and shows Connecting while the token request is pending', async () => {
    let resolveFetch
    fetchMock.mockReturnValue(new Promise((resolve) => { resolveFetch = resolve }))
    render(<App />)
    await userEvent.setup().click(startButton())
    expect(screen.getByRole('button', { name: 'Connecting...' })).toBeDisabled()
    resolveFetch(jsonResponse(SESSION))
    expect(await screen.findByTestId('livekit-room')).toBeInTheDocument()
  })

  it('joins the room with the returned token, microphone on and video off, and renders the avatar and transcript', async () => {
    fetchMock.mockResolvedValue(jsonResponse(SESSION))
    render(<App />)
    await userEvent.setup().click(startButton())

    const room = await screen.findByTestId('livekit-room')
    expect(room).toHaveAttribute('data-server-url', SESSION.serverUrl)
    expect(room).toHaveAttribute('data-token', SESSION.participantToken)
    expect(room).toHaveAttribute('data-audio', 'true')
    expect(room).toHaveAttribute('data-video', 'false')
    expect(screen.getByTestId('audio-renderer')).toBeInTheDocument()
    expect(await screen.findByTestId('avatar')).toBeInTheDocument()
    expect(screen.getByTestId('transcript')).toBeInTheDocument()
    expect(screen.getByText('Connected')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /start voice session/i })).not.toBeInTheDocument()
  })

  it('shows an End Session control while connected and returns to the start screen when clicked', async () => {
    fetchMock.mockResolvedValue(jsonResponse(SESSION))
    render(<App />)
    await userEvent.setup().click(startButton())
    await screen.findByTestId('livekit-room')

    await userEvent.setup().click(screen.getByRole('button', { name: 'End Session' }))

    expect(startButton()).toBeEnabled()
    expect(screen.queryByTestId('livekit-room')).not.toBeInTheDocument()
  })

  it('shows an error and stays on the start screen when the backend returns an error', async () => {
    fetchMock.mockResolvedValue(jsonResponse({ detail: 'nope' }, false))
    render(<App />)
    await userEvent.setup().click(startButton())

    expect(await screen.findByText('Could not generate LiveKit token')).toBeInTheDocument()
    expect(startButton()).toBeEnabled()
    expect(screen.queryByTestId('livekit-room')).not.toBeInTheDocument()
  })

  it('shows the network error message when the backend is unreachable', async () => {
    fetchMock.mockRejectedValue(new Error('Failed to fetch'))
    render(<App />)
    await userEvent.setup().click(startButton())

    expect(await screen.findByText('Failed to fetch')).toBeInTheDocument()
    expect(startButton()).toBeEnabled()
  })

  it('returns to the start screen when the room disconnects', async () => {
    fetchMock.mockResolvedValue(jsonResponse(SESSION))
    const user = userEvent.setup()
    render(<App />)
    await user.click(startButton())
    await user.click(await screen.findByRole('button', { name: 'simulate disconnect' }))

    expect(startButton()).toBeEnabled()
    expect(screen.queryByTestId('livekit-room')).not.toBeInTheDocument()
  })
})
