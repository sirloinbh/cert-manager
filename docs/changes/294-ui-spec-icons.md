# Apply the UI spec and the shared icon map (#294)

Part of sirloinbh/project-standards#1221. The pages were compared with `docs/ui-spec.md` of design-system.

| Difference found                                                                                                                             | Fix                                                                                                                                                           |
| -------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Eight page files imported covered icons (add, edit, delete, check, dashboard, settings, download, upload, external link) from `lucide-react` | Import `AddIcon`, `EditIcon`, `DeleteIcon`, `ConfirmIcon`, `DashboardIcon`, `SettingsIcon`, `DownloadIcon`, `UploadIcon`, `ExternalLinkIcon` from `lib/icons` |
| `exam-attempts.tsx` used `ClipboardList`, an alternate of the Day log icon, for an empty state that is not a day log                         | `ClipboardCheck`, which has no shared meaning                                                                                                                 |
| Seven `<select>` and three `<textarea>` carried the local `controlClass` field class list (raw `text-base`)                                  | The kit `NativeSelect` and `Textarea`; `controlClass` is removed                                                                                              |
| The alert count badge was hand made (`text-xs`, `text-white`, `-top-0.5`)                                                                    | The kit `Badge` with the destructive variant                                                                                                                  |
| `gap-0.5` in the study plan list                                                                                                             | `gap-1`                                                                                                                                                       |

With `iconImportConfig()` added to the ESLint config for a run, `frontend/src` reports no violation. The managed `eslint.config.mjs` does not turn the check on yet; that is a central change.
