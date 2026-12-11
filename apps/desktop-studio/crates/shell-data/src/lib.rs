//! What the DoU window keeps in the shell, without any UI: preferences and
//! config values, the log upload queue and pending reports, boot records,
//! files the shell owns, and file transfers. The page only ever sees opaque
//! identifiers for files, never a path. It also holds the voice recorder's
//! rules and what the shell keeps for each mini-app origin.

pub mod boot;
pub mod files;
mod json_file;
pub mod kv;
pub mod mini;
pub mod queue;
pub mod recording;
pub mod transfers;

pub use json_file::{read_json, write_json};
