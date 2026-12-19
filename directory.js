await go("/");await shot("agency");await p.getByRole("button",{name:/Switch from/}).click();await shot("switch")
await go("/clients");await p.getByLabel("Search clients").fill("Bluebonnet Air");await btn("Manage Prairie Roofing").waitFor({state:"hidden"});await shot("directory");await p.getByLabel("Search clients").clear()
await btn("Add client").click();await p.getByPlaceholder("Enter business name").fill("Harbor Solar");const checks=p.getByRole("checkbox");await checks.nth(0).check();await checks.nth(1).check();await shot("add")
await btn("Create and open workspace").click();await p.getByText("Generate report").waitFor();await shot("created")
await go("/clients");await btn("Manage Bluebonnet HVAC").click();await p.getByRole("checkbox",{checked:true}).first().uncheck();await shot("manage")
await go("/unlinked");await shot("unlinked");await btn("Link to client").first().click();await shot("assign")

