import pytest
from app.main import app
from app.theory import QUALITY_ALIASES, parse_chord
from fastapi.testclient import TestClient

client = TestClient(app)


def post(**body):
    payload = {"preset_id": "blues-f", "key": "F", "choruses": 2}
    payload.update(body)
    return client.post("/api/bassline", json=payload)


def test_health():
    r = client.get("/api/health")
    assert r.status_code == 200
    assert r.json() == {"status": "ok"}
    assert r.headers["cache-control"] == "no-store"


def test_list_presets():
    r = client.get("/api/presets")
    assert r.status_code == 200
    data = {p["id"]: p for p in r.json()}
    assert set(data) == {"blues-f", "rhythm-bb"}
    assert data["blues-f"] == {
        "id": "blues-f",
        "name": "Blues",
        "default_key": "F",
        "bars_count": 12,
    }
    assert data["rhythm-bb"]["bars_count"] == 32
    assert data["rhythm-bb"]["default_key"] == "Bb"


def test_chord_types():
    r = client.get("/api/chord-types")
    assert r.status_code == 200
    types = {t["quality"]: t for t in r.json()}
    assert types["13"] == {
        "quality": "13",
        "suffixes": ["13"],
        "notes": [0, 4, 7, 10, 2, 9],
    }
    assert types["maj"]["suffixes"] == ["", "maj", "M"]
    assert types["maj"]["notes"] == [0, 4, 7]


def test_chord_types_list_every_suffix_the_parser_accepts():
    types = client.get("/api/chord-types").json()
    suffixes = [s for t in types for s in t["suffixes"]]
    assert sorted(suffixes) == sorted(QUALITY_ALIASES)
    for t in types:
        for suffix in t["suffixes"]:
            assert list(parse_chord("C" + suffix).notes) == t["notes"]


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


# --- chord chart ---------------------------------------------------------------


def get_chart(**params):
    query = {"preset_id": "blues-f", "key": "F"}
    query.update(params)
    return client.get("/api/chart", params=query)


def test_chart_shape():
    r = get_chart()
    assert r.status_code == 200
    data = r.json()
    assert set(data) == {"preset_id", "key", "sections", "bars"}
    assert data["preset_id"] == "blues-f"
    assert data["key"] == "F"
    assert data["sections"] == [{"label": "", "start_bar": 0}]
    assert len(data["bars"]) == 12
    assert data["bars"][0] == [{"symbol": "F7", "beats": 4}]
    assert data["bars"][3] == [{"symbol": "F7", "beats": 4}]
    for bar in data["bars"]:
        assert sum(c["beats"] for c in bar) == 4


def test_chart_blues_in_d_spelling():
    bars = get_chart(key="D").json()["bars"]
    assert bars[0][0]["symbol"] == "D7"
    assert bars[4][0]["symbol"] == "G7"
    assert bars[8][0]["symbol"] == "A7"


def test_chart_rhythm_changes_in_d():
    data = get_chart(preset_id="rhythm-bb", key="D").json()
    assert len(data["bars"]) == 32
    assert [s["label"] for s in data["sections"]] == ["A", "A", "B", "A"]
    assert [s["start_bar"] for s in data["sections"]] == [0, 8, 16, 24]
    assert data["bars"][0] == [
        {"symbol": "D6", "beats": 2},
        {"symbol": "B7", "beats": 2},
    ]
    assert data["bars"][16] == [{"symbol": "F#7", "beats": 4}]


def test_chart_unknown_preset():
    assert get_chart(preset_id="nope").status_code == 404


@pytest.mark.parametrize("key", ["H", "", "C##"])
def test_chart_bad_key(key):
    assert get_chart(key=key).status_code == 422


def test_chart_missing_params():
    assert client.get("/api/chart").status_code == 422
    assert client.get("/api/chart", params={"preset_id": "blues-f"}).status_code == 422
