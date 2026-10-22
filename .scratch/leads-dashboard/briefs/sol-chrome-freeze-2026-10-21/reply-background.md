Status: **complete**.

Tab 1 remained controllable after **488,865 ms (8 min 8.865 s)** untouched. Its AX read, screenshot, reload, second AX read, and close all succeeded. Both tabs were closed; the final localhost-filtered inventory returned **`[]`**.

Every browser and sleep call is below. Repeated results use the definitions following the table.

| # | Call | Time (ms) | Result or exact error |
|---:|---|---:|---|
| 1 | `cua.getBrowser({ id: 'chrome' })` | 446 | Browser handle, `browserId: '1'` |
| 2 | `browser.nameSession('🧪 Background probe')` | 0 | `ReferenceError: browser is not defined` |
| 3 | `cua.getBrowser({ id: 'chrome' })` — binding retry | 8 | Browser handle, `browserId: '1'` |
| 4 | `browser.nameSession('🧪 Background probe')` — retry | 82 | `undefined` |
| 5 | `cua.createBrowserTab(browser.browserId, 'http://127.0.0.1:8765/?tab=1', { sessionName: '🧪 Background probe' })` | 514 | Tab handle, `id: '810239589'`; initial AX heartbeat `0` |
| 6 | Same creation call with `?tab=2` | 308 | Tab handle, `id: '810239592'`; initial AX heartbeat `0` |
| 7 | Sleep 60,000 ms — round 1 | 60014 | `undefined` |
| 8 | `t2.getAXState()` — round 1 | 53 | `AX(2,35)` |
| 9 | Sleep 60,000 ms — round 2 | 60013 | `undefined` |
| 10 | `t2.getAXState()` — round 2 | 44 | `AX(2,70)` |
| 11 | Sleep 60,000 ms — round 3 | 60012 | `undefined` |
| 12 | `t2.getAXState()` — round 3 | 41 | `AX(2,104)` |
| 13 | Sleep 60,000 ms — round 4 | 60009 | `undefined` |
| 14 | `t2.getAXState()` — round 4 | 42 | `AX(2,139)` |
| 15 | Sleep 60,000 ms — round 5 | 60008 | `undefined` |
| 16 | `t2.getAXState()` — round 5 | 63 | `AX(2,173)` |
| 17 | Sleep 60,000 ms — round 6 | 60013 | `undefined` |
| 18 | `t2.getAXState()` — round 6 | 48 | `AX(2,207)` |
| 19 | Sleep 60,000 ms — round 7 | 60011 | `undefined` |
| 20 | `t2.getAXState()` — round 7 | 48 | `AX(2,242)` |
| 21 | `t1.getAXState()` | 35 | `AX(1,247)` |
| 22 | `t1.getScreenshot()` | 1488 | `Uint8Array`, **28,407 bytes**; image displayed in tool output, heartbeat **249** |
| 23 | `t1.reload()` | 75 | `undefined` |
| 24 | `t1.getAXState()` | 106 | `ReloadAX`, below |
| 25 | `t1.close()` | 9 | `undefined` |
| 26 | `t2.close()` | 9 | `undefined` |
| 27 | `(await browser.user.openTabs()).filter(tab => tab.url && tab.url.startsWith('http://127.0.0.1:8765'))` | 8 | `[]` |

`AX(N,H)` expands to the exact returned string below, replacing `{ID}` with `810239589` for tab 1 or `810239592` for tab 2, `{N}` with the tab number, and `{H}` with the heartbeat. Indentation represents literal tab characters.

```text
Browser tab: {ID}, Title: "Sol freeze probe", URL: "http://127.0.0.1:8765/?tab={N}".
0 AXWebArea Sol freeze probe, URL: 127.0.0.1:8765/?tab={N}
	1 heading Sol freeze probe, Value: 1
		2 text Sol freeze probe
	3 container
		4 text Harmless test page. Heartbeat: 
		7 text {H}
	6 text entry area (settable) t

The focused UI element is 0 AXWebArea Sol freeze probe, URL: 127.0.0.1:8765/?tab={N}
```

`ReloadAX` was:

```text
Browser tab: 810239589, Title: "Sol freeze probe", URL: "http://127.0.0.1:8765/?tab=1".
1 AXWebArea Sol freeze probe, URL: 127.0.0.1:8765/?tab=1
	2 heading Sol freeze probe, Value: 1
		3 text Sol freeze probe
	4 container
		5 text Harmless test page. Heartbeat: 
		6 text 2
	7 text entry area (settable) t

The focused UI element is 1 AXWebArea Sol freeze probe, URL: 127.0.0.1:8765/?tab=1
```

The handle results are identified by their exact IDs above; their internal object representations and the screenshot’s binary bytes are not transcribed.

**Facts:** this run did not reproduce the freeze. Seven sleeps totalled **420,080 ms**; overhead extended the untouched interval. The setup error occurred before opening tabs and was corrected.

**Coverage and uncertainty:** only the two new localhost pages were examined. No other tab was selected or snapshotted. Typing, clicking, longer waits, and other pages were not tested. One successful run cannot rule out an intermittent failure; a repeat under the conditions of the original freeze would be the next useful test.