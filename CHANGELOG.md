# Changelog

## 0.1.1

* Improved README formatting for OpenVSX and narrow IDE sidebars (replaced wide settings/commands tables to prevent horizontal scrolling).

## 0.1.0

* Initial release of **Antigravity Auto Accept Diffs**.
* Automatically clears pending Antigravity inline diffs via `antigravity.acceptAllChanges` (event-driven debounce for creates/edits/deletes + optional periodic fallback).
* Added typing guard, anti-echo protection, interactive Status Bar ON/OFF toggle with quick-action hover tooltip, manual **Accept All Diffs Now** command, and non-blocking sensitive-file Output Channel audit logging.
