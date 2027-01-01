//! vNAS integration for real-time aircraft position updates.
//!
//! This module provides Tauri commands for connecting to the vNAS
//! system and receiving 1Hz aircraft updates to supplement the
//! 15-second VATSIM HTTP polling.
//!
//! ## Feature Flag
//! The vNAS integration requires the `vnas` feature to be enabled.
//! Without it, stub implementations return "vNAS not available" errors.
//! This allows the public repo to build without access to the private
//! towercab-3d-vnas crate.
//!
//! ## Note: OAuth Testing
//! The OAuth flow uses auth.vfsp.net and requires credentials from
//! the VATSIM tech team. Until those are available, authentication
//! will fail at the token exchange step.

#[cfg(any(feature = "vnas", test))]
mod cells;
#[cfg(feature = "vnas")]
mod real_impl;
mod status_rules;
#[cfg(not(feature = "vnas"))]
mod stub_impl;
#[cfg(test)]
mod tests;
mod types;
mod yaat_probe;

#[cfg(feature = "vnas")]
pub use real_impl::*;
#[cfg(not(feature = "vnas"))]
pub use stub_impl::*;
pub use yaat_probe::*;
