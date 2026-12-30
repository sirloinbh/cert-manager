# Set memory limits on the containers (project-standards#1931)

Issue: [project-standards#1931](https://github.com/sirloinbh/project-standards/issues/1931). cert-manager is the first app; the others follow after it has been watched for a day.

## Problem

The containers ran without a memory limit on a server with 2 GB that all apps share, so a leak here could make the kernel stop another app or shared-auth.

## Change

| Container | `mem_limit` | `memswap_limit` (memory plus swap) |
| --------- | ----------- | ---------------------------------- |
| `api`     | 512m        | 1g                                 |
| `db`      | 256m        | 512m                               |
| `web`     | 64m         | 128m                               |

The sizes are the standard in project-standards `docs/conventions/containers.md`. The owner agreed on 2026-12-30.

The deploy recreates the three containers once, the database too, so the app is away for a short time. The data is in the `cert-manager-data` volume and stays. Way back: revert the pull request; the next deploy removes the limits.

## Is 512m enough for a restore?

The backup import reads up to 64 MB in one request. Its parsing and validation (`express.json` and `importFile`) were measured on Windows with Node 24.21.0 and `--max-old-space-size=260`, about the heap Node chooses under a 512m limit:

| Request                                     | Result            | Peak memory of the process |
| ------------------------------------------- | ----------------- | -------------------------- |
| 53.5 MB (40 MB of files), three in a row    | 200 for all three | 487 MB                     |
| 61.7 MB (the same and text), three in a row | 200 for all three | 488 MB                     |

It fits, with little room before swap is used. Not tested: a whole restore with the database and file storage in a container under the limit, because Docker does not run on this PC.

The `web` container matters too: nginx stores the whole request body in `/var/cache/nginx`, a tmpfs that counts as its memory. By calculation one restore of 62 MB fits in the 128m with swap, but two at the same time do not. A card in project-standards covers passing the body through unbuffered.
