from typing import Literal
from uuid import UUID
from pydantic import BaseModel, Field, field_validator

class ChatRequest(BaseModel):
    conversation_id: UUID
    message: str = Field(min_length=1, max_length=20000)
    attachments: list[dict] = Field(default_factory=list, max_length=10)
    response_style: Literal["adaptive", "concise", "detailed", "technical", "focused", "playful", "flirty"] = "adaptive"
    @field_validator("message")
    @classmethod
    def nonblank(cls, value):
        if not value.strip():
            raise ValueError("Message cannot be blank")
        return value.strip()
    # Extra request fields (including user_id) are ignored; identity is token-derived.
