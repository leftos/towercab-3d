//! The access checks and CORS rules every request passes: host, origin and client address.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr, SocketAddr};
use std::sync::atomic::{AtomicBool, Ordering};

use axum::{
    body::Body,
    extract::{ConnectInfo, State},
    http::{header, HeaderMap, HeaderValue, Request, Response, StatusCode},
    middleware::{self, Next},
    response::IntoResponse,
    Router,
};
use tower_http::cors::{AllowOrigin, Any, CorsLayer};
use url::Url;

/// Check if an IP address is from a local/private network
fn is_local_network_ip(ip: &IpAddr) -> bool {
    match ip {
        IpAddr::V4(ipv4) => {
            let octets = ipv4.octets();
            // 127.x.x.x (localhost)
            octets[0] == 127
            // 10.x.x.x (Class A private)
            || octets[0] == 10
            // 172.16.x.x - 172.31.x.x (Class B private)
            || (octets[0] == 172 && (16..=31).contains(&octets[1]))
            // 192.168.x.x (Class C private)
            || (octets[0] == 192 && octets[1] == 168)
            // 169.254.x.x (link-local)
            || (octets[0] == 169 && octets[1] == 254)
        }
        IpAddr::V6(ipv6) => {
            // ::1 (localhost)
            ipv6.is_loopback()
            // fe80::/10 (link-local)
            || (ipv6.segments()[0] & 0xffc0) == 0xfe80
            // fc00::/7 (unique local address)
            || (ipv6.segments()[0] & 0xfe00) == 0xfc00
        }
    }
}

/// Whether a `Host` header names this server the way a local client does (see
/// `is_local_host_name`), with an optional port. A DNS-rebound page arrives with its own
/// domain name and is refused, as is a request without `Host`.
fn is_allowed_host(host_header: Option<&str>) -> bool {
    host_header
        .and_then(strip_port)
        .is_some_and(is_local_host_name)
}

/// The host part of a `host[:port]` authority (IPv6 kept in brackets), or `None` when the
/// port is malformed.
fn strip_port(authority: &str) -> Option<&str> {
    if authority.starts_with('[') {
        let end = authority.find(']')?;
        let (name, rest) = authority.split_at(end + 1);
        let port_ok = rest.is_empty() || rest.strip_prefix(':').is_some_and(is_port);
        return port_ok.then_some(name);
    }
    match authority.rsplit_once(':') {
        Some((name, port)) => is_port(port).then_some(name),
        None => Some(authority),
    }
}

/// Decimal digits only (`u16` parsing alone would accept a leading `+`)
fn is_port(port: &str) -> bool {
    port.bytes().all(|b| b.is_ascii_digit()) && port.parse::<u16>().is_ok()
}

/// Whether a host name (IPv6 in brackets) names this server from the local network: a
/// local-network IP literal, `localhost`, an mDNS `*.local` name, or a single-label name such
/// as a Windows computer name (`DESKTOP-ABC`), case-insensitive. The one rule for the `Host`
/// header, the WebSocket `Origin` and CORS origins.
fn is_local_host_name(name: &str) -> bool {
    if let Some(inner) = name
        .strip_prefix('[')
        .and_then(|rest| rest.strip_suffix(']'))
    {
        return inner
            .parse::<Ipv6Addr>()
            .is_ok_and(|ip| is_local_network_ip(&IpAddr::V6(ip)));
    }
    if let Ok(ip) = name.parse::<Ipv4Addr>() {
        return is_local_network_ip(&IpAddr::V4(ip));
    }
    let name = name.to_ascii_lowercase();
    if name == "localhost" {
        return true;
    }
    match name.strip_suffix(".local") {
        Some(mdns_name) => !mdns_name.is_empty() && mdns_name.split('.').all(is_dns_label),
        None => is_dns_label(&name),
    }
}

/// One DNS label: letters, digits and inner hyphens
fn is_dns_label(label: &str) -> bool {
    !label.is_empty()
        && !label.starts_with('-')
        && !label.ends_with('-')
        && label.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

/// Whether a WebSocket upgrade's `Origin` may connect: absent (a non-browser client), or an
/// `http`/`https` origin whose host is a local host name.
fn is_allowed_origin(origin: Option<&str>) -> bool {
    let Some(origin) = origin else {
        return true;
    };
    let Ok(url) = Url::parse(origin) else {
        return false;
    };
    let is_bare_origin = url.username().is_empty()
        && url.password().is_none()
        && url.path() == "/"
        && url.query().is_none()
        && url.fragment().is_none();
    matches!(url.scheme(), "http" | "https")
        && is_bare_origin
        && url.host_str().is_some_and(is_local_host_name)
}

/// A 403 for a WebSocket upgrade from a page served by another site, else `None`.
fn refuse_foreign_origin(headers: &HeaderMap) -> Option<Response<Body>> {
    let origin = headers
        .get(header::ORIGIN)
        .map(|value| value.to_str().unwrap_or_default());
    if is_allowed_origin(origin) {
        return None;
    }
    tracing::warn!(
        "[Server] Refused WebSocket upgrade from origin {:?}",
        origin
    );
    Some((StatusCode::FORBIDDEN, "Access denied: unexpected Origin").into_response())
}

/// Whether a request asks to upgrade to a WebSocket
fn is_websocket_upgrade(headers: &HeaderMap) -> bool {
    headers
        .get_all(header::UPGRADE)
        .iter()
        .filter_map(|value| value.to_str().ok())
        .any(|value| value.to_ascii_lowercase().contains("websocket"))
}

/// The 403 body for a request whose `Host` is not a local name
const REFUSED_HOST_MESSAGE: &str = "Access denied: connect using this PC's IP address, its \
    name, or name.local. To allow other addresses, turn on 'Allow devices outside the local \
    network' in Settings on the host.";

/// Whether `origin` is the same origin as the request's `Host`: an `http`/`https` scheme,
/// and its host and port, the port omitted for the scheme's default, compared
/// case-insensitively
fn is_same_origin(origin: &str, host_header: &str) -> bool {
    let Ok(url) = Url::parse(origin) else {
        return false;
    };
    if !matches!(url.scheme(), "http" | "https") {
        return false;
    }
    let Some(host) = url.host_str() else {
        return false;
    };
    let authority = match url.port() {
        Some(port) => format!("{host}:{port}"),
        None => host.to_string(),
    };
    authority.eq_ignore_ascii_case(host_header)
}

/// A 403 for a WebSocket upgrade whose `Origin` is neither a local host name nor the
/// request's own `Host`, else `None`
fn refuse_websocket_origin(headers: &HeaderMap, host: Option<&str>) -> Option<Response<Body>> {
    let origin = headers
        .get(header::ORIGIN)
        .and_then(|value| value.to_str().ok());
    if let (Some(origin), Some(host)) = (origin, host) {
        if is_same_origin(origin, host) {
            return None;
        }
    }
    refuse_foreign_origin(headers)
}

/// Middleware that refuses, before any handler or CORS answer: clients outside the local
/// network and requests whose `Host` is not a local name (both unless the host allows
/// non-local clients, when any `Host` is served), and WebSocket upgrades whose `Origin` is
/// neither a local name nor the request's own `Host` (always). `allow_non_local_clients` is
/// read on every request, so a host settings change applies without a restart.
async fn auth_middleware(
    State(allow_non_local_clients): State<&'static AtomicBool>,
    ConnectInfo(addr): ConnectInfo<SocketAddr>,
    request: Request<Body>,
    next: Next,
) -> Result<Response<Body>, (StatusCode, String)> {
    let allow_non_local_clients = allow_non_local_clients.load(Ordering::SeqCst);
    if !allow_non_local_clients && !is_local_network_ip(&addr.ip()) {
        return Err((
            StatusCode::FORBIDDEN,
            format!(
                "Access denied: connections only allowed from local network. Your IP: {}",
                addr.ip()
            ),
        ));
    }

    let host = request
        .headers()
        .get(header::HOST)
        .and_then(|value| value.to_str().ok());
    let host_allowed = if allow_non_local_clients {
        host.is_some()
    } else {
        is_allowed_host(host)
    };
    if !host_allowed {
        tracing::warn!("[Server] Refused request for host {:?}", host);
        return Err((StatusCode::FORBIDDEN, REFUSED_HOST_MESSAGE.to_string()));
    }

    if is_websocket_upgrade(request.headers()) {
        if let Some(refused) = refuse_websocket_origin(request.headers(), host) {
            return Ok(refused);
        }
    }

    Ok(next.run(request).await)
}

/// Validate CORS origin - only allow local network origins
fn validate_cors_origin(origin: &HeaderValue, _request_parts: &axum::http::request::Parts) -> bool {
    origin
        .to_str()
        .is_ok_and(|origin| is_allowed_origin(Some(origin)))
}

/// Wrap `routes` in CORS and, outside it, the access checks, so a refused client gets a 403
/// and never a CORS answer
pub(super) fn guard(routes: Router, allow_non_local_clients: &'static AtomicBool) -> Router {
    // CORS layer with origin validation
    // Only allow origins from local network addresses
    let cors = CorsLayer::new()
        .allow_origin(AllowOrigin::predicate(validate_cors_origin))
        .allow_methods(Any)
        .allow_headers(Any);

    routes.layer(cors).layer(middleware::from_fn_with_state(
        allow_non_local_clients,
        auth_middleware,
    ))
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::io::Read;

    use crate::server::test_support::{TempDir, upgrade_request};
    use crate::settings::GlobalSettings;

    #[test]
    fn host_check_accepts_ip_literals_localhost_and_mdns_names() {
        for good in [
            "192.168.1.5:8765",
            "192.168.1.5",
            "[::1]:8765",
            "[fe80::1]",
            "localhost",
            "localhost:8765",
            "pc.local",
            "PC.LOCAL:8765",
        ] {
            assert!(is_allowed_host(Some(good)), "{good:?} should be accepted");
        }
    }

    #[test]
    fn host_check_refuses_other_names_and_a_missing_host() {
        for bad in [
            "evil.example",
            "evil.example:8765",
            "127.0.0.1.evil.example",
            "localhost.evil.example",
            ".local",
            "pc.local:notaport",
            "[::1",
            "::1",
            "",
        ] {
            assert!(!is_allowed_host(Some(bad)), "{bad:?} should be refused");
        }
        assert!(!is_allowed_host(None), "a missing Host should be refused");
    }

    #[test]
    fn origin_check_allows_absent_and_local_origins() {
        for good in [
            None,
            Some("http://192.168.1.5:8765"),
            Some("https://localhost"),
            Some("http://[::1]:8765"),
            Some("http://pc.local:8765"),
        ] {
            assert!(is_allowed_origin(good), "{good:?} should be allowed");
        }
    }

    #[test]
    fn origin_check_refuses_foreign_and_opaque_origins() {
        for bad in [
            "http://evil.example",
            "http://127.0.0.1.evil.example:8765",
            "null",
            "file:///C:/x.html",
            "ws://localhost:8765",
            "not a url",
        ] {
            assert!(!is_allowed_origin(Some(bad)), "{bad:?} should be refused");
        }
    }

    #[test]
    fn local_network_ip_table() {
        let cases = [
            ("127.0.0.1", true),
            ("127.255.0.9", true),
            ("10.0.0.1", true),
            ("172.16.0.1", true),
            ("172.31.255.255", true),
            ("172.15.0.1", false),
            ("172.32.0.1", false),
            ("192.168.1.5", true),
            ("192.169.0.1", false),
            ("169.254.1.1", true),
            ("8.8.8.8", false),
            ("100.64.0.1", false),
            ("::1", true),
            ("fe80::1", true),
            ("febf::1", true),
            ("fec0::1", false),
            ("fc00::1", true),
            ("fd12:3456::1", true),
            ("2001:db8::1", false),
        ];
        for (ip, local) in cases {
            let parsed: IpAddr = ip.parse().expect("test address parses");
            assert_eq!(is_local_network_ip(&parsed), local, "{ip}");
        }
    }

    #[test]
    fn origin_check_refuses_public_ip_origin() {
        assert!(!is_allowed_origin(Some("http://203.0.113.5")));
    }

    #[test]
    fn host_check_accepts_single_label_names() {
        for good in ["DESKTOP-ABC:8765", "desktop-abc", "mypc"] {
            assert!(is_allowed_host(Some(good)), "{good:?} should be accepted");
        }
        for bad in [
            "8.8.8.8",
            "203.0.113.5:8765",
            "[2001:db8::1]:8765",
            "-pc",
            "my_pc",
        ] {
            assert!(!is_allowed_host(Some(bad)), "{bad:?} should be refused");
        }
    }

    /// Bounds a wait that only a broken server reaches.
    const HANG_GUARD: std::time::Duration = std::time::Duration::from_secs(300);

    /// A flag private to one test, as the server reads `ALLOW_NON_LOCAL_CLIENTS`.
    fn test_flag(value: bool) -> &'static AtomicBool {
        Box::leak(Box::new(AtomicBool::new(value)))
    }

    /// Serves the access checks around a route that always answers 200 "ok", on a free
    /// loopback port. The server stops when the returned runtime is dropped.
    fn serve_guarded(
        allow_non_local_clients: &'static AtomicBool,
    ) -> (tokio::runtime::Runtime, SocketAddr) {
        let runtime = tokio::runtime::Runtime::new().expect("start runtime");
        let listener = std::net::TcpListener::bind("127.0.0.1:0").expect("bind free port");
        listener
            .set_nonblocking(true)
            .expect("non-blocking listener");
        let addr = listener.local_addr().expect("listener address");
        let app = guard(
            Router::new().fallback(|| async { "ok" }),
            allow_non_local_clients,
        );
        runtime.spawn(async move {
            let listener = tokio::net::TcpListener::from_std(listener).expect("tokio listener");
            axum::serve(
                listener,
                app.into_make_service_with_connect_info::<SocketAddr>(),
            )
            .await
            .expect("serve");
        });
        (runtime, addr)
    }

    /// Sends one raw HTTP/1.1 request and returns the status code and body.
    fn send(addr: SocketAddr, request: &str) -> (u16, String) {
        let (status, _, body) = send_for_head(addr, request);
        (status, body)
    }

    /// Sends one raw HTTP/1.1 request and returns the status code, the head and the body.
    fn send_for_head(addr: SocketAddr, request: &str) -> (u16, String, String) {
        use std::io::Write;
        let mut stream = std::net::TcpStream::connect(addr).expect("connect");
        stream
            .set_read_timeout(Some(HANG_GUARD))
            .expect("set read timeout");
        stream.write_all(request.as_bytes()).expect("send request");

        let mut response = Vec::new();
        let mut chunk = [0u8; 4096];
        let header_end = loop {
            let read = stream.read(&mut chunk).expect("read response");
            assert!(read > 0, "connection closed before the response headers");
            response.extend_from_slice(&chunk[..read]);
            if let Some(end) = response.windows(4).position(|w| w == b"\r\n\r\n") {
                break end + 4;
            }
        };
        let head = String::from_utf8_lossy(&response[..header_end]).to_string();
        let status = head
            .split(' ')
            .nth(1)
            .and_then(|code| code.parse().ok())
            .expect("status code");
        let length: usize = head
            .lines()
            .find_map(|line| {
                let (name, value) = line.split_once(':')?;
                name.eq_ignore_ascii_case("content-length")
                    .then(|| value.trim().parse().ok())?
            })
            .unwrap_or(0);
        while response.len() < header_end + length {
            let read = stream.read(&mut chunk).expect("read body");
            assert!(read > 0, "connection closed before the response body");
            response.extend_from_slice(&chunk[..read]);
        }
        let body = String::from_utf8_lossy(&response[header_end..header_end + length]).to_string();
        (status, head, body)
    }

    #[test]
    fn same_origin_websocket_upgrade_is_allowed_for_non_local_hosts() {
        let (_runtime, addr) = serve_guarded(test_flag(true));
        let host = "home.example.com:8765";
        let (status, _) = send(
            addr,
            &upgrade_request("/api/presence", host, "http://home.example.com:8765"),
        );
        assert_eq!(status, 200, "same-origin upgrade through a DNS name");
        for origin in ["ws://home.example.com:8765", "ftp://home.example.com:8765"] {
            let (status, _) = send(addr, &upgrade_request("/api/presence", host, origin));
            assert_eq!(status, 403, "non-http same-host origin {origin}");
        }
        let (status, _) = send(
            addr,
            &upgrade_request("/api/presence", host, "http://other.example.com:8765"),
        );
        assert_eq!(status, 403, "cross-origin upgrade through a DNS name");
    }

    #[test]
    fn cors_and_websocket_agree_on_origins() {
        let (_runtime, addr) = serve_guarded(test_flag(false));
        let host = "192.168.1.5:8765";
        for origin in [
            "http://8.8.8.8",
            "http://203.0.113.5:8765",
            "http://evil.example",
            "http://192.168.1.6:8765",
            "http://localhost:5173",
            "http://pc.local",
            "http://desktop-abc:8765",
        ] {
            let (_, head, _) = send_for_head(
                addr,
                &format!(
                    "OPTIONS /api/global-settings HTTP/1.1\r\nHost: {host}\r\nOrigin: {origin}\r\n\
                     Access-Control-Request-Method: POST\r\nConnection: close\r\n\r\n"
                ),
            );
            let cors_allows = head
                .to_ascii_lowercase()
                .contains("access-control-allow-origin");
            let (status, _) = send(addr, &upgrade_request("/api/presence", host, origin));
            assert_eq!(
                cors_allows,
                status == 200,
                "CORS and WebSocket disagree on {origin}"
            );
            if origin == "http://8.8.8.8" {
                assert!(!cors_allows, "{origin} should be refused");
            }
        }
    }

    fn get(addr: SocketAddr, host: &str) -> (u16, String) {
        send(
            addr,
            &format!("GET / HTTP/1.1\r\nHost: {host}\r\nConnection: close\r\n\r\n"),
        )
    }

    const REFUSED_HOST_TEXT: &str = "Access denied: connect using this PC's IP address, its \
        name, or name.local. To allow other addresses, turn on 'Allow devices outside the local \
        network' in Settings on the host.";

    #[test]
    fn refused_host_gets_403_with_guidance() {
        let (_runtime, addr) = serve_guarded(test_flag(false));
        assert_eq!(get(addr, "DESKTOP-ABC:8765"), (200, "ok".to_string()));
        assert_eq!(
            get(addr, "evil.example:8765"),
            (403, REFUSED_HOST_TEXT.to_string())
        );
    }

    #[test]
    fn foreign_origin_websocket_upgrade_is_refused_on_every_socket_route() {
        let (_runtime, addr) = serve_guarded(test_flag(false));
        for path in ["/api/observations/ws", "/api/presence"] {
            let upgrade = |origin: &str| {
                format!(
                    "GET {path} HTTP/1.1\r\nHost: 192.168.1.5:8765\r\nUpgrade: websocket\r\n\
                     Connection: Upgrade\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\
                     Sec-WebSocket-Version: 13\r\nOrigin: {origin}\r\n\r\n"
                )
            };
            let (status, _) = send(addr, &upgrade("http://evil.example"));
            assert_eq!(status, 403, "foreign-Origin upgrade to {path}");
            let (status, _) = send(addr, &upgrade("http://192.168.1.5:8765"));
            assert_eq!(
                status, 200,
                "local-Origin upgrade to {path} reaches the route"
            );
        }
    }

    #[test]
    fn preflight_from_refused_host_gets_403_not_a_cors_answer() {
        let (_runtime, addr) = serve_guarded(test_flag(false));
        let (status, _) = send(
            addr,
            "OPTIONS /api/global-settings HTTP/1.1\r\nHost: evil.example\r\n\
             Origin: http://192.168.1.5:8765\r\nAccess-Control-Request-Method: POST\r\n\
             Connection: close\r\n\r\n",
        );
        assert_eq!(status, 403);
    }

    #[test]
    fn allow_non_local_clients_applies_to_the_next_request() {
        let settings_dir = TempDir::new("allow-non-local");
        let settings_file = settings_dir.0.join("global-settings.json");
        let flag = test_flag(false);
        let (_runtime, addr) = serve_guarded(flag);
        assert_eq!(
            get(addr, "mypc.lan:8765").0,
            403,
            "off: a DNS name is refused"
        );

        let mut settings = GlobalSettings::default();
        settings.server.allow_non_local_clients = true;
        crate::settings::write_host_settings_file(&settings_file, settings.clone(), flag)
            .expect("host write");
        assert_eq!(
            get(addr, "mypc.lan:8765").0,
            200,
            "on: any host name is served"
        );

        settings.server.allow_non_local_clients = false;
        crate::settings::write_host_settings_file(&settings_file, settings, flag)
            .expect("host write");
        assert_eq!(get(addr, "mypc.lan:8765").0, 403, "off again: refused");
    }
}
