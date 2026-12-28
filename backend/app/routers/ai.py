from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Response, UploadFile, status
from pymongo.database import Database

from ..database import get_db
from ..models import (
    AIChatRequest,
    AIChatResponse,
    AIConversationDetail,
    AIConversationSummary,
    AudioTranscribeBase64Request,
    TranscribeResponse,
    TTSSpeakRequest,
)
from ..security import get_current_user
from ..services.ai_coach import (
    LANGUAGE_LABELS,
    answer_ai_chat,
    decode_base64_audio,
    delete_conversation,
    generate_monthly_insights,
    get_conversation,
    list_conversations,
    synthesize_speech_mp3,
    transcribe_audio_with_groq,
)
from ..services.budget_service import get_current_month_year

router = APIRouter(prefix="/ai", tags=["TURRR AI Coach"])


@router.get("/languages")
def get_supported_languages() -> Dict:
    return {
        "languages": [
            {"code": code, "label": label}
            for code, label in LANGUAGE_LABELS.items()
        ]
    }


@router.post("/chat", response_model=AIChatResponse)
def ai_chat(
    payload: AIChatRequest,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> AIChatResponse:
    cur_m, cur_y = get_current_month_year()
    month = payload.month or cur_m
    year = payload.year or cur_y
    result = answer_ai_chat(
        db=db,
        user_id=current_user["user_id"],
        question=payload.message,
        month=month,
        year=year,
        conversation_id=payload.conversation_id,
        language=payload.language or "auto",
    )
    return AIChatResponse(**result)


@router.post("/transcribe", response_model=TranscribeResponse)
async def transcribe_audio(
    file: UploadFile = File(...),
    language: Optional[str] = Form(default="auto"),
    _current_user: Dict = Depends(get_current_user),
) -> TranscribeResponse:
    audio_bytes = await file.read()
    result = transcribe_audio_with_groq(
        audio_bytes=audio_bytes,
        filename=file.filename or "recording.webm",
        mime_type=file.content_type or "audio/webm",
        language=language or "auto",
    )
    return TranscribeResponse(**result)


@router.post("/transcribe/base64", response_model=TranscribeResponse)
def transcribe_audio_base64(
    payload: AudioTranscribeBase64Request,
    _current_user: Dict = Depends(get_current_user),
) -> TranscribeResponse:
    audio_bytes = decode_base64_audio(payload.audio_base64)
    result = transcribe_audio_with_groq(
        audio_bytes=audio_bytes,
        filename=payload.filename,
        mime_type=payload.mime_type,
        language=payload.language or "auto",
    )
    return TranscribeResponse(**result)


@router.post("/speak")
async def speak_text(
    payload: TTSSpeakRequest,
    _current_user: Dict = Depends(get_current_user),
) -> Response:
    result = await synthesize_speech_mp3(
        text=payload.text,
        language=payload.language or "auto",
        mood=payload.mood or "auto",
    )
    return Response(
        content=result["audio"],
        media_type="audio/mpeg",
        headers={
            "Cache-Control": "no-store",
            "X-Turrr-Voice-Provider": result["provider"],
            "X-Turrr-Voice-Mood": result["mood"],
        },
    )


@router.get("/conversations", response_model=List[AIConversationSummary])
def get_conversations(
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> List[AIConversationSummary]:
    return [
        AIConversationSummary(**c)
        for c in list_conversations(db, current_user["user_id"])
    ]


@router.get("/conversations/{conversation_id}", response_model=AIConversationDetail)
def read_conversation(
    conversation_id: str,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> AIConversationDetail:
    conv = get_conversation(db, current_user["user_id"], conversation_id)
    if not conv:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    return AIConversationDetail(**conv)


@router.delete("/conversations/{conversation_id}")
def clear_conversation(
    conversation_id: str,
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    deleted = delete_conversation(db, current_user["user_id"], conversation_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Conversation not found.",
        )
    return {"message": "Conversation cleared.", "conversation_id": conversation_id}


@router.get("/monthly-insights")
def ai_monthly_insights(
    month: Optional[int] = Query(default=None, ge=1, le=12),
    year: Optional[int] = Query(default=None, ge=2020, le=2100),
    current_user: Dict = Depends(get_current_user),
    db: Database = Depends(get_db),
) -> Dict:
    cur_m, cur_y = get_current_month_year()
    m = month or cur_m
    y = year or cur_y
    return generate_monthly_insights(db, current_user["user_id"], m, y)
