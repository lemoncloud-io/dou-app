pub mod commands;
pub mod connect;
#[cfg(debug_assertions)]
mod fake_ask;

use std::sync::Arc;

use crate::handlers::limits::Limits;
use crate::profile::Paths;
use crate::sidecar::Sidecar;

pub struct Agent {
    paths: Paths,
    sidecar: Option<Arc<Sidecar>>,
    limits: Limits,
}

impl Agent {
    pub fn new(paths: Paths, sidecar: Option<Arc<Sidecar>>) -> Self {
        Self {
            paths,
            sidecar,
            limits: Limits::default(),
        }
    }

    pub fn paths(&self) -> &Paths {
        &self.paths
    }

    /// Counts the Agent window's sends and requests per minute (`limits.rs`).
    pub fn limits(&self) -> &Limits {
        &self.limits
    }

    pub fn sidecar(&self) -> Option<&Arc<Sidecar>> {
        self.sidecar.as_ref()
    }

    pub fn shutdown(&self) {
        if let Some(sidecar) = &self.sidecar {
            sidecar.stop();
        }
    }
}
