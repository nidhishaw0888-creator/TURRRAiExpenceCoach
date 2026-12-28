import uuid
from datetime import datetime, timezone
from typing import Dict

from fastapi import APIRouter, Depends, HTTPException, status
from pymongo.database import Database
from pymongo.errors import DuplicateKeyError

from ..database import get_db
from ..models import (
    AuthResponse,
    UserLoginRequest,
    UserPublic,
    UserRegisterRequest,
)
from ..security import create_access_token, get_current_user, hash_password, verify_password

router = APIRouter(prefix="/auth", tags=["Authentication"])


@router.post("/register", response_model=AuthResponse, status_code=status.HTTP_201_CREATED)
def register(payload: UserRegisterRequest, db: Database = Depends(get_db)) -> AuthResponse:
    email = payload.email.lower().strip()
    existing = db.users.find_one({"email": email})
    if existing:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    now = datetime.now(timezone.utc)
    user_id = str(uuid.uuid4())
    user_doc = {
        "user_id": user_id,
        "name": payload.name.strip(),
        "email": email,
        "password_hash": hash_password(payload.password),
        "created_at": now,
    }

    try:
        db.users.insert_one(user_doc)
    except DuplicateKeyError as exc:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from exc

    # No fabricated starter budget or dummy transactions are created.
    token = create_access_token(user_id=user_id, email=email)
    return AuthResponse(
        access_token=token,
        user=UserPublic(
            user_id=user_id,
            name=user_doc["name"],
            email=email,
            created_at=now,
        ),
    )


@router.post("/login", response_model=AuthResponse)
def login(payload: UserLoginRequest, db: Database = Depends(get_db)) -> AuthResponse:
    email = payload.email.lower().strip()
    user = db.users.find_one({"email": email})
    if not user or not verify_password(payload.password, user["password_hash"]):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
        )

    token = create_access_token(user_id=user["user_id"], email=email)
    return AuthResponse(
        access_token=token,
        user=UserPublic(
            user_id=user["user_id"],
            name=user["name"],
            email=user["email"],
            created_at=user["created_at"],
        ),
    )


@router.get("/me", response_model=UserPublic)
def get_me(current_user: Dict = Depends(get_current_user)) -> UserPublic:
    return UserPublic(**current_user)
