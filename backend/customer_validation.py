import re


def normalize_customer_name(value: str) -> str:
    normalized = " ".join(value.split())
    parts = normalized.split()
    if (
        len(parts) < 2
        or any(character.isdigit() for character in normalized)
        or not all(any(character.isalpha() for character in part) for part in parts)
    ):
        raise ValueError("Enter your full name.")
    return normalized


def normalize_contact_number(value: str) -> str:
    normalized = re.sub(r"[\s().-]", "", value)
    digits = normalized[1:] if normalized.startswith("+") else normalized
    if (
        not digits.isdigit()
        or not 8 <= len(digits) <= 15
        or (normalized.startswith("+") and digits.startswith("0"))
    ):
        raise ValueError("Enter a valid contact number with 8 to 15 digits.")
    return normalized
