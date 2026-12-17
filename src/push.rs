//! Web Push en Rust pur :
//! - chiffrement du message `aes128gcm` (RFC 8188 / RFC 8291) ;
//! - authentification VAPID par jeton JWT ES256 (RFC 8292).

use std::time::{Duration, SystemTime, UNIX_EPOCH};

use aes_gcm::{Aes128Gcm, KeyInit, Nonce, aead::Aead};
use anyhow::{Context, Result, anyhow};
use base64::{Engine, engine::general_purpose::URL_SAFE_NO_PAD};
use hkdf::Hkdf;
use p256::{
    PublicKey,
    ecdh::EphemeralSecret,
    ecdsa::{Signature, SigningKey, signature::Signer},
    elliptic_curve::{rand_core::OsRng, sec1::ToEncodedPoint},
};
use rand::RngCore;
use serde_json::{Value, json};
use sha2::Sha256;
use sqlx::PgPool;
use tokio::task::JoinSet;
use uuid::Uuid;

use crate::config::Config;

const RECORD_SIZE: u32 = 4096;

pub struct Pusher {
    http: reqwest::Client,
    signing_key: SigningKey,
    public_key: String,
    subject: String,
}

#[derive(Debug, Clone, sqlx::FromRow)]
pub struct Subscription {
    pub endpoint: String,
    pub p256dh: String,
    pub auth: String,
}

pub enum Outcome {
    Sent,
    /// L'abonnement n'existe plus (404/410) : à supprimer.
    Gone,
    Failed(String),
}

/// Décode du base64 (url ou standard, avec ou sans `=`).
fn b64(input: &str) -> Result<Vec<u8>> {
    let cleaned: String = input
        .trim()
        .trim_end_matches('=')
        .chars()
        .map(|c| match c {
            '+' => '-',
            '/' => '_',
            c => c,
        })
        .collect();
    URL_SAFE_NO_PAD.decode(cleaned).context("base64 invalide")
}

impl Pusher {
    /// Charge la clé VAPID : variable d'environnement, sinon base, sinon nouvelle clé stockée en base.
    pub async fn load(db: &PgPool, cfg: &Config) -> Result<Self> {
        let encoded = match &cfg.vapid_private_key {
            Some(key) => key.clone(),
            None => {
                let candidate = URL_SAFE_NO_PAD.encode(SigningKey::random(&mut OsRng).to_bytes());
                sqlx::query(
                    "INSERT INTO app_secrets (name, value) VALUES ('vapid_private_key', $1)
                     ON CONFLICT (name) DO NOTHING",
                )
                .bind(&candidate)
                .execute(db)
                .await?;
                sqlx::query_scalar("SELECT value FROM app_secrets WHERE name = 'vapid_private_key'")
                    .fetch_one(db)
                    .await?
            }
        };
        let signing_key = SigningKey::from_slice(&b64(&encoded)?).context("clé privée VAPID invalide")?;
        let public_key =
            URL_SAFE_NO_PAD.encode(signing_key.verifying_key().to_encoded_point(false).as_bytes());
        let http = reqwest::Client::builder()
            .timeout(Duration::from_secs(10))
            .build()?;
        Ok(Self {
            http,
            signing_key,
            public_key,
            subject: cfg.vapid_subject.clone(),
        })
    }

    /// Clé publique VAPID (`applicationServerKey` côté navigateur).
    pub fn public_key(&self) -> &str {
        &self.public_key
    }

    fn vapid_jwt(&self, endpoint: &str) -> Result<String> {
        let url = reqwest::Url::parse(endpoint).context("endpoint invalide")?;
        let audience = url.origin().ascii_serialization();
        let exp = SystemTime::now().duration_since(UNIX_EPOCH)?.as_secs() + 12 * 3600;
        let header = URL_SAFE_NO_PAD.encode(br#"{"typ":"JWT","alg":"ES256"}"#);
        let claims =
            URL_SAFE_NO_PAD.encode(json!({ "aud": audience, "exp": exp, "sub": self.subject }).to_string());
        let signing_input = format!("{header}.{claims}");
        let signature: Signature = self.signing_key.sign(signing_input.as_bytes());
        Ok(format!(
            "{signing_input}.{}",
            URL_SAFE_NO_PAD.encode(signature.to_bytes())
        ))
    }

    pub async fn send(&self, sub: &Subscription, payload: &[u8], ttl: u32) -> Outcome {
        let result = async {
            let body = encrypt(&sub.p256dh, &sub.auth, payload)?;
            let jwt = self.vapid_jwt(&sub.endpoint)?;
            let resp = self
                .http
                .post(&sub.endpoint)
                .header("TTL", ttl.to_string())
                .header("Urgency", "high")
                .header("Content-Encoding", "aes128gcm")
                .header("Content-Type", "application/octet-stream")
                .header("Authorization", format!("vapid t={jwt}, k={}", self.public_key))
                .body(body)
                .send()
                .await?;
            Ok::<_, anyhow::Error>(resp)
        }
        .await;
        match result {
            Ok(resp) if resp.status().is_success() => Outcome::Sent,
            Ok(resp) if matches!(resp.status().as_u16(), 404 | 410) => Outcome::Gone,
            Ok(resp) => {
                let status = resp.status();
                let text = resp.text().await.unwrap_or_default();
                Outcome::Failed(format!("{status} {}", text.chars().take(200).collect::<String>()))
            }
            Err(e) => Outcome::Failed(format!("{e:#}")),
        }
    }
}

/// Chiffre un message pour un abonnement (en-tête aes128gcm + un seul enregistrement).
fn encrypt(p256dh: &str, auth: &str, payload: &[u8]) -> Result<Vec<u8>> {
    let ua_public_bytes = b64(p256dh)?;
    let auth_secret = b64(auth)?;
    let ua_public = PublicKey::from_sec1_bytes(&ua_public_bytes).context("clé p256dh invalide")?;

    let as_secret = EphemeralSecret::random(&mut OsRng);
    let as_public = as_secret.public_key().to_encoded_point(false);
    let shared = as_secret.diffie_hellman(&ua_public);

    // IKM = HKDF(auth_secret, ecdh_secret, "WebPush: info\0" || ua_public || as_public)
    let mut key_info = b"WebPush: info\0".to_vec();
    key_info.extend_from_slice(&ua_public_bytes);
    key_info.extend_from_slice(as_public.as_bytes());
    let mut ikm = [0u8; 32];
    Hkdf::<Sha256>::new(Some(&auth_secret), shared.raw_secret_bytes())
        .expand(&key_info, &mut ikm)
        .map_err(|_| anyhow!("hkdf ikm"))?;

    let mut salt = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut salt);
    let prk = Hkdf::<Sha256>::new(Some(&salt), &ikm);
    let mut cek = [0u8; 16];
    let mut nonce = [0u8; 12];
    prk.expand(b"Content-Encoding: aes128gcm\0", &mut cek)
        .map_err(|_| anyhow!("hkdf cek"))?;
    prk.expand(b"Content-Encoding: nonce\0", &mut nonce)
        .map_err(|_| anyhow!("hkdf nonce"))?;

    let mut plaintext = payload.to_vec();
    plaintext.push(0x02); // délimiteur du dernier enregistrement
    let ciphertext = Aes128Gcm::new_from_slice(&cek)
        .map_err(|_| anyhow!("clé aes"))?
        .encrypt(&Nonce::from(nonce), plaintext.as_slice())
        .map_err(|_| anyhow!("chiffrement"))?;

    let mut body = Vec::with_capacity(86 + ciphertext.len());
    body.extend_from_slice(&salt);
    body.extend_from_slice(&RECORD_SIZE.to_be_bytes());
    body.push(as_public.as_bytes().len() as u8);
    body.extend_from_slice(as_public.as_bytes());
    body.extend_from_slice(&ciphertext);
    Ok(body)
}

/// Envoie une notification sur tous les appareils d'un utilisateur. Renvoie le nombre d'appareils atteints.
pub async fn notify_user(
    db: &PgPool,
    pusher: &std::sync::Arc<Pusher>,
    user_id: Uuid,
    payload: &Value,
    ttl: u32,
) -> Result<usize> {
    let subs: Vec<Subscription> =
        sqlx::query_as("SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_id = $1")
            .bind(user_id)
            .fetch_all(db)
            .await?;
    let bytes = std::sync::Arc::new(serde_json::to_vec(payload)?);
    let mut tasks = JoinSet::new();
    for sub in subs {
        let pusher = pusher.clone();
        let bytes = bytes.clone();
        tasks.spawn(async move {
            let outcome = pusher.send(&sub, &bytes, ttl).await;
            (sub.endpoint, outcome)
        });
    }
    let mut delivered = 0;
    while let Some(Ok((endpoint, outcome))) = tasks.join_next().await {
        match outcome {
            Outcome::Sent => delivered += 1,
            Outcome::Gone => {
                sqlx::query("DELETE FROM push_subscriptions WHERE endpoint = $1")
                    .bind(&endpoint)
                    .execute(db)
                    .await?;
            }
            Outcome::Failed(err) => tracing::warn!("échec push : {err}"),
        }
    }
    Ok(delivered)
}

#[cfg(test)]
mod tests {
    use super::*;
    use p256::SecretKey;
    use p256::ecdh::diffie_hellman;

    /// Déchiffre comme le ferait le navigateur, pour vérifier le format produit.
    #[test]
    fn chiffrement_dechiffrable() {
        let ua_secret = SecretKey::random(&mut OsRng);
        let ua_public = ua_secret.public_key().to_encoded_point(false);
        let mut auth = [0u8; 16];
        rand::thread_rng().fill_bytes(&mut auth);
        let message = br#"{"kind":"ring"}"#;

        let body = encrypt(
            &URL_SAFE_NO_PAD.encode(ua_public.as_bytes()),
            &URL_SAFE_NO_PAD.encode(auth),
            message,
        )
        .unwrap();

        let salt = &body[..16];
        assert_eq!(u32::from_be_bytes(body[16..20].try_into().unwrap()), RECORD_SIZE);
        let id_len = body[20] as usize;
        let as_public_bytes = &body[21..21 + id_len];
        let ciphertext = &body[21 + id_len..];

        let as_public = PublicKey::from_sec1_bytes(as_public_bytes).unwrap();
        let shared = diffie_hellman(ua_secret.to_nonzero_scalar(), as_public.as_affine());
        let mut key_info = b"WebPush: info\0".to_vec();
        key_info.extend_from_slice(ua_public.as_bytes());
        key_info.extend_from_slice(as_public_bytes);
        let mut ikm = [0u8; 32];
        Hkdf::<Sha256>::new(Some(&auth), shared.raw_secret_bytes())
            .expand(&key_info, &mut ikm)
            .unwrap();
        let prk = Hkdf::<Sha256>::new(Some(salt), &ikm);
        let mut cek = [0u8; 16];
        let mut nonce = [0u8; 12];
        prk.expand(b"Content-Encoding: aes128gcm\0", &mut cek).unwrap();
        prk.expand(b"Content-Encoding: nonce\0", &mut nonce).unwrap();
        let plain = Aes128Gcm::new_from_slice(&cek)
            .unwrap()
            .decrypt(&Nonce::from(nonce), ciphertext)
            .unwrap();
        assert_eq!(&plain[..plain.len() - 1], message);
        assert_eq!(*plain.last().unwrap(), 0x02);
    }
}
