import { act, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const useVoiceAssistantMock = vi.fn()

const {
  addModuleMock,
  showAvatarMock,
  disposeMock,
  createMediaStreamSourceMock,
  loadModelMock,
  headAudioDisconnectMock,
  lookAtCameraMock,
  lookAtMock,
  headInstances,
  setMoodMock,
  playGestureMock,
  stopGestureMock,
  headAudioUpdateMock,
  useIsSpeakingMock,
  localParticipantMock,
} = vi.hoisted(() => ({
  addModuleMock: vi.fn().mockResolvedValue(undefined),
  showAvatarMock: vi.fn().mockResolvedValue(undefined),
  disposeMock: vi.fn(),
  createMediaStreamSourceMock: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
  loadModelMock: vi.fn().mockResolvedValue(undefined),
  headAudioDisconnectMock: vi.fn(),
  lookAtCameraMock: vi.fn(),
  lookAtMock: vi.fn(),
  headInstances: [],
  setMoodMock: vi.fn(),
  playGestureMock: vi.fn(),
  stopGestureMock: vi.fn(),
  headAudioUpdateMock: vi.fn(),
  useIsSpeakingMock: vi.fn(),
  localParticipantMock: { identity: 'local-user' },
}))

vi.mock('@livekit/components-react', () => ({
  useVoiceAssistant: () => useVoiceAssistantMock(),
  useLocalParticipant: () => ({ localParticipant: localParticipantMock }),
  useIsSpeaking: (participant) => useIsSpeakingMock(participant),
}))

vi.mock('@met4citizen/talkinghead', () => ({
  TalkingHead: class FakeTalkingHead {
    constructor(container, opt) {
      this.container = container
      this.opt = opt
      this.mtAvatar = {}
      this.animMoods = {
        neutral: { baseline: {}, speech: {}, anims: [] },
        happy: { baseline: { mouthSmile: 0.2 }, speech: {}, anims: [] },
      }
      this.gestureTemplates = {}
      this.audioCtx = {
        audioWorklet: { addModule: addModuleMock },
        createMediaStreamSource: createMediaStreamSourceMock,
      }
      this.renderer = { setClearColor: vi.fn() }
      this.showAvatar = showAvatarMock
      this.dispose = disposeMock
      this.lookAtCamera = lookAtCameraMock
      this.lookAt = lookAtMock
      this.setMood = setMoodMock
      this.playGesture = playGestureMock
      this.stopGesture = stopGestureMock
      headInstances.push(this)
    }
  },
}))

vi.mock('@met4citizen/headaudio/dist/headaudio.min.mjs', () => ({
  HeadAudio: class FakeHeadAudio {
    constructor() {
      this.loadModel = loadModelMock
      this.update = headAudioUpdateMock
      this.disconnect = headAudioDisconnectMock
      this.onvalue = null
    }
  },
}))
vi.mock('@met4citizen/headaudio/dist/headworklet.min.mjs?url', () => ({ default: 'mock-worklet-url' }))
vi.mock('@met4citizen/headaudio/dist/model-en-mixed.bin?url', () => ({ default: 'mock-model-url' }))

import Avatar from './Avatar.jsx'
import { NOD_COOLDOWN_MS } from './avatarExpressions'

const transcription = (id, text, final = true) => ({ id, text, final })

describe('Avatar', () => {
  beforeEach(() => {
    useVoiceAssistantMock.mockReset().mockReturnValue({
      state: 'idle',
      audioTrack: undefined,
      agentTranscriptions: [],
    })
    useIsSpeakingMock.mockReset().mockReturnValue(false)
    addModuleMock.mockReset().mockResolvedValue(undefined)
    showAvatarMock.mockReset().mockResolvedValue(undefined)
    disposeMock.mockReset()
    loadModelMock.mockReset().mockResolvedValue(undefined)
    createMediaStreamSourceMock.mockReset().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn() })
    headAudioDisconnectMock.mockReset()
    lookAtCameraMock.mockReset()
    lookAtMock.mockReset()
    headInstances.length = 0
    setMoodMock.mockReset()
    playGestureMock.mockReset()
    stopGestureMock.mockReset()
    headAudioUpdateMock.mockReset()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('shows a loading message before the avatar has finished loading', () => {
    showAvatarMock.mockReturnValue(new Promise(() => {}))
    render(<Avatar />)
    expect(screen.getByText(/loading avatar/i)).toBeInTheDocument()
  })

  it('shows the agent state once the avatar is ready', async () => {
    useVoiceAssistantMock.mockReturnValue({ state: 'listening', audioTrack: undefined })
    render(<Avatar />)
    expect(await screen.findByText('Listening...')).toBeInTheDocument()
  })

  it('shows a speaking label while the agent is speaking', async () => {
    useVoiceAssistantMock.mockReturnValue({ state: 'speaking', audioTrack: undefined })
    render(<Avatar />)
    expect(await screen.findByText('Speaking...')).toBeInTheDocument()
  })

  it('shows an error message when the avatar fails to load', async () => {
    showAvatarMock.mockRejectedValueOnce(new Error('could not load GLB'))
    render(<Avatar />)
    expect(await screen.findByText('could not load GLB')).toBeInTheDocument()
  })

  it('connects the agent audio track into headaudio once ready', async () => {
    vi.stubGlobal('MediaStream', class FakeMediaStream {
      constructor(tracks) {
        this.tracks = tracks
      }
    })

    const mediaStreamTrack = {}
    useVoiceAssistantMock.mockReturnValue({
      state: 'speaking',
      audioTrack: { publication: { track: { mediaStreamTrack } } },
    })

    render(<Avatar />)

    await waitFor(() => expect(createMediaStreamSourceMock).toHaveBeenCalled())

    vi.unstubAllGlobals()
  })

  it('looks at the camera while speaking', async () => {
    useVoiceAssistantMock.mockReturnValue({ state: 'speaking', audioTrack: undefined })
    render(<Avatar />)
    await waitFor(() => expect(lookAtCameraMock).toHaveBeenCalled())
    expect(lookAtMock).not.toHaveBeenCalled()
  })

  it('looks at the camera while idle', async () => {
    useVoiceAssistantMock.mockReturnValue({ state: 'idle', audioTrack: undefined })
    render(<Avatar />)
    await waitFor(() => expect(lookAtCameraMock).toHaveBeenCalled())
  })

  it('turns the head to one side while listening instead of looking at the camera', async () => {
    useVoiceAssistantMock.mockReturnValue({ state: 'listening', audioTrack: undefined })
    render(<Avatar />)
    await waitFor(() => expect(lookAtMock).toHaveBeenCalled())
    expect(lookAtCameraMock).not.toHaveBeenCalled()
  })

  it('classifies finalized assistant responses and ignores partial transcript updates', async () => {
    const { rerender } = render(<Avatar />)
    await screen.findByText('Ready')
    setMoodMock.mockClear()

    useVoiceAssistantMock.mockReturnValue({
      state: 'speaking',
      audioTrack: undefined,
      agentTranscriptions: [transcription('reply-1', 'Hello! How can I help?', false)],
    })
    rerender(<Avatar />)
    expect(setMoodMock).not.toHaveBeenCalledWith('happy')

    useVoiceAssistantMock.mockReturnValue({
      state: 'speaking',
      audioTrack: undefined,
      agentTranscriptions: [transcription('reply-1', 'Hello! How can I help?')],
    })
    rerender(<Avatar />)

    await waitFor(() => expect(setMoodMock).toHaveBeenCalledWith('happy'))
  })

  it('transitions between happy, concerned, and neutral moods', async () => {
    const { rerender } = render(<Avatar />)
    await screen.findByText('Ready')
    const segments = []

    async function addResponse(id, text, expectedMood) {
      segments.push(transcription(id, text))
      useVoiceAssistantMock.mockReturnValue({
        state: 'speaking',
        audioTrack: undefined,
        agentTranscriptions: [...segments],
      })
      rerender(<Avatar />)
      await waitFor(() => expect(setMoodMock).toHaveBeenLastCalledWith(expectedMood))
    }

    await addResponse('reply-1', 'Hello! How can I help?', 'happy')
    await addResponse('reply-2', "I'm sorry, that time is unavailable.", 'concerned')
    await addResponse('reply-3', 'What date would you prefer?', 'neutral')
  })

  it('returns to neutral after a completed response when the agent is no longer speaking', async () => {
    const completedReply = transcription('reply-1', 'Hello! How can I help?')
    useVoiceAssistantMock.mockReturnValue({
      state: 'speaking',
      audioTrack: undefined,
      agentTranscriptions: [completedReply],
    })
    const { rerender } = render(<Avatar />)
    await screen.findByText('Speaking...')
    await waitFor(() => expect(setMoodMock).toHaveBeenLastCalledWith('happy'))

    vi.useFakeTimers()
    useVoiceAssistantMock.mockReturnValue({
      state: 'listening',
      audioTrack: undefined,
      agentTranscriptions: [completedReply],
    })
    rerender(<Avatar />)

    await act(async () => {
      vi.advanceTimersByTime(1800)
    })
    expect(setMoodMock).toHaveBeenLastCalledWith('neutral')
  })

  it('nods once for appropriate completed replies and respects the cooldown', async () => {
    useVoiceAssistantMock.mockReturnValue({
      state: 'speaking',
      audioTrack: undefined,
      agentTranscriptions: [
        transcription('reply-1', 'Hello! How can I help?'),
        transcription('reply-2', 'Thanks for confirming.'),
      ],
    })
    render(<Avatar />)

    await screen.findByText('Speaking...')
    await waitFor(() => expect(playGestureMock).toHaveBeenCalledTimes(1))
    expect(playGestureMock).toHaveBeenCalledWith('nod', 0.5, false, 180)
  })

  it('does not nod outside of an assistant speaking moment', async () => {
    useVoiceAssistantMock.mockReturnValue({
      state: 'listening',
      audioTrack: undefined,
      agentTranscriptions: [transcription('reply-1', 'Hello! How can I help?')],
    })
    render(<Avatar />)

    await screen.findByText('Listening...')
    expect(playGestureMock).not.toHaveBeenCalled()
  })

  it('nods occasionally when the user speaks while the agent is listening', async () => {
    useVoiceAssistantMock.mockReturnValue({
      state: 'listening',
      audioTrack: undefined,
      agentTranscriptions: [],
    })
    const { rerender } = render(<Avatar />)
    await screen.findByText('Listening...')

    vi.useFakeTimers()
    useIsSpeakingMock.mockReturnValue(true)
    rerender(<Avatar />)

    expect(useIsSpeakingMock).toHaveBeenCalledWith(localParticipantMock)
    expect(playGestureMock).toHaveBeenCalledTimes(1)

    await act(async () => {
      vi.advanceTimersByTime(NOD_COOLDOWN_MS)
    })
    expect(playGestureMock).toHaveBeenCalledTimes(2)

    useIsSpeakingMock.mockReturnValue(false)
    rerender(<Avatar />)
    await act(async () => {
      vi.advanceTimersByTime(NOD_COOLDOWN_MS)
    })
    expect(playGestureMock).toHaveBeenCalledTimes(2)
  })

  it('keeps the existing HeadAudio update callback while applying expressions', async () => {
    vi.stubGlobal('MediaStream', class FakeMediaStream {
      constructor(tracks) {
        this.tracks = tracks
      }
    })
    useVoiceAssistantMock.mockReturnValue({
      state: 'speaking',
      audioTrack: { publication: { track: { mediaStreamTrack: {} } } },
      agentTranscriptions: [transcription('reply-1', 'Hello! How can I help?')],
    })
    render(<Avatar />)

    await screen.findByText('Speaking...')
    await waitFor(() => expect(createMediaStreamSourceMock).toHaveBeenCalled())
    await waitFor(() => expect(setMoodMock).toHaveBeenCalledWith('happy'))

    headInstances[0].opt.update()
    expect(headAudioUpdateMock).toHaveBeenCalled()
  })

  it('clears expression timers and stops gestures when unmounted', async () => {
    const completedReply = transcription('reply-1', 'Hello! How can I help?')
    useVoiceAssistantMock.mockReturnValue({
      state: 'speaking',
      audioTrack: undefined,
      agentTranscriptions: [completedReply],
    })
    const { rerender, unmount } = render(<Avatar />)
    await screen.findByText('Speaking...')
    await waitFor(() => expect(playGestureMock).toHaveBeenCalled())

    vi.useFakeTimers()
    useVoiceAssistantMock.mockReturnValue({
      state: 'listening',
      audioTrack: undefined,
      agentTranscriptions: [completedReply],
    })
    rerender(<Avatar />)
    expect(vi.getTimerCount()).toBeGreaterThan(0)

    unmount()

    expect(stopGestureMock).toHaveBeenCalledWith(180)
    expect(disposeMock).toHaveBeenCalled()
    expect(headAudioDisconnectMock).toHaveBeenCalled()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('disposes the avatar and disconnects audio on unmount', async () => {
    const { unmount } = render(<Avatar />)
    await waitFor(() => expect(showAvatarMock).toHaveBeenCalled())

    unmount()

    expect(disposeMock).toHaveBeenCalled()
    expect(headAudioDisconnectMock).toHaveBeenCalled()
  })
})
