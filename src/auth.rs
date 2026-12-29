//! Authorization helpers supporting static `APP_KEY` Bearer tokens and Keycloak JWTs.

use axum::http::HeaderMap;
use subtle::ConstantTimeEq;

use crate::{error::AppError, oidc::KeycloakVerifier};

/// Validate the configured static API key bearer token.
pub fn authorize(headers: &HeaderMap, expected_key: &str) -> Result<(), AppError> {
    match extract_bearer_token(headers) {
        Some(token) if constant_time_eq(token.as_bytes(), expected_key.as_bytes()) => Ok(()),
        _ => Err(AppError::Unauthorized),
    }
}

/// Validate a request using either the static `APP_KEY` or a Keycloak JWT.
pub async fn authorize_request(
    headers: &HeaderMap,
    expected_key: &str,
    keycloak: Option<&KeycloakVerifier>,
) -> Result<(), AppError> {
    let token = extract_bearer_token(headers).ok_or(AppError::Unauthorized)?;

    if constant_time_eq(token.as_bytes(), expected_key.as_bytes()) {
        return Ok(());
    }

    let Some(verifier) = keycloak else {
        return Err(AppError::Unauthorized);
    };

    verifier.verify_token(token).await.map(|_| ())
}

fn extract_bearer_token(headers: &HeaderMap) -> Option<&str> {
    let header = headers
        .get(axum::http::header::AUTHORIZATION)
        .and_then(|value| value.to_str().ok())?;
    let (scheme, token) = header.split_once(' ')?;
    if scheme.eq_ignore_ascii_case("Bearer") && !token.is_empty() {
        Some(token)
    } else {
        None
    }
}

fn constant_time_eq(left: &[u8], right: &[u8]) -> bool {
    if left.len() != right.len() {
        let _ = left.ct_eq(left);
        return false;
    }
    bool::from(left.ct_eq(right))
}

#[cfg(test)]
mod tests {
    use axum::http::{HeaderMap, HeaderValue, header::AUTHORIZATION};

    use super::authorize;

    #[test]
    fn authorize_should_accept_matching_bearer_token() {
        let mut headers = HeaderMap::new();
        headers.insert(AUTHORIZATION, HeaderValue::from_static("Bearer secret"));

        let result = authorize(&headers, "secret");

        assert!(result.is_ok());
    }

    #[test]
    fn authorize_should_accept_case_insensitive_bearer_scheme() {
        let mut headers = HeaderMap::new();
        headers.insert(AUTHORIZATION, HeaderValue::from_static("bearer secret"));

        let result = authorize(&headers, "secret");

        assert!(result.is_ok());
    }

    #[test]
    fn authorize_should_reject_raw_key_header() {
        let mut headers = HeaderMap::new();
        headers.insert(AUTHORIZATION, HeaderValue::from_static("secret"));

        let result = authorize(&headers, "secret");

        assert_eq!(
            result.expect_err("raw key should fail").to_string(),
            "invalid authorization header"
        );
    }

    #[test]
    fn authorize_should_reject_wrong_authorization_scheme() {
        let mut headers = HeaderMap::new();
        headers.insert(AUTHORIZATION, HeaderValue::from_static("Basic secret"));

        let result = authorize(&headers, "secret");

        assert_eq!(
            result.expect_err("wrong scheme should fail").to_string(),
            "invalid authorization header"
        );
    }

    #[test]
    fn authorize_should_reject_missing_header() {
        let result = authorize(&HeaderMap::new(), "secret");

        assert_eq!(
            result.expect_err("missing header should fail").to_string(),
            "invalid authorization header"
        );
    }
}
