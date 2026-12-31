//! Hands a test the log lines of its own thread.
//!
//! `tracing` asks about a call site once and keeps the answer. While a single subscriber exists it
//! asks only the thread that reaches the site first, so with a subscriber per test
//! (`with_default`) another test's thread can switch the site off for the test that listens. Here
//! one subscriber serves the whole test process, and each thread chooses where its lines go.

use std::cell::RefCell;
use std::io::{self, Write};
use std::sync::{Arc, Mutex, Once};

use tracing::level_filters::LevelFilter;

thread_local! {
    /// Where this thread's log lines go; without a sink they go nowhere
    static SINK: RefCell<Option<Box<dyn Write>>> = const { RefCell::new(None) };
}

/// Passes each line to the sink of the thread that logs it
struct ThreadSink;

impl Write for ThreadSink {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        // Taken out while it writes: a sink may run code that logs.
        let Some(mut sink) = SINK.take() else {
            return Ok(buf.len());
        };
        let written = sink.write(buf);
        SINK.set(Some(sink));
        written
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

/// Puts the thread's earlier sink back when dropped, also after a panic
struct RestoreSink(Option<Box<dyn Write>>);

impl Drop for RestoreSink {
    fn drop(&mut self) {
        SINK.set(self.0.take());
    }
}

/// Install the subscriber of the test process, on the first call only
fn install_subscriber() {
    static INSTALL: Once = Once::new();
    INSTALL.call_once(|| {
        let subscriber = tracing_subscriber::fmt()
            .with_max_level(LevelFilter::TRACE)
            .with_writer(|| ThreadSink)
            .with_ansi(false)
            .finish();
        tracing::subscriber::set_global_default(subscriber)
            .expect("no test installs another global subscriber");
        // A site first reached while the subscriber was being installed may have found none.
        tracing::callsite::rebuild_interest_cache();
    });
}

/// Run `logged` with every log line this thread writes meanwhile passed to `sink`, at every level
pub(crate) fn with_log_sink<T>(sink: impl Write + 'static, logged: impl FnOnce() -> T) -> T {
    install_subscriber();
    let _restore = RestoreSink(SINK.replace(Some(Box::new(sink))));
    logged()
}

/// Run `logged` and return its result with the log lines this thread wrote meanwhile
pub(crate) fn capture_logs<T>(logged: impl FnOnce() -> T) -> (T, String) {
    let lines = CapturedLines::default();
    let result = with_log_sink(lines.clone(), logged);
    let bytes = lines.0.lock().expect("lock log lines").clone();
    (result, String::from_utf8(bytes).expect("UTF-8 log"))
}

#[derive(Clone, Default)]
struct CapturedLines(Arc<Mutex<Vec<u8>>>);

impl Write for CapturedLines {
    fn write(&mut self, buf: &[u8]) -> io::Result<usize> {
        self.0.lock().expect("lock log lines").write(buf)
    }

    fn flush(&mut self) -> io::Result<()> {
        Ok(())
    }
}

#[test]
fn a_site_first_reached_by_a_thread_without_a_sink_still_reaches_the_sink() {
    fn log_from(thread: &str) {
        tracing::warn!("reached by the {thread} thread");
    }

    let ((), logged) = capture_logs(|| {
        std::thread::spawn(|| log_from("other"))
            .join()
            .expect("the other thread logs");
        log_from("capturing");
    });

    assert!(
        logged.contains("reached by the capturing thread"),
        "logged: {logged}"
    );
    assert!(
        !logged.contains("reached by the other thread"),
        "logged: {logged}"
    );
}

#[test]
fn two_threads_capturing_at_once_each_get_their_own_lines() {
    fn log_from(thread: &str) {
        tracing::debug!("captured on the {thread} thread");
    }

    let (inner, outer) = capture_logs(|| {
        let capturing = std::thread::spawn(|| capture_logs(|| log_from("second")).1);
        let inner = capturing.join().expect("the second thread captures");
        log_from("first");
        inner
    });

    assert!(
        inner.contains("captured on the second thread"),
        "logged: {inner}"
    );
    assert!(
        outer.contains("captured on the first thread"),
        "logged: {outer}"
    );
    assert!(
        !outer.contains("captured on the second thread"),
        "logged: {outer}"
    );
}
