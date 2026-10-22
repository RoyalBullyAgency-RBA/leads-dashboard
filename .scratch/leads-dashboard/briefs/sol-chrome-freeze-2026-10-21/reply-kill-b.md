Status: complete.

**The old tab is still open. This run could not take it over or close it.** The fresh tab passed all four AX reads and was closed successfully.

The table records every browser/probe call. Repeated results are defined below it.

| # | Call | Exact result or error |
|---|---|---|
| 1 | `cua.getBrowser({ id: 'chrome' })` | Browser documentation emitted; selected browser: `Name: Chrome`, `Type: extension`, `ID: 1`. |
| 2 | `browser.nameSession('🧪 Kill probe B')` | `{ call: 'browser.nameSession', result: 'undefined' }` |
| 3 | `browser.user.openTabs()`, filtered by URL prefix | `[E]`, entry reproduced below. |
| 4 | `cua.getTab('810239581', { browser: 'chrome' })`, then AX | `Error: Tab 810239581 is already part of browser session 01a15a9f-4a44-7fb0-98f3-a0b8f470956c` — AX call not reached. |
| 5 | `browser.user.claimTab(oldEntry)`, then AX | `ReferenceError: oldEntry is not defined` — API call not reached because the variable did not persist. |
| 6 | `browser.user.claimTab(E)`, then AX | `Error: Tab 810239581 is already part of browser session 01a15a9f-4a44-7fb0-98f3-a0b8f470956c` — AX call not reached. |
| 7 | `browser.tabs.get('810239581')`, then reload | `Error: Tab not found: 810239581. Existing tabs: none` — reload not reached. |
| 8 | `t3.close()` | `TypeError: Cannot read properties of undefined (reading 'close')` |
| 9 | Filtered `browser.user.openTabs()` | `[E]` — old tab remained. |
| 10 | `cua.createBrowserTab('chrome','http://127.0.0.1:8765/',{sessionName:'🧪 Kill probe B'})` | AX output below, heartbeat line `5 text 0`; `{ call: 'cua.createBrowserTab', result: 'handle returned', id: '810239584', elapsedMs: 734 }` |
| 11 | Initial `tab.getAXState()` | AX output below, heartbeat line `7 text 2`; `{ call: 'tab.getAXState initial', result: 'success', elapsedMs: 87 }` |
| 12 | `sleep(60000)` | `Sleep completed.` Tool wall time: `60.0253 seconds`. |
| 13 | Round 1 `tab.getAXState()` | AX output below, heartbeat line `7 text 34`; `{ call: 'tab.getAXState round 1', result: 'success', elapsedMs: 63 }` |
| 14 | `sleep(60000)` | `Sleep completed.` Tool wall time: `60.0311 seconds`. |
| 15 | Round 2 `tab.getAXState()` | AX output below, heartbeat line `7 text 67`; `{ call: 'tab.getAXState round 2', result: 'success', elapsedMs: 64 }` |
| 16 | `sleep(60000)` | `Sleep completed.` Tool wall time: `60.0216 seconds`. |
| 17 | Round 3 `tab.getAXState()` | AX output below, heartbeat line `7 text 99`; `{ call: 'tab.getAXState round 3', result: 'success', elapsedMs: 61 }` |
| 18 | `tab.close()` | `{ call: 'tab.close', result: 'undefined' }` |
| 19 | Final filtered `browser.user.openTabs()` | `[E]` — old tab remained; fresh tab was absent. |

`E` was identical in all three filtered inventories:

```text
{
  id: '810239581',
  lastOpened: '2026-10-20T18:42:52.409Z',
  providerTabId: '["375126d2-f377-4986-9d16-6bdccabd8ebd","810239581"]',
  tabGroup: '🧪 Kill probe A',
  title: 'Sol freeze probe',
  url: 'http://127.0.0.1:8765/'
}
```

Every successful fresh-tab read emitted this AX output, with only the heartbeat line changing as recorded above:

```text
Browser tab: 810239584, Title: "Sol freeze probe", URL: "http://127.0.0.1:8765/".
0 AXWebArea Sol freeze probe, URL: 127.0.0.1:8765/
	1 heading Sol freeze probe, Value: 1
		2 text Sol freeze probe
	3 container
		4 text Harmless test page. Heartbeat: 
		5 text 0
	6 text entry area (settable) t

The focused UI element is 0 AXWebArea Sol freeze probe, URL: 127.0.0.1:8765/
```

Facts: the old tab was visible in inventory but inaccessible through all three requested handle routes. The new tab remained readable through three 60-second waits. No other tab was selected, read, or snapshotted; exactly one new tab was opened and closed.

The old tab’s AX state, reload, and actual close operation could not run because handle acquisition failed. The underlying cause beyond the reported session ownership is unproven. Recommended next step: manually close old tab `810239581`; this probe does not establish an automated recovery route.