//! Proxies requests to allowed sites, so a remote browser is not stopped by CORS.

use axum::{
    body::Body,
    extract::{rejection::QueryRejection, Query},
    http::{header, HeaderValue, Response, StatusCode},
};
use serde::Deserialize;
use url::Url;

/// The one site the app fetches through this route, subdomains included.
const ALLOWED_DOMAINS: [&str; 1] = ["aviationweather.gov"];

const PLAIN_TEXT: &str = "text/plain; charset=utf-8";

/// Query parameters for proxy endpoint
#[derive(Deserialize)]
pub(super) struct ProxyQuery {
    url: String,
}

/// GET /api/proxy?url=... - CORS proxy for external APIs
pub(super) async fn proxy_request(
    query: Result<Query<ProxyQuery>, QueryRejection>,
) -> Response<Body> {
    fetch(query)
        .await
        .unwrap_or_else(|(status, message)| protected(status, PLAIN_TEXT, Body::from(message)))
}

async fn fetch(
    query: Result<Query<ProxyQuery>, QueryRejection>,
) -> Result<Response<Body>, (StatusCode, String)> {
    let Query(query) = query.map_err(|e| (e.status(), e.body_text()))?;
    let url_str = &query.url;
    check_target(url_str)?;

    // Make the request
    let client = reqwest::Client::new();
    let response = client.get(url_str).send().await.map_err(|e| {
        (
            StatusCode::BAD_GATEWAY,
            format!("Proxy request failed: {}", e),
        )
    })?;

    let status = response.status();
    let content_type = response.headers().get(header::CONTENT_TYPE).cloned();

    let body = response.bytes().await.map_err(|e| {
        (
            StatusCode::BAD_GATEWAY,
            format!("Failed to read response: {}", e),
        )
    })?;

    let content_type = content_type.as_ref().and_then(|v| v.to_str().ok());
    Ok(answer(status, content_type, Body::from(body)))
}

fn check_target(url_str: &str) -> Result<(), (StatusCode, String)> {
    // Parse the URL properly to extract the host
    let parsed_url = Url::parse(url_str)
        .map_err(|e| (StatusCode::BAD_REQUEST, format!("Invalid URL: {}", e)))?;

    // Get the host from the parsed URL
    let host = parsed_url
        .host_str()
        .ok_or_else(|| (StatusCode::BAD_REQUEST, "URL has no host".to_string()))?;

    // Check if the host matches any allowed domain (exact match or subdomain)
    let is_allowed = ALLOWED_DOMAINS
        .iter()
        .any(|domain| host == *domain || host.ends_with(&format!(".{}", domain)));

    if !is_allowed {
        return Err((
            StatusCode::FORBIDDEN,
            format!(
                "Domain '{}' not allowed. Allowed: {:?}",
                host, ALLOWED_DOMAINS
            ),
        ));
    }

    Ok(())
}

/// The answer for what an allowed site sent. The site's type is never passed on as it is, so
/// that no byte it chose is run or rendered as a page of the app.
fn answer(status: StatusCode, upstream_type: Option<&str>, body: Body) -> Response<Body> {
    let media_type = upstream_type.and_then(|value| value.split(';').next());
    let is_json =
        media_type.is_some_and(|value| value.trim().eq_ignore_ascii_case("application/json"));
    let content_type = if is_json {
        "application/json"
    } else {
        PLAIN_TEXT
    };
    protected(status, content_type, body)
}

/// Every answer of the route is built here: the browser may not guess another type, and may
/// not run or load anything from it.
fn protected(status: StatusCode, content_type: &'static str, body: Body) -> Response<Body> {
    let mut response = Response::new(body);
    *response.status_mut() = status;
    let headers = response.headers_mut();
    headers.insert(header::CONTENT_TYPE, HeaderValue::from_static(content_type));
    headers.insert(
        header::X_CONTENT_TYPE_OPTIONS,
        HeaderValue::from_static("nosniff"),
    );
    headers.insert(
        header::CONTENT_SECURITY_POLICY,
        HeaderValue::from_static("sandbox; default-src 'none'"),
    );
    response
}

#[cfg(test)]
mod tests {
    use super::*;
    use axum::http::Uri;

    const BODY: &str = "<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>";

    async fn assert_protected(response: Response<Body>, content_type: &str) -> String {
        let headers = response.headers().clone();
        assert_eq!(headers[header::CONTENT_TYPE], content_type);
        assert_eq!(headers[header::X_CONTENT_TYPE_OPTIONS], "nosniff");
        assert_eq!(
            headers[header::CONTENT_SECURITY_POLICY],
            "sandbox; default-src 'none'"
        );
        let sent = axum::body::to_bytes(response.into_body(), usize::MAX)
            .await
            .expect("read body");
        String::from_utf8(sent.to_vec()).expect("body is text")
    }

    async fn assert_answered_as(upstream: Option<&str>, sent: &str) {
        let response = answer(StatusCode::OK, upstream, BODY.into());
        assert_eq!(response.status(), StatusCode::OK);
        assert_eq!(assert_protected(response, sent).await, BODY);
    }

    #[tokio::test]
    async fn an_svg_answer_is_sent_as_plain_text() {
        assert_answered_as(Some("image/svg+xml"), "text/plain; charset=utf-8").await;
    }

    #[tokio::test]
    async fn an_html_answer_is_sent_as_plain_text() {
        assert_answered_as(Some("text/html"), "text/plain; charset=utf-8").await;
    }

    #[tokio::test]
    async fn an_answer_with_no_type_is_sent_as_plain_text() {
        assert_answered_as(None, "text/plain; charset=utf-8").await;
    }

    #[tokio::test]
    async fn a_json_answer_stays_json() {
        assert_answered_as(Some("Application/JSON; charset=utf-8"), "application/json").await;
    }

    #[test]
    fn an_upstream_status_is_passed_on() {
        let response = answer(StatusCode::NOT_FOUND, None, Body::empty());
        assert_eq!(response.status(), StatusCode::NOT_FOUND);
    }

    #[test]
    fn only_aviationweather_is_allowed() {
        for good in [
            "https://aviationweather.gov/api/data/metar?ids=KBOS",
            "https://www.aviationweather.gov/",
        ] {
            assert!(check_target(good).is_ok(), "{good:?} should be accepted");
        }
        for bad in [
            "https://raw.githubusercontent.com/a/b/main/x.svg",
            "https://data.vatsim.net/v3/vatsim-data.json",
            "https://aviationweather.gov.evil.example/",
            "https://evilaviationweather.gov/",
        ] {
            let refused = check_target(bad).err().map(|(status, _)| status);
            assert_eq!(refused, Some(StatusCode::FORBIDDEN), "{bad:?}");
        }
    }

    #[tokio::test]
    async fn an_error_answer_is_protected_plain_text() {
        for (uri, status, named) in [
            (
                "/api/proxy?url=https://evil.example/",
                StatusCode::FORBIDDEN,
                "evil.example",
            ),
            ("/api/proxy", StatusCode::BAD_REQUEST, "url"),
        ] {
            let query = Query::try_from_uri(&Uri::from_static(uri));
            let response = proxy_request(query).await;
            assert_eq!(response.status(), status);
            let body = assert_protected(response, "text/plain; charset=utf-8").await;
            assert!(body.contains(named), "{body:?} should name {named:?}");
        }
    }
}
