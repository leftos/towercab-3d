//! Proxies requests to other sites and to RealTraffic, so a remote browser is not stopped by CORS.

use axum::{
    body::Body,
    extract::Query,
    http::{header, HeaderValue, Response, StatusCode},
    Json,
};
use serde::Deserialize;
use url::Url;

/// Query parameters for proxy endpoint
#[derive(Deserialize)]
pub(super) struct ProxyQuery {
    url: String,
}

/// RealTraffic auth request body
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RealTrafficAuthRequest {
    license_key: String,
}

/// RealTraffic traffic request body
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RealTrafficTrafficRequest {
    guid: String,
    lat1: f64,
    lon1: f64,
    lat2: f64,
    lon2: f64,
    toffset: Option<i32>,
}

const REALTRAFFIC_API_URL: &str = "https://rtwa.flyrealtraffic.com/v5";

/// POST /api/realtraffic/auth - Proxy RealTraffic authentication
pub(super) async fn realtraffic_auth(
    Json(request): Json<RealTrafficAuthRequest>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let client = reqwest::Client::new();

    // RealTraffic API expects form data, not JSON
    let mut form_data = std::collections::HashMap::new();
    form_data.insert("license", request.license_key.as_str());
    form_data.insert("software", "TowerCab3D");

    let response = client
        .post(format!("{}/auth", REALTRAFFIC_API_URL))
        .header("Accept-Encoding", "gzip")
        .form(&form_data)
        .send()
        .await
        .map_err(|e| {
            (
                StatusCode::BAD_GATEWAY,
                format!("RealTraffic auth request failed: {}", e),
            )
        })?;

    let body = response.bytes().await.map_err(|e| {
        (
            StatusCode::BAD_GATEWAY,
            format!("Failed to read RealTraffic response: {}", e),
        )
    })?;

    let mut resp = Response::builder()
        .status(StatusCode::OK)
        .body(Body::from(body))
        .unwrap();

    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );

    Ok(resp)
}

/// POST /api/realtraffic/traffic - Proxy RealTraffic traffic data
pub(super) async fn realtraffic_traffic(
    Json(request): Json<RealTrafficTrafficRequest>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let client = reqwest::Client::new();

    // RealTraffic API expects form data, not JSON
    // Field names: GUID (uppercase), querytype, top/bottom/left/right for bbox
    let mut form_data: Vec<(&str, String)> = vec![
        ("GUID", request.guid.clone()),
        ("querytype", "locationtraffic".to_string()),
        ("top", request.lat2.to_string()),
        ("bottom", request.lat1.to_string()),
        ("left", request.lon1.to_string()),
        ("right", request.lon2.to_string()),
    ];

    // Add toffset if provided (for Pro license historical data)
    if let Some(toffset) = request.toffset {
        form_data.push(("toffset", toffset.to_string()));
    }

    let response = client
        .post(format!("{}/traffic", REALTRAFFIC_API_URL))
        .header("Accept-Encoding", "gzip")
        .form(&form_data)
        .send()
        .await
        .map_err(|e| {
            (
                StatusCode::BAD_GATEWAY,
                format!("RealTraffic traffic request failed: {}", e),
            )
        })?;

    let body = response.bytes().await.map_err(|e| {
        (
            StatusCode::BAD_GATEWAY,
            format!("Failed to read RealTraffic response: {}", e),
        )
    })?;

    let mut resp = Response::builder()
        .status(StatusCode::OK)
        .body(Body::from(body))
        .unwrap();

    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );

    Ok(resp)
}

/// RealTraffic parked traffic request body
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RealTrafficParkedRequest {
    guid: String,
    lat1: f64,
    lon1: f64,
    lat2: f64,
    lon2: f64,
}

/// POST /api/realtraffic/parked-traffic - Proxy RealTraffic parked aircraft data
pub(super) async fn realtraffic_parked_traffic(
    Json(request): Json<RealTrafficParkedRequest>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let client = reqwest::Client::new();

    // RealTraffic API expects form data, not JSON
    // Field names: GUID (uppercase), querytype=parkedtraffic, top/bottom/left/right for bbox
    let form_data: Vec<(&str, String)> = vec![
        ("GUID", request.guid.clone()),
        ("querytype", "parkedtraffic".to_string()),
        ("top", request.lat2.to_string()),
        ("bottom", request.lat1.to_string()),
        ("left", request.lon1.to_string()),
        ("right", request.lon2.to_string()),
    ];

    let response = client
        .post(format!("{}/traffic", REALTRAFFIC_API_URL))
        .header("Accept-Encoding", "gzip")
        .form(&form_data)
        .send()
        .await
        .map_err(|e| {
            (
                StatusCode::BAD_GATEWAY,
                format!("RealTraffic parked traffic request failed: {}", e),
            )
        })?;

    let body = response.bytes().await.map_err(|e| {
        (
            StatusCode::BAD_GATEWAY,
            format!("Failed to read RealTraffic response: {}", e),
        )
    })?;

    let mut resp = Response::builder()
        .status(StatusCode::OK)
        .body(Body::from(body))
        .unwrap();

    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );

    Ok(resp)
}

/// RealTraffic deauth request body
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(super) struct RealTrafficDeauthRequest {
    guid: String,
}

/// POST /api/realtraffic/deauth - Proxy RealTraffic deauthentication
pub(super) async fn realtraffic_deauth(
    Json(request): Json<RealTrafficDeauthRequest>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let client = reqwest::Client::new();

    // RealTraffic API expects form data, not JSON
    let mut form_data = std::collections::HashMap::new();
    form_data.insert("GUID", request.guid.as_str());

    let response = client
        .post(format!("{}/deauth", REALTRAFFIC_API_URL))
        .header("Accept-Encoding", "gzip")
        .form(&form_data)
        .send()
        .await
        .map_err(|e| {
            (
                StatusCode::BAD_GATEWAY,
                format!("RealTraffic deauth request failed: {}", e),
            )
        })?;

    let body = response.bytes().await.map_err(|e| {
        (
            StatusCode::BAD_GATEWAY,
            format!("Failed to read RealTraffic response: {}", e),
        )
    })?;

    let mut resp = Response::builder()
        .status(StatusCode::OK)
        .body(Body::from(body))
        .unwrap();

    resp.headers_mut().insert(
        header::CONTENT_TYPE,
        HeaderValue::from_static("application/json"),
    );

    Ok(resp)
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
