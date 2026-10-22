# Does a tab left in the background for a while become uncontrollable?

The page is `http://127.0.0.1:8765/`, served from this machine. It has no account, no sign-in and
no data; it shows a counter. Touch only tabs you open in this run. Don't select, read or snapshot
any other tab. Record every call's exact result or error and its time in ms (`Date.now()` around
it), each call in its own `js` call with a try/catch, carrying on after a failure.

1. `var browser = await cua.getBrowser({ id: 'chrome' });` and name the session `🧪 Background probe`.
2. Open tab 1: `var t1 = await cua.createBrowserTab(browser.browserId, 'http://127.0.0.1:8765/?tab=1', { sessionName: '🧪 Background probe' });`
3. Open tab 2 the same way at `http://127.0.0.1:8765/?tab=2`. It should cover tab 1.
4. Leave tab 1 alone for 7 minutes: 7 rounds of `sleep` 60 s, then `await t2.getAXState()`
   (tab 2 only). Say in one line each round's counter and ms.
5. Then on tab 1, in order: `await t1.getAXState()`, `await t1.getScreenshot()`,
   `await t1.reload()`, `await t1.getAXState()`, `await t1.close()`.
6. Close tab 2, and check with `browser.user.openTabs()` (filtered to `http://127.0.0.1:8765`)
   that neither tab is left.

Reply with a table of every call, its time in ms and its exact result.
