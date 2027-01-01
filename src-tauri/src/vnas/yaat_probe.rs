//! The probe for a local YAAT server, and the helper that strips a URL's query for logs.

use serde::Serialize;

/// Whether a local YAAT server answers at a base URL and accepts dev logins.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct YaatLocalProbe {
    available: bool,
}

/// How long each probe request may take; the frontend polls, so a dead server must not stall it.
const YAAT_LOCAL_PROBE_TIMEOUT: std::time::Duration = std::time::Duration::from_millis(1500);

/// The probe's base URL: `url` without a trailing `/`, or why it cannot be probed.
fn yaat_local_probe_base(url: &str) -> Result<String, String> {
    let base = url.trim().trim_end_matches('/');
    let parsed = url::Url::parse(base).map_err(|e| format!("invalid URL {base:?}: {e}"))?;
    match parsed.scheme() {
        "http" | "https" => Ok(base.to_string()),
        scheme => Err(format!("unsupported scheme {scheme:?} in {base:?}")),
    }
}

/// Whether an `/auth/required` body says the server accepts dev logins (`required` is `false`).
fn yaat_local_auth_not_required(body: &str) -> Result<(), String> {
    let json: serde_json::Value =
        serde_json::from_str(body).map_err(|e| format!("/auth/required body is not JSON: {e}"))?;
    match json.get("required") {
        Some(serde_json::Value::Bool(false)) => Ok(()),
        Some(other) => Err(format!("/auth/required says required = {other}")),
        None => Err("/auth/required body has no `required` field".to_string()),
    }
}

/// GET `{base}{path}` and return the body when the server answers 2xx.
async fn yaat_local_probe_get(
    client: &reqwest::Client,
    base: &str,
    path: &str,
) -> Result<String, String> {
    let response = client
        .get(format!("{base}{path}"))
        .send()
        .await
        .map_err(|e| format!("GET {path} failed: {e}"))?;
    let status = response.status();
    if !status.is_success() {
        return Err(format!("GET {path} answered {status}"));
    }
    response
        .text()
        .await
        .map_err(|e| format!("GET {path} body unreadable: {e}"))
}

/// Why the YAAT Local server at `url` is not usable, or `Ok` when it is.
async fn yaat_local_probe(url: &str) -> Result<(), String> {
    let base = yaat_local_probe_base(url)?;
    let client = reqwest::Client::builder()
        .timeout(YAAT_LOCAL_PROBE_TIMEOUT)
        .build()
        .map_err(|e| format!("HTTP client unavailable: {e}"))?;
    yaat_local_probe_get(&client, &base, "/api/version").await?;
    let body = yaat_local_probe_get(&client, &base, "/auth/required").await?;
    yaat_local_auth_not_required(&body)
}

/// Check whether a local YAAT server is running at `url` and accepts dev logins.
#[tauri::command]
pub async fn vnas_probe_yaat_local(url: String) -> YaatLocalProbe {
    match yaat_local_probe(&url).await {
        Ok(()) => YaatLocalProbe { available: true },
        Err(reason) => {
            tracing::debug!("YAAT Local not available at {url}: {reason}");
            YaatLocalProbe { available: false }
        }
    }
}

/// `url` with everything from its first `?` or `#` to the end removed.
///
/// A vNAS OAuth callback carries a one-time authorization code in its query, so a URL
/// logged with this keeps its scheme, host and path and nothing that can be exchanged.
pub(crate) fn url_without_query(url: &str) -> &str {
    match url.find(['?', '#']) {
        Some(end) => &url[..end],
        None => url,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn auth_required_false_means_available() {
        assert!(yaat_local_auth_not_required(r#"{"required":false}"#).is_ok());
    }

    #[test]
    fn auth_required_true_missing_or_bad_json_means_unavailable() {
        assert!(yaat_local_auth_not_required(r#"{"required":true}"#).is_err());
        assert!(yaat_local_auth_not_required(r#"{"other":false}"#).is_err());
        assert!(yaat_local_auth_not_required(r#"{"required":"false"}"#).is_err());
        assert!(yaat_local_auth_not_required("not json").is_err());
        assert!(yaat_local_auth_not_required("").is_err());
    }

    #[test]
    fn probe_base_accepts_http_and_https_and_trims_trailing_slash() {
        assert_eq!(
            yaat_local_probe_base("http://localhost:5000/"),
            Ok("http://localhost:5000".to_string())
        );
        assert_eq!(
            yaat_local_probe_base("https://yaat.example"),
            Ok("https://yaat.example".to_string())
        );
    }

    #[test]
    fn probe_base_rejects_other_schemes_and_garbage() {
        assert!(yaat_local_probe_base("ftp://localhost:5000").is_err());
        assert!(yaat_local_probe_base("not a url").is_err());
        assert!(yaat_local_probe_base("").is_err());
    }

    #[test]
    fn url_without_query_drops_the_code() {
        let redacted = url_without_query("tc3d://oauth/callback?code=SECRET123&state=s");
        assert_eq!(redacted, "tc3d://oauth/callback");
        assert!(!redacted.contains("SECRET123"));

        let query_then_fragment = url_without_query("tc3d://oauth/callback?code=SECRET#frag");
        assert_eq!(query_then_fragment, "tc3d://oauth/callback");
        assert!(!query_then_fragment.contains("SECRET"));

        let fragment_then_query = url_without_query("tc3d://oauth/callback#a?code=SECRET");
        assert_eq!(fragment_then_query, "tc3d://oauth/callback");
        assert!(!fragment_then_query.contains("SECRET"));
    }

    #[test]
    fn url_without_query_drops_a_fragment() {
        assert_eq!(
            url_without_query("tc3d://oauth/callback#code=X"),
            "tc3d://oauth/callback"
        );
    }

    #[test]
    fn url_without_query_keeps_a_plain_url() {
        assert_eq!(
            url_without_query("tc3d://oauth/callback"),
            "tc3d://oauth/callback"
        );
        assert_eq!(url_without_query(""), "");
    }
}
