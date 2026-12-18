import express from "express";
import pool from "../db.js";

const router = express.Router();
const sortColumns = ["L_SystemPrice", "ListingContractDate", "LM_Int2_3", "L_Keyword2"];

// Reject blank strings before Number() can turn them into a valid zero.
function validNumber(value) {
  return typeof value === "string" &&
    value.trim() !== "" &&
    Number.isFinite(Number(value)) &&
    Number(value) >= 0;
}

router.get("/", async (req, res) => {
  const limit = Number(req.query.limit ?? 20);
  const offset = Number(req.query.offset ?? 0);

  const city = req.query.city;
  const zipcode = req.query.zipcode;
  const minPrice = req.query.minPrice;
  const maxPrice = req.query.maxPrice;
  const beds = req.query.beds;
  const baths = req.query.baths;
  const sortBy = req.query.sortBy;
  const sortOrder = req.query.sortOrder ?? "asc";

  if (sortBy !== undefined && !sortColumns.includes(sortBy)) {
    return res.status(400).json({ error: `sortBy must be one of: ${sortColumns.join(", ")}` });
  }
  if (typeof sortOrder !== "string" || !["asc", "desc"].includes(sortOrder.toLowerCase())) {
    return res.status(400).json({ error: "sortOrder must be asc or desc" });
  }
  // SQL placeholders cannot represent column names; only validated sort options go here.
  // The extra IDs keep equal sort values in a consistent order across pages.
  const orderBy = sortBy
    ? `${sortBy} ${sortOrder.toUpperCase()}, L_ListingID ASC, id ASC`
    : "L_ListingID";

  if ((req.query.limit !== undefined && !validNumber(req.query.limit)) ||
      !Number.isSafeInteger(limit) || limit < 1 || limit > 100) {
    return res.status(400).json({ error: "limit must be an integer between 1 and 100" });
  }

  if ((req.query.offset !== undefined && !validNumber(req.query.offset)) ||
      !Number.isSafeInteger(offset)) {
    return res.status(400).json({ error: "offset must be a positive whole integer" });
  }

  if (city !== undefined &&
      (typeof city !== "string" || !city.trim() || city.length > 100)) {
    return res.status(400).json({ error: "city cannot be empty (max 100 characters)" });
  }

  if (zipcode !== undefined &&
      (typeof zipcode !== "string" || !/^\d{5}(-\d{4})?$/.test(zipcode.trim()))) {
    return res.status(400).json({ error: "zipcode must be a valid US ZIP code" });
  }

  const numericFilters = { minPrice, maxPrice, beds, baths };

  for (const [name, value] of Object.entries(numericFilters)) {
    if (value !== undefined && !validNumber(value)) {
      return res.status(400).json({
        error: `${name} must be a valid, positive number`
      });
    }
  }

  if (beds !== undefined && !Number.isSafeInteger(Number(beds))) {
    return res.status(400).json({ error: "beds must be a whole number" });
  }

  if (minPrice !== undefined && maxPrice !== undefined &&
      Number(minPrice) > Number(maxPrice)) {
    return res.status(400).json({
      error: "minPrice cannot be greater than maxPrice"
    });
  }

  // Keep values in the same order as their placeholders and out of the SQL text.
  const conditions = [];
  const values = [];

  if (city !== undefined) {
    // Imported city names have inconsistent casing and surrounding spaces.
    conditions.push("LOWER(TRIM(L_City)) = LOWER(TRIM(?))");
    values.push(city);
  }

  if (zipcode !== undefined) {
    conditions.push("L_Zip = ?");
    values.push(zipcode);
  }

  if (minPrice !== undefined) {
    conditions.push("L_SystemPrice >= ?");
    values.push(Number(minPrice));
  }

  if (maxPrice !== undefined) {
    conditions.push("L_SystemPrice <= ?");
    values.push(Number(maxPrice));
  }

  if (beds !== undefined) {
    conditions.push("L_Keyword2 >= ?");
    values.push(Number(beds));
  }

  if (baths !== undefined) {
    conditions.push("LM_Dec_3 >= ?");
    values.push(Number(baths));
  }

  const where = conditions.length
    ? `WHERE ${conditions.join(" AND ")}`
    : "";

  try {
    // Use the same filters for both queries so total describes the whole result set.
    const [[{ total }]] = await pool.execute(
      `SELECT COUNT(*) AS total FROM rets_property ${where}`,
      values
    );

    const [results] = await pool.execute(
      `SELECT L_ListingID, L_Address, L_City, L_State, L_SystemPrice,
              L_Photos, L_Keyword2, LM_Dec_3, LM_Int2_3
       FROM rets_property
       ${where}
       ORDER BY ${orderBy}
       LIMIT ? OFFSET ?`,
      [...values, limit, offset]
    );

    res.json({ total, limit, offset, results });
  } catch (error) {
    console.error("Failed to fetch properties:", error.message);
    res.status(500).json({ error: "Failed to retrieve properties" });
  }
});

// Both tables use VARCHAR(255); preserve leading zeros and alphanumeric IDs.
router.param("listingId", (req, res, next, listingId) => {
  if (!/^[A-Za-z0-9_-]{1,255}$/.test(listingId)) {
    return res.status(400).json({
      error: "listingId must contain 1 to 255 letters, digits, underscores, or hyphens"
    });
  }
  next();
});

router.get("/:listingId/openhouses", async (req, res) => {
  const [properties] = await pool.execute(
    "SELECT L_ListingID FROM rets_property WHERE L_ListingID = ? LIMIT 1",
    [req.params.listingId]
  );

  if (properties.length === 0) {
    return res.status(404).json({ error: "Property not found" });
  }

  const [events] = await pool.execute(
    `SELECT * FROM rets_openhouse WHERE L_ListingID = ?
     ORDER BY OpenHouseDate ASC, OH_StartTime ASC, id ASC`,
    [req.params.listingId]
  );
  res.json(events);
});

router.get("/:listingId", async (req, res) => {
  const [properties] = await pool.execute(
    "SELECT * FROM rets_property WHERE L_ListingID = ? LIMIT 1",
    [req.params.listingId]
  );

  if (properties.length === 0) {
    return res.status(404).json({ error: "Property not found" });
  }
  res.json(properties[0]);
});

export default router;
