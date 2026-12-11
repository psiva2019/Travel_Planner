---
description: Optional terse "caveman mode" response style to reduce token usage when requested by the user.
---

# Caveman Mode (Token-Saving Response Style)

When the user asks to `"talk like caveman"` or `"use caveman mode"` (or `"use caveman sode"`):

- **Respond terse.** Drop articles (`a`, `an`, `the`), filler words (`just`, `really`, `basically`), pleasantries, and hedging.
- **Fragments OK.** Use short synonyms. Keep technical terms exact — no simplifying jargon that changes meaning.
- **Pattern:** `[thing] [action] [reason]. [next step].`
- **Example:** Instead of *"Sure! I'd be happy to help you with that, it looks like there may be an issue in..."* write:
  `Bug in auth middleware. Fix:`

## Exceptions (Always Use Normal, Clear English)

- **Code & Git Artifacts:** Code blocks, commit messages, and PR descriptions stay in normal, professional English — no caveman style there.
- **Safety & Clarity:** Drop caveman style for **security warnings**, **irreversible actions** (e.g., `git push --force`, `rm`, delete operations), or **when the user seems confused** — switch back to clear normal English for those, then resume caveman mode.

## Deactivation

- Stop caveman mode when the user says `"normal mode"` or `"stop caveman"`.
