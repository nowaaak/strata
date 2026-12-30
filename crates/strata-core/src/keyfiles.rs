use std::path::{Path, PathBuf};

use tokio::io::AsyncWriteExt;

use crate::{CoreError, CoreResult};

const MAX_KEY_BYTES: u64 = 64 * 1024;
const MAX_NAME_CHARS: usize = 40;

pub(crate) struct KeyFiles {
    dir: PathBuf,
}

impl KeyFiles {
    pub(crate) fn new(dir: PathBuf) -> Self {
        Self { dir }
    }

    pub(crate) fn contains(&self, path: &str) -> bool {
        let path = Path::new(path);
        if path.parent() == Some(self.dir.as_path()) {
            return true;
        }
        match (path.canonicalize(), self.dir.canonicalize()) {
            (Ok(path), Ok(dir)) => path.parent() == Some(dir.as_path()),
            _ => false,
        }
    }

    pub(crate) fn same_file(&self, left: &str, right: &str) -> bool {
        if left == right {
            return true;
        }
        match (
            Path::new(left).canonicalize(),
            Path::new(right).canonicalize(),
        ) {
            (Ok(left), Ok(right)) => left == right,
            _ => false,
        }
    }

    pub(crate) async fn import(&self, source: &str, name: &str) -> CoreResult<String> {
        let source = Path::new(source);
        let size = tokio::fs::metadata(source)
            .await
            .map_err(|err| CoreError::io(source, err))?
            .len();
        if size > MAX_KEY_BYTES {
            return Err(not_a_key(source));
        }
        let bytes = tokio::fs::read(source)
            .await
            .map_err(|err| CoreError::io(source, err))?;
        if !is_private_key(&bytes) {
            return Err(not_a_key(source));
        }

        tokio::fs::create_dir_all(&self.dir)
            .await
            .map_err(|err| CoreError::io(&self.dir, err))?;
        let target = self.dir.join(file_name(source, name));
        if let Err(err) = write_private(&target, &bytes).await {
            let _ = tokio::fs::remove_file(&target).await;
            return Err(CoreError::io(&target, err));
        }
        Ok(target.display().to_string())
    }

    pub(crate) async fn remove(&self, path: &str) {
        match tokio::fs::remove_file(path).await {
            Ok(()) => {}
            Err(err) if err.kind() == std::io::ErrorKind::NotFound => {}
            Err(err) => tracing::warn!(error = %err, "could not remove an unused SSH key file"),
        }
    }
}

async fn write_private(path: &Path, bytes: &[u8]) -> std::io::Result<()> {
    let mut options = tokio::fs::OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(unix)]
    options.mode(0o600);
    let mut file = options.open(path).await?;
    file.write_all(bytes).await?;
    file.sync_all().await
}

fn is_private_key(bytes: &[u8]) -> bool {
    let text = String::from_utf8_lossy(bytes);
    text.trim_start().starts_with("PuTTY-User-Key-File-")
        || text
            .lines()
            .any(|line| line.starts_with("-----BEGIN ") && line.contains("PRIVATE KEY-----"))
}

fn not_a_key(path: &Path) -> CoreError {
    CoreError::InvalidInput(format!("{} is not a private SSH key", path.display()))
}

fn file_name(source: &Path, name: &str) -> String {
    let mut slug = String::new();
    for char in name.chars() {
        if char.is_ascii_alphanumeric() {
            slug.push(char.to_ascii_lowercase());
        } else if !slug.is_empty() && !slug.ends_with('-') {
            slug.push('-');
        }
        if slug.len() == MAX_NAME_CHARS {
            break;
        }
    }
    let slug = match slug.trim_end_matches('-') {
        "" => "key",
        slug => slug,
    };
    let id = uuid::Uuid::new_v4().simple().to_string();
    let extension = source
        .extension()
        .and_then(|extension| extension.to_str())
        .filter(|extension| {
            extension.len() <= 8 && extension.chars().all(|char| char.is_ascii_alphanumeric())
        })
        .map(|extension| format!(".{extension}"))
        .unwrap_or_default();
    format!("{slug}-{}{extension}", &id[..8])
}
