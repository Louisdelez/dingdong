//! Compte, session, notifications et sonnettes du résident.

use std::time::Duration;

use axum::{
    Json,
    body::Bytes,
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
    auth::{self, Admin, AppKind, Auth, User},
    error::{AppError, AppResult},
    media, push,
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
}

/// Inscription depuis l'app locataire ou l'app admin (un compte admin est gestionnaire).
async fn do_signup(st: &AppState, ip: &str, b: SignupBody, kind: AppKind) -> AppResult<Response> {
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
    .bind(kind == AppKind::Admin)
    .fetch_optional(&st.db)
    .await?;
    let id = id.ok_or_else(|| AppError::Conflict("Un compte existe déjà avec cette adresse.".into()))?;
    let cookie = auth::create_session(&st.db, id, kind, st.cfg.secure_cookies).await?;
    Ok(with_cookie(cookie, json!({ "ok": true })))
}

#[derive(Deserialize)]
pub struct LoginBody {
    email: String,
    password: String,
}

async fn do_login(st: &AppState, ip: &str, b: LoginBody, kind: AppKind) -> AppResult<Response> {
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
    if kind == AppKind::Admin {
        // Se connecter à l'app admin ouvre l'espace gestionnaire de ce compte.
        sqlx::query("UPDATE users SET is_manager = TRUE WHERE id = $1 AND NOT is_manager")
            .bind(id)
            .execute(&st.db)
            .await?;
    }
    let cookie = auth::create_session(&st.db, id, kind, st.cfg.secure_cookies).await?;
    Ok(with_cookie(cookie, json!({ "ok": true })))
}

async fn do_logout(st: &AppState, headers: &HeaderMap, kind: AppKind) -> AppResult<Response> {
    if let Some(token) = auth::session_token(headers, kind) {
        auth::delete_session(&st.db, &token).await?;
    }
    Ok(with_cookie(
        auth::session_cookie(kind, "", 0, st.cfg.secure_cookies),
        json!({ "ok": true }),
    ))
}

pub async fn signup(
    State(st): State<AppState>,
    ClientIp(ip): ClientIp,
    Json(b): Json<SignupBody>,
) -> AppResult<Response> {
    do_signup(&st, &ip, b, AppKind::Resident).await
}

pub async fn login(
    State(st): State<AppState>,
    ClientIp(ip): ClientIp,
    Json(b): Json<LoginBody>,
) -> AppResult<Response> {
    do_login(&st, &ip, b, AppKind::Resident).await
}

pub async fn logout(State(st): State<AppState>, headers: HeaderMap) -> AppResult<Response> {
    do_logout(&st, &headers, AppKind::Resident).await
}

pub async fn admin_signup(
    State(st): State<AppState>,
    ClientIp(ip): ClientIp,
    Json(b): Json<SignupBody>,
) -> AppResult<Response> {
    do_signup(&st, &ip, b, AppKind::Admin).await
}

pub async fn admin_login(
    State(st): State<AppState>,
    ClientIp(ip): ClientIp,
    Json(b): Json<LoginBody>,
) -> AppResult<Response> {
    do_login(&st, &ip, b, AppKind::Admin).await
}

pub async fn admin_logout(State(st): State<AppState>, headers: HeaderMap) -> AppResult<Response> {
    do_logout(&st, &headers, AppKind::Admin).await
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
}

async fn update_profile(st: &AppState, mut user: User, b: UpdateMeBody) -> AppResult<User> {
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
    let mut tx = st.db.begin().await?;
    sqlx::query("UPDATE users SET first_name = $2, last_name = $3, sound = $4 WHERE id = $1")
        .bind(user.id)
        .bind(&user.first_name)
        .bind(&user.last_name)
        .bind(&user.sound)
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
    Ok(user)
}

pub async fn update_me(
    State(st): State<AppState>,
    Auth(user): Auth,
    Json(b): Json<UpdateMeBody>,
) -> AppResult<Json<Value>> {
    let user = update_profile(&st, user, b).await?;
    Ok(Json(json!({ "user": user })))
}

#[derive(Deserialize)]
pub struct DeleteMeBody {
    password: String,
}

/// Supprime le compte (commun aux deux apps) et tout ce qui en dépend.
async fn delete_account(st: &AppState, user: &User, b: DeleteMeBody, kind: AppKind) -> AppResult<Response> {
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
        auth::session_cookie(kind, "", 0, st.cfg.secure_cookies),
        json!({ "ok": true }),
    ))
}

pub async fn delete_me(
    State(st): State<AppState>,
    Auth(user): Auth,
    Json(b): Json<DeleteMeBody>,
) -> AppResult<Response> {
    delete_account(&st, &user, b, AppKind::Resident).await
}

// ---------- Profil dans l'app admin ----------

pub async fn admin_me(State(st): State<AppState>, Admin(user): Admin) -> AppResult<Json<Value>> {
    let resident_doorbells: i64 = sqlx::query_scalar("SELECT count(*) FROM doorbells WHERE user_id = $1")
        .bind(user.id)
        .fetch_one(&st.db)
        .await?;
    Ok(Json(json!({
        "user": user,
        "resident_doorbells": resident_doorbells,
        "public_url": st.cfg.public_url,
    })))
}

pub async fn admin_update_me(
    State(st): State<AppState>,
    Admin(user): Admin,
    Json(b): Json<UpdateMeBody>,
) -> AppResult<Json<Value>> {
    let user = update_profile(&st, user, b).await?;
    Ok(Json(json!({ "user": user })))
}

pub async fn admin_delete_me(
    State(st): State<AppState>,
    Admin(user): Admin,
    Json(b): Json<DeleteMeBody>,
) -> AppResult<Response> {
    delete_account(&st, &user, b, AppKind::Admin).await
}

#[derive(Serialize, sqlx::FromRow)]
struct RingItem {
    id: i64,
    message: Option<String>,
    created_at: DateTime<Utc>,
    label: String,
    unit: String,
    building_name: String,
    photo: bool,
    audio: bool,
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
                EXISTS (SELECT 1 FROM ring_media m WHERE m.ring_id = r.id AND m.kind = 'photo'
                        AND m.created_at > now() - make_interval(days => $4)) AS photo,
                EXISTS (SELECT 1 FROM ring_media m WHERE m.ring_id = r.id AND m.kind = 'audio'
                        AND m.created_at > now() - make_interval(days => $4)) AS audio,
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
    .bind(media::KEEP_DAYS)
    .fetch_all(&st.db)
    .await?;
    let has_more = rings.len() as i64 > limit;
    rings.truncate(limit as usize);
    Ok(Json(
        json!({ "rings": rings, "has_more": has_more, "reply_window_minutes": REPLY_WINDOW_MINUTES }),
    ))
}

/// Photo ou message vocal d'un coup de sonnette (`kind` : `photo` ou `audio`), pour son destinataire.
pub async fn ring_media(
    State(st): State<AppState>,
    Auth(user): Auth,
    Path((id, kind)): Path<(i64, String)>,
) -> AppResult<Response> {
    let (mime, data): (String, Vec<u8>) = sqlx::query_as(
        "SELECT m.mime, m.data FROM ring_media m
         JOIN rings r ON r.id = m.ring_id
         JOIN doorbells d ON d.id = r.doorbell_id
         WHERE m.ring_id = $1 AND m.kind = $2 AND d.user_id = $3 AND r.created_at >= d.linked_at
           AND m.created_at > now() - make_interval(days => $4)",
    )
    .bind(id)
    .bind(&kind)
    .bind(user.id)
    .bind(media::KEEP_DAYS)
    .fetch_optional(&st.db)
    .await?
    .ok_or(AppError::NotFound)?;
    Ok(media::response(&mime, media::CACHE_PRIVATE, data))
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
    let token = save_reply(&st, &user, id, &b.kind, message.as_deref()).await?;
    // Une réponse vocale précédente n'a plus lieu d'être.
    st.voices.remove(token);
    Ok(Json(json!({ "ok": true })))
}

/// Réponse vocale : transmise au visiteur si sa page est restée ouverte, jamais enregistrée.
pub async fn reply_voice(
    State(st): State<AppState>,
    Auth(user): Auth,
    Path(id): Path<i64>,
    body: Bytes,
) -> AppResult<Json<Value>> {
    st.limiter
        .check(format!("voice:{}", user.id), 20, Duration::from_secs(300))?;
    let voice = media::audio(body.to_vec())?;
    let token = ring_token(&st, &user, id).await?;
    // Le son d'abord : le visiteur ne doit pas apprendre la réponse avant de pouvoir l'écouter.
    st.voices.put(token, voice);
    if let Err(e) = save_reply(&st, &user, id, "voice", None).await {
        st.voices.remove(token);
        return Err(e);
    }
    Ok(Json(json!({ "ok": true })))
}

fn too_late() -> AppError {
    AppError::bad("Il est trop tard pour répondre à ce coup de sonnette.")
}

/// Jeton du visiteur, si le résident peut encore lui répondre.
async fn ring_token(st: &AppState, user: &User, id: i64) -> AppResult<Uuid> {
    sqlx::query_scalar(
        "SELECT r.visitor_token FROM rings r JOIN doorbells d ON d.id = r.doorbell_id
         WHERE r.id = $1 AND d.user_id = $2 AND r.created_at >= d.linked_at
           AND r.created_at > now() - make_interval(mins => $3)",
    )
    .bind(id)
    .bind(user.id)
    .bind(REPLY_WINDOW_MINUTES)
    .fetch_optional(&st.db)
    .await?
    .ok_or_else(too_late)
}

async fn save_reply(
    st: &AppState,
    user: &User,
    id: i64,
    kind: &str,
    message: Option<&str>,
) -> AppResult<Uuid> {
    sqlx::query_scalar(
        "UPDATE rings r SET reply_kind = $3, reply_message = $4, replied_at = now()
         FROM doorbells d
         WHERE r.id = $1 AND d.id = r.doorbell_id AND d.user_id = $2 AND r.created_at >= d.linked_at
           AND r.created_at > now() - make_interval(mins => $5)
         RETURNING r.visitor_token",
    )
    .bind(id)
    .bind(user.id)
    .bind(kind)
    .bind(message)
    .bind(REPLY_WINDOW_MINUTES)
    .fetch_optional(&st.db)
    .await?
    .ok_or_else(too_late)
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
        "body": "Les notifications fonctionnent.",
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
