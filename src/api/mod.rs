use axum::{
    Router,
    extract::DefaultBodyLimit,
    routing::{get, patch, post},
};

use crate::{AppState, media};

mod account;
mod manager;
pub mod public;

pub fn router() -> Router<AppState> {
    Router::new()
        // ----- App locataire -----
        .route("/auth/signup", post(account::signup))
        .route("/auth/login", post(account::login))
        .route("/auth/logout", post(account::logout))
        .route(
            "/me",
            get(account::me)
                .patch(account::update_me)
                .delete(account::delete_me),
        )
        .route("/me/rings", get(account::rings))
        .route("/me/rings/{id}/reply", post(account::reply_ring))
        .route(
            "/me/rings/{id}/voice",
            post(account::reply_voice).layer(DefaultBodyLimit::max(media::AUDIO_MAX)),
        )
        .route("/me/rings/{id}/{kind}", get(account::ring_media))
        .route("/me/doorbells/{id}/leave", post(account::leave_doorbell))
        .route("/push/subscribe", post(account::subscribe))
        .route("/push/unsubscribe", post(account::unsubscribe))
        .route("/push/test", post(account::test_push))
        .route("/invites/{code}", get(account::invite_info))
        .route("/invites/{code}/accept", post(account::accept_invite))
        // ----- App admin (session distincte) -----
        .nest("/admin", admin_router())
        // ----- Visiteurs -----
        .route("/public/b/{slug}", get(public::building))
        .route("/public/b/{slug}/locate", post(public::locate))
        .route(
            "/public/b/{slug}/ring",
            post(public::ring).layer(DefaultBodyLimit::max(media::UPLOAD_MAX)),
        )
        .route("/public/rings/{token}", get(public::ring_status))
        .route(
            "/public/rings/{token}/voice",
            get(public::reply_voice).delete(public::forget_voice),
        )
}

fn admin_router() -> Router<AppState> {
    Router::new()
        .route("/auth/signup", post(account::admin_signup))
        .route("/auth/login", post(account::admin_login))
        .route("/auth/logout", post(account::admin_logout))
        .route(
            "/me",
            get(account::admin_me)
                .patch(account::admin_update_me)
                .delete(account::admin_delete_me),
        )
        .route("/buildings", get(manager::list).post(manager::create))
        .route(
            "/buildings/{id}",
            get(manager::get).patch(manager::update).delete(manager::delete),
        )
        .route("/buildings/{id}/qr.svg", get(manager::qr))
        .route("/buildings/{id}/doorbells", post(manager::add_doorbell))
        .route(
            "/doorbells/{id}",
            patch(manager::update_doorbell).delete(manager::delete_doorbell),
        )
        .route("/doorbells/{id}/invite", post(manager::renew_invite))
        .route("/doorbells/{id}/unlink", post(manager::unlink))
        .route("/doorbells/{id}/claim", post(manager::claim))
}
