import "dotenv/config";
import { performance } from "node:perf_hooks";
import pool from "../db.js";

const filters = [
  { name: "all-filters", where: "LOWER(TRIM(L_City)) = LOWER(TRIM(?)) AND L_Zip = ? AND L_SystemPrice >= ? AND L_SystemPrice <= ? AND L_Keyword2 >= ? AND LM_Dec_3 >= ?", values: ["Lake Arrowhead", "92352", 300000, 1000000, 3, 2] },
  { name: "city-price", where: "LOWER(TRIM(L_City)) = LOWER(TRIM(?)) AND L_SystemPrice >= ? AND L_SystemPrice <= ?", values: ["Lake Arrowhead", 300000, 1000000] },
  { name: "zip-price", where: "L_Zip = ? AND L_SystemPrice >= ? AND L_SystemPrice <= ?", values: ["92352", 300000, 1000000] }
];

try {
  const connection = await pool.getConnection();
  try {
    const [[{ version }]] = await connection.query("SELECT VERSION() AS version");
    const [[{ rows }]] = await connection.query("SELECT COUNT(*) AS `rows` FROM rets_property");
    const measurements = [];
    for (const filter of filters) {
      const countSQL = `SELECT COUNT(*) AS total FROM rets_property WHERE ${filter.where}`;
      const pageSQL = `SELECT L_ListingID, L_Address, L_City, L_State, L_SystemPrice,
        L_Photos, L_Keyword2, LM_Dec_3, LM_Int2_3 FROM rets_property
        WHERE ${filter.where} ORDER BY L_SystemPrice ASC, L_ListingID ASC, id ASC LIMIT ? OFFSET ?`;
      const pageValues = [...filter.values, 20, 0];
      const [countPlan] = await connection.execute(`EXPLAIN ${countSQL}`, filter.values);
      const [pagePlan] = await connection.execute(`EXPLAIN ${pageSQL}`, pageValues);
      const samples = [];
      let total;
      let results;
      for (let run = 0; run < 18; run++) {
        const start = performance.now();
        [[{ total }]] = await connection.execute(countSQL, filter.values);
        [results] = await connection.execute(pageSQL, pageValues);
        if (run >= 3) samples.push(performance.now() - start);
      }
      samples.sort((a, b) => a - b);
      measurements.push({
        ...filter, countPlan, pagePlan, total, listingIds: results.map(row => row.L_ListingID),
        medianMs: Number(samples[7].toFixed(3)), minMs: Number(samples[0].toFixed(3)),
        maxMs: Number(samples[14].toFixed(3))
      });
    }
    console.info(JSON.stringify({ version, rows, warmups: 3, samples: 15, measurements }, null, 2));
  } finally {
    connection.release();
  }
} finally {
  await pool.end();
}
