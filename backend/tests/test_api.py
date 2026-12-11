import pytest
from app.main import app
from fastapi.testclient import TestClient

client = TestClient(app)


def post(**body):
    payload = {"preset_id": "blues-f", "key": "F", "choruses": 2}
    payload.update(body)
    return client.post("/api/bassline", json=payload)


def test_list_presets():
    r = client.get("/api/presets")
    assert r.status_code == 200
    data = {p["id"]: p for p in r.json()}
    assert set(data) == {"blues-f", "rhythm-bb"}
    assert data["blues-f"] == {
        "id": "blues-f",
        "name": "Jazz Blues",
        "default_key": "F",
        "bars_count": 12,
    }
    assert data["rhythm-bb"]["bars_count"] == 32
    assert data["rhythm-bb"]["default_key"] == "Bb"


def test_bassline_ok():
    r = post()
    assert r.status_code == 200
    data = r.json()
    assert data["form_bars"] == 12
    assert data["beats_per_bar"] == 4
    assert data["choruses"] == 2
    assert isinstance(data["seed"], int)
    assert len(data["notes"]) == 96
    assert set(data["notes"][0]) == {"chorus", "bar", "beat", "midi", "duration_beats"}
    assert data["notes"][0]["midi"] % 12 == 5  # F


def test_bassline_rhythm_changes_other_key():
    r = post(preset_id="rhythm-bb", key="Eb", choruses=1)
    assert r.status_code == 200
    assert len(r.json()["notes"]) == 128
    assert r.json()["notes"][0]["midi"] % 12 == 3  # Eb


def test_seed_is_deterministic():
    a = post(seed=123).json()
    b = post(seed=123).json()
    assert a == b
    assert a["seed"] == 123


def test_returned_seed_reproduces_line():
    a = post().json()
    b = post(seed=a["seed"]).json()
    assert a["notes"] == b["notes"]


def test_unknown_preset():
    assert post(preset_id="nope").status_code == 404


@pytest.mark.parametrize(
    "body",
    [{"key": "H"}, {"key": ""}, {"choruses": 0}, {"choruses": 17}, {"choruses": "x"}],
)
def test_validation_errors(body):
    assert post(**body).status_code == 422


def test_missing_fields():
    assert client.post("/api/bassline", json={}).status_code == 422
