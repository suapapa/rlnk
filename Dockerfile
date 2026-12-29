FROM rust:1.101-alpine AS deps-manifest
WORKDIR /app

COPY Cargo.toml Cargo.lock ./

# Normalize package version so release bumps reuse the compiled dependency layer.
RUN awk '/^\[package\]$/{p=1} p && /^version = ".*"$/{print "version = \"0.0.0\""; p=0; next} {print}' Cargo.toml > Cargo.toml.norm \
    && awk '/^name = "rlnk"$/{p=1} p && /^version = ".*"$/{print "version = \"0.0.0\""; p=0; next} {print}' Cargo.lock > Cargo.lock.norm

FROM rust:1.101-alpine AS builder
WORKDIR /app

RUN apk add --no-cache build-base ca-certificates

ENV RUSTFLAGS="-C strip=symbols"

COPY --from=deps-manifest /app/Cargo.toml.norm ./Cargo.toml
COPY --from=deps-manifest /app/Cargo.lock.norm ./Cargo.lock

RUN mkdir src \
    && printf 'fn main() {}\n' > src/main.rs \
    && : > src/lib.rs \
    && cargo build --release --locked \
    && rm -rf src \
        target/release/rlnk* \
        target/release/librlnk* \
        target/release/deps/rlnk-* \
        target/release/deps/librlnk-* \
        target/release/.fingerprint/rlnk-*

COPY Cargo.toml Cargo.lock ./
COPY src ./src

RUN cargo build --release --locked --offline

FROM scratch AS runtime

COPY --from=builder /etc/ssl/certs/ca-certificates.crt /etc/ssl/certs/ca-certificates.crt
COPY --from=builder /app/target/release/rlnk /usr/local/bin/rlnk

USER 65532:65532
EXPOSE 8080

ENTRYPOINT ["/usr/local/bin/rlnk"]
