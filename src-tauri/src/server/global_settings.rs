//! Reads and writes the global settings for remote browsers.

use std::sync::Arc;

use axum::{
    extract::State,
    handler::Handler,
    http::StatusCode,
    routing::{get, MethodRouter},
    Json,
};

use crate::settings::{
    apply_remote_write, get_global_settings_file, news, read_remote_view, GlobalSettings,
};

use super::{remote_error, run_blocking, ServerState};

/// Which settings route an error came from: `GET` reads the settings file, `PATCH` writes it.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum SettingsRoute {
    Read,
    Write,
}

/// The error a settings route sends a remote client: fixed text, with the detail, which names the
/// settings file, kept in the host log.
fn settings_error(route: SettingsRoute, detail: String) -> (StatusCode, String) {
    let message = match route {
        SettingsRoute::Read => "Could not read the settings",
        SettingsRoute::Write => "Could not save the settings",
    };
    remote_error(message, detail)
}

/// The methods of `/api/global-settings`: `GET` runs `read`, `PATCH` runs `write`, and any other
/// gets a 405. `POST` is none of them: a page that posts its whole settings would undo what others
/// saved.
pub(super) fn settings_methods<S, Read, ReadArgs, Write, WriteArgs>(
    read: Read,
    write: Write,
) -> MethodRouter<S>
where
    S: Clone + Send + Sync + 'static,
    Read: Handler<ReadArgs, S>,
    ReadArgs: 'static,
    Write: Handler<WriteArgs, S>,
    WriteArgs: 'static,
{
    get(read).patch(write)
}

/// GET /api/global-settings - Return the remote view of the global settings
pub(super) async fn get_global_settings(
    State(state): State<Arc<ServerState>>,
) -> Result<Json<GlobalSettings>, (StatusCode, String)> {
    let failed = |e: String| settings_error(SettingsRoute::Read, e);
    let settings_file = get_global_settings_file(&state.app_handle).map_err(failed)?;
    let view = run_blocking(move || read_remote_view(&settings_file))
        .await
        .map_err(failed)?;
    Ok(Json(view))
}

/// PATCH /api/global-settings - Merge a remote client's changes into the settings, keeping every
/// host-owned and secret field, announce airport data among them to the open pages, and return the
/// remote view of the result
pub(super) async fn update_global_settings(
    State(state): State<Arc<ServerState>>,
    Json(changes): Json<serde_json::Value>,
) -> Result<Json<GlobalSettings>, (StatusCode, String)> {
    let failed = |e: String| settings_error(SettingsRoute::Write, e);
    let settings_file = get_global_settings_file(&state.app_handle).map_err(failed)?;

    let view = run_blocking(move || {
        news::announce_remote_write(&state.app_handle, changes, |changes| {
            apply_remote_write(&settings_file, changes)
        })
    })
    .await
    .map_err(failed)?;

    tracing::info!("[Server] Updated global settings via API");
    Ok(Json(view))
}

#[cfg(test)]
mod tests {
    use axum::Router;

    use super::*;
    use crate::server::test_support::serve_on_loopback;
    use crate::settings::host_path_walk::{assert_holds_no_host_path, HOST_PATHS};

    #[tokio::test]
    async fn a_whole_post_is_refused_and_changes_go_by_patch() {
        let route = settings_methods(|| async { "read" }, || async { "written" });
        let app = Router::new()
            .route("/api/global-settings", route)
            .fallback(|| async { "page" });
        let (addr, server) = serve_on_loopback(app).await;
        let client = reqwest::Client::builder()
            .no_proxy()
            .build()
            .expect("build a client");

        let mut answers = Vec::new();
        for method in ["GET", "PATCH", "POST", "PUT"] {
            let method = reqwest::Method::from_bytes(method.as_bytes()).expect("a method");
            let response = client
                .request(method, format!("http://{addr}/api/global-settings"))
                .send()
                .await
                .expect("an answer");
            let status = response.status().as_u16();
            answers.push((status, response.text().await.expect("a body")));
        }
        server.abort();

        let expected = [(200, "read"), (200, "written"), (405, ""), (405, "")];
        assert_eq!(
            answers,
            expected.map(|(status, body)| (status, body.to_string()))
        );
    }

    #[test]
    fn settings_errors_send_fixed_text_holding_no_host_path() {
        for path in HOST_PATHS {
            let detail = format!("Failed to read global settings \"{path}\": access denied");
            for (route, expected) in [
                (SettingsRoute::Read, "Could not read the settings"),
                (SettingsRoute::Write, "Could not save the settings"),
            ] {
                let (status, body) = settings_error(route, detail.clone());
                assert_eq!(status, StatusCode::INTERNAL_SERVER_ERROR);
                assert_eq!(
                    body, expected,
                    "{route:?} sent a body naming the settings file"
                );
                assert_holds_no_host_path(&serde_json::Value::String(body));
            }
        }
    }
}
