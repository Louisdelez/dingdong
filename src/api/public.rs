//! Page visiteur : aucune connexion requise.

use std::time::Duration;

use axum::{
    Json,
    extract::{Path, State},
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{
    AppState,
    error::{AppError, AppResult},
    push,
    util::{ClientIp, clean_text},
};

pub const MESSAGE_MAX: usize = 80;

#[derive(Serialize, sqlx::FromRow)]
struct PublicDoorbell {
    id: Uuid,
    label: String,
    unit: String,
}

pub async fn building(State(st): State<AppState>, Path(slug): Path<String>) -> AppResult<Json<Value>> {
    let (id, name, address): (Uuid, String, String) =
        sqlx::query_as("SELECT id, name, address FROM buildings WHERE slug = $1")
            .bind(&slug)
            .fetch_optional(&st.db)
            .await?
            .ok_or(AppError::NotFound)?;
    // Seules les sonnettes reliées à un résident sont proposées aux visiteurs.
    let doorbells: Vec<PublicDoorbell> = sqlx::query_as(
        "SELECT id, label, unit FROM doorbells
         WHERE building_id = $1 AND user_id IS NOT NULL
         ORDER BY lower(label), unit",
    )
    .bind(id)
    .fetch_all(&st.db)
    .await?;
    Ok(Json(json!({
        "building": { "name": name, "address": address },
        "doorbells": doorbells,
        "message_max": MESSAGE_MAX,
    })))
}

#[derive(Deserialize)]
pub struct RingBody {
    doorbell_id: Uuid,
    #[serde(default)]
    message: String,
}

pub async fn ring(
    State(st): State<AppState>,
    ClientIp(ip): ClientIp,
    Path(slug): Path<String>,
    Json(b): Json<RingBody>,
) -> AppResult<Json<Value>> {
    let row: Option<(Uuid, String, String, String)> = sqlx::query_as(
        "SELECT d.user_id, d.label, d.unit, b.name FROM doorbells d
         JOIN buildings b ON b.id = d.building_id
         WHERE b.slug = $1 AND d.id = $2 AND d.user_id IS NOT NULL",
    )
    .bind(&slug)
    .bind(b.doorbell_id)
    .fetch_optional(&st.db)
    .await?;
    let (user_id, label, unit, building_name) = row.ok_or(AppError::NotFound)?;

    // Anti-abus : un coup toutes les 5 s par sonnette, 15 coups / 5 min par visiteur.
    if !st
        .limiter
        .allow(format!("ring:{}", b.doorbell_id), 1, Duration::from_secs(5))
    {
        return Err(AppError::bad(
            "Vous venez de sonner. Patientez quelques secondes.",
        ));
    }
    st.limiter
        .check(format!("ring-ip:{ip}"), 15, Duration::from_secs(300))?;

    let message = clean_text(&b.message, MESSAGE_MAX);
    let message = (!message.is_empty()).then_some(message);
    let (ring_id, created_at, token): (i64, DateTime<Utc>, Uuid) = sqlx::query_as(
        "INSERT INTO rings (doorbell_id, message) VALUES ($1, $2) RETURNING id, created_at, visitor_token",
    )
    .bind(b.doorbell_id)
    .bind(&message)
    .fetch_one(&st.db)
    .await?;
    let sound: String = sqlx::query_scalar("SELECT sound FROM users WHERE id = $1")
        .bind(user_id)
        .fetch_one(&st.db)
        .await?;

    // Notification courte : le résident sait où il habite. Le lieu n'est ajouté que s'il a
    // des sonnettes dans plusieurs bâtiments (il doit savoir laquelle sonne).
    let buildings: i64 =
        sqlx::query_scalar("SELECT count(DISTINCT building_id) FROM doorbells WHERE user_id = $1")
            .bind(user_id)
            .fetch_one(&st.db)
            .await?;
    let title = if buildings > 1 {
        format!("On sonne · {building_name}")
    } else {
        "On sonne à la porte".to_string()
    };
    let payload = json!({
        "kind": "ring",
        "id": ring_id,
        "title": title,
        "body": message.as_ref().map(|m| format!("« {m} »")).unwrap_or_default(),
        "message": message,
        "building": building_name,
        "label": label,
        "unit": unit,
        "sound": sound,
        "at": created_at,
    });
    // Une sonnerie de plus de 2 minutes ne sert plus à rien : TTL court.
    let delivered = push::notify_user(&st.db, &st.pusher, user_id, &payload, 120).await?;
    tracing::info!(ring = ring_id, delivered, "coup de sonnette");
    // Le jeton permet au visiteur (sans compte) de suivre la réponse du résident.
    Ok(Json(json!({ "ok": true, "ring": token })))
}

#[derive(sqlx::FromRow)]
struct RingStatus {
    label: String,
    reply_kind: Option<String>,
    reply_message: Option<String>,
    replied_at: Option<DateTime<Utc>>,
}

/// Réponse du résident, consultée par la page visiteur restée ouverte.
pub async fn ring_status(
    State(st): State<AppState>,
    ClientIp(ip): ClientIp,
    Path(token): Path<Uuid>,
) -> AppResult<Json<Value>> {
    st.limiter
        .check(format!("status:{ip}"), 400, Duration::from_secs(300))?;
    let s: RingStatus = sqlx::query_as(
        "SELECT d.label, r.reply_kind, r.reply_message, r.replied_at
         FROM rings r JOIN doorbells d ON d.id = r.doorbell_id
         WHERE r.visitor_token = $1 AND r.created_at > now() - interval '30 minutes'",
    )
    .bind(token)
    .fetch_optional(&st.db)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(Json(json!({
        "label": s.label,
        "kind": s.reply_kind,
        "message": s.reply_message,
        "replied_at": s.replied_at,
    })))
}
