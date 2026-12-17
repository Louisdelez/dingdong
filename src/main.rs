//! DingDong — sonnette connectée par QR code et notifications Web Push.

use std::{net::SocketAddr, sync::Arc, time::Duration};

use anyhow::Context;
use axum::{
    Router,
    extract::State,
    http::StatusCode,
    http::{HeaderValue, header},
    response::Redirect,
    routing::{get, get_service},
};
use sqlx::{PgPool, postgres::PgPoolOptions};
use tower_http::{
    limit::RequestBodyLimitLayer,
    services::{ServeDir, ServeFile},
    set_header::SetResponseHeaderLayer,
    trace::TraceLayer,
};

mod api;
mod auth;
mod config;
mod error;
mod push;
mod util;

#[derive(Clone)]
pub struct AppState {
    pub db: PgPool,
    pub cfg: Arc<config::Config>,
    pub pusher: Arc<push::Pusher>,
    pub limiter: Arc<util::RateLimiter>,
}

const CSP: &str = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; \
                   img-src 'self' data: blob:; connect-src 'self'; media-src 'self' data: blob:; \
                   object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'";

/// `GET /healthz` : 200 « ok » si PostgreSQL répond, sinon 503.
async fn healthz(State(state): State<AppState>) -> (StatusCode, &'static str) {
    match sqlx::query("SELECT 1").execute(&state.db).await {
        Ok(_) => (StatusCode::OK, "ok"),
        Err(_) => (StatusCode::SERVICE_UNAVAILABLE, "base indisponible"),
    }
}

#[tokio::main]
async fn main() -> anyhow::Result<()> {
    let _ = dotenvy::dotenv();
    tracing_subscriber::fmt()
        .with_env_filter(
            tracing_subscriber::EnvFilter::try_from_default_env()
                .unwrap_or_else(|_| "dingdong=info,tower_http=warn".into()),
        )
        .init();

    let cfg = config::Config::from_env()?;
    let db = PgPoolOptions::new()
        .max_connections(10)
        .acquire_timeout(Duration::from_secs(10))
        .connect(&cfg.database_url)
        .await
        .context("connexion à PostgreSQL impossible")?;
    sqlx::migrate!().run(&db).await.context("migrations")?;
    let pusher = push::Pusher::load(&db, &cfg).await?;

    spawn_cleanup(db.clone());

    let state = AppState {
        db,
        pusher: Arc::new(pusher),
        limiter: Arc::new(util::RateLimiter::default()),
        cfg: Arc::new(cfg.clone()),
    };

    let dir = cfg.static_dir.clone();
    let page = |file: &str| get_service(ServeFile::new(dir.join(file)));
    let app = Router::new()
        .nest("/api", api::router())
        // Santé (surveillance) : l'app répond et la base aussi
        .route("/healthz", get(healthz))
        // Site vitrine : deux choix (Résident, Gestionnaire)
        .route("/", page("home.html"))
        // App DingDong, résident (PWA) : /app/
        .route("/app", get(|| async { Redirect::permanent("/app/") }))
        .route("/app/", page("app.html"))
        .route("/app/telecharger", page("install-app.html"))
        .route("/join/{code}", page("app.html"))
        // DingDong Admin, gestion (PWA distincte) : /admin/
        .route("/admin", get(|| async { Redirect::permanent("/admin/") }))
        .route("/admin/", page("admin.html"))
        .route("/admin/telecharger", page("install-admin.html"))
        .route("/admin/print/{id}", page("print.html"))
        // Page visiteur (QR code)
        .route("/b/{slug}", page("ring.html"))
        .fallback_service(ServeDir::new(&dir))
        .layer(RequestBodyLimitLayer::new(64 * 1024))
        .layer(SetResponseHeaderLayer::overriding(
            header::CACHE_CONTROL,
            HeaderValue::from_static("no-cache"),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            header::X_CONTENT_TYPE_OPTIONS,
            HeaderValue::from_static("nosniff"),
        ))
        .layer(SetResponseHeaderLayer::overriding(
            header::REFERRER_POLICY,
            HeaderValue::from_static("same-origin"),
        ))
        .layer(SetResponseHeaderLayer::if_not_present(
            header::CONTENT_SECURITY_POLICY,
            HeaderValue::from_static(CSP),
        ))
        .layer(TraceLayer::new_for_http())
        .with_state(state);

    let listener = tokio::net::TcpListener::bind(cfg.bind).await?;
    tracing::info!("DingDong écoute sur {} ({})", cfg.bind, cfg.public_url);
    axum::serve(listener, app.into_make_service_with_connect_info::<SocketAddr>())
        .with_graceful_shutdown(async {
            let _ = tokio::signal::ctrl_c().await;
        })
        .await?;
    Ok(())
}

/// Ménage horaire : sessions expirées. L'historique des sonneries est conservé.
fn spawn_cleanup(db: PgPool) {
    tokio::spawn(async move {
        let mut tick = tokio::time::interval(Duration::from_secs(3600));
        loop {
            tick.tick().await;
            let result = sqlx::query("DELETE FROM sessions WHERE expires_at < now()")
                .execute(&db)
                .await;
            if let Err(e) = result {
                tracing::warn!("ménage : {e}");
            }
        }
    });
}
