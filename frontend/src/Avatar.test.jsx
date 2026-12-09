import { render, screen, waitFor } from '@testing-library/react'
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
} = vi.hoisted(() => ({
  addModuleMock: vi.fn().mockResolvedValue(undefined),
  showAvatarMock: vi.fn().mockResolvedValue(undefined),
  disposeMock: vi.fn(),
  createMediaStreamSourceMock: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
  loadModelMock: vi.fn().mockResolvedValue(undefined),
  headAudioDisconnectMock: vi.fn(),
  lookAtCameraMock: vi.fn(),
  lookAtMock: vi.fn(),
}))

vi.mock('@livekit/components-react', () => ({
  useVoiceAssistant: () => useVoiceAssistantMock(),
}))

vi.mock('@met4citizen/talkinghead', () => ({
  TalkingHead: class FakeTalkingHead {
    constructor(container, opt) {
      this.container = container
      this.opt = opt
      this.mtAvatar = {}
      this.audioCtx = {
        audioWorklet: { addModule: addModuleMock },
        createMediaStreamSource: createMediaStreamSourceMock,
      }
      this.renderer = { setClearColor: vi.fn() }
      this.showAvatar = showAvatarMock
      this.dispose = disposeMock
      this.lookAtCamera = lookAtCameraMock
      this.lookAt = lookAtMock
    }
  },
}))

vi.mock('@met4citizen/headaudio/dist/headaudio.min.mjs', () => ({
  HeadAudio: class FakeHeadAudio {
    constructor() {
      this.loadModel = loadModelMock
      this.update = vi.fn()
      this.disconnect = headAudioDisconnectMock
      this.onvalue = null
    }
  },
}))
vi.mock('@met4citizen/headaudio/dist/headworklet.min.mjs?url', () => ({ default: 'mock-worklet-url' }))
vi.mock('@met4citizen/headaudio/dist/model-en-mixed.bin?url', () => ({ default: 'mock-model-url' }))

import Avatar from './Avatar.jsx'

describe('Avatar', () => {
  beforeEach(() => {
    useVoiceAssistantMock.mockReset().mockReturnValue({ state: 'idle', audioTrack: undefined })
    addModuleMock.mockReset().mockResolvedValue(undefined)
    showAvatarMock.mockReset().mockResolvedValue(undefined)
    disposeMock.mockReset()
    loadModelMock.mockReset().mockResolvedValue(undefined)
    createMediaStreamSourceMock.mockReset().mockReturnValue({ connect: vi.fn(), disconnect: vi.fn() })
    headAudioDisconnectMock.mockReset()
    lookAtCameraMock.mockReset()
    lookAtMock.mockReset()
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

  it('disposes the avatar and disconnects audio on unmount', async () => {
    const { unmount } = render(<Avatar />)
    await waitFor(() => expect(showAvatarMock).toHaveBeenCalled())

    unmount()

    expect(disposeMock).toHaveBeenCalled()
    expect(headAudioDisconnectMock).toHaveBeenCalled()
  })
})
