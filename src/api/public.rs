//! Page visiteur : aucune connexion requise.

use std::time::Duration;

use axum::{
    Json,
    extract::{Multipart, Path, State, multipart::MultipartError},
    http::StatusCode,
    response::Response,
};
use chrono::{DateTime, Utc};
use serde::Serialize;
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{
    AppState,
    error::{AppError, AppResult},
    geo::{Position, Zone},
    media::{self, Media},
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

#[derive(sqlx::FromRow)]
struct PublicBuilding {
    id: Uuid,
    name: String,
    address: String,
    geo_enabled: bool,
    latitude: Option<f64>,
    longitude: Option<f64>,
    radius_m: i32,
}

impl PublicBuilding {
    async fn load(st: &AppState, slug: &str) -> AppResult<Self> {
        sqlx::query_as(
            "SELECT id, name, address, geo_enabled, latitude, longitude, radius_m
             FROM buildings WHERE slug = $1",
        )
        .bind(slug)
        .fetch_optional(&st.db)
        .await?
        .ok_or(AppError::NotFound)
    }

    fn zone(&self) -> Option<Zone> {
        Zone::active(self.geo_enabled, self.latitude, self.longitude, self.radius_m)
    }

    /// Données de la page visiteur. Seules les sonnettes reliées à un résident sont proposées.
    async fn page(&self, st: &AppState) -> AppResult<Json<Value>> {
        let doorbells: Vec<PublicDoorbell> = sqlx::query_as(
            "SELECT id, label, unit FROM doorbells
             WHERE building_id = $1 AND user_id IS NOT NULL
             ORDER BY lower(label), unit",
        )
        .bind(self.id)
        .fetch_all(&st.db)
        .await?;
        Ok(Json(json!({
            "building": { "name": self.name, "address": self.address },
            "doorbells": doorbells,
            "message_max": MESSAGE_MAX,
            "location_required": self.geo_enabled,
        })))
    }
}

pub async fn building(State(st): State<AppState>, Path(slug): Path<String>) -> AppResult<Json<Value>> {
    let building = PublicBuilding::load(&st, &slug).await?;
    if building.zone().is_some() {
        // Les noms des résidents ne sont donnés qu'une fois le visiteur sur place (voir `locate`).
        return Ok(Json(json!({
            "building": { "name": building.name, "address": building.address },
            "location_required": true,
        })));
    }
    building.page(&st).await
}

/// Le visiteur partage sa position : s'il est dans la zone, il obtient les sonnettes.
pub async fn locate(
    State(st): State<AppState>,
    ClientIp(ip): ClientIp,
    Path(slug): Path<String>,
    Json(position): Json<Position>,
) -> AppResult<Json<Value>> {
    st.limiter
        .check(format!("locate:{ip}"), 30, Duration::from_secs(300))?;
    let building = PublicBuilding::load(&st, &slug).await?;
    if let Some(zone) = building.zone() {
        zone.check(Some(position))?;
    }
    building.page(&st).await
}

/// Formulaire d'un coup de sonnette : texte, photo et message vocal sont facultatifs.
#[derive(Default)]
struct RingForm {
    doorbell_id: Option<Uuid>,
    message: String,
    position: Option<Position>,
    media: Vec<Media>,
}

impl RingForm {
    async fn read(mut form: Multipart) -> AppResult<Self> {
        let mut out = Self::default();
        let (mut photo, mut audio) = (None, None);
        while let Some(field) = form.next_field().await.map_err(unreadable)? {
            let name = field.name().unwrap_or_default().to_string();
            match name.as_str() {
                "doorbell_id" => out.doorbell_id = field.text().await.map_err(unreadable)?.parse().ok(),
                "message" => out.message = field.text().await.map_err(unreadable)?,
                "position" => {
                    out.position = serde_json::from_str(&field.text().await.map_err(unreadable)?).ok();
                }
                "photo" => photo = Some(media::photo(field.bytes().await.map_err(unreadable)?.to_vec())?),
                "audio" => audio = Some(media::audio(field.bytes().await.map_err(unreadable)?.to_vec())?),
                _ => {}
            }
        }
        out.media = photo.into_iter().chain(audio).collect();
        Ok(out)
    }

    fn has(&self, kind: &str) -> bool {
        self.media.iter().any(|m| m.kind == kind)
    }
}

fn unreadable(e: MultipartError) -> AppError {
    AppError::bad(if e.status() == StatusCode::PAYLOAD_TOO_LARGE {
        "Envoi trop lourd."
    } else {
        "Envoi interrompu. Réessayez."
    })
}

/// Texte de la notification : le message écrit, sinon ce que le visiteur a joint.
fn notification_body(message: Option<&str>, photo: bool, audio: bool) -> String {
    match (message, audio, photo) {
        (Some(m), _, _) => format!("« {m} »"),
        (None, true, _) => "Message vocal".into(),
        (None, false, true) => "Photo".into(),
        _ => String::new(),
    }
}

pub async fn ring(
    State(st): State<AppState>,
    ClientIp(ip): ClientIp,
    Path(slug): Path<String>,
    form: Multipart,
) -> AppResult<Json<Value>> {
    let building = PublicBuilding::load(&st, &slug).await?;
    let b = RingForm::read(form).await?;
    let doorbell_id = b.doorbell_id.ok_or(AppError::NotFound)?;
    // Avant l'anti-abus : quelqu'un hors zone ne doit pas pouvoir bloquer la sonnette.
    if let Some(zone) = building.zone() {
        zone.check(b.position)?;
    }
    let row: Option<(Uuid, String, String)> = sqlx::query_as(
        "SELECT user_id, label, unit FROM doorbells
         WHERE building_id = $1 AND id = $2 AND user_id IS NOT NULL",
    )
    .bind(building.id)
    .bind(doorbell_id)
    .fetch_optional(&st.db)
    .await?;
    let (user_id, label, unit) = row.ok_or(AppError::NotFound)?;

    // Anti-abus : un coup toutes les 5 s par sonnette, 15 coups / 5 min par visiteur.
    if !st
        .limiter
        .allow(format!("ring:{doorbell_id}"), 1, Duration::from_secs(5))
    {
        return Err(AppError::bad(
            "Vous venez de sonner. Patientez quelques secondes.",
        ));
    }
    st.limiter
        .check(format!("ring-ip:{ip}"), 15, Duration::from_secs(300))?;

    let message = clean_text(&b.message, MESSAGE_MAX);
    let message = (!message.is_empty()).then_some(message);
    let mut tx = st.db.begin().await?;
    let (ring_id, created_at, token): (i64, DateTime<Utc>, Uuid) = sqlx::query_as(
        "INSERT INTO rings (doorbell_id, message) VALUES ($1, $2) RETURNING id, created_at, visitor_token",
    )
    .bind(doorbell_id)
    .bind(&message)
    .fetch_one(&mut *tx)
    .await?;
    for m in &b.media {
        sqlx::query("INSERT INTO ring_media (ring_id, kind, mime, data) VALUES ($1, $2, $3, $4)")
            .bind(ring_id)
            .bind(m.kind)
            .bind(m.mime)
            .bind(&m.data)
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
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
        format!("On sonne · {}", building.name)
    } else {
        "On sonne à la porte".to_string()
    };
    let payload = json!({
        "kind": "ring",
        "id": ring_id,
        "title": title,
        "body": notification_body(message.as_deref(), b.has("photo"), b.has("audio")),
        "message": message,
        "photo": b.has("photo"),
        "audio": b.has("audio"),
        "building": building.name,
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

/// Réponse vocale du résident, tant que le visiteur ne l'a pas reçue.
pub async fn reply_voice(State(st): State<AppState>, Path(token): Path<Uuid>) -> AppResult<Response> {
    let (mime, data) = st.voices.get(token).ok_or(AppError::NotFound)?;
    Ok(media::response(mime, media::CACHE_NEVER, data))
}

/// Le visiteur a bien reçu la réponse vocale : le serveur l'oublie.
pub async fn forget_voice(State(st): State<AppState>, Path(token): Path<Uuid>) -> Json<Value> {
    st.voices.remove(token);
    Json(json!({ "ok": true }))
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
