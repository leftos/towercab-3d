//! Live ADS-B traffic from adsb.fi.
//!
//! One command fetches the aircraft around a point and returns the answer as
//! text. Every request of the process goes through one limiter, which keeps
//! starts apart and pauses after adsb.fi refuses a request.

use std::error::Error;
use std::pin::pin;
use std::sync::OnceLock;
use std::time::Duration;

use futures_util::stream::{self, Stream, StreamExt};
use parking_lot::Mutex;
use serde::Deserialize;
use tokio::time::Instant;

const ADSB_API_URL: &str = "https://opendata.adsb.fi/api/v3";
const MAX_RADIUS_NM: u16 = 250;
/// The least time between the starts of two requests. It is well over the one
/// second adsb.fi allows, since a first request also spends time connecting.
const MIN_START_GAP: Duration = Duration::from_millis(1500);
const FIRST_PAUSE: Duration = Duration::from_secs(60);
const MAX_PAUSE: Duration = Duration::from_secs(600);
const CONNECT_TIMEOUT: Duration = Duration::from_secs(5);
const TOTAL_TIMEOUT: Duration = Duration::from_secs(10);
const MAX_ANSWER_BYTES: usize = 8 * 1024 * 1024;
/// The name the app gives itself in every request.
const USER_AGENT: &str = concat!("TowerCab3D/", env!("CARGO_PKG_VERSION"));

/// The one limiter of the process.
static LIMITER: Limiter = Limiter::new();

/// The area to fetch: a centre and a radius in nautical miles.
#[derive(Debug, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct AdsbTrafficParams {
    pub latitude: f64,
    pub longitude: f64,
    pub radius_nm: u16,
}

/// The pause adsb.fi asked for, and how long the last one was.
struct Backoff {
    /// When the latest pause began.
    since: Option<Instant>,
    until: Option<Instant>,
    last: Duration,
}

/// Gives leave to start a request.
struct Limiter {
    /// The start of the last request. Callers queue on this lock in turn.
    last_start: tokio::sync::Mutex<Option<Instant>>,
    backoff: Mutex<Backoff>,
}

impl Limiter {
    const fn new() -> Self {
        Self {
            last_start: tokio::sync::Mutex::const_new(None),
            backoff: Mutex::new(Backoff {
                since: None,
                until: None,
                last: Duration::ZERO,
            }),
        }
    }

    /// Waits for the caller's turn and returns the request's start, or
    /// refuses at once during a pause.
    async fn leave(&self) -> Result<Instant, String> {
        self.refuse_in_pause()?;
        let mut last_start = self.last_start.lock().await;
        self.refuse_in_pause()?;
        if let Some(previous) = *last_start {
            tokio::time::sleep_until(previous + MIN_START_GAP).await;
            self.refuse_in_pause()?;
        }
        let started = Instant::now();
        *last_start = Some(started);
        Ok(started)
    }

    fn refuse_in_pause(&self) -> Result<(), String> {
        let until = self.backoff.lock().until;
        let left = until.map_or(Duration::ZERO, |until| {
            until.saturating_duration_since(Instant::now())
        });
        if left.is_zero() {
            return Ok(());
        }
        let seconds = left.as_nanos().div_ceil(1_000_000_000);
        Err(format!(
            "adsb.fi asked for a pause; trying again in {seconds} s"
        ))
    }

    /// Takes note of an answer's status: 403 and 429 start or double the
    /// pause, a 2xx ends the doubling. The answer to a request that started
    /// before the latest pause began changes nothing.
    fn answered(&self, started: Instant, status: u16) {
        let mut backoff = self.backoff.lock();
        if backoff.since.is_some_and(|since| started < since) {
            return;
        }
        match status {
            403 | 429 => {
                let now = Instant::now();
                backoff.last = (backoff.last * 2).clamp(FIRST_PAUSE, MAX_PAUSE);
                backoff.since = Some(now);
                backoff.until = backoff.until.max(Some(now + backoff.last));
            }
            200..=299 => backoff.last = Duration::ZERO,
            _ => {}
        }
    }
}

fn traffic_url(params: &AdsbTrafficParams) -> Result<String, String> {
    let refused = |name: &str| Err(format!("ADS-B request refused: {name} is out of range"));
    if !(-90.0..=90.0).contains(&params.latitude) {
        return refused("latitude");
    }
    if !(-180.0..=180.0).contains(&params.longitude) {
        return refused("longitude");
    }
    if !(1..=MAX_RADIUS_NM).contains(&params.radius_nm) {
        return refused("radius");
    }
    Ok(format!(
        "{ADSB_API_URL}/lat/{:.4}/lon/{:.4}/dist/{}",
        params.latitude, params.longitude, params.radius_nm
    ))
}

/// `what`, followed by the error and everything that caused it.
fn with_causes(what: &str, error: &(dyn Error + 'static)) -> String {
    let causes: String = std::iter::successors(Some(error), |error| (*error).source())
        .map(|error| format!(": {error}"))
        .collect();
    format!("{what}{causes}")
}

fn unreachable_error(error: reqwest::Error) -> String {
    with_causes("adsb.fi could not be reached", &error)
}

fn client() -> Result<&'static reqwest::Client, String> {
    static CLIENT: OnceLock<reqwest::Client> = OnceLock::new();
    if let Some(client) = CLIENT.get() {
        return Ok(client);
    }
    let client = reqwest::Client::builder()
        .connect_timeout(CONNECT_TIMEOUT)
        .timeout(TOTAL_TIMEOUT)
        .redirect(reqwest::redirect::Policy::none())
        .user_agent(USER_AGENT)
        .build()
        .map_err(unreachable_error)?;
    Ok(CLIENT.get_or_init(|| client))
}

/// Reads the body, giving up as soon as it passes the size limit.
async fn read_capped<C, E>(chunks: impl Stream<Item = Result<C, E>>) -> Result<String, String>
where
    C: AsRef<[u8]>,
    E: Error + 'static,
{
    let mut chunks = pin!(chunks);
    let mut body = Vec::new();
    while let Some(chunk) = chunks.next().await {
        let chunk = chunk.map_err(|error| with_causes("adsb.fi's answer broke off", &error))?;
        let chunk = chunk.as_ref();
        if body.len() + chunk.len() > MAX_ANSWER_BYTES {
            return Err("adsb.fi sent too much data".to_string());
        }
        body.extend_from_slice(chunk);
    }
    Ok(String::from_utf8_lossy(&body).into_owned())
}

/// The body of a 2xx answer, or why there is none.
async fn read_answer(response: reqwest::Response) -> Result<String, String> {
    let status = response.status();
    if !status.is_success() {
        return Err(format!("adsb.fi answered with HTTP {}", status.as_u16()));
    }
    let chunks = stream::unfold(response, |mut response| async move {
        let chunk = response.chunk().await.transpose()?;
        Some((chunk, response))
    });
    read_capped(chunks).await
}

/// Fetches the aircraft around a point from adsb.fi.
#[tauri::command]
pub async fn adsb_traffic(params: AdsbTrafficParams) -> Result<String, String> {
    let url = traffic_url(&params)?;
    let client = client()?;
    let started = LIMITER.leave().await?;
    let response = client.get(url).send().await.map_err(unreachable_error)?;
    LIMITER.answered(started, response.status().as_u16());
    read_answer(response).await
}

#[cfg(test)]
mod tests {
    use super::*;

    const SECOND: Duration = Duration::from_secs(1);

    fn params(latitude: f64, longitude: f64, radius_nm: u16) -> AdsbTrafficParams {
        AdsbTrafficParams {
            latitude,
            longitude,
            radius_nm,
        }
    }

    fn refusal(seconds: u64) -> String {
        format!("adsb.fi asked for a pause; trying again in {seconds} s")
    }

    async fn leave(limiter: &Limiter) -> Result<(), String> {
        limiter.leave().await.map(|_| ())
    }

    /// An answer to a request started now.
    fn answer(limiter: &Limiter, status: u16) {
        limiter.answered(Instant::now(), status);
    }

    fn response(status: u16, body: impl Into<reqwest::Body>) -> reqwest::Response {
        let mut response = axum::http::Response::new(body.into());
        *response.status_mut() = axum::http::StatusCode::from_u16(status).unwrap();
        reqwest::Response::from(response)
    }

    #[test]
    fn the_url_for_ksfo() {
        assert_eq!(
            traffic_url(&params(37.6189, -122.375, 10)).unwrap(),
            "https://opendata.adsb.fi/api/v3/lat/37.6189/lon/-122.3750/dist/10"
        );
    }

    #[test]
    fn each_parameter_out_of_range_is_refused() {
        let cases = [
            (params(90.1, 0.0, 10), "latitude"),
            (params(-90.1, 0.0, 10), "latitude"),
            (params(f64::NAN, 0.0, 10), "latitude"),
            (params(f64::INFINITY, 0.0, 10), "latitude"),
            (params(0.0, 180.1, 10), "longitude"),
            (params(0.0, -180.1, 10), "longitude"),
            (params(0.0, f64::NAN, 10), "longitude"),
            (params(0.0, f64::NEG_INFINITY, 10), "longitude"),
            (params(0.0, 0.0, 0), "radius"),
            (params(0.0, 0.0, 251), "radius"),
        ];
        for (refused, name) in cases {
            assert_eq!(
                traffic_url(&refused),
                Err(format!("ADS-B request refused: {name} is out of range"))
            );
        }
        assert!(traffic_url(&params(-90.0, 180.0, 1)).is_ok());
        assert!(traffic_url(&params(90.0, -180.0, 250)).is_ok());
    }

    #[tokio::test(start_paused = true)]
    async fn two_callers_start_1500_ms_apart() {
        let limiter = Limiter::new();
        let start = Instant::now();
        let call = || async {
            limiter.leave().await.unwrap();
            start.elapsed()
        };
        let (first, second) = tokio::join!(call(), call());
        assert_eq!(first, Duration::ZERO);
        assert_eq!(second, Duration::from_millis(1500));
    }

    #[tokio::test(start_paused = true)]
    async fn a_429_pauses_for_a_minute() {
        let limiter = Limiter::new();
        answer(&limiter, 429);
        assert_eq!(leave(&limiter).await, Err(refusal(60)));
        tokio::time::advance(Duration::from_millis(58_500)).await;
        assert_eq!(leave(&limiter).await, Err(refusal(2)));
        tokio::time::advance(Duration::from_millis(1500)).await;
        assert_eq!(leave(&limiter).await, Ok(()));
    }

    #[tokio::test(start_paused = true)]
    async fn the_pause_doubles_up_to_ten_minutes() {
        let limiter = Limiter::new();
        for (status, seconds) in [
            (429, 60),
            (403, 120),
            (429, 240),
            (429, 480),
            (403, 600),
            (429, 600),
        ] {
            answer(&limiter, status);
            assert_eq!(leave(&limiter).await, Err(refusal(seconds)));
            tokio::time::advance(SECOND * seconds as u32).await;
        }
    }

    #[tokio::test(start_paused = true)]
    async fn only_a_2xx_answer_resets_the_pause() {
        let limiter = Limiter::new();
        answer(&limiter, 429);
        tokio::time::advance(SECOND * 60).await;
        answer(&limiter, 500);
        answer(&limiter, 429);
        assert_eq!(leave(&limiter).await, Err(refusal(120)));
        tokio::time::advance(SECOND * 120).await;
        answer(&limiter, 200);
        answer(&limiter, 429);
        assert_eq!(leave(&limiter).await, Err(refusal(60)));
    }

    #[tokio::test(start_paused = true)]
    async fn a_waiting_caller_is_refused_when_a_pause_starts() {
        let limiter = Limiter::new();
        limiter.leave().await.unwrap();
        let (waiting, ()) = tokio::join!(leave(&limiter), async {
            tokio::time::sleep(Duration::from_millis(100)).await;
            answer(&limiter, 429);
        });
        // One second of the pause has gone by when the caller's turn comes.
        assert_eq!(waiting, Err(refusal(59)));
    }

    #[tokio::test(start_paused = true)]
    async fn the_seconds_left_are_rounded_up_from_the_whole_time() {
        let limiter = Limiter::new();
        answer(&limiter, 429);
        tokio::time::advance(Duration::from_micros(58_999_500)).await;
        assert_eq!(leave(&limiter).await, Err(refusal(2)));
        tokio::time::advance(Duration::from_millis(1000)).await;
        assert_eq!(leave(&limiter).await, Err(refusal(1)));
    }

    /// Starts two requests, then has the second refused: a pause of 60 s.
    async fn paused_with_an_older_request() -> (Limiter, Instant) {
        let limiter = Limiter::new();
        let older = limiter.leave().await.unwrap();
        let newer = limiter.leave().await.unwrap();
        limiter.answered(newer, 429);
        (limiter, older)
    }

    #[tokio::test(start_paused = true)]
    async fn an_older_2xx_during_a_pause_keeps_the_doubling() {
        let (limiter, older) = paused_with_an_older_request().await;
        limiter.answered(older, 200);
        tokio::time::advance(SECOND * 60).await;
        answer(&limiter, 429);
        assert_eq!(leave(&limiter).await, Err(refusal(120)));
    }

    #[tokio::test(start_paused = true)]
    async fn overlapping_429s_are_one_first_pause() {
        let (limiter, older) = paused_with_an_older_request().await;
        tokio::time::advance(SECOND).await;
        limiter.answered(older, 429);
        assert_eq!(leave(&limiter).await, Err(refusal(59)));
        tokio::time::advance(SECOND * 59).await;
        answer(&limiter, 429);
        assert_eq!(leave(&limiter).await, Err(refusal(120)));
    }

    #[tokio::test(start_paused = true)]
    async fn an_older_429_does_not_lengthen_a_later_pause() {
        let (limiter, older) = paused_with_an_older_request().await;
        tokio::time::advance(SECOND * 60).await;
        answer(&limiter, 429);
        limiter.answered(older, 429);
        assert_eq!(leave(&limiter).await, Err(refusal(120)));
    }

    #[tokio::test(start_paused = true)]
    async fn a_newer_2xx_after_a_pause_resets_the_doubling() {
        let (limiter, _) = paused_with_an_older_request().await;
        tokio::time::advance(SECOND * 60).await;
        let started = limiter.leave().await.unwrap();
        limiter.answered(started, 200);
        answer(&limiter, 429);
        assert_eq!(leave(&limiter).await, Err(refusal(60)));
    }

    #[tokio::test(start_paused = true)]
    async fn a_newer_429_after_a_pause_doubles_it() {
        let (limiter, _) = paused_with_an_older_request().await;
        tokio::time::advance(SECOND * 60).await;
        let started = limiter.leave().await.unwrap();
        limiter.answered(started, 429);
        assert_eq!(leave(&limiter).await, Err(refusal(120)));
    }

    #[tokio::test]
    async fn an_answer_at_the_size_limit_is_read_and_one_byte_over_is_not() {
        let full = read_answer(response(200, vec![b'a'; MAX_ANSWER_BYTES])).await;
        assert_eq!(full.map(|text| text.len()), Ok(MAX_ANSWER_BYTES));
        let over = read_answer(response(200, vec![b'a'; MAX_ANSWER_BYTES + 1])).await;
        assert_eq!(over, Err("adsb.fi sent too much data".to_string()));
    }

    #[tokio::test]
    async fn a_status_that_is_not_2xx_is_named() {
        for status in [302, 404, 429, 503] {
            assert_eq!(
                read_answer(response(status, "no")).await,
                Err(format!("adsb.fi answered with HTTP {status}"))
            );
        }
    }

    #[derive(Debug)]
    struct Dropped(std::io::Error);

    impl std::fmt::Display for Dropped {
        fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
            f.write_str("body error")
        }
    }

    impl Error for Dropped {
        fn source(&self) -> Option<&(dyn Error + 'static)> {
            Some(&self.0)
        }
    }

    #[tokio::test]
    async fn a_broken_answer_says_so_and_why() {
        let cause = std::io::Error::other("the line dropped");
        let parts = [Ok("{"), Err(Dropped(cause))];
        assert_eq!(
            read_capped(stream::iter(parts)).await,
            Err("adsb.fi's answer broke off: body error: the line dropped".to_string())
        );
    }
}
