//! Where scenery comes from: the addresses, and the client that fetches them.

use std::time::Duration;

use futures_util::stream::{self, BoxStream};
use futures_util::{StreamExt, TryStreamExt};

use crate::scenery::{SceneryError, SceneryVersion};

const RELEASES_URL: &str = "https://github.com/leftos/towercab-3d-scenery/releases";
const CONNECT_TIMEOUT: Duration = Duration::from_secs(10);
const READ_TIMEOUT: Duration = Duration::from_secs(30);
/// The name the app gives itself in every request.
const USER_AGENT: &str = concat!("TowerCab3D/", env!("CARGO_PKG_VERSION"));

/// Why a fetch failed, for the log.
#[derive(Debug)]
pub struct FetchError(pub String);

/// The body of a fetched URL, in chunks. It ends at its first error.
pub type Body = BoxStream<'static, Result<Vec<u8>, FetchError>>;

/// Where the store gets its files from.
pub trait ScenerySource: Send + Sync {
    /// Fetches `url`. A request that fails gives a body whose first item is the error.
    fn fetch(&self, url: &str) -> Body;
}

/// Logs a failed fetch.
pub(super) fn fetch_error(url: &str, error: &FetchError) -> SceneryError {
    tracing::warn!("[Scenery] Failed to fetch {url}: {}", error.0);
    SceneryError::Unavailable
}

pub(super) fn list_url() -> String {
    format!("{RELEASES_URL}/latest/download/scenery-1.txt")
}

/// The tag of the GitHub release that holds the files of one version of an airport.
fn airport_tag(code: &str, version: SceneryVersion) -> String {
    format!("{code}-v{version}")
}

pub(super) fn file_url(code: &str, version: SceneryVersion, name: &str) -> String {
    let tag = airport_tag(code, version);
    format!("{RELEASES_URL}/download/{tag}/{name}")
}

/// Fetches over HTTPS only, following redirects: GitHub hands release files to another host.
pub struct HttpSource {
    client: reqwest::Client,
}

impl HttpSource {
    /// Fails when the system's TLS cannot be set up.
    pub fn new() -> Result<Self, reqwest::Error> {
        let client = client_builder().build()?;
        Ok(Self { client })
    }
}

/// No total timeout: a large file on a slow line may take as long as bytes keep arriving. No
/// compression either: downloads are checked against their listed size and SHA-256 as sent.
pub(super) fn client_builder() -> reqwest::ClientBuilder {
    reqwest::Client::builder()
        .user_agent(USER_AGENT)
        .https_only(true)
        .connect_timeout(CONNECT_TIMEOUT)
        .read_timeout(READ_TIMEOUT)
        .no_gzip()
}

impl ScenerySource for HttpSource {
    fn fetch(&self, url: &str) -> Body {
        let request = self.client.get(url);
        stream::once(async move { request.send().await?.error_for_status() })
            .map_ok(|response| {
                stream::try_unfold(response, |mut response| async move {
                    let chunk = response.chunk().await?;
                    Ok::<_, reqwest::Error>(chunk.map(|bytes| (bytes.to_vec(), response)))
                })
            })
            .try_flatten()
            .map_err(|e| FetchError(format!("{e:?}")))
            .boxed()
    }
}
