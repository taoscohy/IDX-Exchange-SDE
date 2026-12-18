import { jest, test, expect, beforeEach } from "@jest/globals";
import request from "supertest";

const mockExecute = jest.fn();

jest.unstable_mockModule("../db.js", () => ({
  default: { execute: mockExecute }
}));

const { default: app } = await import("../app.js");
beforeEach(() => mockExecute.mockReset());

test("returns unfiltered properties with default pagination", async () => {
  const properties = [{ L_ListingID: "123", L_Address: "123 Test Street" }];
  mockExecute
    .mockResolvedValueOnce([[{ total: 1 }]])
    .mockResolvedValueOnce([properties]);

  const response = await request(app).get("/api/properties");

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ total: 1, limit: 20, offset: 0, results: properties });
  expect(mockExecute).toHaveBeenCalledTimes(2);
  expect(mockExecute).toHaveBeenNthCalledWith(
    1, expect.stringContaining("SELECT COUNT(*) AS total FROM rets_property"), []
  );
  expect(mockExecute).toHaveBeenNthCalledWith(
    2, expect.stringContaining("LIMIT ? OFFSET ?"), [20, 0]
  );
  expect(mockExecute.mock.calls[1][0]).toContain("ORDER BY L_ListingID");
  for (const [sql] of mockExecute.mock.calls) {
    expect(sql).not.toContain("WHERE");
  }
});

test.each([
  ["city", " iRvInE ", "LOWER(TRIM(L_City)) = LOWER(TRIM(?))", " iRvInE "],
  ["zipcode", "01234", "L_Zip = ?", "01234"],
  ["minPrice", "0", "L_SystemPrice >= ?", 0],
  ["maxPrice", "900000", "L_SystemPrice <= ?", 900000],
  ["beds", "3", "L_Keyword2 >= ?", 3],
  ["baths", "2.5", "LM_Dec_3 >= ?", 2.5]
])("applies %s=%s to both count and results", async (name, value, condition, boundValue) => {
  const properties = [{ L_ListingID: "123" }];
  mockExecute
    .mockResolvedValueOnce([[{ total: 1 }]])
    .mockResolvedValueOnce([properties]);

  const response = await request(app).get("/api/properties").query({ [name]: value });

  expect(response.status).toBe(200);
  expect(mockExecute).toHaveBeenCalledTimes(2);
  expect(mockExecute).toHaveBeenNthCalledWith(
    1, expect.stringContaining(`WHERE ${condition}`), [boundValue]
  );
  expect(mockExecute).toHaveBeenNthCalledWith(
    2, expect.stringContaining(`WHERE ${condition}`), [boundValue, 20, 0]
  );
});

test("combines all six filters and paginates only the results query", async () => {
  const properties = [{ L_ListingID: "123" }];
  mockExecute
    .mockResolvedValueOnce([[{ total: 12 }]])
    .mockResolvedValueOnce([properties]);

  const response = await request(app).get("/api/properties").query({
    city: "Irvine", zipcode: "92602", minPrice: 300000, maxPrice: 900000,
    beds: 3, baths: 2.5, limit: 5, offset: 10
  });
  const conditions = "WHERE LOWER(TRIM(L_City)) = LOWER(TRIM(?)) AND L_Zip = ? AND L_SystemPrice >= ? AND L_SystemPrice <= ? AND L_Keyword2 >= ? AND LM_Dec_3 >= ?";
  const values = ["Irvine", "92602", 300000, 900000, 3, 2.5];

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ total: 12, limit: 5, offset: 10, results: properties });
  expect(mockExecute).toHaveBeenCalledTimes(2);
  expect(mockExecute).toHaveBeenNthCalledWith(1, expect.stringContaining(conditions), values);
  expect(mockExecute).toHaveBeenNthCalledWith(2, expect.stringContaining(conditions), [...values, 5, 10]);
  expect(mockExecute.mock.calls[0][0]).not.toContain("LIMIT");
  expect(mockExecute.mock.calls[0][0]).not.toContain("OFFSET");
  expect(mockExecute.mock.calls[1][0]).toContain("LIMIT ? OFFSET ?");
});

test("returns an empty page beyond the results while preserving the total", async () => {
  mockExecute.mockResolvedValueOnce([[{ total: 3 }]]).mockResolvedValueOnce([[]]);

  const response = await request(app).get("/api/properties").query({ limit: 20, offset: 40 });

  expect(response.status).toBe(200);
  expect(response.body).toEqual({ total: 3, limit: 20, offset: 40, results: [] });
  expect(mockExecute).toHaveBeenCalledTimes(2);
  expect(mockExecute).toHaveBeenLastCalledWith(expect.stringContaining("LIMIT ? OFFSET ?"), [20, 40]);
});

test.each(["", "x".repeat(101)])(
  "rejects invalid city before querying (%p)", async city => {
    const response = await request(app).get("/api/properties").query({ city });

    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "city cannot be empty (max 100 characters)" });
    expect(mockExecute).not.toHaveBeenCalled();
  }
);

test("rejects an invalid ZIP code before querying", async () => {
  const response = await request(app).get("/api/properties").query({ zipcode: "1234" });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: "zipcode must be a valid US ZIP code" });
  expect(mockExecute).not.toHaveBeenCalled();
});

test.each([
  ["minPrice", ""],
  ["maxPrice", "abc"],
  ["beds", "-1"],
  ["baths", "abc"]
])("rejects invalid %s before querying (%p)", async (name, value) => {
  const response = await request(app).get("/api/properties").query({ [name]: value });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({ error: `${name} must be a valid, positive number` });
  expect(mockExecute).not.toHaveBeenCalled();
});

test.each([
  ["limit", "abc"],
  ["offset", "1.5"]
])("rejects invalid pagination %s before querying (%p)", async (name, value) => {
  const response = await request(app).get("/api/properties").query({ [name]: value });

  expect(response.status).toBe(400);
  expect(response.body).toEqual({
    error: name === "limit"
      ? "limit must be an integer between 1 and 100"
      : "offset must be a positive whole integer"
  });
  expect(mockExecute).not.toHaveBeenCalled();
});

test("price and bedroom filters work together", async () => {
  mockExecute
    .mockResolvedValueOnce([[{ total: 1 }]])
    .mockResolvedValueOnce([[{ L_ListingID: "123" }]]);

  const response = await request(app)
    .get("/api/properties")
    .query({ minPrice: 300000, beds: 3 });

  expect(response.status).toBe(200);
  expect(response.body.total).toBe(1);

  for (const column of ["L_Photos", "L_State", "L_Keyword2", "LM_Dec_3", "LM_Int2_3"]) {
    expect(mockExecute.mock.calls[1][0]).toContain(column);
  }

  expect(mockExecute).toHaveBeenNthCalledWith(
    1,
    expect.stringContaining("L_SystemPrice >= ? AND L_Keyword2 >= ?"),
    [300000, 3]
  );

  expect(mockExecute).toHaveBeenNthCalledWith(
    2,
    expect.stringContaining("L_SystemPrice >= ? AND L_Keyword2 >= ?"),
    [300000, 3, 20, 0]
  );
});

test.each(["L_SystemPrice", "ListingContractDate", "LM_Int2_3", "L_Keyword2"].flatMap(
  column => ["asc", "desc"].map(order => [column, order])
))("sorts by the whitelisted column %s %s with stable ties", async (sortBy, sortOrder) => {
  mockExecute.mockResolvedValueOnce([[{ total: 1 }]]).mockResolvedValueOnce([[{ L_ListingID: "123" }]]);
  const response = await request(app).get("/api/properties").query({ sortBy, sortOrder, city: " Irvine ", limit: 10, offset: 20 });
  expect(response.status).toBe(200);
  expect(mockExecute.mock.calls[0][0]).not.toContain("ORDER BY");
  expect(mockExecute).toHaveBeenLastCalledWith(
    expect.stringContaining(`ORDER BY ${sortBy} ${sortOrder.toUpperCase()}, L_ListingID ASC, id ASC`),
    [" Irvine ", 10, 20]
  );
});

test.each(["ListPrice", "L_SystemPrice; DROP TABLE rets_property"])(
  "rejects invalid sortBy before querying (%p)", async sortBy => {
    expect((await request(app).get("/api/properties").query({ sortBy })).status).toBe(400);
    expect(mockExecute).not.toHaveBeenCalled();
  }
);

test("rejects invalid sortOrder before querying", async () => {
  const response = await request(app).get("/api/properties").query({ sortBy: "L_SystemPrice", sortOrder: "sideways" });
  expect(response.status).toBe(400);
  expect(mockExecute).not.toHaveBeenCalled();
});

test.each([
  [{ sortBy: "L_SystemPrice" }, "ORDER BY L_SystemPrice ASC, L_ListingID ASC, id ASC"],
  [{ sortBy: "ListingContractDate", sortOrder: "DESC" }, "ORDER BY ListingContractDate DESC, L_ListingID ASC, id ASC"]
])("defaults to ascending sort and accepts uppercase direction (%p)", async (params, order) => {
  mockExecute.mockResolvedValueOnce([[{ total: 0 }]]).mockResolvedValueOnce([[]]);
  const response = await request(app).get("/api/properties").query(params);
  expect(response.status).toBe(200);
  expect(response.body).toEqual({ total: 0, limit: 20, offset: 0, results: [] });
  expect(mockExecute).toHaveBeenCalledTimes(2);
  expect(mockExecute.mock.calls[0][1]).toEqual([]);
  expect(mockExecute.mock.calls[1][1]).toEqual([20, 0]);
  expect(mockExecute.mock.calls[1][0]).toContain(order);
});

test("successful requests log a finite response time in milliseconds", async () => {
  const log = jest.spyOn(console, "info").mockImplementation(() => {});
  try {
    mockExecute.mockResolvedValueOnce([[{ total: 0 }]]).mockResolvedValueOnce([[]]);
    await request(app).get("/api/properties?sortBy=L_SystemPrice&sortOrder=asc");
    const entry = JSON.parse(log.mock.calls[0][0]);
    expect(entry).toMatchObject({ method: "GET", status: 200 });
    expect(Number.isFinite(entry.durationMs)).toBe(true);
    expect(entry.durationMs).toBeGreaterThanOrEqual(0);
  } finally {
    log.mockRestore();
  }
});
