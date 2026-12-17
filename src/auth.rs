use argon2::{
    Argon2,
    password_hash::{PasswordHash, PasswordHasher, PasswordVerifier, SaltString, rand_core::OsRng},
};
use axum::http::{HeaderMap, header, request::Parts};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use rand::RngCore;
use serde::Serialize;
use sha2::{Digest, Sha256};
use sqlx::PgPool;
use uuid::Uuid;

use crate::{
    AppState,
    error::{AppError, AppResult},
};

const SESSION_DAYS: i64 = 180;

#[derive(Debug, Clone, Serialize, sqlx::FromRow)]
pub struct User {
    pub id: Uuid,
    pub email: String,
    pub first_name: String,
    pub last_name: String,
    pub is_manager: bool,
    pub sound: String,
}

impl User {
    pub fn full_name(&self) -> String {
        format!("{} {}", self.first_name, self.last_name)
            .trim()
            .to_string()
    }
}

pub const USER_COLUMNS: &str = "u.id, u.email, u.first_name, u.last_name, u.is_manager, u.sound";

pub async fn hash_password(password: String) -> AppResult<String> {
    tokio::task::spawn_blocking(move || {
        let salt = SaltString::generate(&mut OsRng);
        Argon2::default()
            .hash_password(password.as_bytes(), &salt)
            .map(|h| h.to_string())
            .map_err(|e| anyhow::anyhow!("hachage : {e}"))
    })
    .await
    .map_err(|e| AppError::Internal(e.into()))?
    .map_err(AppError::Internal)
}

pub async fn verify_password(password: String, hash: String) -> bool {
    tokio::task::spawn_blocking(move || {
        PasswordHash::new(&hash)
            .map(|parsed| {
                Argon2::default()
                    .verify_password(password.as_bytes(), &parsed)
                    .is_ok()
            })
            .unwrap_or(false)
    })
    .await
    .unwrap_or(false)
}

fn token_hash(token: &str) -> Vec<u8> {
    Sha256::digest(token.as_bytes()).to_vec()
}

/// Application cliente : la PWA locataire et la PWA admin ont chacune leur session.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum AppKind {
    Resident,
    Admin,
}

impl AppKind {
    pub fn cookie_name(self) -> &'static str {
        match self {
            Self::Resident => "dd_session",
            Self::Admin => "dd_admin",
        }
    }

    pub fn as_str(self) -> &'static str {
        match self {
            Self::Resident => "resident",
            Self::Admin => "admin",
        }
    }
}

/// Ouvre une session pour une application et renvoie l'en-tête `Set-Cookie` correspondant.
pub async fn create_session(db: &PgPool, user_id: Uuid, kind: AppKind, secure: bool) -> AppResult<String> {
    let mut raw = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut raw);
    let token = URL_SAFE_NO_PAD.encode(raw);
    sqlx::query(
        "INSERT INTO sessions (token_hash, user_id, app, expires_at)
         VALUES ($1, $2, $3, now() + make_interval(days => $4))",
    )
    .bind(token_hash(&token))
    .bind(user_id)
    .bind(kind.as_str())
    .bind(SESSION_DAYS as i32)
    .execute(db)
    .await?;
    Ok(session_cookie(kind, &token, SESSION_DAYS * 86_400, secure))
}

pub fn session_cookie(kind: AppKind, token: &str, max_age: i64, secure: bool) -> String {
    let secure = if secure { "; Secure" } else { "" };
    let name = kind.cookie_name();
    format!("{name}={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age={max_age}{secure}")
}

pub fn session_token(headers: &HeaderMap, kind: AppKind) -> Option<String> {
    headers
        .get_all(header::COOKIE)
        .iter()
        .filter_map(|v| v.to_str().ok())
        .flat_map(|v| v.split(';'))
        .filter_map(|pair| pair.trim().split_once('='))
        .find(|(name, _)| *name == kind.cookie_name())
        .map(|(_, value)| value.to_string())
}

pub async fn delete_session(db: &PgPool, token: &str) -> AppResult<()> {
    sqlx::query("DELETE FROM sessions WHERE token_hash = $1")
        .bind(token_hash(token))
        .execute(db)
        .await?;
    Ok(())
}

async fn session_user(parts: &Parts, state: &AppState, kind: AppKind) -> Result<User, AppError> {
    let token = session_token(&parts.headers, kind).ok_or(AppError::Unauthorized)?;
    sqlx::query_as::<_, User>(&format!(
        "SELECT {USER_COLUMNS} FROM sessions s JOIN users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.app = $2 AND s.expires_at > now()"
    ))
    .bind(token_hash(&token))
    .bind(kind.as_str())
    .fetch_optional(&state.db)
    .await?
    .ok_or(AppError::Unauthorized)
}

/// Extracteur : utilisateur connecté à l'app locataire (sinon 401).
pub struct Auth(pub User);

impl axum::extract::FromRequestParts<AppState> for Auth {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        Ok(Self(session_user(parts, state, AppKind::Resident).await?))
    }
}

/// Extracteur : gestionnaire connecté à l'app admin (sinon 401 / 403).
pub struct Admin(pub User);

impl axum::extract::FromRequestParts<AppState> for Admin {
    type Rejection = AppError;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        let user = session_user(parts, state, AppKind::Admin).await?;
        if !user.is_manager {
            return Err(AppError::Forbidden);
        }
        Ok(Self(user))
    }
}
