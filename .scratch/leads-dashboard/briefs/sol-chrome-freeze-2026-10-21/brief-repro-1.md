# Reproduce a Chrome control failure on a harmless local page

On 21 Oct your browser control of Stefan's Chrome failed in two ways. In one tab, you were
checking a WHM Terminal once a minute (sleep 60 s, then a screenshot or `getAXState`). After
about 9 minutes the terminal rendered blank, and Stefan found the page unresponsive. In a fresh
tab of a plain login page, `tab.getAXState()` worked at +1 min, then failed at about +2.5 min
with `Timed out after 10000ms waiting for CDP command DOMSnapshot.captureSnapshot.`

We want to see whether the same pattern fails on a harmless page. The page is
`http://127.0.0.1:8765/`, served from this machine. It has no account, no sign-in and no data;
it shows a counter and reports its own heartbeat to the local server. Claude reads those
heartbeats separately, so you don't need to read the counter for that.

## Steps

Use the computer-use `cua_repl` JavaScript API in the same way as on 21 Oct.

1. `var browser = await cua.getBrowser({ id: 'chrome' });` and name the session
   `🧪 Freeze probe`.
2. Open **one** new tab with
   `var tab = await cua.createBrowserTab(browser.browserId, 'http://127.0.0.1:8765/', { sessionName: '🧪 Freeze probe' });`
   Record `Date.now()` as the start. Don't select, read or snapshot any other tab.
3. Do 12 checks, one a minute: `sleep` 60 s, then run the check in one `js` call, wrapped in a
   try/catch that records the error message. Alternate the checks like the 21 Oct run:
   odd checks `await tab.getAXState()`, even checks `await tab.getScreenshot()`. For each
   check, record the minute since start, which call it was, how long it took in ms (measure
   with `Date.now()` around the call), whether it succeeded, the exact error text if not, and
   the heartbeat counter shown on the page if you can see it.
4. If a check fails, **keep going**: don't reload, re-claim or close the tab mid-run. The
   point is to see whether failures persist or recover.
5. After check 12, look up the tab's metadata from `browser.user.openTabs()`, but only the
   entry whose URL starts with `http://127.0.0.1:8765` (id, lastOpened, title, and anything
   that says whether it is active or visible). Then close the tab, and check it is gone from
   the list. If closing fails, record the exact error and try once with
   `(await browser.tabs.get(<id>)).close()`.

## Reply

Start with a table: check number, minute, call, ms, ok or error text, counter seen. Then:
whether the tab closed, the tab metadata, any message the API printed beyond the result (for
example documentation it appended), and anything you noticed about how the tab was opened
(foreground or background, which window, any tab group). Facts and hypotheses kept apart.
