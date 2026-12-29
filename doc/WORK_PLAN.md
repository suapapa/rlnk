# rlnk 개발 작업계획

이 문서는 `doc/PLANNING.md`의 요구사항을 실제 Rust 애플리케이션으로 구현하기 위한 작업 순서와 품질 기준을 정리한다. 목표는 MongoDB를 사용하는 초소형 고성능 URL shortener API를 안정적으로 만들고, 이후 기능 추가가 쉬운 구조를 갖추는 것이다.

## 1. 프로젝트 뼈대 생성

- `cargo init --bin`으로 Rust 바이너리 프로젝트를 생성한다.
- 비즈니스 로직 테스트가 가능하도록 실행 진입점은 `src/main.rs`, 실제 구현은 `src/lib.rs`와 하위 모듈에 둔다.
- 기본 모듈 구조를 다음처럼 잡는다.
  - `config`: 환경변수 로딩과 검증
  - `http`: 라우터, 핸들러, 요청/응답 DTO
  - `auth`: `Authorization: Bearer` 검증 (API `APP_KEY` + Keycloak JWT)
  - `oidc`: Keycloak JWKS 조회/캐시 및 RS/ES/PS/EdDSA JWT 검증
  - `store`: MongoDB 접근 추상화
  - `model`: 도메인 타입과 MongoDB 문서 타입
  - `error`: 애플리케이션 오류 타입과 HTTP 오류 변환

## 2. 기술 스택 확정

- HTTP 서버는 `axum`과 `tokio`를 사용한다.
- MongoDB 접근은 공식 `mongodb` crate를 사용한다.
- 직렬화와 역직렬화는 `serde`를 사용한다.
- 시간 처리는 MongoDB BSON `DateTime`과 `humantime`을 사용한다. TTL 파싱은 duration 문자열을 `std::time::Duration`으로 해석하고, 응답 시각은 RFC3339 문자열로 반환한다.
- 환경변수 로딩은 애플리케이션에서 직접 `std::env`를 읽는다. `.env` 로딩은 애플리케이션에서 처리하지 않고 Docker Compose의 `env_file`로 커버한다. `.env.sample`을 제공한다.
- 오류 모델링은 `thiserror` 기반의 명시적 오류 enum을 사용한다.
- 요청 추적과 운영 로그는 `tracing`과 `tracing-subscriber`를 사용한다.

## 3. 설정과 실행 환경 구현

- 필수 환경변수를 정의한다.
  - `MONGO_URI`: MongoDB 연결 문자열
  - `APP_KEY`: `POST /gen`, `DELETE /{hash}` 보호용 키
  - `APP_HOSTNAME`: 생성된 short URL의 외부 호스트명
- 선택 환경변수를 정의한다.
  - `APP_BIND_ADDR`: 기본값 `0.0.0.0:8080`
  - `MONGO_DATABASE`: 기본값 `rlnk`
  - `MONGO_COLLECTION`: 기본값 `links`
  - `HASH_LENGTH`: 기본값은 충돌 가능성과 URL 길이를 고려해 정한다.
  - `ACCESS_CACHE_SIZE`: 최근 접근한 링크 정보를 메모리에 보관할 최대 항목 수, 기본값 `1024`, `0`이면 비활성화
  - `ACCESS_STATS_FLUSH_INTERVAL_MS`: 접근 통계 flush 주기(ms), 기본값 `1000`
  - `MONGO_MAX_POOL_SIZE`, `MONGO_CONNECT_TIMEOUT_MS`, `MONGO_SERVER_SELECTION_TIMEOUT_MS`: 선택적 Mongo 클라이언트 튜닝
- 설정 로딩 실패는 프로세스 시작 단계에서 명확한 오류로 종료한다.

## 4. 데이터 모델 설계

- 링크 문서는 다음 필드를 가진다.
  - `hash`: short URL 식별자, unique index
  - `original_url`: 원본 URL
  - `created_at`: 생성 일자
  - `expires_at`: TTL이 있을 때만 저장되는 만료 일자
  - `access_count`: 접근 횟수
  - `last_accessed_at`: 마지막 접근 일자
- MongoDB index를 준비한다.
  - `hash` unique index
  - `expires_at` TTL index. 만료 없음 링크와 공존할 수 있도록 nullable 필드로 설계한다.
- Rust 타입은 API DTO와 DB document 타입을 분리해서 MongoDB 세부사항이 HTTP 계층으로 새지 않게 한다.

## 5. 해시 생성 정책 구현

- 생성 결과는 `APP_HOSTNAME`과 `hash`를 결합한 URL로 반환한다.
- 해시는 URL-safe alphabet을 사용한다.
- 충돌 발생 시 제한된 횟수만 재시도하고, 모두 실패하면 서버 오류로 반환한다.
- 해시 생성 함수는 외부 상태 없이 테스트 가능하게 분리한다.
- 원본 URL 검증은 최소한 scheme이 있는 HTTP/HTTPS URL만 허용하는 방향으로 시작한다.

## 6. API 구현

- `POST /gen`
  - `Authorization` 헤더를 검증한다.
  - 요청 body에서 원본 링크와 선택 TTL을 받는다.
  - URL과 TTL을 검증한다.
  - MongoDB에 링크 문서를 저장한다.
  - 생성된 short URL과 hash를 반환한다.
- `DELETE /{hash}`
  - `Authorization` 헤더를 검증한다.
  - hash에 해당하는 문서를 삭제한다.
  - 존재하지 않는 hash는 `404 Not Found`로 반환한다.
- `GET /{hash}`
  - hash에 해당하는 문서를 조회한다.
  - 만료된 링크는 `404 Not Found`로 반환한다.
  - 최근 접근 캐시에 있는 hash는 원본 URL과 만료 시각을 메모리에서 읽고 즉시 리다이렉트한다.
  - 접근 통계는 인메모리 버퍼에 기록하고 백그라운드에서 MongoDB로 batch flush한다.
  - 캐시 미스 시 active 문서를 조회한 뒤 캐시에 넣고 리다이렉트한다.
  - 원본 URL로 리다이렉트한다.
- `GET /stat`
  - `Authorization` 헤더를 검증한다.
  - 선택 쿼리 파라미터 `limit`(기본값 50, 최대 1000)과 `offset`(기본값 0)을 받는다.
  - 저장소에서 총 링크 개수(`total`)와 해당 페이지 문서 목록을 조회한다.
  - `{ items: [...], total, limit, offset }` 봉투 구조로 반환한다.
- `GET /healthz`
  - 인증 없이 200 OK와 `{"status":"ok"}`를 반환하는 liveness probe.
- `GET /readyz`
  - 인증 없이 데이터베이스 ping 상태를 확인하는 readiness probe. 정상 시 200 OK, 비정상 시 503 Service Unavailable을 반환한다.
- `GET /metrics`
  - 인증 없이 프로메테우스 exposition format(`text/plain; version=0.0.4`)으로 요청 수, 리다이렉트 수, 생성/삭제 링크 수, 캐시 적중/실패 수를 반환한다.


## 7. 인증 정책

- `POST /gen`, `DELETE /{hash}`, `GET /stat`는 `Authorization: Bearer <APP_KEY>` 헤더가 필요하다.
- 초기 구현은 단일 shared secret 방식으로 단순하게 유지한다.
- 인증 실패는 `401 Unauthorized`로 반환하고, 내부 키 값은 로그나 응답에 노출하지 않는다.
- 비교 방식은 불필요한 문자열 복제를 피하고, 필요하면 constant-time 비교 crate 도입을 검토한다.

## 8. 오류 처리와 응답 형식

- 내부 오류는 `thiserror` enum으로 모델링한다.
- 핸들러는 `Result<T, AppError>`를 반환하고 `IntoResponse` 구현으로 HTTP 상태와 JSON 오류 응답을 통일한다.
- 생산 코드에서 `unwrap()`과 `expect()`를 사용하지 않는다.
- 외부 시스템 오류 MongoDB, 환경변수, URL parse 오류는 계층별 오류로 변환한다.
- 클라이언트 입력 오류와 서버 내부 오류가 섞이지 않도록 상태 코드를 명확히 분리한다.

## 9. 테스트 계획

- 단위 테스트
  - 환경변수 파싱과 기본값 적용
  - Authorization 헤더 검증
  - URL과 TTL 검증
  - 해시 생성 길이와 alphabet 보장
  - 만료 판단 로직
- 통합 테스트
  - `POST /gen` 성공과 인증 실패
  - `GET /{hash}` 리다이렉트와 접근 카운트 증가
  - `DELETE /{hash}` 삭제 후 조회 실패
  - `GET /stat` 응답 구조
- HTTP 통합 테스트는 `MemoryLinkStore` 기반으로 수행하고, 실제 MongoDB 연동 검증은 별도 smoke test로 남긴다.
- 테스트 이름은 동작과 조건을 문장처럼 드러내고, 가능한 한 테스트 하나가 하나의 행동만 검증하게 한다.

## 10. 성능과 동시성 기준

- 서버는 async I/O 기반으로 구현하고 blocking 작업을 핸들러 안에 두지 않는다.
- MongoDB client는 clone 비용이 낮은 shared handle로 관리한다.
- 접근 카운트와 마지막 접근 일자 갱신은 write-behind 버퍼 후 `$inc`, `$set` 기반 원자 업데이트로 flush한다.
- 최근 접근 캐시는 `moka` bounded cache로 유지하며, 삭제된 hash는 즉시 무효화한다.
- 캐시 hit 리다이렉트 경로에서는 MongoDB를 await하지 않는다.
- 불필요한 `String` 복제와 중간 collection 생성을 피한다.
- 성능 최적화는 추측으로 진행하지 않고, `scripts/loadtest.sh` 또는 release 빌드 기반 부하 테스트 결과를 보고 진행한다.

## 17. 성능·고가용성 확장

- 접근 통계 write-behind와 graceful shutdown 시 final flush.
- MongoDB pool/timeout 환경변수 노출.
- Docker Compose에서 app 레플리카 2 + nginx least_conn 로드밸런싱.
- 부하 테스트 스크립트(`scripts/loadtest.sh`) 제공.

## 11. 품질 도구와 CI 기준

- `cargo fmt`를 통과해야 한다.
- `cargo clippy --all-targets --all-features --locked -- -D warnings`를 통과해야 한다.
- `cargo test --all-features --locked`를 통과해야 한다.
- `Cargo.toml`에 lint 정책을 추가해 기본 Rust/Clippy 경고를 조기에 잡는다.
- 공개 API에는 필요한 doc comment를 작성하고, 구현 세부사항을 설명하는 장황한 주석은 피한다.

## 12. Docker와 실행 문서

- multi-stage `Dockerfile`을 작성한다.
  - builder stage는 Alpine 기반 Rust 이미지에서 musl release binary를 빌드한다.
  - runtime stage는 `scratch`를 사용하고 실행 바이너리와 CA 번들만 포함한다.
  - 컨테이너는 숫자 UID/GID 기반 non-root 사용자로 실행한다.
- `.dockerignore`를 작성한다.
- Docker Compose 기반 로컬 실행 구성을 작성한다.
- `.env.sample`을 작성한다.
- 컨테이너 이미지 게시 워크플로는 `v*` 태그 push에서만 실행한다.
- 로컬 실행 예시를 `README.md`에 추가한다.
  - 환경변수 예시
  - MongoDB 실행 방법
  - API 호출 예시
  - Docker build/run 예시

## 13. 구현 순서

1. Cargo 프로젝트와 기본 모듈 구조를 만든다.
2. `config`, `error`, `model`의 핵심 타입을 정의한다.
3. MongoDB 연결과 index 초기화 코드를 작성한다.
4. 해시 생성, URL 검증, TTL 계산 로직을 구현하고 단위 테스트를 붙인다.
5. 인증 extractor 또는 middleware를 구현하고 테스트한다.
6. `POST /gen`과 저장소 insert 경로를 구현한다.
7. `GET /{hash}` 리다이렉트와 접근 통계 갱신을 구현한다.
8. `DELETE /{hash}`를 구현한다.
9. `GET /stat`를 구현한다.
10. 통합 테스트를 추가한다.
11. Dockerfile, Docker Compose, `.env.sample`, README를 작성한다.
12. 릴리스 태그에서만 도커 이미지를 빌드하도록 CI 워크플로를 관리한다.
13. `fmt`, `clippy`, `test`, release build를 실행해 마무리 검증한다.

## 15. 백엔드 기능 확장 구현 계획

- `LinkStore` 트레이트에 `ping` 메서드 추가 및 `list_links` 페이징 파라미터(`limit`, `offset`) 지원.
- MongoDB `ping` 명령어 실행 및 `count_documents`, `skip`, `limit` 쿼리 파라미터 적용.
- `MemoryLinkStore`에 슬라이스 기반 페이징 및 더미 `ping` 구현.
- `StatQueryParams` 및 `PaginatedLinkStatsResponse` DTO 구현.
- `std::sync::atomic::AtomicU64` 기반 경량 `AppMetrics` 구현 및 프로메테우스 포맷 렌더러 추가.
- `GET /healthz`, `GET /readyz`, `GET /metrics` 라우트 등록 (와일드카드 `/{hash}` 라우트 앞에 배치).
- 통합 테스트(`tests/api.rs`) 및 사용자 문서(`README.md`) 갱신.

## 16. 미정 사항

- TTL 입력은 duration 문자열로 확정했다.
- `GET /stat`는 같은 `APP_KEY` 기반 인증을 적용하기로 확정했다.
- 만료된 링크 조회는 `404 Not Found`로 확정했다.
- 생성 요청에서 사용자 지정 hash는 허용하지 않기로 확정했다.

## 18. Standalone Admin Frontend & Keycloak OIDC

### 목표

Rust 서버에 내장되어 있던 SSR `/admin` UI를 별도의 React + Vite + TypeScript + Tailwind CSS SPA (`admin/`)로 분리하고, 관리자 인증을 Keycloak OIDC (Authorization Code + PKCE)와 백엔드 JWKS JWT 검증으로 전환한다.

### 백엔드 모듈

- `src/admin.rs`, `src/session.rs`를 제거한다.
- `oidc`: `KeycloakVerifier`로 JWKS 캐싱(TTL 및 `kid` 미스 시 rate-limited 강제 갱신), 비대칭 알고리즘 강제, `iss`/`exp`/선택 `aud`/선택 역할(`realm_access` + `resource_access`) 검증을 수행한다.
- `auth`: `APP_KEY` 상수시간 비교를 유지하고, 불일치 시 `KeycloakVerifier`가 활성화된 경우 JWT 검증으로 폴백한다.
- `http`: `CORS_ALLOWED_ORIGINS`가 설정되면 `tower-http` `CorsLayer`를 적용한다.

### 환경변수

- `KEYCLOAK_ISSUER_URL` (선택): Keycloak realm issuer URL. 설정되면 JWT 검증 활성화.
- `KEYCLOAK_JWKS_URL` (선택): JWKS 엔드포인트 URL. 기본값 `<KEYCLOAK_ISSUER_URL>/protocol/openid-connect/certs`.
- `KEYCLOAK_AUDIENCE` (선택): 기대 `aud` 클레임.
- `KEYCLOAK_REQUIRED_ROLE` (선택): 요구 역할명(예: `rlnk-admin`). 미보유 시 `403 Forbidden`.
- `KEYCLOAK_JWKS_CACHE_TTL_SECS` (선택, 기본 `300`): JWKS 캐시 TTL(초).
- `CORS_ALLOWED_ORIGINS` (선택): 쉼표 구분 허용 origin 목록.

### 프론트엔드 (`admin/`)

- React 19 + Vite + TypeScript + Tailwind CSS v4 + `oidc-client-ts` + `@phosphor-icons/react`.
- 런타임 설정(`public/config.js`의 `window.__RLNK_CONFIG__`)과 `VITE_*` 폴백으로 단일 빌드 이미지를 여러 환경에서 재사용한다.
- `ui-ux-pro-max` 디자인 시스템과 기존 `DESIGN.md`/`PRODUCT.md`를 조화시킨 다크/라이트 터미널 콘솔 스타일, KO/EN 전환, 링크 목록/검색/필터/정렬/페이지네이션/상세 드로어/생성 모달/삭제 확인 다이얼로그/시스템 메트릭 화면을 제공한다.
- `docker-compose.yml`은 MongoDB, `app1`, `app2`, `admin`, `proxy`(nginx)를 기동하며, 외부 Keycloak OIDC 설정은 `.env`를 통해 주입한다. `deploy/keycloak/rlnk-realm.json`은 외부 Keycloak 구성 참고용으로 유지한다.
