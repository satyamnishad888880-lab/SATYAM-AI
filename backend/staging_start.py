import os
import uvicorn

if __name__ == "__main__":
    # Staging API boot only. Database migrations are deliberately a separate
    # manually-triggered step after /health has been verified.
    uvicorn.run(
        "app.otp_main:app",
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "8000")),
    )
