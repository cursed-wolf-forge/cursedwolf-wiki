use std::{
    collections::HashSet,
    path::{Path, PathBuf},
    time::Duration,
};

use anyhow::Result;
use axum::body::Body;
use futures_util::StreamExt;
use tokio::{
    fs,
    io::{AsyncReadExt, AsyncWriteExt},
};

use super::{AttachmentType, DraftKey, DraftTarget, Wiki, save_page::page_not_found};
use crate::{
    api_types::UploadReply,
    error::{ApiError, ApiResult},
    git::{Change, load_files, write_file_blob, write_object_to_file},
    identity::Person,
    pages::{DraftId, FileName, PagePath},
};

const MAX_UPLOAD: usize = 20 * 1024 * 1024;
const UNUSED_FOR: Duration = Duration::from_secs(30 * 24 * 60 * 60);

pub struct Attachment {
    pub file: PathBuf,
    pub kind: AttachmentType,
}

impl Wiki {
    /// Keeps an upload until a save commits it.
    pub async fn store_upload(
        &self,
        key: &DraftKey,
        name: &str,
        body: Body,
    ) -> ApiResult<UploadReply> {
        if let DraftTarget::Page(path) = &key.target
            && !self.index().pages.contains_key(path)
        {
            return Err(page_not_found());
        }
        let received = tempfile::Builder::new()
            .tempfile_in(self.git().state_dir().join("tmp"))?
            .into_temp_path();
        receive(body, &received).await?;
        let own = name.rsplit_once('.').map_or("", |(_, extension)| extension);
        let extension = detect(&received).await?.extension(own);
        let name = FileName::from_upload(name, extension);

        let _naming = self.0.uploads.lock().await;
        let name = name.free(|name| self.is_name_taken(&key.target, name));
        let folder = self.uploads_folder(key);
        fs::create_dir_all(&folder).await?;
        fs::rename(&received, folder.join(name.as_str())).await?;
        let served_from = match &key.target {
            DraftTarget::Page(path) => path.attachments_folder(),
            DraftTarget::New(id) => format!("_drafts/{}", id.as_str()),
        };
        Ok(UploadReply {
            url: format!("/files/{served_from}/{}", name.as_str()),
            markdown_path: format!("_files/{}", name.as_str()),
        })
    }

    /// Finds what `/files/<path>` leads to: a committed attachment, or an
    /// upload of this person's that is not saved yet.
    pub async fn find_attachment(&self, person: &Person, path: &str) -> ApiResult<Attachment> {
        let missing = || ApiError::not_found("There is no such file.");
        let file = self
            .find_attachment_file(person, path)
            .ok_or_else(missing)?;
        match detect(&file).await {
            Ok(kind) => Ok(Attachment { file, kind }),
            Err(error) if error.kind() == std::io::ErrorKind::NotFound => Err(missing()),
            Err(error) => Err(error.into()),
        }
    }

    /// Puts the uploads the text refers to into `folder`.
    pub(super) async fn to_upload_changes(
        &self,
        key: &DraftKey,
        markdown: &str,
        folder: &str,
    ) -> Result<Vec<Change>> {
        let mut blobs = self.0.uploads.lock().await;
        let mut changes = Vec::new();
        for (name, file) in list_uploads(&self.uploads_folder(key)).await? {
            if !markdown.contains(&format!("_files/{}", name.as_str())) {
                continue;
            }
            let blob = match blobs.get(&file) {
                Some(blob) => blob.clone(),
                None => write_file_blob(self.git(), &file).await?,
            };
            blobs.insert(file, blob.clone());
            changes.push(Change::Put {
                path: format!("{folder}/{}", name.as_str()),
                mode: "100644".into(),
                blob,
            });
        }
        Ok(changes)
    }

    /// Forgets the uploads that `main` now has. Others wait in case the person
    /// brings the image back.
    pub(super) async fn remove_landed_uploads(&self, key: &DraftKey) -> Result<()> {
        let index = self.index();
        let landed: HashSet<&String> = index.files.values().map(|file| &file.blob).collect();
        let mut blobs = self.0.uploads.lock().await;
        for (_, file) in list_uploads(&self.uploads_folder(key)).await? {
            if blobs.get(&file).is_some_and(|blob| landed.contains(blob)) {
                fs::remove_file(&file).await?;
                blobs.remove(&file);
            }
        }
        Ok(())
    }

    pub(super) async fn remove_uploads(&self, key: &DraftKey) -> Result<()> {
        let mut blobs = self.0.uploads.lock().await;
        for (_, file) in list_uploads(&self.uploads_folder(key)).await? {
            fs::remove_file(&file).await?;
            blobs.remove(&file);
        }
        Ok(())
    }

    pub(super) async fn move_uploads(&self, from: &DraftKey, to: &DraftKey) -> Result<()> {
        let mut blobs = self.0.uploads.lock().await;
        let new_folder = self.uploads_folder(to);
        fs::create_dir_all(&new_folder).await?;
        for (name, file) in list_uploads(&self.uploads_folder(from)).await? {
            fs::rename(&file, new_folder.join(name.as_str())).await?;
            blobs.remove(&file);
        }
        Ok(())
    }

    /// Copies uploads back from draft branches, for a server whose disk is new.
    pub(super) async fn restore_uploads(&self) -> Result<()> {
        let refs = self.load_draft_refs("").await?;
        let mut restored = self.0.restored.lock().await;
        for (key, commit) in refs.live() {
            if !restored.insert(commit.clone()) {
                continue;
            }
            let branch_folder = key.attachments_folder();
            let files = load_files(self.git(), commit, &branch_folder).await?;
            let index = self.index();
            let folder = self.uploads_folder(&key);
            let _naming = self.0.uploads.lock().await;
            for (path, entry) in files {
                let name = path
                    .strip_prefix(&format!("{branch_folder}/"))
                    .and_then(FileName::parse);
                let Some(name) = name.filter(|_| !index.files.contains_key(&path)) else {
                    continue;
                };
                let file = folder.join(name.as_str());
                if !fs::try_exists(&file).await? {
                    fs::create_dir_all(&folder).await?;
                    write_object_to_file(self.git(), &entry.blob, &file).await?;
                }
            }
        }
        Ok(())
    }

    /// Deletes old uploads that no draft or page ever used.
    pub(super) async fn remove_unused_uploads(&self) -> Result<()> {
        let _writing = self.0.writing.lock().await;
        let refs = self.load_draft_refs("").await?;
        let live: HashSet<PathBuf> = refs
            .live()
            .iter()
            .map(|(key, _)| self.uploads_folder(key))
            .collect();
        let mut blobs = self.0.uploads.lock().await;
        for person in list_folders(&self.git().state_dir().join("uploads")).await? {
            for folder in list_folders(&person).await? {
                if live.contains(&folder) {
                    continue;
                }
                for (_, file) in list_uploads(&folder).await? {
                    let age = fs::metadata(&file).await?.modified()?.elapsed();
                    if age.is_ok_and(|age| age > UNUSED_FOR) {
                        fs::remove_file(&file).await?;
                        blobs.remove(&file);
                    }
                }
            }
        }
        Ok(())
    }

    fn uploads_folder(&self, key: &DraftKey) -> PathBuf {
        self.git().state_dir().join("uploads").join(key.name())
    }

    fn is_name_taken(&self, target: &DraftTarget, name: &str) -> bool {
        let committed = match target {
            DraftTarget::Page(path) => {
                let file = format!("{}/{name}", path.attachments_folder());
                self.index().is_taken(&file)
            }
            DraftTarget::New(_) => false,
        };
        // Another person's upload to the page would land at the same name.
        let people = std::fs::read_dir(self.git().state_dir().join("uploads"));
        committed
            || people.into_iter().flatten().flatten().any(|person| {
                let key = DraftKey {
                    person: person.file_name().to_string_lossy().into_owned(),
                    target: target.clone(),
                };
                self.uploads_folder(&key).join(name).exists()
            })
    }

    fn find_attachment_file(&self, person: &Person, path: &str) -> Option<PathBuf> {
        let to_upload = |target: DraftTarget, name: &str| {
            let key = DraftKey {
                person: person.slug.clone(),
                target,
            };
            let name = FileName::parse(name)?;
            Some(self.uploads_folder(&key).join(name.as_str()))
        };
        if let Some(draft) = path.strip_prefix("_drafts/") {
            let (id, name) = draft.split_once('/')?;
            return to_upload(DraftTarget::New(DraftId::parse(id)?), name);
        }
        let (folder, name) = match path.strip_prefix("_files/") {
            Some(name) => ("", name),
            None => path.split_once("/_files/")?,
        };
        let page = PagePath::parse(folder)?;
        // An exact match with a path Git listed, so it cannot lead elsewhere.
        if self.index().files.contains_key(path) {
            return Some(self.git().work_tree().join(path));
        }
        to_upload(DraftTarget::Page(page), name)
    }
}

async fn receive(body: Body, file: &Path) -> ApiResult<()> {
    let mut output = fs::File::create(file).await?;
    let mut size = 0;
    let mut chunks = body.into_data_stream();
    while let Some(chunk) = chunks.next().await {
        let chunk = chunk.map_err(|_| ApiError::bad_request("The upload was cut off."))?;
        size += chunk.len();
        // A browser reports a lost connection, not the reply, unless its whole
        // upload is read first.
        if size <= MAX_UPLOAD {
            output.write_all(&chunk).await?;
        }
    }
    if size > MAX_UPLOAD {
        return Err(ApiError::too_large("Files can be at most 20 MB."));
    }
    if size == 0 {
        return Err(ApiError::bad_request("The file is empty."));
    }
    output.flush().await?;
    Ok(())
}

async fn detect(file: &Path) -> std::io::Result<AttachmentType> {
    let mut start = Vec::new();
    let file = fs::File::open(file).await?;
    file.take(AttachmentType::SAMPLE)
        .read_to_end(&mut start)
        .await?;
    Ok(AttachmentType::detect(&start))
}

async fn list_uploads(folder: &Path) -> Result<Vec<(FileName, PathBuf)>> {
    let files = list_entries(folder).await?.into_iter();
    Ok(files
        .filter_map(|file| Some((FileName::parse(file.file_name()?.to_str()?)?, file)))
        .collect())
}

async fn list_folders(folder: &Path) -> Result<Vec<PathBuf>> {
    let mut entries = list_entries(folder).await?;
    entries.retain(|entry| entry.is_dir());
    Ok(entries)
}

/// Empty when the folder does not exist, which is so until its first upload.
async fn list_entries(folder: &Path) -> Result<Vec<PathBuf>> {
    let mut found = Vec::new();
    let mut entries = match fs::read_dir(folder).await {
        Ok(entries) => entries,
        Err(error) if error.kind() == std::io::ErrorKind::NotFound => return Ok(found),
        Err(error) => return Err(error.into()),
    };
    while let Some(entry) = entries.next_entry().await? {
        found.push(entry.path());
    }
    Ok(found)
}
