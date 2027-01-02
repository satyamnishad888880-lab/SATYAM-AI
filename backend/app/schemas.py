import base64,binascii
from typing import Literal
from uuid import UUID
from pydantic import BaseModel,Field,field_validator,model_validator
MAX_IMAGE_BYTES=5*1024*1024
IMAGE_SIGNATURES={"image/jpeg":lambda d:d.startswith(bytes([255,216,255])),"image/png":lambda d:d.startswith(bytes([137])+b"PNG\\r\\n\\x1a\\n"),"image/webp":lambda d:len(d)>=12 and d[:4]==b"RIFF" and d[8:12]==b"WEBP"}
class ImageAttachment(BaseModel):
 name:str=Field(min_length=1,max_length=255)
 mime_type:Literal["image/jpeg","image/png","image/webp"]
 size:int=Field(gt=0,le=MAX_IMAGE_BYTES)
 content_base64:str=Field(min_length=1,max_length=7000000)
 @model_validator(mode="after")
 def validate_image_bytes(self):
  try:raw=base64.b64decode(self.content_base64,validate=True)
  except (binascii.Error,ValueError):raise ValueError("Image must contain valid base64 data")
  if len(raw)!=self.size:raise ValueError("Image size does not match its payload")
  if not IMAGE_SIGNATURES[self.mime_type](raw):raise ValueError("Image bytes do not match declared MIME type")
  return self
class ChatRequest(BaseModel):
 conversation_id:UUID
 message:str=Field(default="",max_length=20000)
 attachments:list[ImageAttachment]=Field(default_factory=list,max_length=4)
 response_style:Literal["adaptive","concise","detailed","technical","focused","playful","flirty","formal"]="adaptive"
 custom_instructions:str=Field(default="",max_length=2000)
 @field_validator("message","custom_instructions")
 @classmethod
 def trim_text(cls,value):return value.strip()
 @model_validator(mode="after")
 def require_text_or_image(self):
  if not self.message and not self.attachments:raise ValueError("Add a message or attach a photo")
  return self
