//! Tells the open pages that airport data the devices share was saved: bookmarks, default views
//! and label positions. The news names nothing, so a page reads the settings again to learn more.

use std::sync::OnceLock;

use serde_json::Value;
use tauri::Emitter;
use tokio::sync::broadcast;

/// What the desktop page hears once a browser has saved airport data.
const AIRPORTS_CHANGED_EVENT: &str = "shared-airports-changed";

/// The news for the browsers. It lives with the app, so it survives a server restart.
fn airport_news() -> &'static broadcast::Sender<()> {
    static AIRPORT_NEWS: OnceLock<broadcast::Sender<()>> = OnceLock::new();
    AIRPORT_NEWS.get_or_init(|| broadcast::channel(16).0)
}

/// The news of airport data saved from now on.
pub fn subscribe() -> broadcast::Receiver<()> {
    airport_news().subscribe()
}

/// Runs the desktop page's `write` of `changes`, then tells the browsers of airport data in it.
pub(super) fn announce_host_write<T>(
    changes: Value,
    write: impl FnOnce(Value) -> Result<T, String>,
) -> Result<T, String> {
    write_and_announce(airport_news(), changes, write, || {})
}

/// Runs a browser's `write` of `changes`, then tells the browsers and the desktop page of airport
/// data in it.
pub fn announce_remote_write<T>(
    app: &tauri::AppHandle,
    changes: Value,
    write: impl FnOnce(Value) -> Result<T, String>,
) -> Result<T, String> {
    write_and_announce(airport_news(), changes, write, || {
        if let Err(e) = app.emit(AIRPORTS_CHANGED_EVENT, ()) {
            tracing::warn!("[Settings] The desktop page was not told of saved airports: {e}");
        }
    })
}

/// Runs `write` with `changes`. Once it has succeeded, and only when the changes hold airport data,
/// sends the news and calls `tell_desktop`.
fn write_and_announce<T>(
    news: &broadcast::Sender<()>,
    changes: Value,
    write: impl FnOnce(Value) -> Result<T, String>,
    tell_desktop: impl FnOnce(),
) -> Result<T, String> {
    let holds_airports = changes.pointer("/viewports/airportConfigs").is_some();
    let written = write(changes)?;
    if holds_airports {
        // It fails only when no browser listens
        let _ = news.send(());
        tell_desktop();
    }
    Ok(written)
}

#[cfg(test)]
mod tests {
    use std::sync::atomic::AtomicBool;

    use serde_json::json;
    use tokio::sync::broadcast::error::TryRecvError;

    use super::*;
    use crate::settings::changes::write_host_settings;
    use crate::settings::tests::TempSettingsFile;
    use crate::settings::{apply_remote_write, GlobalSettings};

    /// What a write told: how many notices the sockets got, and how often the desktop was told.
    #[derive(Debug, PartialEq)]
    struct Told {
        sockets: usize,
        desktop: usize,
    }

    const NOBODY: Told = Told {
        sockets: 0,
        desktop: 0,
    };

    /// Announces `write` on a channel of its own, and checks that no news is sent while it runs.
    fn told_by<T>(
        changes: Value,
        write: impl FnOnce(Value) -> Result<T, String>,
    ) -> (Result<T, String>, Told) {
        let (news, mut heard) = broadcast::channel(16);
        let mut during = news.subscribe();
        let mut desktop = 0;
        let result = write_and_announce(
            &news,
            changes,
            |changes| {
                let written = write(changes);
                assert_eq!(during.try_recv(), Err(TryRecvError::Empty));
                written
            },
            || desktop += 1,
        );
        let sockets = std::iter::from_fn(|| heard.try_recv().ok()).count();
        (result, Told { sockets, desktop })
    }

    fn label_position(position: Value) -> Value {
        json!({ "viewports": { "airportConfigs": { "KOAK": { "datablockPosition": position } } } })
    }

    #[test]
    fn a_write_of_airport_data_is_announced_once_to_each_side() {
        let file = TempSettingsFile::new("news-airports");
        let (result, told) = told_by(label_position(json!(7)), |changes| {
            apply_remote_write(&file.0, changes)
        });
        result.expect("a browser write");
        let once = Told {
            sockets: 1,
            desktop: 1,
        };
        assert_eq!(told, once);
    }

    #[test]
    fn a_write_without_airport_data_announces_nothing() {
        let file = TempSettingsFile::new("news-other");
        for changes in [
            json!({ "display": { "leaderDistance": 2.5 } }),
            json!({ "viewports": { "lastAirportIcao": "KOAK" } }),
            json!({}),
        ] {
            let (result, told) = told_by(changes.clone(), |changes| {
                apply_remote_write(&file.0, changes)
            });
            result.expect("a browser write");
            assert_eq!(told, NOBODY, "{changes}");
        }
    }

    #[test]
    fn a_refused_or_failed_write_announces_nothing() {
        let file = TempSettingsFile::new("news-refused");
        let refused = || label_position(json!("left"));
        let (result, told) = told_by(refused(), |changes| apply_remote_write(&file.0, changes));
        result.expect_err("a browser change of a wrong type");
        assert_eq!(told, NOBODY);

        write_host_settings(
            &file.0,
            GlobalSettings::default(),
            json!({}),
            &AtomicBool::new(false),
            |_, _| {},
        )
        .expect("a file to merge into");
        let (result, told) = told_by(refused(), |changes| {
            let flag = AtomicBool::new(false);
            write_host_settings(
                &file.0,
                GlobalSettings::default(),
                changes,
                &flag,
                |_, _| {},
            )
        });
        result.expect_err("a desktop change of a wrong type");
        assert_eq!(told, NOBODY);

        let (result, told) = told_by(label_position(json!(7)), |_| {
            Err::<(), _>("disk full".to_string())
        });
        result.expect_err("a write that failed");
        assert_eq!(told, NOBODY);
    }
}
