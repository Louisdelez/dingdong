//! Espace gestionnaire : bâtiments, sonnettes, invitations, QR code.

use axum::{
    Json,
    extract::{Path, State},
    http::header,
    response::IntoResponse,
};
use chrono::{DateTime, Utc};
use qrcode::{EcLevel, QrCode, render::svg};
use serde::{Deserialize, Serialize};
use serde_json::{Value, json};
use uuid::Uuid;

use crate::{
    AppState,
    auth::{Admin, User},
    error::{AppError, AppResult},
    geo,
    util::{clean_text, new_invite_code, new_slug},
};

const INVITE_DAYS: i32 = 30;

#[derive(Serialize, sqlx::FromRow)]
struct Building {
    id: Uuid,
    name: String,
    address: String,
    slug: String,
    /// Sonner sur place uniquement (désactivé par défaut).
    geo_enabled: bool,
    latitude: Option<f64>,
    longitude: Option<f64>,
    radius_m: i32,
    created_at: DateTime<Utc>,
}

#[derive(Serialize, sqlx::FromRow)]
struct BuildingSummary {
    id: Uuid,
    name: String,
    address: String,
    slug: String,
    doorbells: i64,
    active: i64,
}

#[derive(Serialize, sqlx::FromRow)]
struct AdminDoorbell {
    id: Uuid,
    label: String,
    unit: String,
    user_id: Option<Uuid>,
    resident_name: Option<String>,
    resident_email: Option<String>,
    devices: i64,
    invite_code: Option<String>,
    invite_expires_at: Option<DateTime<Utc>>,
}

async fn owned_building(st: &AppState, user: &User, id: Uuid) -> AppResult<Building> {
    sqlx::query_as(
        "SELECT id, name, address, slug, geo_enabled, latitude, longitude, radius_m, created_at
         FROM buildings WHERE id = $1 AND owner_id = $2",
    )
    .bind(id)
    .bind(user.id)
    .fetch_optional(&st.db)
    .await?
    .ok_or(AppError::NotFound)
}

/// Vérifie que la sonnette appartient à un bâtiment du gestionnaire.
async fn ensure_doorbell(st: &AppState, user: &User, id: Uuid) -> AppResult<()> {
    let ok: bool = sqlx::query_scalar(
        "SELECT EXISTS (SELECT 1 FROM doorbells d JOIN buildings b ON b.id = d.building_id
                        WHERE d.id = $1 AND b.owner_id = $2)",
    )
    .bind(id)
    .bind(user.id)
    .fetch_one(&st.db)
    .await?;
    if ok { Ok(()) } else { Err(AppError::NotFound) }
}

pub async fn list(State(st): State<AppState>, Admin(user): Admin) -> AppResult<Json<Value>> {
    let buildings: Vec<BuildingSummary> = sqlx::query_as(
        "SELECT b.id, b.name, b.address, b.slug,
                count(d.id) AS doorbells, count(d.user_id) AS active
         FROM buildings b LEFT JOIN doorbells d ON d.building_id = b.id
         WHERE b.owner_id = $1 GROUP BY b.id ORDER BY b.created_at",
    )
    .bind(user.id)
    .fetch_all(&st.db)
    .await?;
    Ok(Json(json!({ "buildings": buildings })))
}

#[derive(Deserialize)]
pub struct CreateBody {
    name: String,
    #[serde(default)]
    address: String,
    /// Le gestionnaire habite lui-même (maison) : une sonnette reliée à son compte est créée.
    #[serde(default)]
    is_my_home: bool,
}

pub async fn create(
    State(st): State<AppState>,
    Admin(user): Admin,
    Json(b): Json<CreateBody>,
) -> AppResult<Json<Value>> {
    let name = clean_text(&b.name, 60);
    if name.is_empty() {
        return Err(AppError::bad("Donnez un nom au bâtiment."));
    }
    let address = clean_text(&b.address, 120);
    let mut tx = st.db.begin().await?;
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO buildings (owner_id, name, address, slug) VALUES ($1, $2, $3, $4) RETURNING id",
    )
    .bind(user.id)
    .bind(&name)
    .bind(&address)
    .bind(new_slug())
    .fetch_one(&mut *tx)
    .await?;
    if b.is_my_home {
        sqlx::query(
            "INSERT INTO doorbells (building_id, label, user_id, linked_at) VALUES ($1, $2, $3, now())",
        )
        .bind(id)
        .bind(user.full_name())
        .bind(user.id)
        .execute(&mut *tx)
        .await?;
    }
    tx.commit().await?;
    Ok(Json(json!({ "id": id })))
}

pub async fn get(
    State(st): State<AppState>,
    Admin(user): Admin,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Value>> {
    let building = owned_building(&st, &user, id).await?;
    let doorbells: Vec<AdminDoorbell> = sqlx::query_as(
        "SELECT d.id, d.label, d.unit, d.user_id,
                CASE WHEN u.id IS NULL THEN NULL ELSE u.first_name || ' ' || u.last_name END AS resident_name,
                u.email AS resident_email,
                (SELECT count(*) FROM push_subscriptions p WHERE p.user_id = d.user_id) AS devices,
                CASE WHEN d.invite_expires_at > now() THEN d.invite_code END AS invite_code,
                CASE WHEN d.invite_expires_at > now() THEN d.invite_expires_at END AS invite_expires_at
         FROM doorbells d LEFT JOIN users u ON u.id = d.user_id
         WHERE d.building_id = $1 ORDER BY d.position, d.created_at",
    )
    .bind(id)
    .fetch_all(&st.db)
    .await?;
    Ok(Json(json!({
        "building": building,
        "doorbells": doorbells,
        "visitor_url": format!("{}/b/{}", st.cfg.public_url, building.slug),
        "join_base_url": format!("{}/join/", st.cfg.public_url),
    })))
}

#[derive(Deserialize)]
pub struct UpdateBody {
    name: Option<String>,
    address: Option<String>,
    location: Option<LocationBody>,
}

/// Zone dans laquelle un visiteur doit se trouver pour sonner.
#[derive(Deserialize)]
pub struct LocationBody {
    enabled: bool,
    latitude: Option<f64>,
    longitude: Option<f64>,
    radius_m: i32,
}

pub async fn update(
    State(st): State<AppState>,
    Admin(user): Admin,
    Path(id): Path<Uuid>,
    Json(b): Json<UpdateBody>,
) -> AppResult<Json<Value>> {
    let mut building = owned_building(&st, &user, id).await?;
    if let Some(name) = b.name {
        let name = clean_text(&name, 60);
        if name.is_empty() {
            return Err(AppError::bad("Donnez un nom au bâtiment."));
        }
        building.name = name;
    }
    if let Some(address) = b.address {
        building.address = clean_text(&address, 120);
    }
    if let Some(l) = b.location {
        let position = l.latitude.zip(l.longitude);
        if position.is_some_and(|(lat, lon)| !geo::valid_coordinates(lat, lon)) {
            return Err(AppError::bad("Position du bâtiment invalide."));
        }
        if l.enabled && position.is_none() {
            return Err(AppError::bad("Indiquez d'abord la position du bâtiment."));
        }
        if !(50..=5000).contains(&l.radius_m) {
            return Err(AppError::bad("Distance invalide."));
        }
        building.geo_enabled = l.enabled;
        building.latitude = position.map(|p| p.0);
        building.longitude = position.map(|p| p.1);
        building.radius_m = l.radius_m;
    }
    sqlx::query(
        "UPDATE buildings SET name = $2, address = $3, geo_enabled = $4, latitude = $5,
                longitude = $6, radius_m = $7 WHERE id = $1",
    )
    .bind(id)
    .bind(&building.name)
    .bind(&building.address)
    .bind(building.geo_enabled)
    .bind(building.latitude)
    .bind(building.longitude)
    .bind(building.radius_m)
    .execute(&st.db)
    .await?;
    Ok(Json(json!({ "building": building })))
}

pub async fn delete(
    State(st): State<AppState>,
    Admin(user): Admin,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Value>> {
    owned_building(&st, &user, id).await?;
    sqlx::query("DELETE FROM buildings WHERE id = $1")
        .bind(id)
        .execute(&st.db)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

/// QR code SVG pointant vers la page visiteur du bâtiment.
pub async fn qr(
    State(st): State<AppState>,
    Admin(user): Admin,
    Path(id): Path<Uuid>,
) -> AppResult<impl IntoResponse> {
    let building = owned_building(&st, &user, id).await?;
    let url = format!("{}/b/{}", st.cfg.public_url, building.slug);
    let code = QrCode::with_error_correction_level(url.as_bytes(), EcLevel::Q)
        .map_err(|e| AppError::Internal(anyhow::anyhow!("qr : {e}")))?;
    let image = code
        .render::<svg::Color>()
        .min_dimensions(400, 400)
        .quiet_zone(false)
        .dark_color(svg::Color("#111111"))
        .light_color(svg::Color("#ffffff"))
        .build();
    Ok(([(header::CONTENT_TYPE, "image/svg+xml")], image))
}

// ---------- Sonnettes ----------

#[derive(Deserialize)]
pub struct DoorbellBody {
    label: Option<String>,
    unit: Option<String>,
}

pub async fn add_doorbell(
    State(st): State<AppState>,
    Admin(user): Admin,
    Path(building_id): Path<Uuid>,
    Json(b): Json<DoorbellBody>,
) -> AppResult<Json<Value>> {
    owned_building(&st, &user, building_id).await?;
    let label = clean_text(b.label.as_deref().unwrap_or(""), 60);
    let unit = clean_text(b.unit.as_deref().unwrap_or(""), 40);
    let count: i64 = sqlx::query_scalar("SELECT count(*) FROM doorbells WHERE building_id = $1")
        .bind(building_id)
        .fetch_one(&st.db)
        .await?;
    if count >= 500 {
        return Err(AppError::bad("Nombre maximal de sonnettes atteint."));
    }
    let id: Uuid = sqlx::query_scalar(
        "INSERT INTO doorbells (building_id, label, unit, position, invite_code, invite_expires_at)
         VALUES ($1, $2, $3, $4, $5, now() + make_interval(days => $6)) RETURNING id",
    )
    .bind(building_id)
    .bind(&label)
    .bind(&unit)
    .bind(count as i32)
    .bind(new_invite_code())
    .bind(INVITE_DAYS)
    .fetch_one(&st.db)
    .await?;
    Ok(Json(json!({ "id": id })))
}

pub async fn update_doorbell(
    State(st): State<AppState>,
    Admin(user): Admin,
    Path(id): Path<Uuid>,
    Json(b): Json<DoorbellBody>,
) -> AppResult<Json<Value>> {
    ensure_doorbell(&st, &user, id).await?;
    if let Some(label) = b.label {
        sqlx::query("UPDATE doorbells SET label = $2 WHERE id = $1")
            .bind(id)
            .bind(clean_text(&label, 60))
            .execute(&st.db)
            .await?;
    }
    if let Some(unit) = b.unit {
        sqlx::query("UPDATE doorbells SET unit = $2 WHERE id = $1")
            .bind(id)
            .bind(clean_text(&unit, 40))
            .execute(&st.db)
            .await?;
    }
    Ok(Json(json!({ "ok": true })))
}

pub async fn delete_doorbell(
    State(st): State<AppState>,
    Admin(user): Admin,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Value>> {
    ensure_doorbell(&st, &user, id).await?;
    sqlx::query("DELETE FROM doorbells WHERE id = $1")
        .bind(id)
        .execute(&st.db)
        .await?;
    Ok(Json(json!({ "ok": true })))
}

/// Nouveau code d'invitation (l'ancien devient invalide).
pub async fn renew_invite(
    State(st): State<AppState>,
    Admin(user): Admin,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Value>> {
    ensure_doorbell(&st, &user, id).await?;
    let code = new_invite_code();
    sqlx::query(
        "UPDATE doorbells SET invite_code = $2, invite_expires_at = now() + make_interval(days => $3) WHERE id = $1",
    )
    .bind(id)
    .bind(&code)
    .bind(INVITE_DAYS)
    .execute(&st.db)
    .await?;
    Ok(Json(json!({ "invite_code": code })))
}

/// Retire le résident de la sonnette et prépare une nouvelle invitation.
pub async fn unlink(
    State(st): State<AppState>,
    Admin(user): Admin,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Value>> {
    ensure_doorbell(&st, &user, id).await?;
    sqlx::query(
        "UPDATE doorbells SET user_id = NULL, linked_at = NULL, invite_code = $2,
                invite_expires_at = now() + make_interval(days => $3) WHERE id = $1",
    )
    .bind(id)
    .bind(new_invite_code())
    .bind(INVITE_DAYS)
    .execute(&st.db)
    .await?;
    Ok(Json(json!({ "ok": true })))
}

/// Le gestionnaire relie la sonnette à son propre compte.
pub async fn claim(
    State(st): State<AppState>,
    Admin(user): Admin,
    Path(id): Path<Uuid>,
) -> AppResult<Json<Value>> {
    ensure_doorbell(&st, &user, id).await?;
    sqlx::query(
        "UPDATE doorbells SET user_id = $2, label = $3, linked_at = now(),
                invite_code = NULL, invite_expires_at = NULL WHERE id = $1",
    )
    .bind(id)
    .bind(user.id)
    .bind(user.full_name())
    .execute(&st.db)
    .await?;
    Ok(Json(json!({ "ok": true })))
}
