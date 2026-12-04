use std::sync::Arc;

use bridge_host::{BridgeHost, Handler, HandlerError};
use tauri::{AppHandle, Manager};

use super::Context;
use crate::runtime_link::{RuntimeLink, unreachable};

fn forward(app: &AppHandle) -> Handler {
    let app = app.clone();
    Arc::new(move |message| {
        let link = app
            .try_state::<Arc<RuntimeLink>>()
            .map(|link| Arc::clone(&link));
        Box::pin(async move {
            match link {
                Some(link) => link.forward(&message).await.map(Some),
                None => Err::<_, HandlerError>(unreachable(false)),
            }
        })
    })
}

pub fn register(host: &mut BridgeHost, context: &Context) {
    host.register("RuntimeHello", forward(&context.app));
    host.register("RuntimeCall", forward(&context.app));
    host.register("RuntimeSubscribe", forward(&context.app));
    host.register("RuntimeUnsubscribe", forward(&context.app));
    host.register("FetchSessionOwner", forward(&context.app));
    host.register("SetSessionOwner", forward(&context.app));
    host.register("SetDefaultSessionOwner", forward(&context.app));
}

#[cfg(test)]
mod tests {
    use crate::runtime_link::FORWARDED;

    #[test]
    fn every_forwarded_request_is_registered_here() {
        let source = include_str!("runtime.rs");
        let production = source.split("#[cfg(test)]").next().unwrap_or(source);
        for name in FORWARDED {
            assert!(
                production.contains(&format!("host.register(\"{name}\"")),
                "{name}"
            );
        }
    }
}
