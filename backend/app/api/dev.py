"""Developer tools. Only added to the API outside production (see app/main.py)."""

from fastapi import APIRouter, status

from app.emails import clear_outbox, read_outbox

router = APIRouter(prefix="/dev", tags=["developer tools"])


@router.get("/outbox")
def outbox() -> list[dict]:
    """Emails the platform would have sent, newest first."""
    return read_outbox()


@router.delete("/outbox", status_code=status.HTTP_204_NO_CONTENT)
def empty_outbox() -> None:
    clear_outbox()
