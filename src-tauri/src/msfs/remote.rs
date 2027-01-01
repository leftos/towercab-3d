//! The model index and the cached models as remote browsers get them.

use std::path::Path;
use std::sync::Arc;

use serde::Serialize;

use crate::msfs::cache::{cache_package_path, load_model_cache, ModelIndexCache};
use crate::msfs::source::{community_reach, offered_models, source_package};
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
    /// The Community folder is out of reach: the models that can still be drawn
    OutOfReach(Vec<SourceModelInfo>),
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

    /// A source whose Community folder is out of reach. Without the `converted` models, which the
    /// host could not list, an enabled source counts as not listed, so the client asks again.
    fn out_of_reach(
        source: &SourceIndex,
        enabled: bool,
        community: &Path,
        converted: Option<&[CachedGlbInfo]>,
    ) -> Self {
        if !enabled {
            return SourceState::Absent;
        }
        let Some(converted) = converted else {
            return SourceState::NotListed(None);
        };
        let package = source.config.package_in(community);
        SourceState::OutOfReach(offered_models(source, &package, converted))
    }

    fn models(&self) -> &[SourceModelInfo] {
        match self {
            SourceState::Listed(index) | SourceState::NotListed(Some(index)) => &index.models,
            SourceState::OutOfReach(models) => models,
            SourceState::NotListed(None) | SourceState::Absent => &[],
        }
    }
}

/// The state of every source while the Community folder at `community` is out of reach
fn states_out_of_reach(
    store: &ModelIndexStore,
    settings: &crate::settings::MsfsModelSettings,
    community: &Path,
) -> [SourceState; 2] {
    let converted = store
        .converted()
        .map_err(|e| tracing::warn!("[MSFSDetection] Cannot list the converted models: {}", e))
        .ok();
    let converted = converted.as_deref();
    [
        SourceState::out_of_reach(&store.fsltl, settings.enable_fsltl, community, converted),
        SourceState::out_of_reach(&store.aig, settings.enable_aig, community, converted),
    ]
}

/// Whether the Community folder is in reach, which it counts as while the settings name none, and
/// the state of every source for the current settings, in the order a model is looked up
fn source_states(
    store: &ModelIndexStore,
    settings: &crate::settings::MsfsModelSettings,
) -> (bool, [SourceState; 2]) {
    let community = settings.community_path.as_deref();
    let out_of_reach = community
        .map(Path::new)
        .and_then(|folder| community_reach(folder).err().map(|e| (folder, e)));
    if let Some((folder, e)) = out_of_reach {
        tracing::debug!(
            "[MSFSDetection] Cannot reach the Community folder {}: {}",
            folder.display(),
            e
        );
        return (false, states_out_of_reach(store, settings, folder));
    }
    let states = [
        SourceState::of(&store.fsltl, settings.enable_fsltl, community),
        SourceState::of(&store.aig, settings.enable_aig, community),
    ];
    (true, states)
}

/// The combined model index for remote clients: the FSLTL and AIG models of the enabled sources in
/// the current Community folder, without host paths
pub fn remote_index(
    store: &ModelIndexStore,
    settings: &crate::settings::MsfsModelSettings,
) -> RemoteModelIndex {
    let (community_reachable, states) = source_states(store, settings);
    let complete = !states.iter().any(|state| matches!(state, SourceState::NotListed(_)));
    let [fsltl, aig] = &states;
    remote_model_index(fsltl.models(), aig.models(), complete, community_reachable)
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
    /// False while the host cannot reach its Community folder, and the lists hold only the models
    /// it converted before
    pub community_reachable: bool,
}

/// The model index a remote client receives for the host's FSLTL and AIG models.
pub fn remote_model_index(
    fsltl: &[SourceModelInfo],
    aig: &[SourceModelInfo],
    complete: bool,
    community_reachable: bool,
) -> RemoteModelIndex {
    RemoteModelIndex {
        fsltl: fsltl.iter().map(RemoteModelInfo::from).collect(),
        aig: aig.iter().map(RemoteModelInfo::from).collect(),
        total_count: fsltl.len() + aig.len(),
        complete,
        community_reachable,
    }
}

/// What a remote client learns about one converted model: its cache key, its file name (the GLB is
/// served as `/api/msfs/{file_name}`), its size and the converter version that wrote it. The keys
/// are snake_case, as the remote reader expects.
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
    let (_, states) = source_states(store, settings);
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
