
import os
import json
import uuid
from datetime import timedelta
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from livekit import api


# Load environment variables
load_dotenv()

LIVEKIT_URL = os.getenv("LIVEKIT_URL")
LIVEKIT_API_KEY = os.getenv("LIVEKIT_API_KEY")
LIVEKIT_API_SECRET = os.getenv("LIVEKIT_API_SECRET")


# Initialize FastAPI
app = FastAPI(title="AI Voice Agent API")


# CORS configuration
app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Temporary in-memory storage
customer_memory = {}
conversation_history = {}


# Request models
class CustomerDetails(BaseModel):
    customer_name: Optional[str] = None
    service: Optional[str] = None
    preferred_date: Optional[str] = None
    preferred_time: Optional[str] = None


class TokenRequest(BaseModel):
    customer_id: str


class ConversationMessage(BaseModel):
    role: str
    content: str


# Health check
@app.get("/")
async def root():
    return {"message": "AI Voice Agent API is running"}


# Get customer details
@app.get("/api/customers/{customer_id}")
async def get_customer_details(customer_id: str):
    if customer_id not in customer_memory:
        customer_memory[customer_id] = CustomerDetails()

    return customer_memory[customer_id]


# Update customer details
@app.put("/api/customers/{customer_id}")
async def update_customer_details(
    customer_id: str,
    details: CustomerDetails
):
    if customer_id not in customer_memory:
        customer_memory[customer_id] = CustomerDetails()

    existing = customer_memory[customer_id].model_dump()
    updates = details.model_dump(exclude_unset=True)

    for key, value in updates.items():
        if value is not None:
            existing[key] = value

    customer_memory[customer_id] = CustomerDetails(**existing)

    return {
        "message": "Customer details updated successfully",
        "customer": customer_memory[customer_id]
    }


# Get conversation history
@app.get("/api/customers/{customer_id}/history")
async def get_conversation_history(customer_id: str):
    return {
        "customer_id": customer_id,
        "messages": conversation_history.get(customer_id, [])
    }


# Save a conversation message
@app.post("/api/customers/{customer_id}/history")
async def save_conversation_message(
    customer_id: str,
    message: ConversationMessage
):
    if message.role not in ["user", "assistant"]:
        raise HTTPException(
            status_code=400,
            detail="Invalid message role"
        )

    if customer_id not in conversation_history:
        conversation_history[customer_id] = []

    conversation_history[customer_id].append(
        message.model_dump()
    )

    return {
        "message": "Conversation saved successfully"
    }


# Generate LiveKit token
@app.post("/api/token")
async def create_token(request: TokenRequest):

    if not LIVEKIT_URL or not LIVEKIT_API_KEY or not LIVEKIT_API_SECRET:
        raise HTTPException(
            status_code=500,
            detail="LiveKit environment variables are missing"
        )

    room_name = f"voice-room-{uuid.uuid4().hex[:8]}"
    participant_identity = f"customer-{uuid.uuid4().hex[:8]}"

    token = (
        api.AccessToken(
            LIVEKIT_API_KEY,
            LIVEKIT_API_SECRET
        )
        .with_identity(participant_identity)
        .with_name("Customer")
        .with_grants(
            api.VideoGrants(
                room_join=True,
                room=room_name
            )
        )
        .with_ttl(timedelta(minutes=10))
    )

    # Dispatch the voice agent to this room
    dispatch = api.RoomConfiguration(
        agents=[
            api.RoomAgentDispatch(
                agent_name="voice-agent",
                metadata=json.dumps({
                    "customer_id": request.customer_id
                }),
            )
        ]
    )

    token = token.with_room_config(dispatch)

    participant_token = token.to_jwt()

    return {
        "serverUrl": LIVEKIT_URL,
        "participantIdentity": participant_identity,
        "roomName": room_name,
        "participantToken": participant_token,
        "customerId": request.customer_id
    }
