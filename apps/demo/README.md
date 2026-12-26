# NIT Navigator browser demo

[Open the demo](https://nitkkr-navigator.pages.dev/) on a phone or desktop. No account is required.

## Try both sides of a request

1. In **Student**, scroll to **Quick actions** and select **Request document**.
2. Keep the sample details and select **Submit request**.
3. Select **Review as staff** and **Approve**.
4. Switch back to **Student** and open **Requests** to see the updated status.

To try another workflow, open **Attendance** and select **Show how to reach 75%**. On a phone, **More** opens the full menu.

## What runs in the browser

The demo shares attendance calculations, grade projections and approval transitions with [Navigator core](../../packages/core/src). The sample week starts on Monday, 26 October 2026. The timetable, records and policies are fictional. **Ask Navigator** searches handbook excerpts and notices locally and shows the source of each match.

The role switch is a simulation. Both views share changes in the same browser tab using session storage. Select **Demo → Reset demo** to start over. Use fictional details only. This build has no sign-in, shared database, generative AI, document issuance or outbound notifications. It does not submit applications to employers.

## Run locally

From the repository root, use Node.js 22 or 24 and pnpm 10. The example static server uses Python 3.

```sh
pnpm install --frozen-lockfile
pnpm --filter @nav/demo typecheck
pnpm --filter @nav/demo build
python3 -m http.server 8088 --bind 127.0.0.1 --directory apps/demo/dist
```

Open [localhost](http://127.0.0.1:8088/). The build bundles the sample data, campus illustration and local font into a static site. Serve only `apps/demo/dist` at the origin root. The build includes Cloudflare Pages headers and software credits.

For the full application and backend, see the [project setup](../../README.md#run-it-locally).
