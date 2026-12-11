# AI Voice Agent

A real-time voice customer-support and appointment-booking assistant for a general technology service center.

The application combines a React frontend, LiveKit real-time audio, a Python LiveKit agent, FastAPI, and SQLite. It supports natural voice conversations, live transcripts, an animated avatar with audio-driven lip-sync, service questions, appointment availability, booking confirmation, rescheduling, cancellation, and appointment history.

## Features

### Customer support

- Answers questions about eight fixed technology services.
- Uses only configured service descriptions, business hours, and contact details.
- Does not invent prices, addresses, phone numbers, policies, or unavailable services.
- Uses the following configured contact information:
  - Email: `services@gmail.com`
- Uses the following configured business hours:
  - Monday-Friday: 9:00 AM-5:00 PM
  - Saturday: 10:00 AM-2:00 PM
  - Sunday: closed

### Appointment booking

- Collects the customer's full name, contact number, service, preferred date, and preferred time.
- Validates names, contact numbers, supported services, dates, and appointment times.
- Checks live availability before booking.
- Requires the customer to review and explicitly confirm all details before saving a booking.
- Stores customer details and appointments in SQLite.
- Prevents unsupported services, past dates, Sunday appointments, unavailable slots, and duplicate bookings.
- Reuses saved customer details when appropriate.

### Appointment management

- Lists active upcoming appointments by default.
- Excludes cancelled and past appointments from the default list.
- Shows cancelled and past appointments only when the customer requests booking history.
- Supports rescheduling and cancellation with appointment identification and confirmation.
- Restores recent conversation history for returning customers.

### Voice and avatar experience

- Uses LiveKit for microphone capture and real-time agent audio.
- Uses Deepgram for speech-to-text and text-to-speech.
- Uses Gemini for conversational responses.
- Displays live, grouped transcripts with automatic scrolling.
- Uses TalkingHead and HeadAudio for real-time, audio-driven lip-sync.
- Supports neutral, happy, and concerned expressions.
- Adds subtle, cooldown-limited nods while the assistant speaks and while listening to the customer.
- Returns expressions to neutral when appropriate.
- Cleans up audio connections, gestures, timers, and renderer resources on unmount.
- Loads the avatar and LiveKit session code only when needed to reduce the initial frontend bundle.

## Architecture

```text
Browser / React frontend
        |
        | HTTP: create LiveKit token
        v
FastAPI backend
        |
        | LiveKit room and access token
        v
LiveKit Cloud
        |
        v
Python LiveKit agent
        |
        +-- Deepgram speech-to-text
        +-- Gemini language model
        +-- Deepgram text-to-speech
        |
        v
FastAPI appointment and customer APIs
        |
        v
SQLite database
```

The frontend sends the customer ID to FastAPI, receives a short-lived LiveKit token, and joins the assigned room. The agent receives the customer ID through dispatch metadata, restores saved details and recent conversation history, and uses tools to call FastAPI. The browser receives both the agent audio and transcript updates.

## Technology

- Frontend: React 19, Vite, LiveKit Components, TalkingHead, HeadAudio
- Backend: Python, FastAPI, Pydantic, SQLite
- Voice: LiveKit Agents, Deepgram, Google Gemini, Silero VAD
- Tests: pytest, Vitest, React Testing Library

## Project structure

```text
ai_voice_agent/
|-- backend/
|   |-- agent.py                       # LiveKit agent, instructions, tools, session lifecycle
|   |-- main.py                        # FastAPI routes, validation, SQLite operations
|   |-- service_catalog.py             # Services, business hours, contact details, schedule
|   |-- customer_validation.py         # Name and contact-number validation
|   |-- requirements.txt               # Exact Python dependencies
|   |-- .env.example                   # Environment variable template
|   |-- tests/                         # Backend unit and integration tests
|   `-- voice_agent.db                 # Created locally by SQLite
|-- frontend/
|   |-- src/
|   |   |-- App.jsx                    # Session flow and lazy-loaded components
|   |   |-- Avatar.jsx                 # TalkingHead, HeadAudio, lip-sync, and gestures
|   |   |-- avatarExpressions.js       # Expression classification and animation setup
|   |   |-- Transcript.jsx             # Live transcript grouping and auto-scroll
|   |   `-- *.test.jsx                 # Frontend tests
|   |-- public/avatars/brunette.glb    # Avatar model
|   |-- package.json
|   `-- vite.config.js
|-- commands.md                        # Additional command reference
`-- README.md
```

## Prerequisites

- Windows PowerShell
- Python 3.13 recommended
- Node.js and npm
- A LiveKit project with:
  - LiveKit URL
  - API key
  - API secret
- A Google API key for Gemini
- A Deepgram API key
- Microphone access in the browser

## First-time setup

Run commands from the project root:

```powershell
cd C:\Users\ThinkPad\Documents\ai_voice_agent
```

### 1. Create the Python environment

```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
python -m pip install -r requirements.txt
```

If PowerShell blocks the activation script:

```powershell
Set-ExecutionPolicy -Scope CurrentUser -ExecutionPolicy RemoteSigned
```

### 2. Configure environment variables

Create the local environment file:

```powershell
Copy-Item .env.example .env
```

Set these values in `backend\.env`:

```text
LIVEKIT_URL=wss://your-project.livekit.cloud
LIVEKIT_API_KEY=your_livekit_api_key
LIVEKIT_API_SECRET=your_livekit_api_secret
GOOGLE_API_KEY=your_google_api_key
DEEPGRAM_API_KEY=your_deepgram_api_key
FASTAPI_BASE_URL=http://127.0.0.1:8000
```

Never commit `.env`. Use `.env.example` for placeholders only.

### 3. Install frontend dependencies

```powershell
cd ..\frontend
npm install
```

## Run the application

Three terminals are required.

### Terminal 1: FastAPI

```powershell
cd C:\Users\ThinkPad\Documents\ai_voice_agent\backend
.\.venv\Scripts\Activate.ps1
uvicorn main:app --reload
```

FastAPI runs at `http://127.0.0.1:8000`.

### Terminal 2: LiveKit agent

```powershell
cd C:\Users\ThinkPad\Documents\ai_voice_agent\backend
.\.venv\Scripts\Activate.ps1
python agent.py dev
```

The agent connects to LiveKit and waits for dispatched rooms.

### Terminal 3: frontend

```powershell
cd C:\Users\ThinkPad\Documents\ai_voice_agent\frontend
npm run dev
```

Open `http://localhost:5173`, allow microphone access, and click **Start Voice Session**.

Stop a process with `Ctrl+C`.

## Example conversation

Try these prompts:

```text
What services do you offer?
What are your business hours?
What is your contact email?
Do you offer Data Recovery?
Check available appointment times for December 15, 2026.
I would like Device Diagnostics at 2 PM on December 15, 2026.
My name is Alex Morgan.
My contact number is 415-555-0132.
Yes, please book that appointment.
What appointments do I have coming up?
Please reschedule my appointment.
Please cancel my appointment.
Show me my booking history.
```

The agent should:

1. Ask for missing information one item at a time.
2. Validate the service and customer details.
3. Check availability through the backend.
4. Read back the complete booking summary.
5. Wait for explicit confirmation.
6. Save the appointment only after confirmation.

## Tests

### Backend

```powershell
cd C:\Users\ThinkPad\Documents\ai_voice_agent\backend
.\.venv\Scripts\Activate.ps1
python -m pytest -q
```

The backend tests cover:

- Token creation and LiveKit dispatch
- Environment and secret hygiene
- Fixed services and unsupported-service rejection
- Name and contact-number validation
- Availability and business-hour rules
- Required booking details
- Explicit booking confirmation
- Upcoming appointments versus history
- Cancellation and rescheduling
- Agent tool registration and history requests

### Frontend

```powershell
cd C:\Users\ThinkPad\Documents\ai_voice_agent\frontend
npm test
```

The frontend tests cover:

- Session creation and disconnection
- Lazy loading and loading placeholders
- Transcript grouping and auto-scroll
- Avatar initialization and cleanup
- LiveKit audio-to-HeadAudio lip-sync
- Expression selection and neutral resets
- Listening and response nods
- Gesture cooldowns

### Lint and production build

```powershell
cd C:\Users\ThinkPad\Documents\ai_voice_agent\frontend
npm run lint
npm run build
```

The production build uses lazy loading and manual chunk grouping. Vite may still report a warning for the large LiveKit and Draco decoder assets; the initial application entry is smaller, but those dependencies remain large.

## API overview

| Method | Endpoint | Purpose |
|---|---|---|
| `POST` | `/api/token` | Create a LiveKit participant token and dispatch the agent |
| `GET` | `/api/services` | Return the canonical service catalog |
| `GET` | `/api/customers/{customer_id}` | Return saved customer details |
| `PUT` | `/api/customers/{customer_id}` | Save or update customer details |
| `GET` | `/api/customers/{customer_id}/history` | Return recent conversation history |
| `POST` | `/api/customers/{customer_id}/history` | Save a conversation message |
| `POST` | `/api/appointments/availability` | Return available slots for a date |
| `POST` | `/api/appointments/book` | Create a confirmed booking |
| `GET` | `/api/customers/{customer_id}/appointments` | Return upcoming appointments |
| `GET` | `/api/customers/{customer_id}/appointments?history=true` | Return full appointment history |
| `DELETE` | `/api/appointments/{appointment_id}` | Cancel an appointment |
| `PUT` | `/api/appointments/{appointment_id}/reschedule` | Reschedule an appointment |

## Data storage

SQLite creates `backend\voice_agent.db` automatically. It stores:

- Customer name and contact number
- Selected service and preferred date/time
- Conversation messages
- Appointment status and history

The database is local development storage and is not intended for production-scale deployments.

## Troubleshooting

### The agent does not answer

- Confirm FastAPI is running on port 8000.
- Confirm `python agent.py dev` is running.
- Confirm the LiveKit credentials in `backend\.env` are valid.
- Check the browser console and both backend terminals for errors.

### The token endpoint returns 500

At least one of `LIVEKIT_URL`, `LIVEKIT_API_KEY`, or `LIVEKIT_API_SECRET` is missing or invalid.

### The agent says a future date is in the past

Restart `python agent.py dev` after changing date-related instructions. The agent receives the current date when its session starts.

### The microphone does not work

- Allow microphone permission in the browser.
- Use `localhost` or HTTPS.
- Check that no other application has exclusive microphone access.
- Use headphones to prevent audio feedback in console mode.

### The avatar does not load

- Confirm `frontend\public\avatars\brunette.glb` exists.
- Check the browser console for a model or audio-worklet loading error.
- Confirm the frontend is running from the `frontend` directory.

### Import or module errors

Use the project virtual environment:

```powershell
cd backend
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

## Security notes

- Never commit `.env`, API keys, tokens, or secrets.
- The current CORS configuration allows the local Vite development origins.
- Customer details and appointments are stored locally in SQLite.
- Add authentication, authorization, encrypted storage, and production database migrations before deploying to real customers.
- Replace the placeholder email and configuration values before production use.

## Known limitations

- The service catalog, business hours, and contact email are stored in source code.
- Prices, physical address, phone number, and detailed policies are intentionally not configured.
- SQLite is suitable for local development, not concurrent production workloads.
- The LiveKit and Draco decoder assets can still produce a Vite chunk-size warning.
- The agent's response quality depends on the configured Gemini model and external service availability.
- The application uses a local customer ID stored in browser `localStorage`.

## Current verification

The project has been verified with:

- Backend: 37 passed, 1 skipped
- Frontend: 45 passed
- Frontend lint: passed
- Frontend production build: passed

The remaining skipped backend test is an opt-in live Gemini test.
