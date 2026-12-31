use crate::{
    settings,
    supervisor::{ModelEnvironment, Phase, Supervisor},
};
use serde::{Deserialize, Serialize};
use std::{
    fs,
    path::{Path, PathBuf},
    sync::{Mutex, MutexGuard},
    thread,
    time::{Duration, Instant},
};
use tauri::Url;
use windows::{
    core::PCWSTR,
    Win32::{
        Foundation::{LocalFree, HLOCAL},
        Security::Cryptography::{
            CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
        },
    },
};

const STORE_ERROR: &str = "No se pudo leer el archivo de perfiles. Se conservó el archivo existente.";
const KEY_ERROR: &str = "No se pudo acceder a la clave protegida por Windows.";
const BUSY: &str = "Ya hay un cambio de perfil en curso.";

#[derive(Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Profile {
    id: u32,
    revision: u32,
    name: String,
    base_url: String,
    model: String,
}

#[derive(Clone, Serialize, Deserialize)]
struct Stored {
    profile: Profile,
    protected_key: Vec<u8>,
}

#[derive(Clone, Default, Serialize, Deserialize)]
#[serde(tag = "kind", content = "profile", rename_all = "snake_case")]
enum Target {
    #[default]
    Original,
    Profile(Stored),
}

impl Target {
    fn model(&self) -> Result<Option<ModelEnvironment>, String> {
        match self {
            Self::Original => Ok(None),
            Self::Profile(entry) => Ok(Some(ModelEnvironment {
                base_url: base_url(&entry.profile.base_url)?,
                api_key: open_key(entry)?,
                model: model_id(&entry.profile.model, false)?,
            })),
        }
    }

    fn revision(&self) -> Option<u32> {
        match self {
            Self::Original => None,
            Self::Profile(entry) => Some(entry.profile.revision),
        }
    }

    fn choice(&self) -> Choice {
        match self {
            Self::Original => Choice::Original,
            Self::Profile(entry) => Choice::Profile(entry.profile.clone()),
        }
    }

    fn has_id(&self, id: u32) -> bool {
        matches!(self, Self::Profile(entry) if entry.profile.id == id)
    }
}

#[derive(Serialize)]
#[serde(tag = "kind", content = "profile", rename_all = "snake_case")]
enum Choice {
    Original,
    Profile(Profile),
}

#[derive(Clone, Default, Serialize, Deserialize)]
struct Book {
    sequence: u32,
    profiles: Vec<Stored>,
    startup: Target,
    previous: Option<Target>,
}

impl Book {
    fn find(&self, id: u32) -> Result<&Stored, String> {
        self.profiles.iter().find(|entry| entry.profile.id == id)
            .ok_or_else(|| "El perfil ya no está disponible.".into())
    }
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct Draft {
    pub id: Option<u32>,
    pub name: String,
    pub base_url: String,
    pub api_key: String,
    pub model: String,
}

#[derive(Deserialize)]
#[serde(tag = "kind", rename_all = "snake_case")]
pub(crate) enum Destination {
    Original,
    Profile { id: u32 },
    Previous,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub(crate) struct View {
    profiles: Vec<Profile>,
    startup: Choice,
    applied: Option<Choice>,
    previous: Option<Choice>,
    phase: Phase,
    changing: bool,
    managed_inference: bool,
}

pub(crate) struct Models {
    file: PathBuf,
    book: Mutex<Result<Book, String>>,
    operation: Mutex<()>,
    pub(crate) probe: Mutex<()>,
}

impl Models {
    pub(crate) fn new(directory: &Path) -> Self {
        let file = directory.join("model-profiles.json");
        let book = match fs::read(&file) {
            Ok(bytes) if bytes.len() <= 2_000_000 => {
                serde_json::from_slice(&bytes).map_err(|_| STORE_ERROR.into())
            }
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Ok(Book::default()),
            _ => Err(STORE_ERROR.into()),
        };
        Self { file, book: Mutex::new(book), operation: Mutex::new(()), probe: Mutex::new(()) }
    }

    pub(crate) fn lock_operation(&self) -> Result<MutexGuard<'_, ()>, String> {
        self.operation.try_lock().map_err(|_| BUSY.into())
    }

    pub(crate) fn wait_operation(&self) -> MutexGuard<'_, ()> {
        self.operation.lock().unwrap()
    }

    fn read(&self) -> Result<Book, String> {
        self.book.lock().map_err(|_| STORE_ERROR.to_owned())?.clone()
    }

    fn persist(&self, book: Book) -> Result<(), String> {
        let mut current = self.book.lock().map_err(|_| STORE_ERROR.to_owned())?;
        settings::save(&self.file, &book).map_err(|_| "No se pudieron guardar los perfiles en disco.")?;
        *current = Ok(book);
        Ok(())
    }

    pub(crate) fn view(&self, supervisor: &Supervisor) -> Result<View, String> {
        let book = self.read()?;
        let status = supervisor.snapshot();
        let applied = (!status.managed_inference && status.phase == Phase::Owned
            && status.model_revision == book.startup.revision()
            && supervisor.endpoint().is_some()).then(|| book.startup.choice());
        Ok(View {
            profiles: book.profiles.iter().map(|entry| entry.profile.clone()).collect(),
            startup: book.startup.choice(),
            previous: book.previous.as_ref().map(Target::choice),
            applied,
            phase: status.phase,
            changing: self.operation.try_lock().is_err(),
            managed_inference: status.managed_inference,
        })
    }

    pub(crate) fn save(&self, draft: Draft) -> Result<u32, String> {
        let _operation = self.lock_operation()?;
        let mut book = self.read()?;
        let url = base_url(&draft.base_url)?;
        let name = field(&draft.name, 80, "Ingresá un nombre para el perfil.")?;
        let model = model_id(&draft.model, false)?;
        let prior = draft.id.map(|id| book.find(id)).transpose()?;
        if prior.is_none() && book.profiles.len() >= 64 {
            return Err("Se alcanzó el límite de 64 perfiles.".into());
        }
        let key = credential(&draft.api_key, &url, prior)?;
        if key.len() >= 8 && [&name, &url, &model].iter().any(|text| text.contains(&key)) {
            return Err("Separá la clave de los otros campos.".into());
        }
        let sequence = book.sequence.checked_add(1).ok_or("Se agotaron los identificadores de perfiles.")?;
        let protected_key = if draft.api_key.is_empty() {
            prior.ok_or("Ingresá una API key.")?.protected_key.clone()
        } else {
            dpapi(key.as_bytes(), false)?
        };
        let id = draft.id.unwrap_or(sequence);
        let entry = Stored {
            profile: Profile { id, revision: sequence, name, base_url: url, model },
            protected_key,
        };
        if let Some(slot) = book.profiles.iter_mut().find(|entry| entry.profile.id == id) {
            *slot = entry;
        } else {
            book.profiles.push(entry);
        }
        book.sequence = sequence;
        self.persist(book)?;
        Ok(id)
    }

    pub(crate) fn delete(&self, id: u32) -> Result<(), String> {
        let _operation = self.lock_operation()?;
        let mut book = self.read()?;
        book.find(id)?;
        if book.startup.has_id(id) {
            return Err("Aplicá otro perfil o recuperá la configuración original antes de eliminarlo.".into());
        }
        book.profiles.retain(|entry| entry.profile.id != id);
        if book.previous.as_ref().is_some_and(|target| target.has_id(id)) {
            book.previous = None;
        }
        self.persist(book)
    }

    pub(crate) fn probe_input(&self, draft: &Draft, infer: bool) -> Result<(String, String, String), String> {
        let book = self.read()?;
        let url = base_url(&draft.base_url)?;
        let entry = draft.id.map(|id| book.find(id)).transpose()?;
        let key = credential(&draft.api_key, &url, entry)?;
        let model = model_id(&draft.model, !infer)?;
        Ok((url, key, model))
    }

    pub(crate) fn start(
        &self, supervisor: &Supervisor, selection: settings::Selection, build: bool,
    ) -> Result<(), String> {
        let _operation = self.lock_operation()?;
        let startup = self.read()?.startup;
        supervisor.start_with_profile(selection, build, startup.model()?, startup.revision())
    }

    pub(crate) fn apply(
        &self, supervisor: &Supervisor, selection: settings::Selection,
        destination: Destination, confirmed: bool, build: bool,
    ) -> Result<(), String> {
        let _operation = self.lock_operation()?;
        if supervisor.preferences()?.services.is_some() {
            return Err("Desactivá el arranque administrado de Hybrid + Laya para aplicar otro proveedor.".into());
        }
        let mut book = self.read()?;
        let target = match destination {
            Destination::Original => Target::Original,
            Destination::Profile { id } => Target::Profile(book.find(id)?.clone()),
            Destination::Previous => book.previous.clone().ok_or("No hay un perfil anterior.")?,
        };
        let model = target.model()?;
        let phase = supervisor.snapshot().phase;
        if phase == Phase::External {
            return Err("La instancia externa debe cerrarse desde donde se inició para aplicar un perfil.".into());
        }
        let had_server = phase == Phase::Owned;
        if had_server && !confirmed {
            return Err("Confirmá el reinicio del servidor propio antes de cambiar el perfil.".into());
        }
        if supervisor.active() && !had_server {
            return Err("Esperá a que termine la operación del servidor.".into());
        }
        let previous = book.startup.clone();
        if had_server {
            stop_and_wait(supervisor)?;
        }
        let revision = target.revision();
        let same_target = previous.revision() == revision;
        let result = supervisor.start_with_profile(selection.clone(), build, model, target.revision())
            .and_then(|()| wait_for_owned(supervisor, target.revision()))
            .and_then(|()| {
                if same_target {
                    return Ok(());
                }
                book.previous = Some(previous.clone());
                book.startup = target;
                self.persist(book)
            });
        match result {
            Ok(()) => Ok(()),
            Err(error) => {
                if !had_server {
                    if supervisor.snapshot().model_revision == revision && supervisor.active() {
                        let _ = stop_and_wait(supervisor);
                    }
                    return Err(error);
                }
                let recovered = stop_and_wait(supervisor)
                    .and_then(|()| supervisor.start_with_profile(selection, false, previous.model()?, previous.revision()))
                    .and_then(|()| wait_for_owned(supervisor, previous.revision()));
                if recovered.is_ok() {
                    Err(format!("{error} Se recuperó el perfil anterior."))
                } else {
                    Err(format!("{error} El perfil anterior sigue guardado. Reintentá desde Inicio."))
                }
            }
        }
    }
}

fn stop_and_wait(supervisor: &Supervisor) -> Result<(), String> {
    supervisor.stop();
    let deadline = Instant::now() + Duration::from_secs(14);
    while supervisor.active() {
        if Instant::now() >= deadline {
            return Err("El cierre del servidor propio todavía no terminó.".into());
        }
        thread::sleep(Duration::from_millis(70));
    }
    Ok(())
}

fn wait_for_owned(supervisor: &Supervisor, revision: Option<u32>) -> Result<(), String> {
    let deadline = Instant::now() + Duration::from_secs(365);
    loop {
        let status = supervisor.snapshot();
        if status.phase == Phase::Owned && status.model_revision == revision
            && supervisor.endpoint().is_some() {
            return Ok(());
        }
        if !supervisor.active() {
            return Err(status.detail);
        }
        if Instant::now() >= deadline {
            return Err("Se agotó la espera de la verificación del arranque.".into());
        }
        thread::sleep(Duration::from_millis(80));
    }
}

fn field(value: &str, limit: usize, error: &'static str) -> Result<String, String> {
    let value = value.trim();
    if value.is_empty() || value.len() > limit || value.chars().any(char::is_control) {
        return Err(error.into());
    }
    Ok(value.to_owned())
}

fn model_id(value: &str, optional: bool) -> Result<String, String> {
    if optional && value.trim().is_empty() {
        return Ok(String::new());
    }
    field(value, 256, "Ingresá un Model ID válido.")
}

pub(crate) fn base_url(input: &str) -> Result<String, String> {
    const ERROR: &str = "Usá HTTPS o HTTP en loopback, sin credenciales, consulta ni fragmento.";
    let value = field(input, 2048, ERROR)?;
    let Some((_, authority)) = value.split_once("://") else { return Err(ERROR.into()) };
    if authority.split('/').next().is_none_or(|host| host.is_empty() || host.contains('@'))
        || value.contains(['?', '#', '\\']) || value.chars().any(char::is_whitespace) {
        return Err(ERROR.into());
    }
    let mut url = Url::parse(&value).map_err(|_| ERROR)?;
    let host = url.host_str().ok_or(ERROR)?;
    let loopback = matches!(host, "127.0.0.1" | "[::1]" | "localhost");
    if !(url.scheme() == "https" || url.scheme() == "http" && loopback)
        || !url.username().is_empty() || url.password().is_some() {
        return Err(ERROR.into());
    }
    if url.scheme() == "http" && host == "localhost" {
        url.set_host(Some("127.0.0.1")).map_err(|_| ERROR)?;
    }
    let base = url.as_str().trim_end_matches('/');
    if url.path().trim_matches('/').is_empty() {
        return Ok(format!("{base}/v1"));
    }
    Ok(base.into())
}

fn credential(input: &str, url: &str, existing: Option<&Stored>) -> Result<String, String> {
    if input.is_empty() {
        let existing = existing.ok_or("Ingresá una API key. Para un proveedor local compatible podés usar local.")?;
        if url != existing.profile.base_url {
            return Err("Ingresá una clave al cambiar la Base URL.".into());
        }
        return open_key(existing);
    }
    if input.len() > 2048 || !input.bytes().all(|byte| (b'!'..=b'~').contains(&byte)) {
        return Err("La API key debe contener hasta 2048 caracteres ASCII sin espacios.".into());
    }
    Ok(input.into())
}

fn open_key(entry: &Stored) -> Result<String, String> {
    let bytes = dpapi(&entry.protected_key, true)?;
    String::from_utf8(bytes).map_err(|_| KEY_ERROR.into())
}

pub(crate) fn dpapi(data: &[u8], decrypt: bool) -> Result<Vec<u8>, String> {
    let input = CRYPT_INTEGER_BLOB {
        cbData: u32::try_from(data.len()).map_err(|_| KEY_ERROR)?,
        pbData: data.as_ptr().cast_mut(),
    };
    let mut output = CRYPT_INTEGER_BLOB::default();
    // CurrentUser is the default. The native output buffer belongs to LocalFree.
    unsafe {
        if decrypt {
            CryptUnprotectData(&input, None, None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        } else {
            CryptProtectData(&input, PCWSTR::null(), None, None, None, CRYPTPROTECT_UI_FORBIDDEN, &mut output)
        }.map_err(|_| KEY_ERROR)?;
        let buffer = std::slice::from_raw_parts_mut(output.pbData, output.cbData as usize);
        let result = buffer.to_vec();
        if decrypt {
            for byte in buffer {
                std::ptr::write_volatile(byte, 0);
            }
        }
        LocalFree(Some(HLOCAL(output.pbData.cast())));
        Ok(result)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::test_support::Fixture;

    fn draft(id: Option<u32>, key: &str) -> Draft {
        Draft {
            id, name: "Proveedor de prueba".into(), base_url: "http://127.0.0.1:8098/v1".into(),
            api_key: key.into(), model: "manual:model/v2".into(),
        }
    }

    #[test]
    fn validates_provider_urls_and_preserves_custom_paths() {
        assert_eq!(base_url("https://provider.invalid").unwrap(), "https://provider.invalid/v1");
        assert_eq!(base_url("http://localhost:8091/v1/").unwrap(), "http://127.0.0.1:8091/v1");
        assert_eq!(base_url("http://[::1]:8091/openai/v2").unwrap(), "http://[::1]:8091/openai/v2");
        for input in [
            "http://provider.invalid/v1", "https://@provider.invalid/v1", "file:///x",
            "https://provider.invalid/v1?key=hidden", "https://provider.invalid/#",
            "https://provider.invalid\\other", "https:///provider.invalid", "https://provider.invalid/a b",
        ] {
            assert!(base_url(input).is_err(), "{input}");
        }
    }

    #[test]
    fn stores_protected_profiles_edits_and_deletes_after_reopen() {
        let fixture = Fixture::new();
        let models = Models::new(fixture.path());
        let key = "synthetic-only-profile-secret";
        let id = models.save(draft(None, key)).unwrap();
        let file = fixture.path().join("model-profiles.json");
        assert!(!fs::read_to_string(&file).unwrap().contains(key));
        let model = models.read().unwrap().find(id).unwrap().clone();
        assert_eq!(open_key(&model).unwrap(), key);
        let mut changed = draft(Some(id), "");
        changed.base_url = "https://other.invalid/v1".into();
        assert!(models.save(changed).is_err());
        let mut changed = draft(Some(id), "");
        changed.model = "manual/model".into();
        models.save(changed).unwrap();
        drop(models);

        let models = Models::new(fixture.path());
        let book = models.read().unwrap();
        let edited = book.find(id).unwrap();
        assert_eq!(edited.profile.model, "manual/model");
        assert_eq!(edited.protected_key, model.protected_key);
        assert_ne!(edited.profile.revision, model.profile.revision);
        let supervisor = Supervisor::new(fixture.path());
        let visible = serde_json::to_string(&models.view(&supervisor).unwrap()).unwrap();
        assert!(!visible.contains(key));
        assert!(!visible.contains("protected_key"));
        models.delete(id).unwrap();
        assert!(Models::new(fixture.path()).read().unwrap().profiles.is_empty());
        assert!(dpapi(b"not a Windows blob", true).is_err());
    }
}
