import { jest, test, expect, beforeEach } from "@jest/globals";
import request from "supertest";

const mockExecute = jest.fn();

jest.unstable_mockModule("../db.js", () => ({
  default: { execute: mockExecute }
}));

const { default: app } = await import("../app.js");
beforeEach(() => mockExecute.mockReset());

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

test.each(["ListPrice", "price", "", "L_SystemPrice; DROP TABLE rets_property", ["L_SystemPrice", "L_Keyword2"]])(
  "rejects invalid sortBy before querying (%p)", async sortBy => {
    expect((await request(app).get("/api/properties").query({ sortBy })).status).toBe(400);
    expect(mockExecute).not.toHaveBeenCalled();
  }
);

test.each(["", "sideways", "desc; DROP TABLE rets_property", ["asc", "desc"]])(
  "rejects invalid sortOrder before querying (%p)", async sortOrder => {
    expect((await request(app).get("/api/properties").query({ sortBy: "L_SystemPrice", sortOrder })).status).toBe(400);
    expect(mockExecute).not.toHaveBeenCalled();
  }
);

test.each([
  [{}, "ORDER BY L_ListingID"],
  [{ sortBy: "L_SystemPrice" }, "ORDER BY L_SystemPrice ASC, L_ListingID ASC, id ASC"],
  [{ sortBy: "ListingContractDate", sortOrder: "DESC" }, "ORDER BY ListingContractDate DESC, L_ListingID ASC, id ASC"]
])("keeps default ordering and accepts uppercase direction (%p)", async (params, order) => {
  mockExecute.mockResolvedValueOnce([[{ total: 0 }]]).mockResolvedValueOnce([[]]);
  expect((await request(app).get("/api/properties").query(params)).status).toBe(200);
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
