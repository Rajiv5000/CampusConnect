// CampusConnect Snowflake API
// Keep .env private. Never put Snowflake credentials in public/ JavaScript.
require("dotenv").config();
const express = require("express");
const cors = require("cors");
const snowflake = require("snowflake-sdk");
const path = require("path");

const app = express();
app.use(express.json({ limit: "100kb" }));
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || true }));
app.use(express.static(path.join(__dirname, "public")));

const required = ["SNOWFLAKE_ACCOUNT", "SNOWFLAKE_USER", "SNOWFLAKE_PASSWORD", "SNOWFLAKE_WAREHOUSE", "SNOWFLAKE_DATABASE", "SNOWFLAKE_SCHEMA"];
for (const key of required) {
  if (!process.env[key]) {
    console.error(`Missing required environment variable: ${key}`);
    process.exit(1);
  }
}

const connection = snowflake.createConnection({
  account: process.env.SNOWFLAKE_ACCOUNT,
  username: process.env.SNOWFLAKE_USER,
  password: process.env.SNOWFLAKE_PASSWORD,
  warehouse: process.env.SNOWFLAKE_WAREHOUSE,
  database: process.env.SNOWFLAKE_DATABASE,
  schema: process.env.SNOWFLAKE_SCHEMA,
  role: process.env.SNOWFLAKE_ROLE || undefined
});

let connectionPromise;

function connect() {
  if (!connectionPromise) {
    connectionPromise = new Promise((resolve, reject) => {
      connection.connect((err, conn) => {
        if (err) reject(err);
        else resolve(conn);
      });
    });
  }

  return connectionPromise;
}

function execute(sqlText, binds = []) {
  return connect().then(() => new Promise((resolve, reject) => {
    connection.execute({
      sqlText,
      binds,
      complete: (err, stmt, rows) => {
        if (err) reject(err);
        else resolve(rows || []);
      }
    });
  }));
}
const allowedTypes = new Set(["Lost", "Found"]);
const allowedCategories = new Set(["Electronics", "Accessories", "Books & Notes", "ID & Cards", "Bags", "Other"]);

app.get("/api/health", async (_req, res) => {
  try {
    const rows = await execute("SELECT CURRENT_DATABASE() AS DB, CURRENT_SCHEMA() AS SCHEMA");
    res.json({ ok: true, snowflake: rows[0] });
  } catch (err) {
    console.error("Health check failed:", err.message);
    res.status(503).json({ ok: false, error: "Snowflake connection failed. Check server configuration." });
  }
});

app.get("/api/items", async (_req, res) => {
  try {
    const rows = await execute(`
      SELECT ITEM_ID, ITEM_NAME, ITEM_TYPE, CATEGORY, LOCATION,
             DESCRIPTION, STATUS, CONTACT, CREATED_AT
      FROM CAMPUS_ITEMS
      ORDER BY CREATED_AT DESC
      LIMIT 200
    `);
    res.json(rows.map(r => ({
      id: Number(r.ITEM_ID),
      name: r.ITEM_NAME,
      kind: r.ITEM_TYPE,
      category: r.CATEGORY,
      location: r.LOCATION,
      description: r.DESCRIPTION,
      resolved: r.STATUS === "RETURNED",
      contact: r.CONTACT || "",
      date: r.CREATED_AT ? new Date(r.CREATED_AT).toLocaleDateString() : "Recently",
      emoji: ({ "Electronics":"🎧", "Accessories":"🔑", "Books & Notes":"📓", "ID & Cards":"🪪", "Bags":"🎒", "Other":"📦" })[r.CATEGORY] || "📦"
    })));
  } catch (err) {
    console.error("Read items failed:", err.message);
    res.status(500).json({ error: "Could not load reports from Snowflake." });
  }
});

app.post("/api/items", async (req, res) => {
  const { name, kind, category, location, description, contact = "" } = req.body || {};
  if (typeof name !== "string" || name.trim().length < 2 || name.length > 100 ||
      !allowedTypes.has(kind) || !allowedCategories.has(category) ||
      typeof location !== "string" || location.trim().length < 2 || location.length > 100 ||
      typeof description !== "string" || description.trim().length < 2 || description.length > 500 ||
      typeof contact !== "string" || contact.length > 100) {
    return res.status(400).json({ error: "Please provide valid item details." });
  }
  try {
    await execute(
      `INSERT INTO CAMPUS_ITEMS
       (ITEM_NAME, ITEM_TYPE, CATEGORY, LOCATION, DESCRIPTION, STATUS, CONTACT)
       VALUES (?, ?, ?, ?, ?, 'OPEN', ?)`,
      [name.trim(), kind, category, location.trim(), description.trim(), contact.trim()]
    );
    res.status(201).json({ ok: true });
  } catch (err) {
    console.error("Create item failed:", err.message);
    res.status(500).json({ error: "Could not save the report to Snowflake." });
  }
});

app.patch("/api/items/:id/return", async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id <= 0) return res.status(400).json({ error: "Invalid report ID." });
  try {
    await execute("UPDATE CAMPUS_ITEMS SET STATUS = 'RETURNED' WHERE ITEM_ID = ?", [id]);
    res.json({ ok: true });
  } catch (err) {
    console.error("Update item failed:", err.message);
    res.status(500).json({ error: "Could not update the report." });
  }
});

// Export Express app for Vercel
module.exports = app;

// Start local server when running npm start
if (require.main === module) {
  const port = Number(process.env.PORT || 3000);

  connect()
    .then(() => {
      console.log("Connected to Snowflake.");

      app.listen(port, () => {
        console.log(`CampusConnect running at http://localhost:${port}`);
      });
    })
    .catch(err => {
      console.error("Could not connect to Snowflake:", err.message);
      process.exit(1);
    });
}
