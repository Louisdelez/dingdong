use std::{env, net::SocketAddr, path::PathBuf};

use anyhow::{Context, Result};

/// Configuration lue dans l'environnement (voir `.env.example`).
#[derive(Debug, Clone)]
pub struct Config {
    pub database_url: String,
    pub bind: SocketAddr,
    /// Adresse publique du site, sans `/` final (ex. `https://dingdong.example.com`).
    pub public_url: String,
    /// Contact VAPID exigé par les services push (`mailto:` ou `https:`).
    pub vapid_subject: String,
    /// Clé privée VAPID (32 octets en base64url). Générée et stockée en base si absente.
    pub vapid_private_key: Option<String>,
    pub static_dir: PathBuf,
    /// Cookies `Secure` : vrai dès que `PUBLIC_URL` est en HTTPS.
    pub secure_cookies: bool,
    /// Lire l'IP cliente dans `X-Forwarded-For` (derrière un reverse proxy).
    pub trust_proxy: bool,
}

impl Config {
    pub fn from_env() -> Result<Self> {
        // DATABASE_URL, ou DATABASE_URL_FILE : chemin d'un fichier secret qui contient l'URL.
        let database_url = match env::var("DATABASE_URL_FILE") {
            Ok(path) => std::fs::read_to_string(&path)
                .with_context(|| format!("lecture de DATABASE_URL_FILE ({path})"))?
                .trim()
                .to_string(),
            Err(_) => env::var("DATABASE_URL").context("DATABASE_URL (ou DATABASE_URL_FILE) manquant")?,
        };
        let bind = env::var("BIND")
            .unwrap_or_else(|_| "0.0.0.0:8080".into())
            .parse()
            .context("BIND invalide (ex. 0.0.0.0:8080)")?;
        let public_url = env::var("PUBLIC_URL")
            .unwrap_or_else(|_| "http://localhost:8080".into())
            .trim_end_matches('/')
            .to_string();
        let vapid_subject = env::var("VAPID_SUBJECT").unwrap_or_else(|_| "mailto:admin@example.com".into());
        let vapid_private_key = env::var("VAPID_PRIVATE_KEY").ok().filter(|v| !v.is_empty());
        let static_dir = env::var("STATIC_DIR").unwrap_or_else(|_| "static".into()).into();
        let trust_proxy = matches!(env::var("TRUST_PROXY").as_deref(), Ok("1" | "true"));
        Ok(Self {
            secure_cookies: public_url.starts_with("https://"),
            database_url,
            bind,
            public_url,
            vapid_subject,
            vapid_private_key,
            static_dir,
            trust_proxy,
        })
    }
}
