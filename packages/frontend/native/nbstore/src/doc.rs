use std::ops::Deref;

use chrono::{DateTime, NaiveDateTime};
use sqlx::{QueryBuilder, Row, SqliteConnection};

use super::{
  DocClock, DocRecord, DocSnapshotAndUpdates, DocUpdate,
  error::{Error, Result},
  storage::SqliteDocStorage,
};

struct Meta {
  space_id: String,
}

impl SqliteDocStorage {
  pub async fn set_space_id(&self, space_id: String) -> Result<()> {
    // ensure only one record exists in table
    let result = sqlx::query_as!(Meta, "SELECT * FROM meta;")
      .fetch_optional(&self.pool)
      .await?;

    match result {
      Some(meta) => {
        if meta.space_id != space_id {
          sqlx::query("UPDATE meta SET space_id = $1;")
            .bind(&space_id)
            .execute(&self.pool)
            .await?;

          sqlx::query("UPDATE updates SET doc_id = $1 WHERE doc_id = $2;")
            .bind(&space_id)
            .bind(&meta.space_id)
            .execute(&self.pool)
            .await?;

          sqlx::query("UPDATE snapshots SET doc_id = $1 WHERE doc_id = $2;")
            .bind(&space_id)
            .bind(&meta.space_id)
            .execute(&self.pool)
            .await?;

          sqlx::query("UPDATE doc_history SET doc_id = $1 WHERE doc_id = $2;")
            .bind(&space_id)
            .bind(&meta.space_id)
            .execute(&self.pool)
            .await?;

          sqlx::query("UPDATE clocks SET doc_id = $1 WHERE doc_id = $2;")
            .bind(&space_id)
            .bind(&meta.space_id)
            .execute(&self.pool)
            .await?;
          sqlx::query("UPDATE indexer_sync SET doc_id = $1 WHERE doc_id = $2;")
            .bind(&space_id)
            .bind(&meta.space_id)
            .execute(&self.pool)
            .await?;

          sqlx::query("UPDATE peer_clocks SET doc_id = $1 WHERE doc_id = $2;")
            .bind(&space_id)
            .bind(&meta.space_id)
            .execute(&self.pool)
            .await?;
        }
      }
      None => {
        sqlx::query("INSERT INTO meta (space_id) VALUES ($1);")
          .bind(&space_id)
          .execute(&self.pool)
          .await?;
      }
    }

    Ok(())
  }

  pub async fn push_update<Update: AsRef<[u8]>>(&self, doc_id: String, update: Update) -> Result<NaiveDateTime> {
    self.store_update(doc_id, update.as_ref(), None).await
  }

  pub async fn push_update_for_rollback<Update: AsRef<[u8]>>(
    &self,
    doc_id: String,
    update: Update,
    expected_timestamp: NaiveDateTime,
  ) -> Result<NaiveDateTime> {
    self
      .store_update(doc_id, update.as_ref(), Some(expected_timestamp))
      .await
  }

  async fn store_update(
    &self,
    doc_id: String,
    update: &[u8],
    expected_timestamp: Option<NaiveDateTime>,
  ) -> Result<NaiveDateTime> {
    let mut tx = self.pool.begin().await?;
    // Acquire SQLite's writer lock before reading the clock, including across
    // windows.
    sqlx::query("UPDATE clocks SET timestamp = timestamp WHERE doc_id = ?")
      .bind(&doc_id)
      .execute(&mut *tx)
      .await?;
    let clock = sqlx::query("SELECT timestamp FROM clocks WHERE doc_id = ?")
      .bind(&doc_id)
      .fetch_optional(&mut *tx)
      .await?
      .map(|row| row.get::<NaiveDateTime, _>("timestamp"));
    if expected_timestamp.is_some() && expected_timestamp != clock {
      return Err(Error::Serialization(
        "The page changed. Refresh its history before restoring.".to_string(),
      ));
    }
    let now = DateTime::from_timestamp_millis(chrono::Utc::now().timestamp_millis())
      .unwrap()
      .naive_utc();
    let timestamp = clock.map_or(now, |previous| now.max(previous + chrono::Duration::milliseconds(1)));

    sqlx::query(r#"INSERT INTO updates (doc_id, data, created_at) VALUES ($1, $2, $3);"#)
      .bind(&doc_id)
      .bind(update)
      .bind(timestamp)
      .execute(&mut *tx)
      .await?;

    sqlx::query(
      r#"
    INSERT INTO clocks (doc_id, timestamp) VALUES ($1, $2)
    ON CONFLICT(doc_id)
    DO UPDATE SET timestamp=$2;"#,
    )
    .bind(&doc_id)
    .bind(timestamp)
    .execute(&mut *tx)
    .await?;

    if update != [0, 0] {
      super::history::capture_history(&mut tx, &doc_id, timestamp, expected_timestamp.is_some()).await?;
    }

    tx.commit().await?;

    Ok(timestamp)
  }

  pub async fn get_doc_snapshot(&self, doc_id: String) -> Result<Option<DocRecord>> {
    Self::read_snapshot(&mut *self.pool.acquire().await?, &doc_id).await
  }

  async fn read_snapshot(conn: &mut SqliteConnection, doc_id: &str) -> Result<Option<DocRecord>> {
    let result = sqlx::query_as!(
      DocRecord,
      "SELECT doc_id, data as bin, updated_at as timestamp FROM snapshots WHERE doc_id = ?",
      doc_id
    )
    .fetch_optional(conn)
    .await?;

    Ok(result)
  }

  pub async fn set_doc_snapshot(&self, snapshot: DocRecord) -> Result<bool> {
    let result = sqlx::query(
      r#"
    INSERT INTO snapshots (doc_id, data, updated_at)
    VALUES ($1, $2, $3)
    ON CONFLICT(doc_id)
    DO UPDATE SET data=$2, updated_at=$3
    WHERE updated_at <= $3;"#,
    )
    .bind(snapshot.doc_id)
    .bind(snapshot.bin.deref())
    .bind(snapshot.timestamp)
    .execute(&self.pool)
    .await?;

    Ok(result.rows_affected() == 1)
  }

  pub async fn get_doc_updates(&self, doc_id: String) -> Result<Vec<DocUpdate>> {
    Self::read_updates(&mut *self.pool.acquire().await?, &doc_id).await
  }

  async fn read_updates(conn: &mut SqliteConnection, doc_id: &str) -> Result<Vec<DocUpdate>> {
    let result = sqlx::query_as!(
      DocUpdate,
      "SELECT doc_id, created_at as timestamp, data as bin FROM updates WHERE doc_id = ? ORDER BY created_at",
      doc_id
    )
    .fetch_all(conn)
    .await?;

    Ok(result)
  }

  pub async fn get_doc_snapshot_and_updates(&self, doc_id: String) -> Result<DocSnapshotAndUpdates> {
    let mut tx = self.pool.begin().await?;
    let snapshot = Self::read_snapshot(&mut tx, &doc_id).await?;
    let updates = Self::read_updates(&mut tx, &doc_id).await?;
    tx.commit().await?;
    Ok(DocSnapshotAndUpdates { snapshot, updates })
  }

  pub async fn compact_doc(&self, merged: DocRecord, observed: DocSnapshotAndUpdates) -> Result<bool> {
    let doc_id = &merged.doc_id;
    if observed.updates.last().map(|u| u.timestamp) != Some(merged.timestamp)
      || observed
        .updates
        .iter()
        .any(|u| &u.doc_id != doc_id || u.timestamp > merged.timestamp)
    {
      return Ok(false);
    }

    // The merge ran outside SQLite. A delete followed by a new page can reuse
    // a millisecond clock, so compare the input bytes as well as timestamps.
    let mut tx = self.pool.begin().await?;
    let written = if let Some(previous) = observed.snapshot {
      if &previous.doc_id != doc_id || previous.timestamp > merged.timestamp {
        return Ok(false);
      }
      sqlx::query("UPDATE snapshots SET data = ?, updated_at = ? WHERE doc_id = ? AND updated_at = ? AND data = ?")
        .bind(merged.bin.deref())
        .bind(merged.timestamp)
        .bind(doc_id)
        .bind(previous.timestamp)
        .bind(previous.bin.deref())
        .execute(&mut *tx)
        .await?
    } else {
      sqlx::query("INSERT INTO snapshots (doc_id, data, updated_at) VALUES (?, ?, ?) ON CONFLICT(doc_id) DO NOTHING")
        .bind(doc_id)
        .bind(merged.bin.deref())
        .bind(merged.timestamp)
        .execute(&mut *tx)
        .await?
    };
    if written.rows_affected() != 1 {
      return Ok(false);
    }

    // Keep each statement below SQLite's legacy 999-variable limit. A missing
    // input rolls back the entire merge, including earlier chunks.
    for chunk in observed.updates.chunks(400) {
      let mut query = QueryBuilder::new("DELETE FROM updates WHERE doc_id = ");
      query.push_bind(doc_id).push(" AND (created_at, data) IN (");
      query.push_values(chunk, |mut row, update| {
        row.push_bind(update.timestamp).push_bind(update.bin.deref());
      });
      query.push(")");
      if query.build().execute(&mut *tx).await?.rows_affected() != chunk.len() as u64 {
        return Ok(false);
      }
    }
    tx.commit().await?;
    Ok(true)
  }

  pub async fn mark_updates_merged(&self, doc_id: String, updates: Vec<NaiveDateTime>) -> Result<u32> {
    let mut qb = QueryBuilder::new("DELETE FROM updates");

    qb.push(" WHERE doc_id = ");
    qb.push_bind(doc_id);
    qb.push(" AND created_at IN (");
    let mut separated = qb.separated(", ");
    updates.iter().for_each(|update| {
      separated.push_bind(update);
    });
    qb.push(");");

    let query = qb.build();

    let result = query.execute(&self.pool).await?;

    Ok(result.rows_affected() as u32)
  }

  pub async fn delete_doc(&self, doc_id: String) -> Result<()> {
    let mut tx = self.pool.begin().await?;

    sqlx::query("DELETE FROM updates WHERE doc_id = ?;")
      .bind(&doc_id)
      .execute(&mut *tx)
      .await?;

    sqlx::query("DELETE FROM snapshots WHERE doc_id = ?;")
      .bind(&doc_id)
      .execute(&mut *tx)
      .await?;

    sqlx::query("DELETE FROM clocks WHERE doc_id = ?;")
      .bind(&doc_id)
      .execute(&mut *tx)
      .await?;

    sqlx::query("DELETE FROM doc_history WHERE doc_id = ?;")
      .bind(&doc_id)
      .execute(&mut *tx)
      .await?;

    sqlx::query("DELETE FROM indexer_sync WHERE doc_id = ?;")
      .bind(&doc_id)
      .execute(&mut *tx)
      .await?;

    tx.commit().await?;

    Ok(())
  }

  pub async fn get_doc_clocks(&self, after: Option<NaiveDateTime>) -> Result<Vec<DocClock>> {
    let query = if let Some(after) = after {
      sqlx::query("SELECT doc_id, timestamp FROM clocks WHERE timestamp > $1").bind(after)
    } else {
      sqlx::query("SELECT doc_id, timestamp FROM clocks")
    };

    let clocks = query.fetch_all(&self.pool).await?;

    Ok(
      clocks
        .iter()
        .map(|row| DocClock {
          doc_id: row.get("doc_id"),
          timestamp: row.get("timestamp"),
        })
        .collect(),
    )
  }

  pub async fn get_doc_clock(&self, doc_id: String) -> Result<Option<DocClock>> {
    let result = sqlx::query_as!(
      DocClock,
      "SELECT doc_id, timestamp FROM clocks WHERE doc_id = ?",
      doc_id
    )
    .fetch_optional(&self.pool)
    .await?;

    Ok(result)
  }
}

#[cfg(test)]
mod tests {
  use chrono::{DateTime, Utc};

  use super::*;
  use crate::Data;

  async fn get_storage() -> SqliteDocStorage {
    let storage = SqliteDocStorage::new(":memory:".to_string());
    storage.connect().await.unwrap();

    storage
  }

  #[tokio::test]
  async fn set_space_id() {
    let storage = get_storage().await;

    storage.set_space_id("test".to_string()).await.unwrap();

    let result = sqlx::query!("SELECT space_id FROM meta;")
      .fetch_one(&storage.pool)
      .await
      .unwrap();

    assert_eq!(result.space_id, "test");

    storage.set_space_id("test2".to_string()).await.unwrap();

    let result = sqlx::query!("SELECT space_id FROM meta;")
      .fetch_one(&storage.pool)
      .await
      .unwrap();

    assert_eq!(result.space_id, "test2");
  }

  #[tokio::test]
  async fn set_space_id_with_existing_doc() {
    let storage = get_storage().await;

    storage.set_space_id("test".to_string()).await.unwrap();
    storage.push_update("test".to_string(), vec![0, 0]).await.unwrap();
    storage
      .set_doc_snapshot(DocRecord {
        doc_id: "test".to_string(),
        bin: Into::<Data>::into(vec![0, 0]),
        timestamp: Utc::now().naive_utc(),
      })
      .await
      .unwrap();

    storage
      .set_peer_pulled_remote_clock("remote".to_string(), "test".to_string(), Utc::now().naive_utc())
      .await
      .unwrap();

    storage.set_space_id("new_id".to_string()).await.unwrap();

    let result = sqlx::query!("SELECT space_id FROM meta;")
      .fetch_one(&storage.pool)
      .await
      .unwrap();

    assert_eq!(result.space_id, "new_id");

    let clocks = storage.get_doc_clocks(None).await.unwrap();

    assert_eq!(clocks[0].doc_id, "new_id");

    let clocks = storage
      .get_peer_pulled_remote_clock("remote".to_string(), "new_id".to_string())
      .await
      .unwrap()
      .unwrap();

    assert_eq!(clocks.doc_id, "new_id");

    let updates = storage.get_doc_updates("new_id".to_string()).await.unwrap();

    assert_eq!(updates.len(), 1);

    let snapshot = storage.get_doc_snapshot("new_id".to_string()).await.unwrap();

    assert!(snapshot.is_some());
  }

  #[tokio::test]
  async fn push_updates() {
    let storage = get_storage().await;

    let updates = vec![vec![0, 0], vec![0, 1], vec![1, 0], vec![1, 1]];

    for update in updates.iter() {
      storage.push_update("test".to_string(), update).await.unwrap();
    }

    let result = storage.get_doc_updates("test".to_string()).await.unwrap();

    assert_eq!(result.len(), 4);
    assert_eq!(result.iter().map(|u| u.bin.to_vec()).collect::<Vec<_>>(), updates);
  }

  #[tokio::test]
  async fn get_doc_snapshot() {
    let storage = get_storage().await;

    let none = storage.get_doc_snapshot("test".to_string()).await.unwrap();

    assert!(none.is_none());

    let snapshot = DocRecord {
      doc_id: "test".to_string(),
      bin: Into::<Data>::into(vec![0, 0]),
      timestamp: Utc::now().naive_utc(),
    };

    storage.set_doc_snapshot(snapshot).await.unwrap();

    let result = storage.get_doc_snapshot("test".to_string()).await.unwrap();

    assert!(result.is_some());
    assert_eq!(result.unwrap().bin.to_vec(), vec![0, 0]);
  }

  #[tokio::test]
  async fn set_doc_snapshot() {
    let storage = get_storage().await;

    let snapshot = DocRecord {
      doc_id: "test".to_string(),
      bin: Into::<Data>::into(vec![0, 0]),
      timestamp: Utc::now().naive_utc(),
    };

    storage.set_doc_snapshot(snapshot).await.unwrap();

    let result = storage.get_doc_snapshot("test".to_string()).await.unwrap();

    assert!(result.is_some());
    assert_eq!(result.unwrap().bin.to_vec(), vec![0, 0]);

    let snapshot = DocRecord {
      doc_id: "test".to_string(),
      bin: Into::<Data>::into(vec![0, 1]),
      timestamp: DateTime::from_timestamp_millis(Utc::now().timestamp_millis() - 1000)
        .unwrap()
        .naive_utc(),
    };

    // can't update because it's tempstamp is older
    storage.set_doc_snapshot(snapshot).await.unwrap();

    let result = storage.get_doc_snapshot("test".to_string()).await.unwrap();

    assert!(result.is_some());
    assert_eq!(result.unwrap().bin.to_vec(), vec![0, 0]);
  }

  #[tokio::test]
  async fn get_doc_clocks() {
    let storage = get_storage().await;

    let clocks = storage.get_doc_clocks(None).await.unwrap();

    assert_eq!(clocks.len(), 0);

    for i in 1..5u32 {
      storage.push_update(format!("test_{i}"), vec![0, 0]).await.unwrap();
    }

    let clocks = storage.get_doc_clocks(None).await.unwrap();

    assert_eq!(clocks.len(), 4);
    assert_eq!(
      clocks.iter().map(|c| c.doc_id.as_str()).collect::<Vec<_>>(),
      vec!["test_1", "test_2", "test_3", "test_4"]
    );

    let clocks = storage.get_doc_clocks(Some(Utc::now().naive_utc())).await.unwrap();

    assert_eq!(clocks.len(), 0);

    let clock = storage.get_doc_clock("test_1".to_string()).await.unwrap();

    assert!(clock.is_some());
    assert_eq!(clock.unwrap().doc_id, "test_1");
  }

  #[tokio::test]
  async fn mark_updates_merged() {
    let storage = get_storage().await;

    let updates = [vec![0, 0], vec![0, 1], vec![1, 0], vec![1, 1]];

    for update in updates.iter() {
      storage.push_update("test".to_string(), update).await.unwrap();
    }

    let updates = storage.get_doc_updates("test".to_string()).await.unwrap();

    let result = storage
      .mark_updates_merged(
        "test".to_string(),
        updates.iter().skip(1).map(|u| u.timestamp).collect::<Vec<_>>(),
      )
      .await
      .unwrap();

    assert_eq!(result, 3);

    let updates = storage.get_doc_updates("test".to_string()).await.unwrap();

    assert_eq!(updates.len(), 1);
  }

  #[tokio::test]
  async fn compact_doc_keeps_appends_and_rejects_deleted_or_replaced_inputs() {
    let storage = get_storage().await;
    let read = || storage.get_doc_snapshot_and_updates("page".into());
    let merged = |timestamp| DocRecord {
      doc_id: "page".into(),
      bin: vec![0, 0].into(),
      timestamp,
    };
    let first = storage.push_update("page".into(), [0, 0]).await.unwrap();
    let inputs = read().await.unwrap();
    let stale = read().await.unwrap();
    let second = storage.push_update("page".into(), [0, 0]).await.unwrap();
    assert!(storage.compact_doc(merged(first), inputs).await.unwrap());
    assert!(!storage.compact_doc(merged(first), stale).await.unwrap());
    let inputs = read().await.unwrap();
    assert_eq!(inputs.snapshot.as_ref().unwrap().timestamp, first);
    assert_eq!(inputs.updates.len(), 1);
    assert_eq!(inputs.updates[0].timestamp, second);
    assert!(storage.compact_doc(merged(second), inputs).await.unwrap());
    assert!(read().await.unwrap().updates.is_empty());

    storage.delete_doc("page".into()).await.unwrap();
    let ts = storage.push_update("page".into(), [0, 0]).await.unwrap();
    let inputs = read().await.unwrap();
    storage.delete_doc("page".into()).await.unwrap();
    assert!(!storage.compact_doc(merged(ts), inputs).await.unwrap());
    assert!(read().await.unwrap().snapshot.is_none());
  }

  #[tokio::test]
  async fn compact_doc_rolls_back_prior_chunks_when_the_last_input_changed() {
    let storage = get_storage().await;
    for _ in 0..401 {
      storage.push_update("page".into(), [0, 0]).await.unwrap();
    }
    let mut inputs = storage.get_doc_snapshot_and_updates("page".into()).await.unwrap();
    inputs.updates[400].bin = vec![1, 2].into();
    let merged = DocRecord {
      doc_id: "page".into(),
      bin: vec![0, 0].into(),
      timestamp: inputs.updates[400].timestamp,
    };
    assert!(!storage.compact_doc(merged, inputs).await.unwrap());
    let current = storage.get_doc_snapshot_and_updates("page".into()).await.unwrap();
    assert!(current.snapshot.is_none());
    assert_eq!(current.updates.len(), 401);
  }

  #[tokio::test]
  async fn get_doc_snapshot_and_updates_returns_both_in_one_call() {
    let storage = get_storage().await;

    let empty = storage
      .get_doc_snapshot_and_updates("missing".to_string())
      .await
      .unwrap();
    assert!(empty.snapshot.is_none());
    assert!(empty.updates.is_empty());

    storage
      .set_doc_snapshot(DocRecord {
        doc_id: "doc1".to_string(),
        bin: Into::<Data>::into(vec![1, 2, 3]),
        timestamp: Utc::now().naive_utc(),
      })
      .await
      .unwrap();
    storage.push_update("doc1".to_string(), vec![4, 5]).await.unwrap();
    storage.push_update("doc1".to_string(), vec![6, 7]).await.unwrap();

    let combined = storage.get_doc_snapshot_and_updates("doc1".to_string()).await.unwrap();
    assert_eq!(combined.snapshot.unwrap().bin.to_vec(), vec![1, 2, 3]);
    assert_eq!(combined.updates.len(), 2);
    assert_eq!(combined.updates[0].bin.to_vec(), vec![4, 5]);
    assert_eq!(combined.updates[1].bin.to_vec(), vec![6, 7]);
  }
}
