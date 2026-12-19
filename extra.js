await go("/clients/bluebonnet-hvac/overview");await p.getByText("Inquiries by tracking number").evaluate(el=>el.scrollIntoView({block:"center"}));await shot("charts")
await go("/clients/bluebonnet-hvac/overview?view=report&period=month");await p.getByRole("button",{name:/Spam/}).click();await shot("reportfilter");await p.locator("tbody tr").first().click();await shot("reportdetail")

