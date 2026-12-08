import { expect, test, type Page } from "@playwright/test";

function formatLocalInput(d: Date): string {
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}

function dateOnly(d: Date): string {
  return d.toISOString().slice(0, 10);
}

async function assertNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
  expect(overflow).toBe(false);
}

test.describe("TripSplit E2E (core, edge cases E1-E9, multi-user sync, responsive)", () => {
  test("health endpoint and one-click Rajasthan demo trip work at mobile (390px) and desktop (1280px)", async ({ browser, request }) => {
    const health = await request.get("/api/health");
    expect(health.status()).toBe(200);
    const body = await health.json();
    expect(body.ok).toBe(true);

    const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const page = await ctx.newPage();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /TripSplit/i })).toBeVisible();
    await assertNoHorizontalScroll(page);

    // 360px check (R25)
    await page.setViewportSize({ width: 360, height: 800 });
    await assertNoHorizontalScroll(page);

    await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("button", { name: /Try the Rajasthan demo trip/i }).click();
    await page.waitForURL(/\/trip\/[0-9a-f-]+/);
    await expect(page.getByText("Rajasthan Trip (Demo)")).toBeVisible();
    await assertNoHorizontalScroll(page);

    // Verify all 5 stops including mid-inserted Ajmer
    for (const stop of ["Delhi", "Jaipur", "Ajmer", "Pushkar", "Udaipur"]) {
      await expect(page.getByRole("heading", { name: stop })).toBeVisible();
    }

    // Check Map tab renders cleanly
    await page.getByRole("button", { name: "Map" }).click();
    await expect(page.locator(".leaflet-container")).toBeVisible();
    await page.getByRole("button", { name: "List" }).click();

    // Check Gemini Trip Intelligence on Jaipur stop
    await page.getByRole("button", { name: /Trip guide for Jaipur/i }).click();
    const getGuideBtn = page.getByRole("button", { name: /Get AI travel guide/i });
    if (await getGuideBtn.isVisible()) {
      await getGuideBtn.click();
    }
    await expect(page.getByText(/Places to visit/i)).toBeVisible({ timeout: 25_000 });
    await expect(page.getByText(/Local food/i)).toBeVisible();

    // Check Trip-wide Gemini Trip Assistant
    await page.getByRole("button", { name: /Gemini Trip Assistant/i }).click();
    await page.getByRole("button", { name: /Suggest stops or destinations to add/i }).click();
    await expect(page.getByText(/Powered by Gemini/i)).toBeVisible({ timeout: 25_000 });
    const aiText = await page.locator("div", { hasText: "Powered by Gemini" }).last().innerText();
    expect(aiText).not.toContain("**");

    // Check all 7 tabs at 390px and 1280px for zero horizontal overflow
    for (const tab of ["Expenses", "Balances", "People", "Memories", "Chat", "Summary"] as const) {
      await page.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: tab }).click();
      await assertNoHorizontalScroll(page);
    }

    await page.setViewportSize({ width: 1280, height: 800 });
    await assertNoHorizontalScroll(page);
    await expect(page.getByText("Spending by category")).toBeVisible();
    await expect(page.getByText("Day-wise spending")).toBeVisible();
    await expect(page.getByText("Paid vs consumed")).toBeVisible();
    await ctx.close();
  });

  test("bad join code and unauthorized trip access show friendly error states", async ({ page }) => {
    await page.goto("/join/NOPE99");
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toContainText(/No trip found/i);
    await expect(page.getByRole("link", { name: /Back to home/i })).toBeVisible();

    await page.goto("/trip/00000000-0000-0000-0000-000000000000");
    await expect(page.locator('[role="alert"]:not(#__next-route-announcer__)')).toBeVisible();
    await expect(page.getByRole("link", { name: /Back to home/i })).toBeVisible();
  });

  test("multi-user trip: route E8-E9, concurrent conflict E7, late joiner E1, early leaver E2, odd split E5, close/reopen lock", async ({ browser }) => {
    const ctxAman = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const ctxRiya = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const ctxNeha = await browser.newContext({ viewport: { width: 390, height: 844 } });

    const aman = await ctxAman.newPage();
    const riya = await ctxRiya.newPage();
    const neha = await ctxNeha.newPage();

    const now = new Date();
    const fiveDaysAgo = new Date(now.getTime() - 5 * 86400000);
    const tomorrow = new Date(now.getTime() + 86400000);

    // 1. Aman creates trip
    await aman.goto("/");
    await aman.getByRole("button", { name: /Create a trip/i }).click();
    await aman.getByLabel("Trip name").fill("E2E Rajasthan");
    await aman.getByLabel("From").fill("Delhi");
    await aman.getByLabel("To").fill("Udaipur");
    await aman.getByLabel("Start date").fill(dateOnly(fiveDaysAgo));
    await aman.getByLabel("End date").fill(dateOnly(tomorrow));
    await aman.getByLabel("Your name").fill("Aman");
    await aman.getByRole("dialog").getByRole("button", { name: "Create trip" }).click();
    await aman.waitForURL(/\/trip\/[0-9a-f-]+/);
    const tripUrl = aman.url();

    // Get join code from People tab
    await aman.getByRole("button", { name: "People" }).click();
    const codeText = (await aman.locator("div.font-mono").first().innerText()).trim();
    expect(codeText).toMatch(/^[A-Z0-9]{6}$/);

    // 2. Riya joins via /join/CODE (early member)
    await riya.goto(`/join/${codeText}`);
    await expect(riya.getByText("E2E Rajasthan")).toBeVisible();
    await riya.getByLabel(/Your name/i).fill("Riya");
    await riya.getByRole("button", { name: "Join trip" }).click();
    await riya.waitForURL(tripUrl);

    // Aman switches to Route tab
    await aman.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: "Route" }).click();
    await riya.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: "Route" }).click();

    // Aman adds Jaipur after Delhi
    await aman.getByRole("button", { name: "Add a stop between Delhi and Udaipur" }).click();
    await aman.getByLabel("Place").fill("Jaipur");
    await aman.getByRole("dialog").getByRole("button", { name: "Add stop" }).click();
    await expect(aman.getByRole("heading", { name: "Jaipur" })).toBeVisible();

    // Aman changes Delhi -> Jaipur travel mode to Train (E9)
    await aman.getByRole("group", { name: "Travel mode from Delhi" }).getByRole("button", { name: "Train" }).click();
    await expect(aman.getByRole("group", { name: "Travel mode from Delhi" }).getByRole("button", { name: "Train" })).toHaveAttribute("aria-pressed", "true");

    // Aman inserts Ajmer between Jaipur and Udaipur (E8)
    await aman.getByRole("button", { name: "Add a stop between Jaipur and Udaipur" }).click();
    await aman.getByLabel("Place").fill("Ajmer");
    await aman.getByRole("dialog").getByRole("button", { name: "Add stop" }).click();
    await expect(aman.getByRole("heading", { name: "Ajmer" })).toBeVisible();

    // Riya sees Jaipur, Ajmer, and Train mode automatically via polling (no reload) (E8, E9, R6, R11)
    await expect(riya.getByRole("heading", { name: "Jaipur" })).toBeVisible({ timeout: 10000 });
    await expect(riya.getByRole("heading", { name: "Ajmer" })).toBeVisible({ timeout: 10000 });
    await expect(riya.getByRole("group", { name: "Travel mode from Delhi" }).getByRole("button", { name: "Train" })).toHaveAttribute("aria-pressed", "true");

    // Verify order: Delhi -> Jaipur -> Ajmer -> Udaipur
    const stopOrder = await riya.locator("ol li h3").allInnerTexts();
    expect(stopOrder).toEqual(["Delhi", "Jaipur", "Ajmer", "Udaipur"]);

    // 3. E7: Simultaneous edits on Jaipur stop trigger optimistic lock conflict while preserving input
    await aman.getByRole("button", { name: "Edit Jaipur" }).click();
    await riya.getByRole("button", { name: "Edit Jaipur" }).click();

    await aman.getByLabel("Notes").fill("Aman note");
    await aman.getByRole("dialog").getByRole("button", { name: "Save changes" }).click();
    await expect(aman.getByRole("dialog")).toBeHidden();
    await expect(aman.getByText("Aman note")).toBeVisible();

    await riya.getByLabel("Notes").fill("Riya preserved note");
    await riya.getByRole("dialog").getByRole("button", { name: "Save changes" }).click();
    await expect(riya.getByRole("dialog").getByRole("alert")).toContainText(/Someone else just changed this/i);
    await expect(riya.getByLabel("Notes")).toHaveValue("Riya preserved note");
    await riya.getByRole("button", { name: /Load the latest version/i }).click();
    await expect(riya.getByLabel("Notes")).toHaveValue("Aman note");
    await riya.getByRole("dialog").getByRole("button", { name: "Close" }).click();

    // 4. Add Day 2 expense (before Neha joins!)
    const twoDaysAgo = new Date(now.getTime() - 2 * 86400000);
    await aman.getByRole("button", { name: "Expenses" }).click();
    await aman.getByRole("button", { name: /Add expense/i }).click();
    await aman.getByLabel(/Amount/i).fill("2000");
    await aman.getByLabel(/What for/i).fill("Day 2 Dinner");
    await aman.getByLabel(/Date & time/i).fill(formatLocalInput(twoDaysAgo));
    await aman.getByRole("dialog").getByRole("button", { name: "Add expense" }).click();
    await expect(aman.getByRole("dialog")).toBeHidden();
    await expect(aman.getByRole("button", { name: /Day 2 Dinner/i })).toBeVisible();

    // 5. E1: Neha joins MID-TRIP (now) -> not charged for Day 2 Dinner
    await neha.goto(`/join/${codeText}`);
    await neha.getByLabel(/Your name/i).fill("Neha");
    await neha.getByRole("button", { name: "Join trip" }).click();
    await neha.waitForURL(tripUrl);

    // Wait for Aman to see Neha in Expenses sheet
    await aman.getByRole("button", { name: "People" }).click();
    await expect(aman.getByText("Neha")).toBeVisible({ timeout: 10000 });

    // Aman opens Add expense dated 2 days ago -> Neha must be greyed out ("Joined after this date"), and Admin can override (R14)
    await aman.getByRole("button", { name: "Expenses" }).click();
    await aman.getByRole("button", { name: "Add expense" }).click();
    await aman.getByLabel(/Date & time/i).fill(formatLocalInput(twoDaysAgo));
    await expect(aman.locator("li", { hasText: "Neha" }).getByText(/Joined after this date/i)).toBeVisible();
    await aman.getByLabel("Include Neha").check();
    await expect(aman.getByRole("dialog").getByText("Admin override")).toBeVisible();
    await aman.getByRole("dialog").getByRole("button", { name: "Close" }).click();

    // E5 + R13: Add Rs 1000 expense now split among Aman, Riya, Neha -> 333.34, 333.33, 333.33; check Exact mismatch error first
    await aman.getByRole("button", { name: "Add expense" }).click();
    await aman.getByLabel(/Amount/i).fill("1000");
    await aman.getByLabel(/What for/i).fill("Safari 3-way");
    await aman.getByRole("dialog").getByRole("button", { name: "Exact" }).click();
    await aman.getByLabel("Amount for Aman").fill("400");
    await expect(aman.getByRole("dialog")).toContainText(/Left to assign/i);
    await expect(aman.getByRole("dialog").getByRole("button", { name: "Add expense" })).toBeDisabled();
    await aman.getByRole("dialog").getByRole("button", { name: "Equal", exact: true }).click();
    await expect(aman.getByRole("dialog")).toContainText(/333\.34/);
    await expect(aman.getByRole("dialog")).toContainText(/333\.33/);
    await aman.getByRole("dialog").getByRole("button", { name: "Add expense" }).click();
    await expect(aman.getByRole("dialog")).toBeHidden();
    await expect(aman.getByRole("button", { name: /Safari 3-way/i })).toBeVisible();

    // E3: Expense split among only Aman and Neha (exclude Riya) -> Riya's balance unaffected
    await aman.getByRole("button", { name: "Add expense" }).click();
    await aman.getByLabel(/Amount/i).fill("600");
    await aman.getByLabel(/What for/i).fill("Museum Aman+Neha");
    await aman.getByLabel("Include Riya").uncheck();
    await aman.getByRole("dialog").getByRole("button", { name: "Add expense" }).click();
    await expect(aman.getByRole("dialog")).toBeHidden();
    await expect(aman.getByRole("button", { name: /Museum Aman\+Neha/i })).toBeVisible();

    // Verify E1, E3, E4, E5 exact math in Balances tab:
    // Day 2 Dinner (2000): Aman only (both Riya & Neha joined later) -> Aman share 2000
    // Safari 3-way (1000): Aman + Riya + Neha -> 333.34 / 333.33 / 333.33 (by sorted UUID)
    // Museum (600): Aman + Neha only -> Aman 300, Neha 300, Riya excluded (E3)
    // Aman paid 3600, own share ~2633.33 => gets back ~966.67 (own share not owed to self, E4)
    await aman.getByRole("button", { name: "Balances" }).click();
    await expect(aman.locator("li", { hasText: "Paid" }).filter({ hasText: "Aman" })).toContainText(/Paid ₹3,600 · Share ₹2,633\.3[34]/);
    await expect(aman.locator("li", { hasText: "Paid" }).filter({ hasText: "Aman" })).toContainText(/₹966\.6[67]gets back/);
    await expect(aman.locator("li", { hasText: "Paid" }).filter({ hasText: "Riya" })).toContainText(/Share ₹333\.3[34]/);
    await expect(aman.locator("li", { hasText: "Paid" }).filter({ hasText: "Neha" })).toContainText(/Share ₹633\.3[34]/);

    // 6. E2 + R4: Admin marks Riya as left, verifies Riya is excluded from later expenses, then reactivates Riya
    await aman.getByRole("button", { name: "People" }).click();
    const riyaRow = aman.locator("li", { hasText: "Riya" });
    await riyaRow.getByRole("button", { name: "Manage" }).click();
    const leaveAt = new Date(now.getTime() + 120_000);
    const afterLeave = new Date(now.getTime() + 300_000);
    await aman.locator('input[type="datetime-local"]').first().fill(formatLocalInput(leaveAt));
    await aman.getByRole("button", { name: "Mark as left" }).click();
    await expect(aman.getByRole("button", { name: "Mark active again" })).toBeVisible();
    await aman.getByRole("dialog").getByRole("button", { name: "Close" }).click();

    await aman.getByRole("button", { name: "Expenses" }).click();
    await aman.getByRole("button", { name: "Add expense" }).click();
    await aman.getByLabel(/Amount/i).fill("400");
    await aman.getByLabel(/What for/i).fill("Post-exit snacks");
    await aman.getByLabel(/Date & time/i).fill(formatLocalInput(afterLeave));
    await expect(aman.locator("li", { hasText: "Riya" }).getByText(/Left before this date/i)).toBeVisible();
    await aman.getByRole("dialog").getByRole("button", { name: "Add expense" }).click();
    await expect(aman.getByRole("dialog")).toBeHidden();

    // Riya's balance must remain ₹333.33/34 (not charged for Post-exit snacks)
    await aman.getByRole("button", { name: "Balances" }).click();
    await expect(aman.locator("li", { hasText: "Paid" }).filter({ hasText: "Riya" })).toContainText(/Share ₹333\.3[34]/);

    await aman.getByRole("button", { name: "People" }).click();
    await aman.locator("li", { hasText: "Riya" }).getByRole("button", { name: "Manage" }).click();
    await aman.getByRole("button", { name: "Mark active again" }).click();
    await expect(aman.getByRole("button", { name: "Mark active again" })).toBeHidden();
    await aman.getByRole("dialog").getByRole("button", { name: "Close" }).click();

    // 7. Close trip -> locks UI & server writes, then Reopen
    await aman.getByRole("button", { name: "Summary" }).click();
    await aman.getByRole("button", { name: "Close trip" }).click();
    await aman.getByRole("button", { name: "Yes, close trip" }).click();
    await expect(aman.getByText("Trip closed")).toBeVisible();
    await expect(aman.getByText("Settlement plan")).toBeVisible();

    // Verify closed-trip server enforcement via direct API call from Riya's context
    const tripId = tripUrl.split("/trip/")[1]!.split("#")[0]!;
    const closedRes = await ctxRiya.request.post("/api/action", {
      data: { type: "addStop", tripId, name: "Blocked", afterStopId: null },
    });
    expect(closedRes.status()).toBe(409);

    // Reopen works
    await aman.getByRole("button", { name: "Reopen" }).click();
    await expect(aman.getByText("Trip in progress")).toBeVisible();

    await ctxAman.close();
    await ctxRiya.close();
    await ctxNeha.close();
  });

  test("circular debts A->B->C->A collapse to zero transfers (E6)", async ({ browser }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const ctxC = await browser.newContext();
    const a = await ctxA.newPage();
    const b = await ctxB.newPage();
    const c = await ctxC.newPage();

    const today = dateOnly(new Date());
    await a.goto("/");
    await a.getByRole("button", { name: /Create a trip/i }).click();
    await a.getByLabel("Trip name").fill("Circle E6");
    await a.getByLabel("From").fill("A");
    await a.getByLabel("To").fill("B");
    await a.getByLabel("Start date").fill(today);
    await a.getByLabel("End date").fill(today);
    await a.getByLabel("Your name").fill("Alice");
    await a.getByRole("dialog").getByRole("button", { name: "Create trip" }).click();
    await a.waitForURL(/\/trip\/[0-9a-f-]+/);
    const tripId = a.url().split("/trip/")[1]!.split("#")[0]!;

    await a.getByRole("button", { name: "People" }).click();
    const code = (await a.locator("div.font-mono").first().innerText()).trim();

    await b.goto(`/join/${code}`);
    await b.getByLabel(/Your name/i).fill("Bob");
    await b.getByRole("button", { name: "Join trip" }).click();
    await b.waitForURL(/\/trip\//);

    await c.goto(`/join/${code}`);
    await c.getByLabel(/Your name/i).fill("Cara");
    await c.getByRole("button", { name: "Join trip" }).click();
    await c.waitForURL(/\/trip\//);

    // Fetch member IDs from state API and create circular 500-rupee exact debts via /api/action
    const st = await (await ctxA.request.get(`/api/state?tripId=${tripId}`)).json();
    const members: { id: string; displayName: string }[] = st.data.members;
    const idOf = (n: string) => members.find((m) => m.displayName === n)!.id;
    const nowIso = new Date().toISOString();

    for (const [title, payer, ower] of [
      ["A pays for B", "Alice", "Bob"],
      ["B pays for C", "Bob", "Cara"],
      ["C pays for A", "Cara", "Alice"],
    ] as const) {
      const r = await ctxA.request.post("/api/action", {
        data: {
          type: "saveExpense",
          tripId,
          title,
          amountMinor: 50000,
          category: "food",
          splitType: "exact",
          expenseDate: nowIso,
          paidBy: idOf(payer),
          participants: [idOf(ower)],
          exact: { [idOf(ower)]: 50000 },
        },
      });
      expect(r.status()).toBe(200);
    }

    await a.getByRole("button", { name: "Balances" }).click();
    await expect(a.getByText(/Everyone is settled/i)).toBeVisible({ timeout: 10000 });

    await ctxA.close();
    await ctxB.close();
    await ctxC.close();
  });

  test("Trip Memories: photo & video upload, stop filtering, lightbox, authorization & cross-trip guard", async ({ browser }) => {
    const ctxAdmin = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const ctxMember = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const ctxOutsider = await browser.newContext();
    const adminPage = await ctxAdmin.newPage();
    const memberPage = await ctxMember.newPage();

    const today = dateOnly(new Date());
    await adminPage.goto("/");
    await adminPage.getByRole("button", { name: /Create a trip/i }).click();
    await adminPage.getByLabel("Trip name").fill("Memories Test Trip");
    await adminPage.getByLabel("From").fill("Delhi");
    await adminPage.getByLabel("To").fill("Jaipur");
    await adminPage.getByLabel("Start date").fill(today);
    await adminPage.getByLabel("End date").fill(today);
    await adminPage.getByLabel("Your name").fill("Aman");
    await adminPage.getByRole("dialog").getByRole("button", { name: "Create trip" }).click();
    await adminPage.waitForURL(/\/trip\/[0-9a-f-]+/);
    const tripId = adminPage.url().split("/trip/")[1]!.split("#")[0]!;

    await adminPage.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: "People" }).click();
    const code = (await adminPage.locator("div.font-mono").first().innerText()).trim();

    await memberPage.goto(`/join/${code}`);
    await memberPage.getByLabel(/Your name/i).fill("Riya");
    await memberPage.getByRole("button", { name: "Join trip" }).click();
    await memberPage.waitForURL(/\/trip\//);

    // Go to Memories tab
    await adminPage.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: "Memories" }).click();
    await expect(adminPage.getByText("No trip memories yet")).toBeVisible();

    // Generate real valid PNG & real playable WebM video in browser context
    const mediaFixtures = await adminPage.evaluate(async () => {
      const canvas = document.createElement("canvas");
      canvas.width = 160;
      canvas.height = 120;
      const ctx = canvas.getContext("2d")!;
      ctx.fillStyle = "#4f46e5";
      ctx.fillRect(0, 0, 160, 120);
      ctx.fillStyle = "#f97316";
      ctx.fillRect(20, 20, 120, 80);
      const pngBlob = await new Promise<Blob>((r) => canvas.toBlob((b) => r(b!), "image/png"));
      const pngBytes = Array.from(new Uint8Array(await pngBlob.arrayBuffer()));

      const stream = canvas.captureStream(10);
      const rec = new MediaRecorder(stream, { mimeType: "video/webm" });
      const chunks: BlobPart[] = [];
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.start();
      await new Promise((r) => setTimeout(r, 350));
      ctx.fillStyle = "#10b981";
      ctx.fillRect(40, 40, 80, 40);
      await new Promise((r) => setTimeout(r, 250));
      await new Promise<void>((resolve) => { rec.onstop = () => resolve(); rec.stop(); });
      const webmBlob = new Blob(chunks, { type: "video/webm" });
      const webmBytes = Array.from(new Uint8Array(await webmBlob.arrayBuffer()));
      return { pngBytes, webmBytes };
    });
    const pngBuffer = Buffer.from(mediaFixtures.pngBytes);
    const realWebm = Buffer.from(mediaFixtures.webmBytes);

    // Admin uploads photo + real video tagged to Jaipur
    await adminPage.getByRole("button", { name: /Add photos \/ videos/i }).click();
    const dialog = adminPage.getByRole("dialog");
    await dialog.locator('input[type="file"][multiple]').setInputFiles([
      { name: "jaipur-fort.png", mimeType: "image/png", buffer: pngBuffer },
      { name: "jaipur-clip.webm", mimeType: "video/webm", buffer: realWebm },
    ]);
    await dialog.getByLabel("Default route stop").selectOption({ label: "Jaipur" });
    await dialog.locator('input[placeholder*="caption"]').first().fill("Sunset at Amber Fort");
    await dialog.locator('input[placeholder*="caption"]').nth(1).fill("Drive into Jaipur");
    await dialog.getByRole("button", { name: /Upload 2 memories/i }).click();
    await expect(dialog).toBeHidden({ timeout: 20_000 });

    await expect(adminPage.getByText("Sunset at Amber Fort")).toBeVisible();
    await expect(adminPage.getByText("Drive into Jaipur")).toBeVisible();
    await assertNoHorizontalScroll(adminPage);

    // Refresh page and verify persistence + real image & video rendering
    await adminPage.reload();
    await adminPage.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: "Memories" }).click();
    await expect(adminPage.getByText("Sunset at Amber Fort")).toBeVisible({ timeout: 10_000 });
    await expect.poll(
      async () => adminPage.locator('img[alt="Sunset at Amber Fort"]').evaluate((el: HTMLImageElement) => el.complete && el.naturalWidth > 0),
      { timeout: 15_000 },
    ).toBe(true);

    // Filter by Delhi (0) vs Jaipur (2)
    await adminPage.getByRole("tab", { name: /Delhi/i }).click();
    await expect(adminPage.getByText("No memories at Delhi yet")).toBeVisible();
    await adminPage.getByRole("tab", { name: /Jaipur/i }).click();
    await expect(adminPage.getByText("Sunset at Amber Fort")).toBeVisible();

    // Switch to Gallery view & open Lightbox for photo and video
    await adminPage.getByRole("button", { name: "Gallery" }).click();
    await adminPage.getByRole("button", { name: /Drive into Jaipur/i }).click();
    const viewer = adminPage.getByRole("dialog", { name: "Memory viewer" });
    await expect(viewer).toBeVisible();
    const videoCanPlay = await viewer.locator("video").evaluate((v: HTMLVideoElement) => {
      return new Promise<boolean>((resolve) => {
        if (v.readyState >= 1) return resolve(true);
        const t = setTimeout(() => resolve(v.readyState >= 1), 6000);
        v.onloadedmetadata = () => { clearTimeout(t); resolve(true); };
        v.onerror = () => { clearTimeout(t); resolve(false); };
      });
    });
    expect(videoCanPlay).toBe(true);
    await adminPage.getByRole("button", { name: "Close viewer" }).click();

    // Member (Riya) sees uploaded memories, can open video viewer, and CANNOT delete Aman's memory via API (403)
    await memberPage.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: "Memories" }).click();
    await expect(memberPage.getByText("Sunset at Amber Fort")).toBeVisible({ timeout: 10_000 });

    const memListRes = await ctxMember.request.get(`/api/memories?tripId=${tripId}`);
    expect(memListRes.status()).toBe(200);
    const memList = await memListRes.json();
    const firstMemoryId = memList.data.items[0].id;

    // Non-admin member cannot delete another member's memory
    const forbiddenDel = await ctxMember.request.delete(`/api/memories?tripId=${tripId}&memoryId=${firstMemoryId}`);
    expect(forbiddenDel.status()).toBe(403);

    // Outsider cannot read memories for this trip
    const outsiderRes = await ctxOutsider.request.get(`/api/memories?tripId=${tripId}`);
    expect(outsiderRes.status()).toBe(403);

    // Admin CAN delete their memory
    const okDel = await ctxAdmin.request.delete(`/api/memories?tripId=${tripId}&memoryId=${firstMemoryId}`);
    expect(okDel.status()).toBe(200);

    await ctxAdmin.close();
    await ctxMember.close();
    await ctxOutsider.close();
  });

  test("Trip Chat: persistent messages, live multi-user sync, trip-aware system messages, and access guard", async ({ browser }) => {
    const ctxAman = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const ctxRiya = await browser.newContext({ viewport: { width: 390, height: 844 } });
    const ctxOutsider = await browser.newContext();
    const aman = await ctxAman.newPage();
    const riya = await ctxRiya.newPage();

    const today = dateOnly(new Date());
    await aman.goto("/");
    await aman.getByRole("button", { name: /Create a trip/i }).click();
    await aman.getByLabel("Trip name").fill("Chat Test Trip");
    await aman.getByLabel("From").fill("Delhi");
    await aman.getByLabel("To").fill("Jaipur");
    await aman.getByLabel("Start date").fill(today);
    await aman.getByLabel("End date").fill(today);
    await aman.getByLabel("Your name").fill("Aman");
    await aman.getByRole("dialog").getByRole("button", { name: "Create trip" }).click();
    await aman.waitForURL(/\/trip\/[0-9a-f-]+/);
    const tripId = aman.url().split("/trip/")[1]!.split("#")[0]!;

    await aman.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: "People" }).click();
    const code = (await aman.locator("div.font-mono").first().innerText()).trim();

    await riya.goto(`/join/${code}`);
    await riya.getByLabel(/Your name/i).fill("Riya");
    await riya.getByRole("button", { name: "Join trip" }).click();
    await riya.waitForURL(/\/trip\//);

    // Both open Chat tab
    await aman.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: "Chat" }).click();
    await riya.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: "Chat" }).click();
    await assertNoHorizontalScroll(riya);

    // System message for Riya joining should appear
    await expect(aman.getByText(/Riya joined the trip/i)).toBeVisible({ timeout: 10_000 });

    // Aman sends a chat message -> appears in Riya's view automatically without reload
    await aman.getByLabel("Message input").fill("Train leaves at 6 AM from platform 2!");
    await aman.getByRole("button", { name: "Send message" }).click();
    await expect(aman.getByText("Train leaves at 6 AM from platform 2!")).toBeVisible();
    await expect(riya.getByText("Train leaves at 6 AM from platform 2!")).toBeVisible({ timeout: 10_000 });

    // Riya replies -> persists across reload
    await riya.getByLabel("Message input").fill("Got it, reaching early!");
    await riya.getByRole("button", { name: "Send message" }).click();
    await expect(aman.getByText("Got it, reaching early!")).toBeVisible({ timeout: 10_000 });
    await riya.reload();
    await riya.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: "Chat" }).click();
    await expect(riya.getByText("Got it, reaching early!")).toBeVisible();

    // Outsider cannot read or post to chat
    const outRead = await ctxOutsider.request.get(`/api/chat?tripId=${tripId}`);
    expect(outRead.status()).toBe(403);
    const outPost = await ctxOutsider.request.post("/api/chat", { data: { tripId, message: "Hack" } });
    expect(outPost.status()).toBe(403);

    // Pagination check: post 42 messages via API and verify "Load earlier messages" works
    for (let i = 1; i <= 42; i++) {
      const r = await ctxAman.request.post("/api/chat", { data: { tripId, message: `History msg ${i}` } });
      expect(r.status()).toBe(201);
    }
    await aman.reload();
    await aman.getByRole("navigation", { name: "Trip sections" }).getByRole("button", { name: "Chat" }).click();
    await expect(aman.getByText("History msg 42")).toBeVisible({ timeout: 10_000 });
    await expect(aman.getByRole("button", { name: /Load earlier messages/i })).toBeVisible();
    await aman.getByRole("button", { name: /Load earlier messages/i }).click();
    await expect(aman.getByText("Got it, reaching early!")).toBeVisible({ timeout: 10_000 });

    await ctxAman.close();
    await ctxRiya.close();
    await ctxOutsider.close();
  });
});
