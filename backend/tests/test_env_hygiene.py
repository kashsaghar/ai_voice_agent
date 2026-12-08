import re
import subprocess
from pathlib import Path

BACKEND = Path(__file__).resolve().parents[1]
ROOT = BACKEND.parent
REQUIRED = {
    "LIVEKIT_URL",
    "LIVEKIT_API_KEY",
    "LIVEKIT_API_SECRET",
    "GOOGLE_API_KEY",
    "DEEPGRAM_API_KEY",
}


def env_pairs(path: Path) -> dict[str, str]:
    pairs = {}
    for line in path.read_text().splitlines():
        line = line.strip()
        if line and not line.startswith("#") and "=" in line:
            name, value = line.split("=", 1)
            pairs[name.strip()] = value.strip()
    return pairs


def test_env_example_lists_every_required_variable():
    assert REQUIRED <= set(env_pairs(BACKEND / ".env.example"))


def test_env_example_holds_only_placeholders():
    for name, value in env_pairs(BACKEND / ".env.example").items():
        assert value == "" or "your" in value.lower(), f"{name} looks like a real value"


def git_ignores(path: str) -> bool:
    result = subprocess.run(["git", "check-ignore", "-q", path], cwd=ROOT)
    return result.returncode == 0


def test_git_ignores_env_but_not_the_example_template():
    assert git_ignores("backend/.env")
    assert not git_ignores("backend/.env.example")


def test_backend_source_files_contain_no_hardcoded_keys():
    for path in BACKEND.glob("*.py"):
        text = path.read_text()
        assert "AIza" not in text, path.name
        assert not re.search(r"(KEY|SECRET)\s*=\s*['\"][^'\"]+['\"]", text), path.name