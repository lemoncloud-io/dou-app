pub mod commands;
pub mod connect;
pub mod deploy;

use std::sync::Arc;

use crate::profile::Paths;
use crate::sidecar::Sidecar;

pub struct Agent {
    paths: Paths,
    sidecar: Option<Arc<Sidecar>>,
}

impl Agent {
    pub fn new(paths: Paths, sidecar: Option<Arc<Sidecar>>) -> Self {
        Self { paths, sidecar }
    }

    pub fn paths(&self) -> &Paths {
        &self.paths
    }

    pub fn sidecar(&self) -> Option<&Arc<Sidecar>> {
        self.sidecar.as_ref()
    }

    pub fn shutdown(&self) -> bool {
        let Some(sidecar) = &self.sidecar else {
            return false;
        };
        let served_here = sidecar.status() == crate::sidecar::Status::Running;
        sidecar.stop();
        served_here
    }
}
