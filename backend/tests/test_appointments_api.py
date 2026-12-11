from datetime import date, timedelta

import pytest
from fastapi.testclient import TestClient

import main
from service_catalog import (
    APPOINTMENT_SLOTS,
    CLOSED_WEEKDAY,
    SERVICE_CATALOG,
    appointment_slots_for_date,
)


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(main, "DATABASE_PATH", tmp_path / "voice_agent.db")
    main.initialize_database()
    test_client = TestClient(main.app)
    yield test_client
    test_client.close()


def future_business_date(days=2):
    selected_date = date.today() + timedelta(days=days)
    while selected_date.weekday() == CLOSED_WEEKDAY:
        selected_date += timedelta(days=1)
    return selected_date.isoformat()


def future_saturday():
    days_until_saturday = (5 - date.today().weekday()) % 7
    if days_until_saturday == 0:
        days_until_saturday = 7
    return (date.today() + timedelta(days=days_until_saturday)).isoformat()


def save_customer(client, customer_id="customer-1", **overrides):
    details = {
        "customer_name": "Ada Lovelace",
        "contact_number": "+1 (415) 555-0132",
        "service": SERVICE_CATALOG[0].name,
        "preferred_date": future_business_date(),
        "preferred_time": "10:00",
    }
    details.update(overrides)
    response = client.put(f"/api/customers/{customer_id}", json=details)
    assert response.status_code == 200
    return response.json()["customer"]


def booking_payload(customer_id="customer-1", **overrides):
    payload = {
        "customer_id": customer_id,
        "service": SERVICE_CATALOG[0].name,
        "appointment_date": future_business_date(),
        "appointment_time": "10:00",
        "customer_confirmed": True,
    }
    payload.update(overrides)
    return payload


def test_services_endpoint_returns_only_the_canonical_service_catalog(client):
    response = client.get("/api/services")

    assert response.status_code == 200
    services = response.json()["services"]
    assert [service["name"] for service in services] == [
        service.name for service in SERVICE_CATALOG
    ]
    assert all(service["description"] for service in services)
    assert "massage" not in response.text.lower()


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("customer_name", "Ada"),
        ("contact_number", "555-12"),
        ("service", "Massage"),
    ],
)
def test_customer_details_reject_invalid_booking_information(client, field, value):
    response = client.put(
        "/api/customers/customer-1",
        json={field: value},
    )

    assert response.status_code == 422


def test_customer_details_normalize_name_and_contact_number(client):
    response = client.put(
        "/api/customers/customer-1",
        json={
            "customer_name": "  Ada   Lovelace ",
            "contact_number": "+1 (415) 555-0132",
            "service": SERVICE_CATALOG[0].name.lower(),
        },
    )

    assert response.status_code == 200
    customer = response.json()["customer"]
    assert customer["customer_name"] == "Ada Lovelace"
    assert customer["contact_number"] == "+14155550132"
    assert customer["service"] == SERVICE_CATALOG[0].name


def test_booking_requires_explicit_confirmation_and_saved_customer_details(client):
    customer = save_customer(client)
    payload = booking_payload()
    payload["customer_confirmed"] = False

    response = client.post("/api/appointments/book", json=payload)

    assert response.status_code == 400
    assert "confirmation" in response.json()["detail"].lower()
    with main.get_db_connection() as connection:
        assert connection.execute("SELECT COUNT(*) FROM appointments").fetchone()[0] == 0

    payload["customer_confirmed"] = True
    response = client.post("/api/appointments/book", json=payload)

    assert response.status_code == 200
    assert response.json()["customer_name"] == customer["customer_name"]
    with main.get_db_connection() as connection:
        appointment = connection.execute(
            """
            SELECT appointments.service, customers.customer_name,
                   customers.contact_number
            FROM appointments
            JOIN customers USING (customer_id)
            """
        ).fetchone()
    assert appointment["service"] == customer["service"]
    assert appointment["customer_name"] == customer["customer_name"]
    assert appointment["contact_number"] == customer["contact_number"]


def test_booking_rejects_services_outside_the_catalog(client):
    save_customer(client)
    response = client.post(
        "/api/appointments/book",
        json=booking_payload(service="Massage"),
    )

    assert response.status_code == 422


def test_booking_rejects_profiles_missing_required_service_and_time(client):
    client.put(
        "/api/customers/customer-1",
        json={
            "customer_name": "Ada Lovelace",
            "contact_number": "+14155550132",
        },
    )

    response = client.post("/api/appointments/book", json=booking_payload())

    assert response.status_code == 400
    assert "service, date, and time" in response.json()["detail"].lower()


def test_default_booking_list_only_returns_active_upcoming_appointments(client):
    save_customer(client)
    future_date = future_business_date(days=4)
    past_date = (date.today() - timedelta(days=1)).isoformat()

    with main.get_db_connection() as connection:
        connection.executemany(
            """
            INSERT INTO appointments
                (customer_id, service, appointment_date, appointment_time, status)
            VALUES (?, ?, ?, ?, ?)
            """,
            [
                ("customer-1", SERVICE_CATALOG[0].name, future_date, "10:00", "confirmed"),
                ("customer-1", SERVICE_CATALOG[1].name, future_date, "11:00", "cancelled"),
                ("customer-1", SERVICE_CATALOG[2].name, past_date, "12:00", "confirmed"),
                ("customer-1", SERVICE_CATALOG[3].name, date.today().isoformat(), "00:00", "confirmed"),
            ],
        )

    upcoming = client.get("/api/customers/customer-1/appointments")
    history = client.get("/api/customers/customer-1/appointments?history=true")

    assert upcoming.status_code == 200
    assert [item["status"] for item in upcoming.json()["appointments"]] == ["confirmed"]
    assert upcoming.json()["appointments"][0]["appointment_date"] == future_date
    assert history.status_code == 200
    assert len(history.json()["appointments"]) == 4
    assert {
        item["status"] for item in history.json()["appointments"]
    } == {"confirmed", "cancelled"}


def test_cancellation_and_rescheduling_remain_available(client):
    save_customer(client)
    created = client.post("/api/appointments/book", json=booking_payload())
    assert created.status_code == 200
    appointment_id = created.json()["appointment_id"]

    cancelled = client.delete(f"/api/appointments/{appointment_id}")
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert client.get("/api/customers/customer-1/appointments").json()["appointments"] == []

    cancelled_history = client.get(
        "/api/customers/customer-1/appointments?history=true"
    ).json()["appointments"]
    assert cancelled_history[0]["status"] == "cancelled"
    assert client.put(
        f"/api/appointments/{appointment_id}/reschedule",
        json={
            "appointment_date": future_business_date(days=5),
            "appointment_time": "11:00",
        },
    ).status_code == 400

    next_date = future_business_date(days=5)
    updated = client.put(
        "/api/customers/customer-1",
        json={"preferred_date": next_date, "preferred_time": "12:00"},
    )
    assert updated.status_code == 200
    second_booking = client.post(
        "/api/appointments/book",
        json=booking_payload(appointment_time="12:00", appointment_date=next_date),
    )
    assert second_booking.status_code == 200

    rescheduled_date = future_business_date(days=7)
    rescheduled = client.put(
        f"/api/appointments/{second_booking.json()['appointment_id']}/reschedule",
        json={
            "appointment_date": rescheduled_date,
            "appointment_time": "13:00",
        },
    )

    assert rescheduled.status_code == 200
    assert rescheduled.json()["status"] == "confirmed"
    assert rescheduled.json()["appointment_date"] == rescheduled_date
    customer = client.get("/api/customers/customer-1").json()
    assert customer["preferred_date"] == rescheduled_date
    assert customer["preferred_time"] == "13:00"


def test_appointment_slots_match_the_shared_schedule(client):
    selected_date = future_business_date()
    response = client.post(
        "/api/appointments/availability",
        json={"appointment_date": selected_date},
    )

    assert response.status_code == 200
    assert response.json()["available_slots"] == list(
        appointment_slots_for_date(date.fromisoformat(selected_date))
    )


def test_saturday_availability_respects_business_hours(client):
    selected_date = future_saturday()
    response = client.post(
        "/api/appointments/availability",
        json={"appointment_date": selected_date},
    )

    assert response.status_code == 200
    assert response.json()["available_slots"] == [
        "10:00",
        "11:00",
        "12:00",
        "13:00",
    ]


def test_booking_rejects_a_slot_outside_saturday_business_hours(client):
    selected_date = future_saturday()
    save_customer(
        client,
        preferred_date=selected_date,
        preferred_time="14:00",
    )

    response = client.post(
        "/api/appointments/book",
        json=booking_payload(
            appointment_date=selected_date,
            appointment_time="14:00",
        ),
    )

    assert response.status_code == 400
    assert "outside business hours" in response.json()["detail"].lower()
