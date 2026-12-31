//! Helpers shared by the tests of the server's modules.

use std::fs;
use std::net::SocketAddr;
use std::path::PathBuf;
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpStream;

use super::paths::ResolveError;

/// Every key the objects of the JSON array `entries` hold.
pub(super) fn entry_keys(entries: &serde_json::Value) -> std::collections::BTreeSet<String> {
    let entries = entries.as_array().expect("entries are an array");
    assert!(!entries.is_empty(), "no entries to check");
    entries
        .iter()
        .flat_map(|entry| entry.as_object().expect("entry is an object").keys())
        .cloned()
        .collect()
}

pub(super) fn key_set(keys: &[&str]) -> std::collections::BTreeSet<String> {
    keys.iter().map(|key| key.to_string()).collect()
}

/// A WebSocket upgrade request for `path` with the given `Host` and `Origin`.
pub(super) fn upgrade_request(path: &str, host: &str, origin: &str) -> String {
    format!(
        "GET {path} HTTP/1.1\r\nHost: {host}\r\nUpgrade: websocket\r\nConnection: Upgrade\r\n\
         Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\nSec-WebSocket-Version: 13\r\n\
         Origin: {origin}\r\n\r\n"
    )
}

/// Bounds a wait on a socket that only a broken one reaches.
pub(super) const RELAY_GUARD: Duration = Duration::from_secs(15);

/// Serves `app` on a free loopback port.
pub(super) async fn serve_on_loopback(
    app: axum::Router,
) -> (SocketAddr, tokio::task::JoinHandle<()>) {
    let listener = tokio::net::TcpListener::bind("127.0.0.1:0")
        .await
        .expect("bind a free port");
    let addr = listener.local_addr().expect("listener address");
    let service = app.into_make_service_with_connect_info::<SocketAddr>();
    let task = tokio::spawn(async move {
        let _ = axum::serve(listener, service).await;
    });
    (addr, task)
}

/// A WebSocket client on a raw socket, so tests read the exact bytes the server sends.
pub(super) struct RelayClient {
    stream: TcpStream,
}

impl RelayClient {
    /// Opens a WebSocket at `path` and returns the client once it is upgraded.
    pub(super) async fn connect(addr: SocketAddr, path: &str) -> Self {
        let mut stream = TcpStream::connect(addr).await.expect("connect");
        let request = upgrade_request(path, "127.0.0.1:8765", "http://127.0.0.1:8765");
        stream
            .write_all(request.as_bytes())
            .await
            .expect("send the upgrade request");
        let mut head = Vec::new();
        let mut byte = [0u8; 1];
        loop {
            let read = tokio::time::timeout(RELAY_GUARD, stream.read(&mut byte))
                .await
                .expect("an upgrade response within the hang guard")
                .expect("read the upgrade response");
            assert!(read > 0, "closed before the upgrade response ended");
            head.push(byte[0]);
            if head.ends_with(b"\r\n\r\n") {
                break;
            }
        }
        let head = String::from_utf8(head).expect("a text upgrade response");
        assert!(head.starts_with("HTTP/1.1 101"), "{head}");
        Self { stream }
    }

    /// Sends a masked text frame, as a browser does.
    pub(super) async fn send_text(&mut self, text: &str) {
        self.send_frame(0x1, text.as_bytes()).await;
    }

    /// Sends a whole masked frame with the given opcode.
    pub(super) async fn send_frame(&mut self, opcode: u8, payload: &[u8]) {
        assert!(payload.len() < 126, "the test frame fits one length byte");
        let mut frame = vec![0x80 | opcode, 0x80 | payload.len() as u8, 0, 0, 0, 0];
        frame.extend_from_slice(payload);
        self.stream.write_all(&frame).await.expect("send a frame");
        self.stream.flush().await.expect("flush the frame");
    }

    /// The next frame's opcode and payload, or `None` once the server closed the socket.
    pub(super) async fn next_frame(&mut self) -> Option<(u8, Vec<u8>)> {
        tokio::time::timeout(RELAY_GUARD, read_frame(&mut self.stream))
            .await
            .expect("a frame or a close within the hang guard")
    }

    /// Waits until the server closes the socket; a close frame before the end is fine.
    pub(super) async fn expect_closed(&mut self) {
        loop {
            match self.next_frame().await {
                None => return,
                Some((0x8, _)) => {}
                Some((opcode, payload)) => {
                    panic!("the socket stayed open: opcode {opcode}, payload {payload:?}")
                }
            }
        }
    }
}

/// Reads one WebSocket frame from the server, or `None` at the end of the stream.
async fn read_frame(stream: &mut TcpStream) -> Option<(u8, Vec<u8>)> {
    let mut first = [0u8; 1];
    if stream.read(&mut first).await.expect("read a frame") == 0 {
        return None;
    }
    let mut second = [0u8; 1];
    stream
        .read_exact(&mut second)
        .await
        .expect("read the frame length");
    let opcode = first[0] & 0x0f;
    let mut length = usize::from(second[0] & 0x7f);
    if length == 126 {
        let mut extended = [0u8; 2];
        stream
            .read_exact(&mut extended)
            .await
            .expect("read the frame length");
        length = usize::from(u16::from_be_bytes(extended));
    } else if length == 127 {
        let mut extended = [0u8; 8];
        stream
            .read_exact(&mut extended)
            .await
            .expect("read the frame length");
        length = usize::try_from(u64::from_be_bytes(extended)).expect("a frame length");
    }
    let mut payload = vec![0u8; length];
    stream
        .read_exact(&mut payload)
        .await
        .expect("read the frame payload");
    Some((opcode, payload))
}

/// A fresh, empty folder under the system temp folder, removed when dropped.
pub(super) struct TempDir(pub(super) PathBuf);

impl TempDir {
    pub(super) fn new(name: &str) -> Self {
        let dir = std::env::temp_dir().join(format!("tc3d-server-{}-{}", name, std::process::id()));
        if dir.exists() {
            fs::remove_dir_all(&dir).expect("clear stale temp dir");
        }
        fs::create_dir_all(&dir).expect("create temp dir");
        Self(dir)
    }

    /// The folder's canonical path, as the server state holds the dist folder.
    pub(super) fn canonical(&self) -> PathBuf {
        self.0.canonicalize().expect("canonicalise temp dir")
    }
}

impl Drop for TempDir {
    fn drop(&mut self) {
        if let Err(e) = fs::remove_dir_all(&self.0) {
            eprintln!("failed to remove temp dir {:?}: {}", self.0, e);
        }
    }
}

/// Asserts `resolved` was accepted and names a path under `root`, canonically when it exists.
pub(super) fn assert_inside(resolved: Result<PathBuf, ResolveError>, root: &std::path::Path) {
    let resolved = resolved.expect("path should be accepted");
    let inside = match resolved.canonicalize() {
        Ok(canonical) => canonical.starts_with(root.canonicalize().expect("canonicalise root")),
        Err(_) => resolved.starts_with(root),
    };
    assert!(inside, "{:?} is not inside {:?}", resolved, root);
}

/// Asserts `resolved` was refused as outside its root, naming `input` on failure.
pub(super) fn assert_refused(resolved: Result<PathBuf, ResolveError>, input: &str) {
    assert!(
        matches!(resolved, Err(ResolveError::Outside)),
        "{:?} should be refused, got {:?}",
        input,
        resolved
    );
}
