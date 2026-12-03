import { test, expect } from "@playwright/test";

const CLUSTER = process.env.KAFKITO_E2E_CLUSTER ?? "local";
// seed.sh leaves this group Empty with commits on e2e-walk-target only.
const GROUP = "e2e-idle-group";
const CONSUMED_TOPIC = "e2e-walk-target";
const OTHER_TOPIC = "e2e-walk-large";

const consumersPath = (topic: string) =>
  `/clusters/${encodeURIComponent(CLUSTER)}/topics/${encodeURIComponent(topic)}/consumers`;

// Read-only: the walk only looks at the seeded group.
test.describe("Topic consumers", () => {
  test("lists an Empty group on the topic it committed to", async ({ page }) => {
    await page.goto(consumersPath(CONSUMED_TOPIC));
    await expect(page.getByRole("link", { name: GROUP, exact: true })).toBeVisible();
  });

  test("does not list an Empty group on a topic it never committed to", async ({ page }) => {
    await page.goto(consumersPath(OTHER_TOPIC));
    await expect(page.getByText("No consumers", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: GROUP, exact: true })).toHaveCount(0);
  });
});
