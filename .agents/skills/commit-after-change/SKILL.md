---
name: commit-after-change
description: Commit completed file changes immediately in the current Git repository, while keeping push as a separate explicitly requested action.
---

# Commit After Change

Use this skill for coding work in a Git repository when the user wants each completed change recorded immediately.

- After each coherent file-changing operation, run `git status --short` and inspect the affected diff.
- Stage only the files belonging to that operation.
- Create a focused commit with a concise imperative message.
- If the operation fails or the diff contains unrelated changes, stop before committing and report the issue.
- Never run `git push`, create a branch, or change remotes unless the user explicitly requests it.
- Do not commit secrets, local environment files, uploads, build output, dependencies, or other ignored/generated data unless the user explicitly includes them.
- At the end, report the commit hash and summarize the committed change.
