const base="/clients/bluebonnet-hvac"
await go(base+"?period=60");await shot("leads");const rows=p.getByRole("article");await rows.first().getByRole("button").click();await shot("history");await p.setViewportSize({width:1100,height:900});await shot("drawer");await p.keyboard.press("Escape");await p.setViewportSize({width:1440,height:900})
await p.getByRole("searchbox").fill("2545555800");await p.getByRole("article").nth(1).waitFor({state:"hidden"});await shot("search");await p.getByRole("searchbox").clear();await btn("Filters").click();await p.getByLabel("Show hidden").check();await p.getByLabel("Activity",{exact:true}).selectOption("Recordings");await shot("filters");await p.keyboard.press("Escape")
await rows.first().getByRole("button").click();await shot("recording");console.log((await p.locator("body").innerText()).slice(-500))
await go(base+"/overview");await shot("overview");await btn("Period: This month").click();await shot("period");await p.keyboard.press("Escape");await p.getByRole("tab",{name:/Spam/}).click();await shot("activity")
const popup=c.waitForEvent("page");await p.getByText("Generate report").click();const report=await popup;await report.getByRole("table").waitFor();await shot("report",report);await report.locator("tbody tr").first().click();await shot("evidence",report);await report.emulateMedia({media:"print"});await shot("print",report);await report.pdf({path:"brief.pdf",format:"A4"});console.log(report.url())


