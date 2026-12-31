use memory_indexer::{SearchHit, SnapshotData};
use napi_derive::napi;
use serde::Serialize;
use sqlx::Row;

// Increment this whenever there is a breaking change in the index format or how
// updates are applied
const NBSTORE_INDEXER_VERSION: u32 = 1;

use super::{
  error::{Error, Result},
  storage::SqliteDocStorage,
};

#[napi(object)]
#[derive(Debug, Serialize)]
pub struct NativeSearchHit {
  pub id: String,
  pub score: f64,
  pub terms: Vec<String>,
}

impl From<SearchHit> for NativeSearchHit {
  fn from(value: SearchHit) -> Self {
    Self {
      id: value.doc_id,
      score: value.score,
      terms: value.matched_terms.into_iter().map(|t| t.term).collect(),
    }
  }
}

#[napi(object)]
#[derive(Debug, Serialize)]
pub struct NativeMatch {
  pub start: u32,
  pub end: u32,
}

#[napi(object)]
pub struct NativeFtsDocument {
  pub index_name: String,
  pub doc_id: String,
  pub text: String,
  pub index: bool,
}

#[napi(object)]
pub struct NativeFtsDeleteTarget {
  pub index_name: String,
  pub doc_id: String,
}

impl From<(u32, u32)> for NativeMatch {
  fn from(value: (u32, u32)) -> Self {
    Self {
      start: value.0,
      end: value.1,
    }
  }
}

impl SqliteDocStorage {
  pub async fn init_index(&self) -> Result<()> {
    let snapshots = sqlx::query("SELECT index_name, data FROM idx_snapshots")
      .fetch_all(&self.pool)
      .await?;

    {
      let mut index = self.index.write().await;
      let config = bincode::config::standard();
      for row in snapshots {
        let index_name: String = row.get("index_name");
        let data: Vec<u8> = row.get("data");
        if let Ok(decompressed) = zstd::stream::decode_all(std::io::Cursor::new(&data))
          && let Ok((snapshot, _)) = bincode::serde::decode_from_slice::<SnapshotData, _>(&decompressed, config)
        {
          index.load_snapshot(&index_name, snapshot);
        }
      }
    }

    Ok(())
  }

  pub async fn flush_index(&self) -> Result<()> {
    // Serialize flushes and keep drained field names pending across failures or
    // cancellation. Edits made during SQL I/O remain dirty for the next flush.
    let mut pending = self.pending_indices.lock().await;
    let mut index = self.index.write().await;
    let (dirty, deleted) = index.take_dirty_and_deleted();
    pending.extend(deleted.into_keys());
    pending.extend(dirty.into_iter().map(|(name, _, _, _)| name));
    if pending.is_empty() {
      return Ok(());
    }

    let index = tokio::sync::RwLockWriteGuard::downgrade(index);
    let mut snapshots = Vec::with_capacity(pending.len());
    for name in pending.iter() {
      let compressed = if let Some(data) = index.get_snapshot_data(name) {
        let blob = bincode::serde::encode_to_vec(&data, bincode::config::standard())
          .map_err(|e| Error::Serialization(e.to_string()))?;
        Some(zstd::stream::encode_all(std::io::Cursor::new(blob), 4).map_err(|e| Error::Serialization(e.to_string()))?)
      } else {
        None
      };
      snapshots.push((name, compressed));
    }
    drop(index);

    let mut tx = self.pool.begin().await?;
    for (name, compressed) in snapshots {
      if let Some(data) = compressed {
        sqlx::query("INSERT OR REPLACE INTO idx_snapshots (index_name, data) VALUES (?, ?)")
          .bind(name)
          .bind(data)
          .execute(&mut *tx)
          .await?;
      } else {
        sqlx::query("DELETE FROM idx_snapshots WHERE index_name = ?")
          .bind(name)
          .execute(&mut *tx)
          .await?;
      }
    }
    tx.commit().await?;
    pending.clear();
    Ok(())
  }

  pub fn index_version() -> u32 {
    memory_indexer::InMemoryIndex::snapshot_version() + NBSTORE_INDEXER_VERSION
  }

  pub async fn fts_add(&self, index_name: &str, doc_id: &str, text: &str, index: bool) -> Result<()> {
    let mut idx = self.index.write().await;
    idx.add_doc(index_name, doc_id, text, index);
    Ok(())
  }

  pub async fn fts_add_many(&self, docs: Vec<NativeFtsDocument>) -> Result<()> {
    if docs.is_empty() {
      return Ok(());
    }
    let mut idx = self.index.write().await;
    for doc in docs {
      idx.add_doc(&doc.index_name, &doc.doc_id, &doc.text, doc.index);
    }
    Ok(())
  }

  pub async fn fts_replace_doc_blocks(
    &self,
    owner: &str,
    block_fields: Vec<String>,
    docs: Vec<NativeFtsDocument>,
  ) -> Result<()> {
    let encoded = serde_json::to_string(&[owner]).map_err(|e| Error::Serialization(e.to_string()))?;
    let prefix = format!("{owner}:");
    // JSON escaping changes tokenization. Only use indexed candidates when
    // the owner is a plain identifier, then verify both key and exact owner.
    let plain = owner.bytes().any(|b| b.is_ascii_alphanumeric())
      && owner
        .bytes()
        .all(|b| b.is_ascii_alphanumeric() || matches!(b, b'-' | b'_'));
    let query = if plain { owner } else { "*" };
    let mut idx = self.index.write().await;
    for hit in idx.search_hits("block:docId", query) {
      if hit.doc_id.starts_with(&prefix)
        && let Some(value) = idx.get_doc("block:docId", &hit.doc_id)
        && (value == owner || value == encoded)
      {
        for field in &block_fields {
          idx.remove_doc(field, &hit.doc_id);
        }
      }
    }
    // Include the preview in the same mutation. No await between removal and
    // replacement: searches and snapshot flushes see either complete version.
    for doc in docs {
      idx.add_doc(&doc.index_name, &doc.doc_id, &doc.text, doc.index);
    }
    Ok(())
  }

  pub async fn fts_delete(&self, index_name: &str, doc_id: &str) -> Result<()> {
    let mut idx = self.index.write().await;
    idx.remove_doc(index_name, doc_id);
    Ok(())
  }

  pub async fn fts_delete_many(&self, targets: Vec<NativeFtsDeleteTarget>) -> Result<()> {
    if targets.is_empty() {
      return Ok(());
    }
    let mut idx = self.index.write().await;
    for target in targets {
      idx.remove_doc(&target.index_name, &target.doc_id);
    }
    Ok(())
  }

  pub async fn fts_get(&self, index_name: &str, doc_id: &str) -> Result<Option<String>> {
    let idx = self.index.read().await;
    Ok(idx.get_doc(index_name, doc_id))
  }

  pub async fn fts_search(&self, index_name: &str, query: &str) -> Result<Vec<NativeSearchHit>> {
    let idx = self.index.read().await;
    Ok(idx.search_hits(index_name, query).into_iter().map(Into::into).collect())
  }

  pub async fn fts_get_matches(&self, index_name: &str, doc_id: &str, query: &str) -> Result<Vec<NativeMatch>> {
    let idx = self.index.read().await;
    Ok(
      idx
        .get_matches(index_name, doc_id, query)
        .into_iter()
        .map(Into::into)
        .collect(),
    )
  }

  pub async fn fts_get_matches_for_terms(
    &self,
    index_name: &str,
    doc_id: &str,
    terms: Vec<String>,
  ) -> Result<Vec<NativeMatch>> {
    let idx = self.index.read().await;
    Ok(
      idx
        .get_matches_for_terms(index_name, doc_id, &terms)
        .into_iter()
        .map(Into::into)
        .collect(),
    )
  }
}

#[cfg(test)]
mod tests {
  use super::*;

  #[tokio::test]
  async fn replacement_is_visible_as_one_version_and_keeps_other_owners() {
    let storage = SqliteDocStorage::new(":memory:".into());
    storage.connect().await.unwrap();
    for owner in ["Plan", "plan", "Plan:sub", "[\"Plan\"]", "\nabc", "abc"] {
      let key = format!("{owner}:previous");
      let value = serde_json::to_string(&[owner]).unwrap();
      storage.fts_add("block:docId", &key, &value, true).await.unwrap();
      storage.fts_add("block:content", &key, "visible", true).await.unwrap();
    }
    let fields = vec!["block:docId".to_string(), "block:content".to_string()];
    let replace = async {
      for i in 0..16 {
        let key = format!("Plan:{i}");
        let docs = [("block:docId", "Plan"), ("block:content", "visible")]
          .into_iter()
          .map(|(field, text)| NativeFtsDocument {
            index_name: field.into(),
            doc_id: key.clone(),
            text: text.into(),
            index: true,
          })
          .collect();
        storage
          .fts_replace_doc_blocks("Plan", fields.clone(), docs)
          .await
          .unwrap();
        tokio::task::yield_now().await;
      }
    };
    let read = async {
      for _ in 0..16 {
        assert_eq!(storage.fts_search("block:content", "visible").await.unwrap().len(), 6);
        tokio::task::yield_now().await;
      }
    };
    tokio::join!(replace, read);
    storage.fts_replace_doc_blocks("\nabc", fields, vec![]).await.unwrap();
    for owner in ["plan", "Plan:sub", "[\"Plan\"]", "abc"] {
      assert!(
        storage
          .fts_get("block:content", &format!("{owner}:previous"))
          .await
          .unwrap()
          .is_some()
      );
    }
    assert!(
      storage
        .fts_get("block:content", "\nabc:previous")
        .await
        .unwrap()
        .is_none()
    );
    assert!(storage.fts_get("block:content", "Plan:15").await.unwrap().is_some());
  }

  #[tokio::test]
  async fn fts_flush_rolls_back_and_retries_empty_and_dirty_fields_together() {
    let dir = tempfile::tempdir().unwrap();
    let path = dir.path().join("search.db").to_str().unwrap().to_string();
    let storage = SqliteDocStorage::new(path.clone());
    storage.connect().await.unwrap();
    storage.fts_add("block:content", "b", "obsolete", true).await.unwrap();
    storage.fts_add("doc:title", "d", "old", true).await.unwrap();
    storage.flush_index().await.unwrap();
    storage.fts_delete("block:content", "b").await.unwrap();
    storage.fts_add("doc:title", "d", "updated", true).await.unwrap();
    sqlx::query("CREATE TRIGGER fail_flush BEFORE INSERT ON idx_snapshots BEGIN SELECT RAISE(ABORT, 'full'); END")
      .execute(&storage.pool)
      .await
      .unwrap();
    assert!(storage.flush_index().await.is_err());
    let before = SqliteDocStorage::new(path.clone());
    before.connect().await.unwrap();
    assert_eq!(before.fts_search("block:content", "obsolete").await.unwrap().len(), 1);
    assert_eq!(before.fts_get("doc:title", "d").await.unwrap().as_deref(), Some("old"));
    before.close().await;
    sqlx::query("DROP TRIGGER fail_flush")
      .execute(&storage.pool)
      .await
      .unwrap();
    storage.flush_index().await.unwrap();
    storage.close().await;

    let reopened = SqliteDocStorage::new(path);
    reopened.connect().await.unwrap();
    assert!(
      reopened
        .fts_search("block:content", "obsolete")
        .await
        .unwrap()
        .is_empty()
    );
    assert_eq!(
      reopened.fts_get("doc:title", "d").await.unwrap().as_deref(),
      Some("updated")
    );
    reopened.close().await;
  }

  #[tokio::test]
  async fn fts_batch_add_and_delete() {
    let storage = SqliteDocStorage::new(":memory:".to_string());
    storage.connect().await.unwrap();

    storage
      .fts_add_many(vec![
        NativeFtsDocument {
          index_name: "block:content".to_string(),
          doc_id: "b1".to_string(),
          text: "alpha performance".to_string(),
          index: true,
        },
        NativeFtsDocument {
          index_name: "block:content".to_string(),
          doc_id: "b2".to_string(),
          text: "beta performance".to_string(),
          index: true,
        },
      ])
      .await
      .unwrap();

    let hits = storage.fts_search("block:content", "performance").await.unwrap();
    assert_eq!(hits.len(), 2);

    storage
      .fts_delete_many(vec![NativeFtsDeleteTarget {
        index_name: "block:content".to_string(),
        doc_id: "b1".to_string(),
      }])
      .await
      .unwrap();

    let hits = storage.fts_search("block:content", "performance").await.unwrap();
    assert_eq!(hits.len(), 1);
    assert_eq!(hits[0].id, "b2");
  }
}
