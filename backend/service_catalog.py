from dataclasses import asdict, dataclass
from datetime import date, time


@dataclass(frozen=True)
class Service:
    name: str
    description: str


SERVICE_CATALOG = (
    Service(
        "Computer & Laptop Repair",
        "Diagnosis and repair for common computer and laptop problems.",
    ),
    Service(
        "Mobile Phone Repair",
        "Diagnosis and repair for mobile phone problems.",
    ),
    Service(
        "Software Installation & Troubleshooting",
        "Installation help and troubleshooting for software problems.",
    ),
    Service(
        "Hardware Upgrades",
        "Installation of compatible hardware upgrades.",
    ),
    Service(
        "Printer Repair & Maintenance",
        "Troubleshooting and maintenance for printer problems.",
    ),
    Service(
        "Data Recovery",
        "Assessment and recovery attempts for inaccessible or deleted data; recovery is not guaranteed.",
    ),
    Service(
        "Network & Wi-Fi Troubleshooting",
        "Troubleshooting for network connections and Wi-Fi problems.",
    ),
    Service(
        "Device Diagnostics",
        "Diagnostic checks to help identify the cause of a device problem.",
    ),
)

APPOINTMENT_SLOTS = (
    "09:00",
    "10:00",
    "11:00",
    "12:00",
    "13:00",
    "14:00",
    "15:00",
    "16:00",
)

CLOSED_WEEKDAY = 6
BUSINESS_HOURS_BY_WEEKDAY = {
    0: ("09:00", "17:00"),
    1: ("09:00", "17:00"),
    2: ("09:00", "17:00"),
    3: ("09:00", "17:00"),
    4: ("09:00", "17:00"),
    5: ("10:00", "14:00"),
    CLOSED_WEEKDAY: None,
}
CONTACT_EMAIL = "services@gmail.com"

_SERVICE_NAMES_BY_CASEFOLD = {
    service.name.casefold(): service.name for service in SERVICE_CATALOG
}


def canonical_service_name(value: str) -> str:
    if not isinstance(value, str):
        raise ValueError("Choose a service from the available service list.")

    service_name = _SERVICE_NAMES_BY_CASEFOLD.get(value.strip().casefold())
    if service_name is None:
        raise ValueError("Choose a service from the available service list.")
    return service_name


def service_catalog_payload() -> list[dict[str, str]]:
    return [asdict(service) for service in SERVICE_CATALOG]


def business_hours_description() -> str:
    weekday_open, weekday_close = BUSINESS_HOURS_BY_WEEKDAY[0]
    saturday_open, saturday_close = BUSINESS_HOURS_BY_WEEKDAY[5]

    def format_time(value: str) -> str:
        return time.fromisoformat(value).strftime("%I:%M %p").lstrip("0")

    return (
        f"Monday-Friday: {format_time(weekday_open)} to {format_time(weekday_close)}; "
        f"Saturday: {format_time(saturday_open)} to {format_time(saturday_close)}; "
        "Sunday: closed."
    )


def appointment_slots_for_date(selected_date: date) -> tuple[str, ...]:
    hours = BUSINESS_HOURS_BY_WEEKDAY[selected_date.weekday()]
    if hours is None:
        return ()

    opening_time, closing_time = (time.fromisoformat(value) for value in hours)
    return tuple(
        slot
        for slot in APPOINTMENT_SLOTS
        if opening_time <= time.fromisoformat(slot) < closing_time
    )
