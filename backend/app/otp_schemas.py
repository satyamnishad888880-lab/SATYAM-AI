from pydantic import BaseModel, EmailStr, Field, field_validator

class SendOtpRequest(BaseModel):
    email: EmailStr

class VerifyOtpRequest(BaseModel):
    challenge_id: str = Field(min_length=32, max_length=36)
    code: str = Field(min_length=6, max_length=6)
    @field_validator("code")
    @classmethod
    def digits_only(cls, value):
        if not value.isascii() or not value.isdigit():
            raise ValueError("Code must contain six digits")
        return value
