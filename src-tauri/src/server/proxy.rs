//! Proxies requests to allowed sites, so a remote browser is not stopped by CORS.

use axum::{
    body::Body,
    extract::Query,
    http::{header, HeaderValue, Response, StatusCode},
};
use serde::Deserialize;
use url::Url;

/// Query parameters for proxy endpoint
#[derive(Deserialize)]
pub(super) struct ProxyQuery {
    url: String,
}

/// GET /api/proxy?url=... - CORS proxy for external APIs
pub(super) async fn proxy_request(
    Query(query): Query<ProxyQuery>,
) -> Result<Response<Body>, (StatusCode, String)> {
    // Only allow specific trusted domains
    let allowed_domains = [
        "data.vatsim.net",
        "aviationweather.gov",
        "raw.githubusercontent.com",
    ];

    let url_str = &query.url;

    // Parse the URL properly to extract the host
    let parsed_url = Url::parse(url_str)
        .map_err(|e| (StatusCode::BAD_REQUEST, format!("Invalid URL: {}", e)))?;

    // Get the host from the parsed URL
    let host = parsed_url
        .host_str()
        .ok_or_else(|| (StatusCode::BAD_REQUEST, "URL has no host".to_string()))?;

    // Check if the host matches any allowed domain (exact match or subdomain)
    let is_allowed = allowed_domains
        .iter()
        .any(|domain| host == *domain || host.ends_with(&format!(".{}", domain)));

    if !is_allowed {
        return Err((
            StatusCode::FORBIDDEN,
            format!(
                "Domain '{}' not allowed. Allowed: {:?}",
                host, allowed_domains
            ),
        ));
    }

    // Make the request
    let client = reqwest::Client::new();
    let response = client.get(url_str).send().await.map_err(|e| {
        (
            StatusCode::BAD_GATEWAY,
            format!("Proxy request failed: {}", e),
        )
    })?;

    let status = response.status();
    let content_type = response
        .headers()
        .get(header::CONTENT_TYPE)
        .and_then(|v| v.to_str().ok())
        .unwrap_or("application/octet-stream")
        .to_string();

    let body = response.bytes().await.map_err(|e| {
        (
            StatusCode::BAD_GATEWAY,
            format!("Failed to read response: {}", e),
        )
    })?;

    let mut resp = Response::builder()
        .status(status)
        .body(Body::from(body))
        .unwrap();

    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_str(&content_type)
            .unwrap_or(HeaderValue::from_static("application/octet-stream")),
    );

    Ok(resp)
}
