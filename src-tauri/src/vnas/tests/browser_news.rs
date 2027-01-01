use super::*;
use crate::server::ObservationMessage;

fn list(facilities: &[&str]) -> Vec<String> {
    facilities.iter().map(|f| f.to_string()).collect()
}

/// The airports and subscriptions a message to the browsers carries.
fn carried(news: Option<ObservationMessage>) -> (Vec<String>, Vec<String>) {
    match news {
        Some(ObservationMessage::SessionFacilities {
            session_facilities,
            subscribed_facilities,
        }) => (session_facilities, subscribed_facilities),
        other => panic!("expected the session's facilities, got {other:?}"),
    }
}

/// A connected cell in session 7 offering SFO and OAK, with SFO subscribed.
fn cell_offering_airports() -> StatusCell<u64> {
    let (mut cell, _) = connected_cell();
    cell.status.subscribed_facilities = list(&["SFO"]);
    assert!(cell.session.store_airports_of(7, list(&["SFO", "OAK"])));
    cell
}

#[test]
fn a_lookup_tells_browsers_the_airports_and_the_subscriptions() {
    let cell = cell_offering_airports();

    let news = cell.session_news(&[]);

    assert_eq!(carried(news), (list(&["SFO", "OAK"]), list(&["SFO"])));
}

#[test]
fn a_session_change_tells_browsers_the_list_is_empty() {
    let mut cell = cell_offering_airports();

    join(&mut cell, 8);

    let news = cell.session_news(&list(&["SFO", "OAK"]));
    assert_eq!(carried(news), (Vec::new(), Vec::new()));
}

#[test]
fn an_unchanged_list_tells_browsers_nothing() {
    let cell = cell_offering_airports();

    let news = cell.session_news(&list(&["SFO", "OAK"]));

    assert!(news.is_none(), "{news:?}");
}

#[test]
fn an_empty_lookup_keeps_the_sessions_airports() {
    let mut cell = cell_offering_airports();
    let generation = cell.session.generation;

    assert!(cell.session.store_airports_of(7, Vec::new()));
    assert!(cell
        .session
        .store_airports_of_session(generation, 7, Vec::new()));

    assert_eq!(cell.session.airports(), list(&["SFO", "OAK"]));
}
