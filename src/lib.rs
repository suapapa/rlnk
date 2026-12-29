//! rlnk is a compact URL shortener service backed by MongoDB.

pub mod access_buffer;
pub mod auth;
pub mod cache;
pub mod config;
pub mod error;
pub mod hash;
pub mod http;
pub mod metrics;
pub mod model;
pub mod oidc;
pub mod store;
