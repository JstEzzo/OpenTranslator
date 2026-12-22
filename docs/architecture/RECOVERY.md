# Patches, recovery and integrity

## Patch

Patch schema, installer, backup manager, transaction journal, and apply verifier serve different purposes. Read the current parser and migration code for the supported schema versions; an old report's version label is not authoritative.

A patch should identify target files, source revision/hashes where required, translated records, metadata, and its write plan. Verify source compatibility before replacement. Backups must remain usable after partial failure; recovery should account for both overwritten and newly created files.

Round-trip format parsing, correct placeholders, actual file writes, and successful restoration are separate checks. A successful patch parser does not prove every engine adapter or external process uses the same transaction path. Close the game and test on an isolated copy before application to an important installation.

## Recovery

Preserve verified original files and the write plan before applying a supported change. BackupManager, apply contracts, journals, and verifiers cover different stages; their existence does not guarantee every external tool follows the same path.

Restoration must verify backup integrity, restore overwritten files, account for files created by translation, and retain recoverable evidence after an error. Close the game and test restoration on a copy. File locks, permissions, missing backups, and invalid manifests must be reported rather than converted to success.

The shutdown coordinator tracks active operations and recovery. A timeout is not permission to discard a backup or kill an unrelated process. See the operation-specific implementation and tests for its guarantees.
