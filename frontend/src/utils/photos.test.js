import { parsePhotos } from "./photos";

test.each([null, undefined, "", "[]", [], "not json", "{}", {}, "null", 12])(
  "missing or malformed photos return an empty array (%p)", photos => {
    expect(parsePhotos(photos)).toEqual([]);
  }
);

test("accepts JSON and MySQL2 arrays, skipping invalid entries", () => {
  const photos = '[null, {}, "", "broken", "javascript:alert(1)", " https://example.com/home.jpg ", "https://example.com/second.jpg"]';
  const expected = ["https://example.com/home.jpg", "https://example.com/second.jpg"];
  expect(parsePhotos(photos)).toEqual(expected);
  expect(parsePhotos(JSON.parse(photos))).toEqual(expected);
});
