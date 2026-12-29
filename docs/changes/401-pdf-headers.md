# #401: View PDF opens with the file route's sandbox policy

Issue: [#401](https://github.com/sirloinbh/cert-manager/issues/401)

## Purpose

A certificate file is sent with a content security policy that includes `sandbox`. The built-in PDF viewers were suspected not to load under it, which would make a stored PDF look lost.

## Finding

The suspicion does not hold in current browsers. A one-page PDF was opened in a new tab from a link like the app's (`target="_blank" rel="noopener noreferrer"`), sent by a small local server with the headers of the file route:

| Headers                                                         | Chrome 159      | Edge 159        |
| --------------------------------------------------------------- | --------------- | --------------- |
| No policy (for comparison)                                      | page text shown | page text shown |
| The route's policy, with `sandbox`                              | page text shown | page text shown |
| The same policy, plus the policy and `X-Frame-Options` of nginx | page text shown | page text shown |

The last row is what production sends: nginx adds its own policy to the answers of the API. So the headers stay as they are, and the link stays "View PDF".

## Changes

- `backend/test/course-certificates.test.ts`: the PDF download test also checks the policy, so a change to it is a decision and not an accident.

## Verification

- `backend/test/course-certificates.test.ts`: passed.
- The check used headless Chrome 159.0.8154.113 and Edge 159.0.4402.78 on Windows, read from screenshots. Safari, Firefox and phone browsers were not checked, and neither was a PDF stored in production.
