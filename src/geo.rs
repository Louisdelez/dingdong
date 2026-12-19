//! Zone de sonnerie : le visiteur doit se trouver près du bâtiment (option du gestionnaire).

use serde::Deserialize;

use crate::error::AppError;

/// Marge maximale accordée à l'imprécision du téléphone, en mètres.
const MAX_MARGIN_M: f64 = 150.0;
/// Au-delà, la position est trop vague pour conclure (« position exacte » coupée sur iPhone).
const VAGUE_M: f64 = 1000.0;

#[derive(Debug, Clone, Copy, Deserialize)]
pub struct Position {
    pub lat: f64,
    pub lon: f64,
    /// Précision annoncée par le téléphone, en mètres.
    #[serde(default)]
    pub accuracy: f64,
}

pub fn valid_coordinates(lat: f64, lon: f64) -> bool {
    (-90.0..=90.0).contains(&lat) && (-180.0..=180.0).contains(&lon)
}

/// Zone autour d'un bâtiment.
#[derive(Debug, Clone, Copy)]
pub struct Zone {
    pub lat: f64,
    pub lon: f64,
    pub radius_m: i32,
}

impl Zone {
    /// Zone active d'un bâtiment, ou `None` si l'option est désactivée.
    pub fn active(enabled: bool, lat: Option<f64>, lon: Option<f64>, radius_m: i32) -> Option<Self> {
        match (enabled, lat, lon) {
            (true, Some(lat), Some(lon)) => Some(Self { lat, lon, radius_m }),
            _ => None,
        }
    }

    /// Vérifie que le visiteur est dans la zone. Sa position n'est jamais enregistrée.
    pub fn check(&self, visitor: Option<Position>) -> Result<(), AppError> {
        let Some(p) = visitor.filter(|p| valid_coordinates(p.lat, p.lon)) else {
            return Err(AppError::bad("Partagez votre position pour sonner."));
        };
        let accuracy = if p.accuracy.is_finite() {
            p.accuracy.max(0.0)
        } else {
            0.0
        };
        let distance = distance_m(self.lat, self.lon, p.lat, p.lon);
        if distance <= f64::from(self.radius_m) + accuracy.min(MAX_MARGIN_M) {
            return Ok(());
        }
        Err(AppError::bad(if accuracy > VAGUE_M {
            "Position trop imprécise. Autorisez la position exacte, puis réessayez."
        } else {
            "Vous êtes trop loin. Rapprochez-vous du bâtiment pour sonner."
        }))
    }
}

/// Distance entre deux points du globe (formule de haversine), en mètres.
fn distance_m(lat1: f64, lon1: f64, lat2: f64, lon2: f64) -> f64 {
    let (p1, p2) = (lat1.to_radians(), lat2.to_radians());
    let dp = (lat2 - lat1).to_radians();
    let dl = (lon2 - lon1).to_radians();
    let a = (dp / 2.0).sin().powi(2) + p1.cos() * p2.cos() * (dl / 2.0).sin().powi(2);
    2.0 * 6_371_000.0 * a.sqrt().min(1.0).asin()
}

#[cfg(test)]
mod tests {
    use super::*;

    const ZONE: Zone = Zone {
        lat: 46.2044,
        lon: 6.1432,
        radius_m: 250,
    };

    fn at(lat: f64, lon: f64, accuracy: f64) -> Option<Position> {
        Some(Position { lat, lon, accuracy })
    }

    #[test]
    fn distance_connue() {
        // Genève – Lausanne : environ 51 km à vol d'oiseau.
        let d = distance_m(46.2044, 6.1432, 46.5197, 6.6323);
        assert!((50_000.0..53_000.0).contains(&d), "{d}");
        // Un millième de degré de latitude : environ 111 m.
        assert!((distance_m(46.0, 6.0, 46.001, 6.0) - 111.2).abs() < 1.0);
    }

    #[test]
    fn zone_de_sonnerie() {
        assert!(ZONE.check(at(46.2044, 6.1432, 10.0)).is_ok());
        assert!(ZONE.check(at(46.2060, 6.1432, 10.0)).is_ok()); // 178 m
        assert!(ZONE.check(at(46.2074, 6.1432, 10.0)).is_err()); // 334 m
        assert!(ZONE.check(at(46.2074, 6.1432, 100.0)).is_ok()); // marge d'imprécision
        assert!(ZONE.check(at(46.5197, 6.6323, 1e9)).is_err()); // imprécision annoncée énorme
        assert!(ZONE.check(None).is_err());
        assert!(ZONE.check(at(f64::NAN, 6.0, 10.0)).is_err());
    }

    #[test]
    fn zone_inactive_par_defaut() {
        assert!(Zone::active(false, Some(1.0), Some(1.0), 250).is_none());
        assert!(Zone::active(true, None, None, 250).is_none());
    }
}
