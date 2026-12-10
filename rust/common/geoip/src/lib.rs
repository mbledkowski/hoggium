use maxminddb::Reader;
use serde_json::Value;
use std::io::ErrorKind;
use std::net::IpAddr;
use std::str::FromStr;
use std::{collections::HashMap, path::PathBuf};
use thiserror::Error;
use tracing::{debug, error, info};

#[derive(Error, Debug)]
pub enum GeoIpError {
    #[error("Failed to open GeoIP database: {0}")]
    DatabaseOpenError(#[from] maxminddb::MaxMindDBError),
}

pub struct GeoIpClient {
    reader: Option<Reader<Vec<u8>>>,
}

impl GeoIpClient {
    /// Creates a new GeoIpClient instance.
    /// Returns an error if the database can't be loaded.
    pub fn new(db_path: PathBuf) -> Result<Self, GeoIpError> {
        debug!("Attempting to open GeoIP database at: {:?}", db_path);

        let reader = Reader::open_readfile(&db_path)?;
        info!("Successfully opened GeoIP database");

        Ok(GeoIpClient {
            reader: Some(reader),
        })
    }

    /// Creates a disabled GeoIpClient that omits geolocation enrichment.
    pub fn disabled() -> Self {
        GeoIpClient { reader: None }
    }

    /// Opens an optional local GeoIP database. Missing files disable enrichment without failing
    /// startup; present but unreadable or corrupt files log a diagnostic and disable enrichment.
    pub fn open_optional(db_path: PathBuf) -> Self {
        if db_path.as_os_str().is_empty() {
            info!("GeoIP database path is not configured; GeoIP enrichment disabled");
            return Self::disabled();
        }

        debug!("Attempting to open GeoIP database at: {:?}", db_path);
        match std::fs::read(&db_path) {
            Ok(bytes) => match Reader::from_source(bytes) {
                Ok(reader) => {
                    info!("Successfully opened GeoIP database");
                    GeoIpClient {
                        reader: Some(reader),
                    }
                }
                Err(e) => {
                    error!(
                        path = %db_path.display(),
                        error = %e,
                        "Failed to parse GeoIP database; GeoIP enrichment disabled"
                    );
                    Self::disabled()
                }
            },
            Err(e) if e.kind() == ErrorKind::NotFound => {
                info!(
                    path = %db_path.display(),
                    "GeoIP database not found; GeoIP enrichment disabled"
                );
                Self::disabled()
            }
            Err(e) => {
                error!(
                    path = %db_path.display(),
                    error = %e,
                    "Failed to read GeoIP database; GeoIP enrichment disabled"
                );
                Self::disabled()
            }
        }
    }

    pub fn is_available(&self) -> bool {
        self.reader.is_some()
    }

    /// Checks if the given IP address is valid.
    fn parse_ip(&self, ip: &str) -> Option<IpAddr> {
        let res = IpAddr::from_str(ip).ok()?;

        if res.is_loopback() {
            None
        } else {
            Some(res)
        }
    }

    /// Returns a dictionary of geoip properties for the given ip address.
    pub fn get_geoip_properties(&self, ip: &str) -> Option<HashMap<String, String>> {
        let reader = self.reader.as_ref()?;
        let ip = self.parse_ip(ip)?;

        reader
            .lookup::<Value>(ip)
            .map(|city| extract_properties(&city))
            .ok()
    }
}

const GEOIP_FIELDS: [(&str, &str); 11] = [
    ("$geoip_country_name", "/country/names/en"),
    ("$geoip_city_name", "/city/names/en"),
    ("$geoip_country_code", "/country/iso_code"),
    ("$geoip_continent_name", "/continent/names/en"),
    ("$geoip_continent_code", "/continent/code"),
    ("$geoip_postal_code", "/postal/code"),
    ("$geoip_time_zone", "/location/time_zone"),
    // MaxMind orders `subdivisions` from the largest region to the smallest, so index 0 is level 1.
    ("$geoip_subdivision_1_code", "/subdivisions/0/iso_code"),
    ("$geoip_subdivision_1_name", "/subdivisions/0/names/en"),
    ("$geoip_subdivision_2_code", "/subdivisions/1/iso_code"),
    ("$geoip_subdivision_2_name", "/subdivisions/1/names/en"),
];

fn extract_properties(city: &Value) -> HashMap<String, String> {
    GEOIP_FIELDS
        .iter()
        .filter_map(|&(field, pointer)| {
            city.pointer(pointer)
                .and_then(Value::as_str)
                .map(|value| (field.to_string(), value.to_string()))
        })
        .collect()
}

#[cfg(test)]
mod tests {
    use serde_json::json;

    use super::*;
    use std::path::Path;
    use std::{collections::HashSet, iter::FromIterator};

    fn get_db_path() -> PathBuf {
        Path::new(env!("CARGO_MANIFEST_DIR"))
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .parent()
            .unwrap()
            .join("share")
            .join("test-fixtures")
            .join("GeoLite2-City-Test.mmdb")
    }

    fn create_test_service() -> GeoIpClient {
        GeoIpClient::new(get_db_path()).expect("Failed to create GeoIpService")
    }

    #[test]
    fn test_geoip_service_creation() {
        let service_result = GeoIpClient::new(get_db_path());
        assert!(service_result.is_ok());
        assert!(service_result.unwrap().is_available());
    }

    #[test]
    fn test_geoip_service_creation_failure() {
        let service_result = GeoIpClient::new(PathBuf::from("/non/existant/path"));
        assert!(service_result.is_err());
    }

    #[test]
    fn test_open_optional_missing_file_disables_enrichment() {
        let service = GeoIpClient::open_optional(PathBuf::from("/non/existant/path"));
        assert!(!service.is_available());
        assert!(service.get_geoip_properties("216.160.83.56").is_none());
    }

    #[test]
    fn test_open_optional_corrupt_file_disables_enrichment() {
        let corrupt_path = std::env::temp_dir().join(format!(
            "hoggium-corrupt-geoip-{}.mmdb",
            std::process::id()
        ));
        std::fs::write(&corrupt_path, b"not a valid mmdb").unwrap();
        let service = GeoIpClient::open_optional(corrupt_path.clone());
        let _ = std::fs::remove_file(&corrupt_path);

        assert!(!service.is_available());
        assert!(service.get_geoip_properties("216.160.83.56").is_none());
    }

    #[test]
    fn test_open_optional_valid_fixture_resolves() {
        let service = GeoIpClient::open_optional(get_db_path());
        assert!(service.is_available());
        let result = service.get_geoip_properties("216.160.83.56").unwrap();
        assert_eq!(result.get("$geoip_country_code"), Some(&"US".to_string()));
    }

    #[test]
    fn test_get_geoip_properties_localhost() {
        let service = create_test_service();
        let result = service.get_geoip_properties("127.0.0.1");
        assert!(result.is_none());
    }

    #[test]
    fn test_get_geoip_properties_invalid_ip() {
        let service = create_test_service();
        let result = service.get_geoip_properties("not_an_ip");
        assert!(result.is_none());
    }

    #[test]
    fn test_geoip_results() {
        let service = create_test_service();
        let test_cases = vec![
            ("216.160.83.56", "United States"),
            ("89.160.20.129", "Sweden"),
            ("2.125.160.216", "United Kingdom"),
            ("2001:218::1", "Japan"),
        ];

        let allowed_keys = HashSet::<&str>::from_iter(GEOIP_FIELDS.iter().map(|(field, _)| *field));

        for (ip, expected_country) in test_cases {
            let result = service.get_geoip_properties(ip).unwrap();
            assert_eq!(
                result.get("$geoip_country_name"),
                Some(&expected_country.to_string())
            );
            assert!(result.len() >= 5);
            assert!(result.len() <= GEOIP_FIELDS.len());
            for key in result.keys() {
                assert!(allowed_keys.contains(key.as_str()));
            }
        }
    }

    #[test]
    fn test_geoip_on_local_ip() {
        let service = create_test_service();
        let result = service.get_geoip_properties("127.0.0.1");
        assert!(result.is_none());
    }

    #[test]
    fn test_geoip_on_invalid_ip() {
        let service = create_test_service();
        let result = service.get_geoip_properties("999.999.999.999");
        assert!(result.is_none());
    }

    #[test]
    fn test_extract_properties() {
        let mut city_data = json!({
            "country": {
                "names": {
                    "en": "United States"
                },
                "iso_code": "US"
            },
            "city": {
                "names": {
                    "en": "Brooklyn"
                }
            },
            "continent": {
                "names": {
                    "en": "North America"
                },
                "code": "NA"
            },
            "postal": {
                "code": "10001"
            },
            "location": {
                "time_zone": "America/New_York"
            },
            "subdivisions": [
                {
                    "iso_code": "NY",
                    "names": {
                        "en": "New York"
                    }
                },
                {
                    "iso_code": "KGS",
                    "names": {
                        "en": "Kings County"
                    }
                }
            ]
        });

        let properties = extract_properties(&city_data);

        assert_eq!(
            properties.get("$geoip_country_name"),
            Some(&"United States".to_string())
        );
        assert_eq!(
            properties.get("$geoip_city_name"),
            Some(&"Brooklyn".to_string())
        );
        assert_eq!(
            properties.get("$geoip_country_code"),
            Some(&"US".to_string())
        );
        assert_eq!(
            properties.get("$geoip_continent_name"),
            Some(&"North America".to_string())
        );
        assert_eq!(
            properties.get("$geoip_continent_code"),
            Some(&"NA".to_string())
        );
        assert_eq!(
            properties.get("$geoip_postal_code"),
            Some(&"10001".to_string())
        );
        assert_eq!(
            properties.get("$geoip_time_zone"),
            Some(&"America/New_York".to_string())
        );
        assert_eq!(
            properties.get("$geoip_subdivision_1_code"),
            Some(&"NY".to_string())
        );
        assert_eq!(
            properties.get("$geoip_subdivision_1_name"),
            Some(&"New York".to_string())
        );
        assert_eq!(
            properties.get("$geoip_subdivision_2_code"),
            Some(&"KGS".to_string())
        );
        assert_eq!(
            properties.get("$geoip_subdivision_2_name"),
            Some(&"Kings County".to_string())
        );
        assert_eq!(properties.len(), 11);

        city_data["subdivisions"]
            .as_array_mut()
            .unwrap()
            .truncate(1);
        let properties = extract_properties(&city_data);

        assert_eq!(
            properties.get("$geoip_subdivision_1_code"),
            Some(&"NY".to_string())
        );
        assert_eq!(
            properties.get("$geoip_subdivision_1_name"),
            Some(&"New York".to_string())
        );
        assert!(!properties.contains_key("$geoip_subdivision_2_code"));
        assert!(!properties.contains_key("$geoip_subdivision_2_name"));
        assert_eq!(properties.len(), 9);
    }
}
