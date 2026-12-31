//! The model index and the cached models as remote browsers get them.

use std::path::Path;
use std::sync::Arc;

use serde::Serialize;

use crate::msfs::cache::{cache_package_path, load_model_cache, ModelIndexCache};
use crate::msfs::source::source_package;
use crate::msfs::store::{ModelIndexStore, SourceIndex};
use crate::msfs::{CachedGlbInfo, SourceModelInfo};

// =============================================================================
// SERVER API HELPERS - For remote browser access
// =============================================================================

/// What a remote client may use of one source
enum SourceState {
    Listed(Arc<ModelIndexCache>),
    /// Installed and enabled, but not listed in this session yet: last session's index of the
    /// package, when there is one
    NotListed(Option<Arc<ModelIndexCache>>),
    /// Disabled, or without a package to list
    Absent,
}

impl SourceState {
    fn of(source: &SourceIndex, enabled: bool, community: Option<&str>) -> Self {
        let package = community
            .filter(|_| enabled)
            .and_then(|community| source_package(Path::new(community), &source.config));
        let Some(package) = package else {
            return SourceState::Absent;
        };
        match source.held_index(&cache_package_path(&package), load_model_cache) {
            Some((index, true)) => SourceState::Listed(index),
            not_listed => SourceState::NotListed(not_listed.map(|(index, _)| index)),
        }
    }

    fn models(&self) -> &[SourceModelInfo] {
        match self {
            SourceState::Listed(index) | SourceState::NotListed(Some(index)) => &index.models,
            SourceState::NotListed(None) | SourceState::Absent => &[],
        }
    }
}

/// The state of every source for the current settings, in the order a model is looked up
fn source_states(
    store: &ModelIndexStore,
    settings: &crate::settings::MsfsModelSettings,
) -> [SourceState; 2] {
    let community = settings.community_path.as_deref();
    [
        SourceState::of(&store.fsltl, settings.enable_fsltl, community),
        SourceState::of(&store.aig, settings.enable_aig, community),
    ]
}

/// The combined model index for remote clients: the FSLTL and AIG models of the enabled sources in
/// the current Community folder, without host paths
pub fn remote_index(
    store: &ModelIndexStore,
    settings: &crate::settings::MsfsModelSettings,
) -> RemoteModelIndex {
    let states = source_states(store, settings);
    let complete = !states.iter().any(|state| matches!(state, SourceState::NotListed(_)));
    let [fsltl, aig] = &states;
    remote_model_index(fsltl.models(), aig.models(), complete)
}

/// What a remote client learns about one source model: the name it converts the model by and the
/// fields it matches aircraft with. The host paths stay in `SourceModelInfo`.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteModelInfo {
    pub source: String,
    pub model_name: String,
    pub aircraft_type: String,
    pub airline_code: Option<String>,
    pub atc_id: Option<String>,
}

impl From<&SourceModelInfo> for RemoteModelInfo {
    fn from(model: &SourceModelInfo) -> Self {
        RemoteModelInfo {
            source: model.source.clone(),
            model_name: model.model_name.clone(),
            aircraft_type: model.aircraft_type.clone(),
            airline_code: model.airline_code.clone(),
            atc_id: model.atc_id.clone(),
        }
    }
}

/// The model index `GET /api/msfs/index` sends a remote client.
#[derive(Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct RemoteModelIndex {
    pub fsltl: Vec<RemoteModelInfo>,
    pub aig: Vec<RemoteModelInfo>,
    pub total_count: usize,
    /// False while an enabled source whose package is installed has not been listed in this session,
    /// so the client asks again
    pub complete: bool,
}

/// The model index a remote client receives for the host's FSLTL and AIG models.
pub fn remote_model_index(
    fsltl: &[SourceModelInfo],
    aig: &[SourceModelInfo],
    complete: bool,
) -> RemoteModelIndex {
    RemoteModelIndex {
        fsltl: fsltl.iter().map(RemoteModelInfo::from).collect(),
        aig: aig.iter().map(RemoteModelInfo::from).collect(),
        total_count: fsltl.len() + aig.len(),
        complete,
    }
}

/// What a remote client learns about one converted model: its cache key (None for an outdated
/// GLB), its file name (the GLB is served as `/api/msfs/{file_name}`), its size and the converter
/// version that wrote it. The keys are snake_case, as the remote reader expects.
#[derive(Debug, Serialize)]
pub struct RemoteCachedModel {
    pub model_key: Option<String>,
    pub file_name: String,
    pub file_size: u64,
    pub converter_version: Option<u32>,
}

/// The converted-model list a remote client receives for the host's cached GLBs.
pub fn remote_cached_models(models: Vec<CachedGlbInfo>) -> Vec<RemoteCachedModel> {
    models
        .into_iter()
        .map(|model| RemoteCachedModel {
            model_key: model.model_key,
            file_name: model.file_name,
            file_size: model.file_size,
            converter_version: model.converter_version,
        })
        .collect()
}

/// What the index knows about a model a remote client asks for
pub enum IndexLookup {
    Found(Box<SourceModelInfo>),
    /// No index has the model, and a source that may have it has not been listed in this session
    NotListed,
    Unknown,
}

/// The index entry a remote client converts by `model_name` (its `aircraft.cfg` title): the first
/// match in the FSLTL index, then the AIG one, among the sources `remote_index` sends.
pub fn find_index_entry(
    store: &ModelIndexStore,
    settings: &crate::settings::MsfsModelSettings,
    model_name: &str,
) -> IndexLookup {
    let states = source_states(store, settings);
    let found = states
        .iter()
        .flat_map(SourceState::models)
        .find(|model| model.model_name == model_name);
    if let Some(model) = found {
        return IndexLookup::Found(Box::new(model.clone()));
    }
    if states.iter().any(|state| matches!(state, SourceState::NotListed(_))) {
        IndexLookup::NotListed
    } else {
        IndexLookup::Unknown
    }
}
