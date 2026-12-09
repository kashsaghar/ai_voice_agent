import os
import json
import uuid
from datetime import datetime, date, time, timedelta
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from livekit import api

import sqlite3
from pathlib import Path

# Load environment variables
load_dotenv()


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

# SQLite database location
DATABASE_PATH = Path(__file__).parent / "voice_agent.db"


def get_db_connection():
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    return connection


def initialize_database():
    with get_db_connection() as connection:

        # Store customer details
        connection.execute("""
            CREATE TABLE IF NOT EXISTS customers (
                customer_id TEXT PRIMARY KEY,
                customer_name TEXT,
                service TEXT,
                preferred_date TEXT,
                preferred_time TEXT
            )
        """)

        # Store conversation messages
        connection.execute("""
            CREATE TABLE IF NOT EXISTS conversation_messages (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_id TEXT NOT NULL,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (customer_id)
                    REFERENCES customers(customer_id)
            )
        """)

        # Store confirmed appointments
        connection.execute("""
            CREATE TABLE IF NOT EXISTS appointments (
                appointment_id INTEGER PRIMARY KEY AUTOINCREMENT,
                customer_id TEXT NOT NULL,
                service TEXT NOT NULL,
                appointment_date TEXT NOT NULL,
                appointment_time TEXT NOT NULL,
                status TEXT NOT NULL DEFAULT 'confirmed',
                created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
                FOREIGN KEY (customer_id)
                    REFERENCES customers(customer_id)
            )
        """)


# Create database and tables if they don't exist
initialize_database()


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


class AvailabilityRequest(BaseModel):
    appointment_date: str


class BookingRequest(BaseModel):
    customer_id: str
    service: str
    appointment_date: str
    appointment_time: str

class RescheduleRequest(BaseModel):
    appointment_date: str
    appointment_time: str
    
# Health check
@app.get("/")
async def root():
    return {"message": "AI Voice Agent API is running"}


# Get customer details from SQLite
@app.get("/api/customers/{customer_id}")
async def get_customer_details(customer_id: str):

    with get_db_connection() as connection:
        customer = connection.execute(
            """
            SELECT * FROM customers
            WHERE customer_id = ?
            """,
            (customer_id,),
        ).fetchone()

        if customer is None:
            connection.execute(
                """
                INSERT INTO customers (customer_id)
                VALUES (?)
                """,
                (customer_id,),
            )

            customer = connection.execute(
                """
                SELECT * FROM customers
                WHERE customer_id = ?
                """,
                (customer_id,),
            ).fetchone()

    return {
        "customer_id": customer["customer_id"],
        "customer_name": customer["customer_name"],
        "service": customer["service"],
        "preferred_date": customer["preferred_date"],
        "preferred_time": customer["preferred_time"],
    }


# Update customer details in SQLite
@app.put("/api/customers/{customer_id}")
async def update_customer_details(customer_id: str, details: CustomerDetails):

    updates = details.model_dump(exclude_unset=True)

    with get_db_connection() as connection:

        connection.execute(
            """
            INSERT OR IGNORE INTO customers (customer_id)
            VALUES (?)
            """,
            (customer_id,),
        )

        for key, value in updates.items():

            if value is not None:
                if key not in [
                    "customer_name",
                    "service",
                    "preferred_date",
                    "preferred_time",
                ]:
                    raise HTTPException(
                        status_code=400, detail="Invalid customer field"
                    )

                connection.execute(
                    f"""
                    UPDATE customers
                    SET {key} = ?
                    WHERE customer_id = ?
                    """,
                    (value, customer_id),
                )

        customer = connection.execute(
            """
            SELECT * FROM customers
            WHERE customer_id = ?
            """,
            (customer_id,),
        ).fetchone()

    return {
        "message": "Customer details updated successfully",
        "customer": dict(customer),
    }


# Get conversation history from SQLite
@app.get("/api/customers/{customer_id}/history")
async def get_conversation_history(customer_id: str):

    with get_db_connection() as connection:

        messages = connection.execute(
            """
            SELECT role, content, created_at
            FROM conversation_messages
            WHERE customer_id = ?
            ORDER BY id ASC
            """,
            (customer_id,),
        ).fetchall()

    return {
        "customer_id": customer_id,
        "messages": [
            {
                "role": message["role"],
                "content": message["content"],
                "created_at": message["created_at"],
            }
            for message in messages
        ],
    }


# Save conversation message in SQLite
@app.post("/api/customers/{customer_id}/history")
async def save_conversation_message(customer_id: str, message: ConversationMessage):

    if message.role not in ["user", "assistant"]:
        raise HTTPException(status_code=400, detail="Invalid message role")

    with get_db_connection() as connection:

        # Ensure the customer exists
        connection.execute(
            """
            INSERT OR IGNORE INTO customers (customer_id)
            VALUES (?)
            """,
            (customer_id,),
        )

        connection.execute(
            """
            INSERT INTO conversation_messages
            (customer_id, role, content)
            VALUES (?, ?, ?)
            """,
            (customer_id, message.role, message.content),
        )

    return {"message": "Conversation saved successfully"}


# Generate LiveKit token
@app.post("/api/token")
async def create_token(request: TokenRequest):

    livekit_url = os.getenv("LIVEKIT_URL")
    livekit_api_key = os.getenv("LIVEKIT_API_KEY")
    livekit_api_secret = os.getenv("LIVEKIT_API_SECRET")

    if not livekit_url or not livekit_api_key or not livekit_api_secret:
        raise HTTPException(
            status_code=500, detail="LiveKit environment variables are missing"
        )

    room_name = f"voice-room-{uuid.uuid4().hex[:8]}"
    participant_identity = f"customer-{uuid.uuid4().hex[:8]}"

    token = (
        api.AccessToken(livekit_api_key, livekit_api_secret)
        .with_identity(participant_identity)
        .with_name("Customer")
        .with_grants(api.VideoGrants(room_join=True, room=room_name))
        .with_ttl(timedelta(minutes=10))
    )

    # Dispatch the voice agent to this room
    dispatch = api.RoomConfiguration(
        agents=[
            api.RoomAgentDispatch(
                agent_name="voice-agent",
                metadata=json.dumps({"customer_id": request.customer_id}),
            )
        ]
    )

    token = token.with_room_config(dispatch)

    participant_token = token.to_jwt()

    return {
        "serverUrl": livekit_url,
        "participantIdentity": participant_identity,
        "roomName": room_name,
        "participantToken": participant_token,
        "customerId": request.customer_id,
    }


@app.post("/api/appointments/availability")
async def check_availability(request: AvailabilityRequest):

    try:
        selected_date = date.fromisoformat(request.appointment_date)
    except ValueError:
        raise HTTPException(
            status_code=400, detail="Invalid date. Use YYYY-MM-DD format."
        )

    if selected_date < date.today():
        raise HTTPException(
            status_code=400, detail="Cannot book appointments in the past."
        )

    if selected_date.weekday() == 6:
        return {
            "date": request.appointment_date,
            "available_slots": [],
            "message": "We are closed on Sundays.",
        }

    all_slots = ["09:00", "10:00", "11:00", "12:00", "13:00", "14:00", "15:00", "16:00"]

    with get_db_connection() as connection:
        booked_slots = connection.execute(
            """
            SELECT appointment_time
            FROM appointments
            WHERE appointment_date = ?
            AND status = 'confirmed'
            """,
            (request.appointment_date,),
        ).fetchall()

    booked_times = {row["appointment_time"] for row in booked_slots}

    available_slots = [slot for slot in all_slots if slot not in booked_times]

    # Hide slots that have already passed today.
    if selected_date == date.today():
        now = datetime.now().time()
        available_slots = [
            slot for slot in available_slots if time.fromisoformat(slot) > now
        ]

    return {"date": request.appointment_date, "available_slots": available_slots}


@app.post("/api/appointments/book")
async def book_appointment(request: BookingRequest):
    try:
        selected_date = date.fromisoformat(request.appointment_date)
        selected_time = time.fromisoformat(request.appointment_time)
    except ValueError:
        raise HTTPException(status_code=400, detail="Invalid date or time format.")

    if selected_date < date.today():
        raise HTTPException(status_code=400, detail="Cannot book a past date.")

    if selected_date.weekday() == 6:
        raise HTTPException(status_code=400, detail="We are closed on Sundays.")

    valid_slots = [
        "09:00",
        "10:00",
        "11:00",
        "12:00",
        "13:00",
        "14:00",
        "15:00",
        "16:00",
    ]

    if request.appointment_time not in valid_slots:
        raise HTTPException(status_code=400, detail="Invalid appointment time.")

    if selected_date == date.today() and selected_time <= datetime.now().time():
        raise HTTPException(status_code=400, detail="This time slot has passed.")

    conn = get_db_connection()

    try:
        conn.execute("BEGIN IMMEDIATE")

        customer = conn.execute(
            "SELECT customer_id FROM customers WHERE customer_id = ?",
            (request.customer_id,),
        ).fetchone()

        if not customer:
            raise HTTPException(status_code=404, detail="Customer not found.")

        existing = conn.execute(
            """
            SELECT appointment_id FROM appointments
            WHERE appointment_date = ?
            AND appointment_time = ?
            AND status = 'confirmed'
            """,
            (request.appointment_date, request.appointment_time),
        ).fetchone()

        if existing:
            raise HTTPException(
                status_code=409, detail="This appointment slot is already booked."
            )

        cursor = conn.execute(
            """
            INSERT INTO appointments
            (customer_id, service, appointment_date, appointment_time)
            VALUES (?, ?, ?, ?)
            """,
            (
                request.customer_id,
                request.service,
                request.appointment_date,
                request.appointment_time,
            ),
        )

        conn.commit()

        return {
            "message": "Appointment booked successfully.",
            "appointment_id": cursor.lastrowid,
            "customer_id": request.customer_id,
            "service": request.service,
            "appointment_date": request.appointment_date,
            "appointment_time": request.appointment_time,
            "status": "confirmed",
        }

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()


@app.get("/api/customers/{customer_id}/appointments")
async def get_customer_appointments(customer_id: str):
    conn = get_db_connection()

    try:
        appointments = conn.execute(
            """
            SELECT appointment_id, service, appointment_date,
                   appointment_time, status
            FROM appointments
            WHERE customer_id = ?
            ORDER BY appointment_date, appointment_time
            """,
            (customer_id,),
        ).fetchall()

        return {
            "customer_id": customer_id,
            "appointments": [dict(row) for row in appointments],
        }

    finally:
        conn.close()

@app.delete("/api/appointments/{appointment_id}")
async def cancel_appointment(appointment_id: int):
    conn = get_db_connection()

    try:
        appointment = conn.execute(
            """
            SELECT appointment_id, status
            FROM appointments
            WHERE appointment_id = ?
            """,
            (appointment_id,)
        ).fetchone()

        if not appointment:
            raise HTTPException(
                status_code=404,
                detail="Appointment not found."
            )

        if appointment["status"] == "cancelled":
            raise HTTPException(
                status_code=400,
                detail="Appointment is already cancelled."
            )

        conn.execute(
            """
            UPDATE appointments
            SET status = 'cancelled'
            WHERE appointment_id = ?
            """,
            (appointment_id,)
        )

        conn.commit()

        return {
            "message": "Appointment cancelled successfully.",
            "appointment_id": appointment_id,
            "status": "cancelled"
        }

    finally:
        conn.close()
        
@app.put("/api/appointments/{appointment_id}/reschedule")
async def reschedule_appointment(
    appointment_id: int,
    request: RescheduleRequest
):
    try:
        selected_date = date.fromisoformat(request.appointment_date)
        selected_time = time.fromisoformat(request.appointment_time)
    except ValueError:
        raise HTTPException(400, "Invalid date or time format.")

    if selected_date < date.today():
        raise HTTPException(400, "Cannot reschedule to a past date.")

    if selected_date.weekday() == 6:
        raise HTTPException(400, "We are closed on Sundays.")

    valid_slots = [
        "09:00", "10:00", "11:00", "12:00",
        "13:00", "14:00", "15:00", "16:00"
    ]

    if request.appointment_time not in valid_slots:
        raise HTTPException(400, "Invalid appointment time.")

    if selected_date == date.today() and selected_time <= datetime.now().time():
        raise HTTPException(400, "This time slot has passed.")

    conn = get_db_connection()

    try:
        conn.execute("BEGIN IMMEDIATE")

        appointment = conn.execute(
            "SELECT * FROM appointments WHERE appointment_id = ?",
            (appointment_id,)
        ).fetchone()

        if not appointment:
            raise HTTPException(404, "Appointment not found.")

        if appointment["status"] != "confirmed":
            raise HTTPException(400, "Only confirmed appointments can be rescheduled.")

        existing = conn.execute(
            """
            SELECT appointment_id FROM appointments
            WHERE appointment_date = ?
            AND appointment_time = ?
            AND status = 'confirmed'
            AND appointment_id != ?
            """,
            (
                request.appointment_date,
                request.appointment_time,
                appointment_id
            )
        ).fetchone()

        if existing:
            raise HTTPException(409, "This appointment slot is already booked.")

        conn.execute(
            """
            UPDATE appointments
            SET appointment_date = ?, appointment_time = ?
            WHERE appointment_id = ?
            """,
            (
                request.appointment_date,
                request.appointment_time,
                appointment_id
            )
        )

        conn.commit()

        return {
            "message": "Appointment rescheduled successfully.",
            "appointment_id": appointment_id,
            "appointment_date": request.appointment_date,
            "appointment_time": request.appointment_time,
            "status": "confirmed"
        }

    except Exception:
        conn.rollback()
        raise

    finally:
        conn.close()