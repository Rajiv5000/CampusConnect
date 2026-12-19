# CampusConnect + Snowflake (quick hackathon setup)

## What this version does
- Saves new reports to Snowflake.
- Reads reports from Snowflake.
- Marks reports as returned in Snowflake.
- Keeps Snowflake credentials on the Node.js server, never in browser JavaScript.

## 1. Create the Snowflake table
1. Open Snowsight and open a Worksheet.
2. Select a role and warehouse that have permission to create/use the database, schema and table.
3. Paste and run `snowflake_setup.sql`.
4. If your account already has a warehouse, use its name instead of `COMPUTE_WH` in the server `.env`.

## 2. Configure the app
Install a current Node.js LTS release.
In this folder, open a terminal and run:

```bash
npm install
```

Copy `.env.example` to `.env` and fill in:
- `SNOWFLAKE_ACCOUNT`: account identifier from your Snowflake account details. Use the identifier expected by the Node.js driver; do not paste the full Snowsight browser URL.
- `SNOWFLAKE_USER`: your Snowflake username.
- `SNOWFLAKE_PASSWORD`: your password (for this short demo only; use key-pair/OAuth for a stronger deployment).
- `SNOWFLAKE_WAREHOUSE`: an existing warehouse you can use.
- `SNOWFLAKE_DATABASE=CAMPUS_DB`
- `SNOWFLAKE_SCHEMA=PUBLIC`

Do not share `.env`, screenshots containing secrets, or commit it to Git.

## 3. Add your existing frontend
Copy your existing `campusconnect.html` into `public/` and rename it `index.html`.
Then make the small JavaScript changes below so the UI talks to the API instead of localStorage.

### Replace the current item loading/persistence setup
Remove the `seedItems` array, the `try { ... localStorage ... }` initialization, and the old `persist()` function. Use:

```js
let items = [];
async function loadItems() {
  const response = await fetch("/api/items");
  if (!response.ok) throw new Error("Could not load reports");
  items = await response.json();
  render();
}
```

At the end of the script, replace the final `render();` with:

```js
loadItems().catch(err => {
  console.error(err);
  notify("Could not connect to Snowflake. Check the server and .env.");
});
```

### Update report form submit
Inside the existing `form.addEventListener("submit", ...)`, replace the block that creates an item, calls `persist()`, and renders with this:

```js
const payload = {
  kind: document.getElementById("kind").value,
  category,
  name: document.getElementById("itemName").value.trim(),
  description: document.getElementById("description").value.trim(),
  location: document.getElementById("location").value.trim(),
  contact: document.getElementById("contact").value.trim()
};
try {
  const response = await fetch("/api/items", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload)
  });
  if (!response.ok) throw new Error("Save failed");
  form.reset();
  closeModal();
  activeFilter = "All";
  document.querySelectorAll(".filter").forEach(b =>
    b.classList.toggle("active", b.dataset.filter === "All")
  );
  document.getElementById("search").value = "";
  await loadItems();
  notify("Report saved to Snowflake!");
} catch (err) {
  console.error(err);
  notify("Save failed. Check the API connection.");
}
```

Also change the event callback line to `form.addEventListener("submit", async e => {`.

### Update mark-returned handler
Inside `grid.addEventListener("click", ...)`, replace the current `if(resolve){...}` block with:

```js
if (resolve) {
  const id = Number(resolve.dataset.resolve);
  fetch(`/api/items/${id}/return`, { method: "PATCH" })
    .then(async response => {
      if (!response.ok) throw new Error("Update failed");
      await loadItems();
      notify("Updated in Snowflake!");
    })
    .catch(err => {
      console.error(err);
      notify("Could not update the report.");
    });
}
```

Remove all remaining calls to `persist()` and localStorage from the frontend. Keep the existing contact/details handler.

## 4. Run it
```bash
npm start
```
Open http://localhost:3000 (do not open the HTML file directly).
The `/api/health` endpoint should return `{ "ok": true, ... }` if the Snowflake connection works.

## 5. Quick verification
1. Open the dashboard.
2. Add a Lost report.
3. Refresh the page; the report should still appear.
4. In Snowsight, run:
   `SELECT * FROM CAMPUS_DB.PUBLIC.CAMPUS_ITEMS ORDER BY CREATED_AT DESC;`
5. Mark the report returned and verify STATUS becomes `RETURNED`.

## Demo talking point
"CampusConnect uses a Node.js API to securely connect the web interface to Snowflake. Each lost/found report is stored centrally, and Snowflake SQL powers our live dashboard insights."

## Time-saving fallback
If Snowflake account setup or network access takes too long, demo the existing localStorage prototype and show the SQL worksheet + intended architecture. Do not claim the browser prototype is writing to Snowflake unless you verified the row in Snowsight.

## Important
This is a hackathon prototype. Add proper authentication, rate limiting, validation, privacy controls and secure key-pair/OAuth authentication before any real deployment. Do not collect sensitive personal data; use demo contact details.
