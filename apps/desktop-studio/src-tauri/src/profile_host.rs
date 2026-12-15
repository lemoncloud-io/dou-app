use std::any::{Any, TypeId};
use std::collections::HashMap;
use std::fmt;
use std::ops::Deref;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, AtomicU64, Ordering};
use std::sync::{Arc, Mutex, RwLock, Weak};

use tauri::ipc::{CommandArg, CommandItem, InvokeBody, InvokeError};
use tauri::{AppHandle, Manager, Webview};

use crate::profile::Paths;
use crate::studio::panel::Arrangement;

pub const MAIN_VIEW: &str = "main";
pub const STUDIO_VIEW: &str = "studio";
const ID_MAX: usize = 40;

#[derive(Clone, Debug, PartialEq, Eq, Hash, PartialOrd, Ord)]
pub struct ProfileId(Arc<str>);

fn label_char(c: char) -> bool {
    c.is_ascii_alphanumeric() || c == '-' || c == '_'
}

impl ProfileId {
    pub fn parse(text: &str) -> Option<Self> {
        (!text.is_empty() && text.len() <= ID_MAX + 8 && text.chars().all(label_char))
            .then(|| Self(Arc::from(text)))
    }

    pub fn as_str(&self) -> &str {
        &self.0
    }

    pub fn for_root(root: &Path, taken: impl Fn(&str) -> bool) -> Self {
        let name = root
            .file_name()
            .map(|name| name.to_string_lossy().into_owned())
            .unwrap_or_default();
        let base: String = name
            .chars()
            .map(|c| if label_char(c) { c } else { '-' })
            .take(ID_MAX)
            .collect();
        let base = if base.trim_matches('-').is_empty() {
            "profile".to_string()
        } else {
            base
        };
        let free = std::iter::once(base.clone())
            .chain((2..).map(|n| format!("{base}_{n}")))
            .find(|id| !taken(id))
            .unwrap_or(base);
        Self(Arc::from(free))
    }
}

impl fmt::Display for ProfileId {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(&self.0)
    }
}

#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ViewAddress {
    pub profile: ProfileId,
    pub view: String,
}

impl ViewAddress {
    pub fn new(profile: ProfileId, view: &str) -> Self {
        Self {
            profile,
            view: view.to_string(),
        }
    }

    pub fn main(profile: ProfileId) -> Self {
        Self::new(profile, MAIN_VIEW)
    }

    pub fn label(&self) -> String {
        format!("{}:{}", self.view, self.profile)
    }

    pub fn parse(label: &str) -> Option<Self> {
        let (view, profile) = label.rsplit_once(':')?;
        if view.is_empty() || !view.chars().all(label_char) {
            return None;
        }
        Some(Self::new(ProfileId::parse(profile)?, view))
    }

    pub fn is_main(&self) -> bool {
        self.view == MAIN_VIEW
    }
}

#[derive(Default)]
pub struct Slots(Mutex<HashMap<TypeId, Arc<dyn Any + Send + Sync>>>);

impl Slots {
    pub fn put<T: Send + Sync + 'static>(&self, value: Arc<T>) {
        self.0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .insert(TypeId::of::<T>(), value);
    }

    pub fn get<T: Send + Sync + 'static>(&self) -> Option<Arc<T>> {
        let found = self
            .0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .get(&TypeId::of::<T>())
            .cloned()?;
        found.downcast::<T>().ok()
    }

    pub fn take<T: Send + Sync + 'static>(&self) -> Option<Arc<T>> {
        let found = self
            .0
            .lock()
            .unwrap_or_else(|e| e.into_inner())
            .remove(&TypeId::of::<T>())?;
        found.downcast::<T>().ok()
    }
}

struct Entry<H> {
    id: ProfileId,
    root: PathBuf,
    host: Arc<H>,
}

pub const MAX_PANES: usize = 4;

#[derive(Clone, Debug, Default, PartialEq)]
pub struct Panes {
    pub shown: Vec<ProfileId>,
    pub focused: Option<ProfileId>,
    pub arrangement: Arrangement,
}

impl Panes {
    pub fn is_shown(&self, id: &ProfileId) -> bool {
        self.shown.contains(id)
    }

    pub fn show(&mut self, id: &ProfileId) -> bool {
        let before = self.clone();
        if !self.is_shown(id) {
            let at = self
                .focused
                .as_ref()
                .and_then(|focused| self.shown.iter().position(|shown| shown == focused));
            match at {
                Some(at) => self.shown[at] = id.clone(),
                None if self.shown.len() < MAX_PANES => self.shown.push(id.clone()),
                None => self.shown[0] = id.clone(),
            }
        }
        self.focused = Some(id.clone());
        *self != before
    }

    pub fn arrangement(&self) -> Arrangement {
        self.arrangement.for_count(self.shown.len())
    }

    pub fn arrange(&mut self, ids: &[ProfileId], arrangement: Option<Arrangement>) -> bool {
        if ids.is_empty() && arrangement.is_none() {
            return false;
        }
        let kept = self.arrangement();
        let before = (self.shown.clone(), self.focused.clone(), kept.clone());
        if !ids.is_empty() {
            self.split(ids);
        }
        let count = self.shown.len();
        self.arrangement = match arrangement {
            Some(chosen) => chosen.for_count(count),
            None if kept.weights.len() == count => kept,
            None => Arrangement::even(kept.direction),
        };
        before != (self.shown.clone(), self.focused.clone(), self.arrangement())
    }

    pub fn split(&mut self, ids: &[ProfileId]) -> bool {
        let mut shown: Vec<ProfileId> = Vec::new();
        for id in ids {
            if !shown.contains(id) && shown.len() < MAX_PANES {
                shown.push(id.clone());
            }
        }
        if shown.is_empty() {
            return false;
        }
        let before = self.clone();
        let focused = self
            .focused
            .clone()
            .filter(|focused| shown.contains(focused))
            .or_else(|| shown.first().cloned());
        self.shown = shown;
        self.focused = focused;
        *self != before
    }

    pub fn remove(&mut self, id: &ProfileId, fallback: Option<ProfileId>) {
        let fallback = fallback.filter(|next| next != id && !self.is_shown(next));
        let at = self.shown.iter().position(|shown| shown == id);
        let refill = match (at, fallback) {
            (Some(at), Some(next)) => {
                self.shown[at] = next.clone();
                Some(next)
            }
            (Some(at), None) => {
                self.shown.remove(at);
                if self.arrangement.weights.len() > at {
                    self.arrangement.weights.remove(at);
                }
                None
            }
            (None, fallback) => {
                if self.shown.is_empty() {
                    self.shown.extend(fallback);
                }
                None
            }
        };
        if self.focused.as_ref() == Some(id) || self.focused.is_none() {
            self.focused = refill.or_else(|| self.shown.first().cloned());
        }
    }

    pub fn ordered(&self, all: &[ProfileId]) -> Vec<ProfileId> {
        self.shown
            .iter()
            .filter(|id| all.contains(id))
            .chain(all.iter().filter(|id| !self.shown.contains(id)))
            .cloned()
            .collect()
    }
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum CloseRefusal {
    NotHosted,
    Starting,
    Only,
}

impl CloseRefusal {
    pub fn message(self) -> &'static str {
        match self {
            Self::NotHosted => "not_hosted: DoU Studio does not host this profile",
            Self::Starting => {
                "not_allowed: this profile started DoU Studio and closes only when Studio quits"
            }
            Self::Only => {
                "not_allowed: this is the only profile DoU Studio hosts; quit Studio to close it"
            }
        }
    }
}

pub struct Registry<H> {
    entries: RwLock<Vec<Entry<H>>>,
    panes: RwLock<Panes>,
    starting: RwLock<Option<ProfileId>>,
    rev: AtomicU64,
}

impl<H> Default for Registry<H> {
    fn default() -> Self {
        Self {
            entries: RwLock::new(Vec::new()),
            panes: RwLock::new(Panes::default()),
            starting: RwLock::new(None),
            rev: AtomicU64::new(1),
        }
    }
}

pub fn screen_changed(asked: u64, now: u64) -> String {
    format!(
        "screen_changed: the screen changed since rev {asked}; it is rev {now} now. read profiles.list again and decide with what is on screen"
    )
}

impl<H> Registry<H> {
    fn read(&self) -> std::sync::RwLockReadGuard<'_, Vec<Entry<H>>> {
        self.entries.read().unwrap_or_else(|e| e.into_inner())
    }

    fn panes_mut(&self) -> std::sync::RwLockWriteGuard<'_, Panes> {
        self.panes.write().unwrap_or_else(|e| e.into_inner())
    }

    fn change(&self, edit: impl FnOnce(&mut Panes) -> bool) -> bool {
        let changed = edit(&mut self.panes_mut());
        if changed {
            self.bump();
        }
        changed
    }

    pub fn rev(&self) -> u64 {
        self.rev.load(Ordering::SeqCst)
    }

    pub fn bump(&self) -> u64 {
        self.rev.fetch_add(1, Ordering::SeqCst) + 1
    }

    pub fn check_rev(&self, asked: Option<u64>) -> Result<(), String> {
        match asked {
            Some(asked) if asked != self.rev() => Err(screen_changed(asked, self.rev())),
            _ => Ok(()),
        }
    }

    pub fn insert(
        &self,
        root: &Path,
        make: impl FnOnce(ProfileId) -> Arc<H>,
    ) -> Result<Arc<H>, Arc<H>> {
        let mut entries = self.entries.write().unwrap_or_else(|e| e.into_inner());
        if let Some(entry) = entries.iter().find(|entry| entry.root == root) {
            return Err(Arc::clone(&entry.host));
        }
        let id = ProfileId::for_root(root, |id| entries.iter().any(|e| e.id.as_str() == id));
        let host = make(id.clone());
        entries.push(Entry {
            id: id.clone(),
            root: root.to_path_buf(),
            host: Arc::clone(&host),
        });
        drop(entries);
        self.starting
            .write()
            .unwrap_or_else(|e| e.into_inner())
            .get_or_insert_with(|| id.clone());
        self.change(|panes| panes.shown.is_empty() && panes.show(&id));
        Ok(host)
    }

    pub fn starting(&self) -> Option<ProfileId> {
        self.starting
            .read()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    pub fn may_close(&self, id: &ProfileId) -> Result<(), CloseRefusal> {
        let entries = self.read();
        if !entries.iter().any(|entry| &entry.id == id) {
            Err(CloseRefusal::NotHosted)
        } else if self.starting().as_ref() == Some(id) {
            Err(CloseRefusal::Starting)
        } else if entries.len() < 2 {
            Err(CloseRefusal::Only)
        } else {
            Ok(())
        }
    }

    pub fn get(&self, id: &ProfileId) -> Option<Arc<H>> {
        self.read()
            .iter()
            .find(|entry| &entry.id == id)
            .map(|entry| Arc::clone(&entry.host))
    }

    pub fn all(&self) -> Vec<Arc<H>> {
        self.read()
            .iter()
            .map(|entry| Arc::clone(&entry.host))
            .collect()
    }

    pub fn ids(&self) -> Vec<ProfileId> {
        self.read().iter().map(|entry| entry.id.clone()).collect()
    }

    pub fn panes(&self) -> Panes {
        self.panes.read().unwrap_or_else(|e| e.into_inner()).clone()
    }

    pub fn ordered(&self) -> Vec<ProfileId> {
        self.panes().ordered(&self.ids())
    }

    pub fn focused_id(&self) -> Option<ProfileId> {
        self.panes().focused
    }

    pub fn focused(&self) -> Option<Arc<H>> {
        self.get(&self.focused_id()?)
    }

    pub fn is_shown(&self, id: &ProfileId) -> bool {
        self.panes().is_shown(id)
    }

    pub fn for_label(&self, label: &str) -> Option<Arc<H>> {
        match ViewAddress::parse(label) {
            Some(address) => self.get(&address.profile),
            None if label == STUDIO_VIEW => self.focused(),
            None => None,
        }
    }

    pub fn for_call(&self, label: &str, asked: Option<&str>) -> Option<Arc<H>> {
        match asked {
            Some(asked) if label == STUDIO_VIEW => self.get(&ProfileId::parse(asked)?),
            _ => self.for_label(label),
        }
    }

    pub fn remove(&self, id: &ProfileId) -> Option<Arc<H>> {
        let mut entries = self.entries.write().unwrap_or_else(|e| e.into_inner());
        let at = entries.iter().position(|entry| &entry.id == id)?;
        let removed = entries.remove(at);
        let mut panes = self.panes_mut();
        let next = entries
            .iter()
            .map(|entry| entry.id.clone())
            .find(|other| !panes.is_shown(other))
            .or_else(|| entries.first().map(|entry| entry.id.clone()));
        drop(entries);
        panes.remove(id, next);
        drop(panes);
        self.bump();
        Some(removed.host)
    }

    pub fn by_root(&self, root: &Path) -> Option<Arc<H>> {
        self.read()
            .iter()
            .find(|entry| entry.root == root)
            .map(|entry| Arc::clone(&entry.host))
    }

    pub fn show(&self, id: &ProfileId) -> bool {
        self.get(id).is_some() && self.change(|panes| panes.show(id))
    }

    pub fn split(&self, ids: &[ProfileId]) -> bool {
        let hosted: Vec<ProfileId> = ids
            .iter()
            .filter(|id| self.get(id).is_some())
            .cloned()
            .collect();
        !hosted.is_empty() && self.change(|panes| panes.arrange(&hosted, None))
    }

    pub fn arrange(&self, ids: &[ProfileId], arrangement: Option<Arrangement>) -> bool {
        let hosted: Vec<ProfileId> = ids
            .iter()
            .filter(|id| self.get(id).is_some())
            .cloned()
            .collect();
        if hosted.is_empty() && !ids.is_empty() {
            return false;
        }
        self.change(|panes| panes.arrange(&hosted, arrangement))
    }
}

pub struct ProfileHost {
    pub id: ProfileId,
    pub paths: Paths,
    pub custom: bool,
    app: AppHandle,
    slots: Slots,
    unread: AtomicU32,
}

impl ProfileHost {
    pub fn new(id: ProfileId, paths: Paths, custom: bool, app: AppHandle) -> Self {
        Self {
            id,
            paths,
            custom,
            app,
            slots: Slots::default(),
            unread: AtomicU32::new(0),
        }
    }

    pub fn unread(&self) -> u32 {
        self.unread.load(Ordering::SeqCst)
    }

    pub fn count_unread(&self) -> u32 {
        self.unread.fetch_add(1, Ordering::SeqCst).saturating_add(1)
    }

    pub fn clear_unread(&self) -> bool {
        self.unread.swap(0, Ordering::SeqCst) != 0
    }

    pub fn app(&self) -> &AppHandle {
        &self.app
    }

    pub fn put<T: Send + Sync + 'static>(&self, value: Arc<T>) {
        self.slots.put(value);
    }

    pub fn get<T: Send + Sync + 'static>(&self) -> Option<Arc<T>> {
        self.slots.get::<T>()
    }

    pub fn take<T: Send + Sync + 'static>(&self) -> Option<Arc<T>> {
        self.slots.take::<T>()
    }

    pub fn address(&self, view: &str) -> ViewAddress {
        ViewAddress::new(self.id.clone(), view)
    }

    pub fn main_label(&self) -> String {
        ViewAddress::main(self.id.clone()).label()
    }

    pub fn main_webview(&self) -> Option<Webview> {
        self.app.get_webview(&self.main_label())
    }

    pub fn is_focused(&self) -> bool {
        profiles(&self.app).is_some_and(|all| all.focused_id().as_ref() == Some(&self.id))
    }

    pub fn is_shown(&self) -> bool {
        profiles(&self.app).is_some_and(|all| all.is_shown(&self.id))
    }

    pub fn log(&self, message: &str) {
        self.log_at("shell", message);
    }

    pub fn warn(&self, message: &str) {
        self.log_at("warn", message);
    }

    fn log_at(&self, level: &str, message: &str) {
        eprintln!("[{}] {message}", self.id);
        if let Some(logs) = self.get::<crate::logs::Logs>() {
            logs.shell_line(level, message);
        }
    }

    pub fn weak(self: &Arc<Self>) -> Weak<Self> {
        Arc::downgrade(self)
    }
}

pub type Profiles = Registry<ProfileHost>;

pub fn profiles(app: &AppHandle) -> Option<tauri::State<'_, Profiles>> {
    app.try_state::<Profiles>()
}

pub fn focused(app: &AppHandle) -> Option<Arc<ProfileHost>> {
    profiles(app)?.focused()
}

pub fn find(app: &AppHandle, id: &ProfileId) -> Option<Arc<ProfileHost>> {
    profiles(app)?.get(id)
}

pub fn of_label(app: &AppHandle, label: &str) -> Option<Arc<ProfileHost>> {
    profiles(app)?.for_label(label)
}

pub fn of_webview(webview: &Webview) -> Option<Arc<ProfileHost>> {
    of_label(webview.app_handle(), webview.label())
}

fn of_command(command: &CommandItem<'_, tauri::Wry>) -> Option<Arc<ProfileHost>> {
    let webview = command.message.webview_ref();
    let asked = match command.message.payload() {
        InvokeBody::Json(body) => body.get("profile").and_then(|value| value.as_str()),
        InvokeBody::Raw(_) => None,
    };
    profiles(webview.app_handle())?.for_call(webview.label(), asked)
}

pub fn all(app: &AppHandle) -> Vec<Arc<ProfileHost>> {
    profiles(app).map(|all| all.all()).unwrap_or_default()
}

pub fn slot<T: Send + Sync + 'static>(app: &AppHandle) -> Option<Arc<T>> {
    focused(app)?.get::<T>()
}

#[derive(Clone)]
pub struct Scope {
    app: AppHandle,
    profile: Weak<ProfileHost>,
}

impl Scope {
    pub fn new(app: AppHandle, profile: Weak<ProfileHost>) -> Self {
        Self { app, profile }
    }

    pub fn of(host: &Arc<ProfileHost>) -> Self {
        Self::new(host.app.clone(), host.weak())
    }

    pub fn host(&self) -> Option<Arc<ProfileHost>> {
        self.profile.upgrade()
    }

    pub fn get<T: Send + Sync + 'static>(&self) -> Option<Arc<T>> {
        self.host()?.get::<T>()
    }

    pub fn log(&self, message: &str) {
        match self.host() {
            Some(host) => host.log(message),
            None => crate::logs::shell(message),
        }
    }
}

impl Deref for Scope {
    type Target = AppHandle;

    fn deref(&self) -> &AppHandle {
        &self.app
    }
}

pub struct Scoped<T>(pub Arc<T>);

impl<T> Deref for Scoped<T> {
    type Target = Arc<T>;

    fn deref(&self) -> &Arc<T> {
        &self.0
    }
}

impl<'de, T: Send + Sync + 'static> CommandArg<'de, tauri::Wry> for Scoped<T> {
    fn from_command(command: CommandItem<'de, tauri::Wry>) -> Result<Self, InvokeError> {
        of_command(&command)
            .and_then(|host| host.get::<T>())
            .map(Scoped)
            .ok_or_else(|| {
                InvokeError::from(format!(
                    "the profile of this view has no `{}` for command `{}`",
                    command.key, command.name
                ))
            })
    }
}

pub struct Host(pub Arc<ProfileHost>);

impl Deref for Host {
    type Target = Arc<ProfileHost>;

    fn deref(&self) -> &Arc<ProfileHost> {
        &self.0
    }
}

impl<'de> CommandArg<'de, tauri::Wry> for Host {
    fn from_command(command: CommandItem<'de, tauri::Wry>) -> Result<Self, InvokeError> {
        of_command(&command)
            .map(Host)
            .ok_or_else(|| InvokeError::from("this view belongs to no open profile".to_string()))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[derive(Debug)]
    struct Fake;

    fn insert(registry: &Registry<Fake>, root: &str) -> ProfileId {
        let mut made = None;
        let _ = registry.insert(Path::new(root), |id| {
            made = Some(id);
            Arc::new(Fake)
        });
        made.expect("a new profile")
    }

    #[test]
    fn a_profile_id_is_its_folder_name_made_safe_for_a_label() {
        let none = |_: &str| false;
        assert_eq!(
            ProfileId::for_root(Path::new("/h/.dou/prod-2"), none).as_str(),
            "prod-2"
        );
        assert_eq!(
            ProfileId::for_root(Path::new("/tmp/my profile.x"), none).as_str(),
            "my-profile-x"
        );
        assert_eq!(
            ProfileId::for_root(Path::new("/"), none).as_str(),
            "profile"
        );
        let long = format!("/tmp/{}", "a".repeat(80));
        assert_eq!(
            ProfileId::for_root(Path::new(&long), none).as_str().len(),
            ID_MAX
        );
    }

    #[test]
    fn two_folders_with_one_name_get_two_ids() {
        let registry = Registry::<Fake>::default();
        let a = insert(&registry, "/a/prod");
        let b = insert(&registry, "/b/prod");
        let c = insert(&registry, "/c/prod");
        assert_eq!(a.as_str(), "prod");
        assert_eq!(b.as_str(), "prod_2");
        assert_eq!(c.as_str(), "prod_3");
    }

    #[test]
    fn a_folder_is_hosted_once() {
        let registry = Registry::<Fake>::default();
        let first = registry
            .insert(Path::new("/h/prod"), |_| Arc::new(Fake))
            .expect("first");
        let again = registry
            .insert(Path::new("/h/prod"), |_| panic!("not made twice"))
            .expect_err("already hosted");
        assert!(Arc::ptr_eq(&first, &again));
        assert_eq!(registry.all().len(), 1);
    }

    #[test]
    fn every_screen_change_moves_the_rev_and_a_stale_rev_is_refused() {
        use crate::studio::panel::Direction;
        let registry = Registry::<Fake>::default();
        let start = registry.rev();
        let a = insert(&registry, "/h/prod");
        let b = insert(&registry, "/h/prod-2");
        let c = insert(&registry, "/h/prod-3");
        let shown = registry.rev();
        assert_eq!(shown, start + 1);
        assert!(registry.check_rev(None).is_ok());
        assert!(registry.check_rev(Some(shown)).is_ok());
        assert!(registry.split(&[a.clone(), b.clone()]));
        let split = registry.rev();
        assert_eq!(split, shown + 1);
        let refused = registry.check_rev(Some(shown)).expect_err("stale");
        assert!(refused.starts_with("screen_changed: "), "{refused}");
        assert!(refused.contains(&format!("rev {split} now")), "{refused}");
        assert!(!registry.split(&[a.clone(), b.clone()]));
        assert_eq!(registry.rev(), split);
        let wide = Arrangement {
            direction: Direction::Row,
            weights: vec![2.0, 1.0],
        };
        assert!(registry.arrange(&[], Some(wide.clone())));
        assert_eq!(registry.panes().arrangement(), wide);
        assert!(!registry.arrange(&[], Some(wide.clone())));
        assert!(registry.arrange(&[b.clone(), a.clone()], None));
        assert_eq!(registry.panes().shown, vec![b.clone(), a.clone()]);
        assert_eq!(registry.panes().arrangement(), wide);
        assert!(registry.arrange(&[a.clone(), b.clone(), c.clone()], None));
        assert_eq!(registry.panes().arrangement().weights, vec![1.0; 3]);
        assert!(!registry.arrange(&[ProfileId::parse("gone").expect("id")], None));
        let before = registry.rev();
        assert!(registry.show(&c));
        assert_eq!(registry.rev(), before + 1);
        assert_eq!(registry.bump(), before + 2);
        registry.remove(&c);
        assert_eq!(registry.rev(), before + 3);
        assert_eq!(
            registry.panes().shown.len(),
            registry.panes().arrangement().weights.len()
        );
    }

    #[test]
    fn removing_a_pane_drops_its_weight() {
        let [a, b, c] = ["a", "b", "c"].map(|id| ProfileId::parse(id).expect("id"));
        let mut panes = Panes::default();
        assert!(panes.arrange(
            &[a.clone(), b.clone(), c.clone()],
            Some(Arrangement {
                direction: crate::studio::panel::Direction::Row,
                weights: vec![3.0, 2.0, 1.0],
            })
        ));
        panes.remove(&b, None);
        assert_eq!(panes.shown, vec![a, c]);
        assert_eq!(panes.arrangement().weights, vec![3.0, 1.0]);
    }

    #[test]
    fn the_first_profile_is_shown_and_focused() {
        let registry = Registry::<Fake>::default();
        assert!(registry.focused().is_none());
        let a = insert(&registry, "/h/prod");
        let b = insert(&registry, "/h/prod-2");
        assert_eq!(registry.focused_id(), Some(a.clone()));
        assert_eq!(registry.panes().shown, vec![a.clone()]);
        assert_eq!(registry.all().len(), 2);
        assert!(registry.show(&b));
        assert_eq!(registry.focused_id(), Some(b.clone()));
        assert_eq!(registry.panes().shown, vec![b.clone()]);
        assert!(!registry.show(&b));
        assert!(!registry.show(&ProfileId::parse("gone").expect("id")));
        assert_eq!(registry.focused_id(), Some(b.clone()));
        assert!(registry.by_root(Path::new("/h/prod")).is_some());
        assert!(registry.by_root(Path::new("/h/prod-3")).is_none());
        assert!(registry.remove(&b).is_some());
        assert_eq!(registry.focused_id(), Some(a.clone()));
        assert_eq!(registry.panes().shown, vec![a]);
        assert_eq!(registry.all().len(), 1);
    }

    fn ids(names: &[&str]) -> Vec<ProfileId> {
        names
            .iter()
            .map(|name| ProfileId::parse(name).expect("id"))
            .collect()
    }

    #[test]
    fn showing_a_profile_off_screen_swaps_it_into_the_focused_pane() {
        let [a, b, c, d] = <[ProfileId; 4]>::try_from(ids(&["a", "b", "c", "d"])).expect("4");
        let mut panes = Panes::default();
        assert!(panes.show(&a));
        assert!(panes.split(&[a.clone(), b.clone()]));
        assert_eq!(panes.focused, Some(a.clone()));
        assert!(panes.show(&b));
        assert_eq!(panes.shown, vec![a.clone(), b.clone()]);
        assert_eq!(panes.focused, Some(b.clone()));
        assert!(panes.show(&c));
        assert_eq!(panes.shown, vec![a.clone(), c.clone()]);
        assert_eq!(panes.focused, Some(c.clone()));
        assert_eq!(
            panes.ordered(&[a.clone(), b.clone(), c.clone(), d.clone()]),
            vec![a.clone(), c.clone(), b.clone(), d.clone()]
        );
        assert!(!panes.show(&c));
    }

    #[test]
    fn a_split_keeps_the_focus_on_screen_and_holds_at_most_four_panes() {
        let all = ids(&["a", "b", "c", "d", "e"]);
        let mut panes = Panes::default();
        panes.show(&all[2]);
        assert!(panes.split(&[all[0].clone(), all[2].clone(), all[0].clone()]));
        assert_eq!(panes.shown, vec![all[0].clone(), all[2].clone()]);
        assert_eq!(panes.focused, Some(all[2].clone()));
        assert!(panes.split(&all));
        assert_eq!(panes.shown, all[..MAX_PANES].to_vec());
        assert!(panes.split(&[all[1].clone()]));
        assert_eq!(panes.shown, vec![all[1].clone()]);
        assert_eq!(panes.focused, Some(all[1].clone()));
        assert!(!panes.split(&[]));
        assert_eq!(panes.shown, vec![all[1].clone()]);
    }

    #[test]
    fn closing_a_shown_profile_moves_the_focus_to_a_pane_left() {
        let all = ids(&["a", "b", "c"]);
        let mut panes = Panes::default();
        panes.split(&all);
        panes.show(&all[1]);
        panes.remove(&all[1], Some(all[0].clone()));
        assert_eq!(panes.shown, vec![all[0].clone(), all[2].clone()]);
        assert_eq!(panes.focused, Some(all[0].clone()));
        panes.remove(&all[0], Some(all[1].clone()));
        panes.remove(&all[2], Some(all[1].clone()));
        assert_eq!(panes.shown, vec![all[1].clone()]);
        assert_eq!(panes.focused, Some(all[1].clone()));
    }

    #[test]
    fn a_closed_pane_is_refilled_from_the_next_tab_off_screen() {
        let registry = Registry::<Fake>::default();
        let a = insert(&registry, "/h/prod");
        let b = insert(&registry, "/h/prod-2");
        let c = insert(&registry, "/h/prod-3");
        let d = insert(&registry, "/h/prod-4");
        assert!(registry.split(&[a.clone(), b.clone()]));
        assert!(registry.show(&b));
        assert!(registry.remove(&b).is_some());
        assert_eq!(registry.panes().shown, vec![a.clone(), c.clone()]);
        assert_eq!(registry.focused_id(), Some(c.clone()));
        assert!(registry.remove(&d).is_some());
        assert_eq!(registry.panes().shown, vec![a.clone(), c.clone()]);
        assert_eq!(registry.focused_id(), Some(c.clone()));
        assert!(registry.remove(&c).is_some());
        assert_eq!(registry.panes().shown, vec![a.clone()]);
        assert_eq!(registry.focused_id(), Some(a));
        assert_eq!(registry.ids().len(), 1);
    }

    #[test]
    fn the_starting_profile_and_the_only_one_are_not_closed() {
        let registry = Registry::<Fake>::default();
        let gone = ProfileId::parse("gone").expect("id");
        assert_eq!(registry.may_close(&gone), Err(CloseRefusal::NotHosted));
        let a = insert(&registry, "/h/prod");
        let b = insert(&registry, "/h/prod-2");
        assert_eq!(registry.starting(), Some(a.clone()));
        assert_eq!(registry.may_close(&a), Err(CloseRefusal::Starting));
        assert_eq!(registry.may_close(&b), Ok(()));
        assert!(registry.remove(&b).is_some());
        let c = insert(&registry, "/h/prod-3");
        assert_eq!(registry.starting(), Some(a.clone()));
        assert!(registry.remove(&a).is_some());
        assert_eq!(registry.may_close(&c), Err(CloseRefusal::Only));
        for refusal in [
            CloseRefusal::NotHosted,
            CloseRefusal::Starting,
            CloseRefusal::Only,
        ] {
            assert!(refusal.message().contains(": "), "{refusal:?}");
        }
    }

    #[test]
    fn a_registry_split_skips_folders_it_does_not_host() {
        let registry = Registry::<Fake>::default();
        let a = insert(&registry, "/h/prod");
        let b = insert(&registry, "/h/prod-2");
        let gone = ProfileId::parse("gone").expect("id");
        assert!(registry.split(&[gone.clone(), b.clone(), a.clone()]));
        assert_eq!(registry.panes().shown, vec![b.clone(), a.clone()]);
        assert_eq!(registry.focused_id(), Some(a.clone()));
        assert!(registry.is_shown(&b));
        assert!(!registry.split(&[gone]));
        assert_eq!(registry.ordered(), vec![b, a]);
    }

    #[test]
    fn a_view_label_names_the_view_and_its_profile() {
        let id = ProfileId::parse("prod-2").expect("id");
        let main = ViewAddress::main(id.clone());
        assert_eq!(main.label(), "main:prod-2");
        assert_eq!(ViewAddress::parse("main:prod-2"), Some(main.clone()));
        assert!(main.is_main());
        let mini = ViewAddress::new(id, "subview-3");
        assert_eq!(ViewAddress::parse(&mini.label()), Some(mini));
        for other in [
            "main", "studio", ":prod", "main:", "main:a b", "a/b:prod", "main:x:",
        ] {
            assert_eq!(ViewAddress::parse(other), None, "{other}");
        }
    }

    #[test]
    fn a_label_routes_to_its_profile_and_only_the_studio_to_the_focused_one() {
        let registry = Registry::<Fake>::default();
        let a = insert(&registry, "/h/prod");
        let b = insert(&registry, "/h/prod-2");
        let of = |label: &str| {
            let host = registry.for_label(label)?;
            [&a, &b]
                .into_iter()
                .find(|id| registry.get(id).is_some_and(|h| Arc::ptr_eq(&h, &host)))
                .cloned()
        };
        assert_eq!(of("main:prod-2"), Some(b.clone()));
        assert_eq!(of("subview-sub-1:prod"), Some(a.clone()));
        assert_eq!(of("studio"), Some(a.clone()));
        assert_eq!(of("main"), None);
        assert_eq!(of("tray"), None);
        assert_eq!(of("main:gone"), None);
    }

    #[test]
    fn a_panel_call_may_name_its_profile_but_a_view_keeps_its_own() {
        let registry = Registry::<Fake>::default();
        let a = insert(&registry, "/h/prod");
        let b = insert(&registry, "/h/prod-2");
        let host = |id: &ProfileId| registry.get(id).expect("hosted");
        let same = |found: Option<Arc<Fake>>, id: &ProfileId| {
            found.is_some_and(|found| Arc::ptr_eq(&found, &host(id)))
        };
        assert!(same(registry.for_call("studio", Some("prod-2")), &b));
        assert!(same(registry.for_call("studio", None), &a));
        assert!(same(registry.for_call("main:prod", Some("prod-2")), &a));
        assert!(same(
            registry.for_call("subview-sub-1:prod", Some("prod-2")),
            &a
        ));
        assert!(registry.for_call("other", Some("prod-2")).is_none());
        assert!(registry.for_call("studio", Some("gone")).is_none());
        assert!(registry.for_call("studio", Some("a b")).is_none());
    }

    #[test]
    fn a_slot_holds_one_value_per_type() {
        let slots = Slots::default();
        assert!(slots.get::<u32>().is_none());
        slots.put(Arc::new(7_u32));
        slots.put(Arc::new("seven".to_string()));
        assert_eq!(*slots.get::<u32>().expect("u32"), 7);
        assert_eq!(slots.get::<String>().expect("string").as_str(), "seven");
        slots.put(Arc::new(8_u32));
        assert_eq!(*slots.get::<u32>().expect("u32"), 8);
    }
}
