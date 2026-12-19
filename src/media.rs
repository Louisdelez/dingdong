//! Photos et messages vocaux joints aux coups de sonnette. Le navigateur du visiteur les compresse.

use axum::{
    http::header,
    response::{IntoResponse, Response},
};

use crate::error::{AppError, AppResult};

/// Durée de conservation, en jours.
pub const KEEP_DAYS: i32 = 30;
/// Plafonds (une photo pèse en pratique 10 à 30 Ko, 15 s de voix 30 à 60 Ko).
pub const PHOTO_MAX: usize = 100 * 1024;
pub const AUDIO_MAX: usize = 400 * 1024;
/// Taille maximale d'un envoi complet (photo, message vocal et champs).
pub const UPLOAD_MAX: usize = PHOTO_MAX + AUDIO_MAX + 16 * 1024;

pub struct Media {
    pub kind: &'static str,
    pub mime: &'static str,
    pub data: Vec<u8>,
}

/// Le type est déduit du contenu, jamais de ce qu'annonce le navigateur.
pub fn photo(data: Vec<u8>) -> AppResult<Media> {
    let mime = if data.starts_with(&[0xFF, 0xD8, 0xFF]) {
        "image/jpeg"
    } else if data.starts_with(b"RIFF") && data.get(8..12) == Some(b"WEBP") {
        "image/webp"
    } else {
        return Err(AppError::bad("Photo illisible."));
    };
    if data.len() > PHOTO_MAX {
        return Err(AppError::bad("Photo trop lourde."));
    }
    Ok(Media {
        kind: "photo",
        mime,
        data,
    })
}

pub fn audio(data: Vec<u8>) -> AppResult<Media> {
    let mime = if data.get(4..8) == Some(b"ftyp") {
        "audio/mp4"
    } else if data.starts_with(&[0x1A, 0x45, 0xDF, 0xA3]) {
        "audio/webm"
    } else if data.starts_with(b"OggS") {
        "audio/ogg"
    } else {
        return Err(AppError::bad("Message vocal illisible."));
    };
    if data.len() > AUDIO_MAX {
        return Err(AppError::bad("Message vocal trop long."));
    }
    Ok(Media {
        kind: "audio",
        mime,
        data,
    })
}

/// Photo ou message vocal reçu : le téléphone du résident peut les garder une heure.
pub const CACHE_PRIVATE: &str = "private, max-age=3600";
/// Réponse vocale au visiteur : aucune trace, pas même dans le cache de son navigateur.
pub const CACHE_NEVER: &str = "no-store";

pub fn response(mime: &str, cache: &'static str, data: Vec<u8>) -> Response {
    (
        [(header::CONTENT_TYPE, mime), (header::CACHE_CONTROL, cache)],
        data,
    )
        .into_response()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn types_reconnus_au_contenu() {
        assert_eq!(photo(vec![0xFF, 0xD8, 0xFF, 0xE0]).unwrap().mime, "image/jpeg");
        assert_eq!(
            photo(b"RIFF\0\0\0\0WEBPVP8 ".to_vec()).unwrap().mime,
            "image/webp"
        );
        assert_eq!(audio(b"\0\0\0\x20ftypisom".to_vec()).unwrap().mime, "audio/mp4");
        assert_eq!(audio(vec![0x1A, 0x45, 0xDF, 0xA3]).unwrap().mime, "audio/webm");
        assert!(photo(b"<svg onload=alert(1)>".to_vec()).is_err());
        assert!(audio(b"<html>".to_vec()).is_err());
        assert!(photo(Vec::new()).is_err() && audio(Vec::new()).is_err());
    }

    #[test]
    fn tailles_bornees() {
        let mut big = vec![0u8; PHOTO_MAX + 1];
        big[..3].copy_from_slice(&[0xFF, 0xD8, 0xFF]);
        assert!(photo(big).is_err());
    }
}
