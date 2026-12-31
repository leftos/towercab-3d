//! RealTraffic API integration.
//!
//! This module handles:
//! - Authentication with RealTraffic API
//! - Fetching traffic data (live and parked)
//! - Deauthentication

use std::sync::OnceLock;
use std::time::Duration;

use serde::{Deserialize, Serialize};

const REALTRAFFIC_API_URL: &str = "https://rtwa.flyrealtraffic.com/v5";
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
/// The longest a whole request may take. The app sends one request after
/// another, so one without an answer would hold up all that follow.
const TOTAL_TIMEOUT: Duration = Duration::from_secs(10);

// =============================================================================
// TYPES
// =============================================================================

/// RealTraffic authentication request/response
#[derive(Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RealTrafficAuthResult {
    pub success: bool,
    /// The status of a sign-in that failed, for the app to tell a refusal from a fault of the server (500 and above).
    #[serde(skip_serializing_if = "Option::is_none")]
    pub status: Option<i64>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub guid: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub is_pro: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub traffic_rate_limit: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub weather_rate_limit: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub error: Option<String>,
}

/// RealTraffic traffic request parameters
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RealTrafficTrafficParams {
    pub guid: String,
    pub lat_min: f64,
    pub lat_max: f64,
    pub lon_min: f64,
    pub lon_max: f64,
}

/// RealTraffic parked traffic request parameters
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct RealTrafficParkedParams {
    pub guid: String,
    pub lat_min: f64,
    pub lat_max: f64,
    pub lon_min: f64,
    pub lon_max: f64,
}

// =============================================================================
// API FUNCTIONS
// =============================================================================

/// The one client of all RealTraffic requests, which ends a request without an answer.
fn client() -> Result<&'static reqwest::Client, String> {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    if let Some(client) = CLIENT.get() {
        return Ok(client);
    }
    let client = reqwest::Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .timeout(TOTAL_TIMEOUT)
        .build()
        .map_err(|e| format!("RealTraffic client could not be made: {}", e))?;
    Ok(CLIENT.get_or_init(|| client))
}

/// Reads the answer to a sign-in. The body's own status counts; an answer without one
/// counts by its HTTP status when that is a fault of the server, else as a refusal.
fn auth_result(
    http_status: reqwest::StatusCode,
    data: &serde_json::Value,
) -> RealTrafficAuthResult {
    let http_fault = if http_status.is_server_error() {
        i64::from(http_status.as_u16())
    } else {
        0
    };
    let status = data
        .get("status")
        .and_then(|v| v.as_i64())
        .unwrap_or(http_fault);
    if status != 200 {
        let message = data
            .get("message")
            .and_then(|v| v.as_str())
            .unwrap_or("Could not sign in to RealTraffic. Check the license key.");
        return RealTrafficAuthResult {
            success: false,
            status: Some(status),
            guid: None,
            is_pro: None,
            traffic_rate_limit: None,
            weather_rate_limit: None,
            error: Some(message.to_string()),
        };
    }

    // type 0 = Standard, type 2 = Pro
    let license_type = data.get("type").and_then(|v| v.as_i64()).unwrap_or(0);
    let is_pro = license_type == 2;

    RealTrafficAuthResult {
        success: true,
        status: None,
        guid: data
            .get("GUID")
            .and_then(|v| v.as_str())
            .map(|s| s.to_string()),
        is_pro: Some(is_pro),
        traffic_rate_limit: data.get("rrl").and_then(|v| v.as_u64()).map(|n| n as u32),
        weather_rate_limit: data.get("wrrl").and_then(|v| v.as_u64()).map(|n| n as u32),
        error: None,
    }
}

/// Authenticate with RealTraffic API
#[tauri::command]
pub async fn realtraffic_auth(license_key: String) -> Result<RealTrafficAuthResult, String> {
    let client = client()?;

    // RealTraffic API expects form data, not JSON
    let mut form_data = std::collections::HashMap::new();
    form_data.insert("license", license_key.as_str());
    form_data.insert("software", "TowerCab3D");

    let response = client
        .post(format!("{}/auth", REALTRAFFIC_API_URL))
        .header("Accept-Encoding", "gzip")
        .form(&form_data)
        .send()
        .await
        .map_err(|e| format!("RealTraffic auth request failed: {}", e))?;

    let http_status = response.status();
    // Read response as text first for better error messages
    let response_text = response
        .text()
        .await
        .map_err(|e| format!("Failed to read RealTraffic response: {}", e))?;

    // Parse as JSON
    let data: serde_json::Value = serde_json::from_str(&response_text).map_err(|e| {
        format!(
            "Failed to parse RealTraffic JSON: {} - Response was: {}",
            e, response_text
        )
    })?;

    Ok(auth_result(http_status, &data))
}

/// Fetch traffic data from RealTraffic API
#[tauri::command]
pub async fn realtraffic_traffic(params: RealTrafficTrafficParams) -> Result<String, String> {
    let client = client()?;

    // RealTraffic API expects form data, not JSON
    // Field names: GUID (uppercase), querytype, top/bottom/left/right for bbox
    let form_data: Vec<(&str, String)> = vec![
        ("GUID", params.guid.clone()),
        ("querytype", "locationtraffic".to_string()),
        ("top", params.lat_max.to_string()),
        ("bottom", params.lat_min.to_string()),
        ("left", params.lon_min.to_string()),
        ("right", params.lon_max.to_string()),
    ];

    let response = client
        .post(format!("{}/traffic", REALTRAFFIC_API_URL))
        .header("Accept-Encoding", "gzip")
        .form(&form_data)
        .send()
        .await
        .map_err(|e| format!("RealTraffic traffic request failed: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("HTTP error: {}", response.status()));
    }

    response
        .text()
        .await
        .map_err(|e| format!("Failed to read RealTraffic response: {}", e))
}

/// Fetch parked aircraft data from RealTraffic API
/// Returns aircraft with zero groundspeed that haven't moved for 10min-24h
#[tauri::command]
pub async fn realtraffic_parked_traffic(params: RealTrafficParkedParams) -> Result<String, String> {
    let client = client()?;

    // RealTraffic API expects form data, not JSON
    // Field names: GUID (uppercase), querytype, top/bottom/left/right for bbox
    let form_data: Vec<(&str, String)> = vec![
        ("GUID", params.guid.clone()),
        ("querytype", "parkedtraffic".to_string()),
        ("top", params.lat_max.to_string()),
        ("bottom", params.lat_min.to_string()),
        ("left", params.lon_min.to_string()),
        ("right", params.lon_max.to_string()),
    ];

    let response = client
        .post(format!("{}/traffic", REALTRAFFIC_API_URL))
        .header("Accept-Encoding", "gzip")
        .form(&form_data)
        .send()
        .await
        .map_err(|e| format!("RealTraffic parked traffic request failed: {}", e))?;

    if !response.status().is_success() {
        return Err(format!("HTTP error: {}", response.status()));
    }

    response
        .text()
        .await
        .map_err(|e| format!("Failed to read RealTraffic response: {}", e))
}

/// Deauthenticate from RealTraffic API
/// Releases the session on the server, allowing immediate reconnection
#[tauri::command]
pub async fn realtraffic_deauth(guid: String) -> Result<(), String> {
    let client = client()?;

    // RealTraffic API expects form data, not JSON
    let mut form_data = std::collections::HashMap::new();
    form_data.insert("GUID", guid.as_str());

    let response = client
        .post(format!("{}/deauth", REALTRAFFIC_API_URL))
        .header("Accept-Encoding", "gzip")
        .form(&form_data)
        .send()
        .await
        .map_err(|e| format!("RealTraffic deauth request failed: {}", e))?;

    // Read response for logging purposes
    let response_text = response
        .text()
        .await
        .map_err(|e| format!("Failed to read RealTraffic response: {}", e))?;

    // Parse to check status (optional - deauth is fire-and-forget)
    if let Ok(data) = serde_json::from_str::<serde_json::Value>(&response_text) {
        let status = data.get("status").and_then(|v| v.as_i64()).unwrap_or(0);
        if status == 200 {
            tracing::info!("[RealTraffic] Deauth successful");
        } else {
            tracing::info!(
                "[RealTraffic] Deauth returned status {}: {}",
                status,
                response_text
            );
        }
    }

    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::{
        merge_remote_write, remote_view, FieldClass, GlobalSettings, FIELD_CLASSES,
    };

    #[test]
    fn remote_write_keeps_the_host_traffic_settings() {
        let mut host = GlobalSettings::default();
        host.realtraffic.data_source = "realtraffic".to_string();
        host.realtraffic.license_key = "SECRET-licence".to_string();
        host.realtraffic.radius_nm = 80;
        host.realtraffic.max_parked_aircraft = 30;
        let mut incoming = remote_view(&host);
        incoming.realtraffic.data_source = "vatsim".to_string();
        incoming.realtraffic.radius_nm = 200;
        incoming.realtraffic.max_parked_aircraft = 0;

        let merged = merge_remote_write(&host, incoming).realtraffic;

        assert_eq!(merged.data_source, "realtraffic", "dataSource");
        assert_eq!(merged.license_key, "SECRET-licence", "licenseKey");
        assert_eq!(merged.radius_nm, 80, "radiusNm");
        assert_eq!(merged.max_parked_aircraft, 30, "maxParkedAircraft");
    }

    #[test]
    fn the_traffic_settings_belong_to_the_host() {
        for path in [
            "realtraffic.dataSource",
            "realtraffic.radiusNm",
            "realtraffic.maxParkedAircraft",
        ] {
            let class = FIELD_CLASSES.iter().find(|(name, _)| *name == path);
            assert_eq!(class, Some(&(path, FieldClass::HostOwned)));
        }
    }

    #[test]
    fn a_request_has_5_s_to_connect_and_10_s_in_all() {
        assert_eq!(CONNECT_TIMEOUT, Duration::from_secs(5));
        assert_eq!(TOTAL_TIMEOUT, Duration::from_secs(10));
        let client = format!("{:?}", client().expect("client"));
        assert!(client.contains(&format!("{TOTAL_TIMEOUT:?}")), "{client}");
    }

    #[test]
    fn a_failed_sign_in_carries_its_status() {
        for (http, body, status) in [
            (
                200,
                r#"{"status": 405, "message": "Too many sessions"}"#,
                405,
            ),
            (200, r#"{"status": 500, "message": "Internal error"}"#, 500),
            (503, r#"{"error": "Service unavailable"}"#, 503),
            (404, r#"{"error": "Not found"}"#, 0),
            (200, "{}", 0),
        ] {
            let http = reqwest::StatusCode::from_u16(http).expect("status");
            let result = auth_result(http, &serde_json::from_str(body).expect("body"));
            assert!(!result.success, "{body}");
            let sent = serde_json::to_value(result).expect("result");
            assert_eq!(sent["status"], status, "{body}");
        }
    }

    #[test]
    fn a_sign_in_that_succeeds_gives_the_session() {
        let body = serde_json::json!({ "status": 200, "type": 2, "rrl": 2000, "wrrl": 3000, "GUID": "G-1" });
        let result = auth_result(reqwest::StatusCode::OK, &body);
        assert!(result.success);
        assert_eq!(result.status, None);
        assert_eq!(result.guid.as_deref(), Some("G-1"));
        assert_eq!(result.is_pro, Some(true));
        assert_eq!(result.traffic_rate_limit, Some(2000));
        assert_eq!(result.weather_rate_limit, Some(3000));
    }

    #[test]
    fn all_requests_share_one_client() {
        assert!(std::ptr::eq(client().unwrap(), client().unwrap()));
    }
}
