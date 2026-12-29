//! Keycloak OIDC JWT verification backed by cached JWKS documents.

use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, Instant},
};

use jsonwebtoken::{
    Algorithm, DecodingKey, Validation, decode, decode_header,
    jwk::{Jwk, JwkSet},
};
use serde::{Deserialize, Serialize};
use tokio::sync::RwLock;

use crate::{config::KeycloakConfig, error::AppError};

const JWKS_FETCH_TIMEOUT: Duration = Duration::from_secs(5);
const JWKS_REFRESH_COOLDOWN: Duration = Duration::from_secs(10);

/// Role container claim emitted by Keycloak (`realm_access` and `resource_access`).
#[derive(Clone, Debug, Default, Deserialize, Serialize, Eq, PartialEq)]
pub struct RoleAccess {
    #[serde(default)]
    pub roles: Vec<String>,
}

/// Verified JWT claims extracted from a Keycloak access token.
#[derive(Clone, Debug, Deserialize, Serialize)]
pub struct KeycloakClaims {
    pub sub: String,
    #[serde(default)]
    pub preferred_username: Option<String>,
    #[serde(default)]
    pub email: Option<String>,
    pub iss: String,
    pub exp: u64,
    #[serde(default)]
    pub azp: Option<String>,
    #[serde(default)]
    pub realm_access: Option<RoleAccess>,
    #[serde(default)]
    pub resource_access: HashMap<String, RoleAccess>,
}

impl KeycloakClaims {
    /// Returns true if the role exists in `realm_access` or any `resource_access` entry.
    pub fn has_role(&self, role: &str) -> bool {
        if self
            .realm_access
            .as_ref()
            .is_some_and(|access| access.roles.iter().any(|item| item == role))
        {
            return true;
        }

        self.resource_access
            .values()
            .any(|access| access.roles.iter().any(|item| item == role))
    }
}

#[derive(Debug, Default)]
struct JwksCache {
    keys: Vec<Jwk>,
    fetched_at: Option<Instant>,
    last_refresh_attempt: Option<Instant>,
}

struct KeycloakVerifierInner {
    config: KeycloakConfig,
    http_client: reqwest::Client,
    cache: RwLock<JwksCache>,
}

/// Verifies Keycloak-issued JWTs against a cached JWKS endpoint.
#[derive(Clone)]
pub struct KeycloakVerifier {
    inner: Arc<KeycloakVerifierInner>,
}

impl KeycloakVerifier {
    /// Create a verifier that fetches signing keys from `config.jwks_url`.
    pub fn new(config: KeycloakConfig) -> Self {
        Self {
            inner: Arc::new(KeycloakVerifierInner {
                config,
                http_client: reqwest::Client::new(),
                cache: RwLock::new(JwksCache::default()),
            }),
        }
    }

    /// Create a verifier pre-populated with static JWKS data (useful for tests).
    pub fn with_static_jwks(config: KeycloakConfig, jwk_set: JwkSet) -> Self {
        let now = Instant::now();
        Self {
            inner: Arc::new(KeycloakVerifierInner {
                config,
                http_client: reqwest::Client::new(),
                cache: RwLock::new(JwksCache {
                    keys: jwk_set.keys,
                    fetched_at: Some(now),
                    last_refresh_attempt: Some(now),
                }),
            }),
        }
    }

    /// Verify a bearer JWT signature, standard claims, and optional required role.
    pub async fn verify_token(&self, token: &str) -> Result<KeycloakClaims, AppError> {
        let header = decode_header(token).map_err(|error| {
            tracing::debug!(%error, "failed to decode JWT header");
            AppError::Unauthorized
        })?;

        if !is_allowed_algorithm(header.alg) {
            tracing::debug!(alg = ?header.alg, "rejected disallowed JWT algorithm");
            return Err(AppError::Unauthorized);
        }

        let jwk = self.resolve_jwk(header.kid.as_deref()).await?;
        let decoding_key = DecodingKey::from_jwk(&jwk).map_err(|error| {
            tracing::debug!(%error, "failed to construct decoding key from JWK");
            AppError::Unauthorized
        })?;

        let mut validation = Validation::new(header.alg);
        validation.set_issuer(&[self.inner.config.issuer_url.as_str()]);
        validation.validate_exp = true;
        match self.inner.config.audience.as_deref() {
            Some(audience) => validation.set_audience(&[audience]),
            None => validation.validate_aud = false,
        }

        let token_data =
            decode::<KeycloakClaims>(token, &decoding_key, &validation).map_err(|error| {
                tracing::debug!(%error, "JWT verification failed");
                AppError::Unauthorized
            })?;

        if let Some(required_role) = self.inner.config.required_role.as_deref()
            && !token_data.claims.has_role(required_role)
        {
            return Err(AppError::Forbidden);
        }

        Ok(token_data.claims)
    }

    async fn resolve_jwk(&self, kid: Option<&str>) -> Result<Jwk, AppError> {
        let now = Instant::now();
        let needs_refresh = {
            let cache = self.inner.cache.read().await;
            let expired = cache.fetched_at.is_none_or(|fetched| {
                now.saturating_duration_since(fetched) >= self.inner.config.jwks_cache_ttl
            });
            if !expired && let Some(jwk) = find_jwk(&cache.keys, kid) {
                return Ok(jwk.clone());
            }
            expired || can_attempt_refresh(&cache, now)
        };

        if needs_refresh {
            self.refresh_jwks().await?;
        }

        let cache = self.inner.cache.read().await;
        find_jwk(&cache.keys, kid).cloned().ok_or_else(|| {
            tracing::debug!(?kid, "no matching JWK found for token");
            AppError::Unauthorized
        })
    }

    async fn refresh_jwks(&self) -> Result<(), AppError> {
        let mut cache = self.inner.cache.write().await;
        let now = Instant::now();
        let expired = cache.fetched_at.is_none_or(|fetched| {
            now.saturating_duration_since(fetched) >= self.inner.config.jwks_cache_ttl
        });
        if !expired && !can_attempt_refresh(&cache, now) {
            return Ok(());
        }

        cache.last_refresh_attempt = Some(now);
        let response = self
            .inner
            .http_client
            .get(&self.inner.config.jwks_url)
            .timeout(JWKS_FETCH_TIMEOUT)
            .send()
            .await
            .map_err(|error| {
                tracing::debug!(%error, "failed to fetch Keycloak JWKS");
                AppError::Unauthorized
            })?;

        if !response.status().is_success() {
            tracing::debug!(status = %response.status(), "Keycloak JWKS endpoint returned non-success");
            return Err(AppError::Unauthorized);
        }

        let jwk_set = response.json::<JwkSet>().await.map_err(|error| {
            tracing::debug!(%error, "failed to parse Keycloak JWKS response");
            AppError::Unauthorized
        })?;

        cache.keys = jwk_set.keys;
        cache.fetched_at = Some(Instant::now());
        Ok(())
    }
}

fn can_attempt_refresh(cache: &JwksCache, now: Instant) -> bool {
    cache
        .last_refresh_attempt
        .is_none_or(|attempt| now.saturating_duration_since(attempt) >= JWKS_REFRESH_COOLDOWN)
}

fn find_jwk<'a>(keys: &'a [Jwk], kid: Option<&str>) -> Option<&'a Jwk> {
    if let Some(kid) = kid {
        return keys
            .iter()
            .find(|key| key.common.key_id.as_deref() == Some(kid));
    }
    keys.first()
}

fn is_allowed_algorithm(alg: Algorithm) -> bool {
    matches!(
        alg,
        Algorithm::RS256
            | Algorithm::RS384
            | Algorithm::RS512
            | Algorithm::ES256
            | Algorithm::ES384
            | Algorithm::PS256
            | Algorithm::PS384
            | Algorithm::PS512
            | Algorithm::EdDSA
    )
}

#[cfg(test)]
mod tests {
    use std::{
        collections::HashMap,
        time::{Duration, SystemTime, UNIX_EPOCH},
    };

    use axum::{Json, Router, routing::get};
    use jsonwebtoken::{Algorithm, EncodingKey, Header, encode, jwk::JwkSet};
    use serde::Serialize;
    use tokio::net::TcpListener;

    use super::{KeycloakVerifier, RoleAccess};
    use crate::{config::KeycloakConfig, error::AppError};

    // Throwaway 2048-bit RSA test keypair (used strictly in unit tests).
    const TEST_PRIVATE_KEY_PEM: &str = "-----BEGIN PRIVATE KEY-----
MIIEvAIBADANBgkqhkiG9w0BAQEFAASCBKYwggSiAgEAAoIBAQD401zbvF8cGbOf
RNdmQ+O8AJ49FAomngLwiqdv49qnFqeL8JCNdP6YexFrf8e45dvHOBznkUnqxitX
vpE9E3z1DEmq3T+EQ+SoRonzICcVnd8kkjjhkPZwrewkCxRpjRVqfy6Jia+tf4c7
xDkP3I0jbg6wRo4joy7zG7pFT50W/Dt/2xXGs/p5bFTOMcfSOaQn4JX2p5y/QCUr
ib6ZsprmRP22L7/ZeYj6Cx1bx86XcKSFhIg8OBx4t+LOUbuQHMJlgFMpLIIsWtKR
hx7onJtv/CLlR2WzrjSnnXItvyZLHih2W+dn0xEbV8qSSLNrPZV+PHwjxG8NXGq4
dwCf2iH1AgMBAAECggEAEjreD0VGTJc/dzhCdb4clb4P2da5hanG+luWN9bgQqSg
wtptpMeBDafal18lwVCp4Pcl+vtEiJxbOZL/LhPa8FMlpIyQJj8ZJhEA81yUMHvA
CPxjiXcm7wt3BQ8AwFjzTDmkLbR2OAZjYIgYTCay+nkKP3Tz3f2LJ4mNBJ34GuJb
9/lNLHK/SGTdU1mG3XmQkQ1XAa1wEOHHKVDCJtMWJ0Y7ftL4/UD10/GtVXO/Aw7+
O1GSAItbNpABSr0PPN8INGNEoPEW8kMY3AulRmRJ27jmbpl6iRSeunU3PQRYNMCz
AkTs/DGSB++MJvZLdLt/wRiGbuo5kxz6NDsUvkjcYwKBgQD9zOdU0P+YlVjCsUG6
LZjjAl5pnvePZ0aa3aVxVtnLoc8rkZdkHyttB/5cebZf1xr/Xfbqr3OJmLuYbuYG
w5Gv0/o62Zdeobwe2SAz5D2IeYmmiZwewRAprIk0EzzNSyNGnwUVm78wYyyHpw48
ad2RosT4/EChs3WQui2J2hdJywKBgQD6+2v5mG5rKRZHN+Wr94MwLBkcDakU0U4f
9YzkEBp4ZTPoNom0x/vIq4L35iR+yIuIZnNkp6Wi5qNyL/M9Da6M/ODdn+tN9nos
csUqMgHPVHUXDnHSO//czew+n9K17PpIIYGQ4LVPCAGrchiBqtFd9RjmfIvoJsSv
b31efnHLPwKBgCAxcpJ+pD09jHG9vEGacQ8yiLlLEcnd5sXUIZ070AqVbsru/84S
aha9cdVXFvwXM/R6fcyNDtHATuNqBcGL4xnzgIUgfqPhThR3pC8Q34FFMWGviN8Z
zCwNF6ZEXm0H/+SAXUu9YsYHfmmCljqxjwpfJC8VCDm6osoF46rdwCB7AoGAOXek
K4xpjAPmY/w6jHuqADe4sCG4m1mph8vTrMy7IuIZVoxWT5yS3EnZPSXnKViGCn9a
4Ks6U+h3eEfebBZb51BntJdPa5SKOO82kgjNPUnbXaIjEb5HQams9FHoD1vpmuaB
Ikkxep0ctML1NYuFUPwz7WKLLmbiFkFy9VYCfEUCgYBNICAMcJl7wfXcng5PNaw9
ph26GH+BCqlGyoaWuEjK0rGzUqO5RM7KfG+eVuoq3IiUSOtvOxhDLzknG1rFFc0+
1/Fnnceg0l6O8O0aCCWfCjJ9Y2zXSaWa+gTSdJIzdL9emJFJP0Jv/6z9IlQC4n51
Q7gWd5KlYBrUHMDaWfJWBA==
-----END PRIVATE KEY-----";
    const TEST_MODULUS_N: &str = "-NNc27xfHBmzn0TXZkPjvACePRQKJp4C8Iqnb-Papxani_CQjXT-mHsRa3_HuOXbxzgc55FJ6sYrV76RPRN89QxJqt0_hEPkqEaJ8yAnFZ3fJJI44ZD2cK3sJAsUaY0Van8uiYmvrX-HO8Q5D9yNI24OsEaOI6Mu8xu6RU-dFvw7f9sVxrP6eWxUzjHH0jmkJ-CV9qecv0AlK4m-mbKa5kT9ti-_2XmI-gsdW8fOl3CkhYSIPDgceLfizlG7kBzCZYBTKSyCLFrSkYce6Jybb_wi5Udls640p51yLb8mSx4odlvnZ9MRG1fKkkizaz2Vfjx8I8RvDVxquHcAn9oh9Q";
    const TEST_EXPONENT_E: &str = "AQAB";
    const TEST_KID: &str = "test-kid-1";
    const TEST_ISSUER: &str = "https://auth.rlnk.test/realms/rlnk";

    #[derive(Serialize)]
    struct TestClaims<'a> {
        sub: &'a str,
        preferred_username: &'a str,
        iss: &'a str,
        aud: &'a str,
        exp: u64,
        realm_access: RoleAccess,
        resource_access: HashMap<String, RoleAccess>,
    }

    fn test_jwk_set() -> JwkSet {
        serde_json::from_value(serde_json::json!({
            "keys": [{
                "kty": "RSA",
                "kid": TEST_KID,
                "use": "sig",
                "alg": "RS256",
                "n": TEST_MODULUS_N,
                "e": TEST_EXPONENT_E,
            }]
        }))
        .expect("test JWKS should parse")
    }

    fn test_config(jwks_url: String) -> KeycloakConfig {
        KeycloakConfig {
            issuer_url: TEST_ISSUER.to_owned(),
            jwks_url,
            audience: Some("rlnk-admin".to_owned()),
            required_role: Some("rlnk-admin".to_owned()),
            jwks_cache_ttl: Duration::from_secs(300),
        }
    }

    fn unix_now() -> u64 {
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .expect("clock should be valid")
            .as_secs()
    }

    fn sign_token(iss: &str, aud: &str, exp: u64, roles: Vec<&str>) -> String {
        let mut header = Header::new(Algorithm::RS256);
        header.kid = Some(TEST_KID.to_owned());
        let claims = TestClaims {
            sub: "user-123",
            preferred_username: "admin",
            iss,
            aud,
            exp,
            realm_access: RoleAccess {
                roles: roles.into_iter().map(str::to_owned).collect(),
            },
            resource_access: HashMap::new(),
        };
        let key = EncodingKey::from_rsa_pem(TEST_PRIVATE_KEY_PEM.as_bytes())
            .expect("test private key should load");
        encode(&header, &claims, &key).expect("test token should sign")
    }

    #[tokio::test]
    async fn verify_token_should_accept_valid_rs256_token_with_required_role() {
        let verifier = KeycloakVerifier::with_static_jwks(
            test_config("https://unused.local/certs".to_owned()),
            test_jwk_set(),
        );
        let token = sign_token(
            TEST_ISSUER,
            "rlnk-admin",
            unix_now() + 300,
            vec!["rlnk-admin"],
        );

        let claims = verifier
            .verify_token(&token)
            .await
            .expect("valid token should verify");
        assert_eq!(claims.sub, "user-123");
        assert_eq!(claims.preferred_username.as_deref(), Some("admin"));
    }

    #[tokio::test]
    async fn verify_token_should_reject_expired_token() {
        let verifier = KeycloakVerifier::with_static_jwks(
            test_config("https://unused.local/certs".to_owned()),
            test_jwk_set(),
        );
        let token = sign_token(
            TEST_ISSUER,
            "rlnk-admin",
            unix_now() - 120,
            vec!["rlnk-admin"],
        );

        let error = verifier
            .verify_token(&token)
            .await
            .expect_err("expired token should fail");
        assert!(matches!(error, AppError::Unauthorized));
    }

    #[tokio::test]
    async fn verify_token_should_reject_wrong_issuer() {
        let verifier = KeycloakVerifier::with_static_jwks(
            test_config("https://unused.local/certs".to_owned()),
            test_jwk_set(),
        );
        let token = sign_token(
            "https://evil.example/realms/rlnk",
            "rlnk-admin",
            unix_now() + 300,
            vec!["rlnk-admin"],
        );

        let error = verifier
            .verify_token(&token)
            .await
            .expect_err("wrong issuer should fail");
        assert!(matches!(error, AppError::Unauthorized));
    }

    #[tokio::test]
    async fn verify_token_should_reject_wrong_audience() {
        let verifier = KeycloakVerifier::with_static_jwks(
            test_config("https://unused.local/certs".to_owned()),
            test_jwk_set(),
        );
        let token = sign_token(
            TEST_ISSUER,
            "other-client",
            unix_now() + 300,
            vec!["rlnk-admin"],
        );

        let error = verifier
            .verify_token(&token)
            .await
            .expect_err("wrong audience should fail");
        assert!(matches!(error, AppError::Unauthorized));
    }

    #[tokio::test]
    async fn verify_token_should_return_forbidden_when_required_role_is_missing() {
        let verifier = KeycloakVerifier::with_static_jwks(
            test_config("https://unused.local/certs".to_owned()),
            test_jwk_set(),
        );
        let token = sign_token(TEST_ISSUER, "rlnk-admin", unix_now() + 300, vec!["viewer"]);

        let error = verifier
            .verify_token(&token)
            .await
            .expect_err("missing role should be forbidden");
        assert!(matches!(error, AppError::Forbidden));
    }

    #[tokio::test]
    async fn verify_token_should_reject_tampered_signature() {
        let verifier = KeycloakVerifier::with_static_jwks(
            test_config("https://unused.local/certs".to_owned()),
            test_jwk_set(),
        );
        let token = sign_token(
            TEST_ISSUER,
            "rlnk-admin",
            unix_now() + 300,
            vec!["rlnk-admin"],
        );
        let tampered = format!("{token}x");

        let error = verifier
            .verify_token(&tampered)
            .await
            .expect_err("tampered token should fail");
        assert!(matches!(error, AppError::Unauthorized));
    }

    #[tokio::test]
    async fn verify_token_should_fetch_jwks_from_http_endpoint() {
        let jwks = test_jwk_set();
        let router = Router::new().route(
            "/certs",
            get(move || {
                let jwks = jwks.clone();
                async move { Json(jwks) }
            }),
        );
        let listener = TcpListener::bind("127.0.0.1:0")
            .await
            .expect("ephemeral port should bind");
        let addr = listener.local_addr().expect("local addr should exist");
        let server = tokio::spawn(async move {
            let _ = axum::serve(listener, router).await;
        });

        let verifier = KeycloakVerifier::new(test_config(format!("http://{addr}/certs")));
        let token = sign_token(
            TEST_ISSUER,
            "rlnk-admin",
            unix_now() + 300,
            vec!["rlnk-admin"],
        );

        let claims = verifier
            .verify_token(&token)
            .await
            .expect("token verified via HTTP JWKS");
        assert_eq!(claims.sub, "user-123");

        server.abort();
    }
}
