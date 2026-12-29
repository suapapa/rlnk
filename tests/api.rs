use std::{
    collections::HashMap,
    sync::Arc,
    time::{Duration, SystemTime, UNIX_EPOCH},
};

use axum::{
    Router,
    body::{Body, to_bytes},
    http::{Request, StatusCode, header},
};
use jsonwebtoken::{Algorithm, EncodingKey, Header, encode, jwk::JwkSet};
use rlnk::{
    config::{AppConfig, KeycloakConfig},
    http::{AppState, app},
    model::{CreateLinkResponse, PaginatedLinkStatsResponse},
    oidc::{KeycloakVerifier, RoleAccess},
    store::MemoryLinkStore,
};
use serde::Serialize;
use serde::de::DeserializeOwned;
use tower::ServiceExt;

const TEST_APP_KEY: &str = "test-key";
const TEST_AUTHORIZATION: &str = "Bearer test-key";
const TEST_KEYCLOAK_ISSUER: &str = "https://auth.rlnk.test/realms/rlnk";
const TEST_KEYCLOAK_AUDIENCE: &str = "rlnk-admin";
const TEST_KEYCLOAK_KID: &str = "api-test-kid";
const TEST_CORS_ORIGIN: &str = "http://localhost:5173";

// Throwaway 2048-bit RSA test keypair (used strictly in integration tests).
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

#[derive(Serialize)]
struct JwtClaims<'a> {
    sub: &'a str,
    preferred_username: &'a str,
    iss: &'a str,
    aud: &'a str,
    exp: u64,
    realm_access: RoleAccess,
    resource_access: HashMap<String, RoleAccess>,
}

fn test_app() -> Router {
    test_app_with_cache_size("1024")
}

fn test_app_with_cache_size(access_cache_size: &str) -> Router {
    let config = Arc::new(
        AppConfig::from_pairs([
            ("MONGO_URI", "mongodb://localhost:27017"),
            ("APP_KEY", TEST_APP_KEY),
            ("APP_HOSTNAME", "https://rlnk.test"),
            ("ACCESS_CACHE_SIZE", access_cache_size),
        ])
        .expect("test config should load"),
    );

    app(AppState::new(config, MemoryLinkStore::new()))
}

fn test_app_with_keycloak() -> Router {
    let config = Arc::new(
        AppConfig::from_pairs([
            ("MONGO_URI", "mongodb://localhost:27017"),
            ("APP_KEY", TEST_APP_KEY),
            ("APP_HOSTNAME", "https://rlnk.test"),
            ("KEYCLOAK_ISSUER_URL", TEST_KEYCLOAK_ISSUER),
            ("KEYCLOAK_AUDIENCE", TEST_KEYCLOAK_AUDIENCE),
            ("KEYCLOAK_REQUIRED_ROLE", "rlnk-admin"),
            ("CORS_ALLOWED_ORIGINS", TEST_CORS_ORIGIN),
        ])
        .expect("test config should load"),
    );
    let jwks: JwkSet = serde_json::from_value(serde_json::json!({
        "keys": [{
            "kty": "RSA",
            "kid": TEST_KEYCLOAK_KID,
            "use": "sig",
            "alg": "RS256",
            "n": TEST_MODULUS_N,
            "e": TEST_EXPONENT_E,
        }]
    }))
    .expect("test JWKS should parse");
    let verifier = KeycloakVerifier::with_static_jwks(
        KeycloakConfig {
            issuer_url: TEST_KEYCLOAK_ISSUER.to_owned(),
            jwks_url: format!("{TEST_KEYCLOAK_ISSUER}/protocol/openid-connect/certs"),
            audience: Some(TEST_KEYCLOAK_AUDIENCE.to_owned()),
            required_role: Some("rlnk-admin".to_owned()),
            jwks_cache_ttl: Duration::from_secs(300),
        },
        jwks,
    );

    app(AppState::with_keycloak_verifier(
        config,
        MemoryLinkStore::new(),
        verifier,
    ))
}

fn sign_test_jwt(iss: &str, roles: Vec<&str>) -> String {
    let exp = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .expect("clock should be valid")
        .as_secs()
        + 300;
    let mut header = Header::new(Algorithm::RS256);
    header.kid = Some(TEST_KEYCLOAK_KID.to_owned());
    let claims = JwtClaims {
        sub: "user-42",
        preferred_username: "admin",
        iss,
        aud: TEST_KEYCLOAK_AUDIENCE,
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

async fn create_link(app: &Router, body: &'static str) -> CreateLinkResponse {
    let create_response = app
        .clone()
        .oneshot(authed_request("POST", "/gen", Body::from(body)))
        .await
        .expect("create request should complete");
    assert_eq!(create_response.status(), StatusCode::OK);

    read_json(create_response).await
}

fn authed_request(method: &str, uri: &str, body: Body) -> Request<Body> {
    Request::builder()
        .method(method)
        .uri(uri)
        .header(header::AUTHORIZATION, TEST_AUTHORIZATION)
        .header(header::CONTENT_TYPE, "application/json")
        .body(body)
        .expect("request should build")
}

async fn read_json<T>(response: axum::response::Response) -> T
where
    T: DeserializeOwned,
{
    let bytes = to_bytes(response.into_body(), usize::MAX)
        .await
        .expect("body should read");
    serde_json::from_slice(&bytes).expect("body should deserialize")
}

#[tokio::test]
async fn post_gen_should_reject_raw_authorization_key() {
    let response = test_app()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/gen")
                .header(header::AUTHORIZATION, TEST_APP_KEY)
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(r#"{"url":"https://example.com"}"#))
                .expect("request should build"),
        )
        .await
        .expect("request should complete");

    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn post_gen_should_reject_missing_authorization_header() {
    let response = test_app()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/gen")
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(r#"{"url":"https://example.com"}"#))
                .expect("request should build"),
        )
        .await
        .expect("request should complete");

    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn get_hash_should_redirect_and_update_stats_after_link_is_created() {
    let app = test_app();

    let created_link = create_link(&app, r#"{"url":"https://example.com/path","ttl":"10m"}"#).await;

    let redirect_response = app
        .clone()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri(format!("/{}", created_link.hash))
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("redirect request should complete");
    assert_eq!(redirect_response.status(), StatusCode::TEMPORARY_REDIRECT);
    assert_eq!(
        redirect_response.headers().get(header::LOCATION),
        Some(&header::HeaderValue::from_static(
            "https://example.com/path"
        ))
    );

    let stats_response = app
        .oneshot(authed_request("GET", "/stat", Body::empty()))
        .await
        .expect("stats request should complete");
    assert_eq!(stats_response.status(), StatusCode::OK);
    let stats: PaginatedLinkStatsResponse = read_json(stats_response).await;

    assert_eq!(stats.total, 1);
    assert_eq!(stats.items.len(), 1);
    assert_eq!(stats.items[0].hash, created_link.hash);
    assert_eq!(stats.items[0].access_count, 1);
    assert!(stats.items[0].last_accessed_at.is_some());
}

#[tokio::test]
async fn get_hash_should_update_stats_when_recent_access_cache_hits() {
    let app = test_app_with_cache_size("1");
    let created_link = create_link(&app, r#"{"url":"https://example.com/cached"}"#).await;

    for _ in 0..2 {
        let response = app
            .clone()
            .oneshot(
                Request::builder()
                    .method("GET")
                    .uri(format!("/{}", created_link.hash))
                    .body(Body::empty())
                    .expect("request should build"),
            )
            .await
            .expect("redirect request should complete");
        assert_eq!(response.status(), StatusCode::TEMPORARY_REDIRECT);
    }

    let stats_response = app
        .oneshot(authed_request("GET", "/stat", Body::empty()))
        .await
        .expect("stats request should complete");
    let stats: PaginatedLinkStatsResponse = read_json(stats_response).await;

    assert_eq!(stats.total, 1);
    assert_eq!(stats.items[0].access_count, 2);
}

#[tokio::test]
async fn delete_hash_should_remove_link_and_make_follow_up_lookup_fail() {
    let app = test_app();

    let created_link = create_link(&app, r#"{"url":"https://example.com/delete-me"}"#).await;

    let delete_response = app
        .clone()
        .oneshot(authed_request(
            "DELETE",
            &format!("/{}", created_link.hash),
            Body::empty(),
        ))
        .await
        .expect("delete request should complete");
    assert_eq!(delete_response.status(), StatusCode::NO_CONTENT);

    let lookup_response = app
        .oneshot(
            Request::builder()
                .method("GET")
                .uri(format!("/{}", created_link.hash))
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("lookup request should complete");

    assert_eq!(lookup_response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn delete_hash_should_invalidate_recent_access_cache() {
    let app = test_app_with_cache_size("1");
    let created_link = create_link(&app, r#"{"url":"https://example.com/delete-cached"}"#).await;

    let warm_response = app
        .clone()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri(format!("/{}", created_link.hash))
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("warm request should complete");
    assert_eq!(warm_response.status(), StatusCode::TEMPORARY_REDIRECT);

    let delete_response = app
        .clone()
        .oneshot(authed_request(
            "DELETE",
            &format!("/{}", created_link.hash),
            Body::empty(),
        ))
        .await
        .expect("delete request should complete");
    assert_eq!(delete_response.status(), StatusCode::NO_CONTENT);

    let lookup_response = app
        .oneshot(
            Request::builder()
                .method("GET")
                .uri(format!("/{}", created_link.hash))
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("lookup request should complete");

    assert_eq!(lookup_response.status(), StatusCode::NOT_FOUND);
}

#[tokio::test]
async fn get_stat_should_reject_missing_authorization_header() {
    let response = test_app()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/stat")
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("request should complete");

    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn healthz_should_return_ok_without_auth() {
    let response = test_app()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/healthz")
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("request should complete");

    assert_eq!(response.status(), StatusCode::OK);
    let body: serde_json::Value = read_json(response).await;
    assert_eq!(body["status"], "ok");
}

#[tokio::test]
async fn readyz_should_return_ready_without_auth() {
    let response = test_app()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/readyz")
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("request should complete");

    assert_eq!(response.status(), StatusCode::OK);
    let body: serde_json::Value = read_json(response).await;
    assert_eq!(body["status"], "ready");
    assert_eq!(body["database"], "connected");
}

#[tokio::test]
async fn metrics_should_return_prometheus_text_without_auth() {
    let response = test_app()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/metrics")
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("request should complete");

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response
            .headers()
            .get(header::CONTENT_TYPE)
            .and_then(|v| v.to_str().ok()),
        Some("text/plain; version=0.0.4; charset=utf-8")
    );

    let bytes = to_bytes(response.into_body(), usize::MAX)
        .await
        .expect("body should read");
    let text = String::from_utf8(bytes.to_vec()).expect("body should be utf8");
    assert!(text.contains("rlnk_http_requests_total"));
    assert!(text.contains("rlnk_redirects_total"));
}

#[tokio::test]
async fn get_stat_should_support_limit_and_offset_pagination() {
    let app = test_app();

    let link1 = create_link(&app, r#"{"url":"https://example.com/one"}"#).await;
    tokio::time::sleep(std::time::Duration::from_millis(5)).await;
    let link2 = create_link(&app, r#"{"url":"https://example.com/two"}"#).await;
    tokio::time::sleep(std::time::Duration::from_millis(5)).await;
    let link3 = create_link(&app, r#"{"url":"https://example.com/three"}"#).await;

    // First page with limit 2
    let page1_response = app
        .clone()
        .oneshot(authed_request(
            "GET",
            "/stat?limit=2&offset=0",
            Body::empty(),
        ))
        .await
        .expect("page1 request should complete");
    assert_eq!(page1_response.status(), StatusCode::OK);
    let page1: PaginatedLinkStatsResponse = read_json(page1_response).await;

    assert_eq!(page1.total, 3);
    assert_eq!(page1.limit, 2);
    assert_eq!(page1.offset, 0);
    assert_eq!(page1.items.len(), 2);
    assert_eq!(page1.items[0].hash, link3.hash);
    assert_eq!(page1.items[1].hash, link2.hash);

    // Second page with offset 2
    let page2_response = app
        .oneshot(authed_request(
            "GET",
            "/stat?limit=2&offset=2",
            Body::empty(),
        ))
        .await
        .expect("page2 request should complete");
    assert_eq!(page2_response.status(), StatusCode::OK);
    let page2: PaginatedLinkStatsResponse = read_json(page2_response).await;

    assert_eq!(page2.total, 3);
    assert_eq!(page2.limit, 2);
    assert_eq!(page2.offset, 2);
    assert_eq!(page2.items.len(), 1);
    assert_eq!(page2.items[0].hash, link1.hash);
}

#[tokio::test]
async fn metrics_should_track_requests_and_redirects() {
    let app = test_app();

    let created_link = create_link(&app, r#"{"url":"https://example.com/tracked"}"#).await;

    let redirect_response = app
        .clone()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri(format!("/{}", created_link.hash))
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("redirect request should complete");
    assert_eq!(redirect_response.status(), StatusCode::TEMPORARY_REDIRECT);

    let metrics_response = app
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/metrics")
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("metrics request should complete");
    assert_eq!(metrics_response.status(), StatusCode::OK);

    let bytes = to_bytes(metrics_response.into_body(), usize::MAX)
        .await
        .expect("body should read");
    let text = String::from_utf8(bytes.to_vec()).expect("body should be utf8");

    assert!(text.contains("rlnk_links_created_total 1\n"));
    assert!(text.contains("rlnk_redirects_total 1\n"));
}

#[tokio::test]
async fn keycloak_jwt_with_required_role_should_manage_links_alongside_app_key() {
    let app = test_app_with_keycloak();
    let token = sign_test_jwt(TEST_KEYCLOAK_ISSUER, vec!["rlnk-admin"]);
    let bearer = format!("Bearer {token}");

    let create_response = app
        .clone()
        .oneshot(
            Request::builder()
                .method("POST")
                .uri("/gen")
                .header(header::AUTHORIZATION, &bearer)
                .header(header::CONTENT_TYPE, "application/json")
                .body(Body::from(
                    r#"{"url":"https://example.com/oidc","ttl":"10m"}"#,
                ))
                .expect("request should build"),
        )
        .await
        .expect("create should complete");
    assert_eq!(create_response.status(), StatusCode::OK);
    let created: CreateLinkResponse = read_json(create_response).await;

    let stats_response = app
        .clone()
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/stat")
                .header(header::AUTHORIZATION, &bearer)
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("stats should complete");
    assert_eq!(stats_response.status(), StatusCode::OK);
    let stats: PaginatedLinkStatsResponse = read_json(stats_response).await;
    assert_eq!(stats.total, 1);

    let app_key_stats = app
        .clone()
        .oneshot(authed_request("GET", "/stat", Body::empty()))
        .await
        .expect("app key stats should complete");
    assert_eq!(app_key_stats.status(), StatusCode::OK);

    let delete_response = app
        .oneshot(
            Request::builder()
                .method("DELETE")
                .uri(format!("/{}", created.hash))
                .header(header::AUTHORIZATION, &bearer)
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("delete should complete");
    assert_eq!(delete_response.status(), StatusCode::NO_CONTENT);
}

#[tokio::test]
async fn keycloak_jwt_without_required_role_should_return_forbidden() {
    let app = test_app_with_keycloak();
    let token = sign_test_jwt(TEST_KEYCLOAK_ISSUER, vec!["viewer"]);

    let response = app
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/stat")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("request should complete");

    assert_eq!(response.status(), StatusCode::FORBIDDEN);
}

#[tokio::test]
async fn keycloak_jwt_with_wrong_issuer_should_return_unauthorized() {
    let app = test_app_with_keycloak();
    let token = sign_test_jwt("https://evil.example/realms/rlnk", vec!["rlnk-admin"]);

    let response = app
        .oneshot(
            Request::builder()
                .method("GET")
                .uri("/stat")
                .header(header::AUTHORIZATION, format!("Bearer {token}"))
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("request should complete");

    assert_eq!(response.status(), StatusCode::UNAUTHORIZED);
}

#[tokio::test]
async fn cors_preflight_should_allow_configured_origin_and_authorization_header() {
    let app = test_app_with_keycloak();

    let response = app
        .oneshot(
            Request::builder()
                .method("OPTIONS")
                .uri("/stat")
                .header(header::ORIGIN, TEST_CORS_ORIGIN)
                .header(header::ACCESS_CONTROL_REQUEST_METHOD, "GET")
                .header(header::ACCESS_CONTROL_REQUEST_HEADERS, "authorization")
                .body(Body::empty())
                .expect("request should build"),
        )
        .await
        .expect("preflight should complete");

    assert_eq!(response.status(), StatusCode::OK);
    assert_eq!(
        response.headers().get(header::ACCESS_CONTROL_ALLOW_ORIGIN),
        Some(&header::HeaderValue::from_static(TEST_CORS_ORIGIN))
    );
}
