//! The typed r-gen chain client.
//!
//! It reuses `rcash-sdk`/`rcash-chain` for signing, deploy encoding, node HTTP, finality
//! polling and `RhoValue` decoding. A reader has no key; a signer owns one and can submit
//! deploys. The key never leaves this process.

use std::collections::BTreeMap;
use std::sync::Mutex;

use rcash_chain::node::pool::{DiscoveryMode, PoolOptions};
use rcash_chain::node::{DeployStatus, NodeClient};
use rcash_chain::rho_expr::RhoValue;
use rcash_chain::{ChainError, ChainIdentity, KeyPair, SigningPolicy};
use rcash_sdk::Client as RcashClient;

use rgen_core::{ComponentKey, Manifest, RegistryUri};

use crate::error::{Result, SdkError};
use crate::models;
use crate::wire::{self, DeployReceipt, Read};

/// A component resolved through the Root.
#[derive(Clone, Debug, PartialEq, Eq)]
pub struct ResolvedComponent {
    pub uri: RegistryUri,
    pub version: i64,
}

/// A successful write and its receipt.
#[derive(Clone, Debug, PartialEq)]
pub struct Write<T> {
    pub value: T,
    pub receipt: DeployReceipt,
}

/// A write that reached a finalized block. The contract may still have refused it.
#[derive(Clone, Debug, PartialEq)]
pub enum WriteOutcome<T> {
    Accepted(Write<T>),
    Refused {
        reason: String,
        code: crate::error::RefusalCode,
        receipt: DeployReceipt,
    },
}

/// The r-gen client.
pub struct Client {
    inner: RcashClient,
    manifest: Manifest,
    shard: String,
    phlo_limit: i64,
    phlo_price: i64,
    cache: Mutex<BTreeMap<ComponentKey, ResolvedComponent>>,
}

impl Client {
    pub const DEFAULT_PHLO_LIMIT: i64 = 8_000_000;
    pub const DEFAULT_PHLO_PRICE: i64 = 1;
    pub const DEFAULT_SHARD: &'static str = "/root";

    pub fn reader(node: &str, manifest: Manifest) -> Result<Self> {
        Self::build(
            node,
            manifest,
            None,
            Self::DEFAULT_SHARD,
            Self::DEFAULT_PHLO_LIMIT,
            Self::DEFAULT_PHLO_PRICE,
        )
    }

    pub fn new(node: &str, manifest: Manifest, key: KeyPair) -> Result<Self> {
        Self::build(
            node,
            manifest,
            Some(key),
            Self::DEFAULT_SHARD,
            Self::DEFAULT_PHLO_LIMIT,
            Self::DEFAULT_PHLO_PRICE,
        )
    }

    pub fn with_node(
        node: NodeClient,
        manifest: Manifest,
        key: Option<KeyPair>,
        shard: &str,
        phlo_limit: i64,
        phlo_price: i64,
    ) -> Result<Self> {
        let inner = RcashClient::with_node(node, key)
            .with_shard(shard)
            .with_phlo(phlo_limit, phlo_price);
        Ok(Self {
            inner,
            manifest,
            shard: shard.to_string(),
            phlo_limit,
            phlo_price,
            cache: Mutex::new(BTreeMap::new()),
        })
    }

    fn build(
        node: &str,
        manifest: Manifest,
        key: Option<KeyPair>,
        shard: &str,
        phlo_limit: i64,
        phlo_price: i64,
    ) -> Result<Self> {
        let node_client = node_client(node, shard)?;
        Self::with_node(node_client, manifest, key, shard, phlo_limit, phlo_price)
    }

    pub fn with_network(mut self, shard: &str, phlo_limit: i64, phlo_price: i64) -> Self {
        self.set_network(shard, phlo_limit, phlo_price);
        self
    }

    pub fn set_network(&mut self, shard: &str, phlo_limit: i64, phlo_price: i64) {
        self.inner
            .set_network(shard.to_string(), phlo_limit, phlo_price);
        self.shard = shard.to_string();
        self.phlo_limit = phlo_limit;
        self.phlo_price = phlo_price;
    }

    /// Bind writes to a trusted identity. A shard change invalidates this pin.
    pub fn set_chain_identity(&mut self, identity: ChainIdentity) -> Result<()> {
        if identity.shard_id != self.shard || identity.network_id.is_none() {
            return Err(SdkError::Validation(
                "chain identity requires the selected shard and a network id".into(),
            ));
        }
        self.inner.set_network_identity(identity);
        Ok(())
    }

    pub fn chain_identity(&self) -> Option<&ChainIdentity> {
        self.inner.signing_policy().identity()
    }

    pub fn clear_chain_identity(&mut self) {
        self.inner
            .set_signing_policy(SigningPolicy::DomainV1 { expected: None });
    }

    fn require_identity(&self) -> Result<&ChainIdentity> {
        self.chain_identity().ok_or_else(|| {
            SdkError::Validation("writes require an explicit network, shard and genesis pin".into())
        })
    }

    pub fn key(&self) -> Option<&KeyPair> {
        self.inner.key()
    }

    pub fn manifest(&self) -> &Manifest {
        &self.manifest
    }

    pub fn shard(&self) -> &str {
        &self.shard
    }

    pub fn phlo(&self) -> (i64, i64) {
        (self.phlo_limit, self.phlo_price)
    }

    pub fn node(&self) -> &NodeClient {
        self.inner.node()
    }

    pub fn has_key(&self) -> bool {
        self.inner.key().is_some()
    }

    pub fn address(&self) -> Result<String> {
        Ok(self.inner.address()?)
    }

    pub async fn height(&self) -> Result<i64> {
        Ok(self.inner.height().await?)
    }

    pub async fn status(&self) -> Result<serde_json::Value> {
        Ok(self.inner.node().status().await?)
    }

    /// The node's view of a deploy. Used to reconcile a journal entry.
    pub async fn deploy_status(&self, deploy_id: &str) -> Result<DeployStatus> {
        Ok(self.inner.node().deploy_status(deploy_id).await?)
    }

    /// Reconcile only against verified, finalized inclusion on the pinned chain.
    ///
    /// A deploy that a finalized merge rejected is final and failed: its effect did not
    /// happen and the same signed bytes can never be included. Any other failed check
    /// leaves the outcome unsettled and says why in `reason`.
    pub async fn reconciled_deploy_status(&self, deploy_id: &str) -> Result<serde_json::Value> {
        let status = self.deploy_status(deploy_id).await?;
        let mut inclusion = None;
        let mut rejected = false;
        let mut reason = None;
        if let Some(identity) = self.chain_identity().filter(|_| status.is_processed()) {
            let policy = rcash_chain::poll::PollPolicy::default();
            match self
                .node()
                .verify_inclusion(deploy_id, &status, Some(identity), policy)
                .await
            {
                Ok(verified) => inclusion = Some(verified),
                Err(error @ ChainError::MergeRejected { .. }) => {
                    match self.rejection_is_final(deploy_id, &status, identity).await {
                        Ok(true) => {
                            rejected = true;
                            reason = Some(format!("a merge rejected it: {error}"));
                        }
                        Ok(false) => {
                            reason = Some(format!("not final yet: {error}"));
                        }
                        Err(check) => reason = Some(check.to_string()),
                    }
                }
                Err(error) => reason = Some(error.to_string()),
            }
        }
        let success = status.is_success() && inclusion.as_ref().is_some_and(|i| !i.errored);
        let finalized = success || rejected || inclusion.as_ref().is_some_and(|i| i.errored);
        let rejecting = status.block().filter(|_| rejected);
        Ok(serde_json::json!({
            "deployId": deploy_id,
            "status": status.status_text(),
            "blockNumber": inclusion.as_ref().map(|i| i.block_number)
                .or(rejecting.map(|b| b.block_number)),
            "blockHash": inclusion.as_ref().map(|i| i.block_hash.as_str())
                .or(rejecting.map(|b| b.block_hash.as_str())),
            "processed": status.is_processed(),
            "finalized": finalized,
            "success": success,
            "rejected": rejected,
            "reason": reason,
        }))
    }

    /// `verify_inclusion` reports a merge rejection before it checks finality, and a block
    /// that is not final can still be dropped. Check finality, then the pinned identity, on
    /// the node the write was bound to.
    async fn rejection_is_final(
        &self,
        deploy_id: &str,
        status: &DeployStatus,
        identity: &ChainIdentity,
    ) -> Result<bool> {
        let Some(block) = status.block() else {
            return Ok(false);
        };
        let base = self.node().write_base_for(deploy_id);
        if !self
            .node()
            .is_finalized_on(&base, &block.block_hash)
            .await?
        {
            return Ok(false);
        }
        self.node()
            .verify_identity_on(&base, identity, None)
            .await?;
        Ok(true)
    }

    /// Native REV balance for an address. Free read; the reply is a bare integer.
    pub async fn native_rev_balance(&self, address: &str) -> Result<Read<i64>> {
        let term = wire::native_rev_balance_term(address)?;
        let (value, meta) = wire::explore_value(&self.inner, &term).await?;
        Ok(Read {
            value: value.as_int().unwrap_or_default(),
            meta,
        })
    }

    /// Resolve one component through the Root. Results are cached for the life of the
    /// client; call `refresh_components` after a reinstall.
    pub async fn resolve(&self, key: ComponentKey) -> Result<ResolvedComponent> {
        if let Some(hit) = self
            .cache
            .lock()
            .expect("component cache lock")
            .get(&key)
            .cloned()
        {
            return Ok(hit);
        }
        let term = wire::resolve_term(self.manifest.root_uri(), key.key())?;
        let (value, _meta) = wire::explore_value(&self.inner, &term).await?;
        let values = wire::decode_reply(&value)?;
        let uri = values
            .first()
            .and_then(RhoValue::as_str)
            .ok_or_else(|| SdkError::Decode(format!("resolve({key}) has no uri")))?;
        let version = values.get(1).and_then(RhoValue::as_int).unwrap_or(1);
        let resolved = ResolvedComponent {
            uri: RegistryUri::new(uri)?,
            version,
        };
        self.cache
            .lock()
            .expect("component cache lock")
            .insert(key, resolved.clone());
        Ok(resolved)
    }

    /// Resolve every component through the Root. The manifest copies are not authority.
    pub async fn resolve_all(&self) -> Result<BTreeMap<ComponentKey, ResolvedComponent>> {
        let mut resolved = BTreeMap::new();
        for key in ComponentKey::ALL {
            resolved.insert(key, self.resolve(key).await?);
        }
        Ok(resolved)
    }

    /// Drop cached component resolutions after a reinstall or a Root rotation.
    pub fn refresh_components(&self) {
        self.cache.lock().expect("component cache lock").clear();
    }

    /// The Root's own key list. Read-only; the chain is the authority.
    pub async fn root_keys(&self) -> Result<Vec<String>> {
        let term = wire::root_keys_term(self.manifest.root_uri())?;
        let (value, _meta) = wire::explore_value(&self.inner, &term).await?;
        let values = wire::decode_reply(&value)?;
        let list = values
            .first()
            .and_then(RhoValue::as_list)
            .ok_or_else(|| SdkError::Decode("Root.keys did not reply with a list".into()))?;
        list.iter()
            .map(|item| {
                item.as_str()
                    .map(str::to_string)
                    .ok_or_else(|| SdkError::Decode("Root.keys entry is not a string".into()))
            })
            .collect()
    }

    /// Run a free read and decode the `(true, ...)` envelope.
    pub async fn read(
        &self,
        uri: &RegistryUri,
        arm: &str,
        args: &[String],
    ) -> Result<Read<serde_json::Value>> {
        let term = wire::call_term(uri, arm, args)?;
        let (value, meta) = wire::explore_value(&self.inner, &term).await?;
        let values = wire::decode_reply(&value)?;
        Ok(Read {
            value: models::values_json(&values),
            meta,
        })
    }

    /// Run a signed call and wait for finality. A refusal is returned as data, with its
    /// receipt, because some refusals still change state.
    pub async fn write(
        &self,
        uri: &RegistryUri,
        arm: &str,
        args: &[String],
        with_deployer: bool,
    ) -> Result<WriteOutcome<serde_json::Value>> {
        // The signed template always binds `rho:rchain:deployerId`; `with_deployer` only
        // documents whether the arm itself takes `*deployerId` in `args`.
        let _ = with_deployer;
        let term = wire::call_term_signed(uri, arm, args)?;
        self.write_term(&term).await
    }

    /// Submit a fully-built signed term.
    pub async fn write_term(&self, term: &str) -> Result<WriteOutcome<serde_json::Value>> {
        self.require_identity()?;
        let receipt = wire::deploy_receipt(&self.inner, term).await?;
        let reply = receipt.reply.clone().ok_or_else(|| SdkError::NoReply {
            deploy_id: receipt.deploy_id.clone(),
            block_number: receipt.block_number,
        })?;
        match wire::decode_reply(&reply) {
            Ok(values) => Ok(WriteOutcome::Accepted(Write {
                value: models::values_json(&values),
                receipt,
            })),
            Err(SdkError::Refused { reason, code }) => Ok(WriteOutcome::Refused {
                reason,
                code,
                receipt,
            }),
            Err(error) => Err(error),
        }
    }

    /// Deploy a raw term and return its receipt. Native-only op-cache support is in
    /// `write_term_cached`.
    pub async fn deploy_term(&self, term: &str) -> Result<DeployReceipt> {
        self.require_identity()?;
        wire::deploy_receipt(&self.inner, term).await
    }

    /// Native-only: reuse a write-ahead signed body under an operation id.
    #[cfg(not(target_arch = "wasm32"))]
    pub async fn deploy_term_cached(
        &self,
        term: &str,
        op: &str,
        cache_dir: &std::path::Path,
    ) -> Result<DeployReceipt> {
        self.require_identity()?;
        let outcome = self.inner.deploy_term_cached(term, op, cache_dir).await?;
        wire::receipt_from_outcome(term, outcome)
    }

    /// Change the phlo limit for one deploy. Returns the previous limit.
    pub fn set_phlo_limit(&mut self, limit: i64) -> i64 {
        let previous = self.phlo_limit;
        self.phlo_limit = limit;
        self.inner
            .set_network(self.shard.clone(), limit, self.phlo_price);
        previous
    }
}

fn node_client(node: &str, shard: &str) -> Result<NodeClient> {
    let options = PoolOptions {
        discovery: DiscoveryMode::Disabled,
        shard_id: shard.to_string(),
        ..PoolOptions::default()
    };
    Ok(NodeClient::new_with_options(node, options)?)
}

/// A convenience for the `(true, uri)` factory replies.
pub fn reply_uri(value: &serde_json::Value) -> Option<&str> {
    value
        .get("uri")
        .and_then(serde_json::Value::as_str)
        .or_else(|| value.as_str())
}

#[cfg(test)]
mod identity_tests {
    use super::*;
    use rcash_chain::node::transport::{HttpRequest, HttpResponse, Transport};
    use rcash_chain::GenesisHash;
    use std::future::Future;
    use std::pin::Pin;
    use std::sync::Arc;

    fn client() -> Client {
        Client::reader(
            "http://127.0.0.1:1",
            Manifest::from_json(r#"{"root_uri":"rho:id:abc123"}"#).unwrap(),
        )
        .unwrap()
    }

    fn identity(shard: &str, byte: &str) -> ChainIdentity {
        ChainIdentity::new(
            Some("fixture".into()),
            shard,
            GenesisHash::parse_hex(&byte.repeat(32)).unwrap(),
        )
        .unwrap()
    }

    #[tokio::test]
    async fn no_pin_prevents_writes_before_network_io() {
        let client = client();
        assert!(matches!(
            client.deploy_term("Nil").await,
            Err(SdkError::Validation(_))
        ));
        assert!(matches!(
            client.write_term("Nil").await,
            Err(SdkError::Validation(_))
        ));
    }

    #[test]
    fn identical_term_is_bound_to_genesis_and_never_legacy() {
        let manifest = Manifest::from_json(r#"{"root_uri":"rho:id:abc123"}"#).unwrap();
        let key = KeyPair::from_secret_bytes(&[7u8; 32]).unwrap();
        let mut client = Client::new("http://127.0.0.1:1", manifest, key).unwrap();
        assert!(client.inner.sign_term("Nil", 1).is_err());
        client.set_chain_identity(identity("/root", "ab")).unwrap();
        let first = client.inner.sign_term("Nil", 1).unwrap();
        client.set_chain_identity(identity("/root", "cd")).unwrap();
        let second = client.inner.sign_term("Nil", 1).unwrap();
        assert_ne!(first.deploy_id, second.deploy_id);
        assert_ne!(
            second.deploy_id,
            client.inner.sign_term_legacy("Nil", 1).unwrap().deploy_id
        );
    }

    #[test]
    fn explicit_pin_survives_phlo_change_but_not_shard_change() {
        let mut client = client();
        let original = identity("/root", "ab");
        assert!(client.set_chain_identity(identity("/other", "ab")).is_err());
        client.set_chain_identity(original.clone()).unwrap();
        client.set_phlo_limit(9_000_000);
        assert_eq!(client.chain_identity(), Some(&original));
        client.set_network("/other", 8_000_000, 1);
        assert!(client.chain_identity().is_none());
        assert!(client.require_identity().is_err());
        client.set_chain_identity(identity("/other", "cd")).unwrap();
        client.clear_chain_identity();
        assert!(client.require_identity().is_err());
    }

    /// A node that processed `dep1` in block `beef` and answers as given.
    struct Reconciling {
        rejected: bool,
        finalized: bool,
        genesis: &'static str,
    }

    type Reply = std::result::Result<HttpResponse, ChainError>;

    impl Transport for Reconciling {
        // The desugared `#[async_trait(?Send)]` signature, so tests need no new dependency.
        fn send<'a, 'f>(&'a self, request: HttpRequest) -> Pin<Box<dyn Future<Output = Reply> + 'f>>
        where
            'a: 'f,
            Self: 'f,
        {
            Box::pin(std::future::ready(self.reply(&request.url)))
        }
    }

    impl Reconciling {
        fn reply(&self, url: &str) -> Reply {
            let body = if url.contains("/api/v1/deploy-status/") {
                serde_json::json!({"ProcessedWithSuccess": {"deployResult": [], "block": {
                    "blockHash": "beef", "blockNumber": 7, "shardId": "/root", "timestamp": 0}}})
            } else if url.contains("/api/v1/block/") {
                let rejected: &[&str] = if self.rejected { &["dep1"] } else { &[] };
                serde_json::json!({"blockInfo": {"blockHash": "beef", "blockNumber": 7,
                    "shardId": "/root", "rejectedDeploys": rejected},
                    "deploys": [{"sig": "dep1", "errored": false, "systemDeployError": ""}]})
            } else if url.contains("/api/is-finalized/") {
                serde_json::json!(self.finalized)
            } else if url.ends_with("/api/v1/status") {
                serde_json::json!({"address": "aa", "networkId": "fixture", "shardId": "/root",
                    "latestBlockNumber": 10, "minPhloPrice": 1, "proposer": true,
                    "acceptsDeploys": true})
            } else if url.ends_with("/api/v1/shards") {
                serde_json::json!({"primaryShard": "/root", "shardCount": 1, "shards": [{
                    "shardId": "/root", "primary": true, "latestBlockNumber": 10,
                    "genesisHash": self.genesis.repeat(32)}]})
            } else {
                return Err(ChainError::Transport(format!("unexpected {url}")));
            };
            Ok(HttpResponse {
                status: 200,
                body: body.to_string(),
                retry_after: None,
            })
        }
    }

    async fn reconcile(
        rejected: bool,
        finalized: bool,
        genesis: &'static str,
    ) -> serde_json::Value {
        let node = NodeClient::with_transport(
            "http://node:40403",
            Arc::new(Reconciling {
                rejected,
                finalized,
                genesis,
            }),
        )
        .unwrap();
        node.set_discovery(DiscoveryMode::Disabled);
        let mut client =
            Client::with_node(node, client().manifest, None, "/root", 8_000_000, 1).unwrap();
        client.set_chain_identity(identity("/root", "ab")).unwrap();
        client.reconciled_deploy_status("dep1").await.unwrap()
    }

    #[tokio::test]
    async fn a_finalized_merge_rejection_is_a_final_failure() {
        let out = reconcile(true, true, "ab").await;
        assert_eq!(out["finalized"], true, "{out}");
        assert_eq!(out["success"], false);
        assert_eq!(out["rejected"], true);
        assert_eq!(out["blockNumber"], 7);
        assert!(out["reason"].as_str().unwrap().contains("rejectedDeploys"));
    }

    #[tokio::test]
    async fn a_rejection_that_is_not_final_or_not_on_the_pinned_chain_stays_unsettled() {
        for (finalized, genesis, why) in [(false, "ab", "not final"), (true, "cd", "genesis")] {
            let out = reconcile(true, finalized, genesis).await;
            assert_eq!(out["finalized"], false, "{out}");
            assert_eq!(out["success"], false);
            assert_eq!(out["rejected"], false);
            assert!(out["reason"].as_str().unwrap().contains(why), "{out}");
        }
    }

    #[tokio::test]
    async fn a_verified_inclusion_is_still_a_success_without_a_reason() {
        let out = reconcile(false, true, "ab").await;
        assert_eq!(out["finalized"], true, "{out}");
        assert_eq!(out["success"], true);
        assert_eq!(out["rejected"], false);
        assert!(out["reason"].is_null());
    }
}
