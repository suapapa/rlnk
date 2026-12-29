//! Application configuration loading and validation.

use std::{collections::HashMap, net::SocketAddr, num::NonZeroUsize, time::Duration};

use crate::error::ConfigError;

const DEFAULT_BIND_ADDR: &str = "0.0.0.0:8080";
const DEFAULT_DATABASE: &str = "rlnk";
const DEFAULT_COLLECTION: &str = "links";
const DEFAULT_HASH_LENGTH: usize = 8;
const DEFAULT_ACCESS_CACHE_SIZE: usize = 1024;
const DEFAULT_ACCESS_STATS_FLUSH_INTERVAL_MS: u64 = 1_000;
const DEFAULT_KEYCLOAK_JWKS_CACHE_TTL_SECS: u64 = 300;

/// Keycloak OIDC JWT verification settings.
///
/// Present only when `KEYCLOAK_ISSUER_URL` is configured.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct KeycloakConfig {
    pub issuer_url: String,
    pub jwks_url: String,
    pub audience: Option<String>,
    pub required_role: Option<String>,
    pub jwks_cache_ttl: Duration,
}

/// Runtime configuration loaded from environment variables.
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct AppConfig {
    pub mongo_uri: String,
    pub app_key: String,
    pub app_hostname: String,
    pub bind_addr: SocketAddr,
    pub mongo_database: String,
    pub mongo_collection: String,
    pub hash_length: NonZeroUsize,
    pub access_cache_size: usize,
    pub access_stats_flush_interval: Duration,
    pub mongo_max_pool_size: Option<u32>,
    pub mongo_connect_timeout: Option<Duration>,
    pub mongo_server_selection_timeout: Option<Duration>,
    pub keycloak: Option<KeycloakConfig>,
    pub cors_allowed_origins: Vec<String>,
}

impl AppConfig {
    /// Load configuration from process environment variables.
    pub fn from_env() -> Result<Self, ConfigError> {
        Self::from_pairs(std::env::vars())
    }

    /// Load configuration from arbitrary key/value pairs.
    pub fn from_pairs<I, K, V>(vars: I) -> Result<Self, ConfigError>
    where
        I: IntoIterator<Item = (K, V)>,
        K: Into<String>,
        V: Into<String>,
    {
        let vars = vars
            .into_iter()
            .map(|(key, value)| (key.into(), value.into()))
            .collect::<HashMap<_, _>>();

        let mongo_uri = required(&vars, "MONGO_URI")?;
        let app_key = required(&vars, "APP_KEY")?;
        let app_hostname = normalize_hostname(required(&vars, "APP_HOSTNAME")?)?;
        let bind_addr = optional(&vars, "APP_BIND_ADDR", DEFAULT_BIND_ADDR)
            .parse::<SocketAddr>()
            .map_err(|source| ConfigError::InvalidEnvironment {
                name: "APP_BIND_ADDR",
                reason: source.to_string(),
            })?;
        let mongo_database = optional(&vars, "MONGO_DATABASE", DEFAULT_DATABASE);
        let mongo_collection = optional(&vars, "MONGO_COLLECTION", DEFAULT_COLLECTION);
        let hash_length = match vars.get("HASH_LENGTH") {
            Some(raw) => parse_hash_length(raw)?,
            None => default_hash_length()?,
        };
        let access_cache_size = match vars.get("ACCESS_CACHE_SIZE") {
            Some(raw) => parse_access_cache_size(raw)?,
            None => DEFAULT_ACCESS_CACHE_SIZE,
        };
        let access_stats_flush_interval = match vars.get("ACCESS_STATS_FLUSH_INTERVAL_MS") {
            Some(raw) => parse_positive_duration_ms(raw, "ACCESS_STATS_FLUSH_INTERVAL_MS")?,
            None => Duration::from_millis(DEFAULT_ACCESS_STATS_FLUSH_INTERVAL_MS),
        };
        let mongo_max_pool_size = match vars.get("MONGO_MAX_POOL_SIZE") {
            Some(raw) => Some(parse_positive_u32(raw, "MONGO_MAX_POOL_SIZE")?),
            None => None,
        };
        let mongo_connect_timeout = match vars.get("MONGO_CONNECT_TIMEOUT_MS") {
            Some(raw) => Some(parse_positive_duration_ms(raw, "MONGO_CONNECT_TIMEOUT_MS")?),
            None => None,
        };
        let mongo_server_selection_timeout = match vars.get("MONGO_SERVER_SELECTION_TIMEOUT_MS") {
            Some(raw) => Some(parse_positive_duration_ms(
                raw,
                "MONGO_SERVER_SELECTION_TIMEOUT_MS",
            )?),
            None => None,
        };
        let keycloak = parse_keycloak_config(&vars)?;
        let cors_allowed_origins = parse_cors_allowed_origins(&vars)?;

        Ok(Self {
            mongo_uri,
            app_key,
            app_hostname,
            bind_addr,
            mongo_database,
            mongo_collection,
            hash_length,
            access_cache_size,
            access_stats_flush_interval,
            mongo_max_pool_size,
            mongo_connect_timeout,
            mongo_server_selection_timeout,
            keycloak,
            cors_allowed_origins,
        })
    }
}

fn required(vars: &HashMap<String, String>, name: &'static str) -> Result<String, ConfigError> {
    vars.get(name)
        .cloned()
        .filter(|value| !value.trim().is_empty())
        .ok_or(ConfigError::MissingEnvironment(name))
}

fn optional(vars: &HashMap<String, String>, name: &str, default: &str) -> String {
    vars.get(name)
        .cloned()
        .filter(|value| !value.trim().is_empty())
        .unwrap_or_else(|| default.to_owned())
}

fn normalize_hostname(raw: String) -> Result<String, ConfigError> {
    let trimmed = raw.trim().trim_end_matches('/').to_owned();
    let parsed = url::Url::parse(&trimmed).map_err(|source| ConfigError::InvalidEnvironment {
        name: "APP_HOSTNAME",
        reason: source.to_string(),
    })?;

    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(ConfigError::InvalidEnvironment {
            name: "APP_HOSTNAME",
            reason: "must use http or https".to_owned(),
        });
    }

    if parsed.host_str().is_none() {
        return Err(ConfigError::InvalidEnvironment {
            name: "APP_HOSTNAME",
            reason: "must include a host".to_owned(),
        });
    }

    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err(ConfigError::InvalidEnvironment {
            name: "APP_HOSTNAME",
            reason: "must not include a query or fragment".to_owned(),
        });
    }

    Ok(trimmed)
}

fn parse_hash_length(raw: &str) -> Result<NonZeroUsize, ConfigError> {
    let parsed = raw
        .parse::<usize>()
        .map_err(|source| ConfigError::InvalidEnvironment {
            name: "HASH_LENGTH",
            reason: source.to_string(),
        })?;

    NonZeroUsize::new(parsed).ok_or(ConfigError::InvalidEnvironment {
        name: "HASH_LENGTH",
        reason: "must be greater than zero".to_owned(),
    })
}

fn default_hash_length() -> Result<NonZeroUsize, ConfigError> {
    NonZeroUsize::new(DEFAULT_HASH_LENGTH).ok_or(ConfigError::InvalidEnvironment {
        name: "HASH_LENGTH",
        reason: "default must be greater than zero".to_owned(),
    })
}

fn parse_access_cache_size(raw: &str) -> Result<usize, ConfigError> {
    raw.parse::<usize>()
        .map_err(|source| ConfigError::InvalidEnvironment {
            name: "ACCESS_CACHE_SIZE",
            reason: source.to_string(),
        })
}

fn parse_positive_u32(raw: &str, name: &'static str) -> Result<u32, ConfigError> {
    let parsed = raw
        .parse::<u32>()
        .map_err(|source| ConfigError::InvalidEnvironment {
            name,
            reason: source.to_string(),
        })?;

    if parsed == 0 {
        return Err(ConfigError::InvalidEnvironment {
            name,
            reason: "must be greater than zero".to_owned(),
        });
    }

    Ok(parsed)
}

fn parse_positive_duration_ms(raw: &str, name: &'static str) -> Result<Duration, ConfigError> {
    let millis = parse_positive_u32(raw, name)?;
    Ok(Duration::from_millis(u64::from(millis)))
}

fn optional_non_empty(vars: &HashMap<String, String>, name: &str) -> Option<String> {
    vars.get(name)
        .map(|value| value.trim())
        .filter(|value| !value.is_empty())
        .map(str::to_owned)
}

fn validate_http_url(raw: &str, name: &'static str) -> Result<String, ConfigError> {
    let trimmed = raw.trim().trim_end_matches('/').to_owned();
    let parsed = url::Url::parse(&trimmed).map_err(|source| ConfigError::InvalidEnvironment {
        name,
        reason: source.to_string(),
    })?;

    if !matches!(parsed.scheme(), "http" | "https") {
        return Err(ConfigError::InvalidEnvironment {
            name,
            reason: "must use http or https".to_owned(),
        });
    }

    if parsed.host_str().is_none() {
        return Err(ConfigError::InvalidEnvironment {
            name,
            reason: "must include a host".to_owned(),
        });
    }

    if parsed.query().is_some() || parsed.fragment().is_some() {
        return Err(ConfigError::InvalidEnvironment {
            name,
            reason: "must not include a query or fragment".to_owned(),
        });
    }

    Ok(trimmed)
}

fn parse_keycloak_config(
    vars: &HashMap<String, String>,
) -> Result<Option<KeycloakConfig>, ConfigError> {
    let Some(raw_issuer) = optional_non_empty(vars, "KEYCLOAK_ISSUER_URL") else {
        return Ok(None);
    };

    let issuer_url = validate_http_url(&raw_issuer, "KEYCLOAK_ISSUER_URL")?;
    let jwks_url = match optional_non_empty(vars, "KEYCLOAK_JWKS_URL") {
        Some(raw) => validate_http_url(&raw, "KEYCLOAK_JWKS_URL")?,
        None => format!("{issuer_url}/protocol/openid-connect/certs"),
    };
    let audience = optional_non_empty(vars, "KEYCLOAK_AUDIENCE");
    let required_role = optional_non_empty(vars, "KEYCLOAK_REQUIRED_ROLE");
    let jwks_cache_ttl = match optional_non_empty(vars, "KEYCLOAK_JWKS_CACHE_TTL_SECS") {
        Some(raw) => Duration::from_secs(u64::from(parse_positive_u32(
            &raw,
            "KEYCLOAK_JWKS_CACHE_TTL_SECS",
        )?)),
        None => Duration::from_secs(DEFAULT_KEYCLOAK_JWKS_CACHE_TTL_SECS),
    };

    Ok(Some(KeycloakConfig {
        issuer_url,
        jwks_url,
        audience,
        required_role,
        jwks_cache_ttl,
    }))
}

fn parse_cors_allowed_origins(vars: &HashMap<String, String>) -> Result<Vec<String>, ConfigError> {
    let Some(raw) = optional_non_empty(vars, "CORS_ALLOWED_ORIGINS") else {
        return Ok(Vec::new());
    };

    let mut origins = Vec::new();
    for entry in raw.split(',') {
        let trimmed = entry.trim();
        if trimmed.is_empty() {
            continue;
        }
        origins.push(validate_http_url(trimmed, "CORS_ALLOWED_ORIGINS")?);
    }
    Ok(origins)
}

#[cfg(test)]
mod tests {
    use std::time::Duration;

    use super::AppConfig;

    fn base_env() -> Vec<(&'static str, &'static str)> {
        vec![
            ("MONGO_URI", "mongodb://localhost:27017"),
            ("APP_KEY", "secret"),
            ("APP_HOSTNAME", "https://rlnk.test"),
        ]
    }

    #[test]
    fn from_pairs_should_load_defaults_when_optional_values_are_missing() {
        let config = AppConfig::from_pairs(base_env()).expect("config should load");

        assert_eq!(config.mongo_database, "rlnk");
        assert_eq!(config.mongo_collection, "links");
        assert_eq!(config.hash_length.get(), 8);
        assert_eq!(config.access_cache_size, 1024);
        assert_eq!(
            config.access_stats_flush_interval,
            Duration::from_millis(1_000)
        );
        assert_eq!(config.mongo_max_pool_size, None);
        assert_eq!(config.mongo_connect_timeout, None);
        assert_eq!(config.mongo_server_selection_timeout, None);
        assert_eq!(config.keycloak, None);
        assert!(config.cors_allowed_origins.is_empty());
    }

    #[test]
    fn from_pairs_should_load_keycloak_config_with_default_jwks_url() {
        let config = AppConfig::from_pairs([
            ("MONGO_URI", "mongodb://localhost:27017"),
            ("APP_KEY", "secret"),
            ("APP_HOSTNAME", "https://rlnk.test"),
            ("KEYCLOAK_ISSUER_URL", "https://auth.rlnk.test/realms/rlnk/"),
            ("KEYCLOAK_AUDIENCE", "rlnk-admin"),
            ("KEYCLOAK_REQUIRED_ROLE", "rlnk-admin"),
            ("KEYCLOAK_JWKS_CACHE_TTL_SECS", "60"),
        ])
        .expect("config should load");

        let keycloak = config
            .keycloak
            .as_ref()
            .expect("keycloak should be enabled");
        assert_eq!(keycloak.issuer_url, "https://auth.rlnk.test/realms/rlnk");
        assert_eq!(
            keycloak.jwks_url,
            "https://auth.rlnk.test/realms/rlnk/protocol/openid-connect/certs"
        );
        assert_eq!(keycloak.audience.as_deref(), Some("rlnk-admin"));
        assert_eq!(keycloak.required_role.as_deref(), Some("rlnk-admin"));
        assert_eq!(keycloak.jwks_cache_ttl, Duration::from_secs(60));
    }

    #[test]
    fn from_pairs_should_accept_custom_jwks_url_and_cors_origins() {
        let config = AppConfig::from_pairs([
            ("MONGO_URI", "mongodb://localhost:27017"),
            ("APP_KEY", "secret"),
            ("APP_HOSTNAME", "https://rlnk.test"),
            (
                "KEYCLOAK_ISSUER_URL",
                "http://localhost:8080/auth/realms/rlnk",
            ),
            (
                "KEYCLOAK_JWKS_URL",
                "http://keycloak:8080/auth/realms/rlnk/protocol/openid-connect/certs/",
            ),
            (
                "CORS_ALLOWED_ORIGINS",
                " http://localhost:5173/ , https://admin.rlnk.test ",
            ),
        ])
        .expect("config should load");

        let keycloak = config
            .keycloak
            .as_ref()
            .expect("keycloak should be enabled");
        assert_eq!(
            keycloak.jwks_url,
            "http://keycloak:8080/auth/realms/rlnk/protocol/openid-connect/certs"
        );
        assert_eq!(
            config.cors_allowed_origins,
            vec!["http://localhost:5173", "https://admin.rlnk.test"]
        );
    }

    #[test]
    fn from_pairs_should_reject_invalid_keycloak_issuer_and_cors_origin() {
        let issuer_error = AppConfig::from_pairs([
            ("MONGO_URI", "mongodb://localhost:27017"),
            ("APP_KEY", "secret"),
            ("APP_HOSTNAME", "https://rlnk.test"),
            ("KEYCLOAK_ISSUER_URL", "ftp://auth.rlnk.test/realms/rlnk"),
        ])
        .expect_err("non-http issuer should fail");
        assert_eq!(
            issuer_error.to_string(),
            "invalid environment variable KEYCLOAK_ISSUER_URL: must use http or https"
        );

        let cors_error = AppConfig::from_pairs([
            ("MONGO_URI", "mongodb://localhost:27017"),
            ("APP_KEY", "secret"),
            ("APP_HOSTNAME", "https://rlnk.test"),
            ("CORS_ALLOWED_ORIGINS", "not-a-url"),
        ])
        .expect_err("invalid CORS origin should fail");
        assert!(
            cors_error
                .to_string()
                .starts_with("invalid environment variable CORS_ALLOWED_ORIGINS:")
        );
    }

    #[test]
    fn from_pairs_should_allow_disabling_access_cache() {
        let config = AppConfig::from_pairs([
            ("MONGO_URI", "mongodb://localhost:27017"),
            ("APP_KEY", "secret"),
            ("APP_HOSTNAME", "https://rlnk.test"),
            ("ACCESS_CACHE_SIZE", "0"),
        ])
        .expect("config should load");

        assert_eq!(config.access_cache_size, 0);
    }

    #[test]
    fn from_pairs_should_parse_mongo_and_flush_tuning() {
        let config = AppConfig::from_pairs([
            ("MONGO_URI", "mongodb://localhost:27017"),
            ("APP_KEY", "secret"),
            ("APP_HOSTNAME", "https://rlnk.test"),
            ("ACCESS_STATS_FLUSH_INTERVAL_MS", "250"),
            ("MONGO_MAX_POOL_SIZE", "32"),
            ("MONGO_CONNECT_TIMEOUT_MS", "2000"),
            ("MONGO_SERVER_SELECTION_TIMEOUT_MS", "3000"),
        ])
        .expect("config should load");

        assert_eq!(
            config.access_stats_flush_interval,
            Duration::from_millis(250)
        );
        assert_eq!(config.mongo_max_pool_size, Some(32));
        assert_eq!(
            config.mongo_connect_timeout,
            Some(Duration::from_millis(2000))
        );
        assert_eq!(
            config.mongo_server_selection_timeout,
            Some(Duration::from_millis(3000))
        );
    }

    #[test]
    fn from_pairs_should_trim_trailing_slash_from_app_hostname() {
        let config = AppConfig::from_pairs([
            ("MONGO_URI", "mongodb://localhost:27017"),
            ("APP_KEY", "secret"),
            ("APP_HOSTNAME", "https://rlnk.test/"),
        ])
        .expect("config should load");

        assert_eq!(config.app_hostname, "https://rlnk.test");
    }

    #[test]
    fn from_pairs_should_return_error_when_required_variable_is_missing() {
        let error =
            AppConfig::from_pairs([("APP_KEY", "secret"), ("APP_HOSTNAME", "https://rlnk.test")])
                .expect_err("missing MONGO_URI should fail");

        assert_eq!(
            error.to_string(),
            "missing required environment variable MONGO_URI"
        );
    }

    #[test]
    fn from_pairs_should_return_error_when_hash_length_is_zero() {
        let error = AppConfig::from_pairs([
            ("MONGO_URI", "mongodb://localhost:27017"),
            ("APP_KEY", "secret"),
            ("APP_HOSTNAME", "https://rlnk.test"),
            ("HASH_LENGTH", "0"),
        ])
        .expect_err("zero hash length should fail");

        assert_eq!(
            error.to_string(),
            "invalid environment variable HASH_LENGTH: must be greater than zero"
        );
    }
}
