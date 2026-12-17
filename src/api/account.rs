//! Compte, session, notifications et sonnettes du résident.

use std::time::Duration;

use axum::{
    Json,
    extract::{Path, Query, State},
    http::{HeaderMap, header},
    response::{IntoResponse, Response},
};
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{
    AppState,
    auth::{self, Auth},
    error::{AppError, AppResult},
    push,
    util::{ClientIp, clean_text, normalize_invite_code},
};

pub const SOUNDS: &[&str] = &["classique", "carillon", "cloche", "douce", "vintage"];

fn valid_email(email: &str) -> bool {
    let Some((local, domain)) = email.split_once('@') else {
        return false;
    };
    !local.is_empty()
        && domain.contains('.')
        && !domain.starts_with('.')
        && email.len() <= 254
        && !email.contains(char::is_whitespace)
}

fn with_cookie(cookie: String, body: Value) -> Response {
    ([(header::SET_COOKIE, cookie)], Json(body)).into_response()
}

#[derive(Deserialize)]
pub struct SignupBody {
    email: String,
    password: String,
    first_name: String,
    last_name: String,
    #[serde(default)]
    is_manager: bool,
}

pub async fn signup(
    State(st): State<AppState>,
    ClientIp(ip): ClientIp,
    Json(b): Json<SignupBody>,
) -> AppResult<Response> {
    st.limiter
        .check(format!("signup:{ip}"), 10, Duration::from_secs(3600))?;
    let email = b.email.trim().to_lowercase();
    if !valid_email(&email) {
        return Err(AppError::bad("Adresse e-mail invalide."));
    }
    let first_name = clean_text(&b.first_name, 40);
    let last_name = clean_text(&b.last_name, 40);
    if first_name.is_empty() || last_name.is_empty() {
        return Err(AppError::bad("Prénom et nom sont requis."));
    }
    if b.password.chars().count() < 8 {
        return Err(AppError::bad(
            "Le mot de passe doit contenir au moins 8 caractères.",
        ));
    }
    if b.password.len() > 256 {
        return Err(AppError::bad("Mot de passe trop long."));
    }
    let hash = auth::hash_password(b.password).await?;
    let id: Option<Uuid> = sqlx::query_scalar(
        "INSERT INTO users (email, password_hash, first_name, last_name, is_manager)
         VALUES ($1, $2, $3, $4, $5) ON CONFLICT (email) DO NOTHING RETURNING id",
    )
    .bind(&email)
    .bind(&hash)
    .bind(&first_name)
    .bind(&last_name)
    .bind(b.is_manager)
    .fetch_optional(&st.db)
    .await?;
    let id = id.ok_or_else(|| AppError::Conflict("Un compte existe déjà avec cette adresse.".into()))?;
    let cookie = auth::create_session(&st.db, id, st.cfg.secure_cookies).await?;
    Ok(with_cookie(cookie, json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct LoginBody {
    email: String,
    password: String,
}

pub async fn login(
    State(st): State<AppState>,
    ClientIp(ip): ClientIp,
    Json(b): Json<LoginBody>,
) -> AppResult<Response> {
    let email = b.email.trim().to_lowercase();
    st.limiter
        .check(format!("login-ip:{ip}"), 30, Duration::from_secs(600))?;
    st.limiter
        .check(format!("login:{email}"), 10, Duration::from_secs(600))?;
    let row: Option<(Uuid, String)> = sqlx::query_as("SELECT id, password_hash FROM users WHERE email = $1")
        .bind(&email)
        .fetch_optional(&st.db)
        .await?;
    let wrong = || AppError::bad("E-mail ou mot de passe incorrect.");
    let (id, hash) = row.ok_or_else(wrong)?;
    if !auth::verify_password(b.password, hash).await {
        return Err(wrong());
    }
    let cookie = auth::create_session(&st.db, id, st.cfg.secure_cookies).await?;
    Ok(with_cookie(cookie, json!({ "ok": true })))
}

pub async fn logout(State(st): State<AppState>, headers: HeaderMap) -> AppResult<Response> {
    if let Some(token) = auth::session_token(&headers) {
        auth::delete_session(&st.db, &token).await?;
    }
    Ok(with_cookie(
        auth::session_cookie("", 0, st.cfg.secure_cookies),
        json!({ "ok": true }),
    ))
}

#[derive(Serialize, sqlx::FromRow)]
struct MyDoorbell {
    id: Uuid,
    label: String,
    unit: String,
    building_name: String,
    building_address: String,
    slug: String,
}

pub async fn me(State(st): State<AppState>, Auth(user): Auth) -> AppResult<Json<Value>> {
    let doorbells: Vec<MyDoorbell> = sqlx::query_as(
        "SELECT d.id, d.label, d.unit, b.name AS building_name, b.address AS building_address, b.slug
         FROM doorbells d JOIN buildings b ON b.id = d.building_id
         WHERE d.user_id = $1 ORDER BY b.name, d.label",
    )
    .bind(user.id)
    .fetch_all(&st.db)
    .await?;
    let devices: i64 = sqlx::query_scalar("SELECT count(*) FROM push_subscriptions WHERE user_id = $1")
        .bind(user.id)
        .fetch_one(&st.db)
        .await?;
    Ok(Json(json!({
        "user": user,
        "doorbells": doorbells,
        "devices": devices,
        "vapid_public_key": st.pusher.public_key(),
        "public_url": st.cfg.public_url,
    })))
}

#[derive(Deserialize)]
pub struct UpdateMeBody {
    first_name: Option<String>,
    last_name: Option<String>,
    sound: Option<String>,
    is_manager: Option<bool>,
}

pub async fn update_me(
    State(st): State<AppState>,
    Auth(mut user): Auth,
    Json(b): Json<UpdateMeBody>,
) -> AppResult<Json<Value>> {
    let mut renamed = false;
    if let Some(v) = b.first_name {
        let v = clean_text(&v, 40);
        if v.is_empty() {
            return Err(AppError::bad("Le prénom est requis."));
        }
        renamed |= v != user.first_name;
        user.first_name = v;
    }
    if let Some(v) = b.last_name {
        let v = clean_text(&v, 40);
        if v.is_empty() {
            return Err(AppError::bad("Le nom est requis."));
        }
        renamed |= v != user.last_name;
        user.last_name = v;
    }
    if let Some(v) = b.sound {
        if !SOUNDS.contains(&v.as_str()) {
            return Err(AppError::bad("Sonnerie inconnue."));
        }
        user.sound = v;
    }
    if let Some(v) = b.is_manager {
        user.is_manager = v;
    }
    let mut tx = st.db.begin().await?;
    sqlx::query(
        "UPDATE users SET first_name = $2, last_name = $3, sound = $4, is_manager = $5 WHERE id = $1",
    )
    .bind(user.id)
    .bind(&user.first_name)
    .bind(&user.last_name)
    .bind(&user.sound)
    .bind(user.is_manager)
    .execute(&mut *tx)
    .await?;
    if renamed {
        // Le nom affiché aux visiteurs suit le nom du résident.
        sqlx::query("UPDATE doorbells SET label = $2 WHERE user_id = $1")
            .bind(user.id)
            .bind(user.full_name())
            .execute(&mut *tx)
            .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "user": user })))
}

#[derive(Deserialize)]
pub struct DeleteMeBody {
    password: String,
}

pub async fn delete_me(
    State(st): State<AppState>,
    Auth(user): Auth,
    Json(b): Json<DeleteMeBody>,
) -> AppResult<Response> {
    let hash: String = sqlx::query_scalar("SELECT password_hash FROM users WHERE id = $1")
        .bind(user.id)
        .fetch_one(&st.db)
        .await?;
    if !auth::verify_password(b.password, hash).await {
        return Err(AppError::bad("Mot de passe incorrect."));
    }
    sqlx::query("DELETE FROM users WHERE id = $1")
        .bind(user.id)
        .execute(&st.db)
        .await?;
    Ok(with_cookie(
        auth::session_cookie("", 0, st.cfg.secure_cookies),
        json!({ "ok": true }),
    ))
}

#[derive(Serialize, sqlx::FromRow)]
struct RingItem {
    id: i64,
    message: Option<String>,
    created_at: DateTime<Utc>,
    label: String,
    unit: String,
    building_name: String,
    reply_kind: Option<String>,
    reply_message: Option<String>,
    replied_at: Option<DateTime<Utc>>,
}

#[derive(Deserialize)]
pub struct RingsQuery {
    /// Pagination : renvoie les coups de sonnette plus anciens que cet identifiant.
    before: Option<i64>,
    limit: Option<i64>,
}

/// Historique complet des coups de sonnette du résident, du plus récent au plus ancien.
pub async fn rings(
    State(st): State<AppState>,
    Auth(user): Auth,
    Query(q): Query<RingsQuery>,
) -> AppResult<Json<Value>> {
    let limit = q.limit.unwrap_or(30).clamp(1, 100);
    let mut rings: Vec<RingItem> = sqlx::query_as(
        "SELECT r.id, r.message, r.created_at, d.label, d.unit, b.name AS building_name,
                r.reply_kind, r.reply_message, r.replied_at
         FROM rings r
         JOIN doorbells d ON d.id = r.doorbell_id
         JOIN buildings b ON b.id = d.building_id
         WHERE d.user_id = $1 AND r.created_at >= d.linked_at AND ($2::BIGINT IS NULL OR r.id < $2)
         ORDER BY r.id DESC LIMIT $3",
    )
    .bind(user.id)
    .bind(q.before)
    .bind(limit + 1)
    .fetch_all(&st.db)
    .await?;
    let has_more = rings.len() as i64 > limit;
    rings.truncate(limit as usize);
    Ok(Json(
        json!({ "rings": rings, "has_more": has_more, "reply_window_minutes": REPLY_WINDOW_MINUTES }),
    ))
}

/// Délai pendant lequel le résident peut répondre à un coup de sonnette.
pub const REPLY_WINDOW_MINUTES: i32 = 15;

#[derive(Deserialize)]
pub struct ReplyBody {
    /// `arriving` (J'arrive), `absent` (Je ne suis pas là) ou `message` (texte personnalisé).
    kind: String,
    #[serde(default)]
    message: String,
}

/// Réponse au visiteur. Une nouvelle réponse remplace la précédente.
pub async fn reply_ring(
    State(st): State<AppState>,
    Auth(user): Auth,
    Path(id): Path<i64>,
    Json(b): Json<ReplyBody>,
) -> AppResult<Json<Value>> {
    let message = match b.kind.as_str() {
        "arriving" | "absent" => None,
        "message" => {
            let m = clean_text(&b.message, crate::api::public::MESSAGE_MAX);
            if m.is_empty() {
                return Err(AppError::bad("Écrivez un message avant de l'envoyer."));
            }
            Some(m)
        }
        _ => return Err(AppError::bad("Réponse inconnue.")),
    };
    let done: Option<i64> = sqlx::query_scalar(
        "UPDATE rings r SET reply_kind = $3, reply_message = $4, replied_at = now()
         FROM doorbells d
         WHERE r.id = $1 AND d.id = r.doorbell_id AND d.user_id = $2 AND r.created_at >= d.linked_at
           AND r.created_at > now() - make_interval(mins => $5)
         RETURNING r.id",
    )
    .bind(id)
    .bind(user.id)
    .bind(&b.kind)
    .bind(&message)
    .bind(REPLY_WINDOW_MINUTES)
    .fetch_optional(&st.db)
    .await?;
    if done.is_none() {
        return Err(AppError::bad(
            "Il est trop tard pour répondre à ce coup de sonnette.",
        ));
    }
    Ok(Json(json!({ "ok": true })))
}

pub async fn leave_doorbell(
    State(st): State<AppState>,
    Auth(user): Auth,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Value>> {
    let done =
        sqlx::query("UPDATE doorbells SET user_id = NULL, linked_at = NULL WHERE id = $1 AND user_id = $2")
            .bind(id)
            .bind(user.id)
            .execute(&st.db)
            .await?;
    if done.rows_affected() == 0 {
        return Err(AppError::NotFound);
    }
    Ok(Json(json!({ "ok": true })))
}

// ---------- Notifications ----------

#[derive(Deserialize)]
pub struct SubscriptionKeys {
    p256dh: String,
    auth: String,
}

#[derive(Deserialize)]
pub struct SubscribeBody {
    endpoint: String,
    keys: SubscriptionKeys,
}

pub async fn subscribe(
    State(st): State<AppState>,
    Auth(user): Auth,
    Json(b): Json<SubscribeBody>,
) -> AppResult<Json<Value>> {
    if !b.endpoint.starts_with("https://") || b.endpoint.len() > 2048 {
        return Err(AppError::bad("Abonnement invalide."));
    }
    if b.keys.p256dh.len() > 200 || b.keys.auth.len() > 100 {
        return Err(AppError::bad("Abonnement invalide."));
    }
    sqlx::query(
        "INSERT INTO push_subscriptions (user_id, endpoint, p256dh, auth) VALUES ($1, $2, $3, $4)
         ON CONFLICT (endpoint) DO UPDATE SET user_id = EXCLUDED.user_id, p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth",
    )
    .bind(user.id)
    .bind(&b.endpoint)
    .bind(&b.keys.p256dh)
    .bind(&b.keys.auth)
    .execute(&st.db)
    .await?;
    Ok(Json(json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct UnsubscribeBody {
    endpoint: String,
}

pub async fn unsubscribe(
    State(st): State<AppState>,
    Auth(user): Auth,
    Json(b): Json<UnsubscribeBody>,
) -> AppResult<Json<Value>> {
    sqlx::query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_id = $2")
        .bind(&b.endpoint)
        .bind(user.id)
        .execute(&st.db)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

pub async fn test_push(State(st): State<AppState>, Auth(user): Auth) -> AppResult<Json<Value>> {
    st.limiter
        .check(format!("test:{}", user.id), 5, Duration::from_secs(60))?;
    let payload = json!({
        "kind": "test",
        "title": "Ding Dong !",
        "body": "Les notifications fonctionnent. Vous serez prévenu dès qu'on sonne.",
        "sound": user.sound,
    });
    let delivered = push::notify_user(&st.db, &st.pusher, user.id, &payload, 60).await?;
    if delivered == 0 {
        return Err(AppError::bad(
            "Aucun appareil n'a pu être joint. Réactivez les notifications.",
        ));
    }
    Ok(Json(json!({ "delivered": delivered })))
}

// ---------- Invitations ----------

#[derive(Serialize, sqlx::FromRow)]
struct InviteInfo {
    building_name: String,
    building_address: String,
    unit: String,
}

pub async fn invite_info(
    State(st): State<AppState>,
    ClientIp(ip): ClientIp,
    Path(code): Path<String>,
) -> AppResult<Json<Value>> {
    st.limiter
        .check(format!("invite:{ip}"), 30, Duration::from_secs(600))?;
    let info: InviteInfo = sqlx::query_as(
        "SELECT b.name AS building_name, b.address AS building_address, d.unit
         FROM doorbells d JOIN buildings b ON b.id = d.building_id
         WHERE d.invite_code = $1 AND d.invite_expires_at > now()",
    )
    .bind(normalize_invite_code(&code))
    .fetch_optional(&st.db)
    .await?
    .ok_or_else(|| AppError::bad("Ce code d'invitation est invalide ou a expiré."))?;
    Ok(Json(json!({ "invite": info })))
}

pub async fn accept_invite(
    State(st): State<AppState>,
    Auth(user): Auth,
    ClientIp(ip): ClientIp,
    Path(code): Path<String>,
) -> AppResult<Json<Value>> {
    st.limiter
        .check(format!("invite:{ip}"), 30, Duration::from_secs(600))?;
    let row: Option<(Uuid, String)> = sqlx::query_as(
        "UPDATE doorbells d SET user_id = $1, label = $2, linked_at = now(),
                invite_code = NULL, invite_expires_at = NULL
         FROM buildings b
         WHERE b.id = d.building_id AND d.invite_code = $3 AND d.invite_expires_at > now()
         RETURNING d.id, b.name",
    )
    .bind(user.id)
    .bind(user.full_name())
    .bind(normalize_invite_code(&code))
    .fetch_optional(&st.db)
    .await?;
    let (id, building_name) =
        row.ok_or_else(|| AppError::bad("Ce code d'invitation est invalide ou a expiré."))?;
    Ok(Json(json!({ "doorbell_id": id, "building_name": building_name })))
}
