
import { Context } from "@deepseek-ai/cordis";
/** File browser and workspace-return copy. */
declare const filesEn: {
  readonly 'files.open': "Files";
  readonly 'files.close': "Close";
  readonly 'files.path': "Sandbox path";
  readonly 'files.go': "Open directory";
  readonly 'files.up': "Parent directory";
  readonly 'files.refresh': "Refresh";
  readonly 'files.upload': "Upload file";
  readonly 'files.mkdir': "New directory";
  readonly 'files.name': "Name";
  readonly 'files.size': "Size";
  readonly 'files.modified': "Modified";
  readonly 'files.selected': "Selected";
  readonly 'files.preview': "Preview";
  readonly 'files.download': "Download";
  readonly 'files.return': "Return to workspace";
  readonly 'files.rename': "Rename";
  readonly 'files.delete': "Delete";
  readonly 'files.confirmDelete': "Confirm deletion";
  readonly 'files.deleteWarning': "Permanently delete this complete path and its contents?";
  readonly 'files.confirmOverwrite': "Confirm replacing this sandbox file";
  readonly 'files.save': "Confirm";
  readonly 'files.cancel': "Cancel";
  readonly 'files.loading': "Reading directory…";
  readonly 'files.empty': "This directory is empty.";
  readonly 'files.missing': "Directory unavailable. Open its parent or refresh after creating it.";
  readonly 'files.failed': "The operation failed. Refresh and retry.";
  readonly 'files.disconnected': "Directory updates disconnected. Refresh to reconnect.";
  readonly 'files.stale': "Sandbox selection, file content, or workspace changed. Compare again.";
  readonly 'files.unsupported': "Preview unavailable for this file. Download to open it.";
  readonly 'files.tooLarge': "This file exceeds the operation limit.";
  readonly 'files.pending': "Working…";
  readonly 'files.ok': "Completed.";
  readonly 'files.conflict': "The target already exists. Review it before retrying.";
  readonly 'files.canceled': "Canceled. Refresh or compare again before retrying.";
  readonly 'files.uploadLimit': "Select one file up to 64 MiB.";
  readonly 'files.uploadResult': "Confirmed upload bytes";
  readonly 'files.cleanupFailed': "Temporary-file cleanup needs checking. Refresh the directory before retrying.";
  readonly 'files.compareTitle': "Return to workspace";
  readonly 'files.source': "Source sandbox";
  readonly 'files.workspace': "Current session workspace";
  readonly 'files.comparing': "Comparing files…";
  readonly 'files.new': "New";
  readonly 'files.same': "Identical · skip";
  readonly 'files.returnConflict': "Different content";
  readonly 'files.blocked': "Blocked path";
  readonly 'files.overwrite': "Use sandbox version to replace the workspace file";
  readonly 'files.diff': "View contents";
  readonly 'files.sourceVersion': "Sandbox version";
  readonly 'files.targetVersion': "Workspace version";
  readonly 'files.binaryDiff': "Content preview is unavailable. Review the file size and path before replacing it.";
  readonly 'files.confirmReturn': "Confirm returning selected files";
  readonly 'files.compareAgain': "Compare again";
  readonly 'files.returnCompleted': "Return completed";
  readonly 'files.returnFailed': "Return stopped. Review the results and compare again to retry.";
  readonly 'files.completedPaths': "Completed files";
  readonly 'files.pendingPaths': "Incomplete files";
  readonly 'files.failedPath': "Failed file";
  readonly 'files.unconfirmedPaths': "Publication needs checking";
  readonly 'files.noFiles': "No files selected.";
  readonly 'files.invalidName': "Enter one file or directory name without slashes or traversal segments.";
  readonly 'files.mime': "MIME type";
  readonly 'files.sha': "SHA-256";
  readonly 'files.link': "Symbolic link";
};
type FileSettingsKey = keyof typeof filesEn;
type E2bSettingsKey = FileSettingsKey | 'onTimeout' | 'timeoutKill' | 'timeoutPause' | 'autoResume' | 'autoResumeHint' | 'lifecycleHint' | 'pauseGuide' | 'panel.renew' | 'panel.renewing' | 'panel.renewed' | 'panel.confirmRenew' | 'panel.resuming' | 'panel.storage' | 'panel.keepFor' | 'panel.custom' | 'panel.minutes' | 'panel.estimate' | 'panel.invalidMinutes' | 'panel.shorten' | 'panel.confirmShorten' | 'panel.keep' | 'panel.limit' | 'panel.denied' | 'panel.unsupported' | 'panel.network' | 'panel.unverified' | 'panel.renewFailed' | 'panel.pauseFailed' | 'panel.resumeFailed' | 'panel.retry' | 'panel.review' | 'command.starting' | 'command.current' | 'command.full' | 'command.output' | 'command.close' | 'command.follow' | 'command.exit' | 'command.stop' | 'command.stopping' | 'command.stopped' | 'command.stopFailed' | 'command.retry' | 'command.interrupted' | 'command.reconnect' | 'command.truncated' | 'panel.merge' | 'panel.verify' | 'panel.commit' | 'cli.open' | 'cli.title' | 'cli.id' | 'cli.shell' | 'cli.command' | 'cli.install' | 'cli.keyHint' | 'cli.copyId' | 'cli.copyCommand' | 'cli.copied' | 'cli.manual' | 'cli.select' | 'cli.paused' | 'cli.expired' | 'cli.expiredLabel' | 'invalidRegion' | 'provider' | 'aliyun' | 'custom' | 'invalidOther' | 'customUrlHint' | 'customDomainHint' | 'customTemplateHint' | 'title' | 'apiUrl' | 'apiUrlHint' | 'domain' | 'domainHint' | 'template' | 'templateHint' | 'timeoutMs' | 'timeoutHint' | 'apiKey' | 'apiKeyHint' | 'apiKeySet' | 'apiKeyUnset' | 'clearKey' | 'panel.paused' | 'panel.expired' | 'panel.unknown' | 'panel.operations' | 'panel.target' | 'panel.region' | 'panel.endAt' | 'panel.status' | 'panel.remaining' | 'panel.current' | 'panel.lastState' | 'panel.retrying' | 'panel.day' | 'panel.hour' | 'panel.minute' | 'panel.second' | 'panel.pauseButton' | 'panel.destroyButton' | 'panel.confirmDestroy' | 'panel.cancel' | 'panel.destroyWarning' | 'panel.manageFailed' | 'panel.busy' | 'panel.stale' | 'panel.pausing' | 'panel.destroying' | 'panel.running' | 'panel.done' | 'panel.failed' | 'panel.canceled' | 'panel.duplicates' | 'panel.create' | 'panel.connect' | 'panel.list' | 'panel.info' | 'panel.pause' | 'panel.resume' | 'panel.destroy' | 'panel.run' | 'panel.read' | 'panel.write' | 'panel.upload' | 'panel.other' | 'panel.moreBackground' | 'panel.backgroundTasks' | 'panel.backgroundEmpty' | 'panel.backgroundDisconnected' | 'panel.backgroundReconnect' | 'panel.backgroundWaiting' | 'panel.backgroundUnknown' | 'panel.backgroundTimedOut' | 'panel.backgroundExit' | 'panel.backgroundHistoryGap' | 'panel.backgroundInput' | 'panel.backgroundSend' | 'panel.backgroundInputSent' | 'panel.backgroundInputFailed' | 'panel.backgroundNoInput' | 'panel.backgroundStop' | 'panel.backgroundStopped' | 'panel.backgroundStopFailed' | 'overridden' | 'reset' | 'save' | 'saving' | 'saveFailed' | 'readOnly' | 'unavailable' | 'invalidEndpoint' | 'invalidTimeout' | 'panel.ptyConnected' | 'panel.ptyDisconnected' | 'panel.ptyRelease' | 'panel.ptyTakeControl' | 'panel.ptyClose' | 'panel.ptyInput' | 'panel.ptyInputHint' | 'panel.ptyReadOnly' | 'panel.ptyUserControl' | 'panel.ptyAgentControl' | 'panel.ptyEmpty' | 'panel.ptyOpenFailed' | 'panel.ptyReconnectFailed' | 'panel.ptyDisconnect' | 'panel.ptyReconnect' | 'panel.ptySandboxUnavailable' | 'panel.ptyResizeFailed' | 'panel.ptyControlDenied' | 'panel.ptyControlStale' | 'panel.ptyOutputTruncated';
declare const NS = "settings.e2bSandbox";
declare const inject: string[];
declare module '@deepseek-ai/dsh-client-ui-slots/client' {
  interface LocaleNamespaceMap {
    /** Copy for the E2B settings page. */
    'settings.e2bSandbox': E2bSettingsKey;
  }
}
/** Register the E2B settings card after Agent presets for an active Host configuration. */
declare function apply(ctx: Context): void;
export { NS, apply, inject };

//# sourceMappingURL=client.d.ts.map