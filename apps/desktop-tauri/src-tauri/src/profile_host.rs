use std::any::{Any, TypeId};
use std::collections::HashMap;
use std::fmt;
use std::ops::Deref;
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicU32, Ordering};
use std::sync::{Arc, Mutex, RwLock, Weak};

use tauri::ipc::{CommandArg, CommandItem, InvokeBody, InvokeError};
use tauri::{AppHandle, Manager, Webview};

use crate::profile::Paths;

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

pub struct Registry<H> {
    entries: RwLock<Vec<Entry<H>>>,
    selected: RwLock<Option<ProfileId>>,
}

impl<H> Default for Registry<H> {
    fn default() -> Self {
        Self {
            entries: RwLock::new(Vec::new()),
            selected: RwLock::new(None),
        }
    }
}

impl<H> Registry<H> {
    fn read(&self) -> std::sync::RwLockReadGuard<'_, Vec<Entry<H>>> {
        self.entries.read().unwrap_or_else(|e| e.into_inner())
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
        let mut selected = self.selected.write().unwrap_or_else(|e| e.into_inner());
        if selected.is_none() {
            *selected = Some(id);
        }
        Ok(host)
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

    pub fn selected_id(&self) -> Option<ProfileId> {
        self.selected
            .read()
            .unwrap_or_else(|e| e.into_inner())
            .clone()
    }

    pub fn selected(&self) -> Option<Arc<H>> {
        self.get(&self.selected_id()?)
    }

    pub fn for_label(&self, label: &str) -> Option<Arc<H>> {
        match ViewAddress::parse(label) {
            Some(address) => self.get(&address.profile),
            None if label == STUDIO_VIEW => self.selected(),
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
        let next = entries.first().map(|entry| entry.id.clone());
        drop(entries);
        let mut selected = self.selected.write().unwrap_or_else(|e| e.into_inner());
        if selected.as_ref() == Some(id) {
            *selected = next;
        }
        Some(removed.host)
    }

    pub fn by_root(&self, root: &Path) -> Option<Arc<H>> {
        self.read()
            .iter()
            .find(|entry| entry.root == root)
            .map(|entry| Arc::clone(&entry.host))
    }

    pub fn select(&self, id: &ProfileId) -> bool {
        if self.get(id).is_none() {
            return false;
        }
        *self.selected.write().unwrap_or_else(|e| e.into_inner()) = Some(id.clone());
        true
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

    pub fn is_selected(&self) -> bool {
        profiles(&self.app).is_some_and(|all| all.selected_id().as_ref() == Some(&self.id))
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

pub fn selected(app: &AppHandle) -> Option<Arc<ProfileHost>> {
    profiles(app)?.selected()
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
    selected(app)?.get::<T>()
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
    fn the_first_profile_is_selected() {
        let registry = Registry::<Fake>::default();
        assert!(registry.selected().is_none());
        let a = insert(&registry, "/h/prod");
        insert(&registry, "/h/prod-2");
        assert_eq!(registry.selected_id(), Some(a.clone()));
        assert_eq!(registry.all().len(), 2);
        let b = registry
            .selected_id()
            .map(|_| ProfileId::parse("prod-2").expect("id"));
        assert!(registry.select(b.as_ref().expect("b")));
        assert_eq!(registry.selected_id(), b);
        assert!(!registry.select(&ProfileId::parse("gone").expect("id")));
        assert_eq!(registry.selected_id(), b);
        assert!(registry.by_root(Path::new("/h/prod")).is_some());
        assert!(registry.by_root(Path::new("/h/prod-3")).is_none());
        assert!(registry.remove(b.as_ref().expect("b")).is_some());
        assert_eq!(registry.selected_id(), Some(a));
        assert_eq!(registry.all().len(), 1);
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
    fn a_label_routes_to_its_profile_and_only_the_studio_to_the_selected_one() {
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
