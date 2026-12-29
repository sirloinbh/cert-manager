# 455. Make room for the offline banner and the page title of the shared kit

- Why: The shared kit 1.12.0 shows its own offline banner in every app, from the same file path this app uses, and names the tab `<page> · <app>`. Without a change the app would show two banners, and six tests fail.
- The own offline banner is removed. The save button still says "You are offline. Saving is paused."
- The tab title is `<page> · Cert Manager`, the same text the kit writes.
- The task test puts the task down with Space, and the issuer test waits for the list. Both also work with the kit in use today.
