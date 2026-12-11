<script lang="ts">
  // The quiet reminder after wrapping a backup. The app never deletes it.
</script>

<details class="card">
  <summary>Delete the backup when you’re done</summary>
  <p class="muted">
    It’s a full copy of the iPhone, so don’t leave it on a Mac that isn’t yours. Read Receipts won’t delete it for you.
  </p>
  <ol class="muted">
    <li>Plug the iPhone in, open <strong>Finder</strong> and click it in the sidebar.</li>
    <li>Click <strong>Manage Backups…</strong></li>
    <li>Right-click the backup and choose <strong>Delete Backup</strong>.</li>
  </ol>
</details>

<style>
  summary {
    cursor: pointer;
    font-weight: 600;
  }
  summary:focus-visible {
    outline: 3px solid var(--accent);
    outline-offset: 2px;
  }
  ol {
    padding-left: 1.2rem;
    margin-bottom: 0;
  }
</style>
