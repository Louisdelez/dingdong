use axum::{
    Router,
    routing::{get, post},
};

use crate::AppState;

mod account;
mod manager;
pub mod public;

pub fn router() -> Router<AppState> {
    Router::new()
        // Compte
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
        .route("/me/doorbells/{id}/leave", post(account::leave_doorbell))
        // Notifications
        .route("/push/subscribe", post(account::subscribe))
        .route("/push/unsubscribe", post(account::unsubscribe))
        .route("/push/test", post(account::test_push))
        // Invitations
        .route("/invites/{code}", get(account::invite_info))
        .route("/invites/{code}/accept", post(account::accept_invite))
        // Gestionnaire
        .route("/buildings", get(manager::list).post(manager::create))
        .route(
            "/buildings/{id}",
            get(manager::get).patch(manager::update).delete(manager::delete),
        )
        .route("/buildings/{id}/qr.svg", get(manager::qr))
        .route("/buildings/{id}/doorbells", post(manager::add_doorbell))
        .route(
            "/doorbells/{id}",
            axum::routing::patch(manager::update_doorbell).delete(manager::delete_doorbell),
        )
        .route("/doorbells/{id}/invite", post(manager::renew_invite))
        .route("/doorbells/{id}/unlink", post(manager::unlink))
        .route("/doorbells/{id}/claim", post(manager::claim))
        // Visiteurs
        .route("/public/b/{slug}", get(public::building))
        .route("/public/b/{slug}/ring", post(public::ring))
        .route("/public/rings/{token}", get(public::ring_status))
}
