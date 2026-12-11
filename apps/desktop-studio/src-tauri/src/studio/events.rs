use std::collections::VecDeque;
use std::sync::{Condvar, Mutex};
use std::time::{Duration, Instant, SystemTime, UNIX_EPOCH};

use serde::Serialize;
use serde_json::Value;

pub const CAPACITY: usize = 500;
pub const MAX_WAIT: Duration = Duration::from_secs(30);

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Entry {
    pub cursor: u64,
    pub at: u64,
    pub kind: String,
    pub data: Value,
}

#[derive(Clone, Debug, PartialEq, Serialize)]
pub struct Page {
    pub cursor: u64,
    pub events: Vec<Entry>,
    pub dropped: u64,
    pub reset: bool,
}

#[derive(Default)]
struct Ring {
    last: u64,
    items: VecDeque<Entry>,
}

pub struct Events {
    ring: Mutex<Ring>,
    signal: Condvar,
    capacity: usize,
}

impl Default for Events {
    fn default() -> Self {
        Self::with_capacity(CAPACITY)
    }
}

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| u64::try_from(d.as_millis()).unwrap_or(u64::MAX))
        .unwrap_or(0)
}

impl Ring {
    fn page(&self, cursor: u64) -> Page {
        let reset = cursor > self.last;
        let from = if reset { 0 } else { cursor };
        let oldest = self.items.front().map_or(self.last + 1, |e| e.cursor);
        let events: Vec<Entry> = self
            .items
            .iter()
            .filter(|e| e.cursor > from)
            .cloned()
            .collect();
        Page {
            cursor: events.last().map_or(self.last, |e| e.cursor),
            dropped: oldest.saturating_sub(from + 1),
            events,
            reset,
        }
    }
}

impl Events {
    pub fn with_capacity(capacity: usize) -> Self {
        Self {
            ring: Mutex::new(Ring::default()),
            signal: Condvar::new(),
            capacity: capacity.max(1),
        }
    }

    pub fn push(&self, kind: &str, data: Value) -> u64 {
        let mut ring = self.ring.lock().unwrap_or_else(|e| e.into_inner());
        ring.last += 1;
        let entry = Entry {
            cursor: ring.last,
            at: now_ms(),
            kind: kind.to_string(),
            data,
        };
        ring.items.push_back(entry);
        while ring.items.len() > self.capacity {
            ring.items.pop_front();
        }
        let cursor = ring.last;
        drop(ring);
        self.signal.notify_all();
        cursor
    }

    pub fn latest(&self) -> u64 {
        self.ring.lock().unwrap_or_else(|e| e.into_inner()).last
    }

    pub fn after(&self, cursor: u64, wait: Duration) -> Page {
        let deadline = Instant::now() + wait.min(MAX_WAIT);
        let mut ring = self.ring.lock().unwrap_or_else(|e| e.into_inner());
        loop {
            if ring.last != cursor {
                return ring.page(cursor);
            }
            let left = deadline.saturating_duration_since(Instant::now());
            if left.is_zero() {
                return ring.page(cursor);
            }
            ring = self
                .signal
                .wait_timeout(ring, left)
                .map(|(guard, _)| guard)
                .unwrap_or_else(|e| e.into_inner().0);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::sync::Arc;

    #[test]
    fn entries_after_a_cursor_come_back_in_order() {
        let events = Events::default();
        assert_eq!(events.push("changed", json!({ "key": "a" })), 1);
        assert_eq!(events.push("page", json!({})), 2);
        let page = events.after(0, Duration::ZERO);
        assert_eq!(page.cursor, 2);
        assert_eq!(
            page.events
                .iter()
                .map(|e| e.kind.as_str())
                .collect::<Vec<_>>(),
            ["changed", "page"]
        );
        let next = events.after(1, Duration::ZERO);
        assert_eq!(next.events.len(), 1);
        assert_eq!(next.events[0].cursor, 2);
        let none = events.after(2, Duration::ZERO);
        assert!(none.events.is_empty());
        assert_eq!(none.cursor, 2);
    }

    #[test]
    fn the_ring_keeps_the_newest_and_counts_what_fell_out() {
        let events = Events::with_capacity(3);
        for n in 0..5 {
            events.push("x", json!(n));
        }
        let page = events.after(0, Duration::ZERO);
        assert_eq!(page.events.len(), 3);
        assert_eq!(page.events[0].cursor, 3);
        assert_eq!(page.dropped, 2);
        assert_eq!(events.after(3, Duration::ZERO).dropped, 0);
    }

    #[test]
    fn a_cursor_from_an_earlier_run_starts_over() {
        let events = Events::default();
        events.push("x", json!(1));
        let page = events.after(99, Duration::from_secs(5));
        assert!(page.reset);
        assert_eq!(page.events.len(), 1);
    }

    #[test]
    fn a_wait_ends_when_an_entry_arrives() {
        let events = Arc::new(Events::default());
        let waiter = {
            let events = Arc::clone(&events);
            std::thread::spawn(move || events.after(0, Duration::from_secs(10)))
        };
        std::thread::sleep(Duration::from_millis(50));
        let started = Instant::now();
        events.push("push", json!({}));
        let page = waiter.join().expect("join");
        assert_eq!(page.events.len(), 1);
        assert!(started.elapsed() < Duration::from_secs(5));
    }

    #[test]
    fn a_wait_with_nothing_new_returns_empty_after_the_timeout() {
        let events = Events::default();
        let started = Instant::now();
        let page = events.after(0, Duration::from_millis(60));
        assert!(page.events.is_empty());
        assert!(started.elapsed() >= Duration::from_millis(50));
    }
}
