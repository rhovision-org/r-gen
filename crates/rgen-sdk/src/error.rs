//! SDK errors and refusal classification.

use rcash_chain::ChainError;

use rgen_core::RgenError;

/// The r-gen refusal vocabulary, grouped for the UI. The contract string is always kept.
#[derive(Clone, Debug, PartialEq, Eq)]
pub enum RefusalCode {
    NotOwner,
    NotParty,
    NotOpen,
    NotValidated,
    NotApproved,
    NotDecided,
    Conflict,
    Expired,
    Deadline,
    Height,
    Proof,
    Credential,
    Scope,
    Issuer,
    Revoked,
    Duplicate,
    Fields,
    Unknown,
    Other(String),
}

impl RefusalCode {
    pub fn classify(reason: &str) -> Self {
        match reason {
            "not owner" | "not claimant" | "not proposer" | "not subject" | "not adjudicator"
            | "not writer" => Self::NotOwner,
            "not a party" | "conflict" => Self::NotParty,
            "not open" | "not proposed" | "not validating" => Self::NotOpen,
            "not validated" | "not conditional" => Self::NotValidated,
            "not approved" | "parent not approved or limit" => Self::NotApproved,
            "not decided" | "not finished" | "not executed" => Self::NotDecided,
            "already disputed" | "already revoked" | "already attested" | "already executed"
            | "already applied" => Self::Conflict,
            "expired" | "not expired" => Self::Expired,
            "deadline" | "comment closed" | "clock" => Self::Deadline,
            "height" => Self::Height,
            "proof" | "proof used" | "child proof" | "not qualified" => Self::Proof,
            "forged credential" | "credential" | "self issue" | "self validation" => {
                Self::Credential
            }
            "scope" | "scope mismatch" => Self::Scope,
            "issuer" | "issuer revoked" | "issuer expired" | "issuer scope" | "not issuer" => {
                Self::Issuer
            }
            "revoked" | "not active" => Self::Revoked,
            "duplicate" | "duplicate child" | "order" => Self::Duplicate,
            "fields" | "writers or asset" | "bad version" => Self::Fields,
            "unknown"
            | "unknown child"
            | "unknown claim"
            | "unknown credential"
            | "unknown value proposition"
            | "unknown component" => Self::Unknown,
            other => Self::Other(other.to_string()),
        }
    }
}

/// An SDK error.
#[derive(Debug, thiserror::Error)]
pub enum SdkError {
    #[error(transparent)]
    Chain(#[from] ChainError),
    #[error(transparent)]
    Core(#[from] RgenError),
    #[error("decode error: {0}")]
    Decode(String),
    #[error("refused: {reason}")]
    Refused { reason: String, code: RefusalCode },
    #[error("deploy failed: {error}")]
    DeployFailed {
        error: String,
        block_hash: Option<String>,
        deploy_id: Option<String>,
    },
    #[error("deploy {deploy_id} did not settle: {last}")]
    Unknown { deploy_id: String, last: String },
    #[error("deploy {deploy_id} produced no reply at block {block_number}")]
    NoReply {
        deploy_id: String,
        block_number: i64,
    },
    #[error("wallet is locked")]
    NoKey,
    #[error("term is {bytes} bytes; the budget is {budget}")]
    TermTooLarge { bytes: usize, budget: usize },
    #[error("validation: {0}")]
    Validation(String),
}

impl SdkError {
    pub fn refused(reason: impl Into<String>) -> Self {
        let reason = reason.into();
        let code = RefusalCode::classify(&reason);
        Self::Refused { reason, code }
    }

    /// An explicit node retry hint. Only read callers may use it for automatic retry.
    pub fn read_retry_after_seconds(&self) -> Option<u64> {
        match self {
            SdkError::Chain(ChainError::RateLimited { retry_after, .. })
            | SdkError::Chain(ChainError::Unavailable { retry_after, .. }) => {
                Some(retry_after.unwrap_or(1))
            }
            _ => None,
        }
    }

    /// The deploy id attached to an error, when the deploy was submitted.
    pub fn deploy_id(&self) -> Option<&str> {
        match self {
            SdkError::DeployFailed { deploy_id, .. } => deploy_id.as_deref(),
            SdkError::Unknown { deploy_id, .. } | SdkError::NoReply { deploy_id, .. } => {
                Some(deploy_id)
            }
            _ => None,
        }
    }

    /// The browser's vocabulary for this error. `refused` and `deploy` are finalised;
    /// `unknown`, `chain` and `decode` are unresolved and must not be recorded as a
    /// failed write.
    pub fn wire_code(&self) -> &'static str {
        match self {
            SdkError::Refused { .. } => "refused",
            SdkError::DeployFailed { .. } => "deploy",
            SdkError::Unknown { .. } | SdkError::NoReply { .. } => "unknown",
            SdkError::Validation(_) => "validation",
            SdkError::Decode(_) => "decode",
            SdkError::Core(_) | SdkError::Chain(_) => "chain",
            SdkError::NoKey => "locked",
            SdkError::TermTooLarge { .. } => "term",
        }
    }
}

impl From<rcash_core::CoreError> for SdkError {
    fn from(error: rcash_core::CoreError) -> Self {
        SdkError::Core(RgenError::Core(error))
    }
}

/// The SDK result type.
pub type Result<T> = std::result::Result<T, SdkError>;

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn retry_hint_is_typed_without_promoting_chain_error() {
        let error = SdkError::Chain(ChainError::RateLimited {
            retry_after: Some(3),
            body: "explore execution budget exhausted".into(),
        });
        assert_eq!(error.read_retry_after_seconds(), Some(3));
        assert_eq!(error.wire_code(), "chain");
        assert_eq!(
            SdkError::Decode("missing data".into()).read_retry_after_seconds(),
            None
        );
    }

    #[test]
    fn unresolved_deploys_stay_unknown() {
        let unknown = SdkError::Unknown {
            deploy_id: "aa".into(),
            last: "not processed".into(),
        };
        assert_eq!(unknown.wire_code(), "unknown");
        assert_eq!(unknown.deploy_id(), Some("aa"));

        let no_reply = SdkError::NoReply {
            deploy_id: "bb".into(),
            block_number: 9,
        };
        assert_eq!(no_reply.wire_code(), "unknown");
        assert_eq!(no_reply.deploy_id(), Some("bb"));
    }

    #[test]
    fn finalized_failures_are_distinct() {
        let failed = SdkError::DeployFailed {
            error: "boom".into(),
            block_hash: Some("cc".into()),
            deploy_id: Some("dd".into()),
        };
        assert_eq!(failed.wire_code(), "deploy");
        assert_eq!(failed.deploy_id(), Some("dd"));

        let unsubmitted = SdkError::DeployFailed {
            error: "boom".into(),
            block_hash: None,
            deploy_id: None,
        };
        assert_eq!(unsubmitted.wire_code(), "deploy");
        assert_eq!(unsubmitted.deploy_id(), None);
    }

    #[test]
    fn refusals_and_pre_submission_errors_map_to_the_browser_vocabulary() {
        let refused = SdkError::refused("not open");
        assert_eq!(refused.wire_code(), "refused");
        assert_eq!(refused.deploy_id(), None);

        assert_eq!(SdkError::NoKey.wire_code(), "locked");
        assert_eq!(SdkError::Validation("bad".into()).wire_code(), "validation");
        assert_eq!(
            SdkError::TermTooLarge {
                bytes: 10,
                budget: 5,
            }
            .wire_code(),
            "term"
        );
        assert_eq!(SdkError::Decode("bad".into()).wire_code(), "decode");
        assert_eq!(
            SdkError::Chain(ChainError::Transport("down".into())).wire_code(),
            "chain"
        );
    }
}
