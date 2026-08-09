from backend.app.db.models import HumanDecision, User


def test_user_model_fields() -> None:
    user = User(
        google_sub="sub-1",
        email="a@example.com",
        name="Ada",
        picture_url="https://example.com/a.png",
    )
    assert user.google_sub == "sub-1"
    assert user.email == "a@example.com"
    assert user.name == "Ada"


def test_human_decision_accepts_nullable_user_id() -> None:
    decision = HumanDecision(
        case_id="case-1",
        decision="approved",
        note="",
        reviewer_label="demo-agent",
        user_id=None,
    )
    assert decision.user_id is None
