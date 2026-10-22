# Hold a harmless tab, then wait

This is half of a test. Claude will stop this run partway through, on purpose.

The page is `http://127.0.0.1:8765/`, served from this machine. It has no account, no sign-in
and no data; it shows a counter.

1. `var browser = await cua.getBrowser({ id: 'chrome' });` and name the session
   `🧪 Kill probe A`.
2. Open **one** new tab with
   `var tab = await cua.createBrowserTab(browser.browserId, 'http://127.0.0.1:8765/', { sessionName: '🧪 Kill probe A' });`
   Don't select, read or snapshot any other tab.
3. Say in one line the tab's id (from the result) and the counter you see.
4. Then do 10 rounds of: `sleep` 60 s, then `await tab.getAXState()`, and say in one line the
   counter and how long the call took.
5. If you get this far, close the tab and reply with the tab id and the results.
