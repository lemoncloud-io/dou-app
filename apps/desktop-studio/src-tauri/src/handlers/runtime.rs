use std::sync::Arc;

use bridge_host::{BridgeHost, Handler, HandlerError};

use super::Context;
use crate::runtime_link::{RuntimeLink, unreachable};

fn forward(context: &Context) -> Handler {
    let profile = context.host.clone();
    Arc::new(move |message| {
        let link = profile.upgrade().and_then(|host| host.get::<RuntimeLink>());
        Box::pin(async move {
            match link {
                Some(link) => link.forward(&message).await.map(Some),
                None => Err::<_, HandlerError>(unreachable(false)),
            }
        })
    })
}

pub fn register(host: &mut BridgeHost, context: &Context) {
    host.register("RuntimeHello", forward(context));
    host.register("RuntimeCall", forward(context));
    host.register("RuntimeSubscribe", forward(context));
    host.register("RuntimeUnsubscribe", forward(context));
    host.register("FetchSessionOwner", forward(context));
    host.register("SetSessionOwner", forward(context));
    host.register("SetDefaultSessionOwner", forward(context));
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
