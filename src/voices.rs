//! Réponses vocales des résidents : gardées en mémoire vive le temps que le visiteur les reçoive,
//! jamais écrites en base ni sur disque.

use std::{
    collections::HashMap,
    sync::{Mutex, MutexGuard},
    time::{Duration, Instant},
};

use uuid::Uuid;

use crate::media::Media;

/// Au-delà, le visiteur n'attend plus (sa page cesse d'interroger le serveur).
pub const TTL: Duration = Duration::from_secs(15 * 60);
/// Mémoire maximale ; les réponses les plus anciennes cèdent la place.
const TOTAL_MAX: usize = 64 * 1024 * 1024;

struct Entry {
    mime: &'static str,
    data: Vec<u8>,
    at: Instant,
}

/// Réponses en attente, par jeton de visiteur.
#[derive(Default)]
pub struct Voices(Mutex<HashMap<Uuid, Entry>>);

impl Voices {
    fn lock(&self) -> MutexGuard<'_, HashMap<Uuid, Entry>> {
        self.0.lock().unwrap_or_else(|p| p.into_inner())
    }

    pub fn put(&self, token: Uuid, voice: Media) {
        let mut map = self.lock();
        let entry = Entry {
            mime: voice.mime,
            data: voice.data,
            at: Instant::now(),
        };
        map.insert(token, entry);
        while map.values().map(|e| e.data.len()).sum::<usize>() > TOTAL_MAX {
            let Some(oldest) = map.iter().min_by_key(|(_, e)| e.at).map(|(k, _)| *k) else {
                break;
            };
            map.remove(&oldest);
        }
    }

    pub fn get(&self, token: Uuid) -> Option<(&'static str, Vec<u8>)> {
        self.lock()
            .get(&token)
            .filter(|e| e.at.elapsed() < TTL)
            .map(|e| (e.mime, e.data.clone()))
    }

    pub fn remove(&self, token: Uuid) {
        self.lock().remove(&token);
    }

    /// Efface les réponses que personne n'est venu chercher.
    pub fn purge(&self, ttl: Duration) {
        self.lock().retain(|_, e| e.at.elapsed() < ttl);
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn voice(size: usize) -> Media {
        Media {
            kind: "audio",
            mime: "audio/mp4",
            data: vec![0; size],
        }
    }

    #[test]
    fn effacee_apres_reception_ou_expiration() {
        let (voices, a, b) = (Voices::default(), Uuid::new_v4(), Uuid::new_v4());
        voices.put(a, voice(10));
        voices.put(b, voice(20));
        assert_eq!(voices.get(a).unwrap().1.len(), 10);
        voices.remove(a);
        assert!(voices.get(a).is_none() && voices.get(b).is_some());
        voices.purge(Duration::ZERO);
        assert!(voices.get(b).is_none());
    }

    #[test]
    fn memoire_bornee() {
        let (voices, first, last) = (Voices::default(), Uuid::new_v4(), Uuid::new_v4());
        voices.put(first, voice(TOTAL_MAX / 2 + 1));
        voices.put(last, voice(TOTAL_MAX / 2 + 1));
        assert!(voices.get(first).is_none() && voices.get(last).is_some());
    }
}
