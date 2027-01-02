//! Where scenery comes from: the addresses, and the client that fetches them.

use std::time::Duration;

use futures_util::stream::{self, BoxStream};
use futures_util::{StreamExt, TryStreamExt};
use reqwest::{header, RequestBuilder, Response, StatusCode};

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

    /// Fetches the `size` bytes of `url` from `offset` on, `size` being at least 1. Fails as `fetch`
    /// does, also when the server would send the whole file instead.
    fn fetch_range(&self, url: &str, offset: u64, size: u64) -> Body;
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

/// The archive that holds the lake and river files of all airports.
pub(super) fn water_url(release: u32) -> String {
    format!("{RELEASES_URL}/download/water-{release}/water.bin")
}

/// Whether the status says that the body is the part asked for. A server that ignores the range
/// answers 200 with the whole file.
pub(super) fn is_partial(status: StatusCode) -> bool {
    status == StatusCode::PARTIAL_CONTENT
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

/// Logged with the whole chain of causes.
fn failed(error: reqwest::Error) -> FetchError {
    FetchError(format!("{error:?}"))
}

/// Sends a request and streams the answer's body once `accept` has taken its status.
fn stream_body(
    request: RequestBuilder,
    accept: impl FnOnce(Response) -> Result<Response, FetchError> + Send + 'static,
) -> Body {
    stream::once(async move { accept(request.send().await.map_err(failed)?) })
        .map_ok(|response| {
            stream::try_unfold(response, |mut response| async move {
                let chunk = response.chunk().await.map_err(failed)?;
                Ok::<_, FetchError>(chunk.map(|bytes| (bytes.to_vec(), response)))
            })
        })
        .try_flatten()
        .boxed()
}

impl ScenerySource for HttpSource {
    fn fetch(&self, url: &str) -> Body {
        stream_body(self.client.get(url), |response| {
            response.error_for_status().map_err(failed)
        })
    }

    fn fetch_range(&self, url: &str, offset: u64, size: u64) -> Body {
        let range = format!("bytes={offset}-{}", offset + size - 1);
        let request = self.client.get(url).header(header::RANGE, range);
        stream_body(request, |response| {
            let status = response.status();
            if is_partial(status) {
                return Ok(response);
            }
            Err(FetchError(format!("status {status} to a range request")))
        })
    }
}
