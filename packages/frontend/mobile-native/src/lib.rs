use std::fmt::Write;

use chrono::Utc;
use rand::distr::{Alphanumeric, SampleString};
use sha3::{Digest, Sha3_256};

mod error;
mod ffi_types;
mod payload_codec;
mod storage;
#[cfg(test)]
mod tests;

#[cfg(any(target_os = "android", target_os = "ios", test))]
#[cfg_attr(all(test, not(any(target_os = "android", target_os = "ios"))), allow(dead_code))]
pub(crate) mod cache;
pub(crate) use error::Result;
pub use error::UniffiError;
pub use ffi_types::{
  Blob, BlockInfo, CrawlResult, DocClock, DocRecord, DocUpdate, ListedBlob, MatchRange, SearchHit, SetBlob,
};
pub use storage::{DocStoragePool, new_doc_storage_pool};

uniffi::setup_scaffolding!("nota_mobile_native");

fn has_leading_zero_bits(hash: &[u8], bits: u32) -> bool {
  let mut remaining = bits;
  for &byte in hash {
    if remaining <= byte.leading_zeros() {
      return true;
    }
    if byte != 0 {
      return false;
    }
    remaining -= 8;
  }
  remaining == 0
}

#[uniffi::export]
pub fn hashcash_mint(resource: String, bits: u32) -> String {
  let bits = bits.clamp(1, 24);
  let nonce = Alphanumeric.sample_string(&mut rand::rng(), 16);
  let prefix = format!("1:{bits}:{}:{resource}::{nonce}:", Utc::now().format("%Y%m%d%H%M%S"));
  let mut hasher = Sha3_256::new();
  hasher.update(prefix.as_bytes());
  let mut response = prefix;
  let prefix_len = response.len();

  for counter in 0..(1_u64 << (bits + 3)) {
    response.truncate(prefix_len);
    let _ = write!(&mut response, "{counter}");
    let mut candidate = hasher.clone();
    candidate.update(&response.as_bytes()[prefix_len..]);
    if has_leading_zero_bits(&candidate.finalize(), bits) {
      return response;
    }
  }
  response
}
