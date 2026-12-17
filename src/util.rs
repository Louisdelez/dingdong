use std::{
    collections::HashMap,
    net::SocketAddr,
    sync::Mutex,
    time::{Duration, Instant},
};

use axum::{extract::ConnectInfo, http::request::Parts};
use rand::{Rng, distributions::Alphanumeric};

use crate::{AppState, error::AppError};

/// Nettoie un texte saisi : espaces normalisés, caractères de contrôle retirés, longueur bornée.
pub fn clean_text(input: &str, max_chars: usize) -> String {
    input
        .split_whitespace()
        .collect::<Vec<_>>()
        .join(" ")
        .chars()
        .filter(|c| !c.is_control())
        .take(max_chars)
        .collect()
}

/// Identifiant public d'un bâtiment (adresse du QR code) : 10 caractères aléatoires.
pub fn new_slug() -> String {
    rand::thread_rng()
        .sample_iter(&Alphanumeric)
        .take(10)
        .map(|c| (c as char).to_ascii_lowercase())
        .collect()
}

const INVITE_ALPHABET: &[u8] = b"ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

/// Code d'invitation lisible (sans 0/O ni 1/I) : 8 caractères.
pub fn new_invite_code() -> String {
    let mut rng = rand::thread_rng();
    (0..8)
        .map(|_| INVITE_ALPHABET[rng.gen_range(0..INVITE_ALPHABET.len())] as char)
        .collect()
}

/// Normalise un code saisi par l'utilisateur (`abcd-efgh` → `ABCDEFGH`).
pub fn normalize_invite_code(code: &str) -> String {
    code.chars()
        .filter(|c| c.is_ascii_alphanumeric())
        .map(|c| c.to_ascii_uppercase())
        .collect()
}

/// Limiteur de débit en mémoire (fenêtre glissante).
#[derive(Default)]
pub struct RateLimiter {
    hits: Mutex<HashMap<String, Vec<Instant>>>,
}

impl RateLimiter {
    /// Enregistre une tentative ; `false` si la limite est atteinte.
    pub fn allow(&self, key: impl Into<String>, max: usize, window: Duration) -> bool {
        let now = Instant::now();
        let mut hits = self.hits.lock().unwrap_or_else(|p| p.into_inner());
        if hits.len() > 50_000 {
            hits.retain(|_, v| v.last().is_some_and(|t| now.duration_since(*t) < window));
        }
        let entry = hits.entry(key.into()).or_default();
        entry.retain(|t| now.duration_since(*t) < window);
        if entry.len() >= max {
            return false;
        }
        entry.push(now);
        true
    }

    pub fn check(&self, key: impl Into<String>, max: usize, window: Duration) -> Result<(), AppError> {
        if self.allow(key, max, window) {
            Ok(())
        } else {
            Err(AppError::TooManyRequests)
        }
    }
}

/// Adresse IP du client (derrière un proxy si `TRUST_PROXY` est activé).
pub struct ClientIp(pub String);

impl axum::extract::FromRequestParts<AppState> for ClientIp {
    type Rejection = std::convert::Infallible;

    async fn from_request_parts(parts: &mut Parts, state: &AppState) -> Result<Self, Self::Rejection> {
        if state.cfg.trust_proxy
            && let Some(ip) = parts
                .headers
                .get("x-forwarded-for")
                .and_then(|v| v.to_str().ok())
                .and_then(|v| v.split(',').next())
                .map(str::trim)
                .filter(|v| !v.is_empty())
        {
            return Ok(Self(ip.to_string()));
        }
        let ip = parts
            .extensions
            .get::<ConnectInfo<SocketAddr>>()
            .map(|c| c.0.ip().to_string())
            .unwrap_or_else(|| "inconnue".into());
        Ok(Self(ip))
    }
}
